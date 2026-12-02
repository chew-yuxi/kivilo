import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import 'package:kivilo/models/floor_plan.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/move_out_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/supporting_documents_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/lidar_scanner.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/supporting_document_photos.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

Uint8List _renderFloorPlanPng() {
  final canvas = img.Image(width: 640, height: 460);
  img.fill(canvas, color: img.ColorRgb8(250, 251, 252));
  // Subtle blueprint grid
  for (var x = 40; x < 640; x += 40) {
    img.drawLine(
      canvas,
      x1: x,
      y1: 0,
      x2: x,
      y2: 460,
      color: img.ColorRgb8(236, 240, 244),
    );
  }
  for (var y = 40; y < 460; y += 40) {
    img.drawLine(
      canvas,
      x1: 0,
      y1: y,
      x2: 640,
      y2: y,
      color: img.ColorRgb8(236, 240, 244),
    );
  }
  final wall = img.ColorRgb8(31, 41, 55);
  final roomFill = img.ColorRgb8(255, 255, 255);
  // Outer footprint
  img.fillRect(canvas, x1: 36, y1: 36, x2: 604, y2: 424, color: roomFill);
  img.drawRect(
    canvas,
    x1: 36,
    y1: 36,
    x2: 604,
    y2: 424,
    color: wall,
    thickness: 5,
  );
  // Interior partitions: Living (top-left), Master (top-right), Kitchen (bottom-left), Bath (bottom-right)
  img.drawLine(canvas, x1: 340, y1: 36, x2: 340, y2: 260, color: wall, thickness: 4);
  img.drawLine(canvas, x1: 36, y1: 260, x2: 604, y2: 260, color: wall, thickness: 4);
  img.drawLine(canvas, x1: 300, y1: 260, x2: 300, y2: 424, color: wall, thickness: 4);
  // Doorway accents (pink-dark)
  final door = img.ColorRgb8(190, 24, 93);
  img.drawLine(canvas, x1: 340, y1: 185, x2: 340, y2: 235, color: door, thickness: 5);
  img.drawLine(canvas, x1: 150, y1: 260, x2: 210, y2: 260, color: door, thickness: 5);
  img.drawLine(canvas, x1: 420, y1: 260, x2: 470, y2: 260, color: door, thickness: 5);
  return Uint8List.fromList(img.encodePng(canvas));
}

class _RenderLidar extends LidarScanner {
  const _RenderLidar();
  @override
  Future<bool> isSupported() async => true;
}

Future<void> _loadRealFonts() async {
  const base = '/Users/liguro/flutter/bin/cache/artifacts/material_fonts';
  if (!Directory(base).existsSync()) return;
  for (final family in [
    'Roboto',
    'Ahem',
    'FlutterTest',
    'CupertinoSystemText',
    'CupertinoSystemDisplay',
    '.SF Pro Text',
    '.SF Pro Display',
  ]) {
    final loader = FontLoader(family);
    for (final name in [
      'Roboto-Regular.ttf',
      'Roboto-Medium.ttf',
      'Roboto-Bold.ttf',
    ]) {
      final file = File('$base/$name');
      if (file.existsSync()) {
        final bytes = await file.readAsBytes();
        loader.addFont(Future.value(ByteData.sublistView(bytes)));
      }
    }
    await loader.load();
  }

  final iconsFile = File('$base/MaterialIcons-Regular.otf');
  if (iconsFile.existsSync()) {
    final icons = FontLoader('MaterialIcons');
    final bytes = await iconsFile.readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(bytes)));
    await icons.load();
  }
}

class _RenderCache extends ReadCache {
  final values = <String, Object?>{};
  @override
  String? get ownerId => 'agent-1';
  @override
  Future<Object?> readForOwner(String owner, String key) async => values[key];
  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async {
    values[key] = value;
    return true;
  }

  @override
  Future<void> deleteForOwner(String owner, String key) async {
    values.remove(key);
  }
}

class _RenderPhotos extends SupportingDocumentPhotos {
  _RenderPhotos(Api api) : super(api: api, tenancyId: 'tenancy-1');
  @override
  Future<void> recover() async {}
  @override
  Future<Map<String, List<PendingCapture>>> pending(
    Iterable<String> ids,
  ) async => {};
  @override
  Future<bool?> add(String requestId, ImageSource source) async => true;
}

class _RenderApi extends Api {
  _RenderApi()
    : super(
        attachAuth: false,
        cache: ReadCache(),
        dio: Dio(BaseOptions(baseUrl: 'https://kivilo.example')),
      );

  @override
  String? get currentOwnerId => 'agent-1';

  static final _planBytes = _renderFloorPlanPng();

