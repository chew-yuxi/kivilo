import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:kivilo/models/cdd.dart';
import 'package:kivilo/models/cea.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/cdd_screen.dart';
import 'package:kivilo/screens/cea_compliance_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/screens/new_tenancy_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/renewal_screen.dart';
import 'package:kivilo/screens/signature_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/document_file.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

TenancyCeaPack _samplePack({bool isHdb = false}) => TenancyCeaPack.fromJson({
  'tenancyId': 'tenancy-sg-1',
  'propertyId': 'prop-sg-1',
  'applicable': true,
  'isHdb': isHdb,
  'propertyType': isHdb ? 'HDB' : 'PRIVATE_NON_LANDED',
  'country': 'SG',
  'defaults': {
    'propertyAddress': isHdb
        ? 'Blk 231 Bishan Street 23 #10-120, 570231'
        : '8 Scotts Road #16-06, 228238',
    'rentalStartDate': '2026-06-01',
    'rentalEndDate': '2028-05-31',
    'monthlyRent': '4500',
    'landlord': {
      'id': 'll-1',
      'name': 'Tan Mei Ling',
      'email': 'mei@example.com',
      'phone': '+6591234567',
    },
    'tenant': {
      'id': 'tn-1',
      'name': 'Alex Rivera',
      'email': 'alex@example.com',
      'phone': '+6598765432',
    },
    'estateAgent': {
      'name': 'Cairnhill Realty Pte Ltd',
      'licenceNo': 'L3009999A',
      'address': '10 Marina Boulevard #12-01, Singapore 018983',
    },
    'salesperson': {
      'name': 'Lim Jia Hao',
      'registrationNo': 'R012345A',
      'telephone': '+6590001111',
    },
  },
  'agreements': const [],
  'checklist': null,
  'cddCases': const [],
  'summary': {
    'agreementsTotal': 0,
    'agreementsCompleted': 0,
    'agreementsAwaitingSignature': 0,
    'checklistStatus': 'NOT_STARTED',
    'checklistOccupierCount': 0,
    'checklistEvidenceCount': 0,
    'cddTotal': 0,
    'cddCompleted': 0,
    'overallReady': false,
  },
});

class _FakeDocumentFile extends DocumentFile {
  final List<(String url, String fileName, String mimeType)> opened = [];

  @override
  Future<void> open(
    BuildContext context, {
    required String url,
    required String fileName,
    required String mimeType,
  }) async {
    opened.add((url, fileName, mimeType));
  }
}

class _FakeCeaApi extends Api {
  _FakeCeaApi({
    this.isHdb = false,
    this.country = 'SG',
    this.currency = 'SGD',
    this.cddCasesOverride,
    this.checklistOverride,
  }) : super(attachAuth: false);

  final bool isHdb;
  final String country;
  final String currency;
  final List<Map<String, dynamic>>? cddCasesOverride;
  final CeaRentalChecklist? checklistOverride;
  final List<Map<String, dynamic>> createdAgreements = [];
  final List<Map<String, dynamic>> updatedAgreements = [];
  final List<Map<String, dynamic>> signedAgreements = [];
  final List<Map<String, dynamic>> savedChecklists = [];
  final List<Map<String, dynamic>> signedChecklists = [];
  final List<Map<String, dynamic>> createdTenancies = [];
  final List<Map<String, dynamic>> renewalRequests = [];
  final List<Map<String, dynamic>> evidenceUploadRequests = [];

  @override
  Future<TenancyCeaPack> tenancyCeaPack(String tenancyId) async {
    final base = _samplePack(isHdb: isHdb);
    if (cddCasesOverride == null) return base;
    return TenancyCeaPack(
      tenancyId: base.tenancyId,
      propertyId: base.propertyId,
      applicable: base.applicable,
      isHdb: base.isHdb,
      propertyType: base.propertyType,
      country: base.country,
      defaults: base.defaults,
      agreements: base.agreements,
      checklist: base.checklist,
      cddCases: [for (final j in cddCasesOverride!) CeaPackCddItem.fromJson(j)],
      summary: base.summary,
    );
  }

  @override
  Future<CeaAgencyAgreement> updateCeaAgreement(
    String id,
    Map<String, dynamic> body,
  ) async {
    updatedAgreements.add(body);
    return CeaAgencyAgreement.fromJson({
      'id': id,
      'tenancyId': 'tenancy-sg-1',
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'formCode': body['formCode'] ?? 'FORM_3',
      'formNumber': ((body['formCode'] as String?) ?? 'FORM_3').replaceFirst(
        'FORM_',
        '',
      ),
      'exclusive': body['formCode'] == 'FORM_7' || body['formCode'] == 'FORM_8',
      'clientRole': 'LANDLORD',
      'status': body['action'] == 'void' ? 'VOIDED' : 'DRAFT',
      'isRenewalAgreement': body['isRenewalAgreement'] ?? false,
      'agreementDate': body['agreementDate'] ?? '2026-06-01',
      'signingRound': 1,
      'hasPdf': false,
      'payload': {
        'clients': body['clients'] ?? const [],
        'estateAgent': body['estateAgent'] ?? const {},
        'propertyDescription': body['propertyDescription'] ?? '8 Scotts Road',
        'commencementOnAgreementDate': true,
        'commission': body['commission'] ?? const {},
        'disclosure': body['disclosure'] ?? const {},
        'coBroking': body['coBroking'] ?? const {'allowed': true},
        'salesperson': body['salesperson'] ?? const {},
      },
      'salespersonSignature': null,
      'clientSignatures': const [],
    });
  }

  @override
  Future<CeaAgencyAgreement> signCeaAgreement(
    String id,
    Map<String, dynamic> body,
  ) async {
    signedAgreements.add(body);
    return CeaAgencyAgreement.fromJson({
      'id': id,
      'tenancyId': 'tenancy-sg-1',
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'formCode': 'FORM_3',
      'formNumber': '3',
      'exclusive': false,
      'clientRole': 'LANDLORD',
      'status': 'AWAITING_SIGNATURE',
      'isRenewalAgreement': false,
      'agreementDate': '2026-06-01',
      'signingRound': 1,
      'hasPdf': false,
      'payload': {
        'clients': const [
          {
            'slot': 1,
            'name': 'Tan Mei Ling',
            'idNumberLast4': '567D',
            'idNumberMasked': '*****567D',
            'address': '8 Scotts Road',
            'hasInterpreter': true,
            'interpreterName': 'Siti Interpreter',
            'interpreterIdNumberLast4': '999Z',
            'interpreterIdNumberMasked': '*****999Z',
          },
        ],
        'estateAgent': const {
          'name': 'Cairnhill Realty Pte Ltd',
          'licenceNo': 'L3009999A',
          'address': '10 Marina Boulevard',
        },
        'propertyDescription': '8 Scotts Road',
        'commencementOnAgreementDate': true,
        'commission': const {
          'leasePeriod': '24 months',
          'mode': 'RENT_EQUIVALENT',
          'rentEquivalent': '1 month',
          'gstPayable': true,
        },
        'disclosure': const {'hasConflict': false},
        'coBroking': const {'allowed': true},
        'salesperson': const {
          'capacity': 'SALESPERSON',
          'name': 'Lim Jia Hao',
          'idNumberLast4': '888K',
          'idNumberMasked': '*****888K',
          'address': '10 Marina Boulevard',
          'registrationNo': 'R012345A',
          'telephone': '+6590001111',
        },
      },
      'salespersonSignature': null,
      'clientSignatures': const [
        {'slot': 1, 'signerName': 'Tan Mei Ling', 'signingMethod': 'IN_PERSON'},
      ],
    });
  }

