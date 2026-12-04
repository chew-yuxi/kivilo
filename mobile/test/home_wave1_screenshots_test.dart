import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/support.dart';
import 'package:kivilo/screens/appearance_onboarding_screen.dart';
import 'package:kivilo/screens/guides_screen.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/maintenance_hub_screen.dart';
import 'package:kivilo/screens/profile_branding_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/screens/sign_in_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/screens/support_chat_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/secure_session_store.dart';
import 'package:kivilo/ui/app_welcome_drawer.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _stage = String.fromEnvironment('RENDER_STAGE');

final _tinyPng = Uint8List.fromList([
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
  0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x60, 0x60, 0x60, 0x00,
  0x00, 0x00, 0x05, 0x00, 0x01, 0x87, 0xA4, 0x2F, 0xB4, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
]);

class _MemoryStorage extends GotrueAsyncStorage {
  final _items = <String, String>{};
  @override
  Future<String?> getItem({required String key}) async => _items[key];
  @override
  Future<void> setItem({required String key, required String value}) async =>
      _items[key] = value;
  @override
  Future<void> removeItem({required String key}) async => _items.remove(key);
}

ThemeData _withRoboto(ThemeData base) => base.copyWith(
  textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
  primaryTextTheme: base.primaryTextTheme.apply(fontFamily: 'Roboto'),
  appBarTheme: base.appBarTheme.copyWith(
    titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
  ),
  filledButtonTheme: FilledButtonThemeData(
    style: base.filledButtonTheme.style?.copyWith(
      textStyle: WidgetStatePropertyAll(
        (base.filledButtonTheme.style?.textStyle?.resolve({}) ??
                const TextStyle())
            .copyWith(fontFamily: 'Roboto'),
      ),
    ),
  ),
  outlinedButtonTheme: OutlinedButtonThemeData(
    style: base.outlinedButtonTheme.style?.copyWith(
      textStyle: WidgetStatePropertyAll(
        (base.outlinedButtonTheme.style?.textStyle?.resolve({}) ??
                const TextStyle())
            .copyWith(fontFamily: 'Roboto'),
      ),
    ),
  ),
  textButtonTheme: TextButtonThemeData(
    style: base.textButtonTheme.style?.copyWith(
      textStyle: WidgetStatePropertyAll(
        (base.textButtonTheme.style?.textStyle?.resolve({}) ??
                const TextStyle())
            .copyWith(fontFamily: 'Roboto'),
      ),
    ),
  ),
);

Future<void> _loadFonts() async {
  final fontDir = Directory(
    '/Users/liguro/flutter/bin/cache/artifacts/material_fonts',
  );
  if (!fontDir.existsSync()) return;

  final roboto = FontLoader('Roboto');
  for (final name in [
    'Roboto-Regular.ttf',
    'Roboto-Medium.ttf',
    'Roboto-Bold.ttf',
    'Roboto-Light.ttf',
  ]) {
    final file = File('${fontDir.path}/$name');
    if (file.existsSync()) {
      final bytes = await file.readAsBytes();
      roboto.addFont(Future.value(ByteData.sublistView(bytes)));
    }
  }
  await roboto.load();

  final iconsFile = File('${fontDir.path}/MaterialIcons-Regular.otf');
  if (iconsFile.existsSync()) {
    final icons = FontLoader('MaterialIcons');
    final bytes = await iconsFile.readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(bytes)));
    await icons.load();
  }
}

class _ScreenshotApi extends Api {
  _ScreenshotApi({this.emptyPortfolio = false}) : super(attachAuth: false);

