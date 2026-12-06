import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/addenda.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/cdd.dart';
import 'package:kivilo/models/floor_plan.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_history.dart';
import 'package:kivilo/models/property_settings.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/report.dart';
import 'package:kivilo/models/supporting_documents.dart';
import 'package:kivilo/models/tenancy_access.dart';
import 'package:kivilo/screens/addenda_screen.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/cdd_screen.dart';
import 'package:kivilo/screens/maintenance_case_screen.dart';
import 'package:kivilo/screens/new_maintenance_case_screen.dart';
import 'package:kivilo/screens/party_homes_screen.dart';
import 'package:kivilo/screens/property_details_screen.dart';
import 'package:kivilo/screens/property_history_screen.dart';
import 'package:kivilo/screens/property_settings_screen.dart';
import 'package:kivilo/screens/property_timeline_screen.dart';
import 'package:kivilo/screens/renewal_screen.dart';
import 'package:kivilo/screens/report_screen.dart';
import 'package:kivilo/screens/service_directory_screen.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/screens/sign_in_screen.dart';
import 'package:kivilo/screens/signature_screen.dart';
import 'package:kivilo/screens/supporting_documents_screen.dart';
import 'package:kivilo/screens/team_screen.dart';
import 'package:kivilo/screens/tenancy_access_screen.dart';
import 'package:kivilo/screens/tenancy_details_screen.dart';
import 'package:kivilo/screens/tenancy_screen.dart';
import 'package:kivilo/services/addendum_photos.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/document_file.dart';
import 'package:kivilo/services/lidar_scanner.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/store_billing.dart';
import 'package:kivilo/services/supporting_document_photos.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_layout.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/marked_network_photo.dart';
import 'package:kivilo/ui/photo_gallery_viewer.dart';
import 'package:kivilo/widgets/floor_plan_map.dart';
import 'package:package_info_plus/package_info_plus.dart';

class _EmptyCache extends ReadCache {
  @override
  Future<Object?> readForOwner(String owner, String key) async => null;

  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async =>
      true;
}

class _FakeAddendumPhotos extends AddendumPhotos {
  _FakeAddendumPhotos(Api api) : super(api: api);

  @override
  Future<Map<String, int>> pending(
    String addendumId,
    Iterable<String> entryIds,
  ) async => const {};
}

class _FakeDocPhotos extends SupportingDocumentPhotos {
  _FakeDocPhotos({required super.api, required super.tenancyId});

  @override
  Future<void> recover() async {}

  @override
  Future<Map<String, List<PendingCapture>>> pending(
    Iterable<String> requestIds,
  ) async => const {};
}

class _TestDocumentFile extends DocumentFile {
  final opened = <({String url, String fileName, String mimeType})>[];
  Object? error;

  @override
  Future<void> open(
    BuildContext context, {
    required String url,
    required String fileName,
    required String mimeType,
  }) async {
    opened.add((url: url, fileName: fileName, mimeType: mimeType));
    if (error != null) throw error!;
  }
}

class _TestBilling extends StoreBilling {
  _TestBilling({this.onStatus});

  final Future<StoreBillingStatus> Function(String workspace)? onStatus;
  final _changes = StreamController<void>.broadcast();

  @override
  String get provider => 'apple';
  @override
  String get storeName => 'App Store';
  @override
  bool busy = false;
  @override
  String? errorMessage;
  @override
  String? message;
  @override
  Stream<void> get planChanges => _changes.stream;

  @override
  Future<StoreBillingStatus> status(String workspace) {
    if (onStatus != null) return onStatus!(workspace);
    return Future.value(
      const StoreBillingStatus(
        products: [StorePlanProduct(productId: 'pro_1', seats: 1)],
        canPurchase: true,
        canManageBilling: true,
        seats: 1,
        seatsNeeded: 1,
        activeProperties: 2,
        limit: 5,
        pro: false,
      ),
    );
  }

