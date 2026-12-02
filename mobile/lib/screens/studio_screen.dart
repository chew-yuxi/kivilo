import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../services/api.dart';
import '../services/photo_cache.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/workspace_picker.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'move_out_screen.dart';
import 'new_inspection_screen.dart';
import 'new_property_screen.dart';
import 'property_screen.dart';
import 'team_screen.dart';

/// Top-level Marketing Studio tab: pick any property to enhance/stage photos
/// or publish & track a portal listing, or create a new property directly.
class StudioScreen extends StatefulWidget {
  const StudioScreen({
    super.key,
    this.api,
    this.workspace,
  });

  final Api? api;
  final Workspace? workspace;

  @override
  State<StudioScreen> createState() => _StudioScreenState();
}

class _StudioScreenState extends State<StudioScreen> {
  late final _api = widget.api ?? Api();
  late final _workspace = widget.workspace ?? Workspace(_api);
  late Loading<StudioOverview> _loading;
  int _scope = 0;

  String get _retainKey => 'studio:${_workspace.value}';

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

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      bottomNavigationBar: Material(
        color: BottomNavigationBarTheme.of(context).backgroundColor,
        elevation: BottomNavigationBarTheme.of(context).elevation ?? 8,
        child: KiviloActionFooter(
          child: FilledButton.icon(
            onPressed: _newProperty,
            icon: const Icon(Icons.add, size: 18),
            label: const Text('New property'),
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: KiviloContent(
          maxWidth: 1200,
          child: RefreshIndicator(
            onRefresh: _refresh,
            child: StreamBuilder<StudioOverview>(
              key: ValueKey(_scope),
              stream: _loading.stream,
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return KiviloMessage(
                    icon: Icons.cloud_off_outlined,
                    title: 'Could not load Marketing',
                    body: plainError(snapshot.error!),
                    actionLabel: 'Try again',
                    onAction: _refresh,
                  );
                }
                if (!snapshot.hasData) {
                  return const Center(child: CircularProgressIndicator());
                }
                final data = snapshot.data!;
                final usage = data.stagingUsage;
                return ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: kiviloScreenPadding,
                  children: [
                    Text('Marketing', style: text.headlineMedium),
                    const SizedBox(height: 4),
                    Text(
                      '${usage.remaining} of ${usage.limit} virtual stagings left (${usage.plan}) · HDR free',
                      style: text.bodySmall,
                    ),
                    if (_workspace.showPicker) ...[
                      const SizedBox(height: 16),
                      WorkspacePicker(
                        workspace: _workspace,
                        onChanged: (v) async => _workspace.select(v),
                        onTeams: _teams,
                      ),
                    ],
                    const SizedBox(height: kiviloSectionGap),
                    if (data.properties.isEmpty)
                      KiviloMessage(
                        icon: Icons.add_home_work_outlined,
                        title: 'No properties yet',
                        body:
                            'Tap New property to add an address, shoot or stage listing photos, and publish a tracked portal link.',
                      )
                    else
                      for (final property in data.properties) ...[
                        _StudioCard(
                          property: property,
                          onTap: () async {
                            await Navigator.of(context).push<void>(
                              MaterialPageRoute(
                                builder: (_) => MarketingPhotosScreen(
                                  propertyId: property.id,
                                  propertyAddress: property.address,
                                  api: _api,
                                ),
                              ),
                            );
                            if (mounted) await _refresh();
                          },
                        ),
                        const SizedBox(height: 12),
                      ],
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _StudioCard extends StatelessWidget {
  const _StudioCard({required this.property, required this.onTap});

  final StudioPropertyCard property;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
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
                          image: StoredNetworkImage(property.coverUrl!),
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
                                color: KiviloColors.green,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                'Listing live',
                                style: text.labelSmall?.copyWith(
                                  color: Colors.white,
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
                        color: KiviloColors.pinkSoft,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(
                        Icons.photo_camera_outlined,
                        color: KiviloColors.pinkDark,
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
                                    color: KiviloColors.greenSoft,
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Text(
                                    'Live',
                                    style: text.labelSmall?.copyWith(
                                      color: KiviloColors.green,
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
                        ],
                      ),
                    ),
                    const SizedBox(width: 6),
                    const Icon(Icons.chevron_right, color: KiviloColors.muted),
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
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: highlight ? KiviloColors.pinkSoft : KiviloColors.canvas,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelSmall?.copyWith(
          color: highlight ? KiviloColors.pinkDark : KiviloColors.ink,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
