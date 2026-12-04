import 'package:flutter/material.dart';

import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import 'maintenance_case_screen.dart';
import 'new_maintenance_case_screen.dart';
import 'tenancy_screen.dart';

/// Hub listing active tenancies with direct access to each unit's maintenance
/// log and a quick-launch repair logging flow.
class MaintenanceHubScreen extends StatefulWidget {
  const MaintenanceHubScreen({
    super.key,
    this.api,
    this.workspace,
    this.startNewRepair = false,
  });

  final Api? api;
  final Workspace? workspace;
  final bool startNewRepair;

  @override
  State<MaintenanceHubScreen> createState() => _MaintenanceHubScreenState();
}

class _MaintenanceHubScreenState extends State<MaintenanceHubScreen> {
  late final Api _api = widget.api ?? Api();
  late final Workspace _workspace = widget.workspace ?? Workspace(_api);
  late Loading<List<TenancySummary>> _loading = _api.load(
    _load,
    retainKey: 'maintenance-hub:${_workspace.value}',
  );
  bool _autoOpened = false;
  bool _busy = false;

  Future<List<TenancySummary>> _load() async {
    await _workspace.refresh();
    final rows = await _api.tenancyWork(
      agencyId: _workspace.agency?.id,
      personal: _workspace.personal,
    );
    final sorted = [...rows]
      ..sort((a, b) {
        final caseCmp = b.maintenanceCases.compareTo(a.maintenanceCases);
        if (caseCmp != 0) return caseCmp;
        return a.property.toLowerCase().compareTo(b.property.toLowerCase());
      });
    if (widget.startNewRepair && !_autoOpened && sorted.isNotEmpty) {
      _autoOpened = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _startNewRepairFlow(sorted);
      });
    }
    return sorted;
  }

  Future<void> _refresh() async {
    final next = _api.load(
      _load,
      savedFirst: false,
      retainKey: 'maintenance-hub:${_workspace.value}',
    );
    setState(() => _loading = next);
    try {
      await next.fresh;
    } catch (_) {
      // Errors render in the stream builder.
    }
  }

  Future<void> _openTenancy(TenancySummary tenancy) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => TenancyScreen(tenancy: tenancy, api: _api),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _startNewRepairFlow(List<TenancySummary> tenancies) async {
    if (_busy || tenancies.isEmpty) return;
    if (tenancies.length == 1) {
      await _logRepairForTenancy(tenancies.first);
      return;
    }
    final picked = await showKiviloDrawer<TenancySummary>(
      context: context,
      builder: (drawerContext) {
        final kivilo = drawerContext.kivilo;
        final text = Theme.of(drawerContext).textTheme;
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Choose property for repair',
                  style: text.titleLarge?.copyWith(fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 12),
                ConstrainedBox(
                  constraints: BoxConstraints(
                    maxHeight: MediaQuery.sizeOf(drawerContext).height * 0.45,
                  ),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: tenancies.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (_, index) {
                      final item = tenancies[index];
                      return Card(
                        color: kivilo.surfaceRaised,
                        child: ListTile(
                          title: Text(item.property),
                          subtitle: Text('${item.tenant} · ${item.landlord}'),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => Navigator.of(drawerContext).pop(item),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
    if (!mounted || picked == null) return;
    await _logRepairForTenancy(picked);
  }

  Future<void> _logRepairForTenancy(TenancySummary summary) async {
    setState(() => _busy = true);
    try {
      final results = await Future.wait([
        _api.propertyAssets(summary.propertyId),
        _api.tenancy(summary.id),
      ]);
      if (!mounted) return;
      final assets = results[0] as List<PropertyAssetSummary>;
      final terms = results[1] as TenancyDetail;
      final id = await Navigator.of(context).push<String>(
        MaterialPageRoute(
          builder: (_) => NewMaintenanceCaseScreen(
            tenancyId: summary.id,
            assets: assets,
            api: _api,
            moveInDefects: terms.moveInDefects,
          ),
        ),
      );
      if (!mounted || id == null) return;
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => MaintenanceCaseScreen(caseId: id, api: _api),
        ),
      );
      if (mounted) await _refresh();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(plainError(error))),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(title: const Text('Maintenance log')),
      body: KiviloContent(
        maxWidth: 840,
        child: StreamBuilder<List<TenancySummary>>(
          stream: _loading.stream,
          builder: (context, snapshot) {
            if (!snapshot.hasData && !snapshot.hasError) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError) {
              return KiviloMessage(
                icon: Icons.cloud_off_outlined,
                title: 'Could not load maintenance log',
                body: plainError(snapshot.error!),
                actionLabel: 'Try again',
                onAction: _refresh,
              );
            }
            final tenancies = snapshot.data!;
            if (tenancies.isEmpty) {
              return KiviloMessage(
                icon: Icons.build_outlined,
                title: 'No active tenancies yet',
                body:
                    'Maintenance logs open once a check-in is active for a tenancy.',
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: _refresh,
                    child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: kiviloScreenPadding,
                      children: [
                        Text(
                          'Select a property to view repairs or log a new one.',
                          style: text.bodyMedium?.copyWith(
                            color: kivilo.inkSecondary,
                          ),
                        ),
                        const SizedBox(height: kiviloHeadingGap),
                        for (var i = 0; i < tenancies.length; i++) ...[
                          if (i > 0) const SizedBox(height: 10),
                          _TenancyRepairCard(
                            tenancy: tenancies[i],
                            onTap: _busy
                                ? null
                                : () => _openTenancy(tenancies[i]),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                Material(
                  color: BottomNavigationBarTheme.of(context).backgroundColor,
                  elevation:
                      BottomNavigationBarTheme.of(context).elevation ?? 8,
                  child: KiviloActionFooter(
                    child: FilledButton.icon(
                      onPressed:
                          _busy ? null : () => _startNewRepairFlow(tenancies),
                      icon: const Icon(Icons.add, size: 18),
                      label: Text(_busy ? 'Opening...' : 'Log a repair'),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _TenancyRepairCard extends StatelessWidget {
  const _TenancyRepairCard({required this.tenancy, required this.onTap});

  final TenancySummary tenancy;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final count = tenancy.maintenanceCases;
    return Card(
      color: kivilo.surface,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: count > 0 ? kivilo.amberSoft : kivilo.roseBlush,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.build_outlined,
                  size: 20,
                  color: count > 0 ? kivilo.amber : kivilo.accent,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      tenancy.property,
                      style: text.titleSmall?.copyWith(
                        color: kivilo.ink,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${tenancy.tenant} · ${tenancy.landlord}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodySmall?.copyWith(
                        color: kivilo.inkSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: count > 0 ? kivilo.amberSoft : kivilo.surfaceRaised,
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  count == 0
                      ? 'No repairs'
                      : '$count ${count == 1 ? 'repair' : 'repairs'}',
                  style: TextStyle(
                    color: count > 0 ? kivilo.amber : kivilo.inkSecondary,
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const SizedBox(width: 4),
              Icon(Icons.chevron_right, color: kivilo.inkSecondary, size: 18),
            ],
          ),
        ),
      ),
    );
  }
}
