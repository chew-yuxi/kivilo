import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/photo_cache.dart';
import '../services/play_billing.dart';
import '../services/product_events.dart';
import '../services/store_billing.dart';
import '../services/walkthrough_prefs.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marketing_icon.dart';
import '../ui/marketing_walkthrough_drawer.dart';
import '../ui/workspace_picker.dart';
import 'billing_screen.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'move_out_screen.dart';
import 'new_inspection_screen.dart';
import 'cea_compliance_screen.dart';
import 'new_property_screen.dart';
import 'new_tenancy_screen.dart';
import 'property_screen.dart';
import 'team_screen.dart';

/// Top-level Marketing Campaign Hub: unified theme cards, pop-up 4-room
/// walkthrough drawer for first-time visitors, performance strip, and campaigns.
class StudioScreen extends StatefulWidget {
  const StudioScreen({
    super.key,
    this.api,
    this.workspace,
    this.billing,
    this.demoImageProviderBuilder,
    this.autoShowWalkthrough,
  });

  final Api? api;
  final Workspace? workspace;
  final StoreBilling? billing;
  final ImageProvider Function(String url)? demoImageProviderBuilder;
  final bool? autoShowWalkthrough;

  @override
  State<StudioScreen> createState() => _StudioScreenState();
}

class _StudioScreenState extends State<StudioScreen> {
  late final _api = widget.api ?? Api();
  late final _workspace = widget.workspace ?? Workspace(_api);
  late Loading<StudioOverview> _loading;
  bool _walkthroughOpenedThisSession = false;
  late String _knownWorkspace = _workspace.value;
  bool _hydratingWorkspace = false;
  int _loadSeq = 0;

  String get _retainKey => 'studio:${_workspace.value}';
  String? get _initialRetainKey {
    final workspace = _workspace.profile != null
        ? _workspace.value
        : _api.rememberedWorkspace;
    if (workspace == null) return null;
    return 'studio:$workspace';
  }

  ImageProvider _imageFor(String url) =>
      widget.demoImageProviderBuilder?.call(url) ?? StoredNetworkImage(url);

  @override
  void initState() {
    super.initState();
    ProductEvents.current?.record(ProductScreenName.studio);
    _workspace.addListener(_workspaceChanged);
    _loading = _api.load(
      _load,
      retainKey: _initialRetainKey,
      writeRetained: false,
    );
  }

  @override
  void dispose() {
    _workspace.removeListener(_workspaceChanged);
    super.dispose();
  }

  void _workspaceChanged() {
    if (!mounted || _hydratingWorkspace || _workspace.value == _knownWorkspace) {
      return;
    }
    _knownWorkspace = _workspace.value;
    _refresh(newScope: true);
  }

  Future<StudioOverview> _load() async {
    final seq = _loadSeq;
    final readingSaved = _api.readingSavedCopy;
    late final StudioOverview overview;
    if (_workspace.profile == null) {
      _hydratingWorkspace = true;
      try {
        await _workspace.refresh();
      } finally {
        _hydratingWorkspace = false;
        _knownWorkspace = _workspace.value;
      }
      overview = await _api.studioOverview(
        agencyId: _workspace.agency?.id,
        personal: _workspace.personal,
      );
    } else {
      final (_, loaded) = await (
        _workspace.refresh(),
        _api.studioOverview(
          agencyId: _workspace.agency?.id,
          personal: _workspace.personal,
        ),
      ).wait;
      overview = loaded;
    }
    if (!readingSaved && seq == _loadSeq) {
      _api.retainView(_retainKey, overview);
    }
    return overview;
  }