  static List<PropertyFloorPlan> get _samplePlans => [
    PropertyFloorPlan(
      id: 'fp-1',
      label: 'Level 1',
      sortOrder: 0,
      mimeType: 'image/png',
      width: 640,
      height: 460,
      areaSqm: 112,
      url: 'https://kivilo.example/floor-plan-1.png',
      createdAt: '2026-12-01T00:00:00Z',
      memoryBytes: _planBytes,
      pins: const [
        FloorPlanPin(
          id: 'pin-1',
          x: 0.28,
          y: 0.30,
          label: 'Living room',
          roomKey: 'living room',
        ),
        FloorPlanPin(
          id: 'pin-2',
          x: 0.74,
          y: 0.30,
          label: 'Master bedroom',
          roomKey: 'master bedroom',
        ),
        FloorPlanPin(
          id: 'pin-3',
          x: 0.26,
          y: 0.76,
          label: 'Kitchen',
          roomKey: 'kitchen',
        ),
      ],
    ),
    PropertyFloorPlan(
      id: 'fp-2',
      label: 'Level 2',
      sortOrder: 1,
      mimeType: 'image/png',
      width: 640,
      height: 460,
      areaSqm: 84,
      url: 'https://kivilo.example/floor-plan-2.png',
      createdAt: '2026-12-01T00:00:00Z',
      memoryBytes: _planBytes,
      pins: const [
        FloorPlanPin(
          id: 'pin-4',
          x: 0.50,
          y: 0.45,
          label: 'Bedroom 2',
          roomKey: 'bedroom 2',
        ),
      ],
    ),
  ];

  @override
  Future<InspectionDetail> inspection(String id) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return InspectionDetail(
      id: 'insp-1',
      tenancyRecordId: 'tenancy-1',
      propertyId: 'prop-1',
      kind: 'CHECK_IN',
      status: 'REVIEW',
      property: '18 Cairnhill Rise · #12-03',
      landlord: 'Lim Wei Ming',
      tenant: 'Priya Nair',
      landlordId: 'll-1',
      tenantId: 'tn-1',
      summary: null,
      floorPlans: _samplePlans,
      canEditFloorPlans: true,
      rooms: const [
        RoomSummary(
          id: 'room-1',
          name: 'Living room',
          status: 'REVIEWED',
          items: 6,
          photos: 5,
          videos: 0,
        ),
        RoomSummary(
          id: 'room-2',
          name: 'Master bedroom',
          status: 'REVIEW',
          items: 4,
          photos: 3,
          videos: 0,
        ),
        RoomSummary(
          id: 'room-3',
          name: 'Kitchen',
          status: 'PENDING',
          items: 5,
          photos: 0,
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
    );
  }

  @override
  Future<PropertyOverview> propertyOverview(String propertyId) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return PropertyOverview(
      id: 'prop-1',
      address: '18 Cairnhill Rise · #12-03',
      line1: '18 Cairnhill Rise',
      unit: '#12-03',
      postalCode: '229747',
      propertyType: 'PRIVATE_NON_LANDED',
      state: 'ACTIVE',
      stage: 'CHECK_IN_IN_PROGRESS',
      stageLabel: 'Check-in in progress',
      nextStep: 'Check-in: 1 of 3 rooms reviewed',
      nextInspectionId: 'insp-1',
      nextInspectionKind: 'CHECK_IN',
      canOpenTimeline: true,
      canEditPropertyDetails: true,
      floorPlans: _samplePlans,
      canEditFloorPlans: true,
      terms: const [
        PropertyTerm(
          tenancyId: 'tenancy-1',
          startDate: '2026-10-01T00:00:00Z',
          endDate: '2028-09-30T00:00:00Z',
          tenant: 'Priya Nair',
          landlord: 'Lim Wei Ming',
          landlordEmail: 'weiming@example.com',
          tenantEmail: 'priya@example.com',
          monthlyRent: '4800',
          deposit: '9600',
          canEditDetails: true,
          canOpenDocuments: true,
          priorConditionReportCount: 1,
          reports: [
            PropertyReport(
              id: 'insp-1',
              kind: 'CHECK_IN',
              status: 'REVIEW',
              createdAt: '2026-10-01T02:00:00Z',
            ),
          ],
        ),
      ],
    );
  }

  @override
  Future<SupportingDocuments> supportingDocuments(
    String tenancyId, {
    String? ownerId,
  }) async => SupportingDocuments.fromJson({
    'tenancyId': 'tenancy-1',
    'propertyLabel': '18 Cairnhill Rise · #12-03',
    'tenantName': 'Priya Nair',
    'startDate': '2026-10-01T00:00:00Z',
    'endDate': '2028-09-30T00:00:00Z',
    'role': 'agent',
    'canRequest': true,
    'canUpload': false,
    'currentMinorRepairCap': '200',
    'country': 'SG',
    'currency': 'SGD',
    'agreement': {
      'requestId': 'req-ta',
      'files': [
        {
          'id': 'file-ta-1',
          'clientId': 'c-ta-1',
          'fileName': 'Tenancy Agreement 2026.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 412000,
          'submittedAt': '2026-10-01T04:00:00Z',
          'submittedBy': {'id': 'agent-1', 'name': 'Alex Tan'},
        },
      ],
      'currentFileId': 'file-ta-1',
      'canUpload': true,
      'canReview': true,
      'terms': null,
      'termsMatchCurrentFile': false,
    },
    'priorConditionReport': {
      'requestId': 'req-prior',
      'files': [
        {
          'id': 'file-prior-1',
          'clientId': 'c-prior-1',
          'fileName': 'Prior Check-In Report 2024.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 348000,
          'submittedAt': '2026-10-02T03:00:00Z',
          'submittedBy': {'id': 'agent-1', 'name': 'Alex Tan'},
        },
      ],
      'currentFileId': 'file-prior-1',
      'canUpload': true,
    },
    'requests': [],
  });

