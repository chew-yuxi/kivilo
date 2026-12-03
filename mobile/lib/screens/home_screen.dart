import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/home_tasks.dart';
import '../models/maintenance.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/play_billing.dart';
import '../services/product_events.dart';
import '../services/workspace.dart';
import '../ui/handover_guide.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_drawer.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_speed_dial.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marketing_icon.dart';
import '../ui/search_icon.dart';
import 'cdd_screen.dart';
import 'country_screen.dart';
import 'home_tasks.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'move_out_screen.dart';
import 'new_inspection_screen.dart';
import 'new_property_screen.dart';
import 'notifications_screen.dart';
import 'party_homes_screen.dart';
import 'properties_screen.dart';
import 'property_card.dart';
import 'property_screen.dart';
import 'service_directory_screen.dart';
import 'settings_screen.dart';
import 'studio_screen.dart';
import 'team_screen.dart';

class _HomeSnapshot {
  const _HomeSnapshot({
    required this.tasks,
    this.properties = const [],
    this.partyHomes = const [],
    this.teamDetail,
    this.propertiesError,
  });

  final HomeTasks tasks;
  final List<PropertyWorkItem> properties;
  final List<TenancySummary> partyHomes;
  final AgencyDetail? teamDetail;
  final String? propertiesError;
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, this.api});
  final Api? api;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final _api = widget.api ?? Api();
  late final _workspace = Workspace(_api)..addListener(_contextChanged);
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  final _dismissed = ValueNotifier<Set<String>>({});
  final _search = TextEditingController();
  final _searchFocus = FocusNode();
  final _propertiesKey = GlobalKey();
  final _comingUpKey = GlobalKey();
  PropertyFilter _filter = PropertyFilter.all;
  String? _assigneeId;
  bool _searchOpen = false;
  bool _dialOpen = false;
  bool _hasActiveWork = false;
  List<PropertyWorkItem> _latestProperties = const [];
  late final _reminderOwner = _api.currentOwnerId;
  late final _remindersReady = _api
      .dismissedInspectionReminders(_reminderOwner)
      .then((ids) {
        if (mounted) _dismissed.value = ids;
      });
  Future<void> _reminderWrites = Future.value();
  late Loading<_HomeSnapshot> _loading = _api.load(_load);

  /// Bumped when the context changes, so one context's work never shows while
  /// another's loads.
  int _scope = 0;
  int _tab = 0;
  late final PageController _pageController = PageController(initialPage: _tab);
  final Set<String> _visitedTabs = {'home'};

  List<String> get _tabs => _workspace.party != null
      ? const ['home', 'account']
      : const ['home', 'studio'];

  int get _activeTabIndex => _tab.clamp(0, _tabs.length - 1);

  String _tabLabel(String tab) => switch (tab) {
    'studio' => 'Marketing',
    'account' => t.settingsAccount,
    _ => _workspace.party != null ? t.homeTitle : t.settingsProperties,
  };

  String get _portfolioScopeLabel {
    if (_workspace.personal) return 'Personal portfolio';
    final agency = _workspace.agency;
    if (agency != null) return '${agency.name} portfolio';
    return 'Portfolio';
  }

  @override
  void dispose() {
    _workspace.removeListener(_contextChanged);
    _dismissed.dispose();
    _search.dispose();
    _searchFocus.dispose();
    _pageController.dispose();
    super.dispose();
  }

  Future<_HomeSnapshot> _load() async {
    await _remindersReady;
    final previousWorkspace = _workspace.value;
    final previousParty = _workspace.party;
    await _workspace.refresh();
    if (_workspace.value != previousWorkspace) _assigneeId = null;
    // Only a profile that was read, fresh or saved, can say the question is unanswered;
    // one that could not be read at all leaves Home as it always was.
    final profile = _workspace.profile;
    final ask =
        profile != null && profile.country == null && _workspace.hasWork;
    if (mounted && (ask != _askCountry || _workspace.party != previousParty)) {
      setState(() => _askCountry = ask);
      if (_workspace.party != previousParty && _pageController.hasClients) {
        final target = _activeTabIndex;
        if (_pageController.page?.round() != target) {
          _pageController.jumpToPage(target);
        }
      }
    }

    final party = _workspace.party;
    if (party != null) {
      final tasksFuture = _fetchTasks();
      final homesFuture = _fetchPartyHomes(party);
      final tasks = await tasksFuture;
      final homes = await homesFuture;
      _dueDiligence = false;
      _verifyNeedsYou = 0;
      _latestProperties = const [];
      if (mounted && _hasActiveWork) {
        setState(() => _hasActiveWork = false);
      }
      return _HomeSnapshot(tasks: tasks, partyHomes: homes);
    }

    final agency = _workspace.agency;
    AgencyDetail? teamDetail;
    if (agency != null) {
      try {
        teamDetail = await _api.agency(agency.id);
      } catch (_) {
        teamDetail = null;
      }
    }
    if (teamDetail?.canManage != true) {
      _assigneeId = null;
    } else if (_assigneeId != null &&
        !teamDetail!.members.any(
          (member) => member.active && member.stakeholderId == _assigneeId,
        )) {
      _assigneeId = null;
    }

    final tasksFuture = _fetchTasks();
    final propertiesFuture = _fetchProperties(agencyId: agency?.id);
    final tasks = await tasksFuture;
    final (properties, propertiesError) = await propertiesFuture;
    _latestProperties = properties;
    _dueDiligence = tasks.dueDiligence && _workspace.profile?.country != 'MY';
    _verifyNeedsYou =
        _dueDiligence ? (tasks.dueDiligenceCounts?.needsYou ?? 0) : 0;
    _freeChecksLeft = tasks.dueDiligenceCounts?.freeLeft;
    final activeWork =
        _workspace.contexts.work ||
        properties.isNotEmpty ||
        tasks.tasks.isNotEmpty;
    if (mounted && activeWork != _hasActiveWork) {
      setState(() => _hasActiveWork = activeWork);
    }
    return _HomeSnapshot(
      tasks: tasks,
      properties: properties,
      teamDetail: teamDetail,
      propertiesError: propertiesError,
    );
  }

  /// Where the agent works, asked once before Home and kept from then on.
  bool _askCountry = false;

  void _countrySaved(UserProfile profile) => setState(() {
    _workspace.profile = profile;
    _askCountry = false;
  });

  /// The tasks for the context selected now. "View all" reads the same route.
  Future<HomeTasks> _fetchTasks() async {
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

  Future<(List<PropertyWorkItem>, String?)> _fetchProperties({
    String? agencyId,
  }) async {
    try {
      final list = await _api.propertyWork(
        agencyId: agencyId,
        personal: _workspace.personal,
        assigneeId: _assigneeId,
        state: _filter.state,
      );
      return (list, null);
    } on StateError {
      return (const <PropertyWorkItem>[], null);
    } catch (error) {
      if (_api.offlineCopy) {
        return (const <PropertyWorkItem>[], null);
      }
      return (const <PropertyWorkItem>[], plainError(error));
    }
  }

  Future<List<TenancySummary>> _fetchPartyHomes(String party) async {
    try {
      return await _api.tenancyWork(party: party);
    } catch (_) {
      return const <TenancySummary>[];
    }
  }

  void _contextChanged() {
    if (mounted) {
      setState(() {
        _assigneeId = null;
        _filter = PropertyFilter.all;
        _searchOpen = false;
        _dialOpen = false;
        _search.clear();
      });
      _refresh(newScope: true);
    }
  }

  Future<void> _openSettings() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => SettingsScreen(
          api: _api,
          trackView: false,
          onCountryChanged: (profile) =>
              setState(() => _workspace.profile = profile),
          onStartCheckIn: _workspace.hasWork ? null : _create,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openNotifications() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(builder: (_) => NotificationsScreen(api: _api)),
    );
    if (mounted) await _refresh();
  }

  void _openServices() {
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) =>
            ServiceDirectoryScreen(country: _workspace.profile?.country ?? 'SG'),
      ),
    );
  }

  void _openHelp() {
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(t.howAHandoverWorks)),
          body: const SingleChildScrollView(
            padding: kiviloScreenPadding,
            child: HandoverGuide(),
          ),
        ),
      ),
    );
  }

  Future<void> _openSupportPath(String path) async {
    final base = Config.apiBase.trim().isEmpty
        ? 'https://my.kivilo.app'
        : Config.apiBase;
    final uri = Uri.parse(base).resolve(path);
    try {
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        throw StateError('Could not open $uri');
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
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

  Future<void> _quickStage(List<PropertyWorkItem> properties) async {
    if (properties.isEmpty) {
      await _createProperty();
      return;
    }
    const marketingHub = '__marketing_hub__';
    const newProperty = '__new_property__';
    final prioritized = [
      ...properties.where(
        (p) => p.stage == 'PRE_LEASE' || p.marketingPhotoCount > 0,
      ),
      ...properties.where(
        (p) => p.stage != 'PRE_LEASE' && p.marketingPhotoCount == 0,
      ),
    ];
    await showKiviloSelectSheet<String>(
      context: context,
      title: 'Stage or market a property',
      value: '',
      options: [
        for (final property in prioritized)
          KiviloSelectOption<String>(
            value: property.id,
            label: property.address,
            description: property.marketingPhotoCount > 0
                ? '${property.marketingPhotoCount} ${property.marketingPhotoCount == 1 ? 'photo' : 'photos'} · ${property.listingPublished ? 'Listing live' : property.stageLabel}'
                : property.stageLabel,
            icon: Icons.photo_camera_outlined,
            action: true,
          ),
        const KiviloSelectOption<String>(
          value: marketingHub,
          label: 'Open Marketing hub',
          description: 'Showcase demos, AI credits and active campaigns',
          icon: Icons.open_in_new,
          action: true,
        ),
        KiviloSelectOption<String>(
          value: newProperty,
          label: t.newPropertyLabel,
          icon: Icons.add,
          action: true,
        ),
      ],
      onSelected: (choice) async {
        if (!mounted) return;
        if (choice == marketingHub) {
          final idx = _tabs.indexOf('studio');
          if (idx >= 0) _selectTab(idx);
          return;
        }
        if (choice == newProperty) {
          await _createProperty();
          return;
        }
        final target = properties.where((p) => p.id == choice).firstOrNull;
        if (target == null) return;
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            builder: (_) => MarketingPhotosScreen(
              propertyId: target.id,
              propertyAddress: target.address,
              api: _api,
              billing: AppleBilling.current ?? PlayBilling.current,
            ),
          ),
        );
        if (mounted) await _refresh();
      },
    );
  }

  /// Whether Home offers client checks (the work context), from the latest Home answer.
  bool _dueDiligence = false;
  int _verifyNeedsYou = 0;
  bool get _showClientChecks =>
      _dueDiligence && _workspace.profile?.country != 'MY';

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
              billing: AppleBilling.current ?? PlayBilling.current,
            ),
          ),
        );
      case NewPropertyGoal.checkIn:
        final id = await Navigator.of(context).push<String>(
          MaterialPageRoute(
            builder: (_) => NewInspectionScreen(
              api: _api,
              initialProperty: result.toStartableProperty(),
              initialBedrooms: result.bedrooms,
              initialBathrooms: result.bathrooms,
              offerVerification:
                  _showClientChecks &&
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
              propertyId: result.id,
              postalCode: result.postalCode,
              propertyType: result.propertyType,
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
        builder: (_) => moveOut
            ? MoveOutScreen(
                api: _api,
                agency: (_workspace.all
                    ? _workspace.index.agencies.firstOrNull
                    : _workspace.agency),
                country: _workspace.profile?.country ?? 'SG',
              )
            : NewInspectionScreen(
                api: _api,
                // Verifying both parties takes two checks.
                offerVerification:
                    _showClientChecks &&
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

  Future<void> _openProperty(String id) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => PropertyScreen(propertyId: id, api: _api),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<void> _openPartyScreen(Widget screen) async {
    await Navigator.of(
      context,
    ).push<void>(MaterialPageRoute(builder: (_) => screen));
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
            ..showSnackBar(
              SnackBar(
                content: Text(plainError(error)),
                action: SnackBarAction(
                  label: t.retry,
                  onPressed: () => _setDismissed(task, hidden),
                ),
              ),
            );
        }
        return;
      }
      if (!mounted) return;
      setState(() => _dismissed.value = ids);
      if (hidden) {
        ScaffoldMessenger.of(context)
          ..removeCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(t.homeReminderDismissed),
              duration: const Duration(seconds: 6),
              persist: MediaQuery.accessibleNavigationOf(context),
              action: SnackBarAction(
                label: t.undo,
                onPressed: () => _setDismissed(task, false),
              ),
            ),
          );
      }
    });
  }

  Future<void> _viewAll(String group, {bool includeDrafts = true}) async {
    final fetch = _fetchTasks;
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

  void _selectFilter(PropertyFilter filter) {
    final refetch = filter.state != _filter.state;
    final leavingSpecialState =
        _filter.state != 'active' && filter.state == 'active';
    setState(() {
      if (leavingSpecialState) _search.clear();
      _filter = filter;
    });
    if (refetch) _refresh(newScope: true);
  }

  void _toggleSearch() {
    setState(() {
      _searchOpen = !_searchOpen;
      if (!_searchOpen) {
        _search.clear();
        _searchFocus.unfocus();
      }
    });
    if (_searchOpen) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _searchFocus.requestFocus();
      });
    }
  }

  void _selectTab(int index) {
    HapticFeedback.selectionClick();
    final clamped = index.clamp(0, _tabs.length - 1);
    setState(() {
      _dialOpen = false;
      _tab = clamped;
      _visitedTabs.add(_tabs[clamped]);
    });
    if (_pageController.hasClients) {
      if (MediaQuery.disableAnimationsOf(context)) {
        _pageController.jumpToPage(clamped);
      } else {
        _pageController.animateToPage(
          clamped,
          duration: const Duration(milliseconds: 280),
          curve: Curves.easeOutCubic,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) => _askCountry
      ? CountryScreen(api: _api, onSaved: _countrySaved)
      : _home(context);

  Widget _home(BuildContext context) => ListenableBuilder(
    listenable: _workspace,
    builder: (context, _) {
      final kivilo = context.kivilo;
      final work = _workspace.party == null;
      return ProductScreen(
        screen: switch (_tabs[_activeTabIndex]) {
          'home' => ProductScreenName.inspections,
          'account' => ProductScreenName.account,
          _ => null,
        },
        child: LayoutBuilder(
          builder: (context, constraints) {
            final tablet = constraints.maxWidth >= kiviloTabletBreakpoint;
            final showThumbBar =
                _tabs[_activeTabIndex] == 'home' &&
                work &&
                _hasActiveWork &&
                !_searchOpen;
            return Stack(
              children: [
                Scaffold(
                  key: _scaffoldKey,
                  backgroundColor: kivilo.canvas,
                  drawer: KiviloAccountDrawer(
                    profile: _workspace.profile,
                    workspace: _workspace,
                    dueDiligence: _showClientChecks,
                    verifyNeedsYou: _verifyNeedsYou,
                    onWorkspaceChanged: _selectWorkspace,
                    onSettings: _openSettings,
                    onTeams: _teams,
                    onClientChecks: _clientChecks,
                    onNotifications: _openNotifications,
                    onServices: _openServices,
                    onHelp: _openHelp,
                  ),
                  body: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (!tablet)
                        _TopPillBar(
                          avatarName: _workspace.profile?.name ?? '',
                          labels: [for (final tab in _tabs) _tabLabel(tab)],
                          selected: _activeTabIndex,
                          onAvatarTap: () {
                            setState(() => _dialOpen = false);
                            _scaffoldKey.currentState?.openDrawer();
                          },
                          onTabChanged: _selectTab,
                        ),
                      Expanded(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            // Keep the content in the same slot when an iPad window is resized.
                            if (tablet)
                              SafeArea(
                                right: false,
                                child: NavigationRail(
                                  selectedIndex: _activeTabIndex,
                                  onDestinationSelected: _selectTab,
                                  labelType: NavigationRailLabelType.all,
                                  backgroundColor: kivilo.canvas,
                                  leading: Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: KiviloMonogramAvatar(
                                      name: _workspace.profile?.name ?? '',
                                      size: 38,
                                      tooltip: 'Account menu',
                                      onTap: () =>
                                          _scaffoldKey.currentState?.openDrawer(),
                                    ),
                                  ),
                                  destinations: [
                                    for (final tab in _tabs)
                                      switch (tab) {
                                        'studio' =>
                                          const NavigationRailDestination(
                                            icon: MarketingIcon(),
                                            selectedIcon: MarketingIcon(
                                              filled: true,
                                            ),
                                            label: Text('Marketing'),
                                          ),
                                        'account' =>
                                          NavigationRailDestination(
                                            icon: const Icon(
                                              Icons.person_outline,
                                            ),
                                            selectedIcon: const Icon(
                                              Icons.person,
                                            ),
                                            label: Text(t.settingsAccount),
                                          ),
                                        _ => NavigationRailDestination(
                                          icon: const Icon(Icons.home_outlined),
                                          selectedIcon: const Icon(Icons.home),
                                          label: Text(
                                            _workspace.party != null
                                                ? t.homeTitle
                                                : t.settingsProperties,
                                          ),
                                        ),
                                      },
                                  ],
                                ),
                              ),
                            Expanded(
                              child: MediaQuery.removePadding(
                                context: context,
                                removeTop: !tablet,
                                child: NotificationListener<ScrollStartNotification>(
                                  onNotification: (notification) {
                                    if (notification.depth == 0 &&
                                        notification.metrics.axis ==
                                            Axis.horizontal &&
                                        _visitedTabs.length < _tabs.length) {
                                      setState(
                                        () => _visitedTabs.addAll(_tabs),
                                      );
                                    }
                                    return false;
                                  },
                                  child: PageView(
                                    controller: _pageController,
                                    physics: const PageScrollPhysics(),
                                    onPageChanged: (index) {
                                      if (_tab == index) return;
                                      HapticFeedback.selectionClick();
                                      setState(() {
                                        _dialOpen = false;
                                        _tab = index;
                                        _visitedTabs.add(_tabs[index]);
                                      });
                                    },
                                    children: [
                                      for (final tab in _tabs)
                                        _KeepAliveTab(
                                          key: ValueKey('main-tab-$tab'),
                                          child: !_visitedTabs.contains(tab)
                                              ? const SizedBox.shrink()
                                              : switch (tab) {
                                                  'studio' => StudioScreen(
                                                    api: _api,
                                                    workspace: _workspace,
                                                    billing:
                                                        AppleBilling.current ??
                                                        PlayBilling.current,
                                                  ),
                                                  'account' => SettingsScreen(
                                                    api: _api,
                                                    trackView: false,
                                                    onCountryChanged: (profile) =>
                                                        setState(
                                                          () =>
                                                              _workspace
                                                                      .profile =
                                                                  profile,
                                                        ),
                                                    onStartCheckIn:
                                                        _workspace.hasWork
                                                        ? null
                                                        : _create,
                                                  ),
                                                  _ => _overview(),
                                                },
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                if (showThumbBar)
                  KiviloFloatingSpeedDial(
                    open: _dialOpen,
                    query: _search.text,
                    dueDiligence: _showClientChecks,
                    verifyNeedsYou: _verifyNeedsYou,
                    leftInset: tablet ? 80 : 0,
                    onSearchTap: _toggleSearch,
                    onClearSearch: () => setState(() {
                      _search.clear();
                      _searchOpen = false;
                    }),
                    onToggleOpen: () => setState(() => _dialOpen = true),
                    onDismiss: () => setState(() => _dialOpen = false),
                    onAddProperty: () {
                      setState(() => _dialOpen = false);
                      _createProperty();
                    },
                    onCheckIn: () {
                      setState(() => _dialOpen = false);
                      _create(moveOut: false);
                    },
                    onStage: () {
                      setState(() => _dialOpen = false);
                      _quickStage(_latestProperties);
                    },
                    onVerifyOrCheckOut: () {
                      setState(() => _dialOpen = false);
                      if (_showClientChecks) {
                        _clientChecks();
                      } else {
                        _create(moveOut: true);
                      }
                    },
                  ),
              ],
            );
          },
        ),
      );
    },
  );

  Widget _overview() {
    final work = _workspace.party == null;
    final showSearchBar = work && (_searchOpen || _search.text.isNotEmpty);
    return KiviloContent(
      maxWidth: 1200,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (showSearchBar)
            _HomeSearchBar(
              controller: _search,
              focusNode: _searchFocus,
              onChanged: () => setState(() {}),
              onClear: () {
                setState(() {
                  _search.clear();
                  _searchOpen = false;
                });
                _searchFocus.unfocus();
              },
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _refresh,
              child: StreamBuilder<_HomeSnapshot>(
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
                  final home = snapshot.data!;
                  final data = home.tasks;
                  final properties = home.properties;
                  final partyHomes = home.partyHomes;
                  final teamDetail = home.teamDetail;
                  final text = Theme.of(context).textTheme;
                  final firstUse =
                      work && !_workspace.contexts.work && properties.isEmpty;
                  final searching = work && _search.text.trim().isNotEmpty;

                  final openDrafts = data.tasks.where(
                    (task) =>
                        work &&
                        !firstUse &&
                        task.isInspectionReminder &&
                        !_dismissed.value.contains(task.id),
                  );
                  final latestDraft = openDrafts.isEmpty
                      ? null
                      : openDrafts.reduce(
                          (a, b) =>
                              (b.date ?? '').compareTo(a.date ?? '') > 0 ? b : a,
                        );
                  final actionTasks = data.group(
                    'ACTION',
                    dismissed: _dismissed.value,
                    includeInspectionReminders: !work,
                  );
                  final waitingTasks = data.group(
                    'WAITING',
                    dismissed: _dismissed.value,
                    includeInspectionReminders: false,
                  );
                  final comingUpTasks = data.group(
                    'COMING_UP',
                    dismissed: _dismissed.value,
                    includeInspectionReminders: false,
                  );

                  final partyGroups = [
                    for (final group in homeTaskGroups.keys)
                      if (data
                          .group(
                            group,
                            dismissed: _dismissed.value,
                            includeInspectionReminders: true,
                          )
                          .isNotEmpty)
                        group,
                  ];

                  final checks = data.dueDiligenceCounts;
                  final summary = data.effectiveSummary;
                  final hasProperties = work
                      ? properties.isNotEmpty ||
                            _filter.state != 'active' ||
                            _assigneeId != null
                      : partyHomes.isNotEmpty;

                  final name = _workspace.profile?.name.trim() ?? '';
                  final firstName = name.split(RegExp(r'\s+')).first;
                  final hour = DateTime.now().hour;
                  final greeting = hour < 12
                      ? t.homeGoodMorning
                      : hour < 18
                      ? t.homeGoodAfternoon
                      : t.homeGoodEvening;

                  return LayoutBuilder(
                    builder: (context, constraints) {
                      final available =
                          constraints.maxWidth - kiviloScreenPadding.horizontal;
                      final columns = available >= 680 ? 2 : 1;
                      final cardWidth =
                          (available - (columns - 1) * 12) / columns;

                      return SingleChildScrollView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: EdgeInsets.fromLTRB(
                          16,
                          10,
                          16,
                          work && _hasActiveWork ? 116 : 24,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (!work) ...[
                              Text(
                                firstName.isEmpty
                                    ? greeting
                                    : '$greeting, $firstName',
                                style: text.headlineMedium,
                              ),
                              const SizedBox(height: 4),
                              Text(
                                _workspace.party == 'LANDLORD'
                                    ? t.tasksForYourProperties
                                    : t.tasksForYourRentedHomes,
                                style: text.bodyMedium,
                              ),
                            ],
                            if (_api.offlineCopy) ...[
                              const SizedBox(height: 10),
                              KiviloNotice(
                                tone: KiviloTone.warning,
                                child: Text(
                                  t.offlineShowingTasksAsTheyWereLast,
                                ),
                              ),
                            ] else if (snapshot.connectionState !=
                                ConnectionState.done) ...[
                              const SizedBox(height: 8),
                              Semantics(
                                liveRegion: true,
                                child: Text(
                                  t.refreshingTasks,
                                  style: text.bodySmall,
                                ),
                              ),
                            ],
                            if (work && firstUse) ...[
                              const SizedBox(height: 6),
                              _firstPropertyCard(),
                              const SizedBox(height: kiviloSectionGap),
                              const HandoverGuide(),
                            ],
                            if (work && !firstUse && !searching)
                              ..._prioritySection(
                                latestDraft: latestDraft,
                                openDraftsCount: openDrafts.length,
                                summary: summary,
                                actionTasks: actionTasks,
                                waitingTasks: waitingTasks,
                                comingUpTasks: comingUpTasks,
                                checks: _showClientChecks ? checks : null,
                                truncated: data.truncated,
                                properties: properties,
                              ),
                            if (work && !firstUse)
                              ..._propertiesSection(
                                properties: properties,
                                propertiesError: home.propertiesError,
                                teamDetail: teamDetail,
                                cardWidth: cardWidth,
                              ),
                            if (work && !searching) ...[
                              const SizedBox(height: 28),
                              _SupportFooter(
                                onGuides: _openHelp,
                                onChat: () => _openSupportPath('/support'),
                                onLegal: () => _openSupportPath('/privacy'),
                              ),
                            ],
                            if (!work) ...[
                              for (final group in partyGroups) ...[
                                const SizedBox(height: kiviloSectionGap),
                                KeyedSubtree(
                                  key: group == 'COMING_UP'
                                      ? _comingUpKey
                                      : null,
                                  child: HomeTaskSection(
                                    group: group,
                                    tasks: data.group(
                                      group,
                                      dismissed: _dismissed.value,
                                      includeInspectionReminders: true,
                                    ),
                                    truncated: data.truncated,
                                    onOpen: _open,
                                    onViewAll: () =>
                                        _viewAll(group, includeDrafts: true),
                                    onDismiss: (task) =>
                                        _setDismissed(task, true),
                                  ),
                                ),
                              ],
                              if (partyGroups.isEmpty && !hasProperties) ...[
                                const SizedBox(height: kiviloSectionGap),
                                _allClear(),
                              ],
                              if (partyHomes.isNotEmpty) ...[
                                const SizedBox(height: kiviloSectionGap),
                                KiviloSectionHeading(
                                  title: _workspace.party == 'LANDLORD'
                                      ? t.homesIOwn
                                      : t.homesIRent,
                                ),
                                const SizedBox(height: kiviloHeadingGap),
                                Wrap(
                                  spacing: 12,
                                  runSpacing: 12,
                                  children: [
                                    for (final tenancy in partyHomes)
                                      SizedBox(
                                        width: cardWidth,
                                        child: PartyHomeCard(
                                          tenancy: tenancy,
                                          party: _workspace.party!,
                                          api: _api,
                                          onOpen: _openPartyScreen,
                                        ),
                                      ),
                                  ],
                                ),
                              ],
                            ],
                          ],
                        ),
                      );
                    },
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _prioritySection({
    required HomeTask? latestDraft,
    required int openDraftsCount,
    required HomeSummary summary,
    required List<HomeTask> actionTasks,
    required List<HomeTask> waitingTasks,
    required List<HomeTask> comingUpTasks,
    required ({int needsYou, int waiting, int? freeLeft})? checks,
    required bool truncated,
    required List<PropertyWorkItem> properties,
  }) {
    final kivilo = context.kivilo;
    final priorityItems = <(HomeTask, bool)>[
      if (latestDraft != null) (latestDraft, true),
      for (final task in actionTasks.take(latestDraft == null ? 2 : 1))
        (task, false),
    ];
    final shownActionCount = latestDraft == null
        ? actionTasks.take(2).length
        : actionTasks.take(1).length;
    final hasExtraActions = actionTasks.length > shownActionCount;
    final checksNeedsYou = checks?.needsYou ?? 0;
    final checksWaiting = checks?.waiting ?? 0;

    final pulsePills = <Widget>[
      if (hasExtraActions)
        _PulsePill(
          accent: true,
          label: 'Needs action · ${actionTasks.length}${truncated ? '+' : ''}',
          onTap: () => _viewAll('ACTION', includeDrafts: false),
        ),
      if (waitingTasks.isNotEmpty)
        _PulsePill(
          label: 'Waiting · ${waitingTasks.length}${truncated ? '+' : ''}',
          onTap: () => _viewAll('WAITING', includeDrafts: false),
        ),
      if (comingUpTasks.isNotEmpty)
        _PulsePill(
          label: 'Coming up · ${comingUpTasks.length}${truncated ? '+' : ''}',
          onTap: () => _viewAll('COMING_UP', includeDrafts: false),
        ),
      if (checksNeedsYou > 0)
        _PulsePill(
          accent: true,
          label: 'Client checks · $checksNeedsYou',
          onTap: _clientChecks,
        )
      else if (checksWaiting > 0)
        _PulsePill(
          label: 'Checks waiting · $checksWaiting',
          onTap: _clientChecks,
        ),
    ];

    final enquiredProperties =
        properties.where((p) => p.listingEnquiries > 0).toList()
          ..sort((a, b) => b.listingEnquiries.compareTo(a.listingEnquiries));
    final attentionCount =
        (latestDraft != null ? 1 : 0) + actionTasks.length + checksNeedsYou;
    final liveListings = properties.where((p) => p.listingPublished).length;
    final totalEnquiries = properties.fold<int>(
      0,
      (sum, p) => sum + p.listingEnquiries,
    );
    final totalViews = properties.fold<int>(
      0,
      (sum, p) => sum + p.listingViews,
    );

    if (properties.isEmpty &&
        priorityItems.isEmpty &&
        pulsePills.isEmpty &&
        summary.isEmpty) {
      return const [];
    }

    final count = properties.length;
    final headline = switch (_filter.state) {
      'archived' =>
        '$count archived ${count == 1 ? 'property' : 'properties'}',
      'trash' => '$count deleted ${count == 1 ? 'property' : 'properties'}',
      _ =>
        count == 0
            ? 'No active properties'
            : '$count active ${count == 1 ? 'property' : 'properties'}',
    };

    final segments = <({String text, Color color, FontWeight weight})>[
      if (attentionCount > 0)
        (
          text:
              '$attentionCount ${attentionCount == 1 ? 'needs attention' : 'need attention'}',
          color: kivilo.accent,
          weight: FontWeight.w600,
        ),
      if (liveListings > 0)
        (
          text:
              '$liveListings live ${liveListings == 1 ? 'listing' : 'listings'}',
          color: kivilo.inkSecondary,
          weight: FontWeight.w500,
        ),
      if (totalEnquiries > 0)
        (
          text:
              '$totalEnquiries ${totalEnquiries == 1 ? 'enquiry' : 'enquiries'}',
          color: kivilo.green,
          weight: FontWeight.w600,
        )
      else if (liveListings > 0 && totalViews > 0)
        (
          text: '$totalViews ${totalViews == 1 ? 'view' : 'views'}',
          color: kivilo.inkSecondary,
          weight: FontWeight.w500,
        ),
    ];
    if (segments.isEmpty && properties.isNotEmpty) {
      segments.add((
        text: 'All caught up',
        color: kivilo.green,
        weight: FontWeight.w600,
      ));
    }

    final alerts = <Widget>[
      for (final (task, isDraft) in priorityItems)
        Builder(
          builder: (context) {
            final urgent = task.overdue;
            final date = homeTaskDate(task);
            return _CompactAlertRow(
              title: task.title,
              subtitle: urgent && date != null
                  ? '${task.property} · $date'
                  : task.property,
              actionLabel: isDraft
                  ? 'Resume'
                  : urgent
                  ? 'Review'
                  : 'Open',
              dotColor: urgent ? kivilo.red : kivilo.ctaBg,
              actionColor: urgent ? kivilo.red : kivilo.accent,
              subtitleColor: urgent ? kivilo.red : kivilo.inkSecondary,
              onTap: () => _open(task),
            );
          },
        ),
      if (priorityItems.length < 2 && enquiredProperties.isNotEmpty)
        if (enquiredProperties.length == 1)
          _CompactAlertRow(
            title:
                '${enquiredProperties.first.listingEnquiries} listing ${enquiredProperties.first.listingEnquiries == 1 ? 'enquiry' : 'enquiries'}',
            subtitle: enquiredProperties.first.listingViews > 0
                ? '${enquiredProperties.first.address} · ${enquiredProperties.first.listingViews} views'
                : enquiredProperties.first.address,
            actionLabel: 'View',
            dotColor: kivilo.green,
            actionColor: kivilo.green,
            subtitleColor: kivilo.inkSecondary,
            onTap: () => _openProperty(enquiredProperties.first.id),
          )
        else
          _CompactAlertRow(
            title: '$totalEnquiries listing enquiries',
            subtitle: 'Across ${enquiredProperties.length} live listings',
            actionLabel: 'Marketing',
            dotColor: kivilo.green,
            actionColor: kivilo.green,
            subtitleColor: kivilo.inkSecondary,
            onTap: () {
              final studioIndex = _tabs.indexOf('studio');
              if (studioIndex >= 0) _selectTab(studioIndex);
            },
          ),
    ];

    return [
      _PortfolioPulseHeader(
        eyebrow: _portfolioScopeLabel,
        headline: headline,
        segments: segments,
      ),
      if (properties.isNotEmpty || !summary.isEmpty) ...[
        _PortfolioSummaryGrid(
          needsActionCount: openDraftsCount + actionTasks.length,
          renewalsCount: summary.renewalsUpcoming + summary.renewalsOverdue,
          renewalsOverdue: summary.renewalsOverdue,
          signaturesCount:
              summary.reportsAwaitingSignature + summary.reportsInProgress,
          reportsAwaiting: summary.reportsAwaitingSignature,
          repairsCount: summary.maintenanceOpen,
          repairsUrgent: summary.maintenanceNeedsAction,
          onNeedsAction: latestDraft != null
              ? () => _open(latestDraft)
              : () => _viewAll('ACTION', includeDrafts: false),
          onRenewals: () => _viewAll('COMING_UP', includeDrafts: false),
          onSignatures: () => _viewAll('WAITING', includeDrafts: false),
          onRepairs: () => _viewAll('ACTION', includeDrafts: false),
        ),
        const SizedBox(height: 12),
      ],
      for (var i = 0; i < alerts.length; i++) ...[
        if (i > 0) const SizedBox(height: 8),
        alerts[i],
      ],
      if (pulsePills.isNotEmpty) ...[
        SizedBox(height: alerts.isNotEmpty ? 10 : 4),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (var i = 0; i < pulsePills.length; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                pulsePills[i],
              ],
            ],
          ),
        ),
      ],
    ];
  }

  List<Widget> _propertiesSection({
    required List<PropertyWorkItem> properties,
    required String? propertiesError,
    required AgencyDetail? teamDetail,
    required double cardWidth,
  }) {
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
            (_filter.state == 'active' && properties.any(filter.includes)))
          filter,
    ];
    final selectedFilterIndex = visibleFilters.indexOf(_filter);
    final hasNonDefaultFilter =
        _filter != PropertyFilter.all ||
        query.isNotEmpty ||
        _assigneeId != null;

    if (propertiesError != null && properties.isEmpty) {
      return [
        const SizedBox(height: 16),
        KiviloNotice(
          tone: KiviloTone.error,
          child: Text(propertiesError),
        ),
      ];
    }

    if (properties.isEmpty && !hasNonDefaultFilter) {
      return [
        const SizedBox(height: 14),
        _firstPropertyCard(),
      ];
    }

    final selectedMember = _assigneeId == null
        ? null
        : teamDetail?.members
              .where((member) => member.stakeholderId == _assigneeId)
              .firstOrNull;

    final agentPill = teamDetail?.canManage == true
        ? _AgentFilterPill(
            label: selectedMember?.name ?? t.inspectionsAllAgents,
            filtered: _assigneeId != null,
            onTap: () => showKiviloSelectSheet<String?>(
              context: context,
              title: t.inspectionsResponsibleAgent,
              value: _assigneeId,
              options: [
                KiviloSelectOption<String?>(
                  value: null,
                  label: t.inspectionsAllAgents,
                ),
                for (final member in teamDetail!.members.where(
                  (member) => member.active,
                ))
                  KiviloSelectOption<String?>(
                    value: member.stakeholderId,
                    label: member.name,
                  ),
              ],
              onSelected: (value) {
                setState(() => _assigneeId = value);
                _refresh();
              },
            ),
          )
        : null;
    final largeHeader = MediaQuery.textScalerOf(context).scale(14) >= 22;
    final filterPills = KiviloFilterPills(
      labels: [
        for (final filter in visibleFilters)
          filter.state != 'active' || _filter.state != 'active'
              ? filter.label
              : '${filter.label} · ${properties.where(filter.includes).length}',
      ],
      selected: selectedFilterIndex < 0 ? 0 : selectedFilterIndex,
      onChanged: (index) => _selectFilter(visibleFilters[index]),
    );

    return [
      const SizedBox(height: 14),
      KeyedSubtree(
        key: _propertiesKey,
        child: agentPill == null
            ? filterPills
            : largeHeader
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Align(alignment: Alignment.centerLeft, child: agentPill),
                  const SizedBox(height: 8),
                  filterPills,
                ],
              )
            : Row(
                children: [
                  Expanded(child: filterPills),
                  const SizedBox(width: 8),
                  agentPill,
                ],
              ),
      ),
      const SizedBox(height: 8),
      if (visible.isEmpty)
        Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                Icon(
                  Icons.inventory_2_outlined,
                  size: 32,
                  color: context.kivilo.inkSecondary,
                ),
                const SizedBox(height: 12),
                Text(
                  _filter == PropertyFilter.trash
                      ? t.nothingInRecentlyDeleted
                      : _filter == PropertyFilter.archived
                      ? t.noArchivedProperties
                      : t.noMatchingProperties,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 6),
                Text(
                  t.tryAnotherAddressOrTenantOrChange,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: TextButton(
                    onPressed: () {
                      final refetch =
                          _assigneeId != null || _filter.state != 'active';
                      setState(() {
                        _search.clear();
                        _searchOpen = false;
                        _assigneeId = null;
                        _filter = PropertyFilter.all;
                      });
                      if (refetch) _refresh(newScope: true);
                    },
                    child: Text(t.homeShowAllProperties),
                  ),
                ),
              ],
            ),
          ),
        )
      else
        Wrap(
          spacing: 12,
          runSpacing: 2,
          children: [
            for (final property in visible)
              SizedBox(
                width: cardWidth,
                child: PropertyCard(
                  property: property,
                  onTap: () => _openProperty(property.id),
                ),
              ),
          ],
        ),
    ];
  }

  /// Before any property: bold onboarding card modeled after Phantom's deposit card.
  Widget _firstPropertyCard() {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Card(
      color: kivilo.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(22, 28, 22, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Center(child: KiviloOpenDoorMark(size: 54)),
            const SizedBox(height: 18),
            Text(
              'Your portfolio starts here',
              textAlign: TextAlign.center,
              style: text.headlineSmall?.copyWith(
                color: kivilo.ink,
                fontSize: 23,
                fontWeight: FontWeight.w700,
                letterSpacing: -0.45,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Add an address to shoot listing photos, run check-ins, and track renewals.',
              textAlign: TextAlign.center,
              style: text.bodyMedium?.copyWith(
                color: kivilo.inkSecondary,
                fontSize: 15,
                height: 1.45,
              ),
            ),
            const SizedBox(height: 22),
            FilledButton.icon(
              onPressed: _createProperty,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(56),
                textStyle: (text.labelLarge ?? const TextStyle()).copyWith(
                  fontSize: 16.5,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.1,
                ),
              ),
              icon: const Icon(Icons.add, size: 20),
              label: const Text('Create your first property'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _allClear() => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Row(
        children: [
          Icon(Icons.check_circle_outline, color: context.kivilo.green),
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

class _TopPillBar extends StatelessWidget {
  const _TopPillBar({
    required this.avatarName,
    required this.labels,
    required this.selected,
    required this.onAvatarTap,
    required this.onTabChanged,
  });

  final String avatarName;
  final List<String> labels;
  final int selected;
  final VoidCallback onAvatarTap;
  final ValueChanged<int> onTabChanged;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final narrow = MediaQuery.sizeOf(context).width < 360;
    final horizontalPadding = narrow ? 15.0 : 20.0;
    return ColoredBox(
      color: kivilo.canvas,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              KiviloMonogramAvatar(
                name: avatarName,
                size: 44,
                tooltip: 'Account menu',
                onTap: onAvatarTap,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    for (var i = 0; i < labels.length; i++)
                      Semantics(
                        button: true,
                        selected: i == selected,
                        child: Material(
                          color: Colors.transparent,
                          child: InkWell(
                            onTap: () => onTabChanged(i),
                            borderRadius: BorderRadius.circular(999),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(minHeight: 44),
                              child: Center(
                                widthFactor: 1,
                                child: AnimatedContainer(
                                  duration:
                                      MediaQuery.disableAnimationsOf(context)
                                      ? Duration.zero
                                      : const Duration(milliseconds: 180),
                                  curve: Curves.easeOutCubic,
                                  height: 44,
                                  padding: EdgeInsets.symmetric(
                                    horizontal: horizontalPadding,
                                  ),
                                  decoration: BoxDecoration(
                                    color: i == selected
                                        ? kivilo.pillActiveBg
                                        : kivilo.pillIdleBg,
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Center(
                                    widthFactor: 1,
                                    heightFactor: 1,
                                    child: Text(
                                      labels[i],
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color: i == selected
                                            ? kivilo.pillActiveFg
                                            : kivilo.pillIdleFg,
                                        fontSize: narrow ? 15.5 : 17.5,
                                        fontWeight: i == selected
                                            ? FontWeight.w600
                                            : FontWeight.w500,
                                        letterSpacing: -0.2,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HomeSearchBar extends StatelessWidget {
  const _HomeSearchBar({
    required this.controller,
    required this.focusNode,
    required this.onChanged,
    required this.onClear,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final VoidCallback onChanged;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 10),
      decoration: BoxDecoration(
        color: kivilo.canvas,
        border: Border(bottom: BorderSide(color: kivilo.hairline, width: 0.5)),
      ),
      child: TextField(
        controller: controller,
        focusNode: focusNode,
        onChanged: (_) => onChanged(),
        textInputAction: TextInputAction.search,
        onSubmitted: (_) => FocusScope.of(context).unfocus(),
        decoration: InputDecoration(
          isDense: true,
          filled: true,
          fillColor: kivilo.surface,
          hintText: t.addressTenantOrStage,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 14,
            vertical: 12,
          ),
          prefixIcon: Padding(
            padding: const EdgeInsets.all(12),
            child: SearchIcon(size: 18, color: kivilo.inkSecondary),
          ),
          suffixIcon: IconButton(
            tooltip: t.inspectionsClearSearch,
            onPressed: onClear,
            icon: Icon(Icons.close, size: 18, color: kivilo.ink),
          ),
        ),
      ),
    );
  }
}

class _PortfolioPulseHeader extends StatelessWidget {
  const _PortfolioPulseHeader({
    required this.eyebrow,
    required this.headline,
    required this.segments,
  });

  final String eyebrow;
  final String headline;
  final List<({String text, Color color, FontWeight weight})> segments;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 8, 2, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            eyebrow,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: kivilo.inkSecondary,
              fontSize: 14,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.1,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            headline,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: kivilo.ink,
              fontSize: 34,
              fontWeight: FontWeight.w700,
              letterSpacing: -1.0,
              height: 1.12,
            ),
          ),
          if (segments.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text.rich(
              TextSpan(
                children: [
                  for (var i = 0; i < segments.length; i++) ...[
                    if (i > 0)
                      TextSpan(
                        text: ' · ',
                        style: TextStyle(color: kivilo.inkSubtle),
                      ),
                    TextSpan(
                      text: segments[i].text,
                      style: TextStyle(
                        color: segments[i].color,
                        fontWeight: segments[i].weight,
                      ),
                    ),
                  ],
                ],
              ),
              style: const TextStyle(fontSize: 15, height: 1.35),
            ),
          ],
        ],
      ),
    );
  }
}

class _CompactAlertRow extends StatelessWidget {
  const _CompactAlertRow({
    required this.title,
    required this.subtitle,
    required this.actionLabel,
    required this.dotColor,
    required this.actionColor,
    required this.subtitleColor,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final String actionLabel;
  final Color dotColor;
  final Color actionColor;
  final Color subtitleColor;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
          child: Row(
            children: [
              Container(
                width: 9,
                height: 9,
                decoration: BoxDecoration(
                  color: dotColor,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodyMedium?.copyWith(
                        fontSize: 16,
                        color: kivilo.ink,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (subtitle.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: text.bodySmall?.copyWith(
                          fontSize: 14,
                          color: subtitleColor,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Text(
                actionLabel,
                style: text.bodySmall?.copyWith(
                  fontSize: 14.5,
                  color: actionColor,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(width: 2),
              Icon(Icons.chevron_right, size: 18, color: kivilo.inkSubtle),
            ],
          ),
        ),
      ),
    );
  }
}

class _PulsePill extends StatelessWidget {
  const _PulsePill({
    required this.label,
    required this.onTap,
    this.accent = false,
  });

  final String label;
  final VoidCallback onTap;
  final bool accent;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(99),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Center(
            widthFactor: 1,
            child: Ink(
              decoration: BoxDecoration(
                color: accent ? kivilo.roseBlush : kivilo.surface,
                borderRadius: BorderRadius.circular(99),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    label,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      fontSize: 14,
                      color: accent ? kivilo.accent : kivilo.ink,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(width: 3),
                  Icon(
                    Icons.chevron_right,
                    size: 16,
                    color: accent ? kivilo.accent : kivilo.inkSubtle,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PortfolioSummaryGrid extends StatelessWidget {
  const _PortfolioSummaryGrid({
    required this.needsActionCount,
    required this.renewalsCount,
    required this.renewalsOverdue,
    required this.signaturesCount,
    required this.reportsAwaiting,
    required this.repairsCount,
    required this.repairsUrgent,
    required this.onNeedsAction,
    required this.onRenewals,
    required this.onSignatures,
    required this.onRepairs,
  });

  final int needsActionCount;
  final int renewalsCount;
  final int renewalsOverdue;
  final int signaturesCount;
  final int reportsAwaiting;
  final int repairsCount;
  final int repairsUrgent;
  final VoidCallback onNeedsAction;
  final VoidCallback onRenewals;
  final VoidCallback onSignatures;
  final VoidCallback onRepairs;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _SummaryStatCard(
                label: 'Needs action',
                value: '$needsActionCount',
                detail: needsActionCount > 0 ? 'To review' : 'Caught up',
                accentColor: needsActionCount > 0 ? kivilo.accent : null,
                onTap: onNeedsAction,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _SummaryStatCard(
                label: 'Renewals',
                value: '$renewalsCount',
                detail: renewalsOverdue > 0
                    ? '$renewalsOverdue overdue'
                    : 'Upcoming',
                accentColor: renewalsOverdue > 0 ? kivilo.red : null,
                onTap: onRenewals,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _SummaryStatCard(
                label: 'Signatures',
                value: '$signaturesCount',
                detail: reportsAwaiting > 0
                    ? '$reportsAwaiting awaiting'
                    : 'Drafts & active',
                accentColor: reportsAwaiting > 0 ? kivilo.amber : null,
                onTap: onSignatures,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _SummaryStatCard(
                label: 'Repairs',
                value: '$repairsCount',
                detail: repairsUrgent > 0 ? '$repairsUrgent urgent' : 'Open',
                accentColor: repairsUrgent > 0 ? kivilo.red : null,
                onTap: onRepairs,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _SummaryStatCard extends StatelessWidget {
  const _SummaryStatCard({
    required this.label,
    required this.value,
    required this.detail,
    required this.onTap,
    this.accentColor,
  });

  final String label;
  final String value;
  final String detail;
  final Color? accentColor;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 15, 14, 15),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: kivilo.inkSecondary,
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  if (accentColor != null)
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: accentColor,
                        shape: BoxShape.circle,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: accentColor ?? kivilo.ink,
                  fontSize: 24,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.6,
                  height: 1.05,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                detail,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: accentColor ?? kivilo.inkSecondary,
                  fontSize: 13,
                  fontWeight: accentColor != null
                      ? FontWeight.w600
                      : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SupportFooter extends StatelessWidget {
  const _SupportFooter({
    required this.onGuides,
    required this.onChat,
    required this.onLegal,
  });

  final VoidCallback onGuides;
  final VoidCallback onChat;
  final VoidCallback onLegal;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Support',
            style: TextStyle(
              color: kivilo.ink,
              fontSize: 24,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.5,
            ),
          ),
          const SizedBox(height: 10),
          _SupportActionRow(label: 'View guides', onTap: onGuides),
          _SupportActionRow(label: 'Chat with us', onTap: onChat),
          const SizedBox(height: 6),
          InkWell(
            onTap: onLegal,
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.info_outline, size: 16, color: kivilo.inkSubtle),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      'Privacy & terms',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: kivilo.inkSecondary,
                        fontSize: 14.5,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SupportActionRow extends StatelessWidget {
  const _SupportActionRow({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 2),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: kivilo.ink,
                  fontSize: 18,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.25,
                ),
              ),
            ),
            const SizedBox(width: 4),
            Icon(Icons.chevron_right, size: 20, color: kivilo.inkSecondary),
          ],
        ),
      ),
    );
  }
}

class _KeepAliveTab extends StatefulWidget {
  const _KeepAliveTab({super.key, required this.child});

  final Widget child;

  @override
  State<_KeepAliveTab> createState() => _KeepAliveTabState();
}

class _KeepAliveTabState extends State<_KeepAliveTab>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return widget.child;
  }
}

class _AgentFilterPill extends StatelessWidget {
  const _AgentFilterPill({
    required this.label,
    required this.filtered,
    required this.onTap,
  });

  final String label;
  final bool filtered;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    return Semantics(
      button: true,
      label: t.inspectionsResponsibleAgent,
      value: label,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(99),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 40, maxWidth: 152),
            child: Center(
              widthFactor: 1,
              child: Ink(
                decoration: BoxDecoration(
                  color: filtered ? kivilo.roseBlush : kivilo.surface,
                  borderRadius: BorderRadius.circular(99),
                ),
                padding: const EdgeInsets.fromLTRB(12, 6, 8, 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(
                      child: Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: filtered ? kivilo.accent : kivilo.ink,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    const SizedBox(width: 2),
                    Icon(
                      Icons.keyboard_arrow_down_rounded,
                      size: 16,
                      color: filtered ? kivilo.accent : kivilo.inkSecondary,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
