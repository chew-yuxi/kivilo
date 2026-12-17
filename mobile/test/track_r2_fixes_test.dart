import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/floor_plan.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/screens/batch_staging_review_screen.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/move_out_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/screens/new_tenancy_screen.dart';
import 'package:kivilo/screens/photo_studio_editor_screen.dart';
import 'package:kivilo/screens/renewal_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/screens/supporting_documents_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/lidar_scanner.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/store_billing.dart';
import 'package:kivilo/services/supporting_document_photos.dart';
import 'package:kivilo/ui/kivilo_guides.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/marketing_walkthrough_drawer.dart';
import 'package:kivilo/widgets/floor_plan_map.dart';

// 1x1 transparent PNG bytes for instant hermetic image rendering.
final _pngBytes = Uint8List.fromList(const [
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
  0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
]);

class _FakeBilling extends ChangeNotifier implements StoreBilling {
  _FakeBilling({
    this.provider = 'apple',
    this.storeName = 'App Store',
    this.defaultStatus,
  });

  @override
  final String provider;
  @override
  final String storeName;
  final StoreBillingStatus? defaultStatus;
  final List<String> requestedWorkspaces = [];

  @override
  bool get busy => false;
  @override
  String? get errorMessage => null;
  @override
  String? get message => null;
  @override
  Stream<void> get planChanges => const Stream<void>.empty();

  @override
  Future<StoreBillingStatus> status(String agencyId) async {
    requestedWorkspaces.add(agencyId);
    return defaultStatus ??
        const StoreBillingStatus(
          products: [
            StorePlanProduct(
              productId: 'kivilo_pro_monthly',
              seats: 1,
            ),
          ],
          canPurchase: true,
          canManageBilling: true,
          seats: 1,
          seatsNeeded: 1,
          activeProperties: 2,
          limit: 2,
          pro: false,
        );
  }

  @override
  Future<List<ProductDetails>> products(List<StorePlanProduct> catalog) async =>
      [
        for (final item in catalog)
          ProductDetails(
            id: item.productId,
            title: 'Kivilo Pro',
            description: 'Unlimited active properties',
            price: 'SGD 39.00',
            rawPrice: 39.0,
            currencyCode: 'SGD',
          ),
      ];

  @override
  Future<void> purchase({
    required String agencyId,
    required ProductDetails product,
  }) async {}

  @override
  Future<void> restore({bool quiet = false}) async {}
}

class _MemoryReadCache extends ReadCache {
  final Map<String, Object?> _store = {};

  @override
  String? get ownerId => 'agent-1';

  @override
  Future<Object?> readForOwner(String ownerId, String key) async =>
      _store['$ownerId:$key'];

  @override
  Future<bool> writeForOwner(String ownerId, String key, Object? value) async {
    _store['$ownerId:$key'] = value;
    return true;
  }

  @override
  Future<void> deleteForOwner(String ownerId, String key) async {
    _store.remove('$ownerId:$key');
  }
}

class _FakeR2Api extends Api {
  _FakeR2Api({
    this.workspacePref,
  }) : super(attachAuth: false, cache: _MemoryReadCache());

  final String? workspacePref;

