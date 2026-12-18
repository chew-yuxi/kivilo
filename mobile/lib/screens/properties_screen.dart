import '../l10n/l10n.dart';

import 'package:flutter/material.dart';

import '../models/agency.dart';
import '../services/workspace.dart';
import '../ui/workspace_picker.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/play_billing.dart';
import '../services/product_events.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_illustration.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../models/property_work.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'cea_compliance_screen.dart';
import 'new_property_screen.dart';
import 'property_card.dart';
import 'property_screen.dart';
import 'new_inspection_screen.dart';
import 'new_tenancy_screen.dart';
import 'move_out_screen.dart';
import 'party_homes_screen.dart';
import 'renewal_reminders.dart';
import 'team_screen.dart';

/// Filters on a property's current stage. Archived and Recently deleted are separate
/// lists the server returns on their own, so choosing one fetches it.
enum PropertyFilter {
  all,
  readyToLease,
  inProgress,
  awaiting,
  checkOutDue,
  openRepairs,
  running,
  ended,
  archived(state: 'archived'),
  trash(state: 'trash');

  const PropertyFilter({this.state = 'active'});
  final String state;

  String get label => switch (this) {
    all => t.filterAll,
    readyToLease => 'Ready to lease',
    inProgress => t.filterInProgress,
    awaiting => t.statusAwaitingSignatures,
    checkOutDue => t.filterCheckOutDue,
    openRepairs => t.filterOpenRepairs,
    running => t.filterRunning,
    ended => t.filterEnded,
    archived => t.propertyArchived,
    trash => t.recentlyDeleted,
  };

  bool includes(PropertyWorkItem property) => switch (this) {
    all || archived || trash => true,
    readyToLease => property.stage == 'PRE_LEASE',
    inProgress => const {
      'CHECK_IN_IN_PROGRESS',
      'CHECK_OUT_IN_PROGRESS',
    }.contains(property.stage),
    awaiting => const {
      'CHECK_IN_AWAITING',
      'CHECK_OUT_AWAITING',
    }.contains(property.stage),
    checkOutDue => property.stage == 'CHECK_OUT_DUE',
    openRepairs => property.attention.openRepairs > 0,
    running => property.stage == 'RUNNING',
    ended => property.stage == 'ENDED',
  };
}

/// One card per property, at the stage of its newest term, in the chosen workspace.
class PropertiesScreen extends StatefulWidget {
  const PropertiesScreen({
    super.key,
    this.api,
    this.trackView = true,
    this.workspace,
    this.filterController,
  });
  final Workspace? workspace;
  final Api? api;
  final bool trackView;
  final ValueNotifier<PropertyFilter>? filterController;

  @override
  State<PropertiesScreen> createState() => _PropertiesScreenState();
}

class _PropertiesScreenState extends State<PropertiesScreen> {
  late final _api = widget.api ?? Api();
  late final _workspace = widget.workspace ?? Workspace(_api);
  late Loading<List<PropertyWorkItem>> _loading;

  final _search = TextEditingController();
  late PropertyFilter _filter =
      widget.filterController?.value ?? PropertyFilter.all;
  final ValueNotifier<int> _renewalsTick = ValueNotifier<int>(0);
  bool _creating = false;
  AgencySummary? get _agency => _workspace.agency;
  AgencyDetail? _teamDetail;
  String? _assigneeId;
  String? _workError;
  int _scope = 0;
  int _loadSeq = 0;
  late String _knownWorkspace = _workspace.value;
  List<PropertyWorkItem>? _lastProperties;

  String get _retainKey =>
      'properties:${_workspace.value}:${_assigneeId ?? 'all'}:${_filter.state}';
  String? get _initialRetainKey {
    final workspace = _workspace.profile != null
        ? _workspace.value
        : _api.rememberedWorkspace;
    if (workspace == null) return null;
    return 'properties:$workspace:${_assigneeId ?? 'all'}:${_filter.state}';
  }

  @override
  void initState() {
    super.initState();
    _workspace.addListener(_workspaceChanged);
    widget.filterController?.addListener(_externalFilterChanged);
    _loading = _api.load(
      _load,
      retainKey: _initialRetainKey,
      writeRetained: false,
    );
    _lastProperties = _loading.latest;
  }

