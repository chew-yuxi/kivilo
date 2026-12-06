import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:kivilo/models/floor_plan.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/report.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/listing_blast_section.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/report_screen.dart';
import 'package:kivilo/screens/room_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/lidar_scanner.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_components.dart';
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
  _FloorPlanApi({
    this.inspectionData,
    this.propertyOverviewData,
    this.reportData,
    this.listingData,
  }) : super(
         attachAuth: false,
         cache: ReadCache(),
         dio: Dio(BaseOptions(baseUrl: 'https://kivilo.example')),
       );

  final InspectionDetail? inspectionData;
  final PropertyOverview? propertyOverviewData;
  final SignedReport? reportData;
  final PropertyListingWorkspace? listingData;

  @override
  Future<InspectionDetail> inspection(String id) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return inspectionData!;
  }

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    final match = inspectionData?.rooms.where((r) => r.id == roomId).firstOrNull;
    return RoomDetail(
      id: roomId,
      name: match?.name ?? 'Room',
      status: match?.status ?? 'PENDING',
      items: const [],
      captures: const [],
    );
  }

  @override
  Future<PropertyOverview> propertyOverview(String id) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return propertyOverviewData!;
  }

  @override
  Future<SignedReport> report(String inspectionId) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return reportData!;
  }

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return listingData!;
  }
}

