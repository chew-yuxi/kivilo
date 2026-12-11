import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/renewal.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/home_tasks.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/maintenance_case_screen.dart';
import 'package:kivilo/screens/party_homes_screen.dart';
import 'package:kivilo/screens/property_card.dart';
import 'package:kivilo/screens/report_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/ui/handover_guide.dart';
import 'package:kivilo/ui/kivilo_format.dart';
import 'package:kivilo/ui/kivilo_search_sheet.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/kivilo_view_tabs.dart';
import 'package:kivilo/ui/workspace_picker.dart';

HomeTask task(
  String id, {
  String group = 'ACTION',
  String kind = 'CONTINUE_INSPECTION',
  String title = 'Continue the check-in',
  String property = '12 Cairnhill Rise, Singapore 229700',
  String? person,
  String? date,
  String? dateKind,
  bool overdue = false,
  String? href,
}) => HomeTask(
  id: id,
  group: group,
  kind: kind,
  capacity: 'AGENT',
  propertyId: 'property-$id',
  property: property,
  tenancyId: 'tenancy-$id',
  title: title,
  person: person,
  date: date,
  dateKind: dateKind,
  overdue: overdue,
  href: href ?? '/inspections/$id',
);

class _HomeApi extends Api {
  _HomeApi({
    this.contexts = const UserContexts(
      work: true,
      landlord: false,
      tenant: false,
    ),
    Map<String, HomeTasks>? byContext,
  }) : byContext = byContext ?? {},
       super(attachAuth: false);

  UserContexts contexts;
  final Map<String, HomeTasks> byContext;
  String? preference;
  Object? failure;
  Completer<HomeTasks>? pending;
  final requests = <String>[];
  final partyRequests = <String?>[];

  @override
  Future<UserProfile> me() async => UserProfile(
    id: 'mira',
    name: 'Mira Tan',
    roles: const ['AGENT'],
    contexts: contexts,
  );
  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);
  @override
  Future<String?> workspacePreference() async => preference;
  @override
  Future<void> saveWorkspacePreference(String? value) async {
    if (readingSavedCopy) return;
    preference = value;
  }

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    requests.add(context);
    if (failure != null) throw failure!;
    if (pending != null) return pending!.future;
    return byContext[context] ?? const HomeTasks(tasks: []);
  }

  @override
  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    partyRequests.add(party);
    return [
      TenancySummary(
        id: 'owned',
        role: party ?? 'AGENT',
        capacities: [?party],
        propertyId: 'b',
        property: '8 Owned Lane',
        postalCode: '111111',
        landlord: 'Mira Tan',
        tenant: 'Sam Lee',
        maintenanceCases: 0,
        inspections: 1,
        latestReportId: 'report-b',
        latestReportStatus: 'AWAITING_SIGNATURE',
        awaitingMySignature: true,
      ),
    ];
  }

  @override
  Future<List<OwnedPropertySummary>> ownedProperties() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const [];
  }

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async => [];
  @override
  Future<List<RenewalReminder>> renewalWork({
    String? agencyId,
    bool personal = false,
  }) async => [];
}

/// Every active property archived: Home must still reach Archived and Recently deleted.
class _AllArchivedApi extends _HomeApi {
  final states = <String>[];

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    states.add(state);
    return state == 'archived'
        ? const [
            PropertyWorkItem(
              id: 'old',
              address: '1 Archive Walk',
              state: 'ARCHIVED',
              tenant: 'Fay Goh',
              stage: 'ENDED',
              stageLabel: 'Ended',
              reports: 1,
            ),
          ]
        : const [];
  }
}

