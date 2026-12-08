import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/renewal.dart';
import 'package:kivilo/screens/batch_staging_composer_screen.dart';
import 'package:kivilo/screens/batch_staging_review_screen.dart';
import 'package:kivilo/screens/capture_screen.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/photo_studio_editor_screen.dart';
import 'package:kivilo/screens/room_screen.dart';
import 'package:kivilo/screens/tenancy_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/services/photo_cache.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';

const _renderStore = String.fromEnvironment('RENDER_STORE_SHOTS');
const _scratchRoot =
    '/Users/liguro/.gemini/antigravity-cli/brain/b5756635-44b6-49d9-a001-46a884aecf9a/scratch';

ThemeData _withRoboto(ThemeData base) => base.copyWith(
  textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
  primaryTextTheme: base.primaryTextTheme.apply(fontFamily: 'Roboto'),
  appBarTheme: base.appBarTheme.copyWith(
    titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
  ),
  listTileTheme: base.listTileTheme.copyWith(
    titleTextStyle: base.listTileTheme.titleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
    subtitleTextStyle: base.listTileTheme.subtitleTextStyle?.copyWith(
      fontFamily: 'Roboto',
    ),
  ),
  chipTheme: base.chipTheme.copyWith(
    labelStyle: (base.chipTheme.labelStyle ?? const TextStyle()).copyWith(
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
);

Future<void> _loadFonts() async {
  final fontDir = Directory(
    '/Users/liguro/flutter/bin/cache/artifacts/material_fonts',
  );
  if (!fontDir.existsSync()) return;

  for (final family in [
    'Roboto',
    'Ahem',
    'FlutterTest',
    'CupertinoSystemText',
    'CupertinoSystemDisplay',
    '.SF Pro Text',
    '.SF Pro Display',
  ]) {
    final roboto = FontLoader(family);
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
  }

  final iconsFile = File('${fontDir.path}/MaterialIcons-Regular.otf');
  if (iconsFile.existsSync()) {
    final icons = FontLoader('MaterialIcons');
    final bytes = await iconsFile.readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(bytes)));
    await icons.load();
  }
}

Future<void> _seedPhotoCache(
  Directory photoDir,
  Map<String, String> filesByUrl,
) async {
  photoDir.createSync(recursive: true);
  for (final entry in filesByUrl.entries) {
    final src = File(entry.value);
    if (!src.existsSync()) {
      throw StateError('Missing sample image: ${entry.value}');
    }
    final key = sha256.convert(utf8.encode(PhotoCache.key(entry.key))).toString();
    await src.copy('${photoDir.path}/$key');
  }
}

Future<void> _capture(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String outDirPath,
  String filename, {
  double pixelRatio = 3,
}) async {
  await tester.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()!
            as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: pixelRatio);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    final outDir = Directory(outDirPath);
    outDir.createSync(recursive: true);
    final file = File('${outDir.path}/$filename');
    await file.writeAsBytes(data!.buffer.asUint8List());
  });
}

class _StoreRenderApi extends Api {
  _StoreRenderApi({this.roomDetail})
    : super(
        attachAuth: false,
        cache: ReadCache(),
        dio: Dio(BaseOptions(baseUrl: 'https://kivilo.test')),
      );

  final RoomDetail? roomDetail;

  @override
  Future<UserProfile> me() async {
    if (readingSavedCopy) throw StateError('empty');
    return const UserProfile(
      id: 'rachel',
      name: 'Rachel Tan',
      roles: ['AGENT'],
      country: 'SG',
      phone: '+65 9123 4567',
      email: 'rachel@harbourhomes.example',
      contexts: UserContexts(work: true, landlord: false, tenant: false),
    );
  }

  @override
  Future<AgencyIndex> agencies() async {
    if (readingSavedCopy) throw StateError('empty');
    return const AgencyIndex(
      agencies: [
        AgencySummary(
          id: 'agency-1',
          name: 'Harbour Homes',
          role: 'OWNER',
          memberCount: 4,
        ),
      ],
      invitations: [],
    );
  }

  @override
  Future<String?> workspacePreference() async => 'all';

