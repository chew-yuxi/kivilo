import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/photo_cache.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marketing_icon.dart';
import '../ui/workspace_picker.dart';
import 'billing_screen.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'move_out_screen.dart';
import 'new_inspection_screen.dart';
import 'new_property_screen.dart';
import 'property_screen.dart';
import 'team_screen.dart';

/// Top-level Marketing Campaign Hub: interactive Before/After showcase,
/// 3-step ROI walkthrough, active campaign performance, and quick campaign launcher.
class StudioScreen extends StatefulWidget {
  const StudioScreen({
    super.key,
    this.api,
    this.workspace,
    this.billing,
    this.demoImageProviderBuilder,
  });

  final Api? api;
  final Workspace? workspace;
  final StoreBilling? billing;
  final ImageProvider Function(String url)? demoImageProviderBuilder;

  @override
  State<StudioScreen> createState() => _StudioScreenState();
}

class _StudioScreenState extends State<StudioScreen> {
  late final _api = widget.api ?? Api();
  late final _workspace = widget.workspace ?? Workspace(_api);
  late Loading<StudioOverview> _loading;
  int _scope = 0;

  // Interactive showcase state
  bool? _showDemoOverride;
  int _demoRoomIndex = 0; // 0 = Master bedroom, 1 = Living room
  double _demoSplit = 0.5;

  String get _retainKey => 'studio:${_workspace.value}';

  ImageProvider _imageFor(String url) =>
      widget.demoImageProviderBuilder?.call(url) ?? StoredNetworkImage(url);

  @override
  void initState() {
    super.initState();
    _workspace.addListener(_workspaceChanged);
    _loading = _api.load(_load, retainKey: _retainKey);
  }

  @override
  void dispose() {
    _workspace.removeListener(_workspaceChanged);
    super.dispose();
  }

  void _workspaceChanged() {
    if (!mounted) return;
    _refresh(newScope: true);
  }

  Future<StudioOverview> _load() async {
    await _workspace.refresh();
    return _api.studioOverview(
      agencyId: _workspace.agency?.id,
      personal: _workspace.personal,
    );
  }

  Future<void> _refresh({bool newScope = false}) async {
    final next = _api.load(_load, savedFirst: newScope, retainKey: _retainKey);
    setState(() {
      _loading = next;
      if (newScope) _scope++;
    });
    try {
      await next.fresh;
    } catch (_) {
      // Displayed by StreamBuilder.
    }
  }

