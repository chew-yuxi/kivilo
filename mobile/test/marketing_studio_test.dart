import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/screens/photo_studio_editor_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/watermark_exporter.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_format.dart';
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

class _FakeMarketingApi extends Api {
  _FakeMarketingApi({
    this.canOpenMarketing = true,
    List<MarketingAsset>? initial,
    this.overview,
    this.uploadRoomResult = 'Living room',
    this.onUploadRequest,
    this.roomDetectionResult,
  }) : assets = List<MarketingAsset>.from(initial ?? const []),
       super(attachAuth: false);

  final bool canOpenMarketing;
  final List<MarketingAsset> assets;
  final StudioOverview? overview;
  final String uploadRoomResult;
  final Future<void> Function(int index)? onUploadRequest;
  final RoomDetection? roomDetectionResult;
  final List<String> enhancedIds = [];
  final List<(String, String, String)> stagedCalls = [];
  final List<(String, String?)> renamedCalls = [];
  final List<String> deletedIds = [];
  final List<String> detectCalls = [];
  final List<String> uploadRoomRequests = [];
  int _uploadSeq = 0;
  int activeUploads = 0;
  int maxConcurrentUploads = 0;

  @override
  Future<AgencyIndex> agencies() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const AgencyIndex(agencies: [], invitations: []);
  }

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return overview ??
        const StudioOverview(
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

  @override
  Future<UserProfile> me() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const UserProfile(id: 'agent-1', name: 'Rachel Tan', roles: ['AGENT']);
  }

  @override
  Future<PropertyOverview> propertyOverview(String id) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return PropertyOverview(
      id: id,
      address: '12 Marina Way #18-04',
      line1: '12 Marina Way',
      unit: '#18-04',
      postalCode: '018978',
      propertyType: 'PRIVATE_NON_LANDED',
      state: 'ACTIVE',
      stage: 'RUNNING',
      stageLabel: 'Tenancy running',
      canOpenTimeline: true,
      canOpenMarketing: canOpenMarketing,
      terms: const [
        PropertyTerm(
          tenancyId: 'ten-1',
          startDate: '2026-06-01T00:00:00Z',
          endDate: '2028-05-31T00:00:00Z',
          tenant: 'Maya Tan',
          landlord: 'David Lim',
          agencyName: 'Harbour Homes',
          canOpenDocuments: true,
          reports: [
            PropertyReport(
              id: 'insp-1',
              kind: 'CHECK_IN',
              status: 'COMPLETED',
              createdAt: '2026-06-01T00:00:00Z',
            ),
          ],
        ),
      ],
    );
  }

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return MarketingWorkspace(
      propertyId: propertyId,
      propertyAddress: '12 Marina Way #18-04',
      country: 'SG',
      stagingEnabled: true,
      assets: List.unmodifiable(assets),
      branding: const AgentBranding(
        agencyName: 'Harbour Homes',
        ceaRegistration: 'R012345A',
        phone: '+65 9123 4567',
      ),
    );
  }

  @override
  Future<MarketingAsset> enhanceMarketingAsset(
    String propertyId,
    String assetId,
  ) async {
    enhancedIds.add(assetId);
    final created = MarketingAsset(
      id: 'enh-${assets.length + 1}',
      propertyId: propertyId,
      roomLabel: 'Living room',
      variant: 'ENHANCED',
      sourceAssetId: assetId,
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:01:00Z',
      url: 'mem://enhanced',
      posterUrl: 'mem://enhanced',
    );
    assets.add(created);
    return created;
  }

  @override
  Future<MarketingAsset> stageMarketingAsset(
    String propertyId,
    String assetId, {
    required String style,
    String quality = 'STANDARD',
  }) async {
    stagedCalls.add((assetId, style, quality));
    final created = MarketingAsset(
      id: 'stg-${assets.length + 1}',
      propertyId: propertyId,
      roomLabel: 'Living room',
      variant: 'STAGED',
      stagingStyle: style,
      qualityTier: quality,
      creditsCost: marketingQualityCreditCost(quality),
      sourceAssetId: assetId,
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:02:00Z',
      url: 'mem://staged',
      posterUrl: 'mem://staged',
    );
    assets.add(created);
    return created;
  }

  @override
  Future<MarketingAsset> updateMarketingAsset(
    String propertyId,
    String assetId, {
    String? roomLabel,
    int? sortOrder,
  }) async {
    renamedCalls.add((assetId, roomLabel));
    MarketingAsset? updated;
    if (roomLabel != null) {
      for (var i = 0; i < assets.length; i++) {
        final item = assets[i];
        if (item.id == assetId || item.sourceAssetId == assetId) {
          final next = MarketingAsset(
            id: item.id,
            propertyId: item.propertyId,
            roomLabel: roomLabel,
            variant: item.variant,
            stagingStyle: item.stagingStyle,
            sourceAssetId: item.sourceAssetId,
            mimeType: item.mimeType,
            sortOrder: item.sortOrder,
            createdAt: item.createdAt,
            url: item.url,
            posterUrl: item.posterUrl,
          );
          assets[i] = next;
          if (item.id == assetId) updated = next;
        }
      }
    }
    return updated ?? assets.firstWhere((item) => item.id == assetId);
  }

  @override
  Future<void> deleteMarketingAsset(String propertyId, String assetId) async {
    deletedIds.add(assetId);
    assets.removeWhere((item) => item.id == assetId);
  }

  @override
  Future<RoomDetection> detectMarketingRoom(
    String propertyId,
    String assetId,
  ) async {
    detectCalls.add(assetId);
    return roomDetectionResult ??
        const RoomDetection(
          label: 'Room',
          suggestedLabel: 'Room',
          confidence: 'low',
          alternatives: ['Bedroom', 'Living room', 'Study'],
        );
  }

  @override
  Future<MarketingUploadTarget> requestMarketingUpload(
    String propertyId, {
    required String mimeType,
    String? roomLabel,
  }) async {
    final seq = _uploadSeq++;
    activeUploads++;
    maxConcurrentUploads = math.max(maxConcurrentUploads, activeUploads);
    if (roomLabel != null) uploadRoomRequests.add(roomLabel);
    if (onUploadRequest != null) {
      await onUploadRequest!(seq);
    }
    return MarketingUploadTarget(
      assetId: 'up-$seq',
      storagePath: 'marketing/$propertyId/up-$seq.jpg',
      signedUrl: 'https://upload.local/up-$seq',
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
    activeUploads--;
    final created = MarketingAsset(
      id: assetId,
      propertyId: propertyId,
      roomLabel: roomLabel == marketingAutoRoomLabel
          ? uploadRoomResult
          : roomLabel,
      variant: 'ORIGINAL',
      mimeType: mimeType,
      sortOrder: sortOrder ?? assets.length,
      createdAt: '2026-12-02T00:05:00Z',
      url: 'mem://orig',
      posterUrl: 'mem://orig',
      width: 900,
      height: 1200,
    );
    assets.add(created);
    return created;
  }
}

