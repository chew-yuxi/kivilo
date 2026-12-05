import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/screens/batch_staging_composer_screen.dart';
import 'package:kivilo/screens/batch_staging_review_screen.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/screens/photo_studio_editor_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

const _stage = String.fromEnvironment('RENDER_STAGE');
const _scratchDir =
    '/Users/liguro/.gemini/antigravity-cli/brain/178501b5-6802-4c41-9cfc-2a98dba1c513/scratch';

ThemeData _withRoboto(ThemeData base) {
  return base.copyWith(
    textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
    primaryTextTheme: base.primaryTextTheme.apply(fontFamily: 'Roboto'),
    appBarTheme: base.appBarTheme.copyWith(
      titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
        fontFamily: 'Roboto',
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: base.filledButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          (base.filledButtonTheme.style?.textStyle?.resolve({}) ??
                  const TextStyle())
              .copyWith(fontFamily: 'Roboto'),
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: base.outlinedButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          (base.outlinedButtonTheme.style?.textStyle?.resolve({}) ??
                  const TextStyle())
              .copyWith(fontFamily: 'Roboto'),
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: base.textButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          (base.textButtonTheme.style?.textStyle?.resolve({}) ??
                  const TextStyle())
              .copyWith(fontFamily: 'Roboto'),
        ),
      ),
    ),
    chipTheme: base.chipTheme.copyWith(
      labelStyle: (base.chipTheme.labelStyle ?? const TextStyle()).copyWith(
        fontFamily: 'Roboto',
      ),
    ),
  );
}

Future<void> _loadFonts() async {
  final fontDir = Directory(
    '/Users/liguro/flutter/bin/cache/artifacts/material_fonts',
  );
  if (!fontDir.existsSync()) return;

  final roboto = FontLoader('Roboto');
  for (final name in [
    'Roboto-Regular.ttf',
    'Roboto-Medium.ttf',
    'Roboto-Bold.ttf',
    'Roboto-Light.ttf',
  ]) {
    final file = File('${fontDir.path}/$name');
    if (file.existsSync()) {
      final bytes = await file.readAsBytes();
      roboto.addFont(Future.value(ByteData.sublistView(bytes)));
    }
  }
  await roboto.load();

  final iconsFile = File('${fontDir.path}/MaterialIcons-Regular.otf');
  if (iconsFile.existsSync()) {
    final icons = FontLoader('MaterialIcons');
    final bytes = await iconsFile.readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(bytes)));
    await icons.load();
  }
}

Future<Uint8List> _roomImage(Color top, Color bottom) async {
  const width = 400;
  const height = 300;
  final recorder = ui.PictureRecorder();
  final canvas = ui.Canvas(
    recorder,
    const Rect.fromLTWH(0, 0, 400, 300),
  );
  final paint = Paint()
    ..shader = ui.Gradient.linear(
      const Offset(0, 0),
      const Offset(0, 300),
      [top, bottom],
    );
  canvas.drawRect(const Rect.fromLTWH(0, 0, 400, 300), paint);
  canvas.drawRect(
    const Rect.fromLTWH(130, 40, 140, 140),
    Paint()..color = const Color(0x66FFFFFF),
  );
  final image = await recorder.endRecording().toImage(width, height);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  return data!.buffer.asUint8List();
}

Future<void> _capture(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String filename,
) async {
  await tester.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()!
            as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    final outDir = Directory(_scratchDir);
    outDir.createSync(recursive: true);
    final file = File('${outDir.path}/$filename');
    await file.writeAsBytes(data!.buffer.asUint8List());
  });
}

class _ScreenshotMarketingApi extends Api {
  _ScreenshotMarketingApi({
    required this.assets,
    this.stagingJobs = const [],
  }) : super(attachAuth: false);

  final List<MarketingAsset> assets;
  final List<MarketingStagingJob> stagingJobs;