void main() {
  test('normalizeRoomKey matches server aliases across check-in and check-out', () {
    expect(normalizeRoomKey('LIVING / DINING'), 'living room');
    expect(normalizeRoomKey('LIV/DIN'), 'living room');
    expect(normalizeRoomKey('MBR'), 'master bedroom');
    expect(normalizeRoomKey('M.B.R.'), 'master bedroom');
    expect(normalizeRoomKey('Main bedroom'), 'master bedroom');
    expect(normalizeRoomKey('Master Bedroom'), 'master bedroom');
    expect(normalizeRoomKey('MB'), 'master bathroom');
    expect(normalizeRoomKey('MBATH'), 'master bathroom');
    expect(normalizeRoomKey('B2'), 'common bathroom');
    expect(normalizeRoomKey('Common Bath'), 'common bathroom');
    expect(normalizeRoomKey('Bath 3'), 'bathroom 3');
    expect(normalizeRoomKey('BAL.'), 'balcony');
    expect(normalizeRoomKey('UTIL.'), 'utility / yard');
    expect(normalizeRoomKey('H.S.'), 'utility / yard');
    expect(normalizeRoomKey('Household Shelter'), 'utility / yard');
  });

  testWidgets('multi-level tabs render clean unobstructed layouts with no pin overlays', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final api = _FloorPlanApi();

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
        ],
      ),
      PropertyFloorPlan(
        id: 'fp-2',
        label: 'Level 2',
        sortOrder: 1,
        mimeType: 'image/png',
        width: 400,
        height: 300,
        areaSqm: 84,
        url: 'https://kivilo.example/l2.png',
        createdAt: '2026-12-01T00:00:00Z',
        memoryBytes: png,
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
              lidarScanner: const _FakeLidarScanner(supported: true),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Level 1, 92 sqm'), findsOneWidget);
    expect(find.text('Level 1'), findsOneWidget);
    expect(find.text('Level 2'), findsOneWidget);
    expect(find.text('Scan room with LiDAR'), findsOneWidget);
    expect(find.text('Upload layout'), findsOneWidget);

    // Zero pin overlays or Edit pins UI even when legacy pins exist on the model
    expect(find.text('Edit pins'), findsNothing);
    expect(find.text('Living room'), findsNothing);
    expect(find.text('Master bedroom'), findsNothing);

    // Switch to Level 2 cleanly
    await tester.tap(find.text('Level 2'));
    await tester.pumpAndSettle();
    expect(find.text('Level 2, 84 sqm'), findsOneWidget);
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

  testWidgets('InspectionScreen shows Room list first, switches to clean Floor plan reference, and shows prior condition report', (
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
        property: '18 Cairnhill Rise, #12-03',
        landlord: 'Lim Wei Ming',
        tenant: 'Priya Nair',
        landlordId: 'll-1',
        tenantId: 'tn-1',
        summary: null,
        canEditFloorPlans: true,
        floorPlans: [
          PropertyFloorPlan(
            id: 'fp-1',
            label: 'Main floor',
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
                label: 'Master bedroom',
                roomKey: 'master bedroom',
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
    expect(find.text('Room list'), findsOneWidget);
    expect(find.text('Floor plan'), findsOneWidget);
    // Default tab shows Room list immediately without pin-creation buttons
    expect(find.text('Living room'), findsWidgets);
    expect(find.text('Add 1 room from floor plan'), findsNothing);

    await tester.tap(find.text('Floor plan'));
    await tester.pumpAndSettle();
    expect(find.text('Main floor'), findsOneWidget);
    expect(find.text('Master bedroom'), findsNothing);
  });

  testWidgets('PropertyScreen empty floor plan card does not repeat Floor plans title', (
    tester,
  ) async {
    final api = _FloorPlanApi(
      propertyOverviewData: const PropertyOverview(
        id: 'prop-1',
        address: '18 Cairnhill Rise, Singapore 229742',
        line1: '18 Cairnhill Rise',
        postalCode: '229742',
        propertyType: 'PRIVATE_NON_LANDED',
        state: 'ACTIVE',
        stage: 'PRE_LEASE',
        stageLabel: 'Ready to lease',
        canOpenTimeline: false,
        canEditFloorPlans: true,
        floorPlans: [],
        terms: [],
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(
          propertyId: 'prop-1',
          api: api,
          lidarScanner: const _FakeLidarScanner(supported: false),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.descendant(
        of: find.byType(KiviloSectionHeading),
        matching: find.text('Floor plans'),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: find.byType(FloorPlanMapWidget),
        matching: find.text('Floor plans'),
      ),
      findsNothing,
    );
    expect(find.text('Upload layout'), findsOneWidget);
  });

  testWidgets('RoomScreen opens clean floor plan reference sheet from AppBar', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final api = _FloorPlanApi(
      inspectionData: const InspectionDetail(
        id: 'insp-1',
        propertyId: 'prop-1',
        kind: 'CHECK_IN',
        status: 'CAPTURING',
        property: '8 Scotts Road #16-06',
        landlord: 'Tan',
        tenant: 'Priya',
        landlordId: 'll-1',
        tenantId: 'tn-1',
        summary: null,
        rooms: [
          RoomSummary(
            id: 'r1',
            name: 'Living room',
            status: 'PENDING',
            items: 0,
            photos: 0,
            videos: 0,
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
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: RoomScreen(
          inspectionId: 'insp-1',
          roomId: 'r1',
          editable: true,
          propertyId: 'prop-1',
          walkthroughRooms: const [
            RoomSummary(
              id: 'r1',
              name: 'Living room',
              status: 'PENDING',
              items: 0,
              photos: 0,
              videos: 0,
            ),
          ],
          floorPlans: [
            PropertyFloorPlan(
              id: 'fp-1',
              label: 'Level 1',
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
                  x: 0.75,
                  y: 0.5,
                  label: 'Study',
                  roomKey: 'study',
                ),
              ],
            ),
          ],
          api: api,
        ),
      ),
    );
    await tester.pumpAndSettle();

    final trigger = find.byTooltip('Floor plan');
    expect(trigger, findsOneWidget);
    await tester.tap(trigger);
    await tester.pumpAndSettle();

    expect(find.text('Pinch to zoom or open full size while inspecting.'), findsOneWidget);
    expect(find.text('Level 1'), findsOneWidget);
    expect(find.text('Study'), findsNothing);
  });

  testWidgets('ReportScreen renders clean read-only Floor plans section when attached', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final api = _FloorPlanApi(
      reportData: SignedReport(
        id: 'rep-1',
        kind: 'CHECK_IN',
        status: 'COMPLETED',
        property: '8 Scotts Road #16-06',
        landlord: 'Tan',
        tenant: 'Priya',
        startDate: '2026-10-01T00:00:00Z',
        endDate: '2027-09-30T00:00:00Z',
        deposit: '6000',
        rooms: const [
          ReportRoom(id: 'r1', name: 'Living room', items: [], photos: []),
        ],
        signatures: const [],
        floorPlans: [
          PropertyFloorPlan(
            id: 'fp-1',
            label: 'Level 1',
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
                x: 0.3,
                y: 0.5,
                label: 'Study',
                roomKey: 'study',
              ),
            ],
          ),
        ],
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: ReportScreen(id: 'rep-1', api: api),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Floor plans'), findsOneWidget);
    expect(find.text('Property layout reference for this condition report'), findsOneWidget);
    expect(find.text('Study'), findsNothing);
  });

  testWidgets('ListingBlastSection displays floor plans and Share / Save actions', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final api = _FloorPlanApi(
      listingData: PropertyListingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '8 Scotts Road #16-06',
        country: 'SG',
        currency: 'SGD',
        listing: const PropertyListingInfo(
          published: false,
          listingType: 'RENT',
          title: 'Scotts Condo',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
        canEditFloorPlans: true,
        floorPlans: [
          PropertyFloorPlan(
            id: 'fp-1',
            label: 'Level 1',
            sortOrder: 0,
            mimeType: 'image/png',
            width: 400,
            height: 300,
            areaSqm: 98,
            url: 'https://kivilo.example/fp.png',
            createdAt: '2026-12-01T00:00:00Z',
            memoryBytes: png,
          ),
        ],
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: ListingBlastSection(propertyId: 'prop-1', api: api),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(
      find.text('Included automatically on your public listing page.'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Floor plans'), findsOneWidget);
    expect(find.text('Included automatically on your public listing page.'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Share floor plan'),
      180,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Share floor plan'), findsOneWidget);
    expect(find.text('Save to Photos'), findsOneWidget);
  });

  testWidgets('wide 2.9:1 floor plan frames image inside clamped outer container', (
    tester,
  ) async {
    final png = _sampleFloorPlanPng();
    final widePlan = PropertyFloorPlan(
      id: 'fp-wide',
      label: 'Panoramic wing',
      sortOrder: 0,
      mimeType: 'image/png',
      width: 2900,
      height: 1000,
      url: 'https://kivilo.example/wide.png',
      createdAt: '2026-12-01T00:00:00Z',
      memoryBytes: png,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: SizedBox(
            width: 390,
            child: FloorPlanMapWidget(
              propertyId: 'prop-1',
              floorPlans: [widePlan],
              canEdit: false,
              showActions: false,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final outerBox = find.byWidgetPredicate(
      (w) => w is AspectRatio && (w.aspectRatio - 1.8).abs() < 0.01,
    );
    final innerBox = find.byWidgetPredicate(
      (w) => w is AspectRatio && (w.aspectRatio - 2.9).abs() < 0.01,
    );
    expect(outerBox, findsOneWidget);
    expect(innerBox, findsOneWidget);

    final outerSize = tester.getSize(outerBox);
    final innerSize = tester.getSize(innerBox);
    expect(innerSize.width, closeTo(outerSize.width, 0.5));
    expect(innerSize.height, lessThan(outerSize.height - 40));
  });

  testWidgets('PDF floor plan renders compact PDF card without InteractiveViewer or pin overlays', (
    tester,
  ) async {
    final pdfPlan = PropertyFloorPlan(
      id: 'fp-pdf',
      label: 'Developer brochure',
      sortOrder: 0,
      mimeType: 'application/pdf',
      width: 842,
      height: 595,
      url: 'https://kivilo.example/brochure.pdf',
      createdAt: '2026-12-01T00:00:00Z',
      pins: const [
        FloorPlanPin(
          id: 'p1',
          x: 0.25,
          y: 0.45,
          label: 'Living room',
          roomKey: 'living room',
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: SizedBox(
            width: 390,
            child: FloorPlanMapWidget(
              propertyId: 'prop-1',
              floorPlans: [pdfPlan],
              canEdit: false,
              showActions: false,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(InteractiveViewer), findsNothing);
    expect(find.text('Open floor plan PDF'), findsOneWidget);
    expect(find.text('Living room'), findsNothing);
  });
}
