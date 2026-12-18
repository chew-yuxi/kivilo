import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/agreement_extract.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/move_out_screen.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/screens/new_tenancy_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _MemCache extends ReadCache {
  _MemCache();
  final String _owner = 'agent-1';
  final Map<String, Object?> _store = {};

  @override
  String? get ownerId => _owner;

  @override
  Future<Object?> read(String key) async => _store[key];

  @override
  Future<bool> write(String key, Object? value) async {
    _store[key] = value;
    return true;
  }

  @override
  Future<void> remove(String key) async {
    _store.remove(key);
  }

  @override
  Future<Object?> readForOwner(String owner, String key) async =>
      _store['$owner:$key'];

  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async {
    _store['$owner:$key'] = value;
    return true;
  }

  @override
  Future<void> deleteForOwner(String owner, String key) async {
    _store.remove('$owner:$key');
  }
}

class _TestApi extends Api {
  _TestApi({
    this.extractResponse,
    this.onExtract,
    this.addressMatches = const [],
  }) : super(attachAuth: false);

  final AgreementExtractResult? extractResponse;
  final Future<AgreementExtractResult> Function(CancelToken? cancelToken)?
  onExtract;
  final List<AddressMatch> addressMatches;
  final List<({String query, String country})> addressQueries = [];
  final List<({int fileCount, String country})> extractCalls = [];
  final List<CancelToken?> extractCancelTokens = [];
  final List<Map<String, Object?>> createdProperties = [];
  final List<Map<String, dynamic>> createdInspections = [];
  final List<Map<String, dynamic>> createdTenancies = [];
  final List<({String tenancyId, String fileName})> attachedAgreements = [];
  bool failAttach = false;

  @override
  String? get currentOwnerId => 'agent-1';

  @override
  Future<List<AddressMatch>> searchAddresses(
    String query, {
    String country = 'SG',
  }) async {
    addressQueries.add((query: query, country: country));
    return addressMatches;
  }

  @override
  Future<AgreementExtractResult> extractTenancyAgreement({
    required List<XFile> files,
    String country = 'SG',
    CancelToken? cancelToken,
  }) async {
    extractCalls.add((fileCount: files.length, country: country));
    extractCancelTokens.add(cancelToken);
    if (onExtract != null) return onExtract!(cancelToken);
    return extractResponse!;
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
  }) async {
    createdProperties.add({
      'line1': line1,
      'unit': unit,
      'postalCode': postalCode,
      'propertyType': propertyType,
      'country': country,
      'agencyId': agencyId,
      'landlordName': landlordName,
      'landlordEmail': landlordEmail,
      'bedrooms': bedrooms,
      'bathrooms': bathrooms,
      'areaSqft': areaSqft,
    });
    return {
      'id': 'prop-new-1',
      'address': unit != null && unit.isNotEmpty ? '$unit, $line1' : line1,
      'landlordName': landlordName,
      'landlordEmail': landlordEmail,
    };
  }

  @override
  Future<String> createInspection(Map<String, dynamic> body) async {
    createdInspections.add(body);
    return 'insp-new-1';
  }

  @override
  Future<Map<String, dynamic>> createOngoingTenancy(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    createdTenancies.add({'propertyId': propertyId, ...body});
    return {'id': 'tenancy-new-1', 'propertyId': propertyId};
  }

  @override
  Future<InspectionDetail> inspection(String id) async =>
      const InspectionDetail(
        id: 'insp-new-1',
        tenancyRecordId: 'tenancy-from-insp',
        kind: 'CHECK_IN',
        status: 'DRAFT',
        property: '12 Marina Way',
        landlord: 'Owner Tan',
        tenant: 'Tenant Lim',
        landlordId: 'l-1',
        tenantId: 't-1',
        summary: null,
        rooms: [],
        signatures: [],
        findings: [],
        baselineId: null,
        checkOutId: null,
        shareToken: null,
        shareUrl: null,
        latestAssessment: null,
        assessmentDraftChanged: false,
        maintenanceHistory: [],
        checkOutItems: [],
        checkInItems: [],
      );

  @override
  Future<bool> attachAgreementFileBestEffort({
    required String tenancyId,
    required XFile file,
    required String clientId,
    String? ownerId,
  }) async {
    if (failAttach) return false;
    attachedAgreements.add((tenancyId: tenancyId, fileName: file.name));
    return true;
  }

  @override
  Future<List<StartableProperty>> startableProperties() async => const [];

  @override
  Future<List<Map<String, dynamic>>> moveOutTargets(String? agencyId) async =>
      const [];
}