  Future<void> _refresh({bool newScope = false}) async {
    _loadSeq++;
    final next = _api.load(
      _load,
      savedFirst: newScope,
      retainKey: _initialRetainKey,
      writeRetained: false,
    );
    setState(() {
      _loading = next;
    });
    try {
      await next.fresh;
    } catch (_) {
      // Displayed by StreamBuilder.
    }
  }

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  Future<void> _openCampaign(
    StudioPropertyCard property, {
    int initialTab = 0,
    bool promptListingCopy = false,
  }) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => MarketingPhotosScreen(
          propertyId: property.id,
          propertyAddress: property.address,
          api: _api,
          billing: _billing,
          initialTab: initialTab,
          promptListingCopy: promptListingCopy,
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
      kiviloModalRoute(
        (_) => NewPropertyScreen(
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
              billing: _billing,
              promptUploadOnOpen: true,
            ),
          ),
        );
      case NewPropertyGoal.checkIn:
        final agency = _workspace.all
            ? _workspace.index.agencies.firstOrNull
            : _workspace.agency;
        final id = await Navigator.of(context).push<String>(
          kiviloModalRoute(
            (_) => NewInspectionScreen(
              api: _api,
              billing: _billing,
              initialProperty: result.toStartableProperty(),
              initialBedrooms: result.bedrooms,
              initialBathrooms: result.bathrooms,
              initialAgency: agency,
              country: result.country,
              initialAgreement: result.extractedAgreement,
              initialAgreementFiles: result.agreementFiles,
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
          kiviloModalRoute(
            (_) => MoveOutScreen(
              api: _api,
              billing: _billing,
              agency: selectedAgency,
              country: result.country,
              initialAddress: result.address,
              propertyId: result.id,
              postalCode: result.postalCode,
              propertyType: result.propertyType,
              initialAgreement: result.extractedAgreement,
              initialAgreementFiles: result.agreementFiles,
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
              billing: _billing,
            ),
          ),
        );
      case NewPropertyGoal.renewal:
      case NewPropertyGoal.ongoingTenancy:
        final created = await Navigator.of(context).push<Object?>(
          kiviloModalRoute(
            (_) => NewTenancyScreen(
              api: _api,
              billing: _billing,
              agencyId: result.agencyId,
              propertyId: result.propertyId,
              address: result.address,
              currency: currencyFor(result.country),
              country: result.country,
              isRenewal: result.goal == NewPropertyGoal.renewal,
              defaultLandlordName: result.landlordName,
              defaultLandlordEmail: result.landlordEmail,
              initialAgreement: result.extractedAgreement,
              initialAgreementFiles: result.agreementFiles,
            ),
          ),
        );
        if (!mounted) return;
        final nav = Navigator.of(context);
        final propertyFuture = nav.push<void>(
          MaterialPageRoute(
            builder: (_) => PropertyScreen(
              propertyId: result.propertyId,
              api: _api,
              billing: _billing,
            ),
          ),
        );
        if (result.goal == NewPropertyGoal.renewal &&
            result.country == 'SG' &&
            created is String &&
            created.isNotEmpty) {
          await nav.push<void>(
            MaterialPageRoute(
              builder: (_) => CeaComplianceScreen(
                tenancyId: created,
                api: _api,
              ),
            ),
          );
        }
        await propertyFuture;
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
    final billing = _billing;
    if (billing == null || !mounted) return;
    final initialWorkspace =
        _workspace.agency?.id ?? (_workspace.personal ? 'personal' : null);
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: _api,
          billing: billing,
          initialWorkspace: initialWorkspace,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  String _creditHeadline(StagingUsage usage) {
    if (usage.unlimited) {
      return t.stagingUnlimitedSummary;
    }
    if (usage.needsMoreSeats) {
      return t.stagingTeamSeatsNeededSummary;
    }
    if (usage.hasBonusCredits) {
      return t.stagingTotalRemainingSummary(usage.remaining);
    }
    if (usage.isTrial) {
      if (usage.remaining > 0) {
        return t.stagingFreeRemainingSummary(usage.remaining);
      }
      return t.stagingTrialUsedUpgradeBanner;
    }
    return t.stagingMonthlyRemainingSummary(usage.remaining, usage.limit);
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return StreamBuilder<StudioOverview>(
      initialData: _loading.latest,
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
        final shouldAutoWalkthrough =
            data != null &&
            !snapshot.hasError &&
            campaigns.isEmpty &&
            totalStaged == 0 &&
            !_walkthroughOpenedThisSession &&
            (widget.autoShowWalkthrough ?? false);
        if (shouldAutoWalkthrough) {
          _walkthroughOpenedThisSession = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            _openWalkthrough(data, trigger: 'first_visit');
          });
        }
        final canUpgradeBanner =
            data != null &&
            data.stagingUsage.isTrial &&
            data.stagingUsage.remaining <= 0 &&
            _billing != null;

        return Scaffold(
          backgroundColor: kivilo.canvas,
          bottomNavigationBar:
              (data == null || snapshot.hasError || campaigns.isEmpty)
              ? null
              : DecoratedBox(
                  decoration: BoxDecoration(
                    color: kivilo.canvas,
                    border: Border(
                      top: BorderSide(color: kivilo.hairline),
                    ),
                  ),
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
                child: snapshot.hasError && data == null
                    ? KiviloMessage(
                        icon: Icons.cloud_off_outlined,
                        title: 'Could not load Marketing',
                        body: plainError(snapshot.error!),
                        actionLabel: 'Try again',
                        onAction: _refresh,
                      )
                    : data == null
                    ? const KiviloListSkeleton(rows: 4)
                    : ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: kiviloScreenPadding,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              Container(
                                width: 32,
                                height: 32,
                                decoration: BoxDecoration(
                                  color: kivilo.roseBlush,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Center(
                                  child: MarketingIcon(
                                    size: 18,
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
                            ],
                          ),
                          const SizedBox(height: 6),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Material(
                              color:
                                  data.stagingUsage.remaining > 0 ||
                                      data.stagingUsage.unlimited
                                  ? kivilo.roseBlush
                                  : kivilo.amberSoft,
                              borderRadius: BorderRadius.circular(99),
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: canUpgradeBanner ? _openUpgrade : null,
                                child: ConstrainedBox(
                                  constraints: BoxConstraints(
                                    minHeight: canUpgradeBanner ? 40 : 0,
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 6,
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Flexible(
                                          child: Text(
                                            _creditHeadline(data.stagingUsage),
                                            style: text.labelMedium?.copyWith(
                                              color:
                                                  data.stagingUsage.remaining >
                                                          0 ||
                                                      data
                                                          .stagingUsage
                                                          .unlimited
                                                  ? kivilo.accent
                                                  : kivilo.amber,
                                              fontWeight: FontWeight.w700,
                                              fontFeatures: const [
                                                FontFeature.tabularFigures(),
                                              ],
                                            ),
                                          ),
                                        ),
                                        if (canUpgradeBanner) ...[
                                          const SizedBox(width: 4),
                                          Icon(
                                            Icons.chevron_right,
                                            size: 16,
                                            color: kivilo.amber,
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                          if (_workspace.showPicker) ...[
                            const SizedBox(height: 12),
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
                            const SizedBox(height: 12),
                            _PerformanceStrip(
                              views: totalViews,
                              staged: totalStaged,
                              leads: totalLeads,
                            ),
                          ],
                          const SizedBox(height: 18),
                          if (campaigns.isNotEmpty) ...[
                            KiviloEyebrow(
                              'ACTIVE CAMPAIGNS (${campaigns.length})',
                            ),
                            const SizedBox(height: 8),
                            for (final property in campaigns) ...[
                              _StudioCard(
                                property: property,
                                imageFor: _imageFor,
                                onTap: () => _openCampaign(property),
                                onMore: () => _openCampaignActions(property),
                                onOpenListing:
                                    property.listing?.published == true
                                    ? () =>
                                          _openCampaign(property, initialTab: 1)
                                    : null,
                              ),
                              const SizedBox(height: 12),
                            ],
                          ] else ...[
                            _MarketingEmptyCard(
                              usage: data.stagingUsage,
                              onStart: () => _startCampaign(data),
                              onPreview: () => _openWalkthrough(
                                data,
                                trigger: 'empty_state',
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

  Future<void> _openCampaignActions(StudioPropertyCard property) async {
    final action = await showKiviloDrawer<String>(
      context: context,
      builder: (drawerContext) {
        final kivilo = drawerContext.kivilo;
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  property.address,
                  style: Theme.of(drawerContext).textTheme.titleLarge,
                ),
                const SizedBox(height: 12),
                Card(
                  color: kivilo.surface,
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      ListTile(
                        leading: Icon(
                          Icons.photo_camera_outlined,
                          color: kivilo.ink,
                        ),
                        title: const Text('Open campaign'),
                        onTap: () => Navigator.pop(drawerContext, 'open'),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: Icon(Icons.delete_outline, color: kivilo.red),
                        title: Text(
                          'Delete marketing campaign',
                          style: TextStyle(
                            color: kivilo.red,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        subtitle: const Text(
                          'Remove photos, staged copies, and tracked listing',
                        ),
                        onTap: () => Navigator.pop(drawerContext, 'delete'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
    if (!mounted || action == null) return;
    if (action == 'open') {
      await _openCampaign(property);
      return;
    }
    if (action == 'delete') {
      await _confirmAndDeleteCampaign(property);
    }
  }

  Future<void> _confirmAndDeleteCampaign(StudioPropertyCard property) async {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: const Text('Delete marketing campaign?'),
        content: Text(
          'This removes all marketing photos, staged copies, and the public listing link and analytics for ${property.address}. Your property, tenancies, and handover reports stay intact.',
          style: Theme.of(drawerContext).textTheme.bodyMedium,
        ),
        actions: [
          OutlinedButton(
            onPressed: () => Navigator.pop(drawerContext, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: drawerContext.kivilo.red,
              foregroundColor: dark ? Colors.black : Colors.white,
            ),
            onPressed: () => Navigator.pop(drawerContext, true),
            child: const Text('Delete campaign'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await _api.deleteMarketingCampaign(property.id);
      if (!mounted) return;
      await _refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Marketing campaign deleted')),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(plainError(error))));
    }
  }

  Future<void> _openWalkthrough(
    StudioOverview data, {
    required String trigger,
  }) async {
    unawaited(AppWalkthrough.markMarketingTourSeen());
    if (!mounted) return;
    final start = await showMarketingWalkthroughDrawer(
      context: context,
      origin: data.origin,
      usage: data.stagingUsage,
      imageBuilder: widget.demoImageProviderBuilder,
      trigger: trigger,
    );
    if (start && mounted) {
      await _startCampaign(data);
    }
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
            style: text.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
          const SizedBox(height: 2),
          Text(label, style: text.bodySmall),
        ],
      ),
    );
    return Card(
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        child: Row(
          children: [
            metric('$views', 'Listing views'),
            Container(width: 1, height: 26, color: kivilo.hairline),
            metric('$staged', 'Staged photos'),
            Container(width: 1, height: 26, color: kivilo.hairline),
            metric('$leads', 'Enquiries'),
          ],
        ),
      ),
    );
  }
}

class _MarketingEmptyCard extends StatelessWidget {
  const _MarketingEmptyCard({
    required this.usage,
    required this.onStart,
    required this.onPreview,
  });

  final StagingUsage usage;
  final VoidCallback onStart;
  final VoidCallback onPreview;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final ctaLabel = usage.unlimited
        ? 'Start a marketing campaign'
        : usage.isTrial && usage.remaining > 0
        ? t.stagingTryOwnPhotoFree(usage.remaining)
        : 'Start a marketing campaign';
    return Card(
      color: kivilo.surface,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Align(
              alignment: Alignment.centerLeft,
              child: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: kivilo.roseBlush,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.photo_camera_outlined,
                  size: 22,
                  color: kivilo.accent,
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Turn empty or cluttered rooms into leased listings',
              style: text.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              'Stage rooms to true proportions in 10 seconds with walls and windows locked, auto-write nearby transit and school copy, and share a tracked landlord link.',
              style: text.bodyMedium?.copyWith(
                color: kivilo.inkSecondary,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: kivilo.surfaceRaised,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (final step in const [
                    ('01', 'Drop up to 30 room photos with free HDR polish'),
                    ('02', 'Batch-stage with windows and room scale locked'),
                    ('03', 'Copy portal text and track enquiries by channel'),
                  ]) ...[
                    if (step.$1 != '01') const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          step.$1,
                          style: text.labelSmall?.copyWith(
                            color: kivilo.accent,
                            fontWeight: FontWeight.w800,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            step.$2,
                            style: text.bodySmall?.copyWith(
                              color: kivilo.ink,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: onStart,
              child: Text(ctaLabel),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: onPreview,
              child: const Text('Preview 4-room walkthrough'),
            ),
          ],
        ),
      ),
    );
  }
}

class _StudioCard extends StatelessWidget {
  const _StudioCard({
    required this.property,
    required this.imageFor,
    required this.onTap,
    this.onMore,
    this.onOpenListing,
  });

  final StudioPropertyCard property;
  final ImageProvider Function(String url) imageFor;
  final VoidCallback onTap;
  final VoidCallback? onMore;
  final VoidCallback? onOpenListing;

  String? _askingPriceBadge(StudioPropertyCard property) {
    final price = property.listing?.askingPrice;
    if (price == null || price <= 0) return null;
    final prefix = property.currency == 'MYR' ? 'RM ' : 'S\$';
    final formatted = price.toString().replaceAllMapped(
      RegExp(r'(\d)(?=(\d{3})+(?!\d))'),
      (m) => '${m[1]},',
    );
    final suffix = property.listing?.listingType == 'SALE' ? '' : '/mo';
    return '$prefix$formatted$suffix';
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final listing = property.listing;
    final hasCover = property.coverUrl != null;
    final priceBadge = _askingPriceBadge(property);
    final photoLine = [
      property.totalPhotos == 0
          ? 'Add photos'
          : '${property.totalPhotos} ${property.totalPhotos == 1 ? 'photo' : 'photos'}',
      if (property.stagedCount > 0) '${property.stagedCount} staged',
      if (property.pendingStagingCount > 0)
        'Staging ${property.pendingStagingCount} left',
    ].join(', ');
    final statsLine = listing == null
        ? null
        : '${listing.views} views, ${listing.enquiries} enquiries';
    final listingAction = onOpenListing == null
        ? null
        : OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 40),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            onPressed: onOpenListing,
            icon: const Icon(Icons.open_in_new, size: 15),
            label: const Text(
              'Listing',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          );
    final metricsSummary = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          photoLine,
          style: text.labelMedium?.copyWith(
            color: property.stagedCount > 0 || property.pendingStagingCount > 0
                ? kivilo.accent
                : kivilo.ink,
            fontWeight: FontWeight.w700,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
        if (statsLine != null) ...[
          const SizedBox(height: 2),
          Text(
            statsLine,
            style: text.bodySmall?.copyWith(
              color: kivilo.inkSecondary,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ],
    );
    final coverWidth =
        (MediaQuery.sizeOf(context).width * MediaQuery.devicePixelRatioOf(context))
            .round()
            .clamp(320, 1440);

    return RepaintBoundary(
      child: Card(
        margin: EdgeInsets.zero,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
        ),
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
                            image: ResizeImage.resizeIfNeeded(
                              coverWidth,
                              null,
                              imageFor(property.coverUrl!),
                            ),
                            fit: BoxFit.cover,
                            frameBuilder: kiviloImageFadeFrameBuilder,
                          ),
                          Positioned(
                            left: 0,
                            right: 0,
                            top: 0,
                            height: 64,
                            child: IgnorePointer(
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    begin: Alignment.topCenter,
                                    end: Alignment.bottomCenter,
                                    colors: [
                                      Colors.black.withValues(alpha: 0.36),
                                      Colors.transparent,
                                    ],
                                  ),
                                ),
                              ),
                            ),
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
                            )
                          else if (property.pendingStagingCount > 0)
                            Positioned(
                              left: 10,
                              top: 10,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: kivilo.ctaBg,
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: Text(
                                  'Staging ${property.pendingStagingCount} left',
                                  style: text.labelSmall?.copyWith(
                                    color: kivilo.ctaFg,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                          if (priceBadge != null)
                            Positioned(
                              right: 10,
                              top: 10,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.72),
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: Text(
                                  priceBadge,
                                  style: text.labelSmall?.copyWith(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w700,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      property.address,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: text.titleMedium?.copyWith(
                                        fontWeight: FontWeight.w700,
                                        height: 1.25,
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      [
                                        property.agencyName ?? t.workNoTeam,
                                        property.hasTenancy
                                            ? 'Active tenancy'
                                            : 'Ready to lease',
                                      ].join(', '),
                                      style: text.bodySmall?.copyWith(
                                        color: kivilo.inkSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (onMore != null)
                                IconButton(
                                  onPressed: onMore,
                                  tooltip: 'Campaign options',
                                  constraints: const BoxConstraints(
                                    minWidth: 44,
                                    minHeight: 44,
                                  ),
                                  icon: Icon(
                                    Icons.more_horiz,
                                    color: kivilo.inkSecondary,
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Divider(height: 1, color: kivilo.hairline),
                          const SizedBox(height: 10),
                          Padding(
                            padding: const EdgeInsets.only(right: 4),
                            child: Row(
                              children: [
                                Expanded(child: metricsSummary),
                                if (listingAction != null) ...[
                                  const SizedBox(width: 10),
                                  listingAction,
                                ],
                              ],
                            ),
                          ),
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
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: text.titleMedium?.copyWith(
                                      fontWeight: FontWeight.w700,
                                    ),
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
                                if (onMore != null)
                                  IconButton(
                                    onPressed: onMore,
                                    tooltip: 'Campaign options',
                                    icon: Icon(
                                      Icons.more_horiz,
                                      color: kivilo.inkSecondary,
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              [
                                property.agencyName ?? t.workNoTeam,
                                property.hasTenancy
                                    ? 'Active tenancy'
                                    : 'Ready to lease',
                              ].join(', '),
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Expanded(child: metricsSummary),
                                if (listingAction != null) ...[
                                  const SizedBox(width: 8),
                                  listingAction,
                                ],
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 6),
                      Icon(Icons.chevron_right, color: kivilo.inkSubtle),
                    ],
                  ),
                ),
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
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'No properties match "$query".',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 8),
                  TextButton(
                    style: kiviloTertiaryStyle(context),
                    onPressed: () {
                      HapticFeedback.selectionClick();
                      setState(() => _searchController.clear());
                    },
                    child: const Text('Clear search'),
                  ),
                ],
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
                                ].join(', '),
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