Future<void> _pump(
  WidgetTester tester,
  Api api, {
  double scale = 1,
  Size size = const Size(390, 844),
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: buildKiviloTheme(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(
          context,
        ).copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: HomeScreen(api: api),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _revealHorizontal(WidgetTester tester, Finder target) async {
  final scroller = find
      .descendant(
        of: find.byType(ListView),
        matching: find.byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.right,
        ),
      )
      .first;
  for (var i = 0; i < 12 && target.hitTestable().evaluate().isEmpty; i++) {
    await tester.drag(scroller, const Offset(-240, 0));
    await tester.pumpAndSettle();
  }
  expect(target.hitTestable(), findsOneWidget);
}

Future<void> _reveal(WidgetTester tester, Finder target) async {
  final scroller = find
      .byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
      )
      .first;
  for (var i = 0; i < 30 && target.hitTestable().evaluate().isEmpty; i++) {
    await tester.drag(scroller, const Offset(0, -240));
    await tester.pumpAndSettle();
  }
  expect(target.hitTestable(), findsOneWidget);
}

/// A renewal a month from whenever the test runs, so it is always still coming up.
final _renewalEnds = DateTime.now()
    .add(const Duration(days: 30))
    .toIso8601String()
    .substring(0, 10);

final _work = HomeTasks(
  tasks: [
    task('older', date: '2026-10-01T00:00:00Z', dateKind: 'STARTED'),
    task(
      'newer',
      title: 'Continue the check-out',
      property: '3 Newer Walk, Singapore 100003',
      date: '2026-10-20T00:00:00Z',
      dateKind: 'STARTED',
    ),
    task(
      'repair',
      kind: 'REPAIR_REPORTED',
      title: 'Acknowledge the repair: Leaking tap',
      date: '2026-10-22T00:00:00Z',
      dateKind: 'REPORTED',
      href: '/maintenance/case-1',
    ),
    task(
      'sign',
      group: 'WAITING',
      kind: 'SIGNATURES',
      title: 'Signatures on the check-in report',
      person: 'Waiting on Sam Lee (tenant)',
    ),
    task(
      'renew',
      group: 'COMING_UP',
      kind: 'RENEWAL_DUE',
      title: 'Decide on the renewal',
      date: _renewalEnds,
      dateKind: 'ENDS',
      href: '/renewals/t',
    ),
  ],
);

void main() {
  testWidgets(
    'uses top pill tabs, floating thumb search + speed-dial, calm Up next carousel and Support without BottomNavigationBar',
    (tester) async {
      final api = _HomeApi(byContext: {'work': _work});
      await _pump(tester, api);
      expect(find.byType(BottomNavigationBar), findsNothing);
      expect(find.text('Home'), findsNothing);
      expect(find.text('Properties'), findsOneWidget);
      expect(find.text('Repairs'), findsOneWidget);
      expect(find.text('Marketing'), findsOneWidget);
      expect(find.text('Search Kivilo'), findsOneWidget);
      expect(find.bySemanticsLabel('Quick actions'), findsOneWidget);
      expect(find.text('None due'), findsNothing);
      expect(find.text('Renewals'), findsNothing);
      expect(find.text('Up next'), findsOneWidget);
      expect(find.text('Support'), findsOneWidget);

      // Newest draft check-out shows alongside repair action in the Up next carousel.
      expect(find.text('Continue the check-out'), findsOneWidget);
      expect(find.text('3 Newer Walk, Singapore 100003'), findsOneWidget);
      expect(find.text('Resume'), findsOneWidget);
      expect(find.text('Acknowledge the repair: Leaking tap'), findsOneWidget);
      expect(find.text('Open'), findsOneWidget);

      // Speed-dial opens and closes cleanly from the bottom-right + trigger.
      await tester.tap(find.bySemanticsLabel('Quick actions'));
      await tester.pumpAndSettle();
      expect(find.text('Add property'), findsOneWidget);
      expect(find.text('Start check-in'), findsOneWidget);
      expect(find.text('Stage photo'), findsOneWidget);
      expect(find.text('Start check-out'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Close quick actions'));
      await tester.pumpAndSettle();
      expect(find.text('Add property'), findsNothing);

      // Account menu drawer holds WorkspacePill cleanly.
      await tester.tap(find.bySemanticsLabel('Account menu'));
      await tester.pumpAndSettle();
      expect(find.byType(WorkspacePill), findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();

      // Peeking carousel cards open Coming up and Waiting full lists.
      await _revealHorizontal(tester, find.text('Coming up'));
      expect(find.text('1'), findsWidgets);
      await tester.tap(find.text('Coming up'));
      await tester.pumpAndSettle();
      expect(find.text('Ends ${calendarDate(_renewalEnds)}'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await _revealHorizontal(tester, find.text('Waiting'));
      await tester.tap(find.text('Waiting'));
      await tester.pumpAndSettle();
      expect(find.byType(HomeTaskListScreen), findsOneWidget);
      expect(find.text('Waiting on Sam Lee (tenant)'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.byType(HandoverGuide), findsNothing);
      expect(api.requests.toSet(), {'work'});
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('resume pill opens the newest open draft inspection', (
    tester,
  ) async {
    final api = _HomeApi(byContext: {'work': _work});
    await _pump(tester, api);
    await _revealHorizontal(tester, find.text('Continue the check-out'));
    await tester.tap(find.text('Continue the check-out'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<InspectionScreen>(find.byType(InspectionScreen)).id,
      'newer',
    );
  });

  for (final waiting in [false, true]) {
    testWidgets(
      'open draft report shows in priority strip without all-clear (waiting=$waiting)',
      (tester) async {
        final api = _HomeApi(
          byContext: {
            'work': HomeTasks(
              tasks: [
                task('only'),
                if (waiting) task('waiting', group: 'WAITING', kind: 'SIGNATURES'),
              ],
            ),
          },
        );
        await _pump(tester, api);
        expect(find.text('Continue the check-in'), findsOneWidget);
        expect(find.text('12 Cairnhill Rise, Singapore 229700'), findsOneWidget);
        expect(find.text('Resume'), findsOneWidget);
        expect(
          find.text('Waiting'),
          waiting ? findsOneWidget : findsNothing,
        );
        expect(find.text('You’re all caught up'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('the agent welcome tour opens for agents only, never for a landlord', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    // Wide enough for the test font's square glyphs in the tour header.
    tester.view.physicalSize = const Size(600, 1000);
    addTearDown(tester.view.reset);
    final pixel = MemoryImage(
      Uint8List.fromList(const [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
        0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
        0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x60, 0x60, 0x60, 0x00,
        0x00, 0x00, 0x05, 0x00, 0x01, 0x87, 0xA4, 0x2F, 0xB4, 0x00, 0x00, 0x00,
        0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
      ]),
    );
    for (final (contexts, shown) in [
      (const UserContexts(work: false, landlord: true, tenant: false), false),
      (const UserContexts(work: true, landlord: false, tenant: false), true),
    ]) {
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: HomeScreen(
            api: _HomeApi(contexts: contexts),
            autoShowWelcome: true,
            demoImageProviderBuilder: (_) => pixel,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Handovers that hold up'),
        shown ? findsOneWidget : findsNothing,
      );
    }
  });

  testWidgets(
    'with every property archived, Home keeps the portfolio tabs and the first property card',
    (tester) async {
      final api = _AllArchivedApi();
      await _pump(tester, api);
      expect(find.text('Create your first property'), findsOneWidget);
      final archived = find.descendant(
        of: find.byType(KiviloViewTabs),
        matching: find.text('Archived'),
      );
      expect(
        find.descendant(
          of: find.byType(KiviloViewTabs),
          matching: find.text('Recently deleted'),
        ),
        findsOneWidget,
      );
      await tester.ensureVisible(archived);
      await tester.tap(archived);
      await tester.pumpAndSettle();
      expect(api.states.last, 'archived');
      expect(find.text('1 Archive Walk'), findsOneWidget);
      expect(find.text('Create your first property'), findsNothing);
    },
  );

  testWidgets(
    'client checks speed-dial action and pulse pill appear when enabled, and Start check-out stays in the speed dial either way',
    (tester) async {
      await _pump(
        tester,
        _HomeApi(
          byContext: {
            'work': HomeTasks(
              tasks: [task('only')],
              dueDiligence: true,
              dueDiligenceCounts: (needsYou: 2, waiting: 1, freeLeft: null),
            ),
          },
        ),
      );
      expect(find.text('Client checks'), findsOneWidget);
      expect(find.text('2'), findsWidgets);
      await tester.tap(find.bySemanticsLabel('Quick actions'));
      await tester.pumpAndSettle();
      expect(find.text('Client check'), findsOneWidget);
      expect(find.text('Start check-out'), findsOneWidget);

      await tester.pumpWidget(const SizedBox());
      await _pump(
        tester,
        _HomeApi(
          byContext: {
            'work': HomeTasks(
              tasks: [task('only')],
              dueDiligence: true,
              dueDiligenceCounts: (needsYou: 0, waiting: 1, freeLeft: 3),
            ),
          },
        ),
      );
      expect(find.text('Checks waiting'), findsOneWidget);
      expect(find.text('1'), findsWidgets);
      await tester.tap(find.bySemanticsLabel('Quick actions'));
      await tester.pumpAndSettle();
      expect(find.text('Client check'), findsOneWidget);

      await tester.pumpWidget(const SizedBox());
      await _pump(
        tester,
        _HomeApi(byContext: {'work': HomeTasks(tasks: [task('only')])}),
      );
      await tester.tap(find.bySemanticsLabel('Quick actions'));
      await tester.pumpAndSettle();
      expect(
        find.text('Client check'),
        findsNothing,
        reason: 'outside the preview',
      );
      expect(find.text('Start check-out'), findsOneWidget);
    },
  );

  testWidgets('each row opens its exact screen and the list refreshes on return', (
    tester,
  ) async {
    final api = _HomeApi(byContext: {'work': _work});
    await _pump(tester, api);
    await _revealHorizontal(
      tester,
      find.text('Acknowledge the repair: Leaking tap'),
    );
    await tester.tap(find.text('Acknowledge the repair: Leaking tap'));
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<MaintenanceCaseScreen>(find.byType(MaintenanceCaseScreen))
          .caseId,
      'case-1',
    );
    api.byContext['work'] = HomeTasks(tasks: _work.tasks.take(2).toList());
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Acknowledge the repair: Leaking tap'), findsNothing);
  });

  testWidgets('a failed load is not an all-clear, and Try again recovers', (
    tester,
  ) async {
    final api = _HomeApi()..failure = const ApiFailure('Server down', 500);
    await _pump(tester, api);
    expect(find.text('Could not load your tasks'), findsOneWidget);
    expect(find.text('You’re all caught up'), findsNothing);
    api.failure = null;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Create your first property'), findsOneWidget);
  });

  testWidgets('saved work stays steady without refresh banner while fresh answer loads', (
    tester,
  ) async {
    final api = _HomeApi(byContext: {'work': _work});
    await _pump(tester, api);
    await _revealHorizontal(tester, find.text('Continue the check-out'));
    final dyBefore = tester.getTopLeft(find.text('Continue the check-out')).dy;
    api.pending = Completer();
    await tester.drag(
      find.byType(SingleChildScrollView).first,
      const Offset(0, 300),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Refreshing tasks…'), findsNothing);
    expect(find.text('Continue the check-out'), findsOneWidget);
    expect(tester.getTopLeft(find.text('Continue the check-out')).dy, dyBefore);
    api.pending!.complete(_work);
    await tester.pumpAndSettle();
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
    expect(find.text('Refreshing tasks…'), findsNothing);
  });

  testWidgets(
    'one account switches between work and its homes, and Properties follows',
    (tester) async {
      final api = _HomeApi(
        contexts: const UserContexts(work: true, landlord: true, tenant: true),
        byContext: {
          'work': _work,
          'landlord': HomeTasks(
            tasks: [
              task(
                'own',
                kind: 'SIGN_REPORT',
                title: 'Review and sign the check-in report',
                person: 'As landlord',
                property: '8 Owned Lane',
                href: '/sign/report-b',
              ),
            ],
          ),
        },
      );
      await _pump(tester, api);
      await tester.tap(find.bySemanticsLabel('Account menu'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(WorkspacePill));
      await tester.pumpAndSettle();
      expect(find.text('MY WORK'), findsOneWidget);
      expect(find.text('YOUR HOMES'), findsOneWidget);
      expect(find.text('Homes I rent'), findsOneWidget);
      await tester.tap(find.text('Homes I own'));
      await tester.pumpAndSettle();
      expect(api.preference, 'landlord');
      expect(find.text('Acknowledge the repair: Leaking tap'), findsNothing);
      expect(find.text('As landlord'), findsOneWidget);
      expect(find.bySemanticsLabel('Quick actions'), findsNothing);

      await tester.tap(find.text('Review and sign the check-in report'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<ReportScreen>(find.byType(ReportScreen)).id,
        'report-b',
      );
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.byType(PartyHomeCard), findsOneWidget);
      expect(api.partyRequests.last, 'LANDLORD');
      await _reveal(tester, find.text('You are the landlord'));
      expect(find.text('Review and sign'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('a tenant with one home sees no picker and no agent tools', (
    tester,
  ) async {
    final api = _HomeApi(
      contexts: const UserContexts(work: false, landlord: false, tenant: true),
    );
    await _pump(tester, api);
    expect(api.requests, ['tenant']);
    expect(find.bySemanticsLabel('Quick actions'), findsNothing);
    expect(find.byType(HandoverGuide), findsNothing);
    expect(find.byType(PartyHomeCard), findsOneWidget);
    expect(find.text('8 Owned Lane'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Account menu'));
    await tester.pumpAndSettle();
    expect(find.byType(WorkspacePill), findsNothing);
    expect(find.text('Team'), findsNothing);
  });

  testWidgets('a revoked saved context falls back without showing its records', (
    tester,
  ) async {
    final api = _HomeApi(
      contexts: const UserContexts(work: true, landlord: false, tenant: false),
    )..preference = 'landlord';
    await _pump(tester, api);
    expect(api.requests, ['work']);
    expect(api.preference, isNull);
  });

  testWidgets('a fresh account starts with one clear way in and the lessons', (
    tester,
  ) async {
    final api = _HomeApi(
      contexts: const UserContexts(work: false, landlord: false, tenant: false),
    );
    await _pump(tester, api);
    expect(find.text('Create your first property'), findsOneWidget);
    expect(find.text('You’re all caught up'), findsNothing);
    await _reveal(tester, find.text('A handover, in three steps'));
  });

  testWidgets('View all lists every row and says when the server stopped early', (
    tester,
  ) async {
    final many = HomeTasks(
      truncated: true,
      tasks: [
        for (var i = 0; i < 8; i++)
          task('w$i', group: 'WAITING', kind: 'SIGNATURES', title: 'Row $i'),
      ],
    );
    final api = _HomeApi(byContext: {'work': many});
    await _pump(tester, api);
    expect(find.text('Waiting'), findsOneWidget);
    expect(find.text('8+'), findsOneWidget);
    expect(find.text('Row 5'), findsNothing);
    await tester.tap(find.text('Waiting'));
    await tester.pumpAndSettle();
    expect(find.byType(HomeTaskListScreen), findsOneWidget);
    await _reveal(tester, find.text('Row 7'));
    await _reveal(tester, find.textContaining('more than one screen of work'));
  });

  testWidgets('offline shows the saved copy with a warning', (tester) async {
    final api = _HomeApi(byContext: {'work': _work})..offlineCopy = true;
    await _pump(tester, api);
    expect(find.textContaining('Offline. Showing tasks'), findsOneWidget);
  });

  for (final size in const [Size(390, 844), Size(320, 568)]) {
    testWidgets('large text keeps quick actions and pulse pills reachable at $size', (
      tester,
    ) async {
      await _pump(
        tester,
        _HomeApi(byContext: {'work': _work}),
        scale: 2,
        size: size,
      );
      expect(find.bySemanticsLabel('Quick actions'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Quick actions'));
      await tester.pumpAndSettle();
      expect(find.text('Add property'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Close quick actions'));
      await tester.pumpAndSettle();
      await _revealHorizontal(tester, find.text('Waiting'));
      expect(tester.takeException(), isNull);
    });
  }

  test('only a real passed deadline reads as overdue', () {
    final now = DateTime(2026, 10, 25);
    expect(
      homeTaskDate(
        task('a', date: '2026-10-01', dateKind: 'DEADLINE', overdue: true),
        now: now,
      ),
      'Overdue, due 1 Oct 2026',
    );
    expect(
      homeTaskDate(task('b', date: '2026-11-09', dateKind: 'DEADLINE'), now: now),
      'Due by 9 Nov 2026',
    );
    expect(
      homeTaskDate(task('c', date: '2026-10-20', dateKind: 'ENDS'), now: now),
      'Ended 20 Oct 2026',
    );
    expect(homeTaskDate(task('d'), now: now), isNull);
  });

  testWidgets(
    'marketing-only pre-lease property, instant search and stage picker work directly on Home',
    (tester) async {
      final api = _MarketingHomeApi();
      await _pump(tester, api);
      expect(find.byType(BottomNavigationBar), findsNothing);
      expect(find.text('Home'), findsNothing);
      expect(find.text('Properties'), findsOneWidget);
      expect(find.text('Portfolio'), findsOneWidget);
      expect(find.text('Repairs'), findsOneWidget);
      expect(find.text('Marketing'), findsOneWidget);
      expect(find.text('05-04, 8 Farrer Road'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(PropertyCard),
          matching: find.text('Ready to lease'),
        ),
        findsOneWidget,
      );
      expect(find.text('6 photos ready'), findsOneWidget);
      expect(find.text('You’re all caught up'), findsNothing);

      // Speed-dial Stage photo opens the property picker sheet cleanly.
      await tester.tap(find.bySemanticsLabel('Quick actions'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stage photo'));
      await tester.pumpAndSettle();
      expect(find.text('Stage or market a property'), findsOneWidget);
      expect(find.text('Open Marketing hub'), findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();

      // Floating bottom Search opens Phantom-style search drawer across properties and campaigns.
      await tester.tap(find.bySemanticsLabel('Search properties'));
      await tester.pumpAndSettle();
      expect(find.text('PROPERTIES (1)'), findsOneWidget);
      expect(find.text('MARKETING CAMPAIGNS (1)'), findsOneWidget);
      await tester.enterText(find.byType(TextField).first, 'Nowhere');
      await tester.pumpAndSettle();
      expect(find.text('No matches found'), findsOneWidget);
      await tester.tap(find.byTooltip('Clear search'));
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byType(KiviloSearchSheet),
          matching: find.text('05-04, 8 Farrer Road, Singapore 268820'),
        ),
        findsNWidgets(2),
      );
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Up next cards match pill hairline border in dark mode and use no outer border in light mode',
    (tester) async {
      for (final dark in [true, false]) {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: dark ? buildKiviloDarkTheme() : buildKiviloTheme(),
            home: HomeScreen(api: _HomeApi(byContext: {'work': _work})),
          ),
        );
        await tester.pumpAndSettle();

        final cardMaterial = tester.widget<Material>(
          find
              .ancestor(
                of: find.text('Acknowledge the repair: Leaking tap'),
                matching: find.byType(Material),
              )
              .first,
        );
        final shape = cardMaterial.shape as RoundedRectangleBorder;
        expect(shape.borderRadius, BorderRadius.circular(20));
        if (dark) {
          expect(shape.side.width, 1);
          expect(shape.side.color, Colors.white.withValues(alpha: 0.03));
        } else {
          expect(shape.side, BorderSide.none);
        }
        expect(tester.takeException(), isNull);
      }
    },
  );

  testWidgets(
    'Up next orders past-due items and repairs ahead of soon deadlines, enquiries, drafts, and waiting',
    (tester) async {
      final api = _UrgencyHomeApi();
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: HomeScreen(api: api),
        ),
      );
      await tester.pumpAndSettle();

      final scrollable = tester.state<ScrollableState>(
        find
            .descendant(
              of: find.byType(ListView),
              matching: find.byWidgetPredicate(
                (w) => w is Scrollable && w.axisDirection == AxisDirection.right,
              ),
            )
            .first,
      );

      final expectedOrder = [
        'Start the check-out',
        'Acknowledge the repair: Burst pipe',
        'Coming up',
        '2 listing enquiries',
        'Continue the check-out',
        'Maintenance log',
        'Waiting',
      ];
      final positions = <double>[];
      for (final label in expectedOrder) {
        await _revealHorizontal(tester, find.text(label));
        positions.add(
          scrollable.position.pixels + tester.getTopLeft(find.text(label)).dx,
        );
      }

      for (var i = 1; i < positions.length; i++) {
        expect(positions[i], greaterThan(positions[i - 1]));
      }
      expect(tester.takeException(), isNull);
    },
  );
}

class _UrgencyHomeApi extends _HomeApi {
  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    final now = DateTime.now();
    String day(int offset) =>
        now.add(Duration(days: offset)).toIso8601String().substring(0, 10);
    return HomeTasks(
      tasks: [
        task(
          'draft',
          title: 'Continue the check-out',
          property: '3 Draft Walk',
          date: '${day(-1)}T10:00:00Z',
          dateKind: 'STARTED',
        ),
        task(
          'repair',
          kind: 'REPAIR_REPORTED',
          title: 'Acknowledge the repair: Burst pipe',
          property: '12 Cairnhill Rise',
          date: '${day(0)}T08:00:00Z',
          dateKind: 'REPORTED',
          href: '/maintenance/case-urgent',
        ),
        task(
          'wait',
          group: 'WAITING',
          kind: 'SIGNATURES',
          title: 'Signatures on the check-in report',
          person: 'Waiting on Sam Lee (tenant)',
        ),
        task(
          'renew-soon',
          group: 'COMING_UP',
          kind: 'RENEWAL_DUE',
          title: 'Decide on the renewal',
          property: '22 River Valley',
          date: day(7),
          dateKind: 'ENDS',
          href: '/renewals/t-soon',
        ),
        task(
          'checkout-past-due',
          group: 'COMING_UP',
          kind: 'CHECK_OUT_DUE',
          title: 'Start the check-out',
          property: '8 Farrer Road',
          date: day(-2),
          dateKind: 'ENDS',
          href: '/inspections/insp-past',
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
  }) async => [
    PropertyWorkItem.fromJson({
      'id': 'enq-1',
      'address': '10 Nathan Road',
      'country': 'SG',
      'state': 'ACTIVE',
      'tenant': '',
      'stage': 'NOT_STARTED',
      'stageLabel': 'Ready to lease',
      'nextStep': 'Listing live, 19 views',
      'attention': {
        'openRepairs': 0,
        'pendingUpdates': 0,
        'depositAnswersMissing': 0,
      },
      'reports': 0,
      'tenancies': 0,
      'listingSlug': 'nathan-10',
      'listingPublished': true,
      'listingViews': 19,
      'listingEnquiries': 2,
    }),
  ];
}

class _MarketingHomeApi extends _HomeApi {
  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async => [
    PropertyWorkItem.fromJson({
      'id': 'farrer',
      'address': '05-04, 8 Farrer Road, Singapore 268820',
      'country': 'SG',
      'state': 'ACTIVE',
      'tenant': '',
      'stage': 'PRE_LEASE',
      'stageLabel': 'Ready to lease',
      'nextStep': '6 marketing photos · ready to publish',
      'attention': {
        'openRepairs': 0,
        'pendingUpdates': 0,
        'depositAnswersMissing': 0,
      },
      'reports': 0,
      'tenancies': 0,
      'marketingPhotoCount': 6,
    }),
  ];
}
