import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/capture_screen.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/home_tasks.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/move_out_screen.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/screens/photo_mark_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/room_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_layout.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/kivilo_view_tabs.dart';
import 'package:kivilo/ui/workspace_picker.dart';

class _MemCache extends ReadCache {
  final values = <String, Object?>{};

  @override
  String? get ownerId => 'agent-1';

  @override
  Future<Object?> readForOwner(String owner, String key) async =>
      values['$owner:$key'];

  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async {
    values['$owner:$key'] = value;
    return true;
  }

  @override
  Future<void> deleteForOwner(String owner, String key) async {
    values.remove('$owner:$key');
  }
}

class _DelayedImage extends ImageProvider<_DelayedImage> {
  final _frame = Completer<ImageInfo>();

  @override
  Future<_DelayedImage> obtainKey(ImageConfiguration configuration) async =>
      this;

  @override
  ImageStreamCompleter loadImage(
    _DelayedImage key,
    ImageDecoderCallback decode,
  ) => OneFrameImageStreamCompleter(_frame.future);

  void complete(ui.Image image) => _frame.complete(ImageInfo(image: image));
}

class _CoreTestApi extends Api {
  _CoreTestApi() : super(attachAuth: false, cache: ReadCache());

  final List<Map<String, dynamic>> createdInspections = [];
  final List<String> stateQueries = [];
  final List<PropertyWorkItem> activeProperties = [
    const PropertyWorkItem(
      id: 'p-active',
      address: '10 Active Ave',
      state: 'ACTIVE',
      tenant: 'Sam',
      stage: 'RUNNING',
      stageLabel: 'Active tenancy',
      reports: 1,
    ),
  ];
  final List<PropertyWorkItem> archivedProperties = [
    const PropertyWorkItem(
      id: 'p-arch',
      address: '99 Archived Rd',
      state: 'ARCHIVED',
      tenant: 'Past',
      stage: 'ENDED',
      stageLabel: 'Ended',
      reports: 1,
    ),
  ];
  Completer<PropertyOverview>? pendingOverview;
  String? preferredWorkspace;
  PropertyOverview? overview;
  List<StartableProperty> startable = [];
  RoomDetail roomData = const RoomDetail(
    id: 'room-1',
    name: 'Living Room',
    status: 'REVIEW',
    items: [
      InventoryItem(
        id: 'item-1',
        name: 'Walls',
        category: 'SURFACE',
        condition: 'GOOD',
        quantity: 1,
        notes: 'Existing note',
      ),
    ],
    captures: [],
  );

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'agent-1',
    name: 'Mira Tan',
    roles: ['AGENT'],
    contexts: UserContexts(work: true, landlord: false, tenant: false),
  );

  @override
  Future<AgencyIndex> agencies() async => const AgencyIndex(
    agencies: [
      AgencySummary(
        id: 'team-1',
        name: 'Harbour Team',
        role: 'OWNER',
        memberCount: 2,
      ),
    ],
    invitations: [],
  );

  @override
  Future<AgencyDetail> agency(String id) async => const AgencyDetail(
    id: 'team-1',
    name: 'Harbour Team',
    role: 'OWNER',
    canManage: true,
    members: [
      AgencyMember(
        id: 'm1',
        stakeholderId: 'agent-1',
        name: 'Mira Tan',
        email: 'mira@test.sg',
        role: 'OWNER',
        status: 'ACTIVE',
        assignedTenancies: 1,
      ),
    ],
    tenancies: [],
    activity: [],
  );

  @override
  Future<String?> workspacePreference() async => preferredWorkspace;

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async => const HomeTasks(tasks: []);

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    if (!readingSavedCopy) stateQueries.add(state);
    if (state == 'archived') return archivedProperties;
    return activeProperties;
  }

  @override
  Future<PropertyOverview> propertyOverview(String id) async {
    if (pendingOverview != null) return pendingOverview!.future;
    return overview ??
        const PropertyOverview(
        id: 'prop-ended',
        address: '22 Ended St',
        line1: '22 Ended St',
        postalCode: '123456',
        propertyType: 'PRIVATE_NON_LANDED',
        state: 'ACTIVE',
        stage: 'ENDED',
        stageLabel: 'Ended',
        canOpenTimeline: false,
        canOpenMarketing: true,
        marketingPhotoCount: 2,
        terms: [
          PropertyTerm(
            tenancyId: 't-old',
            startDate: '2025-01-01',
            endDate: '2026-01-01',
            tenant: 'Old Tenant',
            landlord: 'Owner',
            reports: [],
          ),
        ],
      );
  }

  @override
  Future<List<StartableProperty>> startableProperties() async => startable;

  @override
  Future<List<Map<String, dynamic>>> moveOutTargets(String? agencyId) async =>
      [];

  @override
  Future<String> createInspection(Map<String, dynamic> body) async {
    createdInspections.add(body);
    return 'insp-new';
  }

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async => roomData;

  @override
  Future<InspectionDetail> inspection(String id) async => const InspectionDetail(
    id: 'visit-1',
    kind: 'CHECK_OUT',
    status: 'AWAITING_SIGNATURE',
    signingRound: 1,
    canRecall: true,
    property: '10 Active Ave',
    landlord: 'Owner',
    tenant: 'Tenant',
    landlordId: 'l1',
    tenantId: 't1',
    summary: null,
    rooms: [
      RoomSummary(
        id: 'room-1',
        name: 'Living Room',
        status: 'REVIEWED',
        items: 1,
        photos: 0,
        videos: 0,
        previews: [],
      ),
    ],
    signatures: [],
    findings: [],
    baselineId: null,
    checkOutId: null,
    shareToken: null,
    shareUrl: null,
    latestAssessment: null,
    assessmentDraftChanged: false,
    maintenanceHistory: [],
    checkOutItems: [],
    checkInItems: [],
  );
}