  @override
  String? get currentOwnerId => 'agent-1';

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'agent-1',
    name: 'Alex Tan',
    roles: ['AGENT'],
    contexts: UserContexts(work: true, landlord: false, tenant: false),
    country: 'SG',
  );

  @override
  Future<AgencyIndex> agencies() async => const AgencyIndex(
    agencies: [
      AgencySummary(
        id: 'agency-1',
        name: 'Harbour Team',
        role: 'OWNER',
        memberCount: 2,
      ),
    ],
    invitations: [],
  );

  @override
  Future<String?> workspacePreference() async => workspacePref;

  @override
  Future<void> saveWorkspacePreference(String? value) async {}

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async => const StudioOverview(
    stagingEnabled: true,
    stagingUsage: StagingUsage(
      used: 3,
      limit: 3,
      remaining: 0,
      plan: 'FREE',
      isTrial: true,
    ),
    origin: 'https://my.kivilo.app',
    properties: [],
  );

  @override
  Future<Map<String, dynamic>> createOngoingTenancy(
    String propertyId,
    Map<String, dynamic> data,
  ) async => throw ApiFailure(t.errorPlanLimit, 403, code: 'plan_limit');

  @override
  Future<Map<String, dynamic>> renewal(String tenancyId) async => {
    'property': '12 Marina Way #18-04',
    'agencyId': 'agency-1',
    'tenant': 'Tenant Lim',
    'landlord': 'Owner Ng',
    'endDate': '2026-12-31',
    'monthlyRent': '3800',
    'deposit': '3800',
    'minorRepairCap': '200',
    'currency': 'SGD',
    'rooms': ['Living room'],
    'collaborators': const <Map<String, dynamic>>[],
  };

  @override
  Future<String> createRenewal(
    String tenancyId,
    Map<String, dynamic> data,
  ) async => throw ApiFailure(t.errorPlanLimit, 403, code: 'plan_limit');

  @override
  Future<List<Map<String, dynamic>>> moveOutTargets(String? agencyId) async => [
    {
      'id': 'ten-1',
      'address': '12 Marina Way #18-04',
      'tenant': 'Tenant Lim',
      'end': '2026-12-31',
      'baselineId': 'insp-1',
    },
  ];

  @override
  Future<String> startCheckOut(String baselineId) async =>
      throw ApiFailure(t.errorPlanLimit, 403, code: 'plan_limit');

  @override
  Future<SupportingDocuments> supportingDocuments(
    String tenancyId, {
    String? ownerId,
  }) async => const SupportingDocuments(
    tenancyId: 'ten-1',
    propertyLabel: '12 Marina Way #18-04',
    tenantName: 'Tenant Lim',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    role: 'AGENT',
    currency: 'SGD',
    canRequest: true,
    canUpload: true,
    agreement: TenancyAgreement(
      requestId: 'req-1',
      currentFileId: null,
      canUpload: true,
      canReview: false,
      termsMatchCurrentFile: false,
      files: [],
    ),
    priorConditionReport: PriorConditionReportSlot(
      requestId: null,
      canUpload: true,
      files: [],
    ),
    requests: [],
  );

  @override
  Future<List<PropertyFloorPlan>> uploadFloorPlanBytes(
    String propertyId, {
    required String clientId,
    required String label,
    required String mimeType,
    required Uint8List bytes,
    String source = 'UPLOAD',
    double? areaSqm,
    List<Map<String, dynamic>>? pins,
  }) async => throw ApiFailure(
    t.errorStorageQuota,
    403,
    code: 'storage_quota_exceeded',
  );
}

class _StubPhotos extends SupportingDocumentPhotos {
  _StubPhotos(Api api) : super(api: api, tenancyId: 'ten-1');
  @override
  Future<void> recover() async {}
  @override
  Future<Map<String, List<PendingCapture>>> pending(
    Iterable<String> ids,
  ) async => {};
  @override
  Future<bool?> add(String requestId, ImageSource source) async => true;
}

class _FakeLidarScanner extends LidarScanner {
  const _FakeLidarScanner(this.imagePath);
  final String imagePath;

  @override
  Future<bool> isSupported() async => true;

  @override
  Future<LidarScanResult?> scanRoom() async => LidarScanResult(
    imagePath: imagePath,
    width: 100,
    height: 100,
    label: 'Level 1',
    areaSqm: 85,
  );
}

