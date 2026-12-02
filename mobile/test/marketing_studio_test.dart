import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/watermark_exporter.dart';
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
  _FakeMarketingApi({this.canOpenMarketing = true, List<MarketingAsset>? initial})
    : assets = List<MarketingAsset>.from(initial ?? const []),
      super(attachAuth: false);

  final bool canOpenMarketing;
  final List<MarketingAsset> assets;
  final List<String> enhancedIds = [];
  final List<(String, String)> stagedCalls = [];
  final List<String> deletedIds = [];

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
  }) async {
    stagedCalls.add((assetId, style));
    final created = MarketingAsset(
      id: 'stg-${assets.length + 1}',
      propertyId: propertyId,
      roomLabel: 'Living room',
      variant: 'STAGED',
      stagingStyle: style,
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
      expect(find.text('Living room'), findsWidgets);

      // Tap Enhance lighting (Free)
      await tester.ensureVisible(find.text('Enhance lighting (Free)'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Enhance lighting (Free)'));
      await tester.pumpAndSettle();
      expect(api.enhancedIds, ['orig-1']);

      // Before / After comparison viewer should now be visible
      expect(find.byType(BeforeAfterComparisonViewer), findsOneWidget);

      // Tap Declutter & stage -> opens drawer -> confirm staging
      await tester.ensureVisible(find.text('Declutter & stage'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Declutter & stage'));
      await tester.pumpAndSettle();
      expect(find.text('Staging style'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Declutter & stage'));
      await tester.pumpAndSettle();
      expect(api.stagedCalls, [('orig-1', 'MODERN_CONDO')]);

      // Open Export watermark drawer for the staged copy from the compare card
      await tester.ensureVisible(
        find.textContaining('Export watermark (Virtually staged)'),
      );
      await tester.pumpAndSettle();
      await tester.tap(
        find.textContaining('Export watermark (Virtually staged)'),
      );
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
}
