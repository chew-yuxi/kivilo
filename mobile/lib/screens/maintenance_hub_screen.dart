import 'package:flutter/material.dart';

import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/workspace.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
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
    this.embedded = false,
    this.onBackToProperties,
  });

  final Api? api;
  final Workspace? workspace;
  final bool startNewRepair;
  final bool embedded;
  final VoidCallback? onBackToProperties;

  @override
  State<MaintenanceHubScreen> createState() => _MaintenanceHubScreenState();
}

class _MaintenanceHubScreenState extends State<MaintenanceHubScreen> {
  late final Api _api = widget.api ?? Api();
  late final Workspace _workspace = widget.workspace ?? Workspace(_api);
  late Loading<List<TenancySummary>> _loading = _api.load(
    _load,
    retainKey: _initialRetainKey,
    writeRetained: false,
  );
  bool _autoOpened = false;
  bool _busy = false;
  int _scope = 0;
  int _loadSeq = 0;
  bool _hydratingWorkspace = false;
  late String _knownWorkspace = _workspace.value;

  String get _retainKey => 'maintenance-hub:${_workspace.value}';
  String? get _initialRetainKey {
    final workspace = _workspace.profile != null
        ? _workspace.value
        : _api.rememberedWorkspace;
    if (workspace == null) return null;
    return 'maintenance-hub:$workspace';
  }