  @override
  void dispose() {
    _workspace.removeListener(_workspaceChanged);
    widget.filterController?.removeListener(_externalFilterChanged);
    _search.dispose();
    _renewalsTick.dispose();
    super.dispose();
  }

  void _externalFilterChanged() {
    final next = widget.filterController?.value;
    if (next == null || next == _filter || !mounted) return;
    _selectFilter(next);
  }

  /// Home and this tab share the selection; Home swaps this tab out for a party's
  /// homes, so only a change between work workspaces reloads here.
  void _workspaceChanged() {
    if (!mounted || _workspace.value == _knownWorkspace) return;
    _knownWorkspace = _workspace.value;
    if (_workspace.party != null) return setState(() {});
    _assigneeId = null;
    _refresh(newScope: true);
  }

  Future<List<PropertyWorkItem>> _load() async {
    final seq = _loadSeq;
    final readingSaved = _api.readingSavedCopy;
    final previous = _workspace.value;
    await _workspace.refresh();
    if (!readingSaved && seq == _loadSeq) {
      _knownWorkspace = _workspace.value;
    }
    if (seq == _loadSeq && _workspace.value != previous) _assigneeId = null;
    final agency = _agency;
    AgencyDetail? detail;
    var detailFailed = false;
    if (agency != null) {
      try {
        detail = await _api.agency(agency.id);
      } on StateError {
        detail = null;
        detailFailed = true;
      }
    }
    if (seq == _loadSeq) {
      if (detail != null || agency == null || !readingSaved && !detailFailed) {
        _teamDetail = detail;
      }
      if (agency == null) {
        _assigneeId = null;
      } else if (detail != null) {
        if (!detail.canManage) {
          _assigneeId = null;
        } else if (_assigneeId != null &&
            !detail.members.any(
              (member) => member.active && member.stakeholderId == _assigneeId,
            )) {
          _assigneeId = null;
        }
      }
    }
    final rows = await _api.propertyWork(
      agencyId: agency?.id,
      personal: _workspace.personal,
      assigneeId: _assigneeId,
      state: _filter.state,
    );
    if (!readingSaved && seq == _loadSeq) {
      _lastProperties = rows;
      _api.retainView(_retainKey, rows);
    }
    return rows;
  }

  /// The same list keeps showing while it refreshes; a different list starts blank
  /// and shows its own saved copy, if there is one.
  Future<void> _refresh({bool newScope = false}) async {
    _loadSeq++;
    final next = _api.load(
      _load,
      savedFirst: newScope,
      retainKey: _initialRetainKey,
      writeRetained: false,
    );
    _renewalsTick.value += 1;
    setState(() {
      if (newScope) {
        _scope++;
        _lastProperties = null;
      }
      _loading = next;
      _workError = null;
    });
    try {
      await next.fresh;
    } catch (error) {
      // The list renders the failure; callback errors also need handling.
      if (mounted && identical(_loading, next)) {
        setState(() => _workError = plainError(error));
      }
    }
  }

  Future<void> _selectWorkspace(String value) async {
    try {
      // A changed selection reloads through the listener.
      await _workspace.select(value);
    } catch (error) {
      if (mounted) setState(() => _workError = plainError(error));
    }
  }

