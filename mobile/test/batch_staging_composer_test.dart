import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/referral_summary.dart';
import 'package:kivilo/screens/batch_staging_composer_screen.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/store_billing.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

Future<Uint8List> _solidPng(int width, int height, Color color) async {
  final recorder = ui.PictureRecorder();
  final canvas = ui.Canvas(
    recorder,
    Rect.fromLTWH(0, 0, width.toDouble(), height.toDouble()),
  );
  canvas.drawRect(
    Rect.fromLTWH(0, 0, width.toDouble(), height.toDouble()),
    Paint()..color = color,
  );
  final image = await recorder.endRecording().toImage(width, height);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  return data!.buffer.asUint8List();
}

class _FakeStoreBilling extends StoreBilling {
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
  Future<StoreBillingStatus> status(String workspace) async =>
      const StoreBillingStatus(
        products: [],
        canPurchase: true,
        canManageBilling: true,
        seats: 1,
        seatsNeeded: 1,
        activeProperties: 1,
        limit: 5,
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

class _FakePicker extends ImagePicker {
  _FakePicker(this.files);
  final List<XFile> files;

  @override
  Future<List<XFile>> pickMultiImage({
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    int? limit,
    bool requestFullMetadata = true,
  }) async => files;

  @override
  Future<XFile?> pickImage({
    required ImageSource source,
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
    bool requestFullMetadata = true,
  }) async => files.isEmpty ? null : files.first;
}

class _FakeComposerApi extends Api {
  _FakeComposerApi({
    List<MarketingAsset>? initial,
    required this.stagingUsage,
    this.onUploadRequest,
  }) : assets = List<MarketingAsset>.from(initial ?? const []),
       super(attachAuth: false);

  static const _roomLabels = [
    'Living room',
    'Master bedroom',
    'Bedroom',
    'Dining room',
  ];

  final List<MarketingAsset> assets;
  StagingUsage stagingUsage;
  final Future<void> Function(int index)? onUploadRequest;
  final List<List<BatchStagingItem>> batchStageCalls = [];
  int _uploadSeq = 0;

  @override
  Future<AgencyIndex> agencies() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const AgencyIndex(agencies: [], invitations: []);
  }

  @override
  Future<UserProfile> me() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const UserProfile(
      id: 'agent-1',
      name: 'Alex Tan',
      roles: ['AGENT'],
      email: 'alex@example.com',
      country: 'SG',
    );
  }

  @override
  Future<ReferralSummary?> fetchReferrals() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const ReferralSummary(
      code: 'ALEX123',
      shareUrl: 'https://my.kivilo.app/login?ref=ALEX123',
      whatsappText: 'Try Kivilo with my code ALEX123',
    );
  }

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return MarketingWorkspace(
      propertyId: propertyId,
      propertyAddress: '8 Scotts Road #16-06',
      country: 'SG',
      stagingEnabled: true,
      stagingUsage: stagingUsage,
      assets: List<MarketingAsset>.from(assets),
    );
  }

  @override
  Future<MarketingUploadTarget> requestMarketingUpload(
    String propertyId, {
    required String mimeType,
    String? roomLabel,
  }) async {
    final idx = _uploadSeq++;
    if (onUploadRequest != null) await onUploadRequest!(idx);
    return MarketingUploadTarget(
      assetId: 'up-$idx',
      storagePath: 'marketing/up-$idx.jpg',
      signedUrl: 'https://upload.local/up-$idx',
    );
  }

  @override
  Future<void> uploadBytesToSignedUrl(
    String signedUrl,
    Uint8List bytes,
    String mimeType,
  ) async {}

  @override
  Future<MarketingAsset> registerMarketingAsset(
    String propertyId, {
    required String assetId,
    required String storagePath,
    required String mimeType,
    required String roomLabel,
    int? sortOrder,
  }) async {
    final idx = int.tryParse(assetId.replaceFirst('up-', '')) ?? 0;
    final detected = _roomLabels[idx % _roomLabels.length];
    final asset = MarketingAsset(
      id: assetId,
      propertyId: propertyId,
      roomLabel: detected,
      variant: 'ORIGINAL',
      mimeType: mimeType,
      sortOrder: sortOrder ?? assets.length,
      createdAt: '2026-12-17T00:00:00Z',
      url: 'mem://$assetId',
      roomDetection: RoomDetection(
        label: detected,
        suggestedLabel: detected,
        confidence: 'high',
        alternatives: const ['Living room', 'Bedroom'],
        mismatch: false,
      ),
    );
    assets.add(asset);
    return asset;
  }

  @override
  Future<MarketingStagingBatchResult> stageMarketingBatch(
    String propertyId, {
    List<String> assetIds = const [],
    String? style,
    List<BatchStagingItem>? items,
    String quality = 'STANDARD',
  }) async {
    final submitted = items ??
        [
          for (final id in assetIds)
            BatchStagingItem(assetId: id, style: style ?? 'MODERN_CONDO'),
        ];
    batchStageCalls.add(submitted);
    return MarketingStagingBatchResult(
      batchId: 'batch-1',
      jobs: [
        for (var i = 0; i < submitted.length; i++)
          MarketingStagingJob(
            id: 'job-$i',
            batchId: 'batch-1',
            sourceAssetId: submitted[i].assetId,
            style: submitted[i].style,
            qualityTier: quality,
            creditsCost: quality == 'STUDIO_HD' ? 2 : 1,
            status: 'QUEUED',
            createdAt: '2026-12-17T00:00:00Z',
          ),
      ],
      stagingUsage: stagingUsage,
    );
  }
}