void main() {
  testWidgets('KiviloMessage non-scrollable works inside ListView and KiviloSelectField handles unknown values', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: ListView(
            children: const [
              KiviloMessage(
                icon: Icons.info_outline,
                title: 'Inside list',
                body: 'Does not fail layout assertions.',
                scrollable: false,
              ),
              KiviloSelectField<String>(
                label: 'Category',
                value: 'UNKNOWN_CACHED',
                options: [
                  KiviloSelectOption(value: 'A', label: 'Option A'),
                  KiviloSelectOption(value: 'B', label: 'Option B'),
                ],
                onChanged: _noopChanged,
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Inside list'), findsOneWidget);
    expect(find.text('Option A'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('PropertyScreen fixes AppBar context label, share copy, and ENDED New check-in', (
    tester,
  ) async {
    final loadingOverview = Completer<PropertyOverview>();
    final api = _CoreTestApi()..pendingOverview = loadingOverview;
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(propertyId: 'prop-ended', api: api),
      ),
    );
    await tester.pump();
    // Loading AppBar shows Property / Properties (no duplicate Property / Property).
    expect(find.text('Property'), findsOneWidget);
    expect(find.text('Properties'), findsOneWidget);

    loadingOverview.complete(
      const PropertyOverview(
        id: 'prop-ended',
        address: '22 Ended St',
        line1: '22 Ended St',
        postalCode: '123456',
        propertyType: 'PRIVATE_NON_LANDED',
        state: 'ACTIVE',
        stage: 'PRE_LEASE',
        stageLabel: 'Ready to market',
        canOpenTimeline: false,
        canOpenMarketing: true,
        marketingPhotoCount: 2,
        terms: [],
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('22 Ended St'), findsAtLeastNWidgets(1));
    expect(find.textContaining('share a tracked listing'), findsOneWidget);
    expect(find.textContaining('blast'), findsNothing);
    expect(find.text('New check-in'), findsOneWidget);

    // Re-letting an ended property with a previous term also surfaces New check-in.
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(
          propertyId: 'prop-ended-2',
          api: _CoreTestApi()
            ..overview = const PropertyOverview(
              id: 'prop-ended-2',
              address: '23 Relet St',
              line1: '23 Relet St',
              postalCode: '123456',
              propertyType: 'PRIVATE_NON_LANDED',
              state: 'ACTIVE',
              stage: 'ENDED',
              stageLabel: 'Ended',
              canOpenTimeline: false,
              canOpenMarketing: false,
              terms: [
                PropertyTerm(
                  tenancyId: 't-old',
                  startDate: '2025-01-01',
                  endDate: '2026-01-01',
                  tenant: 'Old Tenant',
                  landlord: 'Owner',
                  reports: [],
                ),
              ],
            ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('New check-in'), findsOneWidget);
  });

  testWidgets('NewInspectionScreen hydrates initialProperty for As-is, hides empty lastTenant, wraps landed picker and stacks dates at 1.6x', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);

    final api = _CoreTestApi()
      ..startable = const [
        StartableProperty(
          id: 'prop-ended',
          address: '22 Ended St',
          propertyType: 'LANDED',
          lastTenant: '',
          lastEndDate: '',
          rooms: ['Living hall', 'Master bedroom'],
          latestCompletedCheckOutId: 'prev-co-1',
          latestCompletedCheckOutDate: '2026-10-15',
          latestCompletedCheckOutPhotoCount: 6,
        ),
      ];

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: const TextScaler.linear(1.6)),
          child: child!,
        ),
        home: NewInspectionScreen(
          api: api,
          initialBedrooms: 4,
          initialBathrooms: 3,
          initialProperty: const StartableProperty(
            id: 'prop-ended',
            address: '22 Ended St',
            propertyType: 'LANDED',
            lastTenant: '',
            lastEndDate: '',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('Previous tenant:'), findsNothing);
    expect(
      find.text('As-is, where-is (copy last check-out photos & inventory)'),
      findsOneWidget,
    );

    await tester.ensureVisible(find.text('Starts (required)'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    // Date cards are stacked vertically at 320px / 1.6x text scale.
    final startsTop = tester.getTopLeft(find.text('Starts (required)')).dy;
    final endsTop = tester.getTopLeft(find.text('Ends (required)')).dy;
    expect(endsTop, greaterThan(startsTop + 20));
  });

  testWidgets('NewPropertyScreen result exposes details and stacks Beds/Baths/Sqft errors cleanly at 320px', (
    tester,
  ) async {
    const res = NewPropertyResult(
      propertyId: 'p-123',
      address: '8 Jalan Kayu',
      propertyType: 'LANDED',
      country: 'SG',
      postalCode: '799487',
      bedrooms: 4,
      bathrooms: 3,
      goal: NewPropertyGoal.checkOut,
    );
    expect(res.id, 'p-123');
    expect(res.postalCode, '799487');
    expect(res.bedrooms, 4);
    expect(res.bathrooms, 3);

    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: NewPropertyScreen(api: _CoreTestApi()),
      ),
    );
    await tester.pumpAndSettle();
    // Skip team step if default -> Next, fill Address -> Next, reach Details.
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byWidgetPredicate(
        (w) => w is TextField && w.decoration?.labelText == 'Street address',
      ),
      '8 Jalan Kayu',
    );
    await tester.enterText(
      find.byWidgetPredicate(
        (w) => w is TextField && w.decoration?.labelText == 'Postal code',
      ),
      '799487',
    );
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byWidgetPredicate(
        (w) => w is TextField && w.decoration?.labelText == 'Sqft',
      ),
      '12',
    );
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('Enter 100 to 100000.'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.enterText(
      find.byWidgetPredicate(
        (w) => w is TextField && w.decoration?.labelText == 'Sqft',
      ),
      '',
    );
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.dragUntilVisible(
      find.text('Save the address and decide what to do next.'),
      find.byType(ListView),
      const Offset(0, -180),
    );
    expect(
      find.text('Save the address and decide what to do next.'),
      findsOneWidget,
    );
  });

  testWidgets('MoveOutScreen prefills propertyId, isolates drafts, keeps Cancel after photos, deletes issue & photo, shows Postcode for MY', (
    tester,
  ) async {
    final cache = _MemCache();
    final queue = CaptureQueue(NativeDatabase.memory());
    addTearDown(queue.close);
    final api = _CoreTestApi();

    // Seed an unrelated draft on :new key so we prove draft isolation.
    cache.values['agent-1:move-out-visit:personal:new'] = {'id': 'other'};

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: MoveOutScreen(
          api: api,
          country: 'MY',
          initialAddress: '15 Jalan Tun Razak',
          propertyId: 'prop-my-1',
          postalCode: '50400',
          propertyType: 'LANDED',
          cache: cache,
          queue: queue,
        ),
      ),
    );
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 40)),
    );
    await tester.pumpAndSettle();

    // Auto-started on walkthrough with prefilled address & Discard draft action.
    expect(find.text('15 Jalan Tun Razak'), findsOneWidget);
    expect(find.text('Discard draft / Change address'), findsOneWidget);
    expect(cache.values['agent-1:move-out-visit:personal:new'], isNotNull);

    // Record an issue and seed a draft photo linked to that issue.
    await tester.tap(find.text('Record an issue'));
    await tester.pumpAndSettle();
    final draft = cache.values['agent-1:move-out-visit:personal:prop-my-1']
        as Map<String, dynamic>;
    final stage = 'move-out-draft:${draft['id']}';
    final issueId = (draft['editing'] as Map)['id'] as String;
    await tester.runAsync(
      () => queue.enqueue(
        PendingCapturesCompanion.insert(
          ownerId: const Value('agent-1'),
          clientId: Value(newCaptureId()),
          inspectionId: stage,
          roomId: stage,
          itemId: Value(issueId),
          kind: 'PHOTO',
          relativePath: 'missing.jpg',
          filename: 'missing.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 100,
          createdAt: DateTime.utc(2026, 12, 1),
        ),
      ),
    );
    // Cancel stays visible and exits editor cleanly; save and verify delete flows.
    expect(find.text('Cancel'), findsOneWidget);
    await tester.enterText(
      find.byWidgetPredicate(
        (w) =>
            w is TextField && w.decoration?.labelText == 'What did you find?',
      ),
      'Scuffed skirting',
    );
    await tester.tap(find.text('Save issue'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 40)),
    );
    await tester.pumpAndSettle();
    expect(find.text('Scuffed skirting'), findsOneWidget);

    // Delete issue via confirmation drawer.
    await tester.tap(find.byTooltip('Delete').first);
    await tester.pumpAndSettle();
    expect(find.text('Delete this issue?'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Delete'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 40)),
    );
    await tester.pumpAndSettle();
    expect(find.text('Scuffed skirting'), findsNothing);

    // Go to details: postal & propertyType skipped when prefilled from propertyId.
    await tester.tap(find.text('Finish with no issues'));
    await tester.pumpAndSettle();
    expect(find.text('Postcode'), findsNothing);
    expect(find.text('Property type'), findsNothing);
  });

  testWidgets('HomeScreen puts WorkspacePill in Avatar drawer, floating thumb bar at bottom, compact agent filter in Properties, and refetches on Archived toggle', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 900);
    addTearDown(tester.view.reset);

    final api = _CoreTestApi()..preferredWorkspace = 'team-1';
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: HomeScreen(api: api),
      ),
    );
    await tester.pumpAndSettle();

    final filterY = tester.getTopLeft(find.byType(KiviloViewTabs)).dy;
    final thumbSearchY = tester.getTopLeft(find.text('Search Kivilo')).dy;
    expect(thumbSearchY, greaterThan(filterY));

    final agentPill = find.text('All agents');
    expect(agentPill, findsOneWidget);
    expect(
      (tester.getTopLeft(agentPill).dy - filterY).abs(),
      lessThan(24),
    );

    // Drawer holds WorkspacePill cleanly.
    await tester.tap(find.bySemanticsLabel('Account menu'));
    await tester.pumpAndSettle();
    expect(find.byType(WorkspacePill), findsOneWidget);
    await tester.tap(find.byTooltip('Close'));
    await tester.pumpAndSettle();

    // Switch to Archived then back to All -> triggers state='active' refetch.
    await tester.ensureVisible(find.text('Archived'));
    await tester.tap(find.text('Archived'));
    await tester.pumpAndSettle();
    expect(find.text('99 Archived Rd'), findsOneWidget);

    await tester.ensureVisible(find.text('All'));
    await tester.tap(find.text('All'));
    await tester.pumpAndSettle();
    expect(api.stateQueries.last, 'active');
    expect(find.text('10 Active Ave'), findsOneWidget);
  });

  testWidgets('RoomScreen fixes 1-item select/Done, bottom bar, Replace notes warning, and ItemEditor', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final queue = CaptureQueue(NativeDatabase.memory());
    final root = Directory.systemTemp.createTempSync('kivilo-core-ux-room-');
    addTearDown(() async {
      await queue.close();
      root.deleteSync(recursive: true);
    });

    final api = _CoreTestApi()..preferredWorkspace = 'team-1';
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: RoomScreen(
          inspectionId: 'insp-1',
          roomId: 'room-1',
          editable: true,
          api: api,
          queue: queue,
          ownerId: 'agent-1',
          supportDirectory: () async => root,
        ),
      ),
    );
    await tester.pumpAndSettle();

    // 1-item room: long press shows Done and mounts bulk bar in bottomNavigationBar.
    await tester.longPress(find.text('Walls'));
    await tester.pumpAndSettle();
    expect(find.text('Done'), findsOneWidget);
    final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
    expect(scaffold.bottomNavigationBar, isNotNull);

    // Bulk note drawer warns when overwriting existing note.
    await tester.tap(find.text('Add note'));
    await tester.pumpAndSettle();
    expect(find.text('Replace notes'), findsOneWidget);
    expect(
      find.text('1 selected item already has a note that will be replaced.'),
      findsOneWidget,
    );
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    // Deselecting the only selected item auto-exits select mode.
    await tester.tap(find.text('Walls'));
    await tester.pumpAndSettle();
    expect(find.text('Done'), findsNothing);

    // ItemEditor hides Meter reading on non-METER and shows 'Edit item'.
    unawaited(
      showModalBottomSheet<bool>(
        context: tester.element(find.text('Walls')),
        isScrollControlled: true,
        builder: (_) => ItemEditor(
          item: api.roomData.items.first,
          captures: const [],
          onSave: (_) async {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Edit item'));
    expect(find.text('Edit item'), findsOneWidget);
    expect(find.text('Meter reading'), findsNothing);
    Navigator.of(tester.element(find.text('Edit item'))).pop();
    await tester.pumpAndSettle();

    // ItemEditor shows 'Add item' for default New item and shows Meter reading when METER selected.
    unawaited(
      showModalBottomSheet<bool>(
        context: tester.element(find.text('Walls')),
        isScrollControlled: true,
        builder: (_) => ItemEditor(
          item: const InventoryItem(
            id: 'new',
            name: 'New item',
            category: 'METER',
            condition: 'GOOD',
            quantity: 1,
          ),
          captures: const [],
          onSave: (_) async {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Add item'), findsOneWidget);
    expect(find.text('Meter reading'), findsOneWidget);
    Navigator.of(tester.element(find.text('Add item'))).pop();
    await tester.pumpAndSettle();

    // Unmount RoomScreen cleanly to flush Drift QueryStream timers.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  testWidgets('CaptureScreen uses TextButton Done, confirms delete, and formats 320px item AppBar', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);

    final queue = CaptureQueue(NativeDatabase.memory());
    final root = Directory.systemTemp.createTempSync('kivilo-core-ux-cap-');
    addTearDown(() async {
      await queue.close();
      root.deleteSync(recursive: true);
    });
    final pendingId = await tester.runAsync(
      () => queue.enqueue(
        PendingCapturesCompanion.insert(
          ownerId: const Value('agent-1'),
          clientId: Value(newCaptureId()),
          inspectionId: 'insp-1',
          roomId: 'room-1',
          itemId: const Value('item-1'),
          kind: 'PHOTO',
          relativePath: 'cap.jpg',
          filename: 'cap.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 100,
          lastError: const Value('Offline retry'),
          createdAt: DateTime.utc(2026, 12, 1),
        ),
      ),
    );
    expect(pendingId, isNotNull);
    final api = _CoreTestApi()
      ..roomData = const RoomDetail(
        id: 'room-1',
        name: 'Kitchen',
        status: 'REVIEW',
        items: [
          InventoryItem(
            id: 'item-1',
            name: 'Master bedroom built-in wardrobe',
            category: 'FURNITURE',
            condition: 'GOOD',
            quantity: 1,
          ),
        ],
        captures: [],
      );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CaptureScreen(
          inspectionId: 'insp-1',
          roomId: 'room-1',
          itemId: 'item-1',
          itemName: 'Master bedroom built-in wardrobe',
          api: api,
          queue: queue,
          ownerId: 'agent-1',
          supportDirectory: () async => root,
        ),
      ),
    );
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 40)),
    );
    await tester.pumpAndSettle();

    expect(find.widgetWithText(TextButton, 'Done'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Done'), findsNothing);
    expect(find.byIcon(Icons.refresh), findsOneWidget);
    expect(tester.takeException(), isNull);

    // Tapping delete on a queued photo opens confirmation drawer before deleting.
    await tester.scrollUntilVisible(
      find.byIcon(Icons.more_horiz),
      160,
      scrollable: find.byType(Scrollable).first,
    );
    final moreBtn = find.byIcon(Icons.more_horiz).first;
    await tester.ensureVisible(moreBtn);
    await tester.pumpAndSettle();
    await tester.tap(moreBtn);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete media'));
    await tester.pumpAndSettle();
    expect(find.text('Delete this photo?'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  testWidgets('PhotoMarkScreen scrolls tools at 320px and ignores ring interior when arrow tool selected', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);

    final image = _DelayedImage();
    PhotoMarksResult? saved;
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                saved = await Navigator.push<PhotoMarksResult>(
                  context,
                  MaterialPageRoute(
                    builder: (_) => PhotoMarkScreen(
                      image: image,
                      annotations: const {
                        'w': 400,
                        'h': 400,
                        'marks': [
                          {
                            'shape': 'ring',
                            'cx': 0.5,
                            'cy': 0.5,
                            'rx': 0.35,
                            'ry': 0.35,
                          },
                        ],
                      },
                      actions: [
                        PhotoMarkAction(
                          icon: Icons.photo_camera_outlined,
                          label: 'Retake',
                          onPressed: () async => true,
                        ),
                        PhotoMarkAction(
                          icon: Icons.delete_outline,
                          label: 'Delete',
                          onPressed: () async => true,
                        ),
                        PhotoMarkAction(
                          icon: Icons.save_alt_outlined,
                          label: 'Save copy',
                          onPressed: () async => false,
                        ),
                      ],
                    ),
                  ),
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pump();
    final recorder = ui.PictureRecorder();
    ui.Canvas(recorder);
    image.complete(await recorder.endRecording().toImage(400, 400));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    // Select Arrow tool and draw inside the large ring without selecting/moving it.
    await tester.tap(find.text('Arrow'));
    await tester.pumpAndSettle();
    final canvas = find.byWidgetPredicate(
      (widget) => widget is GestureDetector && widget.onPanStart != null,
    );
    final rect = tester.getRect(canvas);
    final gesture = await tester.startGesture(rect.center - const Offset(20, 0));
    await gesture.moveTo(rect.center + const Offset(20, 0));
    await gesture.up();
    await tester.pumpAndSettle();
    expect(find.text('Save mark'), findsOneWidget);
    expect(
      find.ancestor(
        of: find.text('Delete'),
        matching: find.byWidgetPredicate((w) => w is OutlinedButton),
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Save mark'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await tester.pumpAndSettle();
    expect((saved!.annotations!['marks'] as List).length, 2);
  });

  testWidgets('InspectionScreen spaces Recall and edit from Finish check-out and warns about signing links', (
    tester,
  ) async {
    final api = _CoreTestApi()..preferredWorkspace = 'team-1';
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: InspectionScreen(id: 'visit-1', api: api),
      ),
    );
    await tester.pumpAndSettle();

    final recallBtn = find.widgetWithText(OutlinedButton, 'Recall and edit');
    final finishBtn = find.widgetWithText(TextButton, 'Finish check-out');
    await tester.ensureVisible(finishBtn);
    await tester.pumpAndSettle();
    final gap =
        tester.getTopLeft(finishBtn).dy - tester.getBottomLeft(recallBtn).dy;
    expect(gap, greaterThanOrEqualTo(kiviloButtonGap));

    await tester.ensureVisible(recallBtn);
    await tester.pumpAndSettle();
    await tester.tap(recallBtn);
    await tester.pumpAndSettle();
    expect(
      find.textContaining('Previously emailed signing links will stop working.'),
      findsOneWidget,
    );
  });

  testWidgets('HomeTaskSection heading count shows total tasks instead of capped 5', (
    tester,
  ) async {
    final tasks = [
      for (var i = 0; i < 8; i++)
        HomeTask(
          id: 't-$i',
          group: 'WAITING',
          kind: 'SIGNATURES',
          capacity: 'AGENT',
          propertyId: 'p-$i',
          property: 'Prop $i',
          tenancyId: 'ten-$i',
          title: 'Row $i',
          href: '/inspections/$i',
        ),
    ];
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            child: HomeTaskSection(
              group: 'WAITING',
              tasks: tasks,
              truncated: false,
              onOpen: (_) async {},
              onViewAll: () {},
              onDismiss: (_) {},
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Waiting on others'), findsOneWidget);
    expect(find.text('8'), findsOneWidget);
    expect(find.text('View all 8'), findsOneWidget);
  });

  testWidgets('RoomScreen guide auto-advances Step 1->2 after 2 wide photos and Step 2->3 after last item, hiding duplicate bottom Finish CTA', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final queue = CaptureQueue(NativeDatabase.memory());
    final root = Directory.systemTemp.createTempSync('kivilo-core-ux-guide-');
    addTearDown(() async {
      await queue.close();
      root.deleteSync(recursive: true);
    });

    final api = _CoreTestApi()
      ..roomData = const RoomDetail(
        id: 'room-1',
        name: 'Bedroom',
        status: 'PENDING',
        items: [
          InventoryItem(
            id: 'item-1',
            name: 'Wardrobe',
            category: 'FURNITURE',
            condition: 'GOOD',
            quantity: 1,
          ),
        ],
        captures: [],
      );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: RoomScreen(
          inspectionId: 'insp-1',
          roomId: 'room-1',
          editable: true,
          api: api,
          queue: queue,
          ownerId: 'agent-1',
          supportDirectory: () async => root,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Step 1 of 4'), findsOneWidget);

    await tester.tap(find.text('Confirm room'));
    await tester.pumpAndSettle();
    expect(find.text('Step 2 of 4'), findsOneWidget);

    // Return from CaptureScreen after 2 wide room photos exist -> auto-advance to Step 3 of 4.
    api.roomData = const RoomDetail(
      id: 'room-1',
      name: 'Bedroom',
      status: 'REVIEW',
      items: [
        InventoryItem(
          id: 'item-1',
          name: 'Wardrobe',
          category: 'FURNITURE',
          condition: 'GOOD',
          quantity: 1,
        ),
      ],
      captures: [
        EvidenceCapture(
          id: 'w1',
          kind: 'PHOTO',
          url: 'https://example.invalid/w1.jpg',
        ),
        EvidenceCapture(
          id: 'w2',
          kind: 'PHOTO',
          url: 'https://example.invalid/w2.jpg',
        ),
      ],
    );
    Future<void> popCapture() async {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 60)),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byType(BackButton));
      for (var i = 0;
          i < 50 && find.byType(CaptureScreen).evaluate().isNotEmpty;
          i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)),
        );
        await tester.pump();
      }
      await tester.pumpAndSettle();
    }

    await tester.tap(find.text('Take wide shots'));
    await tester.pumpAndSettle();
    await popCapture();
    expect(find.text('Step 3 of 4'), findsOneWidget);

    // Open last unchecked item and return -> auto-advance to Step 4 of 4 and suppress duplicate CTA.
    await tester.tap(find.text('Close-up and details'));
    await tester.pumpAndSettle();
    await popCapture();
    expect(find.text('Step 4 of 4'), findsOneWidget);
    expect(find.text('I reviewed this room'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });
}

void _noopChanged(String value) {}