AgreementExtractResult _sampleExtract() => AgreementExtractResult.fromJson({
  'extracted': {
    'addressLine1': '8 Scotts Road',
    'unit': '#12-03',
    'postalCode': '228238',
    'country': 'SG',
    'propertyType': 'PRIVATE_NON_LANDED',
    'landlordName': 'Owner Tan',
    'landlordEmail': 'owner@example.com',
    'tenantName': 'Tenant Lim',
    'tenantEmail': 'tenant@example.com',
    'startDate': '2027-01-01',
    'endDate': '2028-12-31',
    'monthlyRent': 4200,
    'deposit': 8400,
    'minorRepairCap': 150,
    'currency': 'SGD',
    'airconServicing': 'Quarterly by tenant',
  },
  'flags': [
    {
      'title': 'Short diplomatic clause window',
      'detail': 'Minimum stay is 18 months before diplomatic break applies.',
      'clauseRef': 'Clause 9(b)',
      'severity': 'warning',
    },
    {
      'title': 'Curtain dry-cleaning on exit',
      'detail': 'Receipts required at handover.',
      'severity': 'info',
    },
  ],
  'source': 'pdf',
  'disclaimer':
      'Heads up from the agreement. Check before signing (not legal advice).',
});

Finder _field(String label) => find.byWidgetPredicate(
  (w) => w is TextField && w.decoration?.labelText == label,
);

Future<void> _tapText(WidgetTester tester, String label) async {
  final finder = find.text(label);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _openNewProperty(
  WidgetTester tester, {
  required _TestApi api,
  String country = 'SG',
  List<AgencySummary> agencies = const [],
  Future<XFile?> Function()? pickAgreementPdf,
  Future<List<XFile>> Function()? pickAgreementPhotos,
  ValueChanged<NewPropertyResult?>? onResult,
  Size size = const Size(390, 844),
  double textScale = 1.0,
  ThemeData? theme,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: theme ?? buildKiviloTheme(),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(
          textScaler: TextScaler.linear(textScale),
        ),
        child: child!,
      ),
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () async {
              final result = await Navigator.of(context)
                  .push<NewPropertyResult>(
                    MaterialPageRoute(
                      builder: (_) => NewPropertyScreen(
                        api: api,
                        country: country,
                        agencies: agencies,
                        initialAgency: agencies.firstOrNull,
                        pickAgreementPdf: pickAgreementPdf,
                        pickAgreementPhotos: pickAgreementPhotos,
                      ),
                    ),
                  );
              onResult?.call(result);
            },
            child: const Text('Open form'),
          ),
        ),
      ),
    ),
  );
  await _tapText(tester, 'Open form');
}

