import 'dart:async';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../config.dart';
import '../l10n/l10n.dart';
import '../models/agency.dart';
import '../models/home_tasks.dart';
import '../models/maintenance.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/external_url.dart';
import '../services/photo_cache.dart';
import '../services/play_billing.dart';
import '../services/product_events.dart';
import '../services/share_intake.dart';
import '../services/store_billing.dart';
import '../services/walkthrough_prefs.dart';
import '../services/workspace.dart';
import '../ui/app_welcome_drawer.dart';
import '../ui/handover_guide.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_drawer.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_search_sheet.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_speed_dial.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/marketing_icon.dart';
import 'cdd_screen.dart';
import 'country_screen.dart';
import 'guides_screen.dart';
import 'home_tasks.dart';
import 'maintenance_hub_screen.dart';
import 'studio_screen.dart';
import 'support_chat_screen.dart';
import 'team_screen.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'move_out_screen.dart';
import 'new_inspection_screen.dart';
import 'cea_compliance_screen.dart';
import 'new_property_screen.dart';
import 'new_tenancy_screen.dart';
import 'notifications_screen.dart';
import 'party_homes_screen.dart';
import 'profile_branding_screen.dart';
import 'properties_screen.dart';
import 'property_card.dart';
import 'property_screen.dart';
import 'settings_screen.dart';

class _HomeSnapshot {
  const _HomeSnapshot({
    required this.tasks,
    this.properties = const [],
    this.partyHomes = const [],
    this.ownedProperties = const [],
    this.teamDetail,
    this.propertiesError,
    this.partyHomesError,
  });