  final bool emptyPortfolio;

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'yuxi',
    name: 'Yuxi Lin',
    roles: ['AGENT'],
    country: 'SG',
    phone: '+65 9123 4567',
    email: 'yuxi@kivilo.app',
    contexts: UserContexts(work: true, landlord: false, tenant: false),
  );

  @override
  Future<AgencyIndex> agencies() async => const AgencyIndex(
    agencies: [
      AgencySummary(
        id: 'agency-1',
        name: 'PropNex Team',
        role: 'OWNER',
        memberCount: 4,
      ),
    ],
    invitations: [],
  );

  @override
  Future<AgencyDetail> agency(String id) async => const AgencyDetail(
    id: 'agency-1',
    name: 'PropNex Team',
    role: 'OWNER',
    canManage: true,
    members: [
      AgencyMember(
        id: 'm1',
        stakeholderId: 'yuxi',
        name: 'Yuxi Lin',
        email: 'yuxi@kivilo.app',
        role: 'OWNER',
        status: 'ACTIVE',
        assignedTenancies: 4,
      ),
      AgencyMember(
        id: 'm2',
        stakeholderId: 'jac',
        name: 'Jac Wong',
        email: 'jac@kivilo.app',
        role: 'AGENT',
        status: 'ACTIVE',
        assignedTenancies: 2,
      ),
    ],
    tenancies: [],
    activity: [],
  );

  @override
  Future<String?> workspacePreference() async => 'all';

  @override
  Future<void> saveWorkspacePreference(String? value) async {}

  @override
  Future<AgentBranding?> branding() async => const AgentBranding(
    agencyName: 'Kivilo Partners',
    ceaRegistration: 'R064218G',
    agencyLicence: 'L3009250K',
  );

  @override
  Future<WorkspacePlan> plan() async =>
      const WorkspacePlan(pro: true, activeProperties: 6, limit: 25, seats: 4);

  @override
  Future<Map<String, dynamic>> deletionRequest() async => {'request': null};

  @override
  Future<SupportOverview> supportOverview() async => SupportOverview(
    assistantEnabled: true,
    assistantName: 'Kivilo AI',
    activeCase: SupportCaseDetail(
      id: 'case-wave3',
      subject: 'Staging credits question',
      status: 'OPEN',
      handedOff: true,
      createdAt: DateTime(2026, 12, 4),
      updatedAt: DateTime(2026, 12, 4),
      messages: [
        SupportChatMessage(
          id: 'w1',
          author: 'CUSTOMER',
          body: 'Does virtual staging keep the room dimensions identical?',
          createdAt: DateTime(2026, 12, 4, 10, 0),
        ),
        SupportChatMessage(
          id: 'w2',
          author: 'ASSISTANT',
          body:
              'Yes! Kivilo locks existing walls, windows, aircon units and floor tiles so staged listings reflect real proportions. Standard uses 1 credit and Studio HD 2K uses 2 credits.',
          createdAt: DateTime(2026, 12, 4, 10, 1),
        ),
        SupportChatMessage(
          id: 'w3',
          author: 'CUSTOMER',
          body: 'Thanks! Could someone check my Pro invoice receipt?',
          createdAt: DateTime(2026, 12, 4, 10, 2),
        ),
        SupportChatMessage(
          id: 'w4',
          author: 'STAFF',
          body:
              'Hi Yuxi, I have checked your billing record and emailed a fresh PDF copy.',
          createdAt: DateTime(2026, 12, 4, 10, 4),
        ),
      ],
    ),
    cases: const [],
  );

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    if (emptyPortfolio) return const HomeTasks(tasks: []);
    final now = DateTime.now();
    final renewDate = now
        .add(const Duration(days: 14))
        .toIso8601String()
        .substring(0, 10);
    return HomeTasks(
      tasks: [
        const HomeTask(
          id: 'draft-1',
          group: 'ACTION',
          kind: 'CONTINUE_INSPECTION',
          capacity: 'AGENT',
          propertyId: 'p2',
          property: '38 Cairnhill #12-04',
          tenancyId: 't2',
          title: 'Continue the check-in',
          date: '2026-12-01T08:00:00Z',
          dateKind: 'STARTED',
          href: '/inspections/insp-draft',
        ),
        const HomeTask(
          id: 'repair-1',
          group: 'ACTION',
          kind: 'REPAIR_REPORTED',
          capacity: 'AGENT',
          propertyId: 'p3',
          property: 'The Sail #28-02 · Living room AC',
          tenancyId: 't3',
          title: 'Acknowledge repair request',
          date: '2026-12-02T09:00:00Z',
          dateKind: 'REPORTED',
          href: '/maintenance/case-1',
        ),
        const HomeTask(
          id: 'wait-1',
          group: 'WAITING',
          kind: 'SIGNATURES',
          capacity: 'AGENT',
          propertyId: 'p4',
          property: '21 Nassim Hill #03-01',
          tenancyId: 't4',
          title: 'Signatures on the check-in report',
          person: 'Waiting on Alex Lim (tenant)',
          href: '/inspections/insp-sign',
        ),
        HomeTask(
          id: 'renew-1',
          group: 'COMING_UP',
          kind: 'RENEWAL_DUE',
          capacity: 'AGENT',
          propertyId: 'p5',
          property: '18 Marina View #22-01',
          tenancyId: 't5',
          title: 'Decide on the renewal',
          date: renewDate,
          dateKind: 'ENDS',
          href: '/renewals/t5',
        ),
      ],
      dueDiligence: true,
      dueDiligenceCounts: (needsYou: 1, waiting: 1, freeLeft: null),
    );
  }

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    if (emptyPortfolio) return const <PropertyWorkItem>[];
    final now = DateTime.now();
    String iso(int daysOffset) =>
        now.add(Duration(days: daysOffset)).toIso8601String();
    return [
      PropertyWorkItem(
        id: 'p2',
        address: '38 Cairnhill #12-04',
        state: 'ACTIVE',
        tenant: 'Tan Wei Ming',
        landlord: 'Kelvin Lim',
        stage: 'CHECK_IN_AWAITING',
        stageLabel: 'Check-in ready',
        reports: 1,
        agencyName: 'PropNex Team',
        leadAgentName: 'Yuxi Lin',
        nextStep: '6 of 6 rooms reviewed',
        startDate: iso(-1),
        endDate: iso(364),
      ),
      PropertyWorkItem(
        id: 'p3',
        address: 'The Sail #28-02',
        state: 'ACTIVE',
        tenant: 'Priya Nair',
        landlord: 'Kelvin Lim',
        stage: 'RUNNING',
        stageLabel: 'Tenancy running',
        reports: 1,
        agencyName: 'PropNex Team',
        leadAgentName: 'Jac Wong',
        attention: const PropertyAttention(openRepairs: 2),
        startDate: iso(-351),
        endDate: iso(14),
      ),
      const PropertyWorkItem(
        id: 'p1',
        address: 'Martin Modern #09-01',
        state: 'ACTIVE',
        tenant: '',
        landlord: 'Clara Ng',
        stage: 'PRE_LEASE',
        stageLabel: 'Ready to lease',
        reports: 0,
        agencyName: 'PropNex Team',
        nextStep: 'Listing live · 24 views',
        marketingPhotoCount: 8,
        listingSlug: 'martin-09-01',
        listingPublished: true,
        listingViews: 24,
        listingEnquiries: 3,
      ),
    ];
  }

  @override
  Future<PropertyOverview> propertyOverview(String id) async {
    if (readingSavedCopy) throw StateError('empty');
    return PropertyOverview(
      id: id,
      address: '38 Cairnhill #12-04',
      line1: '38 Cairnhill',
      unit: '#12-04',
      postalCode: '229659',
      propertyType: 'PRIVATE_NON_LANDED',
      state: 'ACTIVE',
      stage: 'CHECK_IN_IN_PROGRESS',
      stageLabel: 'Check-in in progress',
      attention: const PropertyAttention(
        openRepairs: 2,
        pendingUpdates: 0,
        depositAnswersMissing: 0,
      ),
      canOpenTimeline: true,
      canOpenMarketing: true,
      marketingPhotoCount: 8,
      terms: const [
        PropertyTerm(
          tenancyId: 't2',
          startDate: '2026-12-01',
          endDate: '2027-11-30',
          tenant: 'Tan Wei Ming',
          landlord: 'Kelvin Lim',
          monthlyRent: '4500',
          deposit: '9000',
          agencyName: 'PropNex Team',
          leadAgentName: 'Yuxi Lin',
          canOpenDocuments: true,
          tenancy: TenancySummary(
            id: 't2',
            role: 'AGENT',
            propertyId: 'p2',
            property: '38 Cairnhill #12-04',
            postalCode: '229659',
            landlord: 'Kelvin Lim',
            tenant: 'Tan Wei Ming',
            maintenanceCases: 2,
            inspections: 1,
          ),
          reports: [
            PropertyReport(
              id: 'insp-draft',
              kind: 'CHECK_IN',
              status: 'DRAFT',
              createdAt: '2026-12-01T08:00:00Z',
            ),
          ],
        ),
      ],
    );
  }

  @override
  Future<List<MaintenanceCaseSummary>> maintenanceCases(String tenancyId) async =>
      const [
        MaintenanceCaseSummary(
          id: 'case-1',
          title: 'Living room AC servicing',
          description: 'Filter cleaning and drainage flush.',
          category: 'AIRCON',
          priority: 'ROUTINE',
          status: 'ACKNOWLEDGED',
          repairAttempts: 1,
          asset: 'Mitsubishi inverter',
        ),
      ];

  @override
  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async =>
      const [];

  @override
  Future<TenancyDetail> tenancy(String tenancyId) async => const TenancyDetail(
    id: 't2',
    role: 'AGENT',
    agentMayAgreeCosts: false,
    canEditMinorRepairCap: true,
    canEditAgentAuthority: true,
    minorRepairCap: '150',
  );

  @override
  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async => [
    const TenancySummary(
      id: 't3',
      role: 'AGENT',
      propertyId: 'p3',
      property: 'The Sail #28-02',
      postalCode: '018986',
      landlord: 'Kelvin Lim',
      tenant: 'Rachel Tan',
      maintenanceCases: 2,
      inspections: 1,
    ),
    const TenancySummary(
      id: 't2',
      role: 'AGENT',
      propertyId: 'p2',
      property: '38 Cairnhill #12-04',
      postalCode: '229659',
      landlord: 'Kelvin Lim',
      tenant: 'Tan Wei Ming',
      maintenanceCases: 0,
      inspections: 1,
    ),
  ];

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    if (emptyPortfolio) {
      return const StudioOverview(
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
    return const StudioOverview(
      stagingEnabled: true,
      stagingUsage: StagingUsage(
        used: 2,
        limit: 60,
        remaining: 58,
        plan: 'PRO',
      ),
      origin: 'https://my.kivilo.app',
      properties: [
        StudioPropertyCard(
          id: 'p1',
          address: 'Martin Modern #09-01',
          country: 'SG',
          currency: 'SGD',
          propertyType: 'PRIVATE_NON_LANDED',
          agencyName: 'PropNex Team',
          hasTenancy: false,
          totalPhotos: 8,
          originalCount: 5,
          enhancedCount: 2,
          stagedCount: 1,
          listing: PropertyListingSummary(
            id: 'list-1',
            slug: 'martin-09-01',
            published: true,
            listingType: 'RENT',
            askingPrice: 6800,
            views: 24,
            enquiries: 3,
          ),
        ),
        StudioPropertyCard(
          id: 'p2',
          address: '38 Cairnhill #12-04',
          country: 'SG',
          currency: 'SGD',
          propertyType: 'PRIVATE_NON_LANDED',
          agencyName: 'PropNex Team',
          hasTenancy: true,
          totalPhotos: 6,
          originalCount: 6,
          enhancedCount: 0,
          stagedCount: 0,
        ),
      ],
    );
  }
}