  @override
  Future<List<Map<String, dynamic>>> moveOutTargets(String? agencyId) async => [
    {
      'id': 'tenancy-1',
      'address': '18 Cairnhill Rise · #12-03',
      'tenant': 'Priya Nair',
      'end': '2028-09-30',
      'baselineId': null,
      'checkOutId': null,
    },
  ];
}

Future<void> _capture(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String filename,
) async {
  final phase = Platform.environment['RENDER_PHASE'];
  if (phase == null || phase.isEmpty) return;
  await tester.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject() as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2.0);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    final dir = Directory('../build/floorplan-screens');
    await dir.create(recursive: true);
    final file = File('${dir.path}/$filename-$phase.png');
    await file.writeAsBytes(data!.buffer.asUint8List());
  });
}

Widget _renderApp(GlobalKey key, Widget home) {
  final base = buildKiviloTheme();
  final themed = base.copyWith(
    textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
    appBarTheme: base.appBarTheme.copyWith(
      titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
        fontFamily: 'Roboto',
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: base.filledButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          base.filledButtonTheme.style?.textStyle
                  ?.resolve({})
                  ?.copyWith(fontFamily: 'Roboto') ??
              const TextStyle(fontFamily: 'Roboto'),
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: base.outlinedButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          base.outlinedButtonTheme.style?.textStyle
                  ?.resolve({})
                  ?.copyWith(fontFamily: 'Roboto') ??
              const TextStyle(fontFamily: 'Roboto'),
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: base.textButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          base.textButtonTheme.style?.textStyle
                  ?.resolve({})
                  ?.copyWith(fontFamily: 'Roboto') ??
              const TextStyle(fontFamily: 'Roboto'),
        ),
      ),
    ),
  );
  return RepaintBoundary(
    key: key,
    child: MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: themed,
      builder: (context, child) => DefaultTextStyle.merge(
        style: const TextStyle(fontFamily: 'Roboto'),
        child: child!,
      ),
      home: home,
    ),
  );
}

void main() {
  setUpAll(() async {
    await _loadRealFonts();
  });

  testWidgets('render matched floorplan and upload screens', (tester) async {
    tester.view.physicalSize = const Size(780, 1688);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);

    final api = _RenderApi();

    // 1. InspectionScreen (precache floor plan image + scroll so interactive map + pins are framed)
    final inspKey = GlobalKey();
    await tester.pumpWidget(
      _renderApp(
        inspKey,
        InspectionScreen(
          id: 'insp-1',
          api: api,
          lidarScanner: const _RenderLidar(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.runAsync(() async {
      await precacheImage(
        MemoryImage(_RenderApi._planBytes),
        inspKey.currentContext!,
      );
    });
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView).first, const Offset(0, -560));
    await tester.pumpAndSettle();
    await _capture(tester, inspKey, 'inspection');

    // 2. PropertyScreen (scroll down so Floor plans + Documents are clearly shown)
    final propKey = GlobalKey();
    await tester.pumpWidget(
      _renderApp(
        propKey,
        PropertyScreen(
          propertyId: 'prop-1',
          api: api,
          lidarScanner: const _RenderLidar(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView).first, const Offset(0, -420));
    await tester.pumpAndSettle();
    await _capture(tester, propKey, 'property');

    // 3. SupportingDocumentsScreen (scroll down slightly to show both Agreement & Uploaded condition report)
    final docsKey = GlobalKey();
    await tester.pumpWidget(
      _renderApp(
        docsKey,
        SupportingDocumentsScreen(
          tenancyId: 'tenancy-1',
          api: api,
          photos: _RenderPhotos(api),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(SingleChildScrollView).first, const Offset(0, -280));
    await tester.pumpAndSettle();
    await _capture(tester, docsKey, 'supporting_documents');

    // 4. MoveOutScreen
    final moveOutKey = GlobalKey();
    final cache = _RenderCache();
    final queue = CaptureQueue(NativeDatabase.memory());
    addTearDown(queue.close);
    await tester.pumpWidget(
      _renderApp(
        moveOutKey,
        MoveOutScreen(api: api, country: 'SG', cache: cache, queue: queue),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(tester, moveOutKey, 'move_out');
  });
}