void main() {
  group('P0-1 BillingScreen edge cases and initialWorkspace', () {
    testWidgets(
      'handles airwallex, cross-platform store, active Pro with null provider, initialWorkspace, and 320px at 2.0x scale',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(320, 640);
        addTearDown(tester.view.reset);

        final api = _FakeR2Api();

        // 1. Airwallex displays website notice + renders cleanly at 320px / 2.0x text scale.
        final airwallexBilling = _FakeBilling(
          provider: 'apple',
          storeName: 'App Store',
          defaultStatus: const StoreBillingStatus(
            products: [],
            canPurchase: false,
            canManageBilling: true,
            seats: 1,
            seatsNeeded: 1,
            activeProperties: 4,
            limit: 0,
            pro: true,
            provider: 'airwallex',
          ),
        );
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: const TextScaler.linear(2.0)),
              child: child!,
            ),
            home: BillingScreen(api: api, billing: airwallexBilling),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        expect(find.text(t.thisPlanWasPurchasedOnTheKivilo), findsOneWidget);
        expect(find.text('Pro plan'), findsNothing);

        // 2. Cross-platform Apple subscription viewed on Google Play shows neutral notice.
        final crossPlatformBilling = _FakeBilling(
          provider: 'google_play',
          storeName: 'Google Play',
          defaultStatus: const StoreBillingStatus(
            products: [],
            canPurchase: false,
            canManageBilling: true,
            seats: 1,
            seatsNeeded: 1,
            activeProperties: 4,
            limit: 0,
            pro: true,
            provider: 'apple',
          ),
        );
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: BillingScreen(
              key: const ValueKey('cross-platform'),
              api: api,
              billing: crossPlatformBilling,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          find.text('This subscription is managed in the App Store.'),
          findsOneWidget,
        );
        expect(find.text('Manage in Google Play'), findsNothing);

        // 3. Active Pro user with null provider never sees storePlanUnavailable.
        final compProBilling = _FakeBilling(
          provider: 'apple',
          storeName: 'App Store',
          defaultStatus: const StoreBillingStatus(
            products: [],
            canPurchase: false,
            canManageBilling: true,
            seats: 1,
            seatsNeeded: 1,
            activeProperties: 4,
            limit: 0,
            pro: true,
            provider: null,
          ),
        );
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: BillingScreen(
              key: const ValueKey('comp-pro'),
              api: api,
              billing: compProBilling,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.textContaining('not available for this plan yet'), findsNothing);

        // 4. initialWorkspace selects the target team immediately.
        final teamBilling = _FakeBilling();
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: BillingScreen(
              key: const ValueKey('init-ws'),
              api: api,
              billing: teamBilling,
              initialWorkspace: 'agency-1',
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(teamBilling.requestedWorkspaces, ['agency-1']);
        expect(find.text('Harbour Team'), findsOneWidget);
      },
    );
  });

  group('P0-2 & P0-3 Store submission metadata', () {
    test('store listings and Apple review notes are accurate and clean', () {
      final playJson =
          jsonDecode(
                File('store/submission/play-listing-en-US.json').readAsStringSync(),
              )
              as Map<String, dynamic>;
      final playDesc = playJson['fullDescription'] as String;
      expect(playDesc, isNot(contains('iPhone')));
      expect(playDesc, contains('compatible floor plan scans'));
      expect(playDesc, contains('OPTIONAL PRO SUBSCRIPTION'));
      expect(playDesc, contains('3 verified listing copy drafts per day'));

      final gbJson =
          jsonDecode(
                File('store/submission/apple-listing-en-GB.json').readAsStringSync(),
              )
              as Map<String, dynamic>;
      expect(gbJson['name'], 'Kivilo');
      final gbDesc = gbJson['description'] as String;
      expect(gbDesc, contains('cancelled'));
      expect(gbDesc, isNot(contains('canceled')));
      expect(gbDesc, contains('3 verified listing copy drafts per day'));

      final usJson =
          jsonDecode(
                File('store/submission/apple-listing-en-US.json').readAsStringSync(),
              )
              as Map<String, dynamic>;
      final usDesc = usJson['description'] as String;
      expect(usDesc, contains('3 verified listing copy drafts per day'));

      final reviewNotes = File(
        'store/submission/apple-review-notes.txt',
      ).readAsStringSync();
      expect(reviewNotes, contains('kivilo_pro_monthly'));
      expect(reviewNotes, contains('2 active properties'));
      expect(reviewNotes, contains('3 free virtual staging credits'));
      expect(reviewNotes, isNot(contains('20 team')));
      expect(reviewNotes, isNot(contains('1\u201320')));
      expect(reviewNotes, isNot(contains('1-20')));
      expect(reviewNotes, isNot(contains('25 active properties')));

      for (final text in [playDesc, gbDesc, usDesc, reviewNotes]) {
        expect(text, isNot(contains('\u2014')));
        expect(text, isNot(contains('\u2013')));
        expect(text, isNot(contains('--')));
        expect(text, isNot(contains('\u00B7')));
      }
    });
  });

  group('P1-2 Paywalls & workspace-scoped BillingScreen', () {
    testWidgets(
      'MoveOutScreen offers Upgrade to Pro on plan_limit and opens BillingScreen on agency workspace',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        final api = _FakeR2Api();
        final billing = _FakeBilling();
        final queue = CaptureQueue(NativeDatabase.memory());
        addTearDown(() async => queue.close());
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: MoveOutScreen(
              api: api,
              billing: billing,
              country: 'SG',
              agency: const AgencySummary(
                id: 'agency-1',
                name: 'Harbour Team',
                role: 'OWNER',
                memberCount: 2,
              ),
              cache: _MemoryReadCache(),
              queue: queue,
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Pick existing tenancy so _begin calls api.startCheckOut -> plan_limit.
        await tester.tap(find.text('New address'));
        await tester.pumpAndSettle();
        await tester.tap(find.textContaining('12 Marina Way').last);
        await tester.pumpAndSettle();
        await tester.tap(find.text('Start walkthrough'));
        await tester.pumpAndSettle();

        expect(find.text(t.errorPlanLimit), findsOneWidget);
        final upgrade = find.widgetWithText(FilledButton, 'Upgrade to Pro');
        expect(upgrade, findsOneWidget);
        await tester.ensureVisible(upgrade);
        await tester.tap(upgrade);
        await tester.pumpAndSettle();

        expect(find.byType(BillingScreen), findsOneWidget);
        expect(billing.requestedWorkspaces, ['agency-1']);
      },
    );

    testWidgets(
      'FloorPlanMapWidget offers Upgrade to Pro on storage_quota_exceeded',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        final tempDir = Directory.systemTemp.createTempSync('kivilo-fp-test-');
        addTearDown(() => tempDir.deleteSync(recursive: true));
        final imgFile = File('${tempDir.path}/scan.png')
          ..writeAsBytesSync(_pngBytes);

        final api = _FakeR2Api();
        final billing = _FakeBilling();
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: Scaffold(
              body: SingleChildScrollView(
                child: FloorPlanMapWidget(
                  propertyId: 'prop-1',
                  floorPlans: const [],
                  canEdit: true,
                  api: api,
                  billing: billing,
                  lidarScanner: _FakeLidarScanner(imgFile.path),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text(t.scanRoomWithLidar));
        for (
          var i = 0;
          i < 10 && find.text(t.errorStorageQuota).evaluate().isEmpty;
          i++
        ) {
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 20)),
          );
          await tester.pump(const Duration(milliseconds: 20));
        }
        await tester.pumpAndSettle();

        expect(find.text(t.errorStorageQuota), findsOneWidget);
        final upgrade = find.widgetWithText(FilledButton, 'Upgrade to Pro');
        expect(upgrade, findsOneWidget);
        await tester.tap(upgrade);
        await tester.pumpAndSettle();
        expect(find.byType(BillingScreen), findsOneWidget);
      },
    );

    testWidgets(
      'SupportingDocumentsScreen offers Upgrade to Pro on storage_quota_exceeded',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        final api = _FakeR2Api();
        final billing = _FakeBilling();
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: SupportingDocumentsScreen(
              tenancyId: 'ten-1',
              api: api,
              billing: billing,
              photos: _StubPhotos(api),
              pickFile: () async => throw ApiFailure(
                t.errorStorageQuota,
                403,
                code: 'storage_quota_exceeded',
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text(t.uploadAgreementFile));
        await tester.pumpAndSettle();

        expect(find.text(t.errorStorageQuota), findsOneWidget);
        final upgrade = find.widgetWithText(FilledButton, 'Upgrade to Pro');
        expect(upgrade, findsOneWidget);
        await tester.tap(upgrade);
        await tester.pumpAndSettle();
        expect(find.byType(BillingScreen), findsOneWidget);
      },
    );

    testWidgets(
      'NewTenancyScreen, RenewalScreen, and StudioScreen forward team initialWorkspace to BillingScreen',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        final api = _FakeR2Api(workspacePref: 'agency-1');
        final billing = _FakeBilling();

        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: NewTenancyScreen(
              api: api,
              billing: billing,
              agencyId: 'agency-1',
              propertyId: 'prop-1',
              address: '12 Marina Way #18-04',
              currency: 'SGD',
              defaultLandlordName: 'Owner Ng',
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.enterText(
          find.byWidgetPredicate(
            (w) => w is TextField && w.decoration?.labelText == t.newTenantName,
          ),
          'Tenant Lim',
        );
        final addBtn = find.widgetWithText(FilledButton, 'Add ongoing tenancy');
        await tester.scrollUntilVisible(
          addBtn,
          300,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.tap(addBtn);
        await tester.pumpAndSettle();
        final up1 = find.widgetWithText(FilledButton, 'Upgrade to Pro');
        await tester.ensureVisible(up1);
        await tester.pumpAndSettle();
        await tester.tap(up1);
        await tester.pumpAndSettle();
        expect(billing.requestedWorkspaces.last, 'agency-1');

        billing.requestedWorkspaces.clear();
        await tester.pumpWidget(
          MaterialApp(
            key: const ValueKey('renewal-ws'),
            theme: buildKiviloTheme(),
            home: RenewalScreen(
              tenancyId: 'ten-1',
              api: api,
              billing: billing,
            ),
          ),
        );
        await tester.pumpAndSettle();
        final renewBtn = find.widgetWithText(FilledButton, t.createRenewal);
        await tester.scrollUntilVisible(
          renewBtn,
          300,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.tap(renewBtn);
        await tester.pumpAndSettle();
        final up2 = find.widgetWithText(FilledButton, 'Upgrade to Pro');
        await tester.ensureVisible(up2);
        await tester.pumpAndSettle();
        await tester.tap(up2);
        await tester.pumpAndSettle();
        expect(billing.requestedWorkspaces.last, 'agency-1');

        billing.requestedWorkspaces.clear();
        await tester.pumpWidget(
          MaterialApp(
            key: const ValueKey('studio-ws'),
            theme: buildKiviloTheme(),
            home: StudioScreen(
              api: api,
              billing: billing,
              autoShowWalkthrough: false,
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.text('Free staging trial used, upgrade to Pro (100/mo)'),
        );
        await tester.pumpAndSettle();
        expect(billing.requestedWorkspaces.last, 'agency-1');
      },
    );
  });

  group('P1-4, P2-2 & P2-4 Staging copy, shortfall, upsell tap targets, and 320px labels', () {
    testWidgets(
      'PhotoStudioEditorScreen trial copy interpolates limit, hides Upgrade CTA without billing, and has >=44x44 upsell dismiss',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        const original = MarketingAsset(
          id: 'orig-1',
          propertyId: 'prop-1',
          roomLabel: 'Living room',
          variant: 'ORIGINAL',
          mimeType: 'image/png',
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00Z',
          url: 'https://example.com/orig.png',
        );
        const staged = MarketingAsset(
          id: 'stg-1',
          propertyId: 'prop-1',
          roomLabel: 'Living room',
          variant: 'STAGED',
          mimeType: 'image/png',
          sortOrder: 1,
          createdAt: '2026-01-01T00:01:00Z',
          sourceAssetId: 'orig-1',
          stagingStyle: 'MODERN_CONDO',
          url: 'https://example.com/staged.png',
        );
        const group = StudioPhotoGroup(original: original, variants: [staged]);
        final api = _FakeR2Api();

        // 0 of 3 free credits left, no billing -> says "all 3 free staging credits" and hides Upgrade CTA.
        const zeroUsageWorkspace = MarketingWorkspace(
          propertyId: 'prop-1',
          propertyAddress: '12 Marina Way',
          country: 'SG',
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 3,
            limit: 3,
            remaining: 0,
            plan: 'FREE',
            isTrial: true,
          ),
          assets: [original, staged],
          stagingJobs: [],
        );
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: PhotoStudioEditorScreen(
              propertyId: 'prop-1',
              workspace: zeroUsageWorkspace,
              groups: const [group],
              initialIndex: 0,
              api: api,
              imageFor: (_) => MemoryImage(_pngBytes),
              bytesFor: (_) async => _pngBytes,
              onWorkspaceChanged: () async => zeroUsageWorkspace,
            ),
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text('Stage room'));
        await tester.pumpAndSettle();
        expect(
          find.textContaining('You have used all 3 free staging credits.'),
          findsOneWidget,
        );
        expect(find.widgetWithText(OutlinedButton, 'Upgrade to Pro'), findsNothing);
        await tester.tap(find.text(t.cancel));
        await tester.pumpAndSettle();

        // 1 of 3 free credits left shows proper singular "1 free trial credit left.".
        const oneLeftWorkspace = MarketingWorkspace(
          propertyId: 'prop-1',
          propertyAddress: '12 Marina Way',
          country: 'SG',
          stagingEnabled: true,
          stagingUsage: StagingUsage(
            used: 2,
            limit: 3,
            remaining: 1,
            plan: 'FREE',
            isTrial: true,
          ),
          assets: [original, staged],
          stagingJobs: [],
        );
        await tester.pumpWidget(
          MaterialApp(
            key: const ValueKey('editor-one-left'),
            theme: buildKiviloTheme(),
            home: PhotoStudioEditorScreen(
              propertyId: 'prop-1',
              workspace: oneLeftWorkspace,
              groups: const [group],
              initialIndex: 0,
              api: api,
              imageFor: (_) => MemoryImage(_pngBytes),
              bytesFor: (_) async => _pngBytes,
              onWorkspaceChanged: () async => oneLeftWorkspace,
            ),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Stage room'));
        await tester.pumpAndSettle();
        expect(
          find.textContaining('1 free trial credit left.'),
          findsOneWidget,
        );
        await tester.tap(find.text(t.cancel));
        await tester.pumpAndSettle();

        // With billing, compact upsell banner has >=44x44 IconButton(tooltip: 'Dismiss').
        await tester.pumpWidget(
          MaterialApp(
            key: const ValueKey('editor-upsell'),
            theme: buildKiviloTheme(),
            home: PhotoStudioEditorScreen(
              propertyId: 'prop-1',
              workspace: zeroUsageWorkspace,
              groups: const [group],
              initialIndex: 0,
              api: api,
              billing: _FakeBilling(),
              imageFor: (_) => MemoryImage(_pngBytes),
              bytesFor: (_) async => _pngBytes,
              onWorkspaceChanged: () async => zeroUsageWorkspace,
            ),
          ),
        );
        await tester.pumpAndSettle();
        final dismissBtn = find.byTooltip('Dismiss');
        expect(dismissBtn, findsOneWidget);
        final size = tester.getSize(dismissBtn);
        expect(size.width, greaterThanOrEqualTo(44));
        expect(size.height, greaterThanOrEqualTo(44));
        await tester.tap(dismissBtn);
        await tester.pumpAndSettle();
        expect(find.byTooltip('Dismiss'), findsNothing);

        // BatchStagingReviewScreen upsell banner also has >=44x44 dismiss IconButton.
        await tester.pumpWidget(
          MaterialApp(
            key: const ValueKey('batch-upsell'),
            theme: buildKiviloTheme(),
            home: BatchStagingReviewScreen(
              propertyId: 'prop-1',
              workspace: zeroUsageWorkspace,
              stagedGroups: const [group],
              api: api,
              billing: _FakeBilling(),
              imageFor: (_) => MemoryImage(_pngBytes),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final batchDismiss = find.byTooltip('Dismiss');
        expect(batchDismiss, findsOneWidget);
        final batchSize = tester.getSize(batchDismiss);
        expect(batchSize.width, greaterThanOrEqualTo(44));
        expect(batchSize.height, greaterThanOrEqualTo(44));
        await tester.tap(batchDismiss);
        await tester.pumpAndSettle();
        expect(find.byTooltip('Dismiss'), findsNothing);
      },
    );

    testWidgets(
      'MarketingWalkthroughSheet and kiviloGuides reflect 3 free credits',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(390, 844);
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: Scaffold(
              body: MarketingWalkthroughSheet(
                origin: 'https://my.kivilo.app',
                usage: const StagingUsage(
                  used: 0,
                  limit: 3,
                  remaining: 3,
                  plan: 'FREE',
                  isTrial: true,
                ),
                imageBuilder: (_) => MemoryImage(_pngBytes),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Try on your own photo (3 free)'), findsOneWidget);

        final marketingGuide = kiviloGuidesCatalog.firstWhere(
          (g) => g.slug == 'marketing-virtual-staging',
        );
        expect(
          marketingGuide.tips.join(' '),
          contains('3 free staging credits'),
        );
      },
    );

    testWidgets(
      'NewPropertyScreen Beds, Baths, Sqft labels clip cleanly with maxLines 1 and ellipsis at 320px',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(320, 640);
        addTearDown(tester.view.reset);

        final api = _FakeR2Api();
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: NewPropertyScreen(api: api, country: 'SG'),
          ),
        );
        await tester.pumpAndSettle();
        await tester.dragUntilVisible(
          find.text('Just save property'),
          find.byType(ListView),
          const Offset(0, -180),
        );
        await tester.tap(find.text('Just save property'));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.widgetWithText(TextField, 'Street address'),
          '12 Marina Way',
        );
        await tester.enterText(
          find.widgetWithText(TextField, 'Postal code'),
          '018982',
        );
        await tester.tap(find.text('Next'));
        await tester.pumpAndSettle();

        for (final label in const ['Beds', 'Baths', 'Sqft']) {
          final textWidget = tester.widget<Text>(find.text(label));
          expect(textWidget.maxLines, 1);
          expect(textWidget.overflow, TextOverflow.ellipsis);
        }
        expect(tester.takeException(), isNull);
      },
    );
  });
}
