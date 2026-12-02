import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:kivilo/models/floor_plan.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/lidar_scanner.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/widgets/floor_plan_map.dart';

Uint8List _sampleFloorPlanPng() {
  final canvas = img.Image(width: 400, height: 300);
  img.fill(canvas, color: img.ColorRgb8(248, 250, 252));
  img.drawRect(
    canvas,
    x1: 20,
    y1: 20,
    x2: 380,
    y2: 280,
    color: img.ColorRgb8(17, 24, 39),
    thickness: 4,
  );
  img.drawLine(
    canvas,
    x1: 200,
    y1: 20,
    x2: 200,
    y2: 280,
    color: img.ColorRgb8(17, 24, 39),
    thickness: 3,
  );
  return Uint8List.fromList(img.encodePng(canvas));
}

class _FakeLidarScanner extends LidarScanner {
  const _FakeLidarScanner({required this.supported});
  final bool supported;
  @override
  Future<bool> isSupported() async => supported;
}

class _FloorPlanApi extends Api {
  _FloorPlanApi({this.inspectionData})
    : super(
        attachAuth: false,
        cache: ReadCache(),
        dio: Dio(BaseOptions(baseUrl: 'https://kivilo.example')),
      );

  final InspectionDetail? inspectionData;
  List<FloorPlanPin>? savedPins;

  @override
  Future<InspectionDetail> inspection(String id) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return inspectionData!;
  }

  @override
  Future<List<PropertyFloorPlan>> saveFloorPlanPins(
    String propertyId,
    String floorPlanId,
    List<FloorPlanPin> pins,
  ) async {
    savedPins = pins;
    return [
      PropertyFloorPlan(
        id: floorPlanId,
        label: 'Level 1',
        sortOrder: 0,
        mimeType: 'image/png',
        width: 400,
        height: 300,
        url: 'https://kivilo.example/plan.png',
        createdAt: '2026-12-01T00:00:00Z',
        pins: pins,
        memoryBytes: _sampleFloorPlanPng(),
      ),
    ];
  }
}