  Future<void> _openCampaign(
    StudioPropertyCard property, {
    int initialTab = 0,
  }) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => MarketingPhotosScreen(
          propertyId: property.id,
          propertyAddress: property.address,
          api: _api,
          billing: widget.billing,
          initialTab: initialTab,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _startCampaign(StudioOverview? overview) async {
    final allProperties = overview?.properties ?? const <StudioPropertyCard>[];
    if (allProperties.isEmpty) {
      await _newProperty();
      return;
    }

    // Put properties without a campaign yet at the top so agents pick fresh units fast.
    final withoutCampaign = allProperties
        .where((p) => p.totalPhotos == 0 && p.listing == null)
        .toList();
    final withCampaign = allProperties
        .where((p) => p.totalPhotos > 0 || p.listing != null)
        .toList();
    final ordered = [...withoutCampaign, ...withCampaign];
    final chosen = await showKiviloDrawer<String>(
      context: context,
      builder: (_) => _CampaignPickerDrawer(
        ordered: ordered,
        noTeamLabel: t.workNoTeam,
        cancelLabel: t.cancel,
      ),
    );

    if (!mounted || chosen == null) return;
    if (chosen == '__new__') {
      await _newProperty();
      return;
    }
    final target = ordered.where((p) => p.id == chosen).firstOrNull;
    if (target != null) {
      await _openCampaign(target);
    }
  }

  Future<void> _newProperty() async {
    final result = await Navigator.of(context).push<NewPropertyResult>(
      MaterialPageRoute(
        builder: (_) => NewPropertyScreen(
          api: _api,
          initialAgency: _workspace.all
              ? _workspace.index.agencies.firstOrNull
              : _workspace.agency,
          agencies: _workspace.index.agencies,
          country: _workspace.profile?.country ?? 'SG',
        ),
      ),
    );
    if (!mounted || result == null) return;
    switch (result.goal) {
      case NewPropertyGoal.marketing:
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            builder: (_) => MarketingPhotosScreen(
              propertyId: result.propertyId,
              propertyAddress: result.address,
              api: _api,
              billing: widget.billing,
            ),
          ),
        );
      case NewPropertyGoal.checkIn:
        final agency = _workspace.all
            ? _workspace.index.agencies.firstOrNull
            : _workspace.agency;
        final id = await Navigator.of(context).push<String>(
          MaterialPageRoute(
            builder: (_) => NewInspectionScreen(
              api: _api,
              initialProperty: result.toStartableProperty(),
              initialAgency: agency,
              country: result.country,
            ),
          ),
        );
        if (!mounted || id == null) {
          if (mounted) await _refresh();
          return;
        }
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            builder: (_) => InspectionScreen(id: id, api: _api),
          ),
        );
      case NewPropertyGoal.checkOut:
        final selectedAgency = result.agencyId == null
            ? null
            : _workspace.index.agencies
                  .where((a) => a.id == result.agencyId)
                  .firstOrNull;
        final id = await Navigator.of(context).push<String>(
          MaterialPageRoute(
            builder: (_) => MoveOutScreen(
              api: _api,
              agency: selectedAgency,
              country: result.country,
              initialAddress: result.address,
            ),
          ),
        );
        if (!mounted || id == null) {
          if (mounted) await _refresh();
          return;
        }
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            builder: (_) => InspectionScreen(id: id, api: _api),
          ),
        );
      case NewPropertyGoal.propertyOnly:
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            builder: (_) => PropertyScreen(
              propertyId: result.propertyId,
              api: _api,
            ),
          ),
        );
    }
    if (mounted) await _refresh();
  }

  Future<void> _teams() async {
    final selected = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => TeamScreen(api: _api, selectWorkspace: true),
      ),
    );
    if (!mounted) return;
    await _workspace.refresh();
    if (selected != null) await _workspace.select(selected);
    if (mounted) await _refresh();
  }

  Future<void> _openUpgrade() async {
    final billing =
        widget.billing ?? AppleBilling.current ?? PlayBilling.current;
    if (billing != null) {
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => BillingScreen(api: _api, billing: billing),
        ),
      );
      if (mounted) await _refresh();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Open Plans & billing in the Account tab to upgrade to Pro.',
          ),
        ),
      );
    }
  }

  String _creditHeadline(StagingUsage usage) {
    if (usage.unlimited) {
      return 'Unlimited staging credits · HDR free';
    }
    if (usage.isTrial) {
      if (usage.remaining > 0) {
        return '${usage.remaining} free staging credit left · HDR free';
      }
      return 'Free staging trial used · Upgrade to Pro (60/mo)';
    }
    return '${usage.remaining} of ${usage.limit} credits left this month · HDR free';
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return StreamBuilder<StudioOverview>(
      key: ValueKey(_scope),
      stream: _loading.stream,
      builder: (context, snapshot) {
        final data = snapshot.data;
        final campaigns = data == null
            ? const <StudioPropertyCard>[]
            : data.properties
                  .where((p) => p.totalPhotos > 0 || p.listing != null)
                  .toList();
        final totalStaged = campaigns.fold<int>(
          0,
          (sum, item) => sum + item.stagedCount,
        );
        final totalViews = campaigns.fold<int>(
          0,
          (sum, item) => sum + (item.listing?.views ?? 0),
        );
        final totalLeads = campaigns.fold<int>(
          0,
          (sum, item) => sum + (item.listing?.enquiries ?? 0),
        );
        final showDemo =
            _showDemoOverride ?? (campaigns.isEmpty || totalStaged == 0);
        final canUpgradeBanner =
            data != null &&
            data.stagingUsage.isTrial &&
            data.stagingUsage.remaining <= 0;

        return Scaffold(
          backgroundColor: kivilo.canvas,
          bottomNavigationBar:
              (data == null ||
                  snapshot.hasError ||
                  (showDemo && campaigns.isEmpty))
              ? null
              : Material(
                  color: BottomNavigationBarTheme.of(context).backgroundColor,
                  elevation:
                      BottomNavigationBarTheme.of(context).elevation ?? 8,
                  child: KiviloActionFooter(
                    child: FilledButton.icon(
                      onPressed: () => _startCampaign(data),
                      icon: const Icon(Icons.add, size: 18),
                      label: const Text('New campaign'),
                    ),
                  ),
                ),
          body: SafeArea(
            bottom: false,
            child: KiviloContent(
              maxWidth: 1200,
              child: RefreshIndicator(
                onRefresh: _refresh,
                child: snapshot.hasError
                    ? KiviloMessage(
                        icon: Icons.cloud_off_outlined,
                        title: 'Could not load Marketing',
                        body: plainError(snapshot.error!),
                        actionLabel: 'Try again',
                        onAction: _refresh,
                      )
                    : data == null
                    ? const Center(child: CircularProgressIndicator())
                    : ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: kiviloScreenPadding,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              Container(
                                width: 34,
                                height: 34,
                                decoration: BoxDecoration(
                                  color: kivilo.roseBlush,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Center(
                                  child: MarketingIcon(
                                    size: 20,
                                    color: kivilo.accent,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'Marketing',
                                  style: text.headlineMedium,
                                ),
                              ),
                              OutlinedButton(
                                onPressed: () => setState(
                                  () => _showDemoOverride = !showDemo,
                                ),
                                style: OutlinedButton.styleFrom(
                                  visualDensity: VisualDensity.compact,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 6,
                                  ),
                                ),
                                child: Text(showDemo ? 'Hide demo' : 'See demo'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Material(
                            color: data.stagingUsage.remaining > 0 ||
                                    data.stagingUsage.unlimited
                                ? kivilo.roseBlush
                                : kivilo.amberSoft,
                            borderRadius: BorderRadius.circular(10),
                            clipBehavior: Clip.antiAlias,
                            child: InkWell(
                              onTap: canUpgradeBanner ? _openUpgrade : null,
                              child: ConstrainedBox(
                                constraints: BoxConstraints(
                                  minHeight: canUpgradeBanner ? 44 : 0,
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 8,
                                  ),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          _creditHeadline(data.stagingUsage),
                                          style: text.labelMedium?.copyWith(
                                            color: data.stagingUsage.remaining >
                                                        0 ||
                                                    data.stagingUsage.unlimited
                                                ? kivilo.accent
                                                : kivilo.amber,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                      if (canUpgradeBanner) ...[
                                        const SizedBox(width: 6),
                                        Icon(
                                          Icons.chevron_right,
                                          size: 18,
                                          color: kivilo.amber,
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                          if (_workspace.showPicker) ...[
                            const SizedBox(height: 14),
                            WorkspacePicker(
                              workspace: _workspace,
                              onChanged: (v) async => _workspace.select(v),
                              onTeams: _teams,
                            ),
                          ],
                          if (campaigns.isNotEmpty &&
                              (totalStaged > 0 ||
                                  totalViews > 0 ||
                                  totalLeads > 0)) ...[
                            const SizedBox(height: 16),
                            _PerformanceStrip(
                              views: totalViews,
                              staged: totalStaged,
                              leads: totalLeads,
                            ),
                          ],
                          if (showDemo) ...[
                            const SizedBox(height: 16),
                            _MarketingShowcaseCard(
                              origin: data.origin,
                              usage: data.stagingUsage,
                              roomIndex: _demoRoomIndex,
                              split: _demoSplit,
                              imageFor: _imageFor,
                              onRoomChanged: (next) => setState(() {
                                _demoRoomIndex = next;
                                _demoSplit = 0.5;
                              }),
                              onSplitChanged: (next) =>
                                  setState(() => _demoSplit = next),
                              onTryNow: () => _startCampaign(data),
                            ),
                          ],
                          const SizedBox(height: kiviloSectionGap),
                          if (campaigns.isNotEmpty) ...[
                            KiviloEyebrow(
                              'ACTIVE CAMPAIGNS (${campaigns.length})',
                            ),
                            const SizedBox(height: 10),
                            for (final property in campaigns) ...[
                              _StudioCard(
                                property: property,
                                imageFor: _imageFor,
                                onTap: () => _openCampaign(property),
                                onOpenListing:
                                    property.listing?.published == true
                                    ? () =>
                                          _openCampaign(property, initialTab: 1)
                                    : null,
                              ),
                              const SizedBox(height: 12),
                            ],
                          ] else if (!showDemo) ...[
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 32,
                              ),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Icon(
                                    Icons.photo_camera_outlined,
                                    size: 36,
                                    color: kivilo.inkSubtle,
                                  ),
                                  const SizedBox(height: 14),
                                  Text(
                                    'No active marketing campaigns',
                                    textAlign: TextAlign.center,
                                    style: text.titleMedium,
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    'Tap New campaign below to stage photos, auto-write listing copy with MRT and schools, and publish a tracked link.',
                                    textAlign: TextAlign.center,
                                    style: text.bodyMedium,
                                  ),
                                  const SizedBox(height: 16),
                                  OutlinedButton(
                                    onPressed: () =>
                                        setState(() => _showDemoOverride = true),
                                    child: const Text('See live demo'),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _PerformanceStrip extends StatelessWidget {
  const _PerformanceStrip({
    required this.views,
    required this.staged,
    required this.leads,
  });

  final int views;
  final int staged;
  final int leads;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    Widget metric(String value, String label) => Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: text.titleLarge?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 2),
          Text(label, style: text.bodySmall),
        ],
      ),
    );
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
        child: Row(
          children: [
            metric('$views', 'Listing views'),
            Container(width: 1, height: 28, color: kivilo.hairline),
            metric('$staged', 'Staged photos'),
            Container(width: 1, height: 28, color: kivilo.hairline),
            metric('$leads', 'Enquiries'),
          ],
        ),
      ),
    );
  }
}

class _MarketingShowcaseCard extends StatelessWidget {
  const _MarketingShowcaseCard({
    required this.origin,
    required this.usage,
    required this.roomIndex,
    required this.split,
    required this.imageFor,
    required this.onRoomChanged,
    required this.onSplitChanged,
    required this.onTryNow,
  });

  final String origin;
  final StagingUsage usage;
  final int roomIndex;
  final double split;
  final ImageProvider Function(String url) imageFor;
  final ValueChanged<int> onRoomChanged;
  final ValueChanged<double> onSplitChanged;
  final VoidCallback onTryNow;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final base = origin.endsWith('/')
        ? origin.substring(0, origin.length - 1)
        : origin;
    final slug = roomIndex == 0 ? 'bedroom' : 'living';
    final beforeUrl = '$base/marketing-demo/$slug-before.jpg';
    final afterUrl = '$base/marketing-demo/$slug-after.jpg';

    final ctaLabel = usage.unlimited
        ? 'Start a marketing campaign'
        : usage.isTrial && usage.remaining > 0
        ? 'Try on your own photo (1 free)'
        : 'Start a marketing campaign';

    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF111827),
        borderRadius: BorderRadius.circular(18),
      ),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: kivilo.ctaBg,
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  'LIVE DEMO',
                  style: TextStyle(
                    color: kivilo.ctaFg,
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.6,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'Drag slider to compare real staging',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          BeforeAfterComparisonViewer(
            beforeImage: imageFor(beforeUrl),
            afterImage: imageFor(afterUrl),
            beforeLabel: 'Empty unit',
            afterLabel: 'HD staged',
            split: split,
            onSplitChanged: onSplitChanged,
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _DemoRoomChip(
                label: 'Master bedroom',
                selected: roomIndex == 0,
                onTap: () => onRoomChanged(0),
              ),
              _DemoRoomChip(
                label: 'Living room',
                selected: roomIndex == 1,
                onTap: () => onRoomChanged(1),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Text(
            'Turn empty rooms into listings that lease faster',
            style: text.titleMedium?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          const Text(
            'Walls, windows and room dimensions stay locked. Built for Singapore condos, HDB and landed homes.',
            style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.35),
          ),
          const SizedBox(height: 14),
          const _WalkthroughStep(
            number: '1',
            title: 'Stage & brighten in 10 seconds',
            body:
                'Free HDR lighting polish, 4 furnishing styles, plus Declutter and Blue sky & twilight.',
          ),
          const SizedBox(height: 10),
          const _WalkthroughStep(
            number: '2',
            title: 'Auto-write copy, MRT & 1 km schools',
            body:
                'Generate portal-ready headlines, highlights and nearby amenities in one tap.',
          ),
          const SizedBox(height: 10),
          const _WalkthroughStep(
            number: '3',
            title: 'Blast & prove every landlord lead',
            body:
                'Export CEA-marked photos and track views and enquiries by portal.',
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: onTryNow,
            child: Text(ctaLabel),
          ),
        ],
      ),
    );
  }
}

class _DemoRoomChip extends StatelessWidget {
  const _DemoRoomChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
        child: Center(
          widthFactor: 1,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              color: selected ? Colors.white : const Color(0xFF1F2937),
              borderRadius: BorderRadius.circular(99),
            ),
            child: Text(
              label,
              style: TextStyle(
                color: selected ? KiviloColors.ink : Colors.white70,
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _WalkthroughStep extends StatelessWidget {
  const _WalkthroughStep({
    required this.number,
    required this.title,
    required this.body,
  });

  final String number;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 22,
          height: 22,
          decoration: BoxDecoration(
            color: kivilo.ctaBg,
            shape: BoxShape.circle,
          ),
          child: Center(
            child: Text(
              number,
              style: TextStyle(
                color: kivilo.ctaFg,
                fontSize: 12,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                body,
                style: const TextStyle(
                  color: Colors.white70,
                  fontSize: 12,
                  height: 1.3,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _StudioCard extends StatelessWidget {
  const _StudioCard({
    required this.property,
    required this.imageFor,
    required this.onTap,
    this.onOpenListing,
  });

  final StudioPropertyCard property;
  final ImageProvider Function(String url) imageFor;
  final VoidCallback onTap;
  final VoidCallback? onOpenListing;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final listing = property.listing;
    final hasCover = property.coverUrl != null;
    final metaChips = Wrap(
      spacing: 8,
      runSpacing: 6,
      children: [
        _MetaChip(
          property.totalPhotos == 0
              ? 'Add photos'
              : '${property.totalPhotos} ${property.totalPhotos == 1 ? 'photo' : 'photos'}',
          highlight: property.totalPhotos == 0,
        ),
        if (property.stagedCount > 0)
          _MetaChip('${property.stagedCount} staged', highlight: true),
        if (listing != null)
          _MetaChip(
            '${listing.views} views · ${listing.enquiries} enquiries',
          ),
      ],
    );
    final listingAction = onOpenListing == null
        ? null
        : OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 44),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            ),
            onPressed: onOpenListing,
            icon: const Icon(Icons.open_in_new, size: 15),
            label: const Text(
              'Listing',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          );

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: hasCover
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AspectRatio(
                    aspectRatio: 16 / 9,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Image(
                          image: imageFor(property.coverUrl!),
                          fit: BoxFit.cover,
                        ),
                        if (listing?.published == true)
                          Positioned(
                            left: 10,
                            top: 10,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: kivilo.green,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                'Listing live',
                                style: text.labelSmall?.copyWith(
                                  color: dark ? Colors.black : Colors.white,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(property.address, style: text.titleMedium),
                        const SizedBox(height: 2),
                        Text(
                          [
                            property.agencyName ?? t.workNoTeam,
                            property.hasTenancy
                                ? 'Active tenancy'
                                : 'Ready to lease',
                          ].join(' · '),
                          style: text.bodySmall,
                        ),
                        const SizedBox(height: 10),
                        metaChips,
                        if (listingAction != null) ...[
                          const SizedBox(height: 10),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: listingAction,
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              )
            : Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: kivilo.roseBlush,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(
                        Icons.photo_camera_outlined,
                        color: kivilo.accent,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  property.address,
                                  style: text.titleMedium,
                                ),
                              ),
                              if (listing?.published == true) ...[
                                const SizedBox(width: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 3,
                                  ),
                                  decoration: BoxDecoration(
                                    color: kivilo.greenSoft,
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Text(
                                    'Live',
                                    style: text.labelSmall?.copyWith(
                                      color: kivilo.green,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                          const SizedBox(height: 2),
                          Text(
                            [
                              property.agencyName ?? t.workNoTeam,
                              property.hasTenancy
                                  ? 'Active tenancy'
                                  : 'Ready to lease',
                            ].join(' · '),
                            style: text.bodySmall,
                          ),
                          const SizedBox(height: 8),
                          metaChips,
                          if (listingAction != null) ...[
                            const SizedBox(height: 10),
                            Align(
                              alignment: Alignment.centerLeft,
                              child: listingAction,
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: 6),
                    Icon(Icons.chevron_right, color: kivilo.inkSubtle),
                  ],
                ),
              ),
      ),
    );
  }
}

class _MetaChip extends StatelessWidget {
  const _MetaChip(this.label, {this.highlight = false});

  final String label;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: highlight ? kivilo.roseBlush : kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelSmall?.copyWith(
          color: highlight ? kivilo.accent : kivilo.ink,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class _CampaignPickerDrawer extends StatefulWidget {
  const _CampaignPickerDrawer({
    required this.ordered,
    required this.noTeamLabel,
    required this.cancelLabel,
  });

  final List<StudioPropertyCard> ordered;
  final String noTeamLabel;
  final String cancelLabel;

  @override
  State<_CampaignPickerDrawer> createState() => _CampaignPickerDrawerState();
}

class _CampaignPickerDrawerState extends State<_CampaignPickerDrawer> {
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final showSearch = widget.ordered.length > 6;
    final query = _searchController.text.trim().toLowerCase();
    final filtered = query.isEmpty
        ? widget.ordered
        : widget.ordered.where((property) {
            final team = (property.agencyName ?? widget.noTeamLabel)
                .toLowerCase();
            return property.address.toLowerCase().contains(query) ||
                team.contains(query);
          }).toList();

    return KiviloDrawer(
      title: const Text('Start a marketing campaign'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Pick a property to stage photos, generate listing copy and blast to portals, or add a new address.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 12),
          Material(
            color: kivilo.roseBlush,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: kivilo.accent),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => Navigator.pop(context, '__new__'),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.add,
                      color: kivilo.accent,
                      size: 20,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Add new property',
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          color: kivilo.accent,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    Icon(
                      Icons.chevron_right,
                      color: kivilo.accent,
                      size: 20,
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (showSearch) ...[
            const SizedBox(height: 12),
            TextField(
              controller: _searchController,
              decoration: InputDecoration(
                labelText: 'Search properties',
                hintText: 'Address or team name',
                suffixIcon: query.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        onPressed: () =>
                            setState(() => _searchController.clear()),
                        icon: const Icon(Icons.close, size: 18),
                      ),
              ),
              onChanged: (_) => setState(() {}),
            ),
          ],
          const SizedBox(height: 12),
          if (filtered.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text(
                'No properties match "$query".',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            )
          else
            for (final property in filtered) ...[
              Material(
                color: kivilo.surfaceRaised,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: BorderSide(color: kivilo.hairline),
                ),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => Navigator.pop(context, property.id),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                property.address,
                                style: Theme.of(context).textTheme.titleSmall
                                    ?.copyWith(fontWeight: FontWeight.w600),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                [
                                  property.agencyName ?? widget.noTeamLabel,
                                  property.totalPhotos > 0
                                      ? '${property.totalPhotos} photos'
                                      : 'No campaign yet',
                                ].join(' · '),
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.chevron_right,
                          color: kivilo.inkSubtle,
                          size: 20,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(widget.cancelLabel),
        ),
      ],
    );
  }
}
