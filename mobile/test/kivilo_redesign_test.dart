import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/renewal.dart';
import 'package:kivilo/models/support.dart';
import 'package:kivilo/screens/appearance_onboarding_screen.dart';
import 'package:kivilo/screens/guides_screen.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/maintenance_hub_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/screens/support_chat_screen.dart';
import 'package:kivilo/screens/tenancy_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/ui/app_welcome_drawer.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_drawer.dart';
import 'package:kivilo/ui/kivilo_guides.dart';
import 'package:kivilo/ui/kivilo_icons.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/marketing_walkthrough_drawer.dart';
import 'package:package_info_plus/package_info_plus.dart';

class _RedesignApi extends Api {
  _RedesignApi({this.tasksOverride, this.propertiesOverride})
    : super(attachAuth: false);

  final HomeTasks? tasksOverride;
  final List<PropertyWorkItem>? propertiesOverride;

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'yuxi',
    name: 'Yuxi Lin',
    roles: ['AGENT'],
    country: 'SG',
    contexts: UserContexts(work: true, landlord: false, tenant: false),
  );

  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);

  @override
  Future<String?> workspacePreference() async => 'all';

  @override
  Future<void> saveWorkspacePreference(String? value) async {}

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return tasksOverride ??
        const HomeTasks(
          tasks: [
            HomeTask(
              id: 'draft-1',
              group: 'ACTION',
              kind: 'CONTINUE_INSPECTION',
              capacity: 'AGENT',
              propertyId: 'p1',
              property: '38 Cairnhill #12-04',
              tenancyId: 't1',
              title: 'Continue the check-in',
              dateKind: 'STARTED',
              href: '/inspections/draft-1',
            ),
          ],
        );
  }

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return propertiesOverride ??
        [
          PropertyWorkItem.fromJson({
            'id': 'p1',
            'address': '38 Cairnhill #12-04',
            'country': 'SG',
            'state': 'ACTIVE',
            'tenant': 'Tan Wei Ming',
            'stage': 'CHECK_IN_IN_PROGRESS',
            'stageLabel': 'Check-in in progress',
            'nextStep': '6 of 6 rooms reviewed',
            'attention': {
              'openRepairs': 0,
              'pendingUpdates': 0,
              'depositAnswersMissing': 0,
            },
            'reports': 1,
            'tenancies': 1,
          }),
        ];
  }

  @override
  Future<List<RenewalReminder>> renewalWork({
    String? agencyId,
    bool personal = false,
  }) async => [];

  @override
  Future<AgentBranding?> branding() async => null;

  @override
  Future<WorkspacePlan> plan() async =>
      const WorkspacePlan(pro: false, activeProperties: 1, limit: 5, seats: 1);

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async => const StudioOverview(
    stagingEnabled: true,
    stagingUsage: StagingUsage(used: 1, limit: 60, remaining: 59, plan: 'PRO'),
    origin: 'https://my.kivilo.app',
    properties: [],
  );

  @override
  Future<Map<String, dynamic>> deletionRequest() async => {'request': null};

  @override
  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async => [
    const TenancySummary(
      id: 't1',
      role: 'AGENT',
      propertyId: 'p1',
      property: '38 Cairnhill #12-04',
      postalCode: '229659',
      landlord: 'Kelvin Lim',
      tenant: 'Tan Wei Ming',
      maintenanceCases: 2,
      inspections: 1,
    ),
  ];

  @override
  Future<PropertyOverview> propertyOverview(String id) async => PropertyOverview(
    id: id,
    address: '38 Cairnhill #12-04',
    line1: '38 Cairnhill',
    unit: '#12-04',
    postalCode: '229659',
    propertyType: 'PRIVATE_NON_LANDED',
    state: 'ACTIVE',
    stage: 'RUNNING',
    stageLabel: 'Tenancy active',
    attention: const PropertyAttention(
      openRepairs: 2,
      pendingUpdates: 0,
      depositAnswersMissing: 0,
    ),
    canOpenTimeline: true,
    canOpenMarketing: true,
    terms: const [
      PropertyTerm(
        tenancyId: 't1',
        startDate: '2026-01-01',
        endDate: '2027-12-31',
        tenant: 'Tan Wei Ming',
        landlord: 'Kelvin Lim',
        tenancy: TenancySummary(
          id: 't1',
          role: 'AGENT',
          propertyId: 'p1',
          property: '38 Cairnhill #12-04',
          postalCode: '229659',
          landlord: 'Kelvin Lim',
          tenant: 'Tan Wei Ming',
          maintenanceCases: 2,
          inspections: 1,
        ),
        reports: [
          PropertyReport(
            id: 'r1',
            kind: 'CHECK_IN',
            status: 'COMPLETED',
            createdAt: '2026-01-01T08:00:00Z',
          ),
        ],
      ),
    ],
  );

  @override
  Future<List<MaintenanceCaseSummary>> maintenanceCases(String tenancyId) async =>
      [
        const MaintenanceCaseSummary(
          id: 'case-1',
          title: 'Master bedroom AC leaking',
          description: 'Water dripping onto bedside wall.',
          category: 'AIRCON',
          priority: 'URGENT',
          status: 'ACKNOWLEDGED',
          repairAttempts: 0,
          asset: 'Daikin aircon',
        ),
      ];

  @override
  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async =>
      const [];

  @override
  Future<TenancyDetail> tenancy(String tenancyId) async => const TenancyDetail(
    id: 't1',
    role: 'AGENT',
    agentMayAgreeCosts: false,
    canEditMinorRepairCap: true,
    canEditAgentAuthority: true,
    minorRepairCap: '150',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var robotoLoaded = false;

  setUpAll(() async {
    robotoLoaded = await _loadRobotoIfAvailable();
    FlutterSecureStorage.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.0',
      buildNumber: '31',
      buildSignature: '',
    );
    await KiviloAuth.instance.initialize();
  });

  test('KiviloMonogramAvatar computes initials cleanly', () {
    expect(KiviloMonogramAvatar.initialsFor('Yuxi Lin'), 'YL');
    expect(KiviloMonogramAvatar.initialsFor('Mira'), 'M');
    expect(KiviloMonogramAvatar.initialsFor(''), 'K');
    expect(KiviloMonogramAvatar.initialsFor('   '), 'K');
  });

  testWidgets('Open Door mark paints cleanly in filled and outline modes across Light and Dark themes', (
    tester,
  ) async {
    for (final theme in [buildKiviloTheme(), buildKiviloDarkTheme()]) {
      await tester.pumpWidget(
        MaterialApp(
          theme: theme,
          home: const Scaffold(
            body: Center(
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  KiviloMark(size: 40),
                  SizedBox(width: 12),
                  KiviloMark(size: 20, outline: true),
                  KiviloAppearanceIcon(size: 20),
                  KiviloSettingsIcon(size: 20),
                  KiviloTeamIcon(size: 20),
                  KiviloBillingIcon(size: 20),
                  KiviloLanguageIcon(size: 20),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(KiviloOpenDoorMark), findsNWidgets(2));
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('SettingsScreen Appearance picker defaults to Dark and switches to Light and back', (
    tester,
  ) async {
    AppAppearance.choice.value = ThemeMode.dark;
    addTearDown(() => AppAppearance.choice.value = ThemeMode.dark);

    await tester.pumpWidget(
      ValueListenableBuilder<ThemeMode>(
        valueListenable: AppAppearance.choice,
        builder: (context, mode, _) => MaterialApp(
          theme: buildKiviloTheme(),
          darkTheme: buildKiviloDarkTheme(),
          themeMode: mode,
          home: SettingsScreen(api: _RedesignApi(), trackView: false),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(find.text('Appearance'), 250);
    await tester.pumpAndSettle();
    expect(find.text('Dark'), findsOneWidget);

    await tester.tap(find.text('Appearance'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Light'));
    await tester.pumpAndSettle();
    expect(AppAppearance.choice.value, ThemeMode.light);
    expect(find.text('Light'), findsOneWidget);

    await tester.tap(find.text('Appearance'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Dark').last);
    await tester.pumpAndSettle();
    expect(AppAppearance.choice.value, ThemeMode.dark);
    expect(tester.takeException(), isNull);
  });

  testWidgets('AppearanceOnboardingScreen previews Dark/Light live and Continue persists choice', (
    tester,
  ) async {
    AppAppearance.choice.value = ThemeMode.dark;
    AppAppearance.needsOnboarding.value = true;
    addTearDown(() {
      AppAppearance.choice.value = ThemeMode.dark;
      AppAppearance.needsOnboarding.value = false;
    });
    ThemeMode? saved;

    await tester.pumpWidget(
      ValueListenableBuilder<ThemeMode>(
        valueListenable: AppAppearance.choice,
        builder: (context, mode, _) => MaterialApp(
          theme: buildKiviloTheme(),
          darkTheme: buildKiviloDarkTheme(),
          themeMode: mode,
          home: AppearanceOnboardingScreen(
            onContinue: (chosen) async {
              saved = chosen;
              AppAppearance.choice.value = chosen;
              AppAppearance.needsOnboarding.value = false;
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Choose your look'), findsOneWidget);
    expect(find.text('You can switch anytime in Settings.'), findsOneWidget);
    expect(find.byType(KiviloOpenDoorMark), findsOneWidget);

    await tester.tap(find.text('Light'));
    await tester.pumpAndSettle();
    expect(AppAppearance.choice.value, ThemeMode.light);

    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(saved, ThemeMode.light);
    expect(AppAppearance.needsOnboarding.value, isFalse);
    expect(tester.takeException(), isNull);
  });

  testWidgets('HomeScreen renders OLED Dark palette cleanly without exceptions', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: HomeScreen(api: _RedesignApi()),
      ),
    );
    await tester.pumpAndSettle();

    final scaffold = tester.widget<Scaffold>(find.byType(Scaffold).first);
    expect(scaffold.backgroundColor, Colors.black);
    expect(find.text('Continue the check-in'), findsOneWidget);
    expect(find.text('38 Cairnhill #12-04'), findsAtLeastNWidgets(1));
    expect(tester.takeException(), isNull);
  });

  testWidgets('Top navigation pills sit on a single horizontal row at 390x844', (
    tester,
  ) async {
    final baseTheme = buildKiviloTheme();
    final theme = robotoLoaded
        ? baseTheme.copyWith(
            textTheme: baseTheme.textTheme.apply(fontFamily: 'Roboto'),
          )
        : baseTheme;

    tester.view.devicePixelRatio = 1;
    // Flutter's fallback Ahem test font renders wide 14x14px square glyphs.
    tester.view.physicalSize = Size(robotoLoaded ? 390 : 520, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: theme,
        home: HomeScreen(api: _RedesignApi()),
      ),
    );
    await tester.pumpAndSettle();

    final propertiesCenter = tester.getCenter(find.text('Properties'));
    final repairsCenter = tester.getCenter(find.text('Repairs'));
    final marketingCenter = tester.getCenter(find.text('Marketing'));
    expect((propertiesCenter.dy - repairsCenter.dy).abs(), lessThan(1.0));
    expect((propertiesCenter.dy - marketingCenter.dy).abs(), lessThan(1.0));
    expect(find.text('Home'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home shows quiet portfolio header and compact alert strip without tall hero button', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: HomeScreen(api: _RedesignApi()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Up next'), findsOneWidget);
    expect(find.text('1 active property, 1 needs attention'), findsOneWidget);
    expect(find.text('Continue the check-in'), findsOneWidget);
    expect(find.text('Resume'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Resume'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home adapts to marketing workflow when live listing enquiries exist', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _RedesignApi(
      tasksOverride: const HomeTasks(tasks: []),
      propertiesOverride: [
        PropertyWorkItem.fromJson({
          'id': 'p2',
          'address': 'Martin Modern #09-01',
          'country': 'SG',
          'state': 'ACTIVE',
          'tenant': '',
          'stage': 'NOT_STARTED',
          'stageLabel': 'Ready to lease',
          'nextStep': 'Listing live · 24 views',
          'attention': {
            'openRepairs': 0,
            'pendingUpdates': 0,
            'depositAnswersMissing': 0,
          },
          'reports': 0,
          'tenancies': 0,
          'listingSlug': 'martin-09-01',
          'listingPublished': true,
          'listingViews': 24,
          'listingEnquiries': 3,
        }),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: HomeScreen(api: api),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Up next'), findsOneWidget);
    expect(
      find.text('1 active property, 1 live listing, 3 enquiries'),
      findsOneWidget,
    );
    expect(find.text('3 listing enquiries'), findsOneWidget);
    expect(find.text('Martin Modern #09-01 (24 views)'), findsOneWidget);
    expect(find.text('View'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Animated speed-dial morphs + to x with monochrome filter pills, and PageView slides tabs left-to-right', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: HomeScreen(api: _RedesignApi()),
      ),
    );
    await tester.pumpAndSettle();

    // Calm 2-section Home: Up next carousel + Portfolio section + monochrome All filter, without 2x2 KPI wall.
    expect(find.text('Up next'), findsOneWidget);
    expect(find.text('Properties'), findsOneWidget);
    expect(find.text('Portfolio'), findsOneWidget);
    expect(find.text('Renewals'), findsNothing);
    expect(find.text('Signatures'), findsNothing);
    expect(find.text('All'), findsOneWidget);
    final allPillContainer = tester.widget<AnimatedContainer>(
      find
          .ancestor(of: find.text('All'), matching: find.byType(AnimatedContainer))
          .first,
    );
    expect(
      (allPillContainer.decoration! as BoxDecoration).color,
      Colors.white,
    );
    await tester.scrollUntilVisible(
      find.text('Privacy & terms'),
      200,
      scrollable: find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .first,
    );
    expect(find.text('Support'), findsOneWidget);
    expect(find.text('View guides'), findsOneWidget);
    expect(find.text('FAQs'), findsOneWidget);
    expect(find.text('Chat with us'), findsOneWidget);

    // Triggering + starts animation rather than snapping instantly.
    await tester.tap(find.bySemanticsLabel('Quick actions'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 150));
    expect(find.byType(BackdropFilter), findsOneWidget);
    expect(find.bySemanticsLabel('Close quick actions'), findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('Add property'), findsOneWidget);
    expect(find.text('Start check-out'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Close quick actions'));
    await tester.pumpAndSettle();
    expect(find.byType(BackdropFilter), findsNothing);
    expect(find.text('Add property'), findsNothing);

    bool? pillSelected(String label) {
      final match = find.ancestor(
        of: find.text(label),
        matching: find.byWidgetPredicate(
          (w) => w is Semantics && w.properties.button == true,
        ),
      );
      if (match.evaluate().isEmpty) return null;
      return tester.widget<Semantics>(match.first).properties.selected;
    }

    // Tapping Marketing directly from Properties jumps to page 2 without
    // flashing Repairs in the top pill bar or mounting MaintenanceHubScreen.
    await tester.ensureVisible(find.text('Marketing'));
    await tester.tap(find.text('Marketing'));
    for (var step = 0; step < 6; step++) {
      await tester.pump(const Duration(milliseconds: 40));
      expect(pillSelected('Repairs'), isFalse);
      expect(pillSelected('Marketing'), isTrue);
      expect(find.byType(MaintenanceHubScreen), findsNothing);
    }
    await tester.pumpAndSettle();
    final pageView = tester.widget<PageView>(find.byType(PageView));
    expect(pageView.controller?.page?.round(), 2);
    expect(find.byType(MaintenanceHubScreen), findsNothing);

    // Swiping left-to-right moves from Marketing -> Repairs -> Properties (page 0)
    // and mounts MaintenanceHubScreen on intentional drag.
    // Start above the showcase Before/After drag slider so PageView owns the fling.
    await tester.flingFrom(const Offset(40, 180), const Offset(300, 0), 800);
    await tester.pumpAndSettle();
    expect(pageView.controller?.page?.round(), 1);
    expect(find.byType(MaintenanceHubScreen), findsOneWidget);
    expect(pillSelected('Repairs'), isTrue);
    await tester.flingFrom(const Offset(40, 180), const Offset(300, 0), 800);
    await tester.pumpAndSettle();
    expect(pageView.controller?.page?.round(), 0);
    expect(pillSelected('Properties'), isTrue);

    // Direct jump from Properties -> Marketing -> Properties never flashes Repairs.
    await tester.tap(find.text('Marketing'));
    await tester.pumpAndSettle();
    expect(pageView.controller?.page?.round(), 2);
    await tester.tap(find.text('Properties').first);
    for (var step = 0; step < 6; step++) {
      await tester.pump(const Duration(milliseconds: 40));
      expect(pillSelected('Repairs'), isFalse);
      expect(pillSelected('Properties'), isTrue);
    }
    await tester.pumpAndSettle();
    expect(pageView.controller?.page?.round(), 0);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Appearance onboarding renders cleanly on a narrow 320x568 viewport', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 568);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: AppearanceOnboardingScreen(onContinue: (_) async {}),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Choose your look'), findsOneWidget);
    expect(find.text('Dark'), findsOneWidget);
    expect(find.text('Light'), findsOneWidget);
    expect(find.text('Continue'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Account drawer slides cleanly in front of the bottom search bar', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: HomeScreen(api: _RedesignApi()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Search Kivilo').hitTestable(), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Account menu'));
    await tester.pumpAndSettle();

    expect(find.byType(KiviloAccountDrawer), findsOneWidget);
    expect(find.text('Search Kivilo').hitTestable(), findsNothing);
    expect(find.bySemanticsLabel('Quick actions').hitTestable(), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Empty agent workspace shows Phantom-style Create your first property card', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _RedesignApi(
      tasksOverride: const HomeTasks(tasks: []),
      propertiesOverride: const [],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: HomeScreen(api: api),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Your portfolio starts here'), findsOneWidget);
    expect(find.text('Create your first property'), findsOneWidget);
    expect(find.byType(KiviloOpenDoorMark), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Home refresh causes zero layout shift and hides refreshingTasks text', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: HomeScreen(api: _RedesignApi()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Refreshing tasks…'), findsNothing);
    final dyBefore = tester.getTopLeft(find.text('Up next')).dy;

    await tester.drag(find.text('Portfolio'), const Offset(0, 300));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('Refreshing tasks…'), findsNothing);
    expect(tester.getTopLeft(find.text('Up next')).dy, dyBefore);
    await tester.pumpAndSettle();
  });

  testWidgets('GuidesScreen lists 10 guides, filters cleanly, and opens SupportChatScreen', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final supportApi = _SupportTestApi();
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: GuidesScreen(api: supportApi),
      ),
    );
    await tester.pumpAndSettle();

    expect(kiviloGuidesCatalog.length, 10);
    expect(find.text('Check-in and Check-out Handovers'), findsOneWidget);

    await tester.tap(find.text('Marketing'));
    await tester.pumpAndSettle();
    expect(find.text('Virtual Staging and Listing Marketing'), findsOneWidget);
    expect(find.text('Check-in and Check-out Handovers'), findsNothing);

    await tester.tap(find.text('All'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'basement');
    await tester.pumpAndSettle();
    expect(find.text('Offline Capture and Poor-Signal Sync'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Chat with Kivilo Support'),
      200,
      scrollable: find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .first,
    );
    await tester.tap(find.text('Chat with Kivilo Support'));
    await tester.pumpAndSettle();
    expect(find.byType(SupportChatScreen), findsOneWidget);
  });

  testWidgets('SupportChatScreen renders AI + Staff bubbles and sends optimistic messages', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final supportApi = _SupportTestApi();
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: SupportChatScreen(api: supportApi, enablePolling: false),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Kivilo Support'), findsOneWidget);
    expect(find.text('AI'), findsWidgets);
    expect(find.text('Staff'), findsOneWidget);
    expect(
      find.text('A person from the Kivilo team will reply here.'),
      findsOneWidget,
    );

    await tester.enterText(
      find.byType(TextField),
      'Can you check my last upload?',
    );
    await tester.tap(find.bySemanticsLabel('Send message'));
    await tester.pumpAndSettle();
    expect(supportApi.sentMessages, contains('Can you check my last upload?'));
    expect(find.text('Can you check my last upload?'), findsOneWidget);
  });

  testWidgets('StudioScreen auto-opens 4-room walkthrough drawer once on first empty visit', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final tinyImage = MemoryImage(
      Uint8List.fromList([
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
        0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
        0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x60, 0x60, 0x60, 0x00,
        0x00, 0x00, 0x05, 0x00, 0x01, 0x87, 0xA4, 0x2F, 0xB4, 0x00, 0x00, 0x00,
        0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
      ]),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: StudioScreen(
          api: _EmptyStudioTestApi(),
          autoShowWalkthrough: true,
          demoImageProviderBuilder: (_) => tinyImage,
        ),
      ),
    );
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 40));
    });
    await tester.pumpAndSettle();

    expect(find.byType(MarketingWalkthroughSheet), findsOneWidget);
    expect(find.text('See demo'), findsNothing);
    expect(find.text('Master bedroom'), findsOneWidget);
    expect(find.text('Living room'), findsOneWidget);
    expect(find.text('Kitchen'), findsOneWidget);
    expect(find.text('Service yard'), findsOneWidget);

    await tester.tap(find.text('Not now'));
    await tester.pumpAndSettle();
    expect(find.byType(MarketingWalkthroughSheet), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Welcome drawer advances across 3 slides including live staging slider', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final tinyImage = MemoryImage(
      Uint8List.fromList([
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
        0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
        0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x60, 0x60, 0x60, 0x00,
        0x00, 0x00, 0x05, 0x00, 0x01, 0x87, 0xA4, 0x2F, 0xB4, 0x00, 0x00, 0x00,
        0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
      ]),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: FilledButton(
                onPressed: () => showAppWelcomeDrawer(
                  context: context,
                  origin: 'https://my.kivilo.app',
                  imageBuilder: (_) => tinyImage,
                ),
                child: const Text('Open welcome'),
              ),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open welcome'));
    await tester.pumpAndSettle();
    expect(find.text('01  HANDOVERS'), findsOneWidget);
    expect(find.text('Handovers that hold up'), findsOneWidget);

    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('02  MARKETING'), findsOneWidget);
    expect(find.text('Stage messy rooms fast'), findsOneWidget);

    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('03  REPAIRS & HELP'), findsOneWidget);
    expect(find.text('Repairs and 24/7 help'), findsOneWidget);

    await tester.tap(find.text('Get started'));
    await tester.pumpAndSettle();
    expect(find.text('Welcome to Kivilo'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Maintenance log is reachable via top Repairs pill, Home Up next, Speed Dial, and PropertyScreen top shortcut', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _RedesignApi(
      tasksOverride: const HomeTasks(
        tasks: [
          HomeTask(
            id: 'repair-1',
            group: 'ACTION',
            kind: 'REPAIR_REPORTED',
            capacity: 'AGENT',
            propertyId: 'p1',
            property: '38 Cairnhill #12-04',
            tenancyId: 't1',
            title: 'Master bedroom AC leaking',
            href: '/maintenance/case-1',
          ),
          HomeTask(
            id: 'repair-2',
            group: 'WAITING',
            kind: 'REPAIR_COST',
            capacity: 'AGENT',
            propertyId: 'p1',
            property: '38 Cairnhill #12-04',
            tenancyId: 't1',
            title: 'Kitchen tap repair',
            href: '/maintenance/case-2',
          ),
        ],
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: HomeScreen(api: api),
      ),
    );
    await tester.pumpAndSettle();

    // 1. Up next carousel surfaces Maintenance log + inline count directly on Home with no middle dots.
    expect(find.textContaining('·'), findsNothing);
    expect(find.text('Maintenance log'), findsOneWidget);
    expect(find.text('2'), findsNWidgets(2));
    expect(find.text('Open repairs'), findsOneWidget);

    // 2. Speed dial exposes Log repair alongside main actions.
    await tester.tap(find.bySemanticsLabel('Quick actions'));
    await tester.pumpAndSettle();
    expect(find.text('Log repair'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Close quick actions'));
    await tester.pumpAndSettle();

    // 3. Maintenance does not belong inside the left account drawer.
    await tester.tap(find.bySemanticsLabel('Account menu'));
    await tester.pumpAndSettle();
    expect(
      find.descendant(
        of: find.byType(KiviloAccountDrawer),
        matching: find.text('Maintenance log'),
      ),
      findsNothing,
    );
    await tester.tap(
      find.descendant(
        of: find.byType(KiviloAccountDrawer),
        matching: find.byIcon(Icons.close),
      ),
    );
    await tester.pumpAndSettle();

    // 4. Top navigation exposes Repairs pill with count 2 and switches straight to embedded MaintenanceHubScreen -> TenancyScreen.
    expect(find.text('Repairs'), findsOneWidget);
    await tester.ensureVisible(find.text('Repairs'));
    await tester.tap(find.text('Repairs'));
    await tester.pumpAndSettle();
    expect(find.byType(MaintenanceHubScreen), findsOneWidget);
    expect(find.text('Maintenance log'), findsAtLeastNWidgets(1));
    expect(find.text('38 Cairnhill #12-04'), findsWidgets);
    expect(find.text('2 repairs'), findsOneWidget);
    await tester.tap(
      find.descendant(
        of: find.byType(MaintenanceHubScreen),
        matching: find.text('38 Cairnhill #12-04'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(TenancyScreen), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Master bedroom AC leaking'),
      250,
      scrollable: find.descendant(
        of: find.byType(TenancyScreen),
        matching: find.byType(Scrollable),
      ),
    );
    expect(find.text('Master bedroom AC leaking'), findsOneWidget);

    // 4. PropertyScreen renders pinned section navigation pills and jumps cleanly to Maintenance log.
    await tester.pumpWidget(
      MaterialApp(
        key: const ValueKey('property-root'),
        theme: buildKiviloTheme(),
        darkTheme: buildKiviloDarkTheme(),
        themeMode: ThemeMode.dark,
        home: PropertyScreen(propertyId: 'p1', api: api),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('Overview'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('Reports'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.textContaining('·'),
      ),
      findsNothing,
    );
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('Maintenance log'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('2'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('Assets'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('More'),
      ),
      findsOneWidget,
    );

    await tester.tap(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('Maintenance log'),
      ),
    );
    await tester.pumpAndSettle();
    final repairTop = tester.getTopLeft(find.text('Master bedroom AC leaking')).dy;
    expect(repairTop, lessThan(844));
    expect(tester.takeException(), isNull);
  });

  testWidgets('Welcome drawer, Guides, and FAQs prefetch slide and preview URLs ahead of swipes and expands', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final tinyImage = MemoryImage(
      Uint8List.fromList([
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
        0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
        0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x60, 0x60, 0x60, 0x00,
        0x00, 0x00, 0x05, 0x00, 0x01, 0x87, 0xA4, 0x2F, 0xB4, 0x00, 0x00, 0x00,
        0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
      ]),
    );

    final welcomeRequested = <String>{};
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloDarkTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: FilledButton(
                onPressed: () => showAppWelcomeDrawer(
                  context: context,
                  origin: 'https://kivilo.test',
                  imageBuilder: (url) {
                    welcomeRequested.add(url);
                    return tinyImage;
                  },
                ),
                child: const Text('Open welcome'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open welcome'));
    await tester.pumpAndSettle();

    expect(
      welcomeRequested,
      containsAll(appWelcomeImageUrls('https://kivilo.test')),
    );
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();

    final requestedGuidesAndFaqs = <String>{};
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloDarkTheme(),
        home: GuidesScreen(
          api: _RedesignApi(),
          demoImageBuilder: (url) {
            requestedGuidesAndFaqs.add(url);
            return tinyImage;
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    for (final guide in kiviloGuidesCatalog) {
      expect(
        requestedGuidesAndFaqs.any((url) => url.endsWith(guide.thumbPath)),
        isTrue,
      );
    }

    await tester.tap(find.text('FAQs'));
    await tester.pumpAndSettle();
    for (final faq in kiviloFaqsCatalog) {
      expect(
        requestedGuidesAndFaqs.any((url) => url.endsWith(faq.imagePath)),
        isTrue,
      );
    }
    expect(tester.takeException(), isNull);
  });
}

class _SupportTestApi extends Api {
  _SupportTestApi() : super(attachAuth: false);

  final List<String> sentMessages = [];

  @override
  Future<SupportOverview> supportOverview() async => SupportOverview(
    assistantEnabled: true,
    assistantName: 'Kivilo AI',
    activeCase: SupportCaseDetail(
      id: 'case-1',
      subject: 'Virtual staging question',
      status: 'OPEN',
      handedOff: true,
      createdAt: DateTime(2026, 12, 4),
      updatedAt: DateTime(2026, 12, 4),
      messages: [
        SupportChatMessage(
          id: 'm1',
          author: 'CUSTOMER',
          body: 'How do credits work?',
          createdAt: DateTime(2026, 12, 4, 10, 0),
        ),
        SupportChatMessage(
          id: 'm2',
          author: 'ASSISTANT',
          body: 'Free HDR is unlimited and Pro includes 60 credits/mo.',
          createdAt: DateTime(2026, 12, 4, 10, 1),
        ),
        SupportChatMessage(
          id: 'm3',
          author: 'STAFF',
          body: 'Hi! Checked your account and topped up 1 extra credit.',
          createdAt: DateTime(2026, 12, 4, 10, 5),
        ),
        for (var i = 0; i < sentMessages.length; i++)
          SupportChatMessage(
            id: 'local-$i',
            author: 'CUSTOMER',
            body: sentMessages[i],
            createdAt: DateTime(2026, 12, 4, 10, 6),
          ),
      ],
    ),
    cases: const [],
  );

  @override
  Future<SupportOverview> sendSupportMessage({
    required String body,
    String? caseId,
    required String clientId,
    String source = 'mobile',
    String? locale,
  }) async {
    sentMessages.add(body);
    return supportOverview();
  }
}

class _EmptyStudioTestApi extends Api {
  _EmptyStudioTestApi() : super(attachAuth: false);

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'yuxi',
    name: 'Yuxi Lin',
    roles: ['AGENT'],
    country: 'SG',
    contexts: UserContexts(work: true, landlord: false, tenant: false),
  );

  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);

  @override
  Future<String?> workspacePreference() async => 'personal';

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async => const StudioOverview(
    stagingEnabled: true,
    stagingUsage: StagingUsage(
      used: 0,
      limit: 1,
      remaining: 1,
      plan: 'FREE',
      isTrial: true,
    ),
    origin: 'https://my.kivilo.app',
    properties: [],
  );
}

Future<bool> _loadRobotoIfAvailable() async {
  final candidates = <Directory>[
    Directory(
      '${File(Platform.resolvedExecutable).parent.parent.parent.path}/material_fonts',
    ),
    if (Platform.environment['FLUTTER_ROOT'] case final root?)
      Directory('$root/bin/cache/artifacts/material_fonts'),
  ];
  for (final dir in candidates) {
    final regular = File('${dir.path}/Roboto-Regular.ttf');
    if (!regular.existsSync()) continue;
    final loader = FontLoader('Roboto');
    for (final name in [
      'Roboto-Regular.ttf',
      'Roboto-Medium.ttf',
      'Roboto-Bold.ttf',
    ]) {
      final file = File('${dir.path}/$name');
      if (file.existsSync()) {
        final bytes = await file.readAsBytes();
        loader.addFont(Future.value(ByteData.sublistView(bytes)));
      }
    }
    await loader.load();
    return true;
  }
  return false;
}