Future<void> _capture(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String filename, {
  String dir = 'build/kivilo-redesign',
}) async {
  await tester.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    final outDir = Directory(dir);
    outDir.createSync(recursive: true);
    final file = File('${outDir.path}/$filename');
    await file.writeAsBytes(data!.buffer.asUint8List());
  });
}

void main() {
  if (_stage.isEmpty) {
    test('redesign screenshot helper skips unless RENDER_STAGE is set', () {
      expect(_stage, isEmpty);
    });
    return;
  }

  setUpAll(() async {
    await _loadFonts();
    FlutterSecureStorage.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.0',
      buildNumber: '31',
      buildSignature: '',
    );
    try {
      Supabase.instance.client;
    } catch (_) {
      await Supabase.initialize(
        url: 'https://kivilo.test',
        publishableKey: 'publishable',
        authOptions: FlutterAuthClientOptions(
          localStorage: const SecureSessionStore(),
          pkceAsyncStorage: _MemoryStorage(),
          detectSessionInUri: false,
          autoRefreshToken: false,
        ),
      );
    }
  });

  testWidgets('render real Flutter redesign screenshots', (tester) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688); // 390 x 844 logical
    addTearDown(tester.view.reset);

    final lightKey = GlobalKey();
    final api = _ScreenshotApi();
    await tester.pumpWidget(
      RepaintBoundary(
        key: lightKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.light,
          home: HomeScreen(api: api),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();

    // 1. Light Home
    await _capture(tester, lightKey, '01-light-home.png');

    // 2. Frosted Speed-Dial
    await tester.tap(find.bySemanticsLabel('Quick actions'));
    await tester.pumpAndSettle();
    await _capture(tester, lightKey, '02-light-dial.png');
    await tester.tap(find.bySemanticsLabel('Close quick actions'));
    await tester.pumpAndSettle();

    // 3. Avatar Drawer
    await tester.tap(find.bySemanticsLabel('Account menu'));
    await tester.pumpAndSettle();
    await _capture(tester, lightKey, '03-light-drawer.png');
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();

    // 4. OLED Dark Home
    final darkKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: darkKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: HomeScreen(api: _ScreenshotApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(tester, darkKey, '04-dark-home.png');

    // 5. Light Settings (including Appearance + bottom Open Door footer)
    final settingsKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: settingsKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.light,
          home: SettingsScreen(api: _ScreenshotApi(), trackView: false),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(tester, settingsKey, '05-light-settings.png');

    // Journey screens board: SignIn, Light Property, Dark Property, Light Marketing, Dark Marketing.
    Future<void> captureScreen(
      Widget child,
      ThemeMode mode,
      String filename,
    ) async {
      final key = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: _withRoboto(buildKiviloTheme()),
            darkTheme: _withRoboto(buildKiviloDarkTheme()),
            themeMode: mode,
            home: child,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pump();
      await _capture(tester, key, filename, dir: 'build/kivilo-screens');
    }

    await captureScreen(
      const SignInScreen(),
      ThemeMode.light,
      '01-light-signin.png',
    );
    await captureScreen(
      PropertyScreen(propertyId: 'p2', api: _ScreenshotApi()),
      ThemeMode.light,
      '02-light-property.png',
    );
    await captureScreen(
      PropertyScreen(propertyId: 'p2', api: _ScreenshotApi()),
      ThemeMode.dark,
      '03-dark-property.png',
    );
    await captureScreen(
      StudioScreen(
        api: _ScreenshotApi(),
        demoImageProviderBuilder: (_) => MemoryImage(_tinyPng),
      ),
      ThemeMode.light,
      '04-light-marketing.png',
    );
    await captureScreen(
      StudioScreen(
        api: _ScreenshotApi(),
        demoImageProviderBuilder: (_) => MemoryImage(_tinyPng),
      ),
      ThemeMode.dark,
      '05-dark-marketing.png',
    );
  });

  testWidgets('render Wave 2 Dark & Motion showcase screenshots', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688); // 390 x 844 logical
    addTearDown(tester.view.reset);

    // 1. Dark Onboarding
    final onboardingKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: onboardingKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: AppearanceOnboardingScreen(onContinue: (_) async {}),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      onboardingKey,
      '01-onboarding-dark.png',
      dir: 'build/kivilo-wave2',
    );

    // 2. Dark Home (default)
    final homeKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: homeKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: HomeScreen(api: _ScreenshotApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      homeKey,
      '02-dark-home.png',
      dir: 'build/kivilo-wave2',
    );

    // 3. Dark Frosted Speed-Dial Open (+ rotated to x)
    await tester.tap(find.bySemanticsLabel('Quick actions'));
    await tester.pumpAndSettle();
    await _capture(
      tester,
      homeKey,
      '03-dark-dial.png',
      dir: 'build/kivilo-wave2',
    );
    await tester.tap(find.bySemanticsLabel('Close quick actions'));
    await tester.pumpAndSettle();

    // 6. Dark Account Sidebar sliding cleanly in front of the bottom search bar
    await tester.tap(find.bySemanticsLabel('Account menu'));
    await tester.pumpAndSettle();
    await _capture(
      tester,
      homeKey,
      '06-dark-drawer.png',
      dir: 'build/kivilo-wave2',
    );
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();

    // 4. Scrolled Dark Home Bottom (Support section)
    final verticalScrollable = find
        .byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
        )
        .first;
    await tester.scrollUntilVisible(
      find.text('Privacy & terms'),
      200,
      scrollable: verticalScrollable,
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      homeKey,
      '04-dark-support.png',
      dir: 'build/kivilo-wave2',
    );

    // 5. Empty Agent Workspace (Create your first property card)
    final emptyKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: emptyKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: HomeScreen(api: _ScreenshotApi(emptyPortfolio: true)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      emptyKey,
      '05-dark-first-property.png',
      dir: 'build/kivilo-wave2',
    );
  });

  testWidgets('render Wave 3 walkthrough, guides, and support chat visuals', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688);
    addTearDown(tester.view.reset);

    final realDemoImages = <String, ImageProvider>{};
    for (final slug in ['bedroom', 'living', 'kitchen', 'yard']) {
      for (final kind in ['before', 'after']) {
        final file = File('../public/marketing-demo/$slug-$kind.jpg');
        if (file.existsSync()) {
          realDemoImages['$slug-$kind'] = MemoryImage(file.readAsBytesSync());
        }
      }
    }
    for (final hero in ['welcome-handover', 'welcome-tenancy']) {
      final file = File('../public/onboarding/$hero.jpg');
      if (file.existsSync()) {
        realDemoImages[hero] = MemoryImage(file.readAsBytesSync());
      }
    }
    ImageProvider resolveDemo(String url) {
      for (final entry in realDemoImages.entries) {
        if (url.contains('${entry.key}.jpg')) return entry.value;
      }
      return MemoryImage(_tinyPng);
    }

    // 1. Dark Studio auto-opened 4-room walkthrough drawer
    final walkthroughKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: walkthroughKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: StudioScreen(
            api: _ScreenshotApi(emptyPortfolio: true),
            autoShowWalkthrough: true,
            demoImageProviderBuilder: resolveDemo,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      walkthroughKey,
      '01-dark-walkthrough-drawer.png',
      dir: 'build/kivilo-wave3',
    );
    await tester.tap(find.text('Not now'));
    await tester.pumpAndSettle();

    // 2. Dark Guides hub
    final guidesKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: guidesKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: GuidesScreen(
            api: _ScreenshotApi(),
            demoImageBuilder: resolveDemo,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      guidesKey,
      '02-dark-guides-hub.png',
      dir: 'build/kivilo-wave3',
    );

    // 3. Dark Support chat (AI + Staff + Handoff)
    final supportKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: supportKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: SupportChatScreen(
            api: _ScreenshotApi(),
            enablePolling: false,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      supportKey,
      '03-dark-support-chat.png',
      dir: 'build/kivilo-wave3',
    );

    // 4. Dark App Welcome drawer (Slide 2 interactive before/after)
    final welcomeKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: welcomeKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: FilledButton(
                  onPressed: () => showAppWelcomeDrawer(
                    context: context,
                    origin: 'https://my.kivilo.app',
                    imageBuilder: resolveDemo,
                  ),
                  child: const Text('Welcome'),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Welcome'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      welcomeKey,
      '04-dark-welcome-drawer.png',
      dir: 'build/kivilo-wave3',
    );
  });

  testWidgets('render Wave 4 illustrated Welcome slides and Maintenance log surfaces', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688);
    addTearDown(tester.view.reset);

    final heroImages = <String, ImageProvider>{};
    for (final name in ['welcome-handover', 'welcome-tenancy']) {
      final file = File('../public/onboarding/$name.jpg');
      if (file.existsSync()) {
        heroImages[name] = MemoryImage(file.readAsBytesSync());
      }
    }
    ImageProvider resolveHero(String url) {
      for (final entry in heroImages.entries) {
        if (url.contains('${entry.key}.jpg')) return entry.value;
      }
      return MemoryImage(_tinyPng);
    }

    // 1. Dark Welcome Slide 1 (Handover hero illustration + concise copy)
    final slide1Key = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: slide1Key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: FilledButton(
                  onPressed: () => showAppWelcomeDrawer(
                    context: context,
                    origin: 'https://my.kivilo.app',
                    imageBuilder: resolveHero,
                  ),
                  child: const Text('Welcome'),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Welcome'));
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      slide1Key,
      '01-dark-welcome-slide1.png',
      dir: 'build/kivilo-wave4',
    );

    // 2. Dark Welcome Slide 3 (Tenancy + Repairs + AI Support hero illustration)
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 180)),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      slide1Key,
      '02-dark-welcome-slide3.png',
      dir: 'build/kivilo-wave4',
    );

    // 3. Dark PropertyScreen with pinned navigation pills jumped to Maintenance log
    final propKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: propKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: PropertyScreen(propertyId: 'p2', api: _ScreenshotApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(
        of: find.byType(KiviloFilterPills),
        matching: find.text('Maintenance log'),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      propKey,
      '03-dark-property-pills.png',
      dir: 'build/kivilo-wave4',
    );

    // 4. Dark MaintenanceHubScreen listing properties & Log a repair CTA
    final hubKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: hubKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: MaintenanceHubScreen(api: _ScreenshotApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      hubKey,
      '04-dark-maintenance-hub.png',
      dir: 'build/kivilo-wave4',
    );
  });

  testWidgets('render Wave 5 features screenshots', (tester) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688);
    addTearDown(tester.view.reset);

    // 1. Dark Home showing decluttered PropertyCards and bottom Search pill.
    final homeKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: homeKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: HomeScreen(api: _ScreenshotApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView).first, const Offset(0, -240));
    await tester.pumpAndSettle();
    await _capture(
      tester,
      homeKey,
      '01-dark-home-clean-cards.png',
      dir: 'build/kivilo-wave5',
    );

    // 2. Dark Phantom-style global search sheet with properties vs campaigns.
    await tester.tap(find.bySemanticsLabel('Search properties'));
    await tester.pumpAndSettle();
    await _capture(
      tester,
      homeKey,
      '02-dark-search-sheet.png',
      dir: 'build/kivilo-wave5',
    );

    // 3. Dark Profile & branding management screen with live identity card.
    final profileKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: profileKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: ProfileBrandingScreen(api: _ScreenshotApi()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(
      tester,
      profileKey,
      '03-dark-profile-branding.png',
      dir: 'build/kivilo-wave5',
    );

    // 4. Dark Studio campaign overflow + delete confirmation sheet.
    final studioKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: studioKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _withRoboto(buildKiviloTheme()),
          darkTheme: _withRoboto(buildKiviloDarkTheme()),
          themeMode: ThemeMode.dark,
          home: StudioScreen(
            api: _ScreenshotApi(),
            autoShowWalkthrough: false,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Campaign options').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete marketing campaign'));
    await tester.pumpAndSettle();
    await _capture(
      tester,
      studioKey,
      '04-dark-studio-delete.png',
      dir: 'build/kivilo-wave5',
    );
  });
}