  @override
  Future<List<ProductDetails>> products(List<StorePlanProduct> catalog) async => [
    for (final item in catalog)
      ProductDetails(
        id: item.productId,
        title: 'Pro ${item.seats}',
        description: 'Plan',
        price: '\$${item.seats * 15}.00',
        rawPrice: item.seats * 15.0,
        currencyCode: 'USD',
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

class _FakeSecondaryApi extends Api {
  _FakeSecondaryApi({Dio? customDio})
    : super(attachAuth: false, dio: customDio, cache: _EmptyCache());

  CddCaseList cddList = const CddCaseList(cases: [], freeChecksLeft: 3);
  Object? cddError;
  CddCase? cddDetail;
  Object? cddDetailError;

  List<MaintenanceCaseSummary> tenancyCases = const [];
  List<PropertyAssetSummary> assets = const [];
  TenancyDetail tenancyDetail = const TenancyDetail(
    id: 'tenancy-1',
    role: 'AGENT',
    agentMayAgreeCosts: false,
    canEditMinorRepairCap: true,
    canEditAgentAuthority: true,
    country: 'SG',
    currency: 'SGD',
  );
  Object? mutationError;
  final calls = <String>[];

  AgencyDetail? agencyDetail;
  PropertyHistory? historyAll;
  PropertyHistory? historyDeletions;
  Object? historyError;
  final List<String> historyFilters = [];

  PropertyTimeline? timeline;
  PropertySettings? settings;
  SupportingDocuments? documents;
  AddendaWorkspace? addendaData;
  Object? addendaError;
  SignedReport? reportData;
  MaintenanceCaseDetail? caseDetail;
  Completer<void>? updateCaseCompleter;
  TenancyAccess? accessData;
  Map<String, dynamic>? renewalData;
  Map<String, dynamic>? lastTenancyDetailsPatch;
  Map<String, dynamic>? lastPropertyDetailsPatch;
  Completer<List<PropertyFloorPlan>>? deleteFloorPlanCompleter;

  @override
  Future<CddCaseList> cddCases() async {
    if (cddError != null) throw cddError!;
    return cddList;
  }

  @override
  Future<CddCase> cddCase(String id) async {
    if (cddDetailError != null) throw cddDetailError!;
    return cddDetail!;
  }

  @override
  Future<String> cddRecord(String id) async => 'https://example.test/cdd.pdf';

  @override
  Future<List<MaintenanceCaseSummary>> maintenanceCases(String tenancyId) async =>
      tenancyCases;

  @override
  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async =>
      assets;

  @override
  Future<TenancyDetail> tenancy(String tenancyId) async => tenancyDetail;

  @override
  Future<String> createPropertyAsset(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    calls.add('createAsset:${body['name']}');
    if (mutationError != null) throw mutationError!;
    return 'asset-1';
  }

  @override
  Future<void> retirePropertyAsset(String propertyId, String assetId) async {
    calls.add('retireAsset:$assetId');
    if (mutationError != null) throw mutationError!;
  }

  @override
  Future<void> updateTenancyTerms(
    String tenancyId,
    Map<String, dynamic> body,
  ) async {
    calls.add('updateTenancyTerms:${body.keys.join(",")}');
    if (mutationError != null) throw mutationError!;
  }

  @override
  Future<AgencyDetail> agency(String id) async => agencyDetail!;

  @override
  Future<bool> changeAgencyMember(
    String id,
    String memberId,
    Map<String, dynamic> data,
  ) async {
    calls.add('changeMember:$memberId:${data['action']}');
    return false;
  }

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'user-1',
    name: 'Alex',
    roles: ['AGENT'],
    country: 'SG',
  );

  @override
  Future<Map<String, dynamic>> deletionRequest() async {
    calls.add('deletionRequest');
    return {'status': 'NONE'};
  }

  @override
  Future<AgentBranding?> branding() async {
    calls.add('branding');
    return const AgentBranding(
      agencyName: 'PropCo',
      logoUrl: 'https://example.test/logo.png',
    );
  }

  @override
  Future<WorkspacePlan> plan() async {
    calls.add('plan');
    return const WorkspacePlan(
      pro: false,
      activeProperties: 1,
      limit: 5,
      seats: 1,
    );
  }

  @override
  Future<AgencyIndex> agencies() async {
    calls.add('agencies');
    return const AgencyIndex(
      agencies: [
        AgencySummary(id: 'ag-1', name: 'Team One', role: 'OWNER', memberCount: 1),
      ],
      invitations: [],
    );
  }

  @override
  Future<SupportingDocuments> supportingDocuments(
    String tenancyId, {
    String? ownerId,
  }) async => documents!;

  @override
  Future<SignedReport> report(String inspectionId) async => reportData!;

  @override
  Future<String> reportPdf(String inspectionId) async =>
      'https://example.test/report.pdf';

  @override
  Future<MaintenanceCaseDetail> maintenanceCase(String caseId) async =>
      caseDetail!;

  @override
  Future<void> updateMaintenanceCase(
    String caseId,
    String status, {
    String? resolutionReason,
  }) async {
    calls.add('updateCase:$status');
    if (updateCaseCompleter != null) await updateCaseCompleter!.future;
  }

  @override
  Future<AddendaWorkspace> addenda(String inspectionId) async {
    if (addendaError != null) throw addendaError!;
    return addendaData!;
  }

  @override
  Future<void> deleteAddendumEntry(String addendumId, String entryId) async {
    calls.add('deleteEntry:$entryId');
  }

  @override
  Future<PropertyHistory> propertyHistory(
    String propertyId, {
    bool deletions = false,
  }) async {
    historyFilters.add(deletions ? 'deletions' : 'all');
    if (historyError != null) throw historyError!;
    return deletions ? (historyDeletions ?? historyAll!) : historyAll!;
  }

  @override
  Future<PropertyTimeline> propertyTimeline(String propertyId) async => timeline!;

  @override
  Future<PropertySettings> propertySettings(String id) async => settings!;

  @override
  Future<void> updateTenancyDetails(
    String tenancyId,
    Map<String, dynamic> body,
  ) async {
    lastTenancyDetailsPatch = body;
  }

  @override
  Future<void> updatePropertyDetails(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    lastPropertyDetailsPatch = body;
  }

  @override
  Future<TenancyAccess> tenancyAccess(String tenancyId) async => accessData!;

  @override
  Future<Map<String, dynamic>> renewal(String tenancyId) async => renewalData!;

  @override
  Future<String> createRenewal(
    String tenancyId,
    Map<String, dynamic> data,
  ) async {
    calls.add('createRenewal:${data['monthlyRent']}:${data['deposit']}');
    return 'renewal-1';
  }

  @override
  Future<List<PropertyFloorPlan>> deleteFloorPlan(
    String propertyId,
    String floorPlanId,
  ) {
    if (deleteFloorPlanCompleter != null) return deleteFloorPlanCompleter!.future;
    return Future.value(const []);
  }
}

class _InterceptAdapter implements HttpClientAdapter {
  _InterceptAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    FlutterSecureStorage.setMockInitialValues({
      'kivilo.session': jsonEncode({
        'access_token': 'token-a',
        'token_type': 'bearer',
        'refresh_token': 'refresh-a',
        'user': {
          'id': 'user-a',
          'aud': 'authenticated',
          'email': 'a@kivilo.test',
          'created_at': '2026-10-01T00:00:00Z',
        },
      }),
    });
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.0',
      buildNumber: '22',
      buildSignature: '',
    );
    await KiviloAuth.instance.initialize();
  });

  Widget app(Widget home) => MaterialApp(
    theme: buildKiviloTheme(),
    home: home,
  );

  group('CDD screen fixes', () {
    testWidgets(
      'empty and error CddListScreen render cleanly inside ListView and blank name falls back to ?',
      (tester) async {
        final api = _FakeSecondaryApi()
          ..cddList = const CddCaseList(
            cases: [
              CddCaseSummary(
                id: 'case-blank',
                status: 'OPEN',
                clientRole: 'TENANT',
                clientName: '   ',
                property: '12 Pine',
                openMatches: 0,
                screened: false,
              ),
            ],
            freeChecksLeft: 0,
          );
        final billing = _TestBilling();

        await tester.pumpWidget(
          app(CddListScreen(key: const ValueKey('blank'), api: api, billing: billing)),
        );
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.text('?'), findsOneWidget);
        expect(
          find.text('The Free plan includes 3 client checks per agent, and all 3 are used.'),
          findsOneWidget,
        );
        expect(find.widgetWithText(OutlinedButton, 'Upgrade to Pro'), findsOneWidget);

        await tester.tap(find.widgetWithText(OutlinedButton, 'Upgrade to Pro'));
        await tester.pumpAndSettle();
        expect(find.byType(BillingScreen), findsOneWidget);
        await tester.pageBack();
        await tester.pumpAndSettle();

        api.cddList = const CddCaseList(cases: [], freeChecksLeft: 3);
        await tester.pumpWidget(
          app(CddListScreen(key: const ValueKey('empty'), api: api)),
        );
        await tester.pumpAndSettle();
        expect(find.text('No clients checked yet'), findsOneWidget);

        api.cddError = ApiFailure.noConnection;
        await tester.pumpWidget(
          app(CddListScreen(key: const ValueKey('err'), api: api)),
        );
        await tester.pumpAndSettle();
        expect(find.text(ApiFailure.noConnection.message), findsOneWidget);
      },
    );

    testWidgets('CddRiskScreen locks confirmed PEP toggle to Yes', (tester) async {
      final api = _FakeSecondaryApi();
      final cddCase = CddCase(
        id: 'cdd-pep',
        status: 'RISK',
        clientRole: 'LANDLORD',
        clientName: 'Pat Lee',
        clientEmail: 'pat@example.test',
        particulars: null,
        runs: [
          CddScreeningRun(
            ranAt: DateTime(2026, 11, 1),
            lists: const ['PEP check'],
            matches: const [
              CddMatch(
                id: 'm1',
                source: 'PEP',
                reference: 'PEP-1',
                matchedName: 'Pat Lee',
                score: 1.0,
                listedNames: ['Pat Lee'],
                birthYears: [1970],
                nationalities: ['SG'],
                decision: 'CONFIRMED_MATCH',
                reason: 'Confirmed in interview',
              ),
            ],
          ),
        ],
        riskQuestions: const [
          CddRiskQuestion(key: 'pep', text: 'Is the client a politically exposed person?'),
        ],
        riskAnswers: const {'pep': false},
      );

      await tester.pumpWidget(app(CddRiskScreen(item: cddCase, api: api)));
      await tester.pumpAndSettle();

      final seg = tester.widget<KiviloSegmentedControl<bool>>(
        find.byType(KiviloSegmentedControl<bool>),
      );
      expect(seg.value, isTrue);
      expect(seg.onChanged, isNull);
      expect(seg.allowEmptySelection, isFalse);
    });

    testWidgets('CddCompletedScreen opens via DocumentFile and reports error cleanly', (tester) async {
      final docFile = _TestDocumentFile()
        ..error = ApiFailure(t.pdfNoViewer, null);
      final cddCase = CddCase(
        id: 'cdd-done',
        status: 'COMPLETE',
        clientRole: 'TENANT',
        clientName: 'Sam Tan',
        clientEmail: 'sam@example.test',
        particulars: null,
        runs: const [],
        reference: 'CDD-100',
        completedAt: DateTime(2026, 11, 2),
      );
      await tester.pumpWidget(
        app(
          Scaffold(
            body: CddCompletedScreen(
              item: cddCase,
              api: _FakeSecondaryApi(),
              documentFile: docFile,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text('Download record for CEA'),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.tap(find.text('Download record for CEA'));
      await tester.pumpAndSettle();
      expect(docFile.opened, hasLength(1));
      expect(find.text(t.pdfNoViewer), findsOneWidget);
    });
  });

  group('NewMaintenanceCaseScreen, TenancyScreen, TeamScreen, SettingsScreen', () {
    testWidgets('NewMaintenanceCaseScreen shows validation notice and inline errors on blank submit', (tester) async {
      await tester.pumpWidget(
        app(
          NewMaintenanceCaseScreen(
            tenancyId: 't-1',
            assets: const [],
            api: _FakeSecondaryApi(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();

      expect(find.byType(KiviloNotice), findsOneWidget);
      expect(find.text(t.enterShortTitleAndDescription), findsOneWidget);
      expect(find.text(t.fieldIsRequired(t.shortTitle)), findsOneWidget);
      expect(find.text(t.fieldIsRequired(t.whatHappened)), findsOneWidget);
    });

    testWidgets('TenancyScreen asset retire drawer, empty save disable, error handling, and country pass-through', (tester) async {
      final api = _FakeSecondaryApi()
        ..assets = const [
          PropertyAssetSummary(
            id: 'asset-1',
            name: 'Aircon',
            category: 'APPLIANCE',
            repairVisitsLast365Days: 0,
          ),
        ]
        ..tenancyDetail = const TenancyDetail(
          id: 'tenancy-1',
          role: 'AGENT',
          agentMayAgreeCosts: false,
          canEditMinorRepairCap: true,
          canEditAgentAuthority: true,
          country: 'MY',
          currency: 'MYR',
        )
        ..mutationError = const ApiFailure('Server error', 500);

      await tester.pumpWidget(
        app(
          TenancyScreen(
            tenancy: const TenancySummary(
              id: 'tenancy-1',
              role: 'AGENT',
              propertyId: 'prop-1',
              property: 'Jalan Bukit',
              postalCode: '50200',
              landlord: 'Lim',
              tenant: 'Ali',
              maintenanceCases: 0,
              inspections: 0,
            ),
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text('Aircon'),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.tap(find.text('Aircon'));
      await tester.pumpAndSettle();

      expect(find.widgetWithText(OutlinedButton, t.retireAsset), findsOneWidget);
      await tester.tap(find.widgetWithText(OutlinedButton, t.retireAsset));
      await tester.pumpAndSettle();
      expect(find.byType(KiviloDrawer), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, t.retireAsset));
      await tester.pumpAndSettle();
      expect(find.text('Server error'), findsOneWidget);
      ScaffoldMessenger.of(
        tester.element(find.byType(TenancyScreen)),
      ).removeCurrentSnackBar();
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text(t.tenancyDanger),
        find.byType(Scrollable).first,
        const Offset(0, 150),
      );
      await tester.ensureVisible(find.text(t.tenancyDanger));
      await tester.tap(find.text(t.tenancyDanger));
      await tester.pumpAndSettle();
      expect(find.text('995'), findsNothing);
      expect(find.text('999'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text(t.assetAdd),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.ensureVisible(find.text(t.assetAdd));
      await tester.pumpAndSettle();
      await tester.tap(find.text(t.assetAdd));
      await tester.pumpAndSettle();
      final saveButton = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, t.add),
      );
      expect(saveButton.onPressed, isNull);
    });

    testWidgets('TeamDetailScreen shows confirmation drawer before revoking invitation', (tester) async {
      final api = _FakeSecondaryApi()
        ..agencyDetail = const AgencyDetail(
          id: 'ag-1',
          name: 'Apex Team',
          role: 'OWNER',
          canManage: true,
          members: [
            AgencyMember(
              id: 'inv-1',
              stakeholderId: 'st-2',
              name: 'Nadia',
              email: 'nadia@example.test',
              role: 'AGENT',
              status: 'INVITED',
              assignedTenancies: 0,
            ),
          ],
          tenancies: [],
          activity: [],
        );

      await tester.pumpWidget(app(TeamDetailScreen(id: 'ag-1', api: api)));
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text('Nadia'),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.tap(find.text('Nadia'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(OutlinedButton, t.teamRevokeInvitation));
      await tester.pumpAndSettle();
      expect(find.byType(KiviloDrawer), findsOneWidget);
      expect(api.calls, isEmpty);

      await tester.tap(find.widgetWithText(FilledButton, t.teamRevokeInvitation));
      await tester.pumpAndSettle();
      expect(api.calls, contains('changeMember:inv-1:revoke'));
    });

    testWidgets('SettingsScreen uses danger OutlinedButton for delete, kiviloTertiary links, and RefreshIndicator', (tester) async {
      final api = _FakeSecondaryApi();
      await tester.pumpWidget(app(SettingsScreen(api: api)));
      await tester.pumpAndSettle();

      expect(find.byType(RefreshIndicator), findsOneWidget);
      await tester.dragUntilVisible(
        find.text(t.settingsRequestAccountDeletion),
        find.byType(Scrollable).first,
        const Offset(0, -250),
      );
      await tester.pumpAndSettle();

      expect(
        find.widgetWithText(OutlinedButton, t.settingsRequestAccountDeletion),
        findsOneWidget,
      );
      expect(
        find.widgetWithText(FilledButton, t.settingsRequestAccountDeletion),
        findsNothing,
      );
    });
  });

  group('ServiceDirectoryScreen', () {
    testWidgets('SG and MY modes show honest empty notice without placeholder cards', (tester) async {
      await tester.pumpWidget(app(const ServiceDirectoryScreen(country: 'MY')));
      await tester.pumpAndSettle();

      expect(find.text('995'), findsNothing);
      expect(find.text('999'), findsOneWidget);
      expect(find.text(t.emergencyServices), findsOneWidget);
      expect(find.text(t.partnersEmptyNotice), findsOneWidget);
      for (final name in ['Pipewell', 'Fernvale', 'Halcyon', 'Keyline']) {
        expect(find.textContaining(name), findsNothing);
      }

      await tester.pumpWidget(app(const ServiceDirectoryScreen(country: 'SG')));
      await tester.pumpAndSettle();
      expect(find.text('995'), findsOneWidget);
      expect(find.text('999'), findsOneWidget);
      expect(find.text(t.partnersEmptyNotice), findsOneWidget);
    });
  });

  group('SupportingDocs, FloorPlan & LiDAR', () {
    testWidgets('SupportingDocumentsScreen native pickFile upload works and shows LinearProgressIndicator while busy', (tester) async {
      final uploadStarted = Completer<void>();
      final uploadFinish = Completer<void>();

      final dio = Dio()
        ..httpClientAdapter = _InterceptAdapter((options) async {
          if (options.path.endsWith('/documents/agreement')) {
            return ResponseBody.fromString(
              jsonEncode({
                'tenancyId': 't-1',
                'propertyLabel': '12 Pine',
                'tenantName': 'Sam',
                'startDate': '2026-01-01',
                'endDate': '2027-01-01',
                'role': 'AGENT',
                'canRequest': true,
                'canUpload': true,
                'currency': 'SGD',
                'requests': [],
                'agreement': {
                  'requestId': 'req-agree',
                  'files': [],
                  'currentFileId': null,
                  'canUpload': true,
                  'canReview': false,
                  'termsMatchCurrentFile': true,
                },
              }),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          }
          if (options.path.endsWith('/upload-url')) {
            return ResponseBody.fromString(
              jsonEncode({'signedUrl': 'https://storage.example.test/put'}),
              200,
              headers: {
                Headers.contentTypeHeader: [Headers.jsonContentType],
              },
            );
          }
          return ResponseBody.fromString(
            jsonEncode({'ok': true}),
            200,
            headers: {
              Headers.contentTypeHeader: [Headers.jsonContentType],
            },
          );
        });

      final uploadDio = Dio()
        ..httpClientAdapter = _InterceptAdapter((options) async {
          if (!uploadStarted.isCompleted) uploadStarted.complete();
          await uploadFinish.future;
          return ResponseBody.fromString('', 200);
        });

      final api = _FakeSecondaryApi(customDio: dio)
        ..documents = const SupportingDocuments(
          tenancyId: 't-1',
          propertyLabel: '12 Pine',
          tenantName: 'Sam',
          startDate: '2026-01-01',
          endDate: '2027-01-01',
          role: 'AGENT',
          canRequest: true,
          canUpload: true,
          requests: [
            SupportingDocumentRequest(
              id: 'req-other',
              title: 'Employment pass',
              requestedAt: '2026-02-01T00:00:00.000Z',
              requestedBy: 'Alex',
              files: [],
              canUpload: true,
            ),
          ],
          agreement: TenancyAgreement(
            requestId: null,
            files: [],
            currentFileId: null,
            canUpload: true,
            canReview: false,
            termsMatchCurrentFile: true,
          ),
        );

      await tester.pumpWidget(
        app(
          SupportingDocumentsScreen(
            tenancyId: 't-1',
            api: api,
            photos: _FakeDocPhotos(api: api, tenancyId: 't-1'),
            uploadBytesClient: uploadDio,
            pickFile: () async => XFile.fromData(
              Uint8List.fromList([0x25, 0x50, 0x44, 0x46]),
              name: 'lease.pdf',
              mimeType: 'application/pdf',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text(t.uploadAgreementFile),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.tap(find.text(t.uploadAgreementFile));
      for (var i = 0; i < 15 && !uploadStarted.isCompleted; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
      expect(uploadStarted.isCompleted, isTrue);
      expect(find.byType(LinearProgressIndicator), findsOneWidget);

      uploadFinish.complete();
      await tester.pumpAndSettle();
      expect(find.byType(LinearProgressIndicator), findsNothing);
    });

    testWidgets('FloorPlanMapWidget renders clean PDF action without pins or helper notice', (tester) async {
      await tester.pumpWidget(
        app(
          Scaffold(
            body: SingleChildScrollView(
              child: FloorPlanMapWidget(
                propertyId: 'prop-1',
                canEdit: true,
                floorPlans: const [
                  PropertyFloorPlan(
                    id: 'fp-pdf',
                    label: 'Unit plan PDF',
                    sortOrder: 0,
                    mimeType: 'application/pdf',
                    url: 'https://example.test/plan.pdf',
                    createdAt: '2026-01-01T00:00:00.000Z',
                    pins: [
                      FloorPlanPin(
                        id: 'pin-1',
                        x: 0.4,
                        y: 0.5,
                        label: 'Kitchen',
                        roomKey: 'kitchen',
                      ),
                    ],
                  ),
                ],
                api: _FakeSecondaryApi(),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text(t.openFloorPlanPdf), findsOneWidget);
      expect(find.text(t.editPins), findsNothing);
      expect(find.text(t.floorPlanPdfPinsUnavailable), findsNothing);
      expect(find.byType(InteractiveViewer), findsNothing);
      expect(find.text('Kitchen'), findsNothing);
    });

    test('LidarScanner.scanRoom converts PlatformException to ApiFailure', () async {
      final scanner = LidarScanner(
        channel: const MethodChannel('app.kivilo/test_lidar_fail'),
        platformIsIos: true,
      );
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(
        const MethodChannel('app.kivilo/test_lidar_fail'),
        (_) async => throw PlatformException(code: 'CANCELLED', message: 'fail'),
      );
      addTearDown(
        () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(
          const MethodChannel('app.kivilo/test_lidar_fail'),
          null,
        ),
      );

      await expectLater(scanner.scanRoom(), throwsA(isA<ApiFailure>()));
    });
  });

  group('ReportScreen, MaintenanceCaseScreen, SignatureScreen, AddendaScreen', () {
    testWidgets('ReportScreen uses KiviloActionFooter, peer Agree/Dispute OutlinedButtons, DocumentFile PDF, safe UriData, and PhotoGalleryViewer', (tester) async {
      final docFile = _TestDocumentFile();
      final api = _FakeSecondaryApi()
        ..reportData = const SignedReport(
          id: 'rep-1',
          kind: 'CHECK_OUT',
          status: 'COMPLETED',
          signAs: 'TENANT',
          property: '12 Pine',
          landlord: 'Lim',
          tenant: 'Sam',
          startDate: '2025-01-01',
          endDate: '2026-01-01',
          deposit: '2500.00',
          rooms: [],
          signatures: [
            ReportSignature(
              name: 'Sam',
              signedAt: '2026-01-01T00:00:00.000Z',
              imageData: 'not-valid-data-uri',
            ),
          ],
          assessment: ReportAssessment(
            version: 1,
            publishedAt: '2026-01-02T00:00:00.000Z',
            statement: DepositStatement(
              deposit: 2500,
              deductions: 500,
              toReturn: 2000,
              deductedCount: 1,
              responses: [],
              answerAs: 'TENANT',
              answerInPerson: [],
            ),
            findings: [
              ReportFinding(
                id: 'find-1',
                itemLabel: 'Wall',
                verdict: 'DAMAGE',
                rationale: 'Scuff marks',
                maintenanceTitle: 'Wall repaint',
                evidenceImages: [
                  (url: 'https://example.test/e1.jpg', annotations: null),
                ],
              ),
            ],
          ),
          addenda: [
            ReportAddendum(
              id: 'add-1',
              number: 1,
              title: 'Added shelf',
              effectiveDate: '2025-06-01',
              publishedAt: '2025-06-02T00:00:00.000Z',
              publishedBy: 'Alex',
              entries: [],
              acknowledgements: [],
              acknowledgeAs: 'TENANT',
            ),
          ],
        );

      await tester.pumpWidget(
        app(ReportScreen(id: 'rep-1', api: api, documentFile: docFile)),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(KiviloActionFooter), findsOneWidget);

      await tester.dragUntilVisible(
        find.text(t.iAgreeDeductions),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      expect(find.widgetWithText(OutlinedButton, t.iAgreeDeductions), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, t.dispute), findsOneWidget);

      await tester.dragUntilVisible(
        find.text(t.viewPdf),
        find.byType(Scrollable).first,
        const Offset(0, 150),
      );
      await tester.tap(find.widgetWithText(OutlinedButton, t.viewPdf));
      await tester.pumpAndSettle();
      expect(docFile.opened, hasLength(1));

      await tester.dragUntilVisible(
        find.byType(MarkedNetworkPhoto),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.ensureVisible(find.byType(MarkedNetworkPhoto).first);
      await tester.pumpAndSettle();
      await tester.tap(find.byType(MarkedNetworkPhoto).first);
      await tester.pumpAndSettle();
      expect(find.byType(PhotoGalleryViewer), findsOneWidget);
      expect(find.text('Save photo'), findsNothing);
    });

    testWidgets('MaintenanceCaseScreen uses DocumentFile for PDF evidence and keeps repair buttons mounted when busy', (tester) async {
      final docFile = _TestDocumentFile();
      final gate = Completer<void>();
      final api = _FakeSecondaryApi()
        ..updateCaseCompleter = gate
        ..caseDetail = const MaintenanceCaseDetail(
          id: 'case-1',
          title: 'Leaking tap',
          description: 'Drips steadily',
          status: 'REPORTED',
          priority: 'URGENT',
          category: 'PLUMBING',
          property: '12 Pine',
          reportedBy: 'Sam',
          createdAt: '2026-01-05T00:00:00.000Z',
          role: 'AGENT',
          canManage: true,
          canLogVisit: false,
          canVerify: false,
          responsibility: Responsibility(
            arrangedBy: 'AGENT',
            history: [],
            canPropose: false,
            canAnswer: false,
            canWithdraw: false,
          ),
          visits: [],
          evidence: [
            MaintenanceEvidenceModel(
              id: 'ev-pdf',
              purpose: 'RECEIPT',
              mimeType: 'application/pdf',
              url: 'https://example.test/receipt.pdf',
              createdAt: '2026-01-05T00:00:00.000Z',
            ),
          ],
          events: [],
        );

      await tester.pumpWidget(
        app(MaintenanceCaseScreen(caseId: 'case-1', api: api, documentFile: docFile)),
      );
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text(t.acknowledgeReport),
        find.byType(Scrollable).first,
        const Offset(0, -200),
      );
      await tester.tap(find.text(t.acknowledgeReport));
      await tester.pump();
      expect(find.widgetWithText(FilledButton, t.acknowledgeReport), findsOneWidget);
      expect(
        tester.widget<FilledButton>(find.widgetWithText(FilledButton, t.acknowledgeReport)).onPressed,
        isNull,
      );
      gate.complete();
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.text(t.receipt),
        find.byType(Scrollable).first,
        const Offset(0, -200),
      );
      await tester.ensureVisible(find.text(t.receipt).first);
      await tester.tap(find.text(t.receipt).first);
      await tester.pumpAndSettle();
      expect(docFile.opened, hasLength(1));
    });

    testWidgets('SignatureScreen uses PopScope, kiviloTertiary Clear, and KiviloNotice error', (tester) async {
      await tester.pumpWidget(
        app(
          SignatureScreen(
            inspectionId: 'insp-1',
            stakeholderId: 'st-1',
            name: 'Sam',
            role: 'Tenant',
            api: _FakeSecondaryApi(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(PopScope<void>), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, t.confirmSignature));
      await tester.pumpAndSettle();
      expect(find.byType(KiviloNotice), findsOneWidget);
      expect(
        tester.widget<TextButton>(find.widgetWithText(TextButton, 'Clear signature')).style,
        kiviloTertiaryStyle(
          tester.element(find.widgetWithText(TextButton, 'Clear signature')),
        ),
      );
    });

    testWidgets('AddendaScreen confirms entry delete in KiviloDrawer and offers Try again on load error', (tester) async {
      final api = _FakeSecondaryApi()..addendaError = ApiFailure.noConnection;
      final photos = _FakeAddendumPhotos(api);
      await tester.pumpWidget(
        app(AddendaScreen(inspectionId: 'insp-1', api: api, photos: photos)),
      );
      await tester.pumpAndSettle();
      expect(find.widgetWithText(OutlinedButton, t.tryAgain), findsOneWidget);

      api.addendaError = null;
      api.addendaData = const AddendaWorkspace(
        published: [],
        draft: AddendumDraft(
          id: 'draft-1',
          title: 'Mid-tenancy change',
          effectiveDate: '2026-03-01',
          entries: [
            DraftEntry(
              id: 'entry-1',
              change: 'ADDED',
              roomName: 'Kitchen',
              name: 'Kettle',
            ),
          ],
        ),
        rooms: ['Kitchen'],
        targets: [],
        resolvedCases: [],
      );
      await tester.tap(find.widgetWithText(OutlinedButton, t.tryAgain));
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.widgetWithText(OutlinedButton, t.deleteChange),
        find.byType(Scrollable).first,
        const Offset(0, -150),
      );
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -200));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(OutlinedButton, t.deleteChange));
      await tester.pumpAndSettle();
      expect(find.byType(KiviloDrawer), findsOneWidget);
      expect(api.calls, isEmpty);

      await tester.tap(find.widgetWithText(FilledButton, t.deleteChange));
      await tester.pumpAndSettle();
      expect(api.calls, contains('deleteEntry:entry-1'));
    });
  });

  group('History, Timeline, Settings, SignIn, Details, Access, Renewal, Billing, Theme & L10n', () {
    testWidgets('PropertyHistoryScreen uses distinct retainKey on tab switch and Try again on error', (tester) async {
      final api = _FakeSecondaryApi()
        ..historyAll = const PropertyHistory(address: '12 Pine', events: [])
        ..historyDeletions = const PropertyHistory(address: '12 Pine', events: []);

      await tester.pumpWidget(
        app(PropertyHistoryScreen(key: const ValueKey('ok'), propertyId: 'prop-1', api: api)),
      );
      await tester.pumpAndSettle();
      expect(api.historyFilters, contains('all'));

      await tester.tap(find.text(t.deletions));
      await tester.pumpAndSettle();
      expect(api.historyFilters, contains('deletions'));

      api.historyError = ApiFailure.noConnection;
      await tester.pumpWidget(
        app(PropertyHistoryScreen(key: const ValueKey('err'), propertyId: 'prop-2', api: api)),
      );
      await tester.pumpAndSettle();
      expect(find.byType(KiviloNotice), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, t.tryAgain), findsOneWidget);
    });

    testWidgets('PropertyTimelineScreen handles null linkId and reportId without throwing', (tester) async {
      final api = _FakeSecondaryApi()
        ..timeline = const PropertyTimeline(
          property: '12 Pine',
          events: [
            TimelineEvent(
              id: 'ev-1',
              at: '2026-01-01T00:00:00.000Z',
              kind: 'REPORT',
              title: 'Report without link',
              linkType: 'inspection',
              linkId: null,
              reportId: null,
            ),
          ],
        );

      await tester.pumpWidget(
        app(PropertyTimelineScreen(propertyId: 'prop-1', api: api)),
      );
      await tester.pumpAndSettle();
      expect(find.text('Report without link'), findsOneWidget);
      await tester.tap(find.text('Report without link'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    testWidgets('PropertySettingsScreen uses Recently deleted on Home copy without arrow', (tester) async {
      final api = _FakeSecondaryApi()
        ..settings = const PropertySettings(
          id: 'prop-1',
          label: '12 Pine',
          state: 'ACTIVE',
          canManage: true,
          canDelete: true,
          confirmationLabel: '12 Pine',
          counts: {'tenancies': 1, 'inspections': 1, 'photos': 2},
          tenancies: [],
        );

      await tester.pumpWidget(app(PropertySettingsScreen(propertyId: 'prop-1', api: api)));
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.widgetWithText(OutlinedButton, t.propertyDelete),
        find.byType(Scrollable).first,
        const Offset(0, -200),
      );
      await tester.tap(find.widgetWithText(OutlinedButton, t.propertyDelete));
      await tester.pumpAndSettle();

      expect(find.textContaining('Recently deleted on Home'), findsOneWidget);
      expect(find.textContaining('->'), findsNothing);
    });

    test('ApiFailure uses Recently deleted on Home and hides raw code tokens', () {
      final req = RequestOptions(path: '/test');
      final trashed = ApiFailure.fromDio(
        DioException(
          requestOptions: req,
          response: Response(
            requestOptions: req,
            statusCode: 404,
            data: {'error': 'property_trashed'},
          ),
        ),
      );
      expect(plainError(trashed), contains('Recently deleted on Home'));
      expect(plainError(trashed), isNot(contains('->')));

      final unknown = ApiFailure.fromDio(
        DioException(
          requestOptions: req,
          response: Response(
            requestOptions: req,
            statusCode: 409,
            data: {'error': 'internal_race_condition'},
          ),
        ),
      );
      expect(plainError(unknown), isNot(contains('internal_race_condition')));
      expect(plainError(unknown), isNot(contains('[internal_race_condition]')));
    });

    testWidgets('SignInScreen has clickable Terms and Privacy links', (tester) async {
      await tester.pumpWidget(app(const SignInScreen()));
      await tester.pumpAndSettle();

      expect(find.text(t.termsOfService), findsOneWidget);
      expect(find.text(t.settingsPrivacyPolicy), findsOneWidget);
      expect(
        tester.widget<TextButton>(find.widgetWithText(TextButton, t.termsOfService)).style,
        kiviloTertiaryStyle(
          tester.element(find.widgetWithText(TextButton, t.termsOfService)),
        ),
      );
    });

    testWidgets('PropertyDetailsScreen passes enabled to KiviloSelectField, saves when editable, and confirms with KiviloDrawer', (tester) async {
      final api = _FakeSecondaryApi();
      const overview = PropertyOverview(
        id: 'prop-1',
        address: '12 Pine',
        line1: '12 Pine',
        postalCode: '123456',
        propertyType: 'PRIVATE_NON_LANDED',
        state: 'ACTIVE',
        stage: 'ACTIVE',
        stageLabel: 'Active',
        canOpenTimeline: false,
        canEditPropertyDetails: true,
        terms: [],
      );

      await tester.pumpWidget(
        app(PropertyDetailsScreen(property: overview, api: api)),
      );
      await tester.pumpAndSettle();

      final select = tester.widget<KiviloSelectField<String>>(
        find.byType(KiviloSelectField<String>),
      );
      expect(select.enabled, isTrue);

      await tester.dragUntilVisible(
        find.widgetWithText(FilledButton, t.saveDetails),
        find.byType(Scrollable).first,
        const Offset(0, -250),
      );
      await tester.pumpAndSettle();
      final save = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, t.saveDetails),
      );
      expect(save.onPressed, isNotNull);

      await tester.ensureVisible(find.widgetWithText(FilledButton, t.saveDetails));
      await tester.tap(find.widgetWithText(FilledButton, t.saveDetails));
      await tester.pumpAndSettle();
      expect(find.byType(KiviloDrawer), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
    });

    testWidgets('TenancyDetailsScreen excludes property fields, hides Save when term is locked, and confirms with KiviloDrawer', (tester) async {
      final api = _FakeSecondaryApi();
      const overview = PropertyOverview(
        id: 'prop-1',
        address: '12 Pine',
        line1: '12 Pine',
        postalCode: '123456',
        propertyType: 'PRIVATE_NON_LANDED',
        state: 'ACTIVE',
        stage: 'ACTIVE',
        stageLabel: 'Active',
        canOpenTimeline: false,
        canEditPropertyDetails: true,
        terms: [],
      );
      const lockedTerm = PropertyTerm(
        tenancyId: 'tenancy-1',
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2027-01-01T00:00:00.000Z',
        tenant: 'Sam',
        landlord: 'Lim',
        reports: [],
        canEditDetails: false,
      );

      await tester.pumpWidget(
        app(TenancyDetailsScreen(property: overview, term: lockedTerm, api: api)),
      );
      await tester.pumpAndSettle();

      expect(find.byType(KiviloSelectField<String>), findsNothing);
      expect(find.widgetWithText(TextFormField, t.newAddress), findsNothing);
      expect(find.widgetWithText(FilledButton, t.saveDetails), findsNothing);

      const editableTerm = PropertyTerm(
        tenancyId: 'tenancy-1',
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2027-01-01T00:00:00.000Z',
        tenant: 'Sam',
        landlord: 'Lim',
        reports: [],
        canEditDetails: true,
      );
      await tester.pumpWidget(
        app(TenancyDetailsScreen(property: overview, term: editableTerm, api: api)),
      );
      await tester.pumpAndSettle();

      await tester.dragUntilVisible(
        find.widgetWithText(FilledButton, t.saveDetails),
        find.byType(Scrollable).first,
        const Offset(0, -250),
      );
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.widgetWithText(FilledButton, t.saveDetails));
      await tester.tap(find.widgetWithText(FilledButton, t.saveDetails));
      await tester.pumpAndSettle();
      expect(find.byType(KiviloDrawer), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
    });

    testWidgets('TenancyAccessScreen leaves lead null when absent from availableMembers', (tester) async {
      final api = _FakeSecondaryApi()
        ..accessData = const TenancyAccess(
          tenancyId: 'tenancy-1',
          visibility: 'SHARED',
          canManageAccess: true,
          canManageAssignment: true,
          agency: {'id': 'ag-1', 'name': 'Team One'},
          leadAgent: AccessAgent(
            id: 'former-lead',
            name: 'Former',
            email: 'former@example.test',
          ),
          availableMembers: [
            AccessAgent(id: 'cur-1', name: 'Current', email: 'cur@example.test'),
          ],
          collaborators: [],
        );

      await tester.pumpWidget(
        app(
          TenancyAccessScreen(
            tenancyId: 'tenancy-1',
            property: '12 Pine',
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text(t.accessAssignMembers));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      final select = tester.widget<KiviloSelectField<String?>>(
        find.byType(KiviloSelectField<String?>),
      );
      expect(select.value, isNull);
    });

    testWidgets('RenewalScreen allows blank rent and deposit', (tester) async {
      final api = _FakeSecondaryApi()
        ..renewalData = {
          'property': '12 Pine',
          'tenant': 'Sam',
          'startDate': '2026-01-01T00:00:00.000Z',
          'endDate': '2027-01-01T00:00:00.000Z',
          'monthlyRent': '3200',
          'deposit': '3200',
          'preservesBlankAmounts': true,
          'collaborators': <dynamic>[],
        };

      await tester.pumpWidget(app(RenewalScreen(tenancyId: 'tenancy-1', api: api)));
      await tester.pumpAndSettle();

      expect(find.text(t.leaveBlankOrZeroIfNone), findsNWidgets(2));
      for (final finder in [find.byType(TextFormField).first, find.byType(TextFormField).at(1)]) {
        await tester.enterText(finder, '');
      }
      await tester.pump();
      await tester.dragUntilVisible(
        find.text(t.createRenewal),
        find.byType(Scrollable).first,
        const Offset(0, -200),
      );
      await tester.tap(find.text(t.createRenewal));
      await tester.pumpAndSettle();
      expect(api.calls, contains('createRenewal::'));
    });

    testWidgets('BillingScreen highlights unlimited properties, 100/mo AI credits, 50 GB storage, safe empty seats, and kiviloTertiary footer links', (tester) async {
      final api = _FakeSecondaryApi();
      final billing = _TestBilling();

      await tester.pumpWidget(app(BillingScreen(api: api, billing: billing)));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('Unlimited active properties'), findsOneWidget);
      expect(find.text('100/mo AI staging credits, 50 GB storage'), findsOneWidget);
      expect(find.textContaining('25 active properties'), findsNothing);
      expect(find.textContaining('unlimited client checks'), findsNothing);
      await tester.dragUntilVisible(
        find.text('Terms of Use'),
        find.byType(Scrollable).first,
        const Offset(0, -200),
      );
      expect(
        tester.widget<TextButton>(find.widgetWithText(TextButton, 'Terms of Use')).style,
        kiviloTertiaryStyle(
          tester.element(find.widgetWithText(TextButton, 'Terms of Use')),
        ),
      );

      final emptyBilling = _TestBilling(
        onStatus: (_) async => const StoreBillingStatus(
          products: [],
          canPurchase: true,
          canManageBilling: true,
          seats: 1,
          seatsNeeded: 1,
          activeProperties: 2,
          limit: 5,
          pro: false,
        ),
      );
      await tester.pumpWidget(
        app(BillingScreen(key: const ValueKey('empty'), api: api, billing: emptyBilling)),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });

    test('KiviloTheme uses pinkDark for bottom navigation selectedItemColor', () {
      expect(
        buildKiviloTheme().bottomNavigationBarTheme.selectedItemColor,
        KiviloColors.pinkDark,
      );
    });

    testWidgets('PartyHomeCard uses localized party strings cleanly', (tester) async {
      final api = _FakeSecondaryApi();
      await tester.pumpWidget(
        app(
          Scaffold(
            body: SingleChildScrollView(
              child: PartyHomeCard(
                tenancy: const TenancySummary(
                  id: 't-1',
                  role: 'TENANT',
                  propertyId: 'p-1',
                  property: '12 Pine',
                  postalCode: '123456',
                  landlord: 'Lim',
                  tenant: 'Sam',
                  startDate: '2026-01-01T00:00:00.000Z',
                  endDate: '2027-01-01T00:00:00.000Z',
                  maintenanceCases: 0,
                  inspections: 1,
                  latestReportId: 'i-1',
                  latestReportKind: 'CHECK_IN',
                  latestReportStatus: 'AWAITING_SIGNATURE',
                ),
                party: 'TENANT',
                api: api,
                onOpen: (_) async {},
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text(t.partyLandlordLine('Lim')), findsOneWidget);
      expect(find.text(t.partyWaitingForSignatures), findsOneWidget);
      expect(find.text(t.partyDocumentsDetail), findsOneWidget);
      expect(find.text(t.partyRepairsAndHome), findsOneWidget);
      expect(find.text(t.partyRepairsTenantDetail), findsOneWidget);
    });

    test('ARB files have strict key/placeholder parity and zero em dashes', () {
      final en = jsonDecode(File('lib/l10n/app_en.arb').readAsStringSync())
          as Map<String, dynamic>;
      final zh = jsonDecode(File('lib/l10n/app_zh.arb').readAsStringSync())
          as Map<String, dynamic>;
      final th = jsonDecode(File('lib/l10n/app_th.arb').readAsStringSync())
          as Map<String, dynamic>;

      final enKeys = en.keys.where((k) => !k.startsWith('@')).toSet();
      final zhKeys = zh.keys.where((k) => !k.startsWith('@')).toSet();
      final thKeys = th.keys.where((k) => !k.startsWith('@')).toSet();

      expect(zhKeys, enKeys);
      expect(thKeys, enKeys);

      final placeholderPattern = RegExp(r'\{([a-zA-Z0-9_]+)\}');
      for (final key in enKeys) {
        final enStr = en[key] as String;
        final zhStr = zh[key] as String;
        final thStr = th[key] as String;
        expect(enStr, isNot(contains('\u2014')), reason: 'em dash in en[$key]');
        expect(zhStr, isNot(contains('\u2014')), reason: 'em dash in zh[$key]');
        expect(thStr, isNot(contains('\u2014')), reason: 'em dash in th[$key]');

        final meta = en['@$key'] as Map<String, dynamic>?;
        final expectedPlaceholders =
            ((meta?['placeholders'] as Map<String, dynamic>?)?.keys.toSet()) ??
            placeholderPattern.allMatches(enStr).map((m) => m.group(1)!).toSet();
        expect(
          placeholderPattern.allMatches(zhStr).map((m) => m.group(1)!).toSet(),
          expectedPlaceholders,
          reason: 'zh placeholder mismatch on $key',
        );
        expect(
          placeholderPattern.allMatches(thStr).map((m) => m.group(1)!).toSet(),
          expectedPlaceholders,
          reason: 'th placeholder mismatch on $key',
        );
      }
    });
  });
}