class _FakePicker extends ImagePicker {
  _FakePicker(this.files);
  final List<XFile> files;

  @override
  Future<XFile?> pickImage({
    required ImageSource source,
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    CameraDevice preferredCameraDevice = CameraDevice.rear,
    bool requestFullMetadata = true,
  }) async => files.isEmpty ? null : files.first;

  @override
  Future<List<XFile>> pickMultiImage({
    double? maxWidth,
    double? maxHeight,
    int? imageQuality,
    int? limit,
    bool requestFullMetadata = true,
  }) async => files;
}

void main() {
  testWidgets('WatermarkExporter composites branding and mandatory staged pill', (
    tester,
  ) async {
    final baseBytes = (await tester.runAsync(
      () => _solidPng(640, 480, const Color(0xFFE5E7EB)),
    ))!;
    Uint8List? savedBytes;
    String? savedName;

    final out = (await tester.runAsync(
      () => WatermarkExporter.exportAndSave(
        photoBytes: baseBytes,
        options: const WatermarkOptions(
          agentName: 'Rachel Tan',
          branding: AgentBranding(
            agencyName: 'Harbour Homes',
            ceaRegistration: 'R012345A',
            phone: '+65 9123 4567',
          ),
          country: 'SG',
          placement: WatermarkPlacement.bottomRight,
          opacity: 0.9,
          isVirtuallyStaged: true,
        ),
        saver: (bytes, {required name}) async {
          savedBytes = bytes;
          savedName = name;
        },
      ),
    ))!;

    expect(savedBytes, isNotNull);
    expect(savedName, startsWith('Kivilo-Marketing-'));
    // Valid JPEG magic bytes (FF D8 FF)
    expect(out[0], 0xFF);
    expect(out[1], 0xD8);
    expect(out[2], 0xFF);

    final decoded = img.decodeJpg(out)!;
    expect(decoded.width, 640);
    expect(decoded.height, 480);

    // Bottom-right region must have dark pill pixels painted over the light grey base.
    var darkPixels = 0;
    for (var y = 400; y < 475; y++) {
      for (var x = 440; x < 630; x++) {
        final pixel = decoded.getPixel(x, y);
        if (pixel.r < 90 && pixel.g < 90 && pixel.b < 90) darkPixels++;
      }
    }
    expect(darkPixels, greaterThan(400));
  });

  testWidgets('PropertyScreen links to Marketing photos only when authorized', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(
          propertyId: 'prop-1',
          api: _FakeMarketingApi(canOpenMarketing: true),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Marketing photos'), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(
          key: const ValueKey('unauthorized'),
          propertyId: 'prop-1',
          api: _FakeMarketingApi(canOpenMarketing: false),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView), const Offset(0, -350));
    await tester.pumpAndSettle();
    expect(find.text('Marketing photos'), findsNothing);
  });

  testWidgets(
    'MarketingPhotosScreen supports enhance, virtual staging, compare slider and watermark export',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final origBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFF9CA3AF)),
      ))!;
      final enhBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFD1D5DB)),
      ))!;
      final stagedBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFFDE68A)),
      ))!;
      final memMap = <String, Uint8List>{
        'mem://orig': origBytes,
        'mem://enhanced': enhBytes,
        'mem://staged': stagedBytes,
      };
      final api = _FakeMarketingApi(
        initial: const [
          MarketingAsset(
            id: 'orig-1',
            propertyId: 'prop-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            mimeType: 'image/jpeg',
            sortOrder: 0,
            createdAt: '2026-12-02T00:00:00Z',
            url: 'mem://orig',
            posterUrl: 'mem://orig',
          ),
        ],
      );

      Uint8List? exported;
      WatermarkOptions? usedOptions;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (url) => MemoryImage(memMap[url]!),
            bytesLoader: (url) async => memMap[url]!,
            watermarkComposer: (bytes, options) async {
              usedOptions = options;
              return Uint8List.fromList([0xFF, 0xD8, 0xFF, ...bytes.take(16)]);
            },
            photoSaver: (bytes, {required name}) async {
              exported = bytes;
            },
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pumpAndSettle();

      expect(find.text('Marketing photos'), findsOneWidget);
      expect(find.text('Photos'), findsOneWidget);
      expect(find.text('Listing & blast'), findsOneWidget);
      expect(find.text('Living room'), findsWidgets);

      // Tap gallery tile to launch the full-screen darkroom editor
      await tester.tap(find.text('Original').first);
      await tester.pumpAndSettle();
      expect(find.byType(PhotoStudioEditorScreen), findsOneWidget);

      // Tap Lighting (Free HDR polish)
      await tester.tap(find.text('Lighting'));
      await tester.pumpAndSettle();
      expect(api.enhancedIds, ['orig-1']);

      // Before / After comparison viewer should now be visible in the editor
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);

      // Tap Stage AI -> opens style + quality drawer -> select Studio HD & confirm
      await tester.tap(find.text('Stage AI'));
      await tester.pumpAndSettle();
      expect(find.text('Virtual staging'), findsOneWidget);
      expect(find.text('Render quality'), findsOneWidget);
      expect(find.text('Studio HD'), findsOneWidget);
      expect(find.text('Blue sky & twilight'), findsOneWidget);
      await tester.tap(find.text('Studio HD'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Declutter & stage'));
      await tester.pumpAndSettle();
      expect(api.stagedCalls, [('orig-1', 'MODERN_CONDO', 'STUDIO_HD')]);

      // Tap room label in darkroom header to rename room
      await tester.tap(find.text('Living room').first);
      await tester.pumpAndSettle();
      expect(find.text('Room label'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Bedroom'));
      await tester.pumpAndSettle();
      expect(api.renamedCalls, [('orig-1', 'Bedroom')]);
      expect(find.text('Bedroom'), findsOneWidget);

      // Open Export watermark drawer for the staged copy from the editor dock
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();

      // Mandatory CEA disclosure notice is displayed in the export drawer
      expect(
        find.textContaining('Virtually staged'),
        findsWidgets,
      );
      expect(
        find.textContaining('CEA compliance'),
        findsOneWidget,
      );

      // Save watermarked copy
      await tester.tap(find.widgetWithText(OutlinedButton, 'Save'));
      await tester.pumpAndSettle();
      expect(exported, isNotNull);
      expect(exported![0], 0xFF);
      expect(exported![1], 0xD8);
      expect(usedOptions?.isVirtuallyStaged, isTrue);
      expect(usedOptions?.branding?.agencyName, 'Harbour Homes');
      expect(usedOptions?.branding?.ceaRegistration, 'R012345A');
    },
  );

  testWidgets('NewPropertyScreen lets agent pick goal and uses Team wording', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: NewPropertyScreen(
          api: _FakeMarketingApi(),
          agencies: const [
            AgencySummary(
              id: 'ag-1',
              name: 'Harbour Homes',
              role: 'OWNER',
              memberCount: 3,
            ),
          ],
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Are you working with a team?'), findsOneWidget);
    await tester.tap(find.text('Harbour Homes'));
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Street address'), '8 Scotts Road');
    await tester.enterText(find.widgetWithText(TextField, 'Postal code'), '228238');
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    expect(find.text('What would you like to do next?'), findsOneWidget);
    expect(find.text('Marketing & listing'), findsOneWidget);
    expect(find.text('Check-in report'), findsOneWidget);
    expect(find.text('Property record only'), findsOneWidget);
    expect(find.text('Create & open Marketing'), findsOneWidget);

    await tester.tap(find.text('Check-in report'));
    await tester.pumpAndSettle();
    expect(find.text('Create & start check-in'), findsOneWidget);

    await tester.tap(find.text('Property record only'));
    await tester.pumpAndSettle();
    expect(find.text('Create property'), findsOneWidget);
  });

  testWidgets(
    'StudioScreen Campaign Hub hides bare properties, shows interactive showcase and campaign picker',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final demoBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFE5E7EB)),
      ))!;

      final api = _FakeMarketingApi(
        overview: const StudioOverview(
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 0,
            limit: 1,
            remaining: 1,
            plan: 'FREE',
            isTrial: true,
          ),
          origin: 'https://my.kivilo.app',
          properties: [
            StudioPropertyCard(
              id: 'bare-prop',
              address: '99 Bare Unit #02-01',
              country: 'SG',
              currency: 'SGD',
              propertyType: 'PRIVATE_NON_LANDED',
              hasTenancy: true,
              totalPhotos: 0,
              originalCount: 0,
              enhancedCount: 0,
              stagedCount: 0,
            ),
            StudioPropertyCard(
              id: 'active-prop',
              address: '12 Marina Way #18-04',
              country: 'SG',
              currency: 'SGD',
              propertyType: 'PRIVATE_NON_LANDED',
              hasTenancy: false,
              totalPhotos: 4,
              originalCount: 4,
              enhancedCount: 1,
              stagedCount: 0,
              listing: PropertyListingSummary(
                id: 'lst-1',
                slug: 'marina-way',
                published: true,
                listingType: 'RENT',
                views: 42,
                enquiries: 5,
              ),
            ),
          ],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(
            api: api,
            demoImageProviderBuilder: (_) => MemoryImage(demoBytes),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pumpAndSettle();

      // Credit badge + interactive demo + 3-step ROI walkthrough are shown
      expect(find.text('1 free staging credit left · HDR free'), findsOneWidget);
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);
      expect(find.text('Try on your own photo (1 free)'), findsOneWidget);
      expect(find.text('Stage & brighten in 10 seconds'), findsOneWidget);

      // Bare property is NOT dumped into the Marketing feed
      expect(find.text('99 Bare Unit #02-01'), findsNothing);

      // Active campaign & performance strip ARE visible
      expect(find.text('42'), findsOneWidget);
      expect(find.text('5'), findsOneWidget);

      // Tapping New campaign opens the property picker showing bare properties + Add new property
      await tester.tap(find.text('New campaign'));
      await tester.pumpAndSettle();
      expect(find.text('Start a marketing campaign'), findsOneWidget);
      expect(find.text('Add new property'), findsOneWidget);
      expect(find.text('99 Bare Unit #02-01'), findsOneWidget);
    },
  );

  test('capitalizeRoomName capitalizes lowercase room names cleanly', () {
    expect(capitalizeRoomName('living room'), 'Living Room');
    expect(capitalizeRoomName('master bedroom 2'), 'Master Bedroom 2');
    expect(capitalizeRoomName('living and dining'), 'Living and Dining');
    expect(capitalizeRoomName('TV room'), 'TV room');
    expect(capitalizeRoomName('Master bathroom'), 'Master bathroom');
  });

  test('aspectRatioForAsset clamps dimensions and resolves fallbacks', () {
    const portrait = MarketingAsset(
      id: 'p1',
      propertyId: 'prop-1',
      roomLabel: 'Bedroom',
      variant: 'ORIGINAL',
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://p1',
      width: 900,
      height: 1200,
    );
    const ultraTall = MarketingAsset(
      id: 'p2',
      propertyId: 'prop-1',
      roomLabel: 'Bedroom',
      variant: 'ORIGINAL',
      mimeType: 'image/jpeg',
      sortOrder: 1,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://p2',
      width: 900,
      height: 1600,
    );
    const ultraWide = MarketingAsset(
      id: 'p3',
      propertyId: 'prop-1',
      roomLabel: 'Living',
      variant: 'ORIGINAL',
      mimeType: 'image/jpeg',
      sortOrder: 2,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://p3',
      width: 2400,
      height: 1000,
    );
    const missingDims = MarketingAsset(
      id: 'v1',
      propertyId: 'prop-1',
      roomLabel: 'Bedroom',
      variant: 'STAGED',
      mimeType: 'image/jpeg',
      sortOrder: 0,
      createdAt: '2026-12-02T00:00:00Z',
      url: 'mem://v1',
    );

    expect(aspectRatioForAsset(portrait), closeTo(0.75, 0.001));
    expect(aspectRatioForAsset(ultraTall), closeTo(0.62, 0.001));
    expect(aspectRatioForAsset(ultraWide), closeTo(1.8, 0.001));
    expect(
      aspectRatioForAsset(missingDims, fallback: portrait),
      closeTo(0.75, 0.001),
    );
    expect(aspectRatioForAsset(missingDims), closeTo(4 / 3, 0.001));
  });

  testWidgets(
    'Portrait 3:4 assets fit darkroom split, full zoom view, and watermark sheet on 800x600 without overflow',
    (tester) async {
      tester.view.physicalSize = const Size(800, 600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final portraitBytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      const orig = MarketingAsset(
        id: 'orig-p',
        propertyId: 'prop-1',
        roomLabel: 'Master bedroom',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig-p',
        posterUrl: 'mem://orig-p',
        width: 900,
        height: 1200,
      );
      const staged = MarketingAsset(
        id: 'stg-p',
        propertyId: 'prop-1',
        roomLabel: 'Master bedroom',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        sourceAssetId: 'orig-p',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://stg-p',
        posterUrl: 'mem://stg-p',
      );
      final api = _FakeMarketingApi(initial: const [orig, staged]);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        assets: const [orig, staged],
        branding: const AgentBranding(agencyName: 'Harbour Homes'),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(workspace.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(portraitBytes),
            bytesFor: (_) async => portraitBytes,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      final viewerBox = tester.getSize(find.byType(BeforeAfterComparisonViewer));
      // Rendered comparison viewer must fit portrait 3:4 inside 800x600 without cropping to 4:3.
      expect(viewerBox.height, greaterThan(viewerBox.width));

      // Switch to Full view and verify InteractiveViewer canvas also fits portrait 3:4 cleanly.
      await tester.tap(find.text('Full'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final fullBox = tester.getSize(find.byType(InteractiveViewer));
      expect(fullBox.height, greaterThan(fullBox.width));
      expect(fullBox.width / fullBox.height, closeTo(0.75, 0.02));

      // Open Export drawer and verify bounded portrait preview (<= 280px height).
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final sheetPreview = tester.getSize(
        find.descendant(
          of: find.byType(MarketingWatermarkSheet),
          matching: find.byType(AspectRatio),
        ),
      );
      expect(sheetPreview.height, lessThanOrEqualTo(280.1));
      expect(sheetPreview.width / sheetPreview.height, closeTo(0.75, 0.02));
    },
  );

  testWidgets(
    'Duplicate HDR jumps to existing look and Stage AI shows Created badge and Regenerate style CTA',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFF9CA3AF)),
      ))!;
      const orig = MarketingAsset(
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig',
      );
      const hdr = MarketingAsset(
        id: 'enh-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ENHANCED',
        sourceAssetId: 'orig-1',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://enh',
      );
      const staged = MarketingAsset(
        id: 'stg-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        sourceAssetId: 'orig-1',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:02:00Z',
        url: 'mem://stg',
      );
      final api = _FakeMarketingApi(initial: const [orig, hdr, staged]);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        assets: const [orig, hdr, staged],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(workspace.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(bytes),
            bytesFor: (_) async => bytes,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Tapping Lighting when HDR already exists jumps to HDR without calling enhance API.
      await tester.tap(find.text('Lighting'));
      await tester.pumpAndSettle();
      expect(api.enhancedIds, isEmpty);
      expect(find.text('Showing existing HDR look'), findsOneWidget);
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);

      // Opening Stage AI shows Created badge on Modern condo and Regenerate style CTA.
      await tester.tap(find.text('Stage AI'));
      await tester.pumpAndSettle();
      expect(find.text('Created'), findsOneWidget);
      expect(
        find.widgetWithText(FilledButton, 'Regenerate style'),
        findsOneWidget,
      );

      // Switching to an uncreated style restores Declutter & stage CTA.
      await tester.tap(find.text('Japandi'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(FilledButton, 'Declutter & stage'),
        findsOneWidget,
      );

      // Switching back to Modern condo restores Regenerate style and allows staging.
      await tester.tap(
        find.descendant(
          of: find.byType(KiviloDrawer),
          matching: find.text('Modern condo'),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Regenerate style'));
      await tester.pumpAndSettle();
      expect(api.stagedCalls, [('orig-1', 'MODERN_CONDO', 'STANDARD')]);
    },
  );

  testWidgets(
    'Darkroom top bar supports Prev/Next on narrow 320px screens, Split/Full toggle, and hold-to-peek Original',
    (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final origBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFF9CA3AF)),
      ))!;
      final stagedBytes = (await tester.runAsync(
        () => _solidPng(400, 300, const Color(0xFFFDE68A)),
      ))!;
      final memMap = <String, Uint8List>{
        'mem://orig1': origBytes,
        'mem://stg1': stagedBytes,
        'mem://orig2': origBytes,
      };
      const assets = [
        MarketingAsset(
          id: 'orig-1',
          propertyId: 'prop-1',
          roomLabel: 'Master Bedroom Facing Marina Bay',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          sortOrder: 0,
          createdAt: '2026-12-02T00:00:00Z',
          url: 'mem://orig1',
        ),
        MarketingAsset(
          id: 'stg-1',
          propertyId: 'prop-1',
          roomLabel: 'Master Bedroom Facing Marina Bay',
          variant: 'STAGED',
          stagingStyle: 'MODERN_CONDO',
          sourceAssetId: 'orig-1',
          mimeType: 'image/jpeg',
          sortOrder: 0,
          createdAt: '2026-12-02T00:01:00Z',
          url: 'mem://stg1',
        ),
        MarketingAsset(
          id: 'orig-2',
          propertyId: 'prop-1',
          roomLabel: 'Kitchen',
          variant: 'ORIGINAL',
          mimeType: 'image/jpeg',
          sortOrder: 1,
          createdAt: '2026-12-02T00:02:00Z',
          url: 'mem://orig2',
        ),
      ];
      final api = _FakeMarketingApi(initial: assets);
      final workspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        assets: assets,
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: workspace,
            groups: buildStudioPhotoGroups(assets),
            initialIndex: 0,
            api: api,
            imageFor: (url) => MemoryImage(memMap[url]!),
            bytesFor: (url) async => memMap[url]!,
            onWorkspaceChanged: () async => workspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      expect(find.byTooltip('Previous shot'), findsOneWidget);
      expect(find.byTooltip('Next shot'), findsOneWidget);
      expect(find.text('Split'), findsOneWidget);
      expect(find.text('Full'), findsOneWidget);
      expect(find.text('Shot 1 of 2'), findsOneWidget);

      // Switch to Full view and verify hold-to-peek Original.
      await tester.tap(find.text('Full'));
      await tester.pumpAndSettle();
      expect(find.text('Hold to peek original'), findsOneWidget);
      expect(find.text('Virtually staged'), findsOneWidget);

      final center = tester.getCenter(find.byType(InteractiveViewer));
      final gesture = await tester.startGesture(center);
      await tester.pump(const Duration(milliseconds: 600));
      expect(find.text('Original (holding)'), findsOneWidget);
      expect(find.text('Hold to peek original'), findsNothing);
      final holdingImage = tester.widget<Image>(
        find.descendant(
          of: find.byType(InteractiveViewer),
          matching: find.byType(Image),
        ),
      );
      expect(
        (holdingImage.image as MemoryImage).bytes,
        equals(origBytes),
      );

      await gesture.up();
      await tester.pumpAndSettle();
      expect(find.text('Original (holding)'), findsNothing);
      expect(find.text('Hold to peek original'), findsOneWidget);
      expect(find.text('Virtually staged'), findsOneWidget);

      // Previous shot wraps around from Shot 1 to Shot 2, and Next wraps back.
      await tester.tap(find.byTooltip('Previous shot'));
      await tester.pumpAndSettle();
      expect(find.text('Shot 2 of 2'), findsOneWidget);
      expect(find.text('Kitchen'), findsOneWidget);

      await tester.tap(find.byTooltip('Next shot'));
      await tester.pumpAndSettle();
      expect(find.text('Shot 1 of 2'), findsOneWidget);
    },
  );

  testWidgets(
    'Multi-photo upload runs in chunks of 2, shows live progress, preserves order, and displays auto-detect hint',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final completers = List.generate(6, (_) => Completer<void>());
      final api = _FakeMarketingApi(
        uploadRoomResult: 'Living room',
        onUploadRequest: (idx) => completers[idx].future,
      );
      final picker = _FakePicker([
        for (var i = 0; i < 6; i++)
          XFile.fromData(bytes, name: 'photo_$i.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            picker: picker,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Choose photos'));
      await tester.pump();
      await tester.pump();

      // Chunk 1 starts 2 concurrent uploads while chunk 2+ wait.
      expect(api.maxConcurrentUploads, 2);
      expect(api.activeUploads, 2);
      expect(find.text('Uploading 1 of 6...'), findsOneWidget);

      // Complete 2nd upload in chunk 1 first to verify firstUploadedId still keeps index 0.
      completers[1].complete();
      await tester.pump();
      await tester.pump();
      expect(find.text('Uploading 2 of 6...'), findsOneWidget);

      completers[0].complete();
      await tester.pump();
      await tester.pump();
      expect(api.maxConcurrentUploads, 2);

      for (var i = 2; i < 6; i++) {
        completers[i].complete();
        await tester.pump();
        await tester.pump();
      }
      await tester.pumpAndSettle();

      expect(api.uploadRoomRequests, List.filled(6, marketingAutoRoomLabel));
      expect(find.byType(PhotoStudioEditorScreen), findsOneWidget);
      final openedEditor = tester.widget<PhotoStudioEditorScreen>(
        find.byType(PhotoStudioEditorScreen),
      );
      expect(
        openedEditor.groups[openedEditor.initialIndex].original.id,
        'up-0',
      );
      expect(
        find.text('Detected as Living room · Tap name to edit'),
        findsOneWidget,
      );

      // Dismissing the hint pill hides it cleanly.
      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();
      expect(
        find.text('Detected as Living room · Tap name to edit'),
        findsNothing,
      );
    },
  );

  testWidgets(
    'Auto-detect upload fallback shows Tap Room above hint when backend returns Room',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final bytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFF9CA3AF)),
      ))!;
      final api = _FakeMarketingApi(uploadRoomResult: 'Room');
      final picker = _FakePicker([
        XFile.fromData(bytes, name: 'photo_0.jpg', mimeType: 'image/jpeg'),
      ]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            picker: picker,
            imageProviderBuilder: (_) => MemoryImage(bytes),
            bytesLoader: (_) async => bytes,
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();

      await tester.tap(find.text('Add photos'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Choose photos'));
      await tester.pumpAndSettle();

      expect(find.byType(PhotoStudioEditorScreen), findsOneWidget);
      expect(
        find.text('Tap Room above to set the room name'),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'WatermarkOptions clean mode, composeAndShare, sheet Share + toggle, and batch Save all work cleanly',
    (tester) async {
      // 1. WatermarkOptions(includeBranding: false, isVirtuallyStaged: false) returns raw bytes.
      final rawBytes = (await tester.runAsync(
        () => _solidPng(640, 480, const Color(0xFFE5E7EB)),
      ))!;
      final passthrough = (await tester.runAsync(
        () => WatermarkExporter.compose(
          rawBytes,
          const WatermarkOptions(
            agentName: 'Rachel Tan',
            branding: AgentBranding(agencyName: 'Harbour Homes'),
            includeBranding: false,
            isVirtuallyStaged: false,
          ),
        ),
      ))!;
      expect(identical(passthrough, rawBytes), isTrue);

      // 2. WatermarkOptions(includeBranding: false, isVirtuallyStaged: true) omits branding
      //    while keeping the mandatory CEA Virtually staged pill.
      final stagedClean = (await tester.runAsync(
        () => WatermarkExporter.compose(
          rawBytes,
          const WatermarkOptions(
            agentName: 'Rachel Tan',
            branding: AgentBranding(agencyName: 'Harbour Homes'),
            placement: WatermarkPlacement.bottomLeft,
            includeBranding: false,
            isVirtuallyStaged: true,
          ),
        ),
      ))!;
      final decodedClean = img.decodeJpg(stagedClean)!;
      var bottomLeftDark = 0;
      for (var y = 400; y < 475; y++) {
        for (var x = 10; x < 180; x++) {
          final pixel = decodedClean.getPixel(x, y);
          if (pixel.r < 90 && pixel.g < 90 && pixel.b < 90) bottomLeftDark++;
        }
      }
      expect(bottomLeftDark, 0);
      var bottomRightDark = 0;
      for (var y = 400; y < 475; y++) {
        for (var x = 440; x < 630; x++) {
          final pixel = decodedClean.getPixel(x, y);
          if (pixel.r < 90 && pixel.g < 90 && pixel.b < 90) bottomRightDark++;
        }
      }
      expect(bottomRightDark, greaterThan(400));

      // 3. WatermarkExporter.composeAndShare delegates to PhotoSharer.
      Uint8List? sharedDirectly;
      String? sharedName;
      await tester.runAsync(
        () => WatermarkExporter.composeAndShare(
          photoBytes: rawBytes,
          options: const WatermarkOptions(
            includeBranding: false,
            isVirtuallyStaged: true,
          ),
          text: 'Living room',
          sharer: (bytes, {required name, text}) async {
            sharedDirectly = bytes;
            sharedName = name;
          },
        ),
      );
      expect(sharedDirectly, isNotNull);
      expect(sharedName, startsWith('Kivilo-Marketing-'));

      // 4. MarketingWatermarkSheet on narrow 320px screen: toggle off watermark & Share.
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final smallBytes = (await tester.runAsync(
        () => _solidPng(300, 400, const Color(0xFFFDE68A)),
      ))!;
      const stagedAsset = MarketingAsset(
        id: 'stg-sheet',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://stg',
        width: 900,
        height: 1200,
      );
      const origAsset = MarketingAsset(
        id: 'orig-kitchen',
        propertyId: 'prop-1',
        roomLabel: 'Kitchen',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-02T00:01:00Z',
        url: 'mem://orig',
        width: 400,
        height: 300,
      );

      WatermarkOptions? sharedOptions;
      Uint8List? sharedSheetBytes;
      final savedAll = <String>[];
      final recordedAllOptions = <WatermarkOptions>[];
      final batchGate = Completer<void>();
      var loaderCalls = 0;

      final api = _FakeMarketingApi(initial: const [stagedAsset, origAsset]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MarketingPhotosScreen(
            propertyId: 'prop-1',
            propertyAddress: '12 Marina Way #18-04',
            api: api,
            imageProviderBuilder: (_) => MemoryImage(smallBytes),
            bytesLoader: (url) async {
              loaderCalls++;
              if (loaderCalls == 2) {
                await batchGate.future;
              }
              return smallBytes;
            },
            watermarkComposer: (bytes, options) async {
              recordedAllOptions.add(options);
              return Uint8List.fromList([0xFF, 0xD8, 0xFF, ...bytes.take(8)]);
            },
            photoSaver: (bytes, {required name}) async {
              savedAll.add(name);
            },
            photoSharer: (bytes, {required name, text}) async {
              sharedSheetBytes = bytes;
              sharedOptions = recordedAllOptions.last;
            },
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
      });
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      // Batch Save all in studio summary bar shows live progress and saves clean copies.
      expect(find.text('Save all'), findsOneWidget);
      await tester.tap(find.text('Save all'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Saving 2/2...'), findsOneWidget);

      batchGate.complete();
      await tester.pumpAndSettle();
      expect(savedAll.length, 2);
      expect(recordedAllOptions.length, 2);
      expect(recordedAllOptions.every((o) => o.includeBranding == false), isTrue);
      expect(recordedAllOptions[0].isVirtuallyStaged, isTrue);
      expect(recordedAllOptions[1].isVirtuallyStaged, isFalse);
      expect(find.text('Saved 2 photos'), findsOneWidget);

      // Open editor -> Export drawer -> toggle off watermark -> Share.
      await tester.tap(find.text('Staged').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Export'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      expect(find.text('Include agency watermark'), findsOneWidget);
      expect(find.text('Watermark placement'), findsOneWidget);
      expect(find.text('Opacity'), findsOneWidget);

      await tester.ensureVisible(find.text('Include agency watermark'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Include agency watermark'));
      await tester.pumpAndSettle();
      expect(find.text('Watermark placement'), findsNothing);
      expect(find.text('Opacity'), findsNothing);
      expect(find.textContaining('Virtually staged'), findsWidgets);

      await tester.tap(find.widgetWithText(FilledButton, 'Share'));
      await tester.pumpAndSettle();
      expect(sharedSheetBytes, isNotNull);
      expect(sharedOptions?.includeBranding, isFalse);
      expect(sharedOptions?.isVirtuallyStaged, isTrue);
    },
  );

  testWidgets(
    'Confirm room quick-pick strip renames uncertain Room shots in 1 tap',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final smallBytes = (await tester.runAsync(
        () => _solidPng(120, 160, const Color(0xFF9CA3AF)),
      ))!;

      const roomAsset = MarketingAsset(
        id: 'orig-uncertain',
        propertyId: 'prop-1',
        roomLabel: 'Room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig-uncertain',
        width: 900,
        height: 1200,
        roomDetection: RoomDetection(
          label: 'Room',
          suggestedLabel: 'Bedroom',
          confidence: 'low',
          alternatives: ['Bedroom', 'Study', 'Living room'],
        ),
      );
      final api = _FakeMarketingApi(initial: const [roomAsset]);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: MarketingWorkspace(
              propertyId: 'prop-1',
              propertyAddress: '12 Marina Way #18-04',
              country: 'SG',
              stagingEnabled: true,
              assets: List.of(api.assets),
              stagingUsage: const StagingUsage(
                used: 0,
                limit: 60,
                remaining: 60,
                plan: 'PRO',
                isTrial: false,
                unlimited: true,
              ),
            ),
            groups: buildStudioPhotoGroups(api.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(smallBytes),
            bytesFor: (_) async => smallBytes,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Confirm room:'), findsOneWidget);
      expect(find.text('Bedroom'), findsOneWidget);
      expect(find.text('Study'), findsOneWidget);

      await tester.tap(find.text('Bedroom'));
      await tester.pumpAndSettle();

      expect(api.renamedCalls, [('orig-uncertain', 'Bedroom')]);
      expect(find.text('Bedroom'), findsOneWidget);
      expect(find.text('Confirm room:'), findsNothing);
    },
  );

  testWidgets(
    'Stage AI drawer warns on high-confidence room mismatch and switches in 1 tap',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final smallBytes = (await tester.runAsync(
        () => _solidPng(120, 160, const Color(0xFF9CA3AF)),
      ))!;

      const mislabeledAsset = MarketingAsset(
        id: 'orig-mismatch',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-02T00:00:00Z',
        url: 'mem://orig-mismatch',
        width: 900,
        height: 1200,
      );
      final api = _FakeMarketingApi(
        initial: const [mislabeledAsset],
        roomDetectionResult: const RoomDetection(
          label: 'Master bedroom',
          suggestedLabel: 'Master bedroom',
          confidence: 'high',
          alternatives: ['Master bedroom', 'Bedroom', 'Living room'],
          mismatch: true,
          currentLabel: 'Living room',
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: MarketingWorkspace(
              propertyId: 'prop-1',
              propertyAddress: '12 Marina Way #18-04',
              country: 'SG',
              stagingEnabled: true,
              assets: List.of(api.assets),
              stagingUsage: const StagingUsage(
                used: 0,
                limit: 60,
                remaining: 60,
                plan: 'PRO',
                isTrial: false,
                unlimited: true,
              ),
            ),
            groups: buildStudioPhotoGroups(api.assets),
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(smallBytes),
            bytesFor: (_) async => smallBytes,
            onWorkspaceChanged: () => api.marketingAssets('prop-1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Stage AI'));
      await tester.pumpAndSettle();

      expect(api.detectCalls, ['orig-mismatch']);
      expect(
        find.text('This looks like a Master bedroom (labeled Living room).'),
        findsOneWidget,
      );
      expect(find.text('Switch to Master bedroom'), findsOneWidget);

      await tester.tap(find.text('Switch to Master bedroom'));
      await tester.pumpAndSettle();

      expect(api.renamedCalls, [('orig-mismatch', 'Master bedroom')]);
      expect(find.text('Switch to Master bedroom'), findsNothing);
      expect(find.text('Master bedroom'), findsOneWidget);
    },
  );
}