  final HomeTasks tasks;
  final List<PropertyWorkItem> properties;
  final List<TenancySummary> partyHomes;
  final List<OwnedPropertySummary> ownedProperties;
  final AgencyDetail? teamDetail;
  final String? propertiesError;
  final String? partyHomesError;
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    this.api,
    this.autoShowWelcome,
    this.demoImageProviderBuilder,
    this.billing,
    this.shareIntake,
  });
  final Api? api;
  final bool? autoShowWelcome;
  final ImageProvider Function(String url)? demoImageProviderBuilder;
  final StoreBilling? billing;
  final ShareIntakeService? shareIntake;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final _api = widget.api ?? Api();
  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;
  late final _workspace = Workspace(_api)..addListener(_contextChanged);
  late final _shareIntake = widget.shareIntake ?? ShareIntakeService.instance;
  bool _handlingSharedFiles = false;
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  final _dismissed = ValueNotifier<Set<String>>({});
  final _propertiesKey = GlobalKey();
  final _comingUpKey = GlobalKey();
  PropertyFilter _filter = PropertyFilter.all;
  String? _assigneeId;
  bool _dialOpen = false;
  bool _hasActiveWork = false;
  bool _welcomeShown = false;
  int _scope = 0;
  int _loadSeq = 0;
  late String _knownWorkspace = _workspace.value;
  late String? _knownParty = _workspace.party;
  _HomeSnapshot? _lastSnapshot;
  List<PropertyWorkItem> _latestProperties = const [];
  List<PropertyWorkItem> _activeProperties = const [];
  late final _reminderOwner = _api.currentOwnerId;
  late final _remindersReady = _api
      .dismissedInspectionReminders(_reminderOwner)
      .then((ids) {
        if (mounted) _dismissed.value = ids;
      });
  Future<void> _reminderWrites = Future.value();
  String get _homeRetainKey =>
      'home:${_workspace.value}:${_filter.state}:${_assigneeId ?? ''}';
  String? get _initialHomeRetainKey {
    final workspace = _workspace.profile != null
        ? _workspace.value
        : _api.rememberedWorkspace;
    if (workspace == null) return null;
    return 'home:$workspace:${_filter.state}:${_assigneeId ?? ''}';
  }
  late Loading<_HomeSnapshot> _loading = _api.load(
    _load,
    retainKey: _initialHomeRetainKey,
    writeRetained: false,
  );

  int _tab = 0;
  int? _programmaticTabTarget;
  int _tabTransitionSeq = 0;
  late final PageController _pageController = PageController(initialPage: _tab);
  final Set<String> _visitedTabs = {'home'};

  @override
  void initState() {
    super.initState();
    final cached = _loading.latest;
    _lastSnapshot = cached;
    _hasActiveWork =
        _workspace.contexts.work ||
        (cached != null &&
            (cached.properties.isNotEmpty || cached.tasks.tasks.isNotEmpty));
    if (widget.demoImageProviderBuilder == null &&
        (widget.autoShowWelcome ?? false)) {
      final base = Config.apiBase.trim().isEmpty
          ? 'https://my.kivilo.app'
          : Config.apiBase.trim();
      unawaited(PhotoCache.prefetch(appWelcomeImageUrls(base)));
    }
    _shareIntake.addListener(_onSharedFilesChanged);
    if (_shareIntake.hasPending) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_handlePendingSharedFiles());
      });
    }
  }

  List<String> get _tabs => _workspace.party != null
      ? const ['home', 'account']
      : const ['home', 'repairs', 'studio'];

  int get _activeTabIndex => _tab.clamp(0, _tabs.length - 1);

  String _tabLabel(String tab) => switch (tab) {
    'repairs' => 'Repairs',
    'studio' => 'Marketing',
    'account' => t.settingsAccount,
    _ => _workspace.party != null ? t.homeTitle : t.settingsProperties,
  };

  String? _tabCount(String tab) => switch (tab) {
    'repairs' when _maintenanceOpen > 0 => '$_maintenanceOpen',
    _ => null,
  };

  @override
  void dispose() {
    _shareIntake.removeListener(_onSharedFilesChanged);
    _workspace.removeListener(_contextChanged);
    _dismissed.dispose();
    _pageController.dispose();
    super.dispose();
  }

  Future<_HomeSnapshot> _load() async {
    final seq = _loadSeq;
    final readingSaved = _api.readingSavedCopy;
    await _remindersReady;
    final previousWorkspace = _workspace.value;
    final previousParty = _workspace.party;
    await _workspace.refresh();
    if (!readingSaved && seq == _loadSeq) {
      _knownWorkspace = _workspace.value;
    }
    if (seq == _loadSeq && _workspace.value != previousWorkspace) {
      _assigneeId = null;
    }
    // Only a profile that was read, fresh or saved, can say the question is unanswered;
    // one that could not be read at all leaves Home as it always was.
    var profile = _workspace.profile;
    var ask =
        profile != null && profile.country == null && _workspace.hasWork;
    if (ask) {
      final detected = WidgetsBinding
          .instance
          .platformDispatcher
          .locale
          .countryCode
          ?.toUpperCase();
      if (detected == 'SG' || detected == 'MY') {
        ask = false;
        final optimistic = UserProfile(
          id: profile.id,
          name: profile.name,
          roles: profile.roles,
          contexts: profile.contexts,
          country: detected,
          phone: profile.phone,
          email: profile.email,
        );
        _workspace.profile = optimistic;
        profile = optimistic;
        if (!readingSaved && !_autoSavingCountry) {
          _autoSavingCountry = true;
          unawaited(_saveDetectedCountry(detected!));
        }
      }
    }
    final partyChanged =
        _workspace.party != previousParty || _workspace.party != _knownParty;
    if (mounted && seq == _loadSeq && (ask != _askCountry || partyChanged)) {
      setState(() {
        _askCountry = ask;
        if (partyChanged) {
          _knownParty = _workspace.party;
          _tab = 0;
          _visitedTabs.add(_tabs[0]);
        }
      });
      if (partyChanged && _pageController.hasClients) {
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
      final (homes, owned, partyHomesError) = await homesFuture;
      final snapshot = _HomeSnapshot(
        tasks: tasks,
        partyHomes: homes,
        ownedProperties: owned,
        partyHomesError: partyHomesError,
      );
      if (seq == _loadSeq) {
        _dueDiligence = false;
        _verifyNeedsYou = 0;
        _maintenanceOpen = 0;
        _latestProperties = const [];
        _activeProperties = const [];
        if (mounted && _hasActiveWork) {
          setState(() => _hasActiveWork = false);
        }
        if (!readingSaved) {
          _lastSnapshot = snapshot;
          _api.retainView(_homeRetainKey, snapshot);
        }
      }
      return snapshot;
    }

    final agency = _workspace.agency;
    AgencyDetail? teamDetail;
    var teamLoadFailed = false;
    if (agency != null) {
      try {
        teamDetail = await _api.agency(agency.id);
      } on StateError {
        teamDetail = null;
        teamLoadFailed = true;
      } catch (_) {
        teamDetail = null;
        teamLoadFailed = true;
      }
    }
    if (seq == _loadSeq) {
      if (agency == null) {
        _assigneeId = null;
      } else if (teamDetail != null) {
        if (!teamDetail.canManage) {
          _assigneeId = null;
        } else if (_assigneeId != null &&
            !teamDetail.members.any(
              (member) => member.active && member.stakeholderId == _assigneeId,
            )) {
          _assigneeId = null;
        }
      } else if (!readingSaved && !teamLoadFailed) {
        _assigneeId = null;
      }
    }

    final tasksFuture = _fetchTasks();
    final propertiesFuture = _fetchProperties(agencyId: agency?.id);
    final tasks = await tasksFuture;
    final (properties, propertiesError) = await propertiesFuture;
    final snapshot = _HomeSnapshot(
      tasks: tasks,
      properties: properties,
      teamDetail: teamDetail,
      propertiesError: propertiesError,
    );
    if (seq == _loadSeq) {
      _latestProperties = properties;
      if (_filter.state == 'active') {
        _activeProperties = properties;
      }
      _dueDiligence = tasks.dueDiligence && _workspace.profile?.country != 'MY';
      _verifyNeedsYou =
          _dueDiligence ? (tasks.dueDiligenceCounts?.needsYou ?? 0) : 0;
      final nextMaintenance = tasks.effectiveSummary.maintenanceOpen;
      _freeChecksLeft = tasks.dueDiligenceCounts?.freeLeft;
      final activeWork =
          _workspace.contexts.work ||
          properties.isNotEmpty ||
          tasks.tasks.isNotEmpty;
      if (mounted &&
          (activeWork != _hasActiveWork ||
              nextMaintenance != _maintenanceOpen)) {
        setState(() {
          _hasActiveWork = activeWork;
          _maintenanceOpen = nextMaintenance;
        });
      } else {
        _maintenanceOpen = nextMaintenance;
      }
      if (!readingSaved) {
        _lastSnapshot = snapshot;
        _api.retainView(_homeRetainKey, snapshot);
      }
    }
    return snapshot;
  }

  /// Where the agent works, asked once before Home and kept from then on.
  bool _askCountry = false;
  bool _autoSavingCountry = false;

  Future<void> _saveDetectedCountry(String country) async {
    try {
      final saved = await _api.saveCountry(country);
      if (mounted &&
          (_workspace.profile?.country == null ||
              _workspace.profile?.country == country)) {
        setState(() {
          _workspace.profile = saved;
        });
      }
    } catch (_) {
      // Leave server country unset so future online loads retry saving the
      // detected region while keeping the optimistic local country in place.
    } finally {
      _autoSavingCountry = false;
    }
  }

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
      // Nothing saved on this phone yet: an empty instant view, not a bug.
      if (_api.readingSavedCopy) return (const <PropertyWorkItem>[], null);
      return (const <PropertyWorkItem>[], plainError(error));
    }
  }

  Future<(List<TenancySummary>, List<OwnedPropertySummary>, String?)>
  _fetchPartyHomes(String party) async {
    try {
      final (tenancies, owned) = await (
        _api.tenancyWork(party: party),
        party == 'LANDLORD'
            ? _api.ownedProperties()
            : Future.value(const <OwnedPropertySummary>[]),
      ).wait;
      return (tenancies, owned, null);
    } on ParallelWaitError catch (error) {
      final errors = [
        error.errors.$1?.error,
        error.errors.$2?.error,
      ].whereType<Object>().toList();
      if (errors.isNotEmpty && errors.every((e) => e is StateError)) {
        return (const <TenancySummary>[], const <OwnedPropertySummary>[], null);
      }
      if (_api.readingSavedCopy) {
        return (const <TenancySummary>[], const <OwnedPropertySummary>[], null);
      }
      return (
        const <TenancySummary>[],
        const <OwnedPropertySummary>[],
        plainError(errors.firstOrNull ?? error),
      );
    } on StateError {
      return (const <TenancySummary>[], const <OwnedPropertySummary>[], null);
    } catch (error) {
      if (_api.readingSavedCopy) {
        return (const <TenancySummary>[], const <OwnedPropertySummary>[], null);
      }
      return (
        const <TenancySummary>[],
        const <OwnedPropertySummary>[],
        plainError(error),
      );
    }
  }

  void _contextChanged() {
    if (!mounted || _workspace.value == _knownWorkspace) return;
    _knownWorkspace = _workspace.value;
    final partySwitched = _workspace.party != _knownParty;
    setState(() {
      _assigneeId = null;
      _filter = PropertyFilter.all;
      _dialOpen = false;
      _activeProperties = const [];
      if (partySwitched) {
        _knownParty = _workspace.party;
        _tab = 0;
        _visitedTabs.add(_tabs[0]);
      }
    });
    if (partySwitched && _pageController.hasClients) {
      _pageController.jumpToPage(0);
    }
    _refresh(newScope: true);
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

  Future<void> _openMaintenance({bool logNew = false}) async {
    if (!logNew) {
      final repairsIndex = _tabs.indexOf('repairs');
      if (repairsIndex >= 0) {
        _selectTab(repairsIndex);
        return;
      }
    }
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => MaintenanceHubScreen(
          api: _api,
          workspace: _workspace,
          startNewRepair: logNew,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  void _openHelp({int initialSection = 0}) {
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => GuidesScreen(
          api: _api,
          source: 'home',
          initialSection: initialSection,
          demoImageBuilder: widget.demoImageProviderBuilder,
        ),
      ),
    );
  }

  void _openSupportChat() {
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => SupportChatScreen(api: _api, source: 'home_footer'),
      ),
    );
  }

  void _maybeShowWelcome() {
    // The tour pitches agent work, so landlord and tenant accounts never see it.
    if (_welcomeShown || _askCountry || _tab != 0 || !_workspace.hasWork) {
      return;
    }
    final shouldShow = widget.autoShowWelcome ?? false;
    if (!shouldShow) return;
    _welcomeShown = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      unawaited(AppWalkthrough.markAppWelcomeSeen());
      final base = Config.apiBase.trim().isEmpty
          ? 'https://my.kivilo.app'
          : Config.apiBase;
      await showAppWelcomeDrawer(
        context: context,
        origin: base,
        imageBuilder: widget.demoImageProviderBuilder,
      );
    });
  }

  Future<void> _openSupportPath(String path) async {
    try {
      await openWebUrl(
        kiviloWebUri(path),
        failureMessage: t.couldNotOpenLink,
      );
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

  Future<void> _refresh({bool newScope = false}) async {
    final hadContent =
        !newScope && (_lastSnapshot != null || _loading.latest != null);
    _loadSeq++;
    final next = _api.load(
      _load,
      savedFirst: newScope,
      retainKey: _initialHomeRetainKey,
      writeRetained: false,
    );
    setState(() {
      if (newScope) {
        _scope++;
        _lastSnapshot = null;
      }
      _loading = next;
    });
    try {
      await next.fresh;
    } catch (error) {
      final refusal =
          error is ApiFailure &&
          const {401, 403, 404}.contains(error.statusCode);
      if (mounted &&
          identical(_loading, next) &&
          hadContent &&
          !refusal) {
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
                ? '${property.marketingPhotoCount} ${property.marketingPhotoCount == 1 ? 'photo' : 'photos'}, ${property.listingPublished ? 'Listing live' : property.stageLabel}'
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
              billing: _billing,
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
  int _maintenanceOpen = 0;
  bool get _showClientChecks =>
      _dueDiligence && _workspace.profile?.country != 'MY';

  /// Client checks left on the Free plan; null on Pro.
  int? _freeChecksLeft;

  void _onSharedFilesChanged() {
    if (!mounted || !_shareIntake.hasPending) return;
    unawaited(_handlePendingSharedFiles());
  }

  Future<void> _handlePendingSharedFiles() async {
    if (_handlingSharedFiles || !mounted) return;
    final files = _shareIntake.takePending();
    if (files.isEmpty) return;
    _handlingSharedFiles = true;
    try {
      if (_workspace.party != null) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'Sign in with an agent account to scan shared tenancy agreements.',
              ),
            ),
          );
        }
        return;
      }
      final totalBytes = files.fold<int>(0, (sum, f) => sum + f.sizeBytes);
      final isSinglePdf = files.length == 1 && files.first.isPdf;
      final fileHeadline = files.length == 1
          ? files.first.name
          : '${files.length} files shared';
      final fileMeta =
          '${isSinglePdf ? 'PDF' : 'Photos'}, ${ShareIntakeService.formatSize(totalBytes)}';

      final options = const [
        (
          NewPropertyGoal.renewal,
          Icons.autorenew_outlined,
          'Renew a tenancy',
          'Scan file and open CEA renewal forms',
        ),
        (
          NewPropertyGoal.ongoingTenancy,
          Icons.key_outlined,
          'Track an active tenancy',
          'Scan file and save lease details',
        ),
        (
          NewPropertyGoal.checkIn,
          Icons.description_outlined,
          'Start a check-in',
          'Scan file, then photograph rooms',
        ),
        (
          NewPropertyGoal.checkOut,
          Icons.swap_horiz,
          'Start a check-out',
          'Scan file for move-out comparison',
        ),
      ];

      final chosenGoal = await showKiviloDrawer<NewPropertyGoal>(
        context: context,
        builder: (drawerContext) {
          final kivilo = drawerContext.kivilo;
          final text = Theme.of(drawerContext).textTheme;
          final isDark = Theme.of(drawerContext).brightness == Brightness.dark;
          final cardBg = isDark ? kivilo.surfaceRaised : kivilo.surface;
          return KiviloDrawer(
            title: const Text('Shared with Kivilo'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: kivilo.roseBlush,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(
                          isSinglePdf
                              ? Icons.description_outlined
                              : Icons.photo_library_outlined,
                          color: kivilo.accent,
                          size: 20,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              fileHeadline,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: text.titleSmall?.copyWith(
                                color: kivilo.ink,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              fileMeta,
                              style: text.bodySmall?.copyWith(
                                color: kivilo.inkSecondary,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  files.length == 1
                      ? 'Choose what to do with this file'
                      : 'Choose what to do with these files',
                  style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
                ),
                const SizedBox(height: 8),
                Container(
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (var i = 0; i < options.length; i++) ...[
                        if (i > 0)
                          Divider(
                            height: 1,
                            indent: 52,
                            color: kivilo.hairline,
                          ),
                        InkWell(
                          onTap: () =>
                              Navigator.of(drawerContext).pop(options[i].$1),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 12,
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  options[i].$2,
                                  size: 20,
                                  color: i == 0
                                      ? kivilo.accent
                                      : kivilo.inkSecondary,
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        options[i].$3,
                                        style: text.titleSmall?.copyWith(
                                          color: kivilo.ink,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        options[i].$4,
                                        style: text.bodySmall?.copyWith(
                                          color: kivilo.inkSecondary,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Icon(
                                  Icons.chevron_right,
                                  size: 18,
                                  color: kivilo.inkSecondary,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
            actions: [
              OutlinedButton(
                onPressed: () => Navigator.of(drawerContext).pop(),
                child: Text(t.cancel),
              ),
            ],
          );
        },
      );

      if (chosenGoal != null && mounted) {
        await _createProperty(
          initialGoal: chosenGoal,
          initialAgreementFiles: files.map((f) => f.toXFile()).toList(),
          skipToAgreement: true,
        );
      }
    } finally {
      _handlingSharedFiles = false;
      if (mounted && _shareIntake.hasPending) {
        unawaited(_handlePendingSharedFiles());
      }
    }
  }

  Future<void> _createProperty({
    NewPropertyGoal initialGoal = NewPropertyGoal.marketing,
    List<XFile>? initialAgreementFiles,
    bool skipToAgreement = false,
  }) async {
    final result = await Navigator.of(context).push<NewPropertyResult>(
      kiviloModalRoute(
        (_) => NewPropertyScreen(
          api: _api,
          initialAgency: _workspace.all
              ? _workspace.index.agencies.firstOrNull
              : _workspace.agency,
          agencies: _workspace.index.agencies,
          country: _workspace.profile?.country ?? 'SG',
          initialGoal: initialGoal,
          initialAgreementFiles: initialAgreementFiles,
          skipToAgreement: skipToAgreement,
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
        final id = await Navigator.of(context).push<String>(
          kiviloModalRoute(
            (_) => NewInspectionScreen(
              api: _api,
              billing: _billing,
              initialProperty: result.toStartableProperty(),
              initialBedrooms: result.bedrooms,
              initialBathrooms: result.bathrooms,
              initialAgreement: result.extractedAgreement,
              initialAgreementFiles: result.agreementFiles,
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

  Future<void> _create({bool moveOut = false}) async {
    final id = await Navigator.of(context).push<String>(
      kiviloModalRoute(
        (_) => moveOut
            ? MoveOutScreen(
                api: _api,
                billing: _billing,
                agency: (_workspace.all
                    ? _workspace.index.agencies.firstOrNull
                    : _workspace.agency),
                country: _workspace.profile?.country ?? 'SG',
              )
            : NewInspectionScreen(
                api: _api,
                billing: _billing,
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
    setState(() => _filter = filter);
    if (refetch) _refresh(newScope: true);
  }

  Future<void> _openProfileBranding() async {
    final updated = await Navigator.of(context).push<UserProfile>(
      MaterialPageRoute(
        builder: (_) =>
            ProfileBrandingScreen(api: _api, workspace: _workspace),
      ),
    );
    if (!mounted) return;
    if (updated != null) {
      setState(() => _workspace.profile = updated);
    }
    await _refresh();
  }

  Future<void> _openSearchSheet() async {
    if (_dialOpen) setState(() => _dialOpen = false);
    final result = await showKiviloSearchSheet(
      context: context,
      api: _api,
      workspace: _workspace,
      properties: _activeProperties.isNotEmpty
          ? _activeProperties
          : _latestProperties,
    );
    if (!mounted || result == null) return;
    switch (result) {
      case KiviloPropertySearchResult(:final property):
        await _openProperty(property.id);
      case KiviloCampaignSearchResult(:final propertyId, :final address):
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            builder: (_) => MarketingPhotosScreen(
              propertyId: propertyId,
              propertyAddress: address,
              api: _api,
              billing: _billing,
            ),
          ),
        );
        if (mounted) await _refresh();
    }
  }

  void _selectTab(int index) {
    final previous = _activeTabIndex;
    final clamped = index.clamp(0, _tabs.length - 1);
    if (clamped == previous && !_dialOpen) return;
    HapticFeedback.selectionClick();
    setState(() {
      _dialOpen = false;
      _tab = clamped;
      _visitedTabs.add(_tabs[clamped]);
    });
    if (clamped != previous && _tabs[clamped] == 'studio') {
      ProductEvents.current?.record(ProductScreenName.studio);
    }
    if (_pageController.hasClients && clamped != previous) {
      final seq = ++_tabTransitionSeq;
      final shouldJump =
          MediaQuery.disableAnimationsOf(context) ||
          (clamped - previous).abs() > 1;
      _programmaticTabTarget = clamped;
      if (shouldJump) {
        _pageController.jumpToPage(clamped);
        if (_tabTransitionSeq == seq) _programmaticTabTarget = null;
      } else {
        _pageController
            .animateToPage(
              clamped,
              duration: const Duration(milliseconds: 240),
              curve: Curves.easeOutCubic,
            )
            .whenComplete(() {
              if (mounted && _tabTransitionSeq == seq) {
                _programmaticTabTarget = null;
              }
            });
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
                _hasActiveWork;
            return Scaffold(
              key: _scaffoldKey,
              backgroundColor: kivilo.canvas,
              onDrawerChanged: (opened) {
                if (opened && _dialOpen) {
                  setState(() => _dialOpen = false);
                }
              },
              drawer: KiviloAccountDrawer(
                profile: _workspace.profile,
                workspace: _workspace,
                dueDiligence: _showClientChecks,
                verifyNeedsYou: _verifyNeedsYou,
                onWorkspaceChanged: _selectWorkspace,
                onSettings: _openSettings,
                onProfileBranding: _openProfileBranding,
                onTeams: _teams,
                onClientChecks: _clientChecks,
                onNotifications: _openNotifications,
                onHelp: _openHelp,
              ),
              body: Stack(
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (!tablet)
                        _TopPillBar(
                          avatarName: _workspace.profile?.name ?? '',
                          labels: [for (final tab in _tabs) _tabLabel(tab)],
                          counts: [for (final tab in _tabs) _tabCount(tab)],
                          selected: _activeTabIndex,
                          onAvatarTap: () {
                            HapticFeedback.selectionClick();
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
                                      onTap: () {
                                        HapticFeedback.selectionClick();
                                        _scaffoldKey.currentState?.openDrawer();
                                      },
                                    ),
                                  ),
                                  destinations: [
                                    for (final tab in _tabs)
                                      switch (tab) {
                                        'repairs' =>
                                          const NavigationRailDestination(
                                            icon: Icon(Icons.build_outlined),
                                            selectedIcon: Icon(
                                              Icons.build_outlined,
                                            ),
                                            label: Text('Repairs'),
                                          ),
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
                                        notification.dragDetails != null) {
                                      _programmaticTabTarget = null;
                                      if (_visitedTabs.length < _tabs.length) {
                                        setState(
                                          () => _visitedTabs.addAll(_tabs),
                                        );
                                      }
                                    }
                                    return false;
                                  },
                                  child: RepaintBoundary(
                                    child: PageView(
                                      controller: _pageController,
                                      physics: const PageScrollPhysics(),
                                      onPageChanged: (index) {
                                        if (_programmaticTabTarget != null) {
                                          if (index == _programmaticTabTarget) {
                                            _programmaticTabTarget = null;
                                          }
                                          return;
                                        }
                                        if (_tab == index) return;
                                        HapticFeedback.selectionClick();
                                        setState(() {
                                          _dialOpen = false;
                                          _tab = index;
                                          _visitedTabs.add(_tabs[index]);
                                        });
                                        if (_tabs[index] == 'studio') {
                                          ProductEvents.current?.record(
                                            ProductScreenName.studio,
                                          );
                                        }
                                      },
                                      children: [
                                        for (final tab in _tabs)
                                          _KeepAliveTab(
                                            key: ValueKey('main-tab-$tab'),
                                            child: !_visitedTabs.contains(tab)
                                                ? const SizedBox.shrink()
                                                : RepaintBoundary(
                                                    child: switch (tab) {
                                                      'repairs' =>
                                                        MaintenanceHubScreen(
                                                          api: _api,
                                                          workspace: _workspace,
                                                          embedded: true,
                                                          onBackToProperties:
                                                              () =>
                                                                  _selectTab(0),
                                                        ),
                                                      'studio' => StudioScreen(
                                                        api: _api,
                                                        workspace: _workspace,
                                                        billing: _billing,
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
                                          ),
                                      ],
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
                  if (showThumbBar)
                    KiviloFloatingSpeedDial(
                      open: _dialOpen,
                      query: '',
                      verifyNeedsYou: _verifyNeedsYou,
                      leftInset: tablet ? 80 : 0,
                      onSearchTap: _openSearchSheet,
                      onClearSearch: () {},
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
                      onCheckOut: () {
                        setState(() => _dialOpen = false);
                        _create(moveOut: true);
                      },
                      onClientCheck: _showClientChecks
                          ? () {
                              setState(() => _dialOpen = false);
                              _clientChecks();
                            }
                          : null,
                      onLogRepair: () {
                        setState(() => _dialOpen = false);
                        _openMaintenance(logNew: true);
                      },
                    ),
                ],
              ),
            );
          },
        ),
      );
    },
  );

  Widget _overview() {
    final work = _workspace.party == null;
    return KiviloContent(
      maxWidth: 1200,
      child: RefreshIndicator(
              onRefresh: _refresh,
              child: StreamBuilder<_HomeSnapshot>(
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
                    _lastSnapshot = snapshot.data;
                  }
                  final effectiveHome =
                      snapshot.data ??
                      (snapshot.hasError && !refusal ? _lastSnapshot : null);
                  // A failure is never shown as an empty list: there is no all-clear here.
                  if (snapshot.hasError && (effectiveHome == null || refusal)) {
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

                  if (effectiveHome == null) {
                    return const KiviloHomeSkeleton();
                  }
                  _maybeShowWelcome();
                  final home = effectiveHome;
                  final data = home.tasks;
                  final properties = home.properties;
                  final partyHomes = home.partyHomes;
                  final ownedProperties = home.ownedProperties;
                  final teamDetail = home.teamDetail;
                  final text = Theme.of(context).textTheme;
                  final firstUse =
                      work && !_workspace.contexts.work && properties.isEmpty;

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
                      : partyHomes.isNotEmpty || ownedProperties.isNotEmpty;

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

                      final bottomInset = MediaQuery.paddingOf(context).bottom;
                      return SingleChildScrollView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: EdgeInsets.fromLTRB(
                          16,
                          10,
                          16,
                          work && _hasActiveWork
                              ? 156 + bottomInset
                              : 32 + bottomInset,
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
                            ],
                            if (work && firstUse) ...[
                              const SizedBox(height: 6),
                              _firstPropertyCard(),
                              const SizedBox(height: kiviloSectionGap),
                              const HandoverGuide(),
                            ],
                            if (work && !firstUse)
                              ..._prioritySection(
                                latestDraft: latestDraft,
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
                                columns: columns,
                                cardWidth: cardWidth,
                              ),
                            if (work) ...[
                              const SizedBox(height: 28),
                              _SupportFooter(
                                onGuides: () => _openHelp(),
                                onFaqs: () => _openHelp(initialSection: 1),
                                onChat: _openSupportChat,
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
                              if (home.partyHomesError != null &&
                                  partyHomes.isEmpty &&
                                  ownedProperties.isEmpty) ...[
                                const SizedBox(height: kiviloSectionGap),
                                KiviloNotice(
                                  tone: KiviloTone.error,
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      Text(home.partyHomesError!),
                                      const SizedBox(height: 8),
                                      Align(
                                        alignment: Alignment.centerLeft,
                                        child: TextButton(
                                          style: kiviloTertiaryStyle(context),
                                          onPressed: _refresh,
                                          child: Text(t.tryAgain),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                              if (partyGroups.isEmpty &&
                                  !hasProperties &&
                                  home.partyHomesError == null) ...[
                                const SizedBox(height: kiviloSectionGap),
                                _allClear(),
                              ],
                              if (partyHomes.isNotEmpty ||
                                  ownedProperties.isNotEmpty) ...[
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
                                    for (final property in ownedProperties)
                                      SizedBox(
                                        width: cardWidth,
                                        child: OwnedHomeCard(
                                          property: property,
                                          api: _api,
                                        ),
                                      ),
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
    );
  }

  List<Widget> _prioritySection({
    required HomeTask? latestDraft,
    required HomeSummary summary,
    required List<HomeTask> actionTasks,
    required List<HomeTask> waitingTasks,
    required List<HomeTask> comingUpTasks,
    required ({int needsYou, int waiting, int? freeLeft})? checks,
    required bool truncated,
    required List<PropertyWorkItem> properties,
  }) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final neutralBadgeBg = dark
        ? const Color(0xFF222226)
        : const Color(0xFFEBEBF0);
    final now = DateTime.now();
    final orderedActionTasks = [...actionTasks]
      ..sort((a, b) {
        final rankDiff =
            upNextActionRank(a, now) - upNextActionRank(b, now);
        if (rankDiff != 0) return rankDiff;
        final dateDiff = (a.date ?? '9999').compareTo(b.date ?? '9999');
        if (dateDiff != 0) return dateDiff;
        return a.id.compareTo(b.id);
      });
    final shownActionTasks = orderedActionTasks
        .take(latestDraft == null ? 2 : 1)
        .toList();
    final hasExtraActions =
        orderedActionTasks.length > shownActionTasks.length;
    final checksNeedsYou = checks?.needsYou ?? 0;
    final checksWaiting = checks?.waiting ?? 0;

    final pastDueComingUp =
        comingUpTasks.where((t) => isUpNextTaskPastDue(t, now)).toList()
          ..sort((a, b) => (a.date ?? '').compareTo(b.date ?? ''));
    final promotedPastDue =
        pastDueComingUp.isEmpty ? null : pastDueComingUp.first;
    final remainingComingUp = promotedPastDue == null
        ? comingUpTasks
        : comingUpTasks.where((t) => t.id != promotedPastDue.id).toList();
    final remainingPastDueComingUp = remainingComingUp
        .where((t) => isUpNextTaskPastDue(t, now))
        .length;

    final enquiredProperties =
        properties.where((p) => p.listingEnquiries > 0).toList()
          ..sort((a, b) => b.listingEnquiries.compareTo(a.listingEnquiries));
    final attentionCount =
        (latestDraft != null ? 1 : 0) +
        orderedActionTasks.length +
        checksNeedsYou +
        pastDueComingUp.length;
    final liveListings = properties.where((p) => p.listingPublished).length;
    final totalEnquiries = properties.fold<int>(
      0,
      (sum, p) => sum + p.listingEnquiries,
    );
    final totalViews = properties.fold<int>(
      0,
      (sum, p) => sum + p.listingViews,
    );

    final ranked = <({int tier, String tiebreak, int order, _UpNextCardData card})>[];
    var nextOrder = 0;
    void addCard(int tier, String tiebreak, _UpNextCardData card) {
      ranked.add((tier: tier, tiebreak: tiebreak, order: nextOrder++, card: card));
    }

    if (promotedPastDue != null) {
      addCard(
        0,
        'a:${promotedPastDue.date ?? ''}',
        _UpNextCardData(
          title: promotedPastDue.title,
          subtitle: promotedPastDue.property,
          badge: 'Review',
          badgeBg: kivilo.redSoft,
          badgeFg: kivilo.red,
          dotColor: kivilo.red,
          footer: homeTaskDate(promotedPastDue, now: now) ?? 'Overdue',
          onTap: () => _open(promotedPastDue),
        ),
      );
    }

    var shownRepairActions = 0;
    for (final task in shownActionTasks) {
      if (task.kind == 'REPAIR_REPORTED' ||
          task.kind == 'REPAIR_COST' ||
          task.kind == 'REPAIR_CONFIRMATION') {
        shownRepairActions++;
      }
      final urgent = isUpNextTaskPastDue(task, now);
      final date = homeTaskDate(task, now: now);
      addCard(
        urgent ? 0 : 1,
        '${urgent ? 'b' : 'a'}:${task.date ?? '9999'}',
        _UpNextCardData(
          title: task.title,
          subtitle: task.property,
          badge: urgent ? 'Review' : 'Open',
          badgeBg: urgent ? kivilo.redSoft : neutralBadgeBg,
          badgeFg: urgent ? kivilo.red : kivilo.ink,
          dotColor: urgent ? kivilo.red : kivilo.amber,
          footer: urgent && date != null ? date : 'Needs your action',
          onTap: () => _open(task),
        ),
      );
    }

    if (latestDraft != null) {
      final isCheckOut =
          latestDraft.kind == 'CHECK_OUT' ||
          latestDraft.title.toLowerCase().contains('check-out');
      addCard(
        3,
        'a',
        _UpNextCardData(
          title: latestDraft.title,
          subtitle: latestDraft.property,
          badge: 'Resume',
          badgeBg: neutralBadgeBg,
          badgeFg: kivilo.ink,
          dotColor: kivilo.accent,
          footer: isCheckOut ? 'Check-out draft' : 'Check-in draft',
          onTap: () => _open(latestDraft),
        ),
      );
    }

    if (enquiredProperties.isNotEmpty) {
      if (enquiredProperties.length == 1) {
        final item = enquiredProperties.first;
        addCard(
          2,
          'c',
          _UpNextCardData(
            title:
                '${item.listingEnquiries} listing ${item.listingEnquiries == 1 ? 'enquiry' : 'enquiries'}',
            subtitle: item.listingViews > 0
                ? '${item.address} (${item.listingViews} views)'
                : item.address,
            badge: 'View',
            badgeBg: kivilo.greenSoft,
            badgeFg: kivilo.green,
            dotColor: kivilo.green,
            footer: 'Live listing',
            onTap: () => _openProperty(item.id),
          ),
        );
      } else {
        addCard(
          2,
          'c',
          _UpNextCardData(
            title: '$totalEnquiries listing enquiries',
            subtitle: 'Across ${enquiredProperties.length} live listings',
            badge: 'Marketing',
            badgeBg: kivilo.greenSoft,
            badgeFg: kivilo.green,
            dotColor: kivilo.green,
            footer: 'Live listing',
            onTap: () {
              final studioIndex = _tabs.indexOf('studio');
              if (studioIndex >= 0) _selectTab(studioIndex);
            },
          ),
        );
      }
    }
    if (hasExtraActions) {
      addCard(
        1,
        'c',
        _UpNextCardData(
          title: 'Needs action',
          count: '${orderedActionTasks.length}${truncated ? '+' : ''}',
          subtitle: '${orderedActionTasks.length} items to review',
          badge: 'View all',
          badgeBg: neutralBadgeBg,
          badgeFg: kivilo.ink,
          dotColor: kivilo.accent,
          footer: 'Open task list',
          onTap: () => _viewAll('ACTION', includeDrafts: false),
        ),
      );
    }
    if (summary.maintenanceOpen > 0) {
      final unseenUrgentRepairs =
          summary.maintenanceNeedsAction > shownRepairActions;
      addCard(
        unseenUrgentRepairs ? 1 : 3,
        'b',
        _UpNextCardData(
          title: 'Maintenance log',
          count: '${summary.maintenanceOpen}',
          subtitle: summary.maintenanceNeedsAction > 0
              ? '${summary.maintenanceNeedsAction} urgent'
              : 'Tap to review & log',
          badge: 'Open',
          badgeBg: summary.maintenanceNeedsAction > 0
              ? kivilo.redSoft
              : neutralBadgeBg,
          badgeFg: summary.maintenanceNeedsAction > 0 ? kivilo.red : kivilo.ink,
          dotColor: summary.maintenanceNeedsAction > 0
              ? kivilo.red
              : kivilo.amber,
          footer: 'Open repairs',
          onTap: () => _openMaintenance(),
        ),
      );
    }
    if (remainingComingUp.isNotEmpty) {
      final firstComingUp = remainingComingUp.first;
      final overdueComingUpCount = remainingPastDueComingUp > 0
          ? remainingPastDueComingUp
          : (promotedPastDue == null ? summary.renewalsOverdue : 0);
      final dueSoon = isUpNextTaskDueSoon(firstComingUp, now);
      addCard(
        overdueComingUpCount > 0
            ? 0
            : dueSoon
            ? 2
            : 4,
        'a:${firstComingUp.date ?? '9999'}',
        _UpNextCardData(
          title: 'Coming up',
          count: '${remainingComingUp.length}${truncated ? '+' : ''}',
          subtitle: firstComingUp.title,
          badge: 'View',
          badgeBg: overdueComingUpCount > 0 ? kivilo.redSoft : neutralBadgeBg,
          badgeFg: overdueComingUpCount > 0 ? kivilo.red : kivilo.ink,
          dotColor: overdueComingUpCount > 0 ? kivilo.red : kivilo.amber,
          footer: overdueComingUpCount > 0
              ? '$overdueComingUpCount overdue'
              : 'Renewals & deadlines',
          onTap: () => _viewAll('COMING_UP', includeDrafts: false),
        ),
      );
    }
    if (waitingTasks.isNotEmpty) {
      final waitingWho = waitingTasks.first.person?.trim() ?? '';
      addCard(
        5,
        'a',
        _UpNextCardData(
          title: 'Waiting',
          count: '${waitingTasks.length}${truncated ? '+' : ''}',
          subtitle: waitingWho.isNotEmpty ? waitingWho : 'Signatures & replies',
          badge: 'View',
          badgeBg: neutralBadgeBg,
          badgeFg: kivilo.ink,
          dotColor: kivilo.inkSecondary,
          footer: 'Waiting on others',
          onTap: () => _viewAll('WAITING', includeDrafts: false),
        ),
      );
    }
    if (checksNeedsYou > 0 || checksWaiting > 0) {
      addCard(
        checksNeedsYou > 0 ? 2 : 5,
        'b',
        _UpNextCardData(
          title: checksNeedsYou > 0 ? 'Client checks' : 'Checks waiting',
          count: '${checksNeedsYou > 0 ? checksNeedsYou : checksWaiting}',
          subtitle: checksNeedsYou > 0
              ? 'Verification needs you'
              : 'Waiting on clients',
          badge: 'Open',
          badgeBg: neutralBadgeBg,
          badgeFg: kivilo.ink,
          dotColor: checksNeedsYou > 0 ? kivilo.accent : kivilo.inkSecondary,
          footer: 'CEA due diligence',
          onTap: _clientChecks,
        ),
      );
    }

    ranked.sort((a, b) {
      final tierDiff = a.tier.compareTo(b.tier);
      if (tierDiff != 0) return tierDiff;
      final tieDiff = a.tiebreak.compareTo(b.tiebreak);
      if (tieDiff != 0) return tieDiff;
      return a.order.compareTo(b.order);
    });
    final cards = [for (final entry in ranked) entry.card];

    if (properties.isEmpty && cards.isEmpty) {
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

    if (cards.isEmpty) {
      return [
        _UpNextHeader(
          title: headline,
          subtitle: 'All caught up',
          subtitleColor: kivilo.green,
        ),
      ];
    }

    final subtitleParts = <String>[
      headline,
      if (attentionCount > 0)
        '$attentionCount ${attentionCount == 1 ? 'needs attention' : 'need attention'}'
      else if (liveListings > 0)
        '$liveListings live ${liveListings == 1 ? 'listing' : 'listings'}',
      if (totalEnquiries > 0)
        '$totalEnquiries ${totalEnquiries == 1 ? 'enquiry' : 'enquiries'}'
      else if (liveListings > 0 && totalViews > 0 && attentionCount == 0)
        '$totalViews ${totalViews == 1 ? 'view' : 'views'}',
    ];

    return [
      _UpNextHeader(
        title: 'Up next',
        subtitle: subtitleParts.join(', '),
        subtitleColor: kivilo.inkSecondary,
        onTap: () => _viewAll('ACTION', includeDrafts: true),
      ),
      _UpNextCarousel(cards: cards),
    ];
  }

  List<Widget> _propertiesSection({
    required List<PropertyWorkItem> properties,
    required String? propertiesError,
    required AgencyDetail? teamDetail,
    required int columns,
    required double cardWidth,
  }) {
    final visible = properties.where(_filter.includes).toList();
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
        _filter != PropertyFilter.all || _assigneeId != null;

    if (propertiesError != null && properties.isEmpty) {
      return [
        const SizedBox(height: 16),
        KiviloNotice(
          tone: KiviloTone.error,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(propertiesError),
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  style: kiviloTertiaryStyle(context),
                  onPressed: _refresh,
                  child: Text(t.tryAgain),
                ),
              ),
            ],
          ),
        ),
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
    final dark = Theme.of(context).brightness == Brightness.dark;
    final dividerColor = dark
        ? Colors.white.withValues(alpha: 0.08)
        : context.kivilo.hairline;
    final largeHeader = MediaQuery.textScalerOf(context).scale(14) >= 22;
    final filterTabs = KiviloViewTabs(
      labels: [for (final filter in visibleFilters) filter.label],
      counts: [
        for (final filter in visibleFilters)
          filter.state != 'active' || _filter.state != 'active'
              ? null
              : '${properties.where(filter.includes).length}',
      ],
      selected: selectedFilterIndex < 0 ? 0 : selectedFilterIndex,
      onChanged: (index) => _selectFilter(visibleFilters[index]),
    );

    return [
      const SizedBox(height: 22),
      Text(
        'Portfolio',
        style: Theme.of(context).textTheme.headlineMedium,
      ),
      const SizedBox(height: 4),
      KeyedSubtree(
        key: _propertiesKey,
        child: agentPill == null
            ? filterTabs
            : largeHeader
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Align(alignment: Alignment.centerLeft, child: agentPill),
                  const SizedBox(height: 8),
                  filterTabs,
                ],
              )
            : Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(child: filterTabs),
                  const SizedBox(width: 8),
                  agentPill,
                ],
              ),
      ),
      const SizedBox(height: 4),
      AnimatedSwitcher(
        duration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 200),
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        child: KeyedSubtree(
          key: ValueKey<bool>(visible.isEmpty),
          child: visible.isEmpty && !hasNonDefaultFilter
              ? _firstPropertyCard()
              : visible.isEmpty
              ? Card(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      children: [
                        Icon(
                          _filter == PropertyFilter.trash
                              ? Icons.delete_outline
                              : Icons.inventory_2_outlined,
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
                          _filter == PropertyFilter.trash
                              ? 'Deleted drafts stay here for 30 days before permanent removal.'
                              : _filter == PropertyFilter.archived
                              ? 'Archived properties stay out of active work while keeping all reports available.'
                              : t.tryAnotherAddressOrTenantOrChange,
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: TextButton(
                            style: kiviloTertiaryStyle(context),
                            onPressed: () {
                              final refetch =
                                  _assigneeId != null ||
                                  _filter.state != 'active';
                              setState(() {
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
              : columns == 1
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var i = 0; i < visible.length; i++) ...[
                      if (i > 0)
                        Divider(
                          height: 1,
                          thickness: 0.6,
                          indent: 86,
                          color: dividerColor,
                        ),
                      PropertyCard(
                        property: visible[i],
                        onTap: () {
                          HapticFeedback.selectionClick();
                          _openProperty(visible[i].id);
                        },
                      ),
                    ],
                  ],
                )
              : Wrap(
                  spacing: 16,
                  runSpacing: 12,
                  children: [
                    for (final property in visible)
                      SizedBox(
                        width: cardWidth,
                        child: PropertyCard(
                          property: property,
                          onTap: () {
                            HapticFeedback.selectionClick();
                            _openProperty(property.id);
                          },
                        ),
                      ),
                  ],
                ),
        ),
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
              style: text.headlineSmall,
            ),
            const SizedBox(height: 8),
            Text(
              'Add an address to shoot listing photos, run check-ins, and track renewals.',
              textAlign: TextAlign.center,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 22),
            FilledButton.icon(
              onPressed: _createProperty,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(56),
                textStyle: (text.labelLarge ?? const TextStyle()).copyWith(
                  fontSize: 16,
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
    this.counts,
    required this.selected,
    required this.onAvatarTap,
    required this.onTabChanged,
  });

  final String avatarName;
  final List<String> labels;
  final List<String?>? counts;
  final int selected;
  final VoidCallback onAvatarTap;
  final ValueChanged<int> onTabChanged;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final narrow = MediaQuery.sizeOf(context).width < 360;
    final horizontalPadding = narrow ? 10.0 : 12.0;
    final idleBg = dark ? kivilo.surfaceRaised : kivilo.pillIdleBg;
    final idleBorder = dark
        ? Border.all(color: Colors.white.withValues(alpha: 0.03), width: 1)
        : null;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return ColoredBox(
      color: kivilo.canvas,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              KiviloMonogramAvatar(
                name: avatarName,
                size: 40,
                tooltip: 'Account menu',
                onTap: onAvatarTap,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        for (var i = 0; i < labels.length; i++) ...[
                          if (i > 0) const SizedBox(width: 6),
                          () {
                            final count = (counts != null && i < counts!.length)
                                ? counts![i]
                                : null;
                            final hasCount = count != null && count.isNotEmpty;
                            final isSelected = i == selected;
                            final labelStyle = TextStyle(
                              color: isSelected
                                  ? kivilo.pillActiveFg
                                  : kivilo.pillIdleFg,
                              fontSize: narrow ? 13 : 14,
                              fontWeight: isSelected
                                  ? FontWeight.w600
                                  : FontWeight.w500,
                              letterSpacing: -0.2,
                            );
                            return Semantics(
                              button: true,
                              selected: isSelected,
                              child: Material(
                                color: Colors.transparent,
                                child: InkWell(
                                  onTap: () => onTabChanged(i),
                                  borderRadius: BorderRadius.circular(999),
                                  child: ConstrainedBox(
                                    constraints: const BoxConstraints(
                                      minHeight: 44,
                                    ),
                                    child: Center(
                                      widthFactor: 1,
                                      child: AnimatedContainer(
                                        duration: reduceMotion
                                            ? Duration.zero
                                            : const Duration(milliseconds: 180),
                                        curve: Curves.easeOutCubic,
                                        height: 40,
                                        padding: EdgeInsets.symmetric(
                                          horizontal: horizontalPadding,
                                        ),
                                        decoration: BoxDecoration(
                                          color: isSelected
                                              ? kivilo.pillActiveBg
                                              : idleBg,
                                          borderRadius: BorderRadius.circular(
                                            999,
                                          ),
                                          border: isSelected
                                              ? null
                                              : idleBorder,
                                        ),
                                        child: Center(
                                          widthFactor: 1,
                                          heightFactor: 1,
                                          child: hasCount
                                              ? Row(
                                                  mainAxisSize:
                                                      MainAxisSize.min,
                                                  children: [
                                                    Text(
                                                      labels[i],
                                                      maxLines: 1,
                                                      softWrap: false,
                                                      style: labelStyle,
                                                    ),
                                                    const SizedBox(width: 6),
                                                    Text(
                                                      count,
                                                      maxLines: 1,
                                                      softWrap: false,
                                                      style: TextStyle(
                                                        color: isSelected
                                                            ? kivilo
                                                                  .pillActiveFg
                                                                  .withValues(
                                                                    alpha: 0.72,
                                                                  )
                                                            : kivilo.pillIdleFg
                                                                  .withValues(
                                                                    alpha: 0.64,
                                                                  ),
                                                        fontSize: 12,
                                                        fontWeight:
                                                            FontWeight.w500,
                                                        fontFeatures: const [
                                                          FontFeature.tabularFigures(),
                                                        ],
                                                      ),
                                                    ),
                                                  ],
                                                )
                                              : Text(
                                                  labels[i],
                                                  maxLines: 1,
                                                  softWrap: false,
                                                  style: labelStyle,
                                                ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            );
                          }(),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _UpNextCardData {
  const _UpNextCardData({
    required this.title,
    this.count,
    required this.subtitle,
    required this.badge,
    required this.badgeBg,
    required this.badgeFg,
    required this.dotColor,
    required this.footer,
    required this.onTap,
  });

  final String title;
  final String? count;
  final String subtitle;
  final String badge;
  final Color badgeBg;
  final Color badgeFg;
  final Color dotColor;
  final String footer;
  final VoidCallback onTap;
}

class _UpNextHeader extends StatelessWidget {
  const _UpNextHeader({
    required this.title,
    required this.subtitle,
    required this.subtitleColor,
    this.onTap,
  });

  final String title;
  final String subtitle;
  final Color subtitleColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final headingRow = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(
          child: Text(
            title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: text.headlineMedium,
          ),
        ),
        if (onTap != null) ...[
          const SizedBox(width: 2),
          Icon(Icons.chevron_right, size: 22, color: kivilo.inkSecondary),
        ],
      ],
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 4, 2, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (onTap != null)
            InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(10),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 44),
                child: Align(
                  alignment: Alignment.centerLeft,
                  widthFactor: 1,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: headingRow,
                  ),
                ),
              ),
            )
          else
            headingRow,
          const SizedBox(height: 3),
          Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: text.bodyMedium?.copyWith(
              color: subtitleColor,
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

class _UpNextCarousel extends StatelessWidget {
  const _UpNextCarousel({required this.cards});

  final List<_UpNextCardData> cards;

  @override
  Widget build(BuildContext context) {
    final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
    final height = (122 * scale.clamp(1.0, 1.75)).ceilToDouble();
    return SizedBox(
      height: height,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        clipBehavior: Clip.none,
        itemCount: cards.length,
        separatorBuilder: (_, _) => const SizedBox(width: 12),
        itemBuilder: (context, index) =>
            _UpNextCard(data: cards[index], width: 268),
      ),
    );
  }
}

class _UpNextCard extends StatelessWidget {
  const _UpNextCard({required this.data, required this.width});

  final _UpNextCardData data;
  final double width;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final borderSide = dark
        ? BorderSide(color: Colors.white.withValues(alpha: 0.03), width: 1)
        : BorderSide.none;
    final dividerColor = dark
        ? Colors.white.withValues(alpha: 0.04)
        : kivilo.hairline;
    return SizedBox(
      width: width,
      child: Material(
        color: kivilo.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: borderSide,
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: data.onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 14, 10),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (data.count != null && data.count!.isNotEmpty)
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Flexible(
                                  child: Text(
                                    data.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: text.titleMedium,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  data.count!,
                                  maxLines: 1,
                                  style: text.labelLarge?.copyWith(
                                    color: kivilo.inkSecondary,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                ),
                              ],
                            )
                          else
                            Text(
                              data.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: text.titleMedium,
                            ),
                          if (data.subtitle.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(
                              data.subtitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: text.bodyMedium?.copyWith(
                                color: kivilo.inkSecondary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: data.badgeBg,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        data.badge,
                        style: text.labelMedium?.copyWith(
                          color: data.badgeFg,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Container(height: 0.5, color: dividerColor),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 9, 16, 12),
                child: Row(
                  children: [
                    Container(
                      width: 7,
                      height: 7,
                      decoration: BoxDecoration(
                        color: data.dotColor,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        data.footer,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: text.bodySmall?.copyWith(
                          fontWeight: FontWeight.w500,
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

class _SupportFooter extends StatelessWidget {
  const _SupportFooter({
    required this.onGuides,
    required this.onFaqs,
    required this.onChat,
    required this.onLegal,
  });

  final VoidCallback onGuides;
  final VoidCallback onFaqs;
  final VoidCallback onChat;
  final VoidCallback onLegal;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Support',
            style: text.headlineMedium,
          ),
          const SizedBox(height: 10),
          _SupportActionRow(label: 'View guides', onTap: onGuides),
          _SupportActionRow(label: 'FAQs', onTap: onFaqs),
          _SupportActionRow(label: 'Chat with us', onTap: onChat),
          const SizedBox(height: 6),
          InkWell(
            onTap: onLegal,
            borderRadius: BorderRadius.circular(12),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  vertical: 10,
                  horizontal: 2,
                ),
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
                        style: text.bodyMedium?.copyWith(
                          color: kivilo.inkSecondary,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                  ],
                ),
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
    final text = Theme.of(context).textTheme;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(
                child: Text(
                  label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: text.titleMedium?.copyWith(color: kivilo.ink),
                ),
              ),
              const SizedBox(width: 4),
              Icon(Icons.chevron_right, size: 20, color: kivilo.inkSecondary),
            ],
          ),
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

/// Whole calendar days from [now] until an ISO `YYYY-MM-DD` date string.
@visibleForTesting
int? upNextDateDaysUntil(String? isoDate, DateTime now) {
  if (isoDate == null || isoDate.length < 10) return null;
  final parsed = DateTime.tryParse(isoDate.substring(0, 10));
  if (parsed == null) return null;
  final today = DateTime(now.year, now.month, now.day);
  final target = DateTime(parsed.year, parsed.month, parsed.day);
  return target.difference(today).inDays;
}

/// True when a deadline or lease end date has already passed.
@visibleForTesting
bool isUpNextTaskPastDue(HomeTask task, DateTime now) {
  if (task.overdue) return true;
  if (task.dateKind != 'ENDS' && task.dateKind != 'DEADLINE') return false;
  final days = upNextDateDaysUntil(task.date, now);
  return days != null && days < 0;
}

/// True when a deadline or lease end date falls within the next 14 days.
@visibleForTesting
bool isUpNextTaskDueSoon(HomeTask task, DateTime now) {
  if (task.dateKind != 'ENDS' && task.dateKind != 'DEADLINE') return false;
  final days = upNextDateDaysUntil(task.date, now);
  return days != null && days >= 0 && days <= 14;
}

/// Priority bucket for sorting ACTION tasks by operational urgency.
@visibleForTesting
int upNextActionRank(HomeTask task, DateTime now) {
  if (isUpNextTaskPastDue(task, now)) return 0;
  if (task.kind == 'REPAIR_REPORTED' ||
      task.kind == 'REPAIR_COST' ||
      task.kind == 'REPAIR_CONFIRMATION' ||
      task.kind == 'ANSWER_DEPOSIT' ||
      task.kind == 'RESPOND_MOVE_IN_NOTICE') {
    return 1;
  }
  return 2;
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
            constraints: const BoxConstraints(minHeight: 44, maxWidth: 152),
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