  @override
  Future<CeaRentalChecklist?> ceaChecklist(String tenancyId) async =>
      checklistOverride;

  @override
  Future<({CeaRentalChecklist checklist, List<CeaSigningLink> signingLinks})>
  signCeaChecklist(String tenancyId, Map<String, dynamic> body) async {
    signedChecklists.add(body);
    return (
      checklist: CeaRentalChecklist.fromJson({
        'id': 'chk-1',
        'tenancyId': tenancyId,
        'propertyId': 'prop-sg-1',
        'agentId': 'agent-1',
        'status': body['role'] == 'RECALL' ? 'DRAFT' : 'AWAITING_SIGNATURE',
        'hasScSpr': true,
        'hasForeigner': false,
        'checks': const {},
        'occupiers': const [],
        'evidenceFiles': const [],
        'signingRound': body['role'] == 'RECALL' ? 2 : 1,
        'hasPdf': false,
      }),
      signingLinks: const <CeaSigningLink>[],
    );
  }

  @override
  Future<CeaChecklistEvidenceUploadTarget> ceaChecklistEvidenceUploadUrl(
    String tenancyId,
    Map<String, dynamic> body,
  ) async {
    evidenceUploadRequests.add(body);
    return const CeaChecklistEvidenceUploadTarget(
      checklistId: 'chk-1',
      storagePath: 'cea/chk-1/proof.png',
      signedUrl: 'https://storage.example/upload',
    );
  }

  @override
  Future<void> uploadBytesToSignedUrl(
    String signedUrl,
    Uint8List bytes,
    String contentType,
  ) async {}

  @override
  Future<CeaRentalChecklist> registerCeaChecklistEvidence(
    String tenancyId,
    Map<String, dynamic> body,
  ) async => CeaRentalChecklist.fromJson({
    'id': 'chk-1',
    'tenancyId': tenancyId,
    'propertyId': 'prop-sg-1',
    'agentId': 'agent-1',
    'status': 'DRAFT',
    'hasScSpr': false,
    'hasForeigner': false,
    'checks': const {},
    'occupiers': const [],
    'evidenceFiles': [
      {
        'id': 'ev-1',
        'clientId': body['clientId'],
        'storagePath': body['storagePath'],
        'fileName': body['fileName'],
        'mimeType': body['mimeType'],
        'byteSize': body['byteSize'],
        'uploadedById': 'agent-1',
      },
    ],
    'signingRound': 1,
    'hasPdf': false,
  });

  @override
  Future<PropertyOverview> propertyOverview(String id) async =>
      const PropertyOverview(
        id: 'prop-sg-1',
        address: '8 Scotts Road #16-06, 228238',
        line1: '8 Scotts Road',
        unit: '#16-06',
        postalCode: '228238',
        propertyType: 'PRIVATE_NON_LANDED',
        country: 'SG',
        currency: 'SGD',
        state: 'ACTIVE',
        stage: 'RUNNING',
        stageLabel: 'Running',
        canOpenTimeline: true,
        canEditPropertyDetails: true,
        terms: [
          PropertyTerm(
            tenancyId: 'ten-new',
            tenant: 'New Tenant',
            landlord: 'Tan Mei Ling',
            startDate: '2026-06-01',
            endDate: '2028-05-31',
            canRenew: true,
            reports: [],
          ),
          PropertyTerm(
            tenancyId: 'ten-old',
            tenant: 'Old Tenant',
            landlord: 'Tan Mei Ling',
            startDate: '2024-06-01',
            endDate: '2026-05-31',
            canEditDetails: true,
            reports: [],
          ),
        ],
      );

  @override
  Future<CddCase> cddCase(String id) async => CddCase.fromJson({
    'id': id,
    'reference': 'CDD-1001',
    'status': 'NEEDS_REVIEW',
    'clientRole': 'LANDLORD',
    'client': {'name': 'Acme Holdings Pte Ltd', 'email': 'ops@acme.sg'},
    'particulars': {
      'legalName': 'Acme Holdings Pte Ltd',
      'idType': 'COMPANY_REGISTRATION',
      'idNumber': '*****123A',
      'nationality': 'Singapore',
      'dateOfBirth': null,
      'address': '10 Marina Boulevard',
      'pepDeclared': false,
      'pepDetails': null,
      'submittedInPerson': false,
      'idSighted': false,
    },
    'screeningRuns': const [],
    'riskQuestions': const [],
  });

  @override
  Future<CeaAgencyAgreement> createCeaAgreement(
    String tenancyId,
    Map<String, dynamic> body,
  ) async {
    createdAgreements.add(body);
    return CeaAgencyAgreement.fromJson({
      'id': 'agr-1',
      'tenancyId': tenancyId,
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'agencyId': null,
      'formCode': body['formCode'],
      'formNumber': (body['formCode'] as String).replaceFirst('FORM_', ''),
      'exclusive': body['formCode'] == 'FORM_7' || body['formCode'] == 'FORM_8',
      'clientRole':
          body['formCode'] == 'FORM_3' || body['formCode'] == 'FORM_7'
          ? 'LANDLORD'
          : 'TENANT',
      'status': 'DRAFT',
      'isRenewalAgreement': body['isRenewalAgreement'] ?? false,
      'renewalOrdinal': body['renewalOrdinal'],
      'agreementDate': body['agreementDate'],
      'commencementDate': body['commencementDate'],
      'expiryDate': body['expiryDate'],
      'signingRound': 1,
      'contentHash': null,
      'hasPdf': false,
      'payload': {
        ...body,
        'clients': [
          for (final c in (body['clients'] as List))
            {
              ...(c as Map<String, dynamic>),
              'idNumberLast4': '567D',
              'idNumberMasked': '*****567D',
            },
        ],
        'salesperson': {
          ...(body['salesperson'] as Map<String, dynamic>),
          'idNumberLast4': null,
          'idNumberMasked': null,
        },
      },
      'salespersonSignature': null,
      'clientSignatures': const [],
    });
  }

  @override
  Future<CeaRentalChecklist> saveCeaChecklist(
    String tenancyId,
    Map<String, dynamic> body,
  ) async {
    savedChecklists.add(body);
    return CeaRentalChecklist.fromJson({
      'id': 'chk-1',
      'tenancyId': tenancyId,
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'status': 'DRAFT',
      'hasScSpr': body['hasScSpr'],
      'hasForeigner': body['hasForeigner'],
      'checks': body['checks'],
      'occupiers': [
        for (final occ in (body['occupiers'] as List))
          {
            'id': (occ as Map)['id'] ?? 'occ-1',
            ...occ,
          },
      ],
      'evidenceFiles': const [],
      'signingRound': 1,
      'hasPdf': false,
    });
  }

  @override
  Future<Map<String, dynamic>> createProperty({
    required String line1,
    required String postalCode,
    required String propertyType,
    String? unit,
    String? country,
    String? agencyId,
    String? landlordName,
    String? landlordEmail,
    int? bedrooms,
    int? bathrooms,
    int? areaSqft,
  }) async => {'id': 'prop-new', 'address': line1};

  @override
  Future<Map<String, dynamic>> createOngoingTenancy(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    createdTenancies.add(body);
    return {'id': 'tenancy-renew-1'};
  }

  @override
  Future<Map<String, dynamic>> renewal(String tenancyId) async => {
    'id': tenancyId,
    'property': country == 'MY'
        ? 'Arcoris Mont Kiara #12-03'
        : '8 Scotts Road #16-06',
    'tenant': 'Alex Rivera',
    'endDate': '2026-05-31',
    'monthlyRent': '4500',
    'deposit': '9000',
    'minorRepairCap': '200',
    'country': country,
    'currency': currency,
    'collaborators': const [],
    'rooms': const ['Living room', 'Kitchen'],
  };