  @override
  Future<void> saveWorkspacePreference(String? value) async {}

  @override
  Future<WorkspacePlan> plan() async => const WorkspacePlan(
    pro: true,
    activeProperties: 8,
    limit: 9999,
    unlimitedProperties: true,
    seats: 2,
  );

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return const HomeTasks(
      tasks: [
        HomeTask(
          id: 'draft-1',
          group: 'ACTION',
          kind: 'CONTINUE_INSPECTION',
          capacity: 'AGENT',
          propertyId: 'p1',
          property: '38 Cairnhill Rise #12-04',
          tenancyId: 't1',
          title: 'Continue the check-in',
          date: '2026-12-07T08:00:00Z',
          dateKind: 'STARTED',
          href: '/inspections/insp-1',
        ),
        HomeTask(
          id: 'rep-1',
          group: 'ACTION',
          kind: 'REVIEW_REPAIR',
          capacity: 'AGENT',
          propertyId: 'p2',
          property: 'Marina Way #28-02',
          tenancyId: 't2',
          title: 'Review aircon quote',
          date: '2026-12-06T09:30:00Z',
          dateKind: 'REPORTED',
          href: '/tenancies/t2',
        ),
      ],
      dueDiligence: true,
      dueDiligenceCounts: (needsYou: 1, waiting: 1, freeLeft: null),
    );
  }

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      PropertyWorkItem(
        id: 'p1',
        address: '38 Cairnhill Rise #12-04',
        state: 'ACTIVE',
        tenant: 'Claire Lim',
        landlord: 'Kelvin Lim',
        stage: 'CHECK_IN_AWAITING',
        stageLabel: 'Awaiting signatures',
        reports: 1,
        agencyName: 'Harbour Homes',
        leadAgentName: 'Rachel Tan',
        coverUrl: 'https://kivilo.test/staging/living-after.jpg',
        nextStep: '6 of 6 rooms reviewed',
      ),
      PropertyWorkItem(
        id: 'p2',
        address: 'Marina Way #28-02',
        state: 'ACTIVE',
        tenant: 'Nadia Rahman',
        landlord: 'Daniel Koh',
        stage: 'RUNNING',
        stageLabel: 'Tenancy running',
        reports: 1,
        agencyName: 'Harbour Homes',
        leadAgentName: 'Rachel Tan',
        attention: PropertyAttention(openRepairs: 2),
      ),
      PropertyWorkItem(
        id: 'p3',
        address: 'Martin Place #09-01',
        state: 'ACTIVE',
        tenant: '',
        landlord: 'David Tan',
        stage: 'READY_TO_LEASE',
        stageLabel: 'Ready to lease',
        reports: 0,
        agencyName: 'Harbour Homes',
        leadAgentName: 'Rachel Tan',
        coverUrl: 'https://kivilo.test/staging/bedroom-after.jpg',
        marketingPhotoCount: 8,
        listingPublished: true,
        listingViews: 24,
        listingEnquiries: 3,
      ),
    ];
  }

  @override
  Future<List<RenewalReminder>> renewalWork({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [];
  }

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async {
    if (readingSavedCopy) throw StateError('empty');
    return roomDetail!;
  }

  @override
  Future<TenancyDetail> tenancy(String tenancyId) async {
    if (readingSavedCopy) throw StateError('empty');
    return const TenancyDetail(
      id: 'tenancy-1',
      role: 'AGENT',
      agentMayAgreeCosts: true,
      canEditMinorRepairCap: true,
      canEditAgentAuthority: true,
      minorRepairCap: '200',
    );
  }

  @override
  Future<List<MaintenanceCaseSummary>> maintenanceCases(
    String tenancyId,
  ) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      MaintenanceCaseSummary(
        id: 'mc-1',
        title: 'Living room aircon servicing & leak check',
        description: 'Water dripping from fan coil unit during cooling.',
        category: 'AIRCON',
        priority: 'HIGH',
        status: 'SCHEDULED',
        repairAttempts: 1,
        asset: 'Mitsubishi Electric Starmex',
      ),
      MaintenanceCaseSummary(
        id: 'mc-2',
        title: 'Washer inlet hose replacement',
        description: 'Replaced cracked supply hose; tested spin cycle.',
        category: 'APPLIANCE',
        priority: 'NORMAL',
        status: 'RESOLVED',
        repairAttempts: 1,
        asset: 'Washer Dryer FV1409',
      ),
    ];
  }

  @override
  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async {
    if (readingSavedCopy) throw StateError('empty');
    return const [
      PropertyAssetSummary(
        id: 'asset-1',
        name: 'Mitsubishi Electric Starmex',
        category: 'AIRCON',
        repairVisitsLast365Days: 1,
        roomLabel: 'Living room',
        identifier: 'SN-MSZ-9921',
      ),
    ];
  }
}