void main() {
  testWidgets(
    'MarketingPhotosScreen promptUploadOnOpen shows onboarding card and 1 picked photo opens BatchStagingComposerScreen',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 3,
          remaining: 3,
          plan: 'FREE',
          isTrial: true,
        ),
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            billing: _FakeStoreBilling(),
            picker: picker,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Add your listing photos'), findsOneWidget);
      expect(find.text('Pick photos (up to 30)'), findsOneWidget);
      expect(find.text('Take a photo'), findsOneWidget);
      expect(find.text('Skip for now'), findsOneWidget);

      // Picking a single photo from the onboarding card opens BatchStagingComposerScreen.
      await tester.tap(find.text('Pick photos (up to 30)'));
      await tester.pumpAndSettle();
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
      expect(find.text('Keep originals only (free)'), findsOneWidget);

      // Keep originals only returns to MarketingPhotosScreen with the uploaded photo saved.
      await tester.tap(find.text('Keep originals only (free)'));
      await tester.pumpAndSettle();
      expect(find.byType(BatchStagingComposerScreen), findsNothing);
      expect(api.batchStageCalls, isEmpty);
      expect(find.text('Living room'), findsOneWidget);
      expect(find.text('Add your listing photos'), findsNothing);
    },
  );

  testWidgets(
    'MarketingPhotosScreen Skip for now dismisses onboarding card cleanly',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 3,
          remaining: 3,
          plan: 'FREE',
          isTrial: true,
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Add your listing photos'), findsOneWidget);
      await tester.tap(find.text('Skip for now'));
      await tester.pumpAndSettle();

      expect(find.text('Add your listing photos'), findsNothing);
      expect(find.text('Add photos'), findsOneWidget);
    },
  );

  testWidgets(
    'Inline Upgrade to Pro stays inside BatchStagingComposerScreen, refreshes credits, and keeps picked photos intact',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 1,
          limit: 3,
          remaining: 2,
          plan: 'FREE',
          isTrial: true,
        ),
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'master.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'bedroom.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'dining.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            billing: _FakeStoreBilling(),
            picker: picker,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Pick photos (up to 30)'));
      await tester.pumpAndSettle();

      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
      expect(find.text('Needs 4 credits and you have 2 left.'), findsOneWidget);
      expect(find.text('4 photos, 4 credits'), findsNothing);
      expect(find.widgetWithText(FilledButton, 'Upgrade to Pro'), findsOneWidget);
      expect(
        find.widgetWithText(OutlinedButton, 'Stage first 2 photos instead'),
        findsOneWidget,
      );

      // Tap Upgrade to Pro -> pushes BillingScreen on top of composer.
      await tester.tap(find.widgetWithText(FilledButton, 'Upgrade to Pro'));
      await tester.pumpAndSettle();
      expect(find.byType(BillingScreen), findsOneWidget);

      // Simulate Pro purchase completing before returning from BillingScreen.
      api.stagingUsage = const StagingUsage(
        used: 0,
        limit: 100,
        remaining: 100,
        plan: 'PRO',
        isTrial: false,
      );
      await tester.pageBack();
      await tester.pumpAndSettle();

      // Still inside BatchStagingComposerScreen with refreshed credits and all 4 photos intact.
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
      expect(find.text('Needs 4 credits and you have 2 left.'), findsNothing);
      final stageBtn = find.widgetWithText(
        FilledButton,
        'Stage 4 photos (4 credits)',
      );
      expect(stageBtn, findsOneWidget);
      await tester.tap(stageBtn);
      await tester.pumpAndSettle();

      expect(api.batchStageCalls.length, 1);
      expect(api.batchStageCalls.single.length, 4);
      expect(find.byType(BatchStagingComposerScreen), findsNothing);
    },
  );

  testWidgets(
    'Stage first N photos caps batch to remaining credits and submits cleanly',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 1,
          limit: 3,
          remaining: 2,
          plan: 'FREE',
          isTrial: true,
        ),
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'master.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'bedroom.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            billing: _FakeStoreBilling(),
            picker: picker,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Pick photos (up to 30)'));
      await tester.pumpAndSettle();

      await tester.tap(
        find.widgetWithText(OutlinedButton, 'Stage first 2 photos instead'),
      );
      await tester.pumpAndSettle();

      final stageBtn = find.widgetWithText(
        FilledButton,
        'Stage 2 photos (2 credits)',
      );
      expect(stageBtn, findsOneWidget);
      await tester.tap(stageBtn);
      await tester.pumpAndSettle();

      expect(api.batchStageCalls.length, 1);
      expect(api.batchStageCalls.single.length, 2);
      expect(api.assets.length, 3);
    },
  );

  testWidgets(
    'Keep originals only waits for active uploads before popping cleanly',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final completers = [Completer<void>(), Completer<void>()];
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 3,
          limit: 3,
          remaining: 0,
          plan: 'FREE',
          isTrial: true,
        ),
        onUploadRequest: (idx) => completers[idx].future,
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'bedroom.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            billing: _FakeStoreBilling(),
            picker: picker,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Pick photos (up to 30)'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));

      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
      expect(
        find.text(
          '0 credits left. Upgrade to stage these rooms, or keep the originals for free.',
        ),
        findsOneWidget,
      );

      await tester.tap(find.text('Keep originals only (free)'));
      await tester.pump();
      expect(
        find.text('Finishing upload, then keeping originals...'),
        findsOneWidget,
      );
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);

      completers[0].complete();
      completers[1].complete();
      await tester.pumpAndSettle();

      expect(find.byType(BatchStagingComposerScreen), findsNothing);
      expect(api.batchStageCalls, isEmpty);
      expect(api.assets.length, 2);
    },
  );

  testWidgets(
    'Zero overflow at 320x640 and 1.5x text scale in Dark and Light modes for onboarding card and credit gate',
    (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;

      for (final isDark in [true, false]) {
        final api = _FakeComposerApi(
          stagingUsage: const StagingUsage(
            used: 1,
            limit: 3,
            remaining: 2,
            plan: 'FREE',
            isTrial: true,
          ),
        );
        final picker = _FakePicker([
          XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
          XFile.fromData(bytes, name: 'master.jpg', mimeType: 'image/jpeg'),
          XFile.fromData(bytes, name: 'bedroom.jpg', mimeType: 'image/jpeg'),
        ]);

        await tester.pumpWidget(
          MaterialApp(
            key: ValueKey('scale-${isDark ? 'dark' : 'light'}'),
            theme: isDark ? buildKiviloDarkTheme() : buildKiviloTheme(),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: const TextScaler.linear(1.5)),
              child: child!,
            ),
            home: MarketingPhotosScreen(
              propertyId: 'prop-1',
              propertyAddress: '8 Scotts Road #16-06',
              api: api,
              billing: _FakeStoreBilling(),
              picker: picker,
              promptUploadOnOpen: true,
              imageProviderBuilder: (_) => MemoryImage(bytes),
              bytesLoader: (_) async => bytes,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);

        await tester.ensureVisible(find.text('Pick photos (up to 30)'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Pick photos (up to 30)'));
        await tester.pumpAndSettle();
        expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
        expect(tester.takeException(), isNull);
      }
    },
  );

  testWidgets(
    'Keep originals only stays on screen and shows Retry when an upload fails',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final completers = [Completer<void>(), Completer<void>()];
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 3,
          limit: 3,
          remaining: 0,
          plan: 'FREE',
          isTrial: true,
        ),
        onUploadRequest: (idx) => completers[idx].future,
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
        XFile.fromData(bytes, name: 'bedroom.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            billing: _FakeStoreBilling(),
            picker: picker,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Pick photos (up to 30)'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));

      await tester.tap(find.text('Keep originals only (free)'));
      await tester.pump();

      completers[0].complete();
      completers[1].completeError(const ApiFailure('Network drop', 503));
      await tester.pumpAndSettle();

      // Must NOT silently pop when an upload fails: agent sees failure notice and Retry.
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);
      expect(
        find.text('1 photo failed to upload and will not be staged.'),
        findsOneWidget,
      );
      expect(find.text('Retry'), findsOneWidget);
      expect(find.text('Keep originals only (free)'), findsOneWidget);
    },
  );

  testWidgets(
    'Closing BatchStagingComposerScreen mid-upload prompts Leave while uploading confirmation',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(120, 120, const Color(0xFF9CA3AF)),
      ))!;
      final completer = Completer<void>();
      final api = _FakeComposerApi(
        stagingUsage: const StagingUsage(
          used: 0,
          limit: 3,
          remaining: 3,
          plan: 'FREE',
          isTrial: true,
        ),
        onUploadRequest: (_) => completer.future,
      );
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'living.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '8 Scotts Road #16-06',
            api: api,
            billing: _FakeStoreBilling(),
            picker: picker,
            promptUploadOnOpen: true,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Pick photos (up to 30)'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);

      // System back / PopScope triggers confirmation dialog instead of popping immediately.
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Leave while uploading?'), findsOneWidget);
      expect(find.text('Keep uploading'), findsOneWidget);
      expect(find.text('Leave anyway'), findsOneWidget);

      await tester.tap(find.text('Keep uploading'));
      await tester.pumpAndSettle();
      expect(find.byType(BatchStagingComposerScreen), findsOneWidget);

      // Tap close button -> Leave anyway closes composer cleanly.
      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();
      expect(find.text('Leave while uploading?'), findsOneWidget);
      await tester.tap(find.text('Leave anyway'));
      await tester.pumpAndSettle();
      expect(find.byType(BatchStagingComposerScreen), findsNothing);

      completer.complete();
    },
  );
}