  Future<void> _teams() async {
    final selected = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => TeamScreen(api: _api, selectWorkspace: true),
      ),
    );
    if (!mounted) return;
    try {
      await _workspace.refresh();
      final before = _workspace.value;
      if (selected != null) await _workspace.select(selected);
      if (mounted && _workspace.value == before) await _refresh();
    } catch (error) {
      if (mounted) setState(() => _workError = plainError(error));
    }
  }

  Future<void> _createProperty() async {
    if (_creating) return;
    setState(() => _creating = true);
    try {
      await _loading.fresh;
      if (!mounted) return;
      final agency = _workspace.all
          ? _workspace.index.agencies.firstOrNull
          : _agency;
      final result = await Navigator.of(context).push<NewPropertyResult>(
        kiviloModalRoute(
          (_) => NewPropertyScreen(
            api: _api,
            initialAgency: agency,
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
                billing: AppleBilling.current ?? PlayBilling.current,
                promptUploadOnOpen: true,
              ),
            ),
          );
        case NewPropertyGoal.checkIn:
          final id = await Navigator.of(context).push<String>(
            kiviloModalRoute(
              (_) => NewInspectionScreen(
                api: _api,
                billing: AppleBilling.current ?? PlayBilling.current,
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
                billing: AppleBilling.current ?? PlayBilling.current,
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
              ),
            ),
          );
        case NewPropertyGoal.renewal:
        case NewPropertyGoal.ongoingTenancy:
          final created = await Navigator.of(context).push<Object?>(
            kiviloModalRoute(
              (_) => NewTenancyScreen(
                api: _api,
                billing: AppleBilling.current ?? PlayBilling.current,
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
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _openHandoverChoices() async {
    final choice = await showKiviloDrawer<String>(
      context: context,
      builder: (sheetContext) => KiviloDrawer(
        title: const Text('Start a handover'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FilledButton(
              onPressed: () => Navigator.pop(sheetContext, 'check_in'),
              child: Text(t.newCheckIn),
            ),
            const SizedBox(height: kiviloButtonGap),
            OutlinedButton(
              onPressed: () => Navigator.pop(sheetContext, 'check_out'),
              child: Text(t.startCheckOut),
            ),
          ],
        ),
      ),
    );
    if (!mounted || choice == null) return;
    await _create(moveOut: choice == 'check_out');
  }

  Future<void> _create({bool moveOut = false}) async {
    if (_creating) return;
    setState(() => _creating = true);
    try {
      await _loading.fresh;
      if (!mounted) return;
      final agency = _workspace.all
          ? _workspace.index.agencies.firstOrNull
          : _agency;
      final id = await Navigator.of(context).push<String>(
        MaterialPageRoute(
          builder: (_) => moveOut
              ? MoveOutScreen(
                  api: _api,
                  billing: AppleBilling.current ?? PlayBilling.current,
                  agency: agency,
                  country: _workspace.profile?.country ?? 'SG',
                )
              : NewInspectionScreen(
                  api: _api,
                  billing: AppleBilling.current ?? PlayBilling.current,
                  initialAgency: agency,
                  country: _workspace.profile?.country ?? 'SG',
                ),
        ),
      );
      if (!mounted || id == null) return;
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          builder: (_) => InspectionScreen(id: id, api: _api),
        ),
      );
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _openProperty(String id) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => PropertyScreen(propertyId: id, api: _api),
      ),
    );
    if (mounted) await _refresh();
  }

  void _selectFilter(PropertyFilter filter) {
    final refetch = filter.state != _filter.state;
    setState(() => _filter = filter);
    if (widget.filterController != null &&
        widget.filterController!.value != filter) {
      widget.filterController!.value = filter;
    }
    if (refetch) _refresh(newScope: true);
  }

  @override
  Widget build(BuildContext context) =>
      // Opened on its own (an older notification) while the saved choice is a party's
      // homes: show those, as the tab would.
      widget.workspace == null && _workspace.party != null
      ? PartyHomesScreen(
          key: ValueKey(_workspace.party),
          api: _api,
          workspace: _workspace,
        )
      : _work(context);

  Widget _work(BuildContext context) => ProductScreen(
    screen: ProductScreenName.inspections,
    active: widget.trackView,
    child: Scaffold(
      appBar: ModalRoute.of(context)?.canPop == true ? AppBar() : null,
      // Use the same Material surface and default elevation as BottomNavigationBar.
      bottomNavigationBar: Material(
        color: BottomNavigationBarTheme.of(context).backgroundColor,
        elevation: BottomNavigationBarTheme.of(context).elevation ?? 8.0,
        child: KiviloActionFooter(
          child: KiviloButtonRow(
            stackBelowWidth: 270,
            children: [
              FilledButton(
                onPressed: _creating ? null : _createProperty,
                child: const Text(
                  'New property',
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              OutlinedButton(
                onPressed: _creating ? null : _openHandoverChoices,
                child: const Text(
                  'Handover',
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: KiviloContent(
          maxWidth: 1200,
          child: RefreshIndicator(
            onRefresh: _refresh,
            child: StreamBuilder<List<PropertyWorkItem>>(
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
                if (snapshot.hasData && snapshot.data != null) {
                  _lastProperties = snapshot.data;
                }
                final effectiveProperties =
                    snapshot.data ??
                    (snapshot.hasError && !refusal ? _lastProperties : null);
                if (snapshot.hasError &&
                    (effectiveProperties == null || refusal)) {
                  return KiviloMessage(
                    icon: Icons.cloud_off_outlined,
                    title: t.couldNotLoadProperties,
                    body: plainError(snapshot.error!),
                    actionLabel: t.tryAgain,
                    onAction: _refresh,
                    extra: _workspace.all
                        ? null
                        : Padding(
                            padding: const EdgeInsets.only(
                              top: kiviloButtonGap,
                            ),
                            child: OutlinedButton(
                              onPressed: () => _selectWorkspace('all'),
                              child: Text(t.showAllMyWork),
                            ),
                          ),
                  );
                }

                if (effectiveProperties == null) {
                  return const KiviloListSkeleton(rows: 4);
                }
                final kivilo = context.kivilo;
                final properties = effectiveProperties;
                final query = _search.text.trim().toLowerCase().replaceAll(
                  RegExp(r'[\s_-]+'),
                  ' ',
                );
                final visible = properties.where((property) {
                  final text =
                      '${property.address} ${property.tenant} ${property.stageLabel}'
                          .toLowerCase()
                          .replaceAll(RegExp(r'[\s_-]+'), ' ');
                  return _filter.includes(property) && text.contains(query);
                }).toList();
                final visibleFilters = [
                  for (final filter in PropertyFilter.values)
                    if (filter == PropertyFilter.all ||
                        filter == PropertyFilter.archived ||
                        filter == PropertyFilter.trash ||
                        filter == _filter ||
                        (_filter.state == 'active' &&
                            properties.any(filter.includes)))
                      filter,
                ];
                final selectedFilterIndex = visibleFilters.indexOf(_filter);
                return LayoutBuilder(
                  builder: (context, constraints) {
                    final available = constraints.maxWidth - 32;
                    final columns = available >= 680 ? 2 : 1;
                    final cardWidth =
                        (available - (columns - 1) * 16) / columns;
                    return ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: kiviloScreenPadding,
                      children: [
                        Text(
                          t.settingsProperties,
                          style: Theme.of(context).textTheme.headlineMedium,
                        ),
                        const SizedBox(height: 16),
                        WorkspacePicker(
                          workspace: _workspace,
                          onChanged: _selectWorkspace,
                          onTeams: _teams,
                        ),
                        if (_teamDetail?.canManage == true) ...[
                          const SizedBox(height: 12),
                          KiviloSelectField<String?>(
                            label: t.inspectionsResponsibleAgent,
                            value: _assigneeId,
                            options: [
                              KiviloSelectOption<String?>(
                                value: null,
                                label: t.inspectionsAllAgents,
                              ),
                              for (final member in _teamDetail!.members.where(
                                (member) => member.active,
                              ))
                                KiviloSelectOption<String?>(
                                  value: member.stakeholderId,
                                  label: member.name,
                                ),
                            ],
                            onChanged: (value) {
                              setState(() => _assigneeId = value);
                              _refresh(newScope: true);
                            },
                          ),
                          const SizedBox(height: 8),
                          Text(t.inspectionsTeamNote),
                        ],
                        if (_workError != null) ...[
                          const SizedBox(height: 12),
                          Text(
                            _workError!,
                            style: TextStyle(color: kivilo.red),
                          ),
                        ],
                        RenewalReminders(
                          refreshTrigger: _renewalsTick,
                          api: _api,
                          onRenewed: _refresh,
                          agencyId: _agency?.id,
                          personal: _workspace.personal,
                        ),
                        if (_api.offlineCopy) ...[
                          const SizedBox(height: 18),
                          KiviloNotice(
                            tone: KiviloTone.warning,
                            child: Row(
                              children: [
                                Icon(
                                  Icons.cloud_off_outlined,
                                  color: kivilo.amber,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    t.inspectionsOffline,
                                    style: Theme.of(
                                      context,
                                    ).textTheme.bodyMedium,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 16),
                        if (properties.isNotEmpty ||
                            _filter.state != 'active') ...[
                          TextField(
                            controller: _search,
                            onChanged: (_) => setState(() {}),
                            textInputAction: TextInputAction.search,
                            onSubmitted: (_) =>
                                FocusScope.of(context).unfocus(),
                            decoration: InputDecoration(
                              labelText: t.searchProperties,
                              hintText: t.addressTenantOrStage,
                              suffixIcon: _search.text.isEmpty
                                  ? null
                                  : IconButton(
                                      tooltip: t.inspectionsClearSearch,
                                      onPressed: () => setState(_search.clear),
                                      icon: const Icon(Icons.close),
                                    ),
                            ),
                          ),
                          const SizedBox(height: 12),
                        ],
                        KiviloViewTabs(
                          labels: [
                            for (final filter in visibleFilters) filter.label,
                          ],
                          counts: [
                            for (final filter in visibleFilters)
                              filter.state != 'active' ||
                                      _filter.state != 'active'
                                  ? null
                                  : '${properties.where(filter.includes).length}',
                          ],
                          selected: selectedFilterIndex < 0
                              ? 0
                              : selectedFilterIndex,
                          onChanged: (index) =>
                              _selectFilter(visibleFilters[index]),
                        ),
                        const SizedBox(height: 16),
                        if (properties.isEmpty &&
                            _filter == PropertyFilter.all)
                          _messageCard()
                        else ...[
                          Text(
                            '${visible.length} ${visible.length == 1 ? t.property : t.properties}'
                            '${query.isNotEmpty || _filter != PropertyFilter.all ? t.found : ''}',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                          const SizedBox(height: 8),
                          if (visible.isEmpty)
                            Card(
                              child: Padding(
                                padding: const EdgeInsets.all(24),
                                child: Column(
                                  children: [
                                    Icon(
                                      _filter == PropertyFilter.trash
                                          ? Icons.delete_outline
                                          : Icons.inventory_2_outlined,
                                      size: 32,
                                      color: kivilo.inkSecondary,
                                    ),
                                    const SizedBox(height: 12),
                                    Text(
                                      _filter == PropertyFilter.trash
                                          ? t.nothingInRecentlyDeleted
                                          : _filter == PropertyFilter.archived
                                          ? t.noArchivedProperties
                                          : t.noMatchingProperties,
                                      textAlign: TextAlign.center,
                                      style: Theme.of(
                                        context,
                                      ).textTheme.titleMedium,
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      _filter == PropertyFilter.trash
                                          ? 'Deleted drafts stay here for 30 days before permanent removal.'
                                          : _filter == PropertyFilter.archived
                                          ? 'Archived properties stay out of active work while keeping all reports available.'
                                          : t.tryAnotherAddressOrTenantOrChange,
                                      textAlign: TextAlign.center,
                                    ),
                                    const SizedBox(height: 12),
                                    SizedBox(
                                      width: double.infinity,
                                      child: TextButton(
                                        style: kiviloTertiaryStyle(context),
                                        onPressed: () {
                                          _search.clear();
                                          _selectFilter(PropertyFilter.all);
                                        },
                                        child: Text(t.homeShowAllProperties),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          if (visible.isNotEmpty)
                            columns == 1
                                ? Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      for (var i = 0; i < visible.length; i++) ...[
                                        if (i > 0)
                                          Divider(
                                            height: 1,
                                            thickness: 0.6,
                                            indent: 86,
                                            color:
                                                Theme.of(context).brightness ==
                                                    Brightness.dark
                                                ? Colors.white.withValues(
                                                    alpha: 0.08,
                                                  )
                                                : kivilo.hairline,
                                          ),
                                        _propertyCard(visible[i]),
                                      ],
                                    ],
                                  )
                                : Wrap(
                                    spacing: 16,
                                    runSpacing: 16,
                                    children: [
                                      for (final property in visible)
                                        SizedBox(
                                          width: cardWidth,
                                          child: _propertyCard(property),
                                        ),
                                    ],
                                  ),
                        ],
                      ],
                    );
                  },
                );
              },
            ),
          ),
        ),
      ),
    ),
  );

  Widget _propertyCard(PropertyWorkItem property) =>
      PropertyCard(property: property, onTap: () => _openProperty(property.id));

  Widget _messageCard() => Card(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          const KiviloIllustration(
            scene: KiviloScene.handover,
            width: 200,
            height: 120,
          ),
          const SizedBox(height: 14),
          Text(
            t.homeNoProperties,
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 4),
          Text(
            _api.offlineCopy
                ? t.inspectionsEmptyOffline
                : t.inspectionsEmptyDetail,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodyMedium,
          ),
        ],
      ),
    ),
  );
}