void main() {
  if (_renderStore.isEmpty) {
    test('store_screenshots_render_test skips unless RENDER_STORE_SHOTS=1', () {
      expect(_renderStore, isEmpty);
    });
    return;
  }

  late Directory photoCacheDir;
  late Future<Directory> Function() originalPhotoDirectory;

  const urlMap = {
    'https://kivilo.test/staging/living-before.jpg':
        '../marketing/public/staging/living-before.jpg',
    'https://kivilo.test/staging/living-after.jpg':
        '../marketing/public/staging/living-after.jpg',
    'https://kivilo.test/staging/bedroom-before.jpg':
        '../marketing/public/staging/bedroom-before.jpg',
    'https://kivilo.test/staging/bedroom-after.jpg':
        '../marketing/public/staging/bedroom-after.jpg',
    'https://kivilo.test/staging/kitchen-after.jpg':
        '../marketing/public/staging/kitchen-after.jpg',
    'https://kivilo.test/staging/yard-after.jpg':
        '../marketing/public/staging/yard-after.jpg',
  };

  setUpAll(() async {
    await _loadFonts();
    originalPhotoDirectory = PhotoCache.directory;
    photoCacheDir = Directory.systemTemp.createTempSync('kivilo-store-light-');
    PhotoCache.directory = () async => photoCacheDir;
    await _seedPhotoCache(photoCacheDir, urlMap);

    FlutterSecureStorage.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.2',
      buildNumber: '32',
      buildSignature: '',
    );
    await KiviloAuth.instance.initialize();
  });

  tearDownAll(() async {
    PhotoCache.directory = originalPhotoDirectory;
    if (photoCacheDir.existsSync()) {
      photoCacheDir.deleteSync(recursive: true);
    }
  });

  testWidgets('render Light-mode Airbnb showcase raw screens (Android & iOS)', (
    tester,
  ) async {
    final bytesByUrl = <String, Uint8List>{
      for (final e in urlMap.entries) e.key: File(e.value).readAsBytesSync(),
    };

    Widget wrapLight(GlobalKey key, Widget home) => RepaintBoundary(
      key: key,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: _withRoboto(buildKiviloTheme()),
        builder: (context, child) => DefaultTextStyle.merge(
          style: const TextStyle(fontFamily: 'Roboto'),
          child: child!,
        ),
        home: home,
      ),
    );

    final assets = <MarketingAsset>[
      MarketingAsset(
        id: 'orig-living',
        propertyId: 'p1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-07T02:00:00Z',
        url: 'https://kivilo.test/staging/living-before.jpg',
        posterUrl: 'https://kivilo.test/staging/living-before.jpg',
        width: 1200,
        height: 900,
      ),
      MarketingAsset(
        id: 'stg-living',
        propertyId: 'p1',
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        sourceAssetId: 'orig-living',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-07T02:03:00Z',
        url: 'https://kivilo.test/staging/living-after.jpg',
        posterUrl: 'https://kivilo.test/staging/living-after.jpg',
        width: 1200,
        height: 900,
      ),
      MarketingAsset(
        id: 'orig-bed',
        propertyId: 'p1',
        roomLabel: 'Master bedroom',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-07T02:00:01Z',
        url: 'https://kivilo.test/staging/bedroom-before.jpg',
        posterUrl: 'https://kivilo.test/staging/bedroom-before.jpg',
        width: 1200,
        height: 900,
      ),
      MarketingAsset(
        id: 'stg-bed',
        propertyId: 'p1',
        roomLabel: 'Master bedroom',
        variant: 'STAGED',
        stagingStyle: 'JAPANDI',
        sourceAssetId: 'orig-bed',
        mimeType: 'image/jpeg',
        sortOrder: 1,
        createdAt: '2026-12-07T02:04:00Z',
        url: 'https://kivilo.test/staging/bedroom-after.jpg',
        posterUrl: 'https://kivilo.test/staging/bedroom-after.jpg',
        width: 1200,
        height: 900,
      ),
      MarketingAsset(
        id: 'orig-kitchen',
        propertyId: 'p1',
        roomLabel: 'Kitchen',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 2,
        createdAt: '2026-12-07T02:00:02Z',
        url: 'https://kivilo.test/staging/kitchen-after.jpg',
        posterUrl: 'https://kivilo.test/staging/kitchen-after.jpg',
        width: 1200,
        height: 900,
      ),
    ];

    final ws = MarketingWorkspace(
      propertyId: 'p1',
      propertyAddress: '38 Cairnhill Rise #12-04',
      country: 'SG',
      stagingEnabled: true,
      stagingUsage: const StagingUsage(
        used: 12,
        limit: 100,
        remaining: 88,
        plan: 'PRO',
      ),
      assets: assets,
      stagingJobs: const [],
      branding: const AgentBranding(
        agencyName: 'Harbour Homes',
        ceaRegistration: 'R012345A',
        phone: '+65 9123 4567',
      ),
    );
    final stagedGroups =
        buildStudioPhotoGroups(assets)
            .where((g) => g.variants.any((v) => v.isStaged))
            .toList();
    final composerSample = [
      StudioPhotoGroup(original: assets[2], variants: const []),
      StudioPhotoGroup(original: assets[4], variants: const []),
      StudioPhotoGroup(original: assets[0], variants: const []),
    ];
    final api = _StoreRenderApi();

    final targets = [
      (
        dir: '$_scratchRoot/store-raw-android',
        dpr: 3.0,
        size: const Size(1242, 2145),
        padding: const FakeViewPadding(top: 120, bottom: 24),
        scrollTenancy: true,
        tenancyStepBack: 0.0,
        offlineDrag: -105.0,
        offlineJump: null as double?,
      ),
      (
        dir: '$_scratchRoot/store-raw-ios',
        dpr: 3.0,
        size: const Size(1170, 2340),
        padding: const FakeViewPadding(top: 132, bottom: 48),
        scrollTenancy: true,
        tenancyStepBack: 0.0,
        offlineDrag: 0.0,
        offlineJump: 54.0 as double?,
      ),
      (
        dir: '$_scratchRoot/store-raw-ipad',
        dpr: 2.0,
        size: const Size(1668, 2224),
        padding: const FakeViewPadding(top: 72, bottom: 32),
        scrollTenancy: true,
        tenancyStepBack: 28.0,
        offlineDrag: 0.0,
        offlineJump: null as double?,
      ),
    ];

    addTearDown(tester.view.reset);

    for (final target in targets) {
      tester.view.devicePixelRatio = target.dpr;
      tester.view.physicalSize = target.size;
      tester.view.padding = target.padding;

      // 01. HomeScreen (Light mode)
      final homeKey = GlobalKey();
      await tester.pumpWidget(wrapLight(homeKey, HomeScreen(api: api)));
      await tester.runAsync(() async {
        for (final u in [
          'https://kivilo.test/staging/living-after.jpg',
          'https://kivilo.test/staging/bedroom-after.jpg',
        ]) {
          await precacheImage(
            ResizeImage.resizeIfNeeded(144, null, StoredNetworkImage(u)),
            homeKey.currentContext!,
          );
        }
        await Future<void>.delayed(const Duration(milliseconds: 60));
      });
      await tester.pumpAndSettle();
      await _capture(tester, homeKey, target.dir, '01-home-overview.png', pixelRatio: target.dpr);

      // 02. BatchStagingReviewScreen (real darkroom photo-editor canvas)
      final reviewKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          reviewKey,
          BatchStagingReviewScreen(
            propertyId: 'p1',
            workspace: ws,
            stagedGroups: stagedGroups,
            api: api,
            imageFor: (url) => MemoryImage(bytesByUrl[url]!),
          ),
        ),
      );
      await tester.runAsync(() async {
        for (final bytes in bytesByUrl.values) {
          await precacheImage(MemoryImage(bytes), reviewKey.currentContext!);
        }
        await Future<void>.delayed(const Duration(milliseconds: 60));
      });
      await tester.pumpAndSettle();
      await _capture(tester, reviewKey, target.dir, '02-virtual-staging.png', pixelRatio: target.dpr);

      // 03. BatchStagingComposerScreen (Light mode)
      final composerKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          composerKey,
          BatchStagingComposerScreen(
            propertyId: 'p1',
            workspace: ws,
            api: api,
            imageFor: (url) => MemoryImage(bytesByUrl[url]!),
            onUpgrade: () async {},
            initialGroups: composerSample,
          ),
        ),
      );
      await tester.runAsync(() async {
        for (final bytes in bytesByUrl.values) {
          await precacheImage(MemoryImage(bytes), composerKey.currentContext!);
        }
        await Future<void>.delayed(const Duration(milliseconds: 60));
      });
      await tester.pumpAndSettle();
      await _capture(tester, composerKey, target.dir, '03-batch-staging.png', pixelRatio: target.dpr);

      // 04. TenancyScreen (Light mode repairs & S$200 cap)
      final tenancyKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          tenancyKey,
          TenancyScreen(
            api: api,
            tenancy: const TenancySummary(
              id: 'tenancy-1',
              role: 'AGENT',
              propertyId: 'p2',
              property: 'Marina Way #28-02',
              postalCode: '018983',
              landlord: 'Daniel Koh',
              tenant: 'Nadia Rahman',
              startDate: '2025-03-01T00:00:00Z',
              endDate: '2027-02-28T00:00:00Z',
              maintenanceCases: 2,
              inspections: 1,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      if (target.scrollTenancy) {
        await tester.scrollUntilVisible(
          find.text('Minor repair cap'),
          32,
          scrollable: find.byType(Scrollable).first,
        );
        await Scrollable.ensureVisible(
          tester.element(find.text('Maintenance log')),
          alignment: 0.02,
        );
        if (target.tenancyStepBack > 0) {
          final pos = tester.state<ScrollableState>(
            find.byType(Scrollable).first,
          ).position;
          pos.jumpTo(
            (pos.pixels - target.tenancyStepBack).clamp(0.0, pos.maxScrollExtent),
          );
        }
        await tester.pumpAndSettle();
      }
      await _capture(tester, tenancyKey, target.dir, '04-tenant-repairs.png', pixelRatio: target.dpr);

      // 05. RoomScreen CHECK_OUT (Light mode)
      final roomOutApi = _StoreRenderApi(
        roomDetail: const RoomDetail(
          id: 'room-kitchen',
          name: 'Kitchen',
          status: 'REVIEW',
          items: [
            InventoryItem(
              id: 'o1',
              name: 'Fridge',
              category: 'APPLIANCE',
              condition: 'FAIR',
              quantity: 1,
              identifier: 'LG-GR-B257',
              notes: 'Minor dent near lower freezer corner',
              baselineKey: 'item:fridge-in',
            ),
            InventoryItem(
              id: 'o2',
              name: 'Induction hob & hood',
              category: 'APPLIANCE',
              condition: 'GOOD',
              quantity: 1,
              baselineKey: 'item:hob-in',
            ),
          ],
          captures: [
            EvidenceCapture(
              id: 'cap-out-1',
              kind: 'PHOTO',
              url: 'https://kivilo.test/staging/kitchen-after.jpg',
              note: 'Check-out close-up of kitchen cabinet & fridge',
            ),
          ],
          checkIn: CheckInReference(
            baselineId: 'check-in-1',
            conductedAt: '2025-03-01T03:00:00Z',
            lines: [
              CheckInLine(
                key: 'item:fridge-in',
                name: 'Fridge',
                condition: 'GOOD',
                quantity: 1,
                identifier: 'LG-GR-B257',
                notes: 'Exterior clean; freezer cooling properly',
              ),
              CheckInLine(
                key: 'item:hob-in',
                name: 'Induction hob & hood',
                condition: 'GOOD',
                quantity: 1,
              ),
            ],
            photos: [
              CheckInPhoto(
                id: 'in-p1',
                url: 'https://kivilo.test/staging/kitchen-after.jpg',
                caption: 'Check-in: Fridge exterior clean',
              ),
            ],
          ),
        ),
      );
      final roomOutKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          roomOutKey,
          RoomScreen(
            inspectionId: 'insp-2',
            roomId: 'room-kitchen',
            editable: true,
            property: '38 Cairnhill Rise #12-04',
            inspectionKind: 'CHECK_OUT',
            api: roomOutApi,
          ),
        ),
      );
      await tester.runAsync(() async {
        final provider = StoredNetworkImage(
          'https://kivilo.test/staging/kitchen-after.jpg',
        );
        await precacheImage(provider, roomOutKey.currentContext!);
        for (final w in [184, 240, 276, 360]) {
          await precacheImage(
            ResizeImage.resizeIfNeeded(w, null, provider),
            roomOutKey.currentContext!,
          );
        }
        await Future<void>.delayed(const Duration(milliseconds: 60));
      });
      await tester.pumpAndSettle();
      await _capture(tester, roomOutKey, target.dir, '05-signed-handovers.png', pixelRatio: target.dpr);

      // 06. CaptureScreen Offline queue (Light mode)
      final supportDir = Directory.systemTemp.createTempSync('kivilo-off-lt-');
      File('../marketing/public/staging/living-after.jpg').copySync(
        '${supportDir.path}/queued-living.jpg',
      );
      final queue = CaptureQueue(NativeDatabase.memory());
      await tester.runAsync(() async {
        await queue.enqueue(
          PendingCapturesCompanion.insert(
            ownerId: const Value('rachel'),
            clientId: const Value('cli-queued-1'),
            inspectionId: 'insp-1',
            roomId: 'room-basement',
            kind: 'PHOTO',
            awaitingMarkup: const Value(false),
            relativePath: 'queued-living.jpg',
            filename: 'queued-living.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 67047,
            note: const Value('Living room wide view after repaint'),
            lastError: const Value('Waiting for mobile signal'),
            createdAt: DateTime(2026, 12, 7, 10, 15),
          ),
        );
      });
      final offlineApi = _StoreRenderApi(
        roomDetail: const RoomDetail(
          id: 'room-basement',
          name: 'Basement Utility',
          status: 'CAPTURING',
          items: [],
          captures: [],
        ),
      )..offlineCopy = true;
      final offlineKey = GlobalKey();
      await tester.pumpWidget(
        wrapLight(
          offlineKey,
          CaptureScreen(
            inspectionId: 'insp-1',
            roomId: 'room-basement',
            api: offlineApi,
            queue: queue,
            ownerId: 'rachel',
            supportDirectory: () async => supportDir,
          ),
        ),
      );
      await tester.runAsync(() async {
        final fileProvider = FileImage(
          File('${supportDir.path}/queued-living.jpg'),
        );
        await precacheImage(fileProvider, offlineKey.currentContext!);
        for (final w in [320, 480]) {
          await precacheImage(
            ResizeImage.resizeIfNeeded(w, null, fileProvider),
            offlineKey.currentContext!,
          );
        }
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pump(const Duration(milliseconds: 350));
      final offScroll = find.byType(Scrollable);
      if (offScroll.evaluate().isNotEmpty) {
        if (target.offlineJump case final jump?) {
          tester.state<ScrollableState>(offScroll.first).position.jumpTo(jump);
        } else if (target.offlineDrag != 0.0) {
          await tester.drag(offScroll.first, Offset(0, target.offlineDrag));
        }
        await tester.pump(const Duration(milliseconds: 250));
      }
      await _capture(tester, offlineKey, target.dir, '06-offline-capture.png', pixelRatio: target.dpr);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(milliseconds: 50));
      await tester.runAsync(() => queue.close());
      if (supportDir.existsSync()) supportDir.deleteSync(recursive: true);
    }
  });
}
