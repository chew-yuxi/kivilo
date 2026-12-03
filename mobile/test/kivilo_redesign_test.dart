import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/renewal.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/secure_session_store.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_icons.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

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
  Future<Map<String, dynamic>> deletionRequest() async => {'request': null};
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

  testWidgets('SettingsScreen Appearance picker switches between Light and Dark mode', (
    tester,
  ) async {
    AppAppearance.choice.value = ThemeMode.light;
    addTearDown(() => AppAppearance.choice.value = ThemeMode.light);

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
    expect(find.text('Light'), findsOneWidget);

    await tester.tap(find.text('Appearance'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Dark'));
    await tester.pumpAndSettle();
    expect(AppAppearance.choice.value, ThemeMode.dark);
    expect(find.text('Dark'), findsOneWidget);

    await tester.tap(find.text('Appearance'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Light').last);
    await tester.pumpAndSettle();
    expect(AppAppearance.choice.value, ThemeMode.light);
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
    final marketingCenter = tester.getCenter(find.text('Marketing'));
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

    expect(find.text('Portfolio'), findsOneWidget);
    expect(find.text('1 active property'), findsOneWidget);
    expect(find.textContaining('1 needs attention'), findsOneWidget);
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

    expect(find.text('1 active property'), findsOneWidget);
    expect(find.text('1 live listing · 3 enquiries'), findsOneWidget);
    expect(find.text('3 listing enquiries'), findsOneWidget);
    expect(find.text('Martin Modern #09-01 · 24 views'), findsOneWidget);
    expect(find.text('View'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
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