void main() {
  test('normalizeRoomKey matches server aliases across check-in and check-out', () {
    expect(normalizeRoomKey('LIVING / DINING'), 'living room');
    expect(normalizeRoomKey('MBR'), 'master bedroom');
    expect(normalizeRoomKey('Master Bedroom'), 'master bedroom');
    expect(normalizeRoomKey('Common Bath'), 'common bathroom');
    expect(normalizeRoomKey('Household Shelter'), 'utility / yard');
  });

  testWidgets('multi-level tabs, live pin statuses, tap-to-room, and edit pins', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final api = _FloorPlanApi();
    RoomSummary? openedRoom;

    final plans = [
      PropertyFloorPlan(
        id: 'fp-1',
        label: 'Level 1',
        sortOrder: 0,
        mimeType: 'image/png',
        width: 400,
        height: 300,
        areaSqm: 92,
        url: 'https://kivilo.example/l1.png',
        createdAt: '2026-12-01T00:00:00Z',
        memoryBytes: png,
        pins: const [
          FloorPlanPin(
            id: 'p1',
            x: 0.25,
            y: 0.35,
            label: 'Living room',
            roomKey: 'living room',
          ),
          FloorPlanPin(
            id: 'p2',
            x: 0.72,
            y: 0.35,
            label: 'Master bedroom',
            roomKey: 'master bedroom',
          ),
          FloorPlanPin(
            id: 'p3',
            x: 0.25,
            y: 0.75,
            label: 'Kitchen',
            roomKey: 'kitchen',
          ),
          FloorPlanPin(
            id: 'p4',
            x: 0.72,
            y: 0.75,
            label: 'Balcony',
            roomKey: 'balcony',
          ),
        ],
      ),
      PropertyFloorPlan(
        id: 'fp-2',
        label: 'Level 2',
        sortOrder: 1,
        mimeType: 'image/png',
        width: 400,
        height: 300,
        url: 'https://kivilo.example/l2.png',
        createdAt: '2026-12-01T00:00:00Z',
        memoryBytes: png,
        pins: const [
          FloorPlanPin(
            id: 'p5',
            x: 0.5,
            y: 0.5,
            label: 'Bedroom 2',
            roomKey: 'bedroom 2',
          ),
        ],
      ),
    ];

    const rooms = [
      RoomSummary(
        id: 'r1',
        name: 'Living room',
        status: 'REVIEWED',
        items: 5,
        photos: 4,
        videos: 0,
      ),
      RoomSummary(
        id: 'r2',
        name: 'Master bedroom',
        status: 'REVIEW',
        items: 4,
        photos: 3,
        videos: 0,
      ),
      RoomSummary(
        id: 'r3',
        name: 'Kitchen',
        status: 'PENDING',
        items: 4,
        photos: 0,
        videos: 0,
      ),
      RoomSummary(
        id: 'r4',
        name: 'Balcony',
        status: 'REVIEWED',
        items: 2,
        photos: 2,
        videos: 0,
      ),
    ];

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: FloorPlanMapWidget(
              propertyId: 'prop-1',
              floorPlans: plans,
              canEdit: true,
              api: api,
              rooms: rooms,
              flaggedRoomKeys: const {'balcony'},
              lidarScanner: const _FakeLidarScanner(supported: true),
              onOpenRoom: (room) => openedRoom = room,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Multi-level tabs & LiDAR action visible when supported
    expect(find.text('Level 1'), findsOneWidget);
    expect(find.text('Level 2'), findsOneWidget);
    expect(find.text('Scan room with LiDAR'), findsOneWidget);
    expect(find.text('Upload layout'), findsOneWidget);

    // Live status badges: photo count '3' on Master bedroom, check on Living room, flag on Balcony
    expect(find.text('3'), findsOneWidget);
    expect(find.byIcon(Icons.check_rounded), findsOneWidget);
    expect(find.byIcon(Icons.flag_outlined), findsOneWidget);

    // Tap Living room pin -> opens that room
    await tester.tap(find.text('Living room'));
    await tester.pump();
    expect(openedRoom?.id, 'r1');

    // Switch to Level 2 via KiviloViewTabs
    await tester.tap(find.text('Level 2'));
    await tester.pumpAndSettle();
    expect(find.text('Bedroom 2'), findsOneWidget);

    // Switch back to Level 1 and enter Edit pins mode
    await tester.tap(find.text('Level 1'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Edit pins'));
    await tester.pumpAndSettle();
    final saveButton = find.text('Save pins');
    await tester.ensureVisible(saveButton);
    await tester.pumpAndSettle();
    expect(saveButton, findsOneWidget);

    await tester.tap(saveButton);
    await tester.pumpAndSettle();
    expect(api.savedPins, isNotNull);
    expect(api.savedPins!.length, 4);
  });

  testWidgets('hides Scan room with LiDAR when hardware is unsupported', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: FloorPlanMapWidget(
            propertyId: 'prop-1',
            floorPlans: const [],
            canEdit: true,
            api: _FloorPlanApi(),
            lidarScanner: const _FakeLidarScanner(supported: false),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Upload layout'), findsOneWidget);
    expect(find.text('Scan room with LiDAR'), findsNothing);
  });

  testWidgets('InspectionScreen shows Floor plan / Room list tabs and standalone prior condition report card', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final api = _FloorPlanApi(
      inspectionData: InspectionDetail(
        id: 'insp-co-1',
        tenancyRecordId: 'tenancy-1',
        propertyId: 'prop-1',
        kind: 'CHECK_OUT',
        status: 'REVIEW',
        standaloneMoveOut: true,
        property: '18 Cairnhill Rise · #12-03',
        landlord: 'Lim Wei Ming',
        tenant: 'Priya Nair',
        landlordId: 'll-1',
        tenantId: 'tn-1',
        summary: null,
        canEditFloorPlans: true,
        floorPlans: [
          PropertyFloorPlan(
            id: 'fp-1',
            label: 'Floor plan',
            sortOrder: 0,
            mimeType: 'image/png',
            width: 400,
            height: 300,
            url: 'https://kivilo.example/fp.png',
            createdAt: '2026-12-01T00:00:00Z',
            memoryBytes: png,
            pins: const [
              FloorPlanPin(
                id: 'p1',
                x: 0.4,
                y: 0.5,
                label: 'Living room',
                roomKey: 'living room',
              ),
            ],
          ),
        ],
        priorConditionReport: const PriorConditionReportSlot(
          requestId: 'req-prior',
          canUpload: true,
          currentFileId: 'file-prior-1',
          files: [
            SupportingDocumentFile(
              id: 'file-prior-1',
              clientId: 'c-prior-1',
              fileName: 'Prior Check-In Report 2024.pdf',
              mimeType: 'application/pdf',
              byteSize: 320000,
              submittedAt: '2026-11-01T02:00:00Z',
              submittedBy: 'Alex Tan',
            ),
          ],
        ),
        rooms: const [
          RoomSummary(
            id: 'r1',
            name: 'Living room',
            status: 'REVIEWED',
            items: 5,
            photos: 4,
            videos: 0,
          ),
        ],
        signatures: const [],
        findings: const [],
        baselineId: null,
        checkOutId: null,
        shareToken: null,
        shareUrl: null,
        latestAssessment: null,
        assessmentDraftChanged: false,
        maintenanceHistory: const [],
        checkOutItems: const [],
        checkInItems: const [],
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: InspectionScreen(
          id: 'insp-co-1',
          api: api,
          lidarScanner: const _FakeLidarScanner(supported: false),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final listView = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(
      find.text('Uploaded condition report'),
      250,
      scrollable: listView,
    );
    expect(find.text('Uploaded condition report'), findsOneWidget);
    expect(find.text('Prior Check-In Report 2024.pdf'), findsOneWidget);
    expect(find.text('Open uploaded condition report'), findsOneWidget);

    await tester.scrollUntilVisible(
      find.text('Room list'),
      250,
      scrollable: listView,
    );
    expect(find.text('Floor plan'), findsWidgets);
    expect(find.text('Room list'), findsOneWidget);

    await tester.tap(find.text('Room list'));
    await tester.pumpAndSettle();
    expect(find.text('Living room'), findsWidgets);
  });
}
