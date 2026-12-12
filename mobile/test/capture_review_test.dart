import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart' hide isNull, isNotNull;
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/screens/capture_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/store_billing.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _TestBilling extends ChangeNotifier implements StoreBilling {
  @override
  String get provider => 'apple';
  @override
  String get storeName => 'App Store';
  @override
  bool get busy => false;
  @override
  String? get errorMessage => null;
  @override
  String? get message => null;
  @override
  Stream<void> get planChanges => const Stream<void>.empty();
  @override
  Future<StoreBillingStatus> status(String agencyId) async =>
      const StoreBillingStatus(
        products: [],
        canPurchase: true,
        canManageBilling: true,
        seats: 1,
        seatsNeeded: 1,
        activeProperties: 0,
        limit: 2,
        pro: false,
      );
  @override
  Future<List<ProductDetails>> products(List<StorePlanProduct> catalog) async =>
      const [];
  @override
  Future<void> purchase({
    required String agencyId,
    required ProductDetails product,
  }) async {}
  @override
  Future<void> restore({bool quiet = false}) async {}
}

class _FakeApi extends Api {
  _FakeApi() : super(attachAuth: false, cache: ReadCache()) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          handler.reject(
            DioException(
              requestOptions: options,
              type: DioExceptionType.connectionError,
            ),
          );
        },
      ),
    );
  }

  bool canRecordVideo = false;
  final finished = <String>[];
  List<EvidenceCapture> captures = [];

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async =>
      RoomDetail(
        canRecordVideo: canRecordVideo,
        id: 'kitchen',
        name: 'Kitchen',
        status: 'CAPTURING',
        items: [],
        captures: captures,
      );

  @override
  Future<void> finishRoom(String inspectionId, String roomId) async {
    finished.add(roomId);
  }
}

class _VideoPicker extends ImagePicker {
  _VideoPicker(this.file);

  final XFile file;
  ImageSource? selectedSource;

  @override
  Future<XFile?> pickVideo({
    required ImageSource source,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
    Duration? maxDuration,
  }) async {
    selectedSource = source;
    return file;
  }
}

