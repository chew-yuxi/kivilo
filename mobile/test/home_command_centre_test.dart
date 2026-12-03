import 'dart:async';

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
import 'package:kivilo/screens/report_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/ui/handover_guide.dart';
import 'package:kivilo/ui/kivilo_format.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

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
    this.contexts = const UserContexts(work: true, landlord: false, tenant: false),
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

Future<void> _reveal(WidgetTester tester, Finder target) async {
  for (var i = 0; i < 30 && target.hitTestable().evaluate().isEmpty; i++) {
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -240));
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
    'puts quick actions and a 2x2 summary grid first without repeating open draft reports in the task feed',
    (tester) async {
      final api = _HomeApi(byContext: {'work': _work});
      await _pump(tester, api);
      // Primary quick action first, no giant "Continue where you left off" card.
      expect(find.widgetWithText(FilledButton, 'New property'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'New check-in'), findsNothing);
      expect(find.widgetWithText(OutlinedButton, 'Check-out'), findsNothing);
      expect(find.text('Continue where you left off'.toUpperCase()), findsNothing);
      // Compact 1-line resume link points to the newest draft.
      expect(
        find.text('Resume draft: 3 Newer Walk, Singapore 100003'),
        findsOneWidget,
      );
      // Summary grid cards show accurate counts without repeating draft rows below.
      expect(find.text('Condition reports'), findsOneWidget);
      expect(find.text('2 in progress · 1 waiting to sign'), findsOneWidget);
      expect(find.text('Renewals'), findsOneWidget);
      expect(find.text('1 coming up'), findsOneWidget);
      expect(find.text('Maintenance'), findsOneWidget);
      expect(find.text('1 open repair · 1 needs action'), findsOneWidget);

      // Open draft reports do NOT repeat in Needs your action; only genuine repair action shows.
      await _reveal(tester, find.text('Needs your action · 1'));
      expect(
        tester.widgetList<HomeTaskRow>(find.byType(HomeTaskRow)).map(
          (row) => row.task.id,
        ),
        contains('repair'),
      );
      expect(
        tester.widgetList<HomeTaskRow>(find.byType(HomeTaskRow)).map(
          (row) => row.task.id,
        ),
        isNot(contains('older')),
      );
      expect(
        tester.widgetList<HomeTaskRow>(find.byType(HomeTaskRow)).map(
          (row) => row.task.id,
        ),
        isNot(contains('newer')),
      );
      await _reveal(tester, find.text('Waiting on others · 1'));
      expect(find.text('Waiting on Sam Lee (tenant)'), findsOneWidget);
      await _reveal(tester, find.text('Coming up · 1'));
      expect(find.text('Ends ${calendarDate(_renewalEnds)}'), findsOneWidget);
      // No tutorial in front of an agent who already works.
      expect(find.byType(HandoverGuide), findsNothing);
      expect(api.requests, ['work']);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'tapping Condition reports summary card filters the inline properties list to In progress',
    (tester) async {
      final api = _HomeApi(byContext: {'work': _work});
      await _pump(tester, api);
      await tester.tap(find.text('Condition reports'));
      await tester.pumpAndSettle();
      expect(find.text('In progress · 0'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('resume draft link opens the newest open draft inspection', (tester) async {
    final api = _HomeApi(byContext: {'work': _work});
    await _pump(tester, api);
    await tester.tap(find.text('Resume draft: 3 Newer Walk, Singapore 100003'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<InspectionScreen>(find.byType(InspectionScreen)).id,
      'newer',
    );
  });

  for (final waiting in [false, true]) {
    testWidgets('open draft report is summarised without showing all-clear (waiting=$waiting)', (
      tester,
    ) async {
      final api = _HomeApi(byContext: {
        'work': HomeTasks(tasks: [
          task('only'),
          if (waiting)
            task('waiting', group: 'WAITING', kind: 'SIGNATURES'),
        ]),
      });
      await _pump(tester, api);
      expect(find.text('Condition reports'), findsOneWidget);
      expect(
        find.text(waiting ? '1 in progress · 1 waiting to sign' : '1 in progress'),
        findsOneWidget,
      );
      expect(
        find.text('Resume draft: 12 Cairnhill Rise, Singapore 229700'),
        findsOneWidget,
      );
      expect(
        tester.widgetList<HomeTaskRow>(find.byType(HomeTaskRow)).map(
          (row) => row.task.id,
        ),
        isNot(contains('only')),
      );
      expect(find.textContaining('Needs your action'), findsNothing);
      expect(find.text('You’re all caught up'), findsNothing);
      expect(find.text('Nothing needs your action right now.'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('client checks show in the 2x2 summary grid when enabled, and Properties when off', (tester) async {
    await _pump(tester, _HomeApi(byContext: {
      'work': HomeTasks(
        tasks: [task('only')],
        dueDiligence: true,
        dueDiligenceCounts: (needsYou: 2, waiting: 1, freeLeft: null),
      ),
    }));
    expect(find.text('Client checks'), findsOneWidget);
    expect(find.text('2 need you · 1 waiting'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await _pump(tester, _HomeApi(byContext: {
      'work': HomeTasks(
        tasks: [task('only')],
        dueDiligence: true,
        dueDiligenceCounts: (needsYou: 0, waiting: 0, freeLeft: 3),
      ),
    }));
    expect(find.text('Client checks'), findsOneWidget);
    expect(find.text('Start a check'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await _pump(tester, _HomeApi(byContext: {'work': HomeTasks(tasks: [task('only')])}));
    expect(find.text('Client checks'), findsNothing, reason: 'outside the preview');
    expect(find.text('Photos, staging & portal links'), findsOneWidget);
  });

  testWidgets('each row opens its exact screen and the list refreshes on return', (
    tester,
  ) async {
    final api = _HomeApi(byContext: {'work': _work});
    await _pump(tester, api);
    await _reveal(tester, find.text('Acknowledge the repair: Leaking tap'));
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
    expect(find.textContaining('Needs your action'), findsNothing);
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
    expect(find.text('You’re all caught up'), findsOneWidget);
  });

  testWidgets('saved work is labelled while the fresh answer loads', (
    tester,
  ) async {
    final api = _HomeApi(byContext: {'work': _work});
    await _pump(tester, api);
    api.pending = Completer();
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 300));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Refreshing tasks…'), findsOneWidget);
    expect(find.text('Condition reports'), findsOneWidget);
    api.pending!.complete(_work);
    await tester.pumpAndSettle();
    // The stream's done event reaches the screen through the real event loop, which
    // the test's fake clock does not run on its own.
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
      await tester.tap(find.text('All my work'));
      await tester.pumpAndSettle();
      expect(find.text('MY WORK'), findsOneWidget);
      expect(find.text('YOUR HOMES'), findsOneWidget);
      expect(find.text('Homes I rent'), findsOneWidget);
      await tester.tap(find.text('Homes I own'));
      await tester.pumpAndSettle();
      expect(api.preference, 'landlord');
      // The previous context's rows never show under the new one.
      expect(find.text('Acknowledge the repair: Leaking tap'), findsNothing);
      expect(find.text('As landlord'), findsOneWidget);
      expect(find.text('New check-in'), findsNothing);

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
    expect(find.text('Showing'), findsNothing);
    expect(find.text('Teams'), findsNothing);
    expect(find.text('New check-in'), findsNothing);
    expect(find.byType(HandoverGuide), findsNothing);
    expect(find.byType(PartyHomeCard), findsOneWidget);
    expect(find.text('8 Owned Lane'), findsOneWidget);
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
    expect(find.text('New property'), findsOneWidget);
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
    expect(find.text('Waiting on others · 8+'), findsOneWidget);
    expect(find.text('Row 5'), findsNothing);
    await _reveal(tester, find.text('View all 8+'));
    await tester.tap(find.text('View all 8+'));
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
    testWidgets('large text keeps every group reachable at $size', (
      tester,
    ) async {
      await _pump(
        tester,
        _HomeApi(byContext: {'work': _work}),
        scale: 2,
        size: size,
      );
      await _reveal(tester, find.text('Decide on the renewal'));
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
      'Overdue · was due by 1 Oct 2026',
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
    'marketing-only pre-lease property shows directly on Home with 3 bottom tabs',
    (tester) async {
      final api = _MarketingHomeApi();
      await _pump(tester, api);
      final nav = tester.widget<BottomNavigationBar>(
        find.byType(BottomNavigationBar),
      );
      expect(nav.items.map((item) => item.label), [
        'Home',
        'Marketing',
        'Account',
      ]);
      expect(find.text('1 property · 6 photos'), findsOneWidget);
      expect(find.text('You’re all caught up'), findsNothing);
      await _reveal(tester, find.text('05-04, 8 Farrer Road, Singapore 268820'));
      expect(
        find.text('6 marketing photos · ready to publish'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );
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