void main() {
  test('AgreementExtractResult parses JSON contract cleanly', () {
    final parsed = _sampleExtract();
    expect(parsed.extracted.addressLine1, '8 Scotts Road');
    expect(parsed.extracted.unit, '#12-03');
    expect(parsed.extracted.postalCode, '228238');
    expect(parsed.extracted.monthlyRent, 4200);
    expect(parsed.extracted.deposit, 8400);
    expect(parsed.extracted.minorRepairCap, 150);
    expect(parsed.extracted.airconServicing, 'Quarterly by tenant');
    expect(parsed.flags, hasLength(2));
    expect(parsed.flags.first.clauseRef, 'Clause 9(b)');
    expect(parsed.flags.first.isWarning, isTrue);
    expect(parsed.flags.last.isWarning, isFalse);
    expect(AgreementExtractedData.formatAmount(4200.0), '4200');
    expect(AgreementExtractedData.formatAmount(4200.5), '4200.50');
    expect(
      AgreementExtractedData.parseIsoDate('2027-01-01'),
      DateTime(2027, 1, 1),
    );
  });

  testWidgets(
    'Intent-first Marketing shortcut skips Details, shows Create & add photos, and has zero overflow at 320x640 1.5x',
    (tester) async {
      final api = _TestApi();
      NewPropertyResult? created;
      await _openNewProperty(
        tester,
        api: api,
        onResult: (r) => created = r,
        size: const Size(320, 640),
        textScale: 1.5,
        theme: buildKiviloDarkTheme(),
      );

      expect(find.text('Step 1 of 2'), findsNothing);
      expect(find.text('What are you doing today?'), findsOneWidget);
      expect(find.text('Market & stage a unit'), findsOneWidget);
      expect(find.text('Start a check-in'), findsOneWidget);
      await tester.dragUntilVisible(
        find.text('Just save property'),
        find.byType(ListView),
        const Offset(0, -180),
      );
      expect(find.text('Start a check-out'), findsOneWidget);
      expect(find.text('Track an active tenancy'), findsOneWidget);
      expect(find.text('Just save property'), findsOneWidget);
      expect(tester.takeException(), isNull);

      await _tapText(tester, 'Next');
      expect(find.text('Step 2 of 2'), findsOneWidget);
      expect(find.text('Address'), findsOneWidget);
      expect(find.text('Create & add photos'), findsOneWidget);
      await tester.dragUntilVisible(
        find.text('Add unit size or landlord (optional)'),
        find.byType(ListView),
        const Offset(0, -180),
      );
      expect(find.text('Add unit size or landlord (optional)'), findsOneWidget);
      expect(find.byKey(const ValueKey('unit-beds')), findsNothing);
      expect(tester.takeException(), isNull);

      // Expanding the optional disclosure reveals beds/baths/sqft inline.
      await _tapText(tester, 'Add unit size or landlord (optional)');
      await tester.dragUntilVisible(
        find.byKey(const ValueKey('unit-beds')),
        find.byType(ListView),
        const Offset(0, -180),
      );
      expect(find.byKey(const ValueKey('unit-beds')), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.dragUntilVisible(
        _field('Street address'),
        find.byType(ListView),
        const Offset(0, 220),
      );
      await tester.enterText(_field('Street address'), '12 Marina Way');
      await tester.enterText(_field('Postal code'), '018982');
      await _tapText(tester, 'Create & add photos');

      expect(api.createdProperties, hasLength(1));
      expect(api.createdProperties.single['line1'], '12 Marina Way');
      expect(created?.goal, NewPropertyGoal.marketing);
      expect(created?.extractedAgreement, isNull);
    },
  );

  testWidgets(
    'Malaysia mobile autocomplete searches with country MY and fills street and 5-digit postcode',
    (tester) async {
      final api = _TestApi(
        addressMatches: const [
          AddressMatch(
            line1: 'Arcoris Mont Kiara, Jalan Kiara',
            postalCode: '50480',
            suggestedPropertyType: 'PRIVATE_NON_LANDED',
            suggestedSubType: 'Mont Kiara, Kuala Lumpur',
          ),
        ],
      );
      await _openNewProperty(tester, api: api, country: 'MY');

      await _tapText(tester, 'Next');
      final searchField = _field('Search condo, street, or 5-digit postcode');
      expect(searchField, findsOneWidget);
      await tester.enterText(searchField, 'Arcoris');
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();

      expect(api.addressQueries, hasLength(1));
      expect(api.addressQueries.single.query, 'Arcoris');
      expect(api.addressQueries.single.country, 'MY');

      await tester.tap(
        find.widgetWithText(ListTile, 'Arcoris Mont Kiara, Jalan Kiara'),
      );
      await tester.pumpAndSettle();

      expect(
        tester.widget<TextField>(_field('Street address')).controller!.text,
        'Arcoris Mont Kiara, Jalan Kiara',
      );
      expect(
        tester.widget<TextField>(_field('Postcode')).controller!.text,
        '50480',
      );
    },
  );

  testWidgets(
    'Check-in TA PDF upload auto-scans, displays Check what we found and Heads up flags, pre-fills address and passes extractedAgreement',
    (tester) async {
      final pdfFile = XFile.fromData(
        Uint8List.fromList([0x25, 0x50, 0x44, 0x46]),
        name: 'tenancy-agreement.pdf',
        path: 'tenancy-agreement.pdf',
      );
      final api = _TestApi(extractResponse: _sampleExtract());
      NewPropertyResult? created;

      await _openNewProperty(
        tester,
        api: api,
        pickAgreementPdf: () async => pdfFile,
        onResult: (r) => created = r,
      );

      await _tapText(tester, 'Start a check-in');
      await _tapText(tester, 'Next');

      expect(
        find.text('Do you already have the Tenancy Agreement?'),
        findsOneWidget,
      );
      expect(find.text('Upload PDF'), findsOneWidget);
      expect(find.text('Scan printed pages (photos)'), findsOneWidget);
      expect(find.text('Not yet, enter manually'), findsOneWidget);

      await _tapText(tester, 'Upload PDF');

      expect(api.extractCalls, hasLength(1));
      expect(api.extractCalls.single.fileCount, 1);
      expect(api.extractCalls.single.country, 'SG');

      expect(find.text('Check what we found'), findsOneWidget);
      expect(find.textContaining('8 Scotts Road'), findsOneWidget);
      expect(find.textContaining('Owner Tan'), findsOneWidget);
      expect(find.textContaining('Tenant Lim'), findsOneWidget);
      expect(find.text('S\$4,200'), findsOneWidget);
      expect(find.text('S\$8,400'), findsOneWidget);
      expect(find.text('S\$150'), findsOneWidget);
      expect(find.text('Quarterly by tenant'), findsOneWidget);

      await tester.dragUntilVisible(
        find.text(
          'Heads up from the agreement. Check before signing (not legal advice).',
        ),
        find.byType(ListView),
        const Offset(0, -200),
      );
      expect(find.text('Heads up'), findsOneWidget);
      expect(find.text('Short diplomatic clause window'), findsOneWidget);
      expect(find.text('Clause 9(b)'), findsOneWidget);
      expect(
        find.text(
          'Heads up from the agreement. Check before signing (not legal advice).',
        ),
        findsOneWidget,
      );

      await _tapText(tester, 'Continue to review & edit');

      expect(
        tester.widget<TextField>(_field('Street address')).controller!.text,
        '8 Scotts Road',
      );
      expect(
        tester.widget<TextField>(_field('Unit (optional)')).controller!.text,
        '#12-03',
      );
      expect(
        tester.widget<TextField>(_field('Postal code')).controller!.text,
        '228238',
      );

      await _tapText(tester, 'Next');

      expect(
        tester.widget<TextField>(_field('Landlord name')).controller!.text,
        'Owner Tan',
      );
      expect(
        tester.widget<TextField>(_field('Landlord email')).controller!.text,
        'owner@example.com',
      );

      await _tapText(tester, 'Create & start check-in');

      expect(created, isNotNull);
      expect(created!.goal, NewPropertyGoal.checkIn);
      expect(created!.extractedAgreement, isNotNull);
      expect(created!.extractedAgreement!.extracted.tenantName, 'Tenant Lim');
      expect(created!.agreementFiles, hasLength(1));
      expect(created!.agreementFiles!.first.name, 'tenancy-agreement.pdf');
    },
  );

  testWidgets(
    'Scan printed pages (photos) sends up to 6 photos and applies extracted fields',
    (tester) async {
      final photos = [
        XFile.fromData(Uint8List.fromList([1, 2]), name: 'p1.jpg', path: 'p1.jpg'),
        XFile.fromData(Uint8List.fromList([3, 4]), name: 'p2.jpg', path: 'p2.jpg'),
      ];
      final api = _TestApi(extractResponse: _sampleExtract());
      NewPropertyResult? created;

      await _openNewProperty(
        tester,
        api: api,
        pickAgreementPhotos: () async => photos,
        onResult: (r) => created = r,
      );

      await _tapText(tester, 'Start a check-out');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Scan printed pages (photos)');

      expect(api.extractCalls, hasLength(1));
      expect(api.extractCalls.single.fileCount, 2);
      expect(find.text('Check what we found'), findsOneWidget);
      await _tapText(tester, 'Continue to review & edit');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Create & start check-out');

      expect(created?.goal, NewPropertyGoal.checkOut);
      expect(created?.agreementFiles, hasLength(2));
    },
  );

  testWidgets(
    'Not yet, enter manually skips TA extraction and finishes cleanly',
    (tester) async {
      final api = _TestApi();
      NewPropertyResult? created;
      await _openNewProperty(tester, api: api, onResult: (r) => created = r);

      await _tapText(tester, 'Track an active tenancy');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Not yet, enter manually');

      expect(api.extractCalls, isEmpty);
      expect(find.text('Address'), findsOneWidget);

      await tester.enterText(_field('Street address'), '18 Cairnhill Circle');
      await tester.enterText(_field('Postal code'), '229767');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Create & add tenancy');

      expect(created?.goal, NewPropertyGoal.ongoingTenancy);
      expect(created?.extractedAgreement, isNull);
      expect(created?.agreementFiles, isNull);
    },
  );

  testWidgets(
    'Just save property jumps straight from Goal to Address and skips Agreement',
    (tester) async {
      final api = _TestApi();
      NewPropertyResult? created;
      await _openNewProperty(tester, api: api, onResult: (r) => created = r);

      await _tapText(tester, 'Just save property');
      expect(find.text('Address'), findsOneWidget);

      await tester.enterText(_field('Street address'), '25 Orchard Road');
      await tester.enterText(_field('Postal code'), '238801');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Create property');

      expect(created?.goal, NewPropertyGoal.propertyOnly);
    },
  );

  testWidgets(
    'NewTenancyScreen pre-fills from initialAgreement, shows Heads up flags, and attaches agreement file on save',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _TestApi();
      final agreement = _sampleExtract();
      final pdfFile = XFile.fromData(
        Uint8List.fromList([1, 2, 3]),
        name: 'lease.pdf',
        path: 'lease.pdf',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: NewTenancyScreen(
            api: api,
            propertyId: 'prop-1',
            address: '8 Scotts Road',
            currency: 'SGD',
            initialAgreement: agreement,
            initialAgreementFiles: [pdfFile],
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Heads up from agreement'), findsOneWidget);
      expect(find.text('Short diplomatic clause window'), findsOneWidget);
      expect(
        tester.widget<TextField>(_field('Landlord name')).controller!.text,
        'Owner Tan',
      );
      await tester.dragUntilVisible(
        _field('Tenant name'),
        find.byType(ListView),
        const Offset(0, -200),
      );
      expect(
        tester.widget<TextField>(_field('Tenant name')).controller!.text,
        'Tenant Lim',
      );
      await tester.dragUntilVisible(
        find.text('2027-01-01'),
        find.byType(ListView),
        const Offset(0, -250),
      );
      expect(find.text('2027-01-01'), findsOneWidget);
      expect(find.text('2028-12-31'), findsOneWidget);

      final saveButton = find.widgetWithText(
        FilledButton,
        'Add ongoing tenancy',
      );
      await tester.dragUntilVisible(
        saveButton,
        find.byType(ListView),
        const Offset(0, -300),
      );
      await tester.tap(saveButton);
      await tester.pumpAndSettle();

      expect(api.createdTenancies, hasLength(1));
      expect(api.createdTenancies.single['monthlyRent'], '4200');
      expect(api.createdTenancies.single['deposit'], '8400');
      expect(api.createdTenancies.single['minorRepairCap'], '150');
      expect(api.attachedAgreements, hasLength(1));
      expect(api.attachedAgreements.single.tenancyId, 'tenancy-new-1');
      expect(api.attachedAgreements.single.fileName, 'lease.pdf');
    },
  );

  testWidgets(
    'NewInspectionScreen pre-fills from initialAgreement, shows Heads up flags, and attaches agreement file on create',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _TestApi();
      final agreement = _sampleExtract();
      final pdfFile = XFile.fromData(
        Uint8List.fromList([1, 2, 3]),
        name: 'checkin-ta.pdf',
        path: 'checkin-ta.pdf',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: NewInspectionScreen(
            api: api,
            cache: _MemCache(),
            initialProperty: const StartableProperty(
              id: 'prop-1',
              address: '#12-03, 8 Scotts Road',
              propertyType: 'PRIVATE_NON_LANDED',
              country: 'SG',
              lastTenant: '',
              lastEndDate: '',
            ),
            initialAgreement: agreement,
            initialAgreementFiles: [pdfFile],
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Heads up from agreement'), findsOneWidget);
      expect(find.text('Short diplomatic clause window'), findsOneWidget);

      final furnished = find.text('Fully furnished');
      await tester.scrollUntilVisible(
        furnished,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(furnished);
      await tester.pumpAndSettle();

      await tester.tap(find.text('Create check-in'));
      await tester.pumpAndSettle();

      expect(api.createdInspections, hasLength(1));
      expect(api.createdInspections.single['landlordName'], 'Owner Tan');
      expect(api.createdInspections.single['tenantName'], 'Tenant Lim');
      expect(api.createdInspections.single['monthlyRent'], '4200');
      expect(api.createdInspections.single['deposit'], '8400');
      expect(api.createdInspections.single['startDate'], '2027-01-01');
      expect(api.createdInspections.single['endDate'], '2028-12-31');
      expect(api.attachedAgreements, hasLength(1));
      expect(api.attachedAgreements.single.tenancyId, 'tenancy-from-insp');
      expect(api.attachedAgreements.single.fileName, 'checkin-ta.pdf');
    },
  );

  testWidgets(
    'MoveOutScreen pre-fills from initialAgreement, shows Heads up flags on review step, and attaches agreement file on finish',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _TestApi();
      final cache = _MemCache();
      final queue = CaptureQueue(NativeDatabase.memory());
      addTearDown(queue.close);
      final agreement = _sampleExtract();
      final pdfFile = XFile.fromData(
        Uint8List.fromList([1, 2, 3]),
        name: 'moveout-ta.pdf',
        path: 'moveout-ta.pdf',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MoveOutScreen(
            api: api,
            country: 'SG',
            propertyId: 'prop-1',
            initialAddress: '#12-03, 8 Scotts Road',
            postalCode: '228238',
            propertyType: 'PRIVATE_NON_LANDED',
            cache: cache,
            queue: queue,
            initialAgreement: agreement,
            initialAgreementFiles: [pdfFile],
          ),
        ),
      );
      await tester.pumpAndSettle();

      await _tapText(tester, 'Finish with no issues');
      expect(find.text('Heads up from agreement'), findsOneWidget);
      expect(find.text('Short diplomatic clause window'), findsOneWidget);

      await _tapText(tester, 'Create check-out report');

      expect(api.createdInspections, hasLength(1));
      expect(api.createdInspections.single['landlordName'], 'Owner Tan');
      expect(api.createdInspections.single['tenantName'], 'Tenant Lim');
      expect(api.createdInspections.single['deposit'], '8400');
      expect(api.createdInspections.single['startDate'], '2027-01-01');
      expect(api.createdInspections.single['endDate'], '2028-12-31');
      expect(api.attachedAgreements, hasLength(1));
      expect(api.attachedAgreements.single.tenancyId, 'tenancy-from-insp');
      expect(api.attachedAgreements.single.fileName, 'moveout-ta.pdf');
    },
  );

  testWidgets(
    'Replace file and switching Goal to Marketing clear stale extracted TA fields',
    (tester) async {
      final pdfFile = XFile.fromData(
        Uint8List.fromList([0x25, 0x50, 0x44, 0x46, 0x2D]),
        name: 'tenancy-agreement.pdf',
        path: 'tenancy-agreement.pdf',
      );
      final api = _TestApi(extractResponse: _sampleExtract());
      NewPropertyResult? created;

      await _openNewProperty(
        tester,
        api: api,
        pickAgreementPdf: () async => pdfFile,
        onResult: (r) => created = r,
      );

      // Extract TA under Check-in.
      await _tapText(tester, 'Start a check-in');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Upload PDF');
      expect(find.text('Check what we found'), findsOneWidget);

      // Tap Replace file -> clears extracted fields; going to Address manually has empty inputs.
      await tester.dragUntilVisible(
        find.text('Replace file'),
        find.byType(ListView),
        const Offset(0, -200),
      );
      await _tapText(tester, 'Replace file');
      expect(find.text('Upload PDF'), findsOneWidget);
      await _tapText(tester, 'Not yet, enter manually');
      expect(
        tester.widget<TextField>(_field('Street address')).controller!.text,
        isEmpty,
      );
      expect(
        tester.widget<TextField>(_field('Postal code')).controller!.text,
        isEmpty,
      );

      // Go back, extract again, then go back to Goal and switch to Market & stage a unit.
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await _tapText(tester, 'Upload PDF');
      expect(find.text('Check what we found'), findsOneWidget);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await _tapText(tester, 'Market & stage a unit');
      await _tapText(tester, 'Next');

      expect(
        tester.widget<TextField>(_field('Street address')).controller!.text,
        isEmpty,
      );
      expect(
        tester.widget<TextField>(_field('Unit (optional)')).controller!.text,
        isEmpty,
      );
      expect(
        tester.widget<TextField>(_field('Postal code')).controller!.text,
        isEmpty,
      );

      await tester.enterText(_field('Street address'), '12 Marina Way');
      await tester.enterText(_field('Postal code'), '018982');
      await _tapText(tester, 'Create & add photos');

      expect(api.createdProperties, hasLength(1));
      expect(api.createdProperties.single['landlordName'], isNull);
      expect(api.createdProperties.single['landlordEmail'], isNull);
      expect(created?.goal, NewPropertyGoal.marketing);
      expect(created?.extractedAgreement, isNull);
    },
  );

  testWidgets(
    'Cancel and enter manually cancels active extraction and advances to Address',
    (tester) async {
      final completer = Completer<AgreementExtractResult>();
      final pdfFile = XFile.fromData(
        Uint8List.fromList([0x25, 0x50, 0x44, 0x46, 0x2D]),
        name: 'slow-ta.pdf',
        path: 'slow-ta.pdf',
      );
      final api = _TestApi(onExtract: (_) => completer.future);

      await _openNewProperty(
        tester,
        api: api,
        pickAgreementPdf: () async => pdfFile,
      );

      await _tapText(tester, 'Start a check-in');
      await _tapText(tester, 'Next');
      await tester.tap(find.text('Upload PDF'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));

      expect(find.text('Reading tenancy agreement...'), findsOneWidget);
      expect(find.text('Cancel and enter manually'), findsOneWidget);
      expect(api.extractCancelTokens, hasLength(1));
      expect(api.extractCancelTokens.single?.isCancelled, isFalse);

      await tester.tap(find.text('Cancel and enter manually'));
      await tester.pumpAndSettle();

      expect(api.extractCancelTokens.single?.isCancelled, isTrue);
      expect(find.text('Address'), findsOneWidget);
    },
  );

  testWidgets(
    'Agreement over 4 MB is rejected locally without calling extract API',
    (tester) async {
      final oversized = XFile.fromData(
        Uint8List(4 * 1024 * 1024 + 1),
        name: 'huge.pdf',
        path: 'huge.pdf',
      );
      final api = _TestApi(extractResponse: _sampleExtract());

      await _openNewProperty(
        tester,
        api: api,
        pickAgreementPdf: () async => oversized,
      );

      await _tapText(tester, 'Start a check-in');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Upload PDF');

      expect(api.extractCalls, isEmpty);
      expect(
        find.text(
          'Keep the uploaded agreement under 4 MB total (try a smaller PDF or fewer pages).',
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'Singapore TA scan normalizes S(postal) to 6 digits in Postal code field',
    (tester) async {
      final pdfFile = XFile.fromData(
        Uint8List.fromList([0x25, 0x50, 0x44, 0x46, 0x2D]),
        name: 'sg-ta.pdf',
        path: 'sg-ta.pdf',
      );
      final sgExtract = AgreementExtractResult.fromJson({
        'extracted': {
          'addressLine1': '8 Scotts Road',
          'postalCode': 'S(228238)',
          'country': 'SG',
          'startDate': '2027-01-01',
        },
        'flags': const [],
        'source': 'pdf',
        'disclaimer': 'Check before signing.',
      });
      final api = _TestApi(extractResponse: sgExtract);

      await _openNewProperty(
        tester,
        api: api,
        country: 'SG',
        pickAgreementPdf: () async => pdfFile,
      );

      await _tapText(tester, 'Start a check-in');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Upload PDF');

      expect(find.text('Lease start'), findsOneWidget);

      await _tapText(tester, 'Continue to review & edit');
      expect(
        tester.widget<TextField>(_field('Postal code')).controller!.text,
        '228238',
      );
    },
  );

  testWidgets(
    'Malaysia renewal TA scan on SG workspace shows non-destructive Switch banner, switches on tap, and allows switching back on Address step',
    (tester) async {
      final pdfFile = XFile.fromData(
        Uint8List.fromList([0x25, 0x50, 0x44, 0x46, 0x2D]),
        name: 'my-renewal-ta.pdf',
        path: 'my-renewal-ta.pdf',
      );
      final myExtract = AgreementExtractResult.fromJson({
        'extracted': {
          'addressLine1': 'Arcoris Mont Kiara, Jalan Kiara',
          'postalCode': '50480 Kuala Lumpur',
          'country': 'MY',
          'currency': 'MYR',
          'propertyType': 'HDB',
          'startDate': '2027-01-01',
        },
        'flags': const [],
        'source': 'pdf',
        'disclaimer': 'Check before signing.',
      });
      final api = _TestApi(extractResponse: myExtract);

      NewPropertyResult? result;
      await _openNewProperty(
        tester,
        api: api,
        country: 'SG',
        pickAgreementPdf: () async => pdfFile,
        onResult: (r) => result = r,
      );

      await _tapText(tester, 'Renew a tenancy');
      await _tapText(tester, 'Next');
      await _tapText(tester, 'Upload PDF');

      expect(
        find.text(
          'This agreement looks like a Malaysia property. Switch to Malaysia?',
        ),
        findsOneWidget,
      );
      await _tapText(tester, 'Switch');
      expect(find.text('Switched to Malaysia.'), findsOneWidget);

      await _tapText(tester, 'Continue to review & edit');
      expect(
        tester.widget<TextField>(_field('Postcode')).controller!.text,
        '50480',
      );
      // Verify switching back to Singapore and back to Malaysia works cleanly in Address step.
      expect(find.text('Singapore'), findsOneWidget);
      expect(find.text('Malaysia'), findsOneWidget);
      await _tapText(tester, 'Singapore');
      expect(_field('Postal code'), findsOneWidget);
      await _tapText(tester, 'Malaysia');
      expect(
        tester.widget<TextField>(_field('Postcode')).controller!.text,
        '50480',
      );

      await _tapText(tester, 'Next');
      await _tapText(tester, 'Create & add renewal');

      expect(result, isNotNull);
      expect(result!.country, 'MY');
      expect(result!.postalCode, '50480');
      expect(result!.propertyType, 'PRIVATE_NON_LANDED');
      expect(api.createdProperties.single['country'], 'MY');
      expect(api.createdProperties.single['postalCode'], '50480');
      expect(api.createdProperties.single['propertyType'], 'PRIVATE_NON_LANDED');
    },
  );

  testWidgets(
    'Multi-page scanned TA (2+ photos) does NOT attach page 1 only and shows Supporting documents snackbar',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(320, 640);
      addTearDown(tester.view.reset);

      final api = _TestApi();
      final agreement = _sampleExtract();
      final scannedPages = [
        XFile.fromData(
          Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0]),
          name: 'page-1.jpg',
          path: 'page-1.jpg',
        ),
        XFile.fromData(
          Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0]),
          name: 'page-2.jpg',
          path: 'page-2.jpg',
        ),
      ];

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: const TextScaler.linear(1.5)),
            child: child!,
          ),
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push<bool>(
                  MaterialPageRoute(
                    builder: (_) => NewTenancyScreen(
                      api: api,
                      propertyId: 'prop-1',
                      address: '8 Scotts Road',
                      currency: 'SGD',
                      initialAgreement: agreement,
                      initialAgreementFiles: scannedPages,
                    ),
                  ),
                ),
                child: const Text('Open tenancy'),
              ),
            ),
          ),
        ),
      );
      await _tapText(tester, 'Open tenancy');
      expect(tester.takeException(), isNull);

      final saveButton = find.widgetWithText(
        FilledButton,
        'Add ongoing tenancy',
      );
      await tester.dragUntilVisible(
        saveButton,
        find.byType(ListView),
        const Offset(0, -300),
      );
      await tester.tap(saveButton);
      await tester.pumpAndSettle();

      expect(api.createdTenancies, hasLength(1));
      expect(api.attachedAgreements, isEmpty);
      expect(
        find.text(
          'Saved. Upload the full PDF agreement in Supporting documents when ready.',
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'MoveOutScreen future date more than 30 years out opens date picker without crashing',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _TestApi();
      final cache = _MemCache();
      final queue = CaptureQueue(NativeDatabase.memory());
      addTearDown(queue.close);
      final farFutureExtract = AgreementExtractResult.fromJson({
        'extracted': {
          'addressLine1': '8 Scotts Road',
          'postalCode': '228238',
          'landlordName': 'Owner Tan',
          'tenantName': 'Tenant Lim',
          'startDate': '2027-01-01',
          'endDate': '2099-12-31',
        },
        'flags': const [],
        'source': 'pdf',
        'disclaimer': 'Check before signing.',
      });

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MoveOutScreen(
            api: api,
            country: 'SG',
            propertyId: 'prop-1',
            initialAddress: '#12-03, 8 Scotts Road',
            postalCode: '228238',
            propertyType: 'PRIVATE_NON_LANDED',
            cache: cache,
            queue: queue,
            initialAgreement: farFutureExtract,
          ),
        ),
      );
      await tester.pumpAndSettle();

      await _tapText(tester, 'Finish with no issues');
      final endDateBtn = find.text('Tenancy end: 2099-12-31');
      await tester.dragUntilVisible(
        endDateBtn,
        find.byType(ListView),
        const Offset(0, -250),
      );
      await tester.tap(endDateBtn);
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(DatePickerDialog), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
    },
  );

  testWidgets(
    'Cloud-drive help drawer opens at 320x640 1.5x with zero overflow and Open Files now launches PDF picker',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(320, 640);
      addTearDown(tester.view.reset);

      var pdfPickedCount = 0;
      final api = _TestApi();

      for (final theme in [buildKiviloDarkTheme(), buildKiviloTheme()]) {
        await tester.pumpWidget(
          MaterialApp(
            key: ValueKey(theme.brightness),
            theme: theme.copyWith(platform: TargetPlatform.iOS),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: const TextScaler.linear(1.5),
              ),
              child: child!,
            ),
            home: NewPropertyScreen(
              api: api,
              country: 'SG',
              initialGoal: NewPropertyGoal.ongoingTenancy,
              pickAgreementPdf: () async {
                pdfPickedCount++;
                return null;
              },
            ),
          ),
        );
        await tester.pumpAndSettle();

        await _tapText(tester, 'Next');
        final hintFinder = find.text(
          'Works with iCloud, OneDrive, Google Drive and Dropbox.',
        );
        await tester.dragUntilVisible(
          hintFinder,
          find.byType(ListView),
          const Offset(0, -150),
        );
        expect(hintFinder, findsOneWidget);
        final helpLink = find.text('Can\'t find OneDrive or Google Drive?');
        await tester.dragUntilVisible(
          helpLink,
          find.byType(ListView),
          const Offset(0, -150),
        );
        await tester.tap(helpLink);
        await tester.pumpAndSettle();
        expect(
          find.text('Upload from OneDrive or Google Drive'),
          findsOneWidget,
        );
        expect(find.text('Tap Browse at the top left'), findsOneWidget);
        expect(tester.takeException(), isNull);

        await _tapText(tester, 'Open Files now');
        expect(tester.takeException(), isNull);
      }

      expect(pdfPickedCount, 2);
    },
  );
}