  @override
  Future<String> createRenewal(
    String tenancyId,
    Map<String, dynamic> data,
  ) async {
    renewalRequests.add(data);
    return 'tenancy-renewed-2';
  }
}

Future<void> _pumpTightViewport(
  WidgetTester tester,
  Widget child, {
  required Brightness brightness,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(320, 640);
  addTearDown(tester.view.reset);

  final errors = <FlutterErrorDetails>[];
  final oldHandler = FlutterError.onError;
  FlutterError.onError = (details) {
    errors.add(details);
  };
  addTearDown(() => FlutterError.onError = oldHandler);

  await tester.pumpWidget(
    MaterialApp(
      theme: brightness == Brightness.dark
          ? buildKiviloDarkTheme()
          : buildKiviloTheme(),
      home: MediaQuery(
        data: const MediaQueryData(
          size: Size(320, 640),
          textScaler: TextScaler.linear(1.5),
        ),
        child: child,
      ),
    ),
  );
  await tester.pumpAndSettle();

  final overflowErrors = errors
      .where((e) => e.toString().contains('overflowed'))
      .toList();
  expect(
    overflowErrors,
    isEmpty,
    reason: 'Zero overflow required at 320x640 with 1.5x text scale ($brightness)',
  );
}

void main() {
  test('maxExclusiveExpiryDate enforces exact UTC 3-calendar-month statutory cap', () {
    expect(
      formatCeaIsoDate(maxExclusiveExpiryDate(DateTime.utc(2026, 1, 31))),
      '2026-04-30',
    );
    expect(
      formatCeaIsoDate(maxExclusiveExpiryDate(DateTime.utc(2026, 11, 30))),
      '2027-02-28',
    );
    expect(
      formatCeaIsoDate(maxExclusiveExpiryDate(DateTime.utc(2027, 11, 30))),
      '2028-02-29',
    );
    expect(
      formatCeaIsoDate(maxExclusiveExpiryDate(DateTime.utc(2026, 6, 15))),
      '2026-09-15',
    );
  });

  testWidgets('CeaComplianceScreen renders Private SG and HDB SG guidance cleanly', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    // Private SG
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaComplianceScreen(
          tenancyId: 'tenancy-sg-1',
          api: _FakeCeaApi(isHdb: false),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('CEA Forms & Compliance'), findsOneWidget);
    expect(find.textContaining('Private lease:'), findsOneWidget);
    expect(find.text('Estate agency agreement'), findsOneWidget);
    expect(find.text('Occupier & pass checklist'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Client due diligence'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Client due diligence'), findsOneWidget);
    expect(find.textContaining('Exempt for HDB residential lease'), findsNothing);

    // HDB SG
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloDarkTheme(),
        home: CeaComplianceScreen(
          key: const ValueKey('hdb-cea-hub'),
          tenancyId: 'tenancy-sg-1',
          api: _FakeCeaApi(isHdb: true),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.textContaining('Exempt for HDB residential lease'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(
      find.textContaining('Exempt for HDB residential lease'),
      findsOneWidget,
    );
  });

  testWidgets('CeaAgreementEditorScreen supports Form 3 and Form 7 with 3-month statutory cap', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi();
    final pack = _samplePack();
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaAgreementEditorScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          api: api,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Form 3'), findsOneWidget);
    expect(find.text('Form 7'), findsOneWidget);
    expect(find.text('Exclusive expiry date'), findsNothing);

    // Switch to Form 7 (Exclusive Landlord)
    await tester.tap(find.text('Form 7'));
    await tester.pumpAndSettle();
    expect(find.text('Exclusive expiry date'), findsOneWidget);
    expect(find.textContaining('max 3 calendar months'), findsOneWidget);

    // Fill client ID and expected rental in words, then save draft
    await tester.scrollUntilVisible(
      find.widgetWithText(TextFormField, 'NRIC, FIN, Passport or UEN'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'NRIC, FIN, Passport or UEN'),
      'S1234567D',
    );
    await tester.scrollUntilVisible(
      find.widgetWithText(TextFormField, 'Expected rental in words'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Expected rental in words'),
      'Four Thousand Five Hundred',
    );
    await tester.scrollUntilVisible(
      find.widgetWithText(
        TextFormField,
        'Salesperson NRIC, FIN, Passport or UEN',
      ),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(
      find.widgetWithText(
        TextFormField,
        'Salesperson NRIC, FIN, Passport or UEN',
      ),
      'S8881112D',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
    await tester.pumpAndSettle();

    expect(api.createdAgreements, hasLength(1));
    expect(api.createdAgreements.single['formCode'], 'FORM_7');
    expect(api.createdAgreements.single['expiryDate'], isNotNull);
    final commission =
        api.createdAgreements.single['commission'] as Map<String, dynamic>;
    expect(commission['rentEquivalent'], '1 month');
    final expectedRental =
        api.createdAgreements.single['expectedRental'] as Map<String, dynamic>;
    expect(expectedRental['period'], 'month');
  });

  testWidgets('CeaChecklistScreen adds occupiers, preserves residency toggles non-destructively, clears foreigner pass fields on SC switch, and saves verification portal', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi();
    final pack = _samplePack();
    final openedUrls = <Uri>[];
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaChecklistScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          isHdb: false,
          api: api,
          onOpenUrl: (uri) async => openedUrls.add(uri),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Blank checklist must not blindly assume a FOREIGNER occupier.
    expect(find.text('Alex Rivera'), findsNothing);

    // Add first occupier as Foreigner with Digital LTP -> auto-selects FileSG (Digital LTP).
    await tester.scrollUntilVisible(
      find.text('Add occupier'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Add occupier'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Digital Long-Term Pass (LTP) via FileSG'),
      200,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.tap(find.text('Digital Long-Term Pass (LTP) via FileSG'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await tester.pumpAndSettle();
    expect(find.text('Alex Rivera'), findsOneWidget);
    expect(find.textContaining('FileSG (Digital LTP)'), findsOneWidget);

    // Edit Alex Rivera from Foreigner to SC -> clears digital LTP / expiry, sets ICA_NRIC,
    // and non-destructively enables SC without silently turning off Foreigner.
    await tester.tap(find.byIcon(Icons.edit_outlined));
    await tester.pumpAndSettle();
    await tester.tap(find.text('SC'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await tester.pumpAndSettle();
    expect(find.textContaining('ICA (NRIC)'), findsOneWidget);

    // Tap ICA portal link (Long-Term Pass spelled out on first mention)
    await tester.scrollUntilVisible(
      find.text('ICA NRIC / Long-Term Pass (LTP) Check'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('ICA NRIC / Long-Term Pass (LTP) Check'));
    await tester.pumpAndSettle();
    expect(openedUrls, hasLength(1));
    expect(openedUrls.single.host, 'eservices.ica.gov.sg');

    // Save checklist and confirm non-destructive residency + cleared foreigner pass fields.
    await tester.tap(find.widgetWithText(FilledButton, 'Save checklist'));
    await tester.pumpAndSettle();
    expect(api.savedChecklists, hasLength(1));
    final savedOccs = api.savedChecklists.single['occupiers'] as List;
    expect(savedOccs.length, 1);
    final occ = savedOccs.single as Map<String, dynamic>;
    expect(occ['residency'], 'SC');
    expect(occ['idOrPassType'], 'NRIC');
    expect(occ['isDigitalLtp'], isFalse);
    expect(occ['passExpiryDate'], isNull);
    expect(occ['passportExpiryDate'], isNull);
    expect(occ['verificationPortal'], 'ICA_NRIC');
    expect(api.savedChecklists.single['hasScSpr'], isTrue);
    expect(api.savedChecklists.single['hasForeigner'], isTrue);
  });

  testWidgets('NewPropertyScreen offers Renew a tenancy goal with country-neutral subtitle', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi();
    NewPropertyResult? created;
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                created = await Navigator.of(context).push<NewPropertyResult>(
                  MaterialPageRoute(
                    builder: (_) => NewPropertyScreen(api: api, country: 'SG'),
                  ),
                );
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();

    expect(find.text('Renew a tenancy'), findsOneWidget);
    expect(
      find.text('Upload renewal agreement and prepare lease forms'),
      findsOneWidget,
    );
    await tester.tap(find.text('Renew a tenancy'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Next'));
    await tester.pumpAndSettle();

    expect(find.text('Have the renewal tenancy agreement?'), findsOneWidget);
    await tester.tap(find.text('Not yet, enter manually'));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Street address'),
      '8 Scotts Road',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Postal code'),
      '228238',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Next'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Create & add renewal'));
    await tester.pumpAndSettle();

    expect(created?.goal, NewPropertyGoal.renewal);
  });

  testWidgets('NewTenancyScreen in renewal mode sets isRenewal, pops tenancyId, and hides CEA copy in Malaysia', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi();
    Object? poppedResult;
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                poppedResult = await Navigator.of(context).push<Object?>(
                  MaterialPageRoute(
                    builder: (_) => NewTenancyScreen(
                      api: api,
                      propertyId: 'prop-sg-1',
                      address: '8 Scotts Road #16-06',
                      currency: 'SGD',
                      country: 'SG',
                      isRenewal: true,
                      defaultLandlordName: 'Tan Mei Ling',
                    ),
                  ),
                );
              },
              child: const Text('Launch SG'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Launch SG'));
    await tester.pumpAndSettle();

    expect(find.text('Renewal tenancy'), findsOneWidget);
    expect(find.textContaining('CEA forms'), findsWidgets);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Tenant name'),
      'Alex Rivera',
    );
    await tester.scrollUntilVisible(
      find.text('Save renewal & open CEA forms'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Save renewal & open CEA forms'));
    await tester.pumpAndSettle();

    expect(api.createdTenancies.single['isRenewal'], isTrue);
    expect(poppedResult, 'tenancy-renew-1');

    // Malaysia renewal must have zero CEA copy leak
    await tester.pumpWidget(
      MaterialApp(
        key: const ValueKey('my-renewal-tenancy'),
        theme: buildKiviloTheme(),
        home: NewTenancyScreen(
          api: api,
          propertyId: 'prop-my-1',
          address: 'Arcoris Mont Kiara',
          currency: 'MYR',
          country: 'MY',
          isRenewal: true,
          defaultLandlordName: 'Ahmad',
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('CEA'), findsNothing);
    expect(
      find.text('Save the renewed lease terms to track this tenancy.'),
      findsOneWidget,
    );
  });

  testWidgets('RenewalScreen supports SG Lease & CEA forms and hides CEA copy in Malaysia', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final sgApi = _FakeCeaApi(country: 'SG', currency: 'SGD');
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: RenewalScreen(tenancyId: 'tenancy-sg-1', api: sgApi),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Lease & CEA forms'), findsOneWidget);
    expect(find.text('New check-in'), findsOneWidget);

    await tester.tap(find.text('Lease & CEA forms'));
    await tester.pumpAndSettle();

    expect(find.text('Start with the rooms from the last check-in'), findsNothing);
    await tester.scrollUntilVisible(
      find.text('Renew lease & open CEA forms'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.ensureVisible(find.text('Renew lease & open CEA forms'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Renew lease & open CEA forms'));
    await tester.pumpAndSettle();

    expect(sgApi.renewalRequests.single['mode'], 'ONGOING');
    expect(find.byType(CeaComplianceScreen), findsOneWidget);

    // Malaysia RenewalScreen: zero CEA copy leak
    final myApi = _FakeCeaApi(country: 'MY', currency: 'MYR');
    await tester.pumpWidget(
      MaterialApp(
        key: const ValueKey('my-renewal'),
        theme: buildKiviloTheme(),
        home: RenewalScreen(tenancyId: 'tenancy-my-1', api: myApi),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Renew lease only'), findsOneWidget);
    expect(find.text('New check-in'), findsOneWidget);
    expect(find.textContaining('CEA'), findsNothing);
    await tester.tap(find.text('Renew lease only'));
    await tester.pumpAndSettle();
    expect(find.textContaining('CEA'), findsNothing);
  });

  test('sniffCeaEvidenceMime and normalizeCeaEvidenceFileName match magic bytes accurately', () {
    expect(
      sniffCeaEvidenceMime(Uint8List.fromList([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31])),
      'application/pdf',
    );
    expect(
      sniffCeaEvidenceMime(Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0])),
      'image/jpeg',
    );
    expect(
      sniffCeaEvidenceMime(
        Uint8List.fromList([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
      ),
      'image/png',
    );
    expect(
      sniffCeaEvidenceMime(
        Uint8List.fromList([
          0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
        ]),
      ),
      'image/webp',
    );
    expect(sniffCeaEvidenceMime(Uint8List.fromList([0x3C, 0x73, 0x76, 0x67])), isNull);

    expect(
      normalizeCeaEvidenceFileName('IMG_0001.HEIC', 'image/jpeg'),
      'IMG_0001.jpg',
    );
    expect(
      normalizeCeaEvidenceFileName('screenshot.jpg', 'image/png'),
      'screenshot.png',
    );
    expect(
      normalizeCeaEvidenceFileName('proof.pdf', 'application/pdf'),
      'proof.pdf',
    );
  });

  testWidgets('CeaChecklistScreen sniffs real bytes on upload, normalizes extension, and rejects unsupported bytes', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi();
    final pack = _samplePack();
    final pngBytes = Uint8List.fromList([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00,
    ]);
    final badBytes = Uint8List.fromList([0x3C, 0x68, 0x74, 0x6D, 0x6C]);
    var pickCount = 0;

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaChecklistScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          isHdb: false,
          api: api,
          pickEvidencePhoto: () async {
            pickCount++;
            if (pickCount == 1) {
              return XFile.fromData(
                badBytes,
                name: 'fake.jpg',
                path: 'fake.jpg',
              );
            }
            return XFile.fromData(
              pngBytes,
              name: 'IMG_1024.HEIC',
              path: 'IMG_1024.HEIC',
            );
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(
      find.text('Add screenshot'),
      250,
      scrollable: find.byType(Scrollable).first,
    );

    // First pick: invalid bytes rejected without calling API
    await tester.tap(find.text('Add screenshot'));
    await tester.pumpAndSettle();
    expect(api.evidenceUploadRequests, isEmpty);
    expect(find.textContaining('Unsupported file format'), findsWidgets);

    // Second pick: PNG magic bytes with .HEIC name normalized to .png & image/png
    await tester.tap(find.text('Add screenshot'));
    await tester.pumpAndSettle();
    expect(api.evidenceUploadRequests, hasLength(1));
    expect(api.evidenceUploadRequests.single['mimeType'], 'image/png');
    expect(api.evidenceUploadRequests.single['fileName'], 'IMG_1024.png');
  });

  testWidgets('CeaChecklistScreen validates occupiers and YES checks before opening verbatim RES declaration & HDB acknowledgement drawers', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi(isHdb: true);
    final blankDefaults = CeaPackDefaults.fromJson({
      'propertyAddress': 'Blk 231 Bishan Street 23 #10-120',
      'rentalStartDate': '2026-06-01',
      'rentalEndDate': '2028-05-31',
      'monthlyRent': '3200',
      'landlord': {'id': 'll-1', 'name': 'Tan Mei Ling'},
      'tenant': {'id': 'tn-1', 'name': 'Alex Rivera'},
      'estateAgent': {'name': '', 'licenceNo': '', 'address': ''},
      'salesperson': {'name': 'Lim Jia Hao', 'registrationNo': '', 'telephone': ''},
    });
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaChecklistScreen(
          tenancyId: 'tenancy-sg-1',
          defaults: blankDefaults,
          isHdb: true,
          api: api,
        ),
      ),
    );
    await tester.pumpAndSettle();

    // 1. Blank checklist blocks opening Declaration drawer until >=1 occupier & all applicable checks are YES.
    await tester.scrollUntilVisible(
      find.text('Landlord\'s Salesperson (RES) declaration'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.widgetWithText(TextButton, 'Sign in person').first);
    await tester.pumpAndSettle();
    expect(
      find.text('Add at least one tenant or occupier before signing the declaration.'),
      findsWidgets,
    );
    expect(find.text('DECLARATION'), findsNothing);

    // 2. Add 1 SC occupier and mark all 3 SC checks YES.
    final readyChecklist = CeaRentalChecklist.fromJson({
      'id': 'chk-ready',
      'tenancyId': 'tenancy-sg-1',
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'status': 'DRAFT',
      'hasScSpr': true,
      'hasForeigner': false,
      'checks': const {
        'sc1': {'checked': 'YES', 'remarks': ''},
        'sc2': {'checked': 'YES', 'remarks': ''},
        'sc3': {'checked': 'YES', 'remarks': ''},
        'fg1': {'checked': 'NA', 'remarks': ''},
        'fg2': {'checked': 'NA', 'remarks': ''},
        'fg3': {'checked': 'NA', 'remarks': ''},
      },
      'occupiers': const [
        {
          'id': 'occ-1',
          'fullName': 'Alex Rivera',
          'role': 'MAIN_TENANT',
          'residency': 'SC',
          'idOrPassType': 'NRIC',
          'verificationPortal': 'ICA_NRIC',
        },
      ],
      'evidenceFiles': const [],
      'signingRound': 1,
      'hasPdf': false,
    });
    await tester.pumpWidget(
      MaterialApp(
        key: const ValueKey('cea-checklist-ready'),
        theme: buildKiviloTheme(),
        home: CeaChecklistScreen(
          tenancyId: 'tenancy-sg-1',
          defaults: blankDefaults,
          isHdb: true,
          initialChecklist: readyChecklist,
          api: api,
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Tap Landlord's Salesperson (RES) declaration
    await tester.scrollUntilVisible(
      find.text('Landlord\'s Salesperson (RES) declaration'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.widgetWithText(TextButton, 'Sign in person').first);
    await tester.pumpAndSettle();

    // Verbatim DECLARATION visible; empty CEA Registration No. blocks continue (never submits 'Pending')
    expect(find.text('DECLARATION'), findsOneWidget);
    expect(find.textContaining('We declare that we have conducted'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Continue to sign'));
    await tester.pumpAndSettle();
    expect(find.text('Enter CEA Registration No.'), findsOneWidget);
    expect(find.byType(SignatureScreen), findsNothing);

    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();

    // Tap Landlord acknowledgement -> shows verbatim ACKNOWLEDGEMENT + HDB compliance sentence
    final signButtons = find.widgetWithText(TextButton, 'Sign in person');
    await tester.tap(signButtons.at(2));
    await tester.pumpAndSettle();
    expect(find.text('ACKNOWLEDGEMENT'), findsOneWidget);
    expect(
      find.textContaining('Where the property involved is a HDB flat'),
      findsOneWidget,
    );
  });

  testWidgets('CeaChecklistScreen freezes edits on AWAITING_SIGNATURE, offers Recall to draft, and opens uploaded proofs', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final checklist = CeaRentalChecklist.fromJson({
      'id': 'chk-1',
      'tenancyId': 'tenancy-sg-1',
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'status': 'AWAITING_SIGNATURE',
      'hasScSpr': true,
      'hasForeigner': false,
      'checks': const {},
      'occupiers': const [],
      'evidenceFiles': const [
        {
          'id': 'ev-1',
          'clientId': 'c1',
          'storagePath': 'cea/chk-1/ica.pdf',
          'fileName': 'ica-proof.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 2048,
          'uploadedById': 'agent-1',
        },
      ],
      'signingRound': 1,
      'hasPdf': false,
    });
    final freshWithUrl = CeaRentalChecklist.fromJson({
      'id': 'chk-1',
      'tenancyId': 'tenancy-sg-1',
      'propertyId': 'prop-sg-1',
      'agentId': 'agent-1',
      'status': 'AWAITING_SIGNATURE',
      'hasScSpr': true,
      'hasForeigner': false,
      'checks': const {},
      'occupiers': const [],
      'evidenceFiles': const [
        {
          'id': 'ev-1',
          'clientId': 'c1',
          'storagePath': 'cea/chk-1/ica.pdf',
          'fileName': 'ica-proof.pdf',
          'mimeType': 'application/pdf',
          'byteSize': 2048,
          'uploadedById': 'agent-1',
          'downloadUrl': 'https://storage.example/signed-ica.pdf',
        },
      ],
      'signingRound': 1,
      'hasPdf': false,
    });

    final api = _FakeCeaApi(checklistOverride: freshWithUrl);
    final docs = _FakeDocumentFile();
    final pack = _samplePack();
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaChecklistScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          isHdb: false,
          initialChecklist: checklist,
          api: api,
          documentFile: docs,
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Edits and uploads disabled while AWAITING_SIGNATURE
    expect(find.text('Save checklist'), findsNothing);
    expect(find.text('Add occupier'), findsNothing);
    expect(find.text('Upload verification proof'), findsNothing);

    // Tapping uploaded proof fetches fresh signed URL and opens it
    await tester.scrollUntilVisible(
      find.text('ica-proof.pdf'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('ica-proof.pdf'));
    await tester.pumpAndSettle();
    expect(docs.opened, hasLength(1));
    expect(docs.opened.single.$1, 'https://storage.example/signed-ica.pdf');

    // Recall to draft works when zero acknowledgements exist
    await tester.scrollUntilVisible(
      find.text('Recall to draft'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.ensureVisible(find.text('Recall to draft'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Recall to draft'));
    await tester.pumpAndSettle();
    expect(api.signedChecklists.single['role'], 'RECALL');
  });

  testWidgets('CeaAgreementEditorScreen requires Void confirmation and supports interpreter toggle', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi();
    final pack = _samplePack();
    final existing = CeaAgencyAgreement.fromJson({
      'id': 'agr-1',
      'tenancyId': pack.tenancyId,
      'propertyId': pack.propertyId,
      'agentId': 'agent-1',
      'formCode': 'FORM_3',
      'formNumber': '3',
      'exclusive': false,
      'clientRole': 'LANDLORD',
      'status': 'DRAFT',
      'isRenewalAgreement': false,
      'agreementDate': '2026-06-01',
      'signingRound': 1,
      'hasPdf': false,
      'payload': {
        'clients': const [
          {
            'slot': 1,
            'name': 'Tan Mei Ling',
            'idNumberLast4': '567D',
            'idNumberMasked': '*****567D',
            'address': '8 Scotts Road',
            'hasInterpreter': false,
          },
        ],
        'estateAgent': const {
          'name': 'Cairnhill Realty Pte Ltd',
          'licenceNo': 'L3009999A',
          'address': '10 Marina Boulevard',
        },
        'propertyDescription': '8 Scotts Road',
        'commencementOnAgreementDate': true,
        'commission': const {
          'leasePeriod': '24 months',
          'mode': 'RENT_EQUIVALENT',
          'rentEquivalent': '1 month',
          'gstPayable': true,
          'leaseRecord': 'Original lease record preserved',
        },
        'disclosure': const {'hasConflict': false},
        'coBroking': const {'allowed': true},
        'additionalTermsDate': '2026-06-01',
        'salesperson': const {
          'capacity': 'SALESPERSON',
          'name': 'Lim Jia Hao',
          'idNumberLast4': '888K',
          'idNumberMasked': '*****888K',
          'address': '10 Marina Boulevard',
          'registrationNo': 'R012345A',
          'telephone': '+6590001111',
        },
      },
      'salespersonSignature': null,
      'clientSignatures': const [],
    });

    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: CeaAgreementEditorScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          existing: existing,
          api: api,
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Void requires confirmation drawer
    await tester.tap(find.text('Void agreement'));
    await tester.pumpAndSettle();
    expect(find.text('Void this agreement?'), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();
    expect(api.updatedAgreements, isEmpty);

    // Enable interpreter toggle and verify interpreter fields appear & leaseRecord is preserved on save
    await tester.scrollUntilVisible(
      find.text('Client needs an interpreter'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.ensureVisible(find.text('Client needs an interpreter'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Client needs an interpreter'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Interpreter full name'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Interpreter full name'), findsOneWidget);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Interpreter full name'),
      'Siti Interpreter',
    );
    await tester.scrollUntilVisible(
      find.widgetWithText(TextFormField, 'Interpreter NRIC, FIN or Passport'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Interpreter NRIC, FIN or Passport'),
      'S9999999Z',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
    await tester.pumpAndSettle();

    expect(api.updatedAgreements, hasLength(1));
    final savedCommission =
        api.updatedAgreements.single['commission'] as Map<String, dynamic>;
    expect(savedCommission['leaseRecord'], 'Original lease record preserved');
    expect(api.updatedAgreements.single['additionalTermsDate'], '2026-06-01');
  });

  testWidgets('PropertyScreen shows CEA Forms & Compliance on all SG terms, Pack 3 shows Approved pill, and CDD maps COMPANY_REGISTRATION', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    final api = _FakeCeaApi(
      cddCasesOverride: const [
        {
          'id': 'cdd-high-1',
          'clientId': 'll-1',
          'clientName': 'Tan Mei Ling',
          'clientRole': 'LANDLORD',
          'partyRelation': 'CLIENT',
          'status': 'COMPLETE',
          'riskLevel': 'HIGHER',
          'approvedAt': '2026-06-02T10:00:00.000Z',
        },
      ],
    );

    // 1. PropertyScreen shows CEA Forms & Compliance on BOTH SG terms
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: PropertyScreen(propertyId: 'prop-sg-1', api: api),
      ),
    );
    await tester.pumpAndSettle();
    final propScroll = find.descendant(
      of: find.byType(ListView),
      matching: find.byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
      ),
    );
    expect(find.text('CEA Forms & Compliance'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.textContaining('Old Tenant'),
      250,
      scrollable: propScroll,
    );
    await tester.drag(propScroll, const Offset(0, -250));
    await tester.pumpAndSettle();
    expect(find.text('CEA Forms & Compliance'), findsAtLeastNWidgets(1));
    expect(find.textContaining('Old Tenant'), findsOneWidget);

    // 2. Pack 3 shows Approved pill for approved higher-risk case
    await tester.pumpWidget(
      MaterialApp(
        key: const ValueKey('cea-approved-pill'),
        theme: buildKiviloTheme(),
        home: CeaComplianceScreen(tenancyId: 'tenancy-sg-1', api: api),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Approved'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Approved'), findsOneWidget);

    // 3. CddCaseScreen maps COMPANY_REGISTRATION to UEN / Reg. No.
    await tester.pumpWidget(
      MaterialApp(
        key: const ValueKey('cdd-uen-label'),
        theme: buildKiviloTheme(),
        home: CddCaseScreen(id: 'cdd-uen-1', api: api),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('UEN / Reg. No.'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('UEN / Reg. No.'), findsOneWidget);
    expect(find.text('COMPANY_REGISTRATION'), findsNothing);
  });

  testWidgets(
    'CeaAgreementEditorScreen guards client ID reuse on role/name change, avoids 0 default rent, validates email, and sends salesperson ID',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(430, 932);
      addTearDown(tester.view.reset);

      // 1. Blank / 0 monthlyRent does NOT pre-fill '0' on Form 7.
      final zeroRentDefaults = CeaPackDefaults.fromJson({
        'propertyAddress': '10 Marina Blvd #39-01',
        'rentalStartDate': '2026-07-01',
        'rentalEndDate': '2028-06-30',
        'monthlyRent': '0',
        'landlord': {'id': 'l-1', 'name': 'Alice Tan', 'email': 'alice@example.com'},
        'tenant': {'id': 't-1', 'name': 'Bob Lim', 'email': 'bob@example.com'},
        'estateAgent': {
          'name': 'PropCo Pte Ltd',
          'licenceNo': 'L3009999A',
          'address': '100 Orchard Rd',
        },
        'salesperson': {
          'name': 'Agent Mei',
          'registrationNo': 'R012345A',
          'telephone': '+65 9123 4567',
        },
      });
      final api = _FakeCeaApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: CeaAgreementEditorScreen(
            tenancyId: 'tenancy-sg-1',
            defaults: zeroRentDefaults,
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Form 7'));
      await tester.pumpAndSettle();
      final rentField = find.widgetWithText(
        TextFormField,
        'Expected rental (SGD figures)',
      );
      await tester.scrollUntilVisible(
        rentField,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(tester.widget<TextFormField>(rentField).controller!.text, isEmpty);

      // 2. Client ID reuse guard on existing draft + email validation + salesperson ID.
      final existingDraft = CeaAgencyAgreement.fromJson({
        'id': 'agr-guard-1',
        'tenancyId': 'tenancy-sg-1',
        'propertyId': 'prop-1',
        'agentId': 'agent-1',
        'formCode': 'FORM_3',
        'formNumber': '3',
        'exclusive': false,
        'clientRole': 'LANDLORD',
        'status': 'DRAFT',
        'isRenewalAgreement': false,
        'agreementDate': '2026-06-01',
        'signingRound': 1,
        'hasPdf': false,
        'payload': {
          'clients': [
            {
              'slot': 1,
              'name': 'Alice Tan',
              'idNumberLast4': '567D',
              'idNumberMasked': '*****567D',
              'address': '10 Marina Blvd #39-01',
              'email': 'alice@example.com',
              'hasInterpreter': false,
            },
          ],
          'estateAgent': {
            'name': 'PropCo Pte Ltd',
            'licenceNo': 'L3009999A',
            'address': '100 Orchard Rd',
          },
          'propertyDescription': '10 Marina Blvd #39-01',
          'commencementOnAgreementDate': true,
          'commission': {
            'leasePeriod': '24 months',
            'mode': 'RENT_EQUIVALENT',
            'rentEquivalent': '1 month',
            'gstPayable': true,
            'gstTreatment': 'EXCLUSIVE',
            'renewalPayable': false,
          },
          'disclosure': {'hasConflict': false},
          'coBroking': {'allowed': true},
          'landlordWarranty': 'OWNER',
          'salesperson': {
            'capacity': 'SALESPERSON',
            'name': 'Agent Mei',
            'address': '100 Orchard Rd',
            'registrationNo': 'R012345A',
            'telephone': '+65 9123 4567',
          },
        },
        'clientSignatures': const [],
      });

      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('cea-guard'),
          theme: buildKiviloTheme(),
          home: CeaAgreementEditorScreen(
            tenancyId: 'tenancy-sg-1',
            defaults: zeroRentDefaults,
            existing: existingDraft,
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Initially same role + same name => 'On file (*****567D)' is shown.
      final idFieldFinder = find.widgetWithText(
        TextFormField,
        'NRIC, FIN, Passport or UEN',
      );
      await tester.scrollUntilVisible(
        idFieldFinder,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('On file (*****567D)'), findsOneWidget);

      // Renaming client invalidates ID reuse immediately and requires a new ID.
      final nameFieldFinder = find.widgetWithText(TextFormField, 'Full name');
      await tester.enterText(nameFieldFinder, 'Charlie Ng');
      await tester.pumpAndSettle();
      expect(find.text('On file (*****567D)'), findsNothing);

      // Invalid email is rejected on save.
      final emailFieldFinder = find.widgetWithText(
        TextFormField,
        'Email (for remote signing and signed copy)',
      );
      await tester.enterText(emailFieldFinder, 'not-an-email');
      await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
      await tester.pumpAndSettle();
      expect(find.text('Enter at least 4 characters'), findsOneWidget);
      expect(find.text('Enter a valid email address'), findsOneWidget);
      expect(api.updatedAgreements, isEmpty);

      // Restoring name and switching role from Landlord (Form 3) to Tenant (Form 4)
      // ALSO invalidates ID reuse.
      await tester.enterText(nameFieldFinder, 'Alice Tan');
      await tester.enterText(emailFieldFinder, 'alice@example.com');
      await tester.pumpAndSettle();
      expect(find.text('On file (*****567D)'), findsOneWidget);

      await tester.drag(find.byType(ListView).first, const Offset(0, 800));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Form 4'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Form 4'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        idFieldFinder,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('On file (*****567D)'), findsNothing);

      // Entering client ID and salesperson ID submits cleanly.
      await tester.enterText(idFieldFinder, 'S7654321Z');
      final spIdFinder = find.widgetWithText(
        TextFormField,
        'Salesperson NRIC, FIN, Passport or UEN',
      );
      await tester.scrollUntilVisible(
        spIdFinder,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(spIdFinder, 'S9998887A');
      await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
      await tester.pumpAndSettle();

      expect(api.updatedAgreements.length, 1);
      final sent = api.updatedAgreements.single;
      expect(
        (sent['salesperson'] as Map<String, dynamic>)['idNumber'],
        'S9998887A',
      );
    },
  );

  test('sgdAmountToWords handles whole dollars, cents, and currency prefixes cleanly', () {
    expect(stripSgdCurrencyPrefix('S\$4,500.50'), '4500.50');
    expect(stripSgdCurrencyPrefix('\$ 3,200'), '3200');
    expect(sgdAmountToWords('4500'), 'Four Thousand Five Hundred Only');
    expect(
      sgdAmountToWords('S\$4,500.50'),
      'Four Thousand Five Hundred and Cents Fifty Only',
    );
    expect(sgdAmountToWords('0'), '');
    expect(sgdAmountToWords('-100'), '');
  });

  testWidgets(
    'Pack 1 Round 3 fixes: salesperson rename guard, duplicate client email check, leaseRecord editing, fresh additionalTermsDate, and role swap on new draft',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(430, 932);
      addTearDown(tester.view.reset);

      final api = _FakeCeaApi();
      final pack = _samplePack();

      // 1. New draft: switching Form 3 -> Form 4 swaps slot 1 default to Tenant and clears typed ID.
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: CeaAgreementEditorScreen(
            tenancyId: pack.tenancyId,
            defaults: pack.defaults,
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.widgetWithText(TextFormField, 'Full name'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(
        tester
            .widget<TextFormField>(
              find.widgetWithText(TextFormField, 'Full name'),
            )
            .controller!
            .text,
        'Tan Mei Ling',
      );
      await tester.drag(find.byType(ListView).first, const Offset(0, 600));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Form 4'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.widgetWithText(TextFormField, 'Full name'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(
        tester
            .widget<TextFormField>(
              find.widgetWithText(TextFormField, 'Full name'),
            )
            .controller!
            .text,
        'Alex Rivera',
      );

      // Add co-client with duplicate email -> blocked on save!
      await tester.scrollUntilVisible(
        find.text('Add co-client'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Add co-client'));
      await tester.pumpAndSettle();
      final emailFields = find.widgetWithText(
        TextFormField,
        'Email (for remote signing and signed copy)',
      );
      await tester.enterText(emailFields.last, 'ALEX@EXAMPLE.COM');
      await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
      await tester.pumpAndSettle();
      expect(
        find.text('Each client must have a different email address'),
        findsWidgets,
      );
      expect(api.createdAgreements, isEmpty);

      // 2. Existing draft: salesperson rename invalidates On file ID, leaseRecord edits, and editing additionalTerms refreshes additionalTermsDate.
      final existingWithSpId = CeaAgencyAgreement.fromJson({
        'id': 'agr-sp-1',
        'tenancyId': pack.tenancyId,
        'propertyId': pack.propertyId,
        'agentId': 'agent-1',
        'formCode': 'FORM_3',
        'formNumber': '3',
        'exclusive': false,
        'clientRole': 'LANDLORD',
        'status': 'DRAFT',
        'isRenewalAgreement': false,
        'agreementDate': '2026-06-01',
        'updatedAt': '2026-06-02T08:00:00.000Z',
        'signingRound': 1,
        'hasPdf': false,
        'payload': {
          'clients': const [
            {
              'slot': 1,
              'name': 'Tan Mei Ling',
              'idNumberLast4': '567D',
              'idNumberMasked': '*****567D',
              'address': '8 Scotts Road',
              'hasInterpreter': false,
            },
          ],
          'estateAgent': const {
            'name': 'Cairnhill Realty Pte Ltd',
            'licenceNo': 'L3009999A',
            'address': '10 Marina Boulevard',
          },
          'propertyDescription': '8 Scotts Road',
          'commencementOnAgreementDate': true,
          'commission': const {
            'leasePeriod': '24 months',
            'mode': 'RENT_EQUIVALENT',
            'rentEquivalent': '1 month',
            'gstPayable': true,
            'leaseRecord': 'Old lease ref',
          },
          'disclosure': const {'hasConflict': false},
          'coBroking': const {'allowed': true},
          'additionalTerms': 'Old term',
          'additionalTermsDate': '2025-01-01',
          'salesperson': const {
            'capacity': 'SALESPERSON',
            'name': 'Lim Jia Hao',
            'idNumberLast4': '888K',
            'idNumberMasked': '*****888K',
            'address': '10 Marina Boulevard',
            'registrationNo': 'R012345A',
            'telephone': '+6590001111',
          },
        },
        'salespersonSignature': null,
        'clientSignatures': const [],
      });

      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('cea-sp-rename'),
          theme: buildKiviloTheme(),
          home: CeaAgreementEditorScreen(
            tenancyId: pack.tenancyId,
            defaults: pack.defaults,
            existing: existingWithSpId,
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Edit leaseRecord and additionalTerms
      final leaseRecordField = find.widgetWithText(
        TextFormField,
        'Lease record (optional)',
      );
      await tester.scrollUntilVisible(
        leaseRecordField,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(leaseRecordField, 'Updated TA ref #99');

      final termsField = find.widgetWithText(
        TextFormField,
        'Additional terms (optional)',
      );
      await tester.scrollUntilVisible(
        termsField,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(termsField, 'Updated pet clause');

      // Salesperson ID initially shows On file (*****888K); renaming salesperson hides it and blocks save!
      final spNameField = find.widgetWithText(TextFormField, 'Salesperson name');
      await tester.scrollUntilVisible(
        spNameField,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('On file (*****888K)'), findsOneWidget);
      await tester.enterText(spNameField, 'New Salesperson');
      await tester.pumpAndSettle();
      expect(find.text('On file (*****888K)'), findsNothing);

      await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
      await tester.pumpAndSettle();
      expect(api.updatedAgreements, isEmpty);

      // Provide a valid >=4 alphanumeric salesperson ID -> saves cleanly with updated leaseRecord & fresh additionalTermsDate!
      await tester.enterText(
        find.widgetWithText(
          TextFormField,
          'Salesperson NRIC, FIN, Passport or UEN',
        ),
        'S7776665B',
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Save draft'));
      await tester.pumpAndSettle();

      expect(api.updatedAgreements, hasLength(1));
      final saved = api.updatedAgreements.single;
      expect(
        (saved['commission'] as Map<String, dynamic>)['leaseRecord'],
        'Updated TA ref #99',
      );
      expect(saved['additionalTerms'], 'Updated pet clause');
      expect(saved['additionalTermsDate'], isNot('2025-01-01'));
      expect(saved['additionalTermsDate'], isNotNull);
    },
  );

  testWidgets(
    'Pack 1 in-person signing prompts for initialsText and sends expectedUpdatedAt concurrency guard',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(430, 932);
      addTearDown(tester.view.reset);

      final api = _FakeCeaApi();
      final pack = _samplePack();
      final existing = CeaAgencyAgreement.fromJson({
        'id': 'agr-sign-1',
        'tenancyId': pack.tenancyId,
        'propertyId': pack.propertyId,
        'agentId': 'agent-1',
        'formCode': 'FORM_3',
        'formNumber': '3',
        'exclusive': false,
        'clientRole': 'LANDLORD',
        'status': 'DRAFT',
        'isRenewalAgreement': false,
        'agreementDate': '2026-06-01',
        'updatedAt': '2026-06-02T08:15:30.000Z',
        'signingRound': 1,
        'hasPdf': false,
        'payload': {
          'clients': const [
            {
              'slot': 1,
              'name': 'Tan Mei Ling',
              'idNumberLast4': '567D',
              'idNumberMasked': '*****567D',
              'address': '8 Scotts Road',
              'hasInterpreter': false,
            },
          ],
          'estateAgent': const {
            'name': 'Cairnhill Realty Pte Ltd',
            'licenceNo': 'L3009999A',
            'address': '10 Marina Boulevard',
          },
          'propertyDescription': '8 Scotts Road',
          'commencementOnAgreementDate': true,
          'commission': const {
            'leasePeriod': '24 months',
            'mode': 'RENT_EQUIVALENT',
            'rentEquivalent': '1 month',
            'gstPayable': true,
          },
          'disclosure': const {'hasConflict': false},
          'coBroking': const {'allowed': true},
          'salesperson': const {
            'capacity': 'SALESPERSON',
            'name': 'Lim Jia Hao',
            'idNumberLast4': '888K',
            'idNumberMasked': '*****888K',
            'address': '10 Marina Boulevard',
            'registrationNo': 'R012345A',
            'telephone': '+6590001111',
          },
        },
        'salespersonSignature': null,
        'clientSignatures': const [],
      });

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: CeaAgreementEditorScreen(
            tenancyId: pack.tenancyId,
            defaults: pack.defaults,
            existing: existing,
            api: api,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Tap Salesperson Sign in person -> opens Confirm initials drawer prefilled with LJH.
      await tester.tap(find.widgetWithText(TextButton, 'Sign in person').first);
      await tester.pumpAndSettle();
      expect(find.text('Confirm initials'), findsOneWidget);
      final initialsField = find.widgetWithText(TextField, 'Signer initials');
      expect(tester.widget<TextField>(initialsField).controller!.text, 'LJH');
      await tester.enterText(initialsField, 'JH');
      await tester.tap(find.widgetWithText(FilledButton, 'Continue to sign'));
      await tester.pumpAndSettle();

      // SignatureScreen opens; invoke its capture callback directly to verify API payload.
      final sigScreen = tester.widget<SignatureScreen>(
        find.byType(SignatureScreen),
      );
      await sigScreen.onSignatureCaptured!('data:image/png;base64,iVBORw0KGgo=');
      await tester.pumpAndSettle();

      expect(api.signedAgreements, hasLength(1));
      expect(api.signedAgreements.single['role'], 'SALESPERSON');
      expect(api.signedAgreements.single['initialsText'], 'JH');
      expect(
        api.signedAgreements.single['expectedUpdatedAt'],
        '2026-06-02T08:15:30.000Z',
      );
    },
  );

  testWidgets(
    'CeaChecklistScreen PopScope prompts Save or Discard when leaving with unsaved changes',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _FakeCeaApi();
      final pack = _samplePack();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push<void>(
                  MaterialPageRoute(
                    builder: (_) => CeaChecklistScreen(
                      tenancyId: pack.tenancyId,
                      defaults: pack.defaults,
                      isHdb: false,
                      api: api,
                    ),
                  ),
                ),
                child: const Text('Open checklist'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open checklist'));
      await tester.pumpAndSettle();

      // Make dirty by toggling SC switch (scroll clear of the bottom Save checklist bar).
      await tester.scrollUntilVisible(
        find.text('Singapore Citizen or SPR tenant / occupier'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.drag(find.byType(ListView).first, const Offset(0, -180));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Singapore Citizen or SPR tenant / occupier'));
      await tester.pumpAndSettle();

      // Attempting to pop opens Unsaved checklist changes drawer.
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Unsaved checklist changes'), findsOneWidget);
      expect(find.text('Save & leave'), findsOneWidget);
      expect(find.text('Discard'), findsOneWidget);

      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(CeaChecklistScreen), findsNothing);
    },
  );

  testWidgets(
    'NewTenancyScreen uses explicit country MY even when currency is SGD',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: NewTenancyScreen(
            api: _FakeCeaApi(),
            propertyId: 'prop-my-sgd',
            address: 'Arcoris Mont Kiara',
            currency: 'SGD',
            country: 'MY',
            isRenewal: true,
            defaultLandlordName: 'Ahmad',
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('CEA'), findsNothing);
      expect(
        find.text('Save the renewed lease terms to track this tenancy.'),
        findsOneWidget,
      );
    },
  );

  for (final brightness in [Brightness.light, Brightness.dark]) {
    testWidgets('CeaComplianceScreen zero overflow at 320x640 1.5x ($brightness)', (
      tester,
    ) async {
      await _pumpTightViewport(
        tester,
        CeaComplianceScreen(
          tenancyId: 'tenancy-sg-1',
          api: _FakeCeaApi(),
        ),
        brightness: brightness,
      );
    });

    testWidgets('CeaAgreementEditorScreen zero overflow at 320x640 1.5x ($brightness)', (
      tester,
    ) async {
      final pack = _samplePack();
      await _pumpTightViewport(
        tester,
        CeaAgreementEditorScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          api: _FakeCeaApi(),
        ),
        brightness: brightness,
      );
    });

    testWidgets('CeaChecklistScreen zero overflow at 320x640 1.5x ($brightness)', (
      tester,
    ) async {
      final pack = _samplePack();
      await _pumpTightViewport(
        tester,
        CeaChecklistScreen(
          tenancyId: pack.tenancyId,
          defaults: pack.defaults,
          isHdb: false,
          api: _FakeCeaApi(),
        ),
        brightness: brightness,
      );
    });
  }
}
