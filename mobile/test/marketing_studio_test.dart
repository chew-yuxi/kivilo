import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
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
  }) : assets = List<MarketingAsset>.from(initial ?? const []),
       super(attachAuth: false);

  final bool canOpenMarketing;
  final List<MarketingAsset> assets;
  final StudioOverview? overview;
  final List<String> enhancedIds = [];
  final List<(String, String, String)> stagedCalls = [];
  final List<(String, String?)> renamedCalls = [];
  final List<String> deletedIds = [];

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
      final saveButton = find.widgetWithText(FilledButton, 'Save to gallery');
      final iosSaveButton = find.widgetWithText(FilledButton, 'Save to Photos');
      await tester.tap(
        saveButton.evaluate().isNotEmpty ? saveButton : iosSaveButton,
      );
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
}