  @override
  Future<UserProfile> me() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const UserProfile(id: 'agent-1', name: 'Rachel Tan', roles: ['AGENT']);
  }

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return MarketingWorkspace(
      propertyId: propertyId,
      propertyAddress: '12 Marina Way #18-04',
      country: 'SG',
      stagingEnabled: true,
      stagingUsage: const StagingUsage(
        used: 2,
        limit: 60,
        remaining: 58,
        plan: 'PRO',
      ),
      assets: assets,
      stagingJobs: stagingJobs,
      branding: const AgentBranding(
        agencyName: 'Harbour Homes',
        ceaRegistration: 'R012345A',
        phone: '+65 9123 4567',
      ),
    );
  }
}

void main() {
  if (_stage.isEmpty) {
    test('batch staging screenshot helper skips unless RENDER_STAGE is set', () {
      expect(_stage, isEmpty);
    });
    return;
  }

  setUpAll(() async {
    await _loadFonts();
  });

  testWidgets('render MarketingPhotosScreen ($_stage)', (tester) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688);
    addTearDown(tester.view.reset);

    final roomPalette = [
      ('Living room', const Color(0xFF475569), const Color(0xFF1E293B)),
      ('Master bedroom', const Color(0xFF6B7280), const Color(0xFF374151)),
      ('Bedroom', const Color(0xFF78716C), const Color(0xFF44403C)),
      ('Kitchen', const Color(0xFF64748B), const Color(0xFF334155)),
      ('Balcony', const Color(0xFF0284C7), const Color(0xFF0F172A)),
      ('Study', const Color(0xFF52525B), const Color(0xFF27272A)),
    ];

    final imagesByUrl = <String, Uint8List>{};
    final assets = <MarketingAsset>[];
    for (var i = 0; i < roomPalette.length; i++) {
      final (room, c1, c2) = roomPalette[i];
      final url = 'https://img.test/orig-$i.png';
      final bytes = (await tester.runAsync(() => _roomImage(c1, c2)))!;
      imagesByUrl[url] = bytes;
      assets.add(
        MarketingAsset(
          id: 'orig-$i',
          propertyId: 'prop-1',
          roomLabel: room,
          variant: 'ORIGINAL',
          mimeType: 'image/png',
          sortOrder: i,
          createdAt: '2026-12-05T02:00:00Z',
          url: url,
          posterUrl: url,
          width: 400,
          height: 300,
        ),
      );
      if (i == 0) {
        final stagedUrl = 'https://img.test/staged-0.png';
        imagesByUrl[stagedUrl] = (await tester.runAsync(
          () => _roomImage(const Color(0xFFBE185D), const Color(0xFF1F2937)),
        ))!;
        assets.add(
          MarketingAsset(
            id: 'staged-0',
            propertyId: 'prop-1',
            roomLabel: room,
            variant: 'STAGED',
            stagingStyle: 'MODERN_CONDO',
            sourceAssetId: 'orig-0',
            mimeType: 'image/png',
            sortOrder: 0,
            createdAt: '2026-12-05T02:02:00Z',
            url: stagedUrl,
            posterUrl: stagedUrl,
            width: 400,
            height: 300,
          ),
        );
      }
    }

    final jobs = _stage == 'after'
        ? const <MarketingStagingJob>[
            MarketingStagingJob(
              id: 'job-1',
              batchId: 'batch-live',
              sourceAssetId: 'orig-0',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'COMPLETED',
              resultAssetId: 'staged-0',
              createdAt: '2026-12-05T02:04:00Z',
              completedAt: '2026-12-05T02:04:15Z',
            ),
            MarketingStagingJob(
              id: 'job-2',
              batchId: 'batch-live',
              sourceAssetId: 'orig-1',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'PROCESSING',
              createdAt: '2026-12-05T02:04:01Z',
            ),
            MarketingStagingJob(
              id: 'job-3',
              batchId: 'batch-live',
              sourceAssetId: 'orig-2',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'QUEUED',
              createdAt: '2026-12-05T02:04:02Z',
            ),
            MarketingStagingJob(
              id: 'job-4',
              batchId: 'batch-live',
              sourceAssetId: 'orig-3',
              style: 'MODERN_CONDO',
              qualityTier: 'STANDARD',
              creditsCost: 1,
              status: 'FAILED',
              errorMessage: 'Window check failed. Credit refunded.',
              createdAt: '2026-12-05T02:04:03Z',
              completedAt: '2026-12-05T02:04:18Z',
            ),
          ]
        : const <MarketingStagingJob>[];

    final api = _ScreenshotMarketingApi(assets: assets, stagingJobs: jobs);

    for (final (modeName, theme) in [
      ('dark', _withRoboto(buildKiviloDarkTheme())),
      ('light', _withRoboto(buildKiviloTheme())),
    ]) {
      final key = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: key,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: theme,
            home: MarketingPhotosScreen(
              propertyId: 'prop-1',
              propertyAddress: '12 Marina Way #18-04',
              api: api,
              imageProviderBuilder: (url) => MemoryImage(imagesByUrl[url]!),
              bytesLoader: (url) async => imagesByUrl[url]!,
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.runAsync(() async {
        for (final url in imagesByUrl.keys) {
          final ctx = key.currentContext;
          if (ctx != null) {
            await precacheImage(MemoryImage(imagesByUrl[url]!), ctx);
          }
        }
        await Future<void>.delayed(const Duration(milliseconds: 80));
      });
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      await _capture(tester, key, '$_stage-$modeName.png');

      if (_stage == 'after' && modeName == 'dark') {
        await tester.tap(find.text('Stage photos'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 450));
        await _capture(tester, key, 'after-batch-tray-dark.png');
        await tester.tap(find.text('Cancel'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 350));
      }
    }

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  if (_stage == 'v2') {
    testWidgets('render Drop & Go composer, review, and banner (v2)', (tester) async {
      tester.view.devicePixelRatio = 2;
      tester.view.physicalSize = const Size(780, 1688);
      addTearDown(tester.view.reset);

      final roomPalette = [
        ('Living room', const Color(0xFF475569), const Color(0xFF1E293B)),
        ('Master bedroom', const Color(0xFF6B7280), const Color(0xFF374151)),
        ('Bedroom', const Color(0xFF78716C), const Color(0xFF44403C)),
        ('Kitchen', const Color(0xFF64748B), const Color(0xFF334155)),
        ('Balcony', const Color(0xFF0284C7), const Color(0xFF0F172A)),
        ('Study', const Color(0xFF52525B), const Color(0xFF27272A)),
      ];

      final imagesByUrl = <String, Uint8List>{};
      final assets = <MarketingAsset>[];
      for (var i = 0; i < roomPalette.length; i++) {
        final (room, c1, c2) = roomPalette[i];
        final origUrl = 'https://img.test/v2-orig-$i.png';
        imagesByUrl[origUrl] = (await tester.runAsync(() => _roomImage(c1, c2)))!;
        assets.add(
          MarketingAsset(
            id: 'orig-$i',
            propertyId: 'prop-1',
            roomLabel: room,
            variant: 'ORIGINAL',
            mimeType: 'image/png',
            sortOrder: i,
            createdAt: '2026-12-05T02:00:00Z',
            url: origUrl,
            posterUrl: origUrl,
            width: 400,
            height: 300,
          ),
        );
      }

      for (final (idx, style) in [
        (0, 'MODERN_CONDO'),
        (1, 'JAPANDI'),
        (4, 'DAY_TO_DUSK'),
      ]) {
        final room = roomPalette[idx].$1;
        final stgUrl = 'https://img.test/v2-stg-$idx.png';
        imagesByUrl[stgUrl] = (await tester.runAsync(
          () => _roomImage(const Color(0xFFBE185D), const Color(0xFF1E293B)),
        ))!;
        assets.add(
          MarketingAsset(
            id: 'stg-$idx',
            propertyId: 'prop-1',
            roomLabel: room,
            variant: 'STAGED',
            stagingStyle: style,
            sourceAssetId: 'orig-$idx',
            mimeType: 'image/png',
            sortOrder: idx,
            createdAt: '2026-12-05T02:05:00Z',
            url: stgUrl,
            posterUrl: stgUrl,
            width: 400,
            height: 300,
          ),
        );
      }

      const doneJobs = <MarketingStagingJob>[
        MarketingStagingJob(
          id: 'vj-1',
          batchId: 'vbatch-1',
          sourceAssetId: 'orig-0',
          style: 'MODERN_CONDO',
          qualityTier: 'STANDARD',
          creditsCost: 1,
          status: 'COMPLETED',
          resultAssetId: 'stg-0',
          createdAt: '2026-12-05T02:04:00Z',
          completedAt: '2026-12-05T02:05:00Z',
        ),
        MarketingStagingJob(
          id: 'vj-2',
          batchId: 'vbatch-1',
          sourceAssetId: 'orig-1',
          style: 'JAPANDI',
          qualityTier: 'STANDARD',
          creditsCost: 1,
          status: 'COMPLETED',
          resultAssetId: 'stg-1',
          createdAt: '2026-12-05T02:04:01Z',
          completedAt: '2026-12-05T02:05:05Z',
        ),
        MarketingStagingJob(
          id: 'vj-3',
          batchId: 'vbatch-1',
          sourceAssetId: 'orig-4',
          style: 'DAY_TO_DUSK',
          qualityTier: 'STANDARD',
          creditsCost: 1,
          status: 'COMPLETED',
          resultAssetId: 'stg-4',
          createdAt: '2026-12-05T02:04:02Z',
          completedAt: '2026-12-05T02:05:10Z',
        ),
        MarketingStagingJob(
          id: 'vj-4',
          batchId: 'vbatch-1',
          sourceAssetId: 'orig-3',
          style: 'MODERN_CONDO',
          qualityTier: 'STANDARD',
          creditsCost: 1,
          status: 'FAILED',
          errorMessage: 'Window check failed. Credit refunded.',
          createdAt: '2026-12-05T02:04:03Z',
          completedAt: '2026-12-05T02:05:15Z',
        ),
      ];

      final api = _ScreenshotMarketingApi(assets: assets, stagingJobs: doneJobs);
      final ws = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: const StagingUsage(
          used: 12,
          limit: 60,
          remaining: 48,
          plan: 'PRO',
        ),
        assets: assets,
        stagingJobs: doneJobs,
        branding: const AgentBranding(
          agencyName: 'Harbour Homes',
          ceaRegistration: 'R012345A',
          phone: '+65 9123 4567',
        ),
      );
      final groups = buildStudioPhotoGroups(assets);
      final stagedGroups =
          groups.where((g) => g.variants.any((v) => v.isStaged)).toList();

      for (final (modeName, theme) in [
        ('dark', _withRoboto(buildKiviloDarkTheme())),
        ('light', _withRoboto(buildKiviloTheme())),
      ]) {
        final key = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: theme,
              home: BatchStagingComposerScreen(
                propertyId: 'prop-1',
                workspace: ws,
                api: api,
                imageFor: (url) => MemoryImage(imagesByUrl[url]!),
                onUpgrade: () async {},
                initialGroups: groups,
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.runAsync(() async {
          for (final url in imagesByUrl.keys) {
            final ctx = key.currentContext;
            if (ctx != null) {
              await precacheImage(MemoryImage(imagesByUrl[url]!), ctx);
            }
          }
          await Future<void>.delayed(const Duration(milliseconds: 60));
        });
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
        await _capture(tester, key, 'v2-composer-$modeName.png');
      }

      for (final (modeName, theme) in [
        ('dark', _withRoboto(buildKiviloDarkTheme())),
        ('light', _withRoboto(buildKiviloTheme())),
      ]) {
        final key = GlobalKey();
        await tester.pumpWidget(
          RepaintBoundary(
            key: key,
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: theme,
              home: BatchStagingReviewScreen(
                propertyId: 'prop-1',
                workspace: ws,
                stagedGroups: stagedGroups,
                api: api,
                imageFor: (url) => MemoryImage(imagesByUrl[url]!),
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
        await _capture(tester, key, 'v2-review-$modeName.png');
      }

      final bannerKey = GlobalKey();
      await tester.pumpWidget(
        RepaintBoundary(
          key: bannerKey,
          child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: _withRoboto(buildKiviloDarkTheme()),
            home: MarketingPhotosScreen(
              propertyId: 'prop-1',
              propertyAddress: '12 Marina Way #18-04',
              api: api,
              imageProviderBuilder: (url) => MemoryImage(imagesByUrl[url]!),
              bytesLoader: (url) async => imagesByUrl[url]!,
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 60));
      });
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      await _capture(tester, bannerKey, 'v2-banner-dark.png');
    });
  }
}
