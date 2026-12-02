import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/home_tasks.dart';
import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/workspace.dart';
import '../ui/workspace_picker.dart';
import '../services/product_events.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/handover_guide.dart';
import '../ui/kivilo_illustration.dart';
import '../ui/marketing_icon.dart';
import 'cdd_screen.dart';
import 'country_screen.dart';
import 'inspection_screen.dart';
import 'home_tasks.dart';
import 'party_homes_screen.dart';
import 'patch_ready_notice.dart';
import 'properties_screen.dart';
import 'new_inspection_screen.dart';
import 'move_out_screen.dart';
import 'marketing_photos_screen.dart';
import 'new_property_screen.dart';
import 'notifications_screen.dart';
import 'property_screen.dart';
import 'service_directory_screen.dart';
import 'settings_screen.dart';
import 'studio_screen.dart';
import 'team_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, this.api});
  final Api? api;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final _api = widget.api ?? Api();
  late final _workspace = Workspace(_api)..addListener(_contextChanged);
  final _dismissed = ValueNotifier<Set<String>>({});
  final _propertiesFilter = ValueNotifier<PropertyFilter>(PropertyFilter.all);
  late final _reminderOwner = _api.currentOwnerId;
  late final _remindersReady = _api.dismissedInspectionReminders(_reminderOwner).then((ids) {
    if (mounted) _dismissed.value = ids;
  });
  Future<void> _reminderWrites = Future.value();
  late Loading<HomeTasks> _loading = _api.load(_load);

  /// Bumped when the context changes, so one context's work never shows while
  /// another's loads.
  int _scope = 0;
  int _tab = 0;
  final Set<String> _visitedTabs = {'home'};

  List<String> get _tabs => _workspace.party != null
      ? const ['home', 'properties', 'account']
      : const ['home', 'properties', 'studio', 'account'];

  int get _activeTabIndex => _tab.clamp(0, _tabs.length - 1);

  @override
  void dispose() {
    _workspace.removeListener(_contextChanged);
    _dismissed.dispose();
    _propertiesFilter.dispose();
    super.dispose();
  }

  Future<HomeTasks> _load() async {
    await _remindersReady;
    final previousParty = _workspace.party;
    await _workspace.refresh();
    // Only a profile that was read, fresh or saved, can say the question is unanswered;
    // one that could not be read at all leaves Home as it always was.
    final profile = _workspace.profile;
    final ask =
        profile != null && profile.country == null && _workspace.hasWork;
    if (mounted && (ask != _askCountry || _workspace.party != previousParty)) {
      setState(() => _askCountry = ask);
    }
    return _fetch();
  }

  /// Where the agent works, asked once before Home and kept from then on.
  bool _askCountry = false;

  void _countrySaved(UserProfile profile) => setState(() {
    _workspace.profile = profile;
    _askCountry = false;
  });

  /// The tasks for the context selected now. "View all" reads the same route.
  Future<HomeTasks> _fetch() async {
    final party = _workspace.party;
    try {
      return await _api.homeTasks(
        context: party == null ? 'work' : party.toLowerCase(),
        agencyId: party == null ? _workspace.agency?.id : null,
        personal: party == null && _workspace.personal,
      );
    } on ApiFailure catch (error) {
      // No connection and no Home saved yet: an app updated while offline. Its
      // inspectors still need their unfinished reports, which the work list before
      // Home saved on this phone. Any answer from the server is shown as it is.
      if (error.statusCode != null || party != null) rethrow;
      final saved = await _api.inspections();
      return HomeTasks(
        tasks: [
          for (final inspection in saved)
            if (inspection.status != 'AWAITING_SIGNATURE' &&
                inspection.status != 'COMPLETED')
              HomeTask(
                id: 'inspection:${inspection.id}',
                group: 'ACTION',
                kind: 'CONTINUE_INSPECTION',
                capacity: 'AGENT',
                propertyId: '',
                property: inspection.property,
                tenancyId: inspection.tenancyId ?? '',
                title: inspection.kind == 'CHECK_OUT'
                    ? t.continueTheCheckOut
                    : t.continueTheCheckIn,
                person: inspection.tenant,
                href: '/inspections/${inspection.id}',
              ),
        ],
      );
    }
  }

  void _contextChanged() {
    if (mounted) _refresh(newScope: true);
  }

  Future<void> _selectWorkspace(String value) async {
    try {
      await _workspace.select(value);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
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
      // A changed selection refreshes through the listener.
      if (mounted && _workspace.value == before) await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  /// The same context keeps showing while it refreshes; another starts blank and
  /// shows its own saved copy, if there is one.
  Future<void> _refresh({bool newScope = false}) async {
    final next = _api.load(_load, savedFirst: newScope);
    setState(() {
      _loading = next;
      if (newScope) _scope++;
    });
    try {
      await next.fresh;
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _clientChecks() async {
    await Navigator.of(
      context,
    ).push<void>(MaterialPageRoute(builder: (_) => CddListScreen(api: _api)));
    if (mounted) await _refresh();
  }

  /// Whether Home offers client checks (the work context), from the latest Home answer.
  bool _dueDiligence = false;

  /// Client checks left on the Free plan; null on Pro.
  int? _freeChecksLeft;

  Future<void> _createProperty() async {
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
        final id = await Navigator.of(context).push<String>(
          MaterialPageRoute(
            builder: (_) => NewInspectionScreen(
              api: _api,
              initialProperty: result.toStartableProperty(),
              offerVerification:
                  _dueDiligence &&
                  (_freeChecksLeft == null || _freeChecksLeft! >= 2),
              freeChecksLeft: _freeChecksLeft,
              country: result.country,
              initialAgency: _workspace.all
                  ? _workspace.index.agencies.firstOrNull
                  : _workspace.agency,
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

  Future<void> _create({bool moveOut = false}) async {
    final id = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => moveOut ? MoveOutScreen(api: _api, agency: (_workspace.all ? _workspace.index.agencies.firstOrNull : _workspace.agency), country: _workspace.profile?.country ?? 'SG') : NewInspectionScreen(
          api: _api,
          // Verifying both parties takes two checks.
          offerVerification:
              _dueDiligence &&
              (_freeChecksLeft == null || _freeChecksLeft! >= 2),
          freeChecksLeft: _freeChecksLeft,
          country: _workspace.profile?.country ?? 'SG',
          initialAgency: _workspace.all
              ? _workspace.index.agencies.firstOrNull
              : _workspace.agency,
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
  }

  Future<void> _open(HomeTask task) async {
    await openHomeTask(context, _api, task);
    if (mounted) await _refresh();
  }

  // Save rapid dismissals and Undo in tap order, including from the full task list.
  void _setDismissed(HomeTask task, bool hidden) {
    _reminderWrites = _reminderWrites.then((_) async {
      if (!mounted || _dismissed.value.contains(task.id) == hidden) return;
      final ids = {..._dismissed.value};
      if (hidden) {
        ids.add(task.id);
      } else {
        ids.remove(task.id);
      }
      try {
        await _api.saveDismissedInspectionReminders(_reminderOwner, ids);
      } catch (error) {
        if (mounted) {
          ScaffoldMessenger.of(context)
            ..removeCurrentSnackBar()
            ..showSnackBar(SnackBar(
              content: Text(plainError(error)),
              action: SnackBarAction(
                label: t.retry,
                onPressed: () => _setDismissed(task, hidden),
              ),
            ));
        }
        return;
      }
      if (!mounted) return;
      setState(() => _dismissed.value = ids);
      if (hidden) {
        ScaffoldMessenger.of(context)
          ..removeCurrentSnackBar()
          ..showSnackBar(SnackBar(
            content: Text(t.homeReminderDismissed),
            duration: const Duration(seconds: 6),
            persist: MediaQuery.accessibleNavigationOf(context),
            action: SnackBarAction(
              label: t.undo,
              onPressed: () => _setDismissed(task, false),
            ),
          ));
      }
    });
  }

  Future<void> _viewAll(String group, {bool includeDrafts = true}) async {
    final fetch = _fetch;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => HomeTaskListScreen(
          api: _api,
          group: group,
          fetch: fetch,
          dismissed: _dismissed,
          onDismiss: (task) => _setDismissed(task, true),
          includeInspectionReminders: includeDrafts,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  void _openProperties(PropertyFilter filter) {
    _propertiesFilter.value = filter;
    _selectTab(1);
  }

  void _selectTab(int index) {
    if (index == _tab) return;
    setState(() {
      _tab = index;
      _visitedTabs.add(_tabs[index]);
    });
  }

  @override
  Widget build(BuildContext context) => _askCountry
      ? CountryScreen(api: _api, onSaved: _countrySaved)
      : _home(context);

  Widget _home(BuildContext context) => ListenableBuilder(
    listenable: _workspace,
    builder: (context, _) => ProductScreen(
      screen: switch (_tabs[_activeTabIndex]) {
        'properties' => ProductScreenName.inspections,
        'account' => ProductScreenName.account,
        _ => null,
      },
      child: LayoutBuilder(
      builder: (context, constraints) {
        final tablet = constraints.maxWidth >= kiviloTabletBreakpoint;
        return Scaffold(
          appBar: _tab == 0
              ? AppBar(
                  centerTitle: false,
                  titleSpacing: 16,
                  title: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      KiviloMark(size: 28),
                      SizedBox(width: 10),
                      Text(t.homeTitle),
                    ],
                  ),
                  actions: [
                    IconButton(
                      tooltip: t.notifications,
                      icon: const Icon(Icons.notifications_none_outlined),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => NotificationsScreen(api: _api),
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: t.homeUrgentServices,
                      icon: const Icon(Icons.home_repair_service_outlined),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const ServiceDirectoryScreen(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                  ],
                )
              : null,
          body: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Keep the content in the same slot when an iPad window is resized.
              SafeArea(
                top: _tab != 0,
                child: tablet
                    ? NavigationRail(
                        selectedIndex: _activeTabIndex,
                        onDestinationSelected: _selectTab,
                        labelType: NavigationRailLabelType.all,
                        destinations: [
                          for (final tab in _tabs)
                            switch (tab) {
                              'properties' => NavigationRailDestination(
                                icon: Icon(Icons.apartment_rounded),
                                selectedIcon: Icon(Icons.apartment_rounded),
                                label: Text(t.settingsProperties),
                              ),
                              'studio' => const NavigationRailDestination(
                                icon: MarketingIcon(),
                                selectedIcon: MarketingIcon(filled: true),
                                label: Text('Marketing'),
                              ),
                              'account' => NavigationRailDestination(
                                icon: Icon(Icons.person_outline),
                                selectedIcon: Icon(Icons.person),
                                label: Text(t.settingsAccount),
                              ),
                              _ => NavigationRailDestination(
                                icon: Icon(Icons.home_outlined),
                                selectedIcon: Icon(Icons.home),
                                label: Text(t.homeTitle),
                              ),
                            },
                        ],
                      )
                    : const SizedBox.shrink(),
              ),
              Expanded(
                child: IndexedStack(
                  index: _activeTabIndex,
                  children: [
                    for (final tab in _tabs)
                      KeyedSubtree(
                        key: ValueKey('main-tab-$tab'),
                        child: !_visitedTabs.contains(tab)
                            ? const SizedBox.shrink()
                            : switch (tab) {
                                'properties' =>
                                  _workspace.party == null
                                      ? PropertiesScreen(
                                          api: _api,
                                          trackView: false,
                                          workspace: _workspace,
                                          filterController: _propertiesFilter,
                                        )
                                      : PartyHomesScreen(
                                          key: ValueKey(_workspace.party),
                                          api: _api,
                                          workspace: _workspace,
                                        ),
                                'studio' => StudioScreen(
                                  api: _api,
                                  workspace: _workspace,
                                ),
                                'account' => SettingsScreen(
                                  api: _api,
                                  trackView: false,
                                  onCountryChanged: (profile) => setState(
                                    () => _workspace.profile = profile,
                                  ),
                                  onStartCheckIn: _workspace.hasWork
                                      ? null
                                      : _create,
                                ),
                                _ => _overview(),
                              },
                      ),
                  ],
                ),
              ),
            ],
          ),
          bottomNavigationBar: tablet
              ? null
              : BottomNavigationBar(
                  useLegacyColorScheme: false,
                  currentIndex: _activeTabIndex,
                  onTap: _selectTab,
                  items: [
                    for (final tab in _tabs)
                      switch (tab) {
                        'properties' => BottomNavigationBarItem(
                          icon: Icon(Icons.apartment_rounded),
                          activeIcon: Icon(Icons.apartment_rounded),
                          label: t.settingsProperties,
                        ),
                        'studio' => const BottomNavigationBarItem(
                          icon: MarketingIcon(),
                          activeIcon: MarketingIcon(filled: true),
                          label: 'Marketing',
                        ),
                        'account' => BottomNavigationBarItem(
                          icon: Icon(Icons.person_outline),
                          activeIcon: Icon(Icons.person),
                          label: t.settingsAccount,
                        ),
                        _ => BottomNavigationBarItem(
                          icon: Icon(Icons.home_outlined),
                          activeIcon: Icon(Icons.home),
                          label: t.homeTitle,
                        ),
                      },
                  ],
                ),
        );
      },
    ),
    ),
  );

  Widget _overview() => KiviloContent(
    maxWidth: 1200,
    child: RefreshIndicator(
      onRefresh: _refresh,
      child: StreamBuilder<HomeTasks>(
        key: ValueKey(_scope),
        stream: _loading.stream,
        builder: (context, snapshot) {
          // A failure is never shown as an empty list: there is no all-clear here.
          if (snapshot.hasError) {
            return KiviloMessage(
              icon: Icons.cloud_off_outlined,
              title: t.couldNotLoadYourTasks,
              body: plainError(snapshot.error!),
              actionLabel: t.tryAgain,
              onAction: _refresh,
              extra: _workspace.party != null || _workspace.all
                  ? null
                  : Padding(
                      padding: const EdgeInsets.only(top: kiviloButtonGap),
                      child: OutlinedButton(
                        onPressed: () => _selectWorkspace('all'),
                        child: Text(t.showAllMyWork),
                      ),
                    ),
            );
          }

          // A spinner only when there is nothing to show yet.
          if (!snapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final data = snapshot.data!;
          // Client checks are CEA due diligence, Singapore's: an agent who works in
          // Malaysia is not offered them.
          _dueDiligence =
              data.dueDiligence && _workspace.profile?.country != 'MY';
          _freeChecksLeft = data.dueDiligenceCounts?.freeLeft;
          final text = Theme.of(context).textTheme;
          final work = _workspace.party == null;
          final firstUse = work && !_workspace.contexts.work;
          final summary = data.effectiveSummary;
          final openDrafts = data.tasks.where(
            (task) => work && !firstUse &&
                task.isInspectionReminder && !_dismissed.value.contains(task.id),
          );
          final latestDraft = openDrafts.isEmpty
              ? null
              : openDrafts.reduce(
                  (a, b) => (b.date ?? '').compareTo(a.date ?? '') > 0 ? b : a,
                );
          final name = _workspace.profile?.name.trim() ?? '';
          final firstName = name.split(RegExp(r'\s+')).first;
          final hour = DateTime.now().hour;
          final greeting = hour < 12
              ? t.homeGoodMorning
              : hour < 18
              ? t.homeGoodAfternoon
              : t.homeGoodEvening;
          // In the agent dashboard, open draft reports are summarised in the Condition
          // reports card (plus a compact resume link) rather than repeated row by row.
          final groups = [
            for (final group in homeTaskGroups.keys)
              if (data
                  .group(
                    group,
                    dismissed: _dismissed.value,
                    includeInspectionReminders: !work,
                  )
                  .isNotEmpty)
                group,
          ];
          final hasDashboardActivity =
              work &&
              (!summary.isEmpty ||
                  (_dueDiligence &&
                      data.dueDiligenceCounts != null &&
                      (data.dueDiligenceCounts!.needsYou > 0 ||
                          data.dueDiligenceCounts!.waiting > 0)));
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: kiviloScreenPadding,
            children: [
              Text(
                firstName.isEmpty ? greeting : '$greeting, $firstName',
                style: text.headlineMedium,
              ),
              if (_workspace.party != null) ...[
                const SizedBox(height: 4),
                Text(
                  _workspace.party == 'LANDLORD'
                      ? t.tasksForYourProperties
                      : t.tasksForYourRentedHomes,
                  style: text.bodyMedium,
                ),
              ],
              if (work && _tab == 0) const HomePatchNotice(),
              if (_workspace.showPicker) ...[
                const SizedBox(height: 16),
                WorkspacePicker(
                  workspace: _workspace,
                  onChanged: _selectWorkspace,
                  onTeams: _teams,
                ),
              ],
              if (_api.offlineCopy) ...[
                const SizedBox(height: 12),
                KiviloNotice(
                  tone: KiviloTone.warning,
                  child: Text(t.offlineShowingTasksAsTheyWereLast),
                ),
              ] else if (snapshot.connectionState != ConnectionState.done) ...[
                const SizedBox(height: 12),
                Semantics(
                  liveRegion: true,
                  child: Text(t.refreshingTasks, style: text.bodySmall),
                ),
              ],
              if (work) ...[
                const SizedBox(height: 16),
                firstUse
                    ? _startCard()
                    : _dashboard(
                        summary: summary,
                        latestDraft: latestDraft,
                        dueDiligence: _dueDiligence,
                        checks: data.dueDiligenceCounts,
                      ),
              ],
              for (final group in groups) ...[
                const SizedBox(height: kiviloSectionGap),
                HomeTaskSection(
                  group: group,
                  tasks: data.group(
                    group,
                    dismissed: _dismissed.value,
                    includeInspectionReminders: !work,
                  ),
                  truncated: data.truncated,
                  onOpen: _open,
                  onViewAll: () => _viewAll(group, includeDrafts: !work),
                  onDismiss: (task) => _setDismissed(task, true),
                ),
              ],
              if (groups.isEmpty && !firstUse && !hasDashboardActivity) ...[
                const SizedBox(height: kiviloSectionGap),
                _allClear(),
              ] else if (groups.isNotEmpty &&
                  !groups.contains('ACTION') &&
                  !hasDashboardActivity &&
                  !firstUse) ...[
                const SizedBox(height: kiviloSectionGap),
                Text(t.nothingNeedsYourActionRightNow, style: text.bodyMedium),
              ],
              // The lessons are for someone who has not started yet; afterwards they
              // live in Account, below the work rather than in front of it.
              if (firstUse) ...[
                const SizedBox(height: kiviloSectionGap),
                const HandoverGuide(),
              ],
            ],
          );
        },
      ),
    ),
  );

  /// Fast top actions (New check-in, Check-out, optional 1-line resume link) followed
  /// by a clean 2x2 summary grid so open drafts never block new entry or repeat below.
  Widget _dashboard({
    required HomeSummary summary,
    required HomeTask? latestDraft,
    required bool dueDiligence,
    ({int needsYou, int waiting, int? freeLeft})? checks,
  }) {
    final reportsSubtitle = [
      if (summary.reportsInProgress > 0)
        t.homeSummaryInProgress(summary.reportsInProgress),
      if (summary.reportsAwaitingSignature > 0)
        t.homeSummaryWaitingToSign(summary.reportsAwaitingSignature),
    ].join(' · ');

    final renewalsSubtitle = [
      if (summary.renewalsOverdue > 0)
        t.homeSummaryOverdue(summary.renewalsOverdue),
      if (summary.renewalsUpcoming > 0)
        t.homeSummaryComingUp(summary.renewalsUpcoming),
    ].join(' · ');

    final maintenanceSubtitle = summary.maintenanceOpen == 0
        ? t.homeSummaryNoOpenRepairs
        : [
            summary.maintenanceOpen == 1
                ? t.homeSummaryOpenRepairOne
                : t.homeSummaryOpenRepairsMany(summary.maintenanceOpen),
            if (summary.maintenanceNeedsAction > 0)
              summary.maintenanceNeedsAction == 1
                  ? t.homeSummaryNeedsActionOne
                  : t.homeSummaryNeedAction(summary.maintenanceNeedsAction),
          ].join(' · ');

    final checksHasItems =
        checks != null && (checks.needsYou > 0 || checks.waiting > 0);
    final checksSubtitle = checksHasItems
        ? [
            if (checks.needsYou > 0)
              '${checks.needsYou} need${checks.needsYou == 1 ? 's' : ''} you',
            if (checks.waiting > 0) '${checks.waiting} waiting',
          ].join(' · ')
        : t.homeSummaryStartCheck;

    final cards = [
      _SummaryTileData(
        icon: Icons.description_outlined,
        title: t.homeSummaryReports,
        subtitle:
            reportsSubtitle.isEmpty ? t.homeSummaryAllUpToDate : reportsSubtitle,
        accent: summary.reportsInProgress > 0
            ? KiviloColors.pinkDark
            : null,
        onTap: () => _openProperties(
          summary.reportsInProgress > 0
              ? PropertyFilter.inProgress
              : summary.reportsAwaitingSignature > 0
              ? PropertyFilter.awaiting
              : PropertyFilter.all,
        ),
      ),
      _SummaryTileData(
        icon: Icons.calendar_today_outlined,
        title: t.homeSummaryRenewals,
        subtitle:
            renewalsSubtitle.isEmpty ? t.homeSummaryNoneDue : renewalsSubtitle,
        accent: summary.renewalsOverdue > 0
            ? KiviloColors.red
            : summary.renewalsUpcoming > 0
            ? KiviloColors.pinkDark
            : null,
        onTap: () => _openProperties(PropertyFilter.all),
      ),
      _SummaryTileData(
        icon: Icons.build_outlined,
        title: t.homeSummaryMaintenance,
        subtitle: maintenanceSubtitle,
        accent: summary.maintenanceNeedsAction > 0
            ? KiviloColors.pinkDark
            : null,
        onTap: () => _openProperties(
          summary.maintenanceOpen > 0
              ? PropertyFilter.openRepairs
              : PropertyFilter.all,
        ),
      ),
      if (dueDiligence)
        _SummaryTileData(
          icon: Icons.fact_check_outlined,
          title: t.homeSummaryClientChecks,
          subtitle: checksSubtitle,
          accent: (checks?.needsYou ?? 0) > 0 ? KiviloColors.pinkDark : null,
          onTap: _clientChecks,
        )
      else
        _SummaryTileData(
          icon: Icons.photo_camera_outlined,
          iconWidget: const MarketingIcon(
            size: 18,
            color: KiviloColors.pinkDark,
          ),
          title: 'Marketing',
          subtitle: 'Photos, staging & portal links',
          accent: KiviloColors.pinkDark,
          onTap: () {
            final idx = _tabs.indexOf('studio');
            if (idx >= 0) _selectTab(idx);
          },
        ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        FilledButton.icon(
          onPressed: _createProperty,
          icon: const Icon(Icons.add, size: 18),
          label: const Text('New property'),
        ),
        if (latestDraft != null) ...[
          const SizedBox(height: 6),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              style: kiviloTertiary.copyWith(
                padding: const WidgetStatePropertyAll(
                  EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                ),
                minimumSize: const WidgetStatePropertyAll(Size(44, 44)),
              ),
              onPressed: () => _open(latestDraft),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      t.homeResumeDraft(latestDraft.property),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const SizedBox(width: 4),
                  const Icon(Icons.chevron_right, size: 18),
                ],
              ),
            ),
          ),
        ],
        const SizedBox(height: 16),
        LayoutBuilder(
          builder: (context, constraints) {
            final width = constraints.maxWidth;
            final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
            final twoColumns = width >= 300 && scale < 1.65;
            const gap = 12.0;
            if (!twoColumns) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < cards.length; i++) ...[
                    if (i > 0) const SizedBox(height: gap),
                    _SummaryCard(data: cards[i]),
                  ],
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < cards.length; i += 2) ...[
                  if (i > 0) const SizedBox(height: gap),
                  IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(child: _SummaryCard(data: cards[i])),
                        const SizedBox(width: gap),
                        Expanded(
                          child: i + 1 < cards.length
                              ? _SummaryCard(data: cards[i + 1])
                              : const SizedBox.shrink(),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ],
    );
  }

  /// Before any work: one clear way in.
  Widget _startCard() => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          KiviloEyebrow(t.yourFirstHandover),
          const SizedBox(height: 8),
          const KiviloIllustration(scene: KiviloScene.handover, height: 110),
          const SizedBox(height: 8),
          Text(
            t.greatHandoversStartWithAClearRecord,
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          Text(
            t.addThePropertyAndTenancyWellGuide,
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _createProperty,
            icon: const Icon(Icons.add, size: 18),
            label: const Text('New property'),
          ),
        ],
      ),
    ),
  );

  Widget _allClear() => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Row(
        children: [
          const Icon(Icons.check_circle_outline, color: KiviloColors.green),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  t.youreAllCaughtUp,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 2),
                Text(
                  t.nothingIsWaitingOnYouOrAnyone,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _SummaryTileData {
  const _SummaryTileData({
    required this.icon,
    this.iconWidget,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.accent,
  });

  final IconData icon;
  final Widget? iconWidget;
  final String title;
  final String subtitle;
  final Color? accent;
  final VoidCallback onTap;
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.data});
  final _SummaryTileData data;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final hasAccent = data.accent != null;
    final badgeFill = data.accent == KiviloColors.red
        ? KiviloColors.redSoft
        : hasAccent
        ? KiviloColors.pinkSoft
        : KiviloColors.canvas;
    final iconColor = data.accent ?? KiviloColors.muted;
    return Card(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: data.onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: badgeFill,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Center(
                      child:
                          data.iconWidget ??
                          Icon(data.icon, size: 18, color: iconColor),
                    ),
                  ),
                  const Spacer(),
                  const Icon(
                    Icons.chevron_right,
                    size: 18,
                    color: KiviloColors.subtle,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                data.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: text.titleSmall?.copyWith(
                  fontWeight: FontWeight.w600,
                  color: KiviloColors.ink,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                data.subtitle,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: text.bodySmall?.copyWith(
                  color: data.accent ?? KiviloColors.muted,
                  fontWeight: hasAccent ? FontWeight.w600 : null,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
