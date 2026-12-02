import 'package:flutter/material.dart';

import '../models/listing.dart';
import '../services/api.dart';
import '../services/photo_cache.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/workspace_picker.dart';
import 'marketing_photos_screen.dart';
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
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => result.openStudio
            ? MarketingPhotosScreen(
                propertyId: result.propertyId,
                propertyAddress: result.address,
                api: _api,
              )
            : PropertyScreen(propertyId: result.propertyId, api: _api),
      ),
    );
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
                    title: 'Could not load Marketing Studio',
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
                    Text('Marketing Studio', style: text.headlineMedium),
                    const SizedBox(height: 4),
                    Text(
                      'Enhance lighting, stage rooms virtually, and blast tracked links to portals.',
                      style: text.bodyMedium,
                    ),
                    if (_workspace.showPicker) ...[
                      const SizedBox(height: 16),
                      WorkspacePicker(
                        workspace: _workspace,
                        onChanged: (v) async => _workspace.select(v),
                        onTeams: _teams,
                      ),
                    ],
                    const SizedBox(height: 16),
                    Card(
                      color: KiviloColors.canvas,
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.photo_camera_outlined,
                              color: KiviloColors.pinkDark,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${usage.remaining} of ${usage.limit} virtual stagings left this month',
                                    style: text.titleSmall,
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${usage.plan} plan · HDR lighting polish is free & unlimited',
                                    style: text.bodySmall,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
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
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: 16 / 9,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (property.coverUrl != null)
                    Image(
                      image: StoredNetworkImage(property.coverUrl!),
                      fit: BoxFit.cover,
                    )
                  else
                    Container(
                      color: KiviloColors.canvas,
                      alignment: Alignment.center,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            Icons.photo_camera_outlined,
                            size: 28,
                            color: KiviloColors.muted,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Tap to add marketing photos',
                            style: text.bodySmall,
                          ),
                        ],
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
                      property.agencyName ?? 'Personal',
                      property.hasTenancy ? 'Active tenancy' : 'Ready to lease',
                    ].join(' · '),
                    style: text.bodySmall,
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      _MetaChip(
                        '${property.totalPhotos} ${property.totalPhotos == 1 ? 'photo' : 'photos'}',
                      ),
                      if (property.stagedCount > 0)
                        _MetaChip(
                          '${property.stagedCount} staged',
                          highlight: true,
                        ),
                      if (listing != null)
                        _MetaChip(
                          '${listing.views} views · ${listing.enquiries} enquiries',
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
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