  @override
  void initState() {
    super.initState();
    _workspace.addListener(_workspaceChanged);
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

  Future<List<TenancySummary>> _load() async {
    final seq = _loadSeq;
    final readingSaved = _api.readingSavedCopy;
    late final List<TenancySummary> rows;
    if (_workspace.profile == null) {
      _hydratingWorkspace = true;
      try {
        await _workspace.refresh();
      } finally {
        _hydratingWorkspace = false;
        _knownWorkspace = _workspace.value;
      }
      rows = await _api.tenancyWork(
        agencyId: _workspace.agency?.id,
        personal: _workspace.personal,
      );
    } else {
      final (_, work) = await (
        _workspace.refresh(),
        _api.tenancyWork(
          agencyId: _workspace.agency?.id,
          personal: _workspace.personal,
        ),
      ).wait;
      rows = work;
    }
    final sorted = [...rows]
      ..sort((a, b) {
        final caseCmp = b.maintenanceCases.compareTo(a.maintenanceCases);
        if (caseCmp != 0) return caseCmp;
        return a.property.toLowerCase().compareTo(b.property.toLowerCase());
      });
    if (!readingSaved && seq == _loadSeq) {
      _api.retainView(_retainKey, sorted);
    }
    if (widget.startNewRepair && !_autoOpened && sorted.isNotEmpty) {
      _autoOpened = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _startNewRepairFlow(sorted);
      });
    }
    return sorted;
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
      if (newScope) _scope++;
      _loading = next;
    });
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
                  child: Card(
                    color: kivilo.surfaceRaised,
                    clipBehavior: Clip.antiAlias,
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: tenancies.length,
                      separatorBuilder: (_, _) => Divider(
                        height: 1,
                        indent: 16,
                        endIndent: 16,
                        color: kivilo.hairline,
                      ),
                      itemBuilder: (_, index) {
                        final item = tenancies[index];
                        return ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 4,
                          ),
                          title: Text(item.property),
                          subtitle: Text(
                            '${item.tenant}, ${item.landlord}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: Icon(
                            Icons.chevron_right,
                            color: kivilo.inkSubtle,
                          ),
                          onTap: () => Navigator.of(drawerContext).pop(item),
                        );
                      },
                    ),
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
        kiviloModalRoute(
          (_) => NewMaintenanceCaseScreen(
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
    final bodyContent = KiviloContent(
      maxWidth: 840,
      child: StreamBuilder<List<TenancySummary>>(
        key: ValueKey(_scope),
        initialData: _loading.latest,
        stream: _loading.stream,
        builder: (context, snapshot) {
          final refusal =
              snapshot.hasError &&
              snapshot.error is ApiFailure &&
              const {401, 403, 404}.contains(
                (snapshot.error as ApiFailure).statusCode,
              );
          if (snapshot.hasError && (!snapshot.hasData || refusal)) {
            return RefreshIndicator(
              onRefresh: _refresh,
              child: KiviloMessage(
                icon: Icons.cloud_off_outlined,
                title: 'Could not load maintenance log',
                body: plainError(snapshot.error!),
                actionLabel: 'Try again',
                onAction: _refresh,
              ),
            );
          }
          if (!snapshot.hasData) {
            return const KiviloListSkeleton(rows: 4);
          }
          final tenancies = snapshot.data!;
          if (tenancies.isEmpty) {
            return RefreshIndicator(
              onRefresh: _refresh,
              child: KiviloMessage(
                icon: Icons.build_outlined,
                title: 'No active tenancies yet',
                body:
                    'You can log repairs once a property has a current tenancy. A check-in report is not needed.',
                actionLabel: 'Back to properties',
                onAction: () => widget.embedded
                    ? widget.onBackToProperties?.call()
                    : Navigator.of(context).maybePop(),
              ),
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
                      if (widget.embedded) ...[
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
                                child: Icon(
                                  Icons.build_outlined,
                                  size: 20,
                                  color: kivilo.accent,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                'Maintenance log',
                                style: text.headlineMedium,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                      ],
                      Text(
                        'Select a property to view repairs or log a new one.',
                        style: text.bodyMedium?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                      const SizedBox(height: kiviloHeadingGap),
                      Card(
                        color: kivilo.surface,
                        clipBehavior: Clip.antiAlias,
                        child: Column(
                          children: [
                            for (var i = 0; i < tenancies.length; i++) ...[
                              if (i > 0)
                                Divider(
                                  height: 1,
                                  indent: 68,
                                  endIndent: 16,
                                  color: kivilo.hairline,
                                ),
                              _TenancyRepairRow(
                                tenancy: tenancies[i],
                                onTap: _busy
                                    ? null
                                    : () => _openTenancy(tenancies[i]),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: kivilo.canvas,
                  border: Border(top: BorderSide(color: kivilo.hairline)),
                ),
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
    );
    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: widget.embedded
          ? null
          : AppBar(title: const Text('Maintenance log')),
      body: widget.embedded
          ? SafeArea(bottom: false, child: bodyContent)
          : bodyContent,
    );
  }
}

class _TenancyRepairRow extends StatelessWidget {
  const _TenancyRepairRow({required this.tenancy, required this.onTap});

  final TenancySummary tenancy;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final count = tenancy.maintenanceCases;
    final hasRepairs = count > 0;
    final textScale = MediaQuery.textScalerOf(context).scale(14) / 14;
    final countBadge = Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: hasRepairs ? kivilo.amberSoft : kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        count == 0
            ? 'No repairs'
            : '$count ${count == 1 ? 'repair' : 'repairs'}',
        style: text.labelMedium?.copyWith(
          color: hasRepairs ? kivilo.amber : kivilo.inkSecondary,
          fontWeight: FontWeight.w600,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    );
    return LayoutBuilder(
      builder: (context, constraints) {
        final stackBadge = constraints.maxWidth < 340 || textScale > 1.25;
        return InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
            child: Row(
              crossAxisAlignment: stackBadge
                  ? CrossAxisAlignment.start
                  : CrossAxisAlignment.center,
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: hasRepairs ? kivilo.amberSoft : kivilo.surfaceRaised,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    Icons.build_outlined,
                    size: 20,
                    color: hasRepairs ? kivilo.amber : kivilo.inkSecondary,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        tenancy.property,
                        style: text.titleMedium?.copyWith(color: kivilo.ink),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${tenancy.tenant}, ${tenancy.landlord}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                      if (stackBadge) ...[
                        const SizedBox(height: 8),
                        countBadge,
                      ],
                    ],
                  ),
                ),
                if (!stackBadge) ...[
                  const SizedBox(width: 8),
                  countBadge,
                ],
                const SizedBox(width: 4),
                Icon(Icons.chevron_right, color: kivilo.inkSubtle, size: 18),
              ],
            ),
          ),
        );
      },
    );
  }
}