void main() {
  late CaptureQueue queue;
  late Directory root;
  late _FakeApi api;

  setUp(() {
    queue = CaptureQueue(NativeDatabase.memory());
    root = Directory.systemTemp.createTempSync('kivilo-capture-review-');
    api = _FakeApi();
  });
  tearDown(() async {
    await queue.close();
    root.deleteSync(recursive: true);
  });

  Future<int> add(String room, {String owner = 'owner-a'}) => queue.enqueue(
    PendingCapturesCompanion.insert(
      ownerId: Value(owner),
      clientId: Value('$owner-$room'),
      roomId: room,
      inspectionId: 'inspection-1',
      kind: 'PHOTO',
      relativePath: 'missing.jpg',
      filename: 'photo.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 4,
      createdAt: DateTime.now(),
    ),
  );

  Future<void> open(
    WidgetTester tester, {
    ImagePicker? picker,
    StoreBilling? billing,
    bool editable = true,
  }) async {
    tester.view.physicalSize = const Size(1179, 4000);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.push<void>(
                context,
                MaterialPageRoute(
                  builder: (_) => CaptureScreen(
                    inspectionId: 'inspection-1',
                    roomId: 'kitchen',
                    picker: picker,
                    api: api,
                    queue: queue,
                    ownerId: 'owner-a',
                    supportDirectory: () async => root,
                    billing: billing,
                    editable: editable,
                  ),
                ),
              ),
              child: const Text('Open capture'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open capture'));
    await tester.pump();
    final choosePhotos = find.widgetWithText(OutlinedButton, 'Choose photos');
    for (var attempt = 0; attempt < 100; attempt++) {
      if (choosePhotos.evaluate().isNotEmpty &&
          tester.widget<OutlinedButton>(choosePhotos).onPressed != null) {
        break;
      }
      // Intake and picker recovery each await the real filesystem. Pump between
      // those completions so readiness, rather than machine speed, gates the test.
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 20)),
      );
      await tester.pump(const Duration(milliseconds: 20));
    }
    expect(tester.widget<OutlinedButton>(choosePhotos).onPressed, isNotNull);
    await tester.pump(const Duration(milliseconds: 600));
  }

  for (final pro in [false, true]) {
    testWidgets('room video recording and import match Pro access: $pro', (
      tester,
    ) async {
      api.canRecordVideo = pro;
      await open(tester, billing: _TestBilling());
      expect(find.text('Add video'), pro ? findsOneWidget : findsNothing);
      if (pro) {
        await tester.ensureVisible(find.text('Add video'));
        await tester.tap(find.text('Add video'));
        await tester.pumpAndSettle();
        expect(find.text('Record video'), findsOneWidget);
        expect(find.text('Choose video'), findsOneWidget);
      } else {
        expect(find.text('Room video'), findsOneWidget);
        expect(find.text('Pro'), findsOneWidget);
        await tester.ensureVisible(find.text('Room video'));
        await tester.tap(find.text('Room video'));
        await tester.pumpAndSettle();
        expect(
          find.text(
            'Record 60-second walkthrough videos for any room with Pro (50 GB storage included).',
          ),
          findsOneWidget,
        );
      }
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
    });
  }

  testWidgets('room video Pro pitch hides when billing is absent or room is frozen', (
    tester,
  ) async {
    api.canRecordVideo = false;
    await open(tester, billing: null, editable: true);
    expect(find.text('Room video'), findsNothing);
    expect(find.text('Pro'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();

    await open(tester, billing: _TestBilling(), editable: false);
    expect(find.text('Room video'), findsNothing);
    expect(find.text('Pro'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });

  for (final source in ImageSource.values) {
    testWidgets('a Pro video from ${source.name} stays queued offline', (
      tester,
    ) async {
      api.canRecordVideo = true;
      final file = File('${root.path}/room.MOV')
        ..writeAsBytesSync([10, 20, 30]);
      final picker = _VideoPicker(XFile(file.path));
      await open(tester, picker: picker);
      await tester.ensureVisible(find.text('Add video'));
      await tester.tap(find.text('Add video'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.text(
          source == ImageSource.camera ? 'Record video' : 'Choose video',
        ),
      );
      await tester.pump();
      PendingCapture? saved;
      for (var attempt = 0; attempt < 100 && saved == null; attempt++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)),
        );
        await tester.pump(const Duration(milliseconds: 20));
        saved = (await queue.forRoom('kitchen', 'owner-a')).firstOrNull;
      }
      expect(picker.selectedSource, source);
      expect(saved?.kind, 'VIDEO');
      expect(saved?.mimeType, 'video/quicktime');
      expect(saved?.awaitingMarkup, false);
      expect(File('${root.path}/${saved!.relativePath}').readAsBytesSync(), [
        10,
        20,
        30,
      ]);
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
    });
  }

  testWidgets(
    'Review room stays disabled until this room’s durable queue is empty',
    (tester) async {
      final own = await add('kitchen');
      await open(tester);
      expect(find.text('Take more photos'), findsOneWidget);
      final review = find.widgetWithText(OutlinedButton, 'Review room');
      expect(tester.widget<OutlinedButton>(review).onPressed, isNull);
      expect(
        find.textContaining('Review opens once this room'),
        findsOneWidget,
      );
      expect(
        await queue.byId(own),
        isNotNull,
        reason: 'failed uploads stay saved',
      );

      await queue.take(own);
      await tester.pumpAndSettle();
      expect(tester.widget<OutlinedButton>(review).onPressed, isNotNull);
      await tester.tap(review);
      await tester.pumpAndSettle();
      expect(api.finished, ['kitchen']);
    },
  );

  testWidgets(
    'this room’s pending changes disable review until the change is confirmed',
    (tester) async {
      api.captures = const [
        EvidenceCapture(
          id: 'kitchen-photo',
          kind: 'VIDEO',
          url: 'https://storage.test/video.mp4',
        ),
      ];
      await queue.queueRemoteNote(
        'owner-a',
        'inspection-1',
        'kitchen-photo',
        'Meter reading',
      );
      await open(tester);
      final review = find.widgetWithText(OutlinedButton, 'Review room');
      expect(tester.widget<OutlinedButton>(review).onPressed, isNull);
      final edit = (await queue.claimNextRemoteEdit(
        DateTime.now(),
        'owner-a',
      ))!;
      await queue.finishRemoteEdit(edit);
      await tester.pumpAndSettle();
      expect(tester.widget<OutlinedButton>(review).onPressed, isNotNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
    },
  );

  testWidgets(
    'another room’s media and changes never block this room’s review',
    (tester) async {
      await add('bedroom');
      await add('kitchen', owner: 'owner-b');
      await queue.queueRemoteNote(
        'owner-a',
        'inspection-1',
        'bedroom-photo',
        'Pending bedroom note',
      );
      await open(tester);
      final review = find.widgetWithText(OutlinedButton, 'Review room');
      expect(tester.widget<OutlinedButton>(review).onPressed, isNotNull);
      await tester.tap(review);
      await tester.pumpAndSettle();
      expect(api.finished, ['kitchen']);
      expect(await queue.forRoom('bedroom', 'owner-a'), hasLength(1));
      expect(
        await queue.remoteEditsFor('owner-a', 'inspection-1'),
        hasLength(1),
      );
    },
  );
}
