import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/cea.dart';
import 'package:kivilo/models/renewal.dart';
import 'package:kivilo/screens/cea_compliance_screen.dart';
import 'package:kivilo/screens/renewal_reminders.dart';
import 'package:kivilo/screens/renewal_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _FakeApi extends Api {
  _FakeApi({
    this.collaborators = true,
    this.minorRepairCap = '',
    this.country,
    this.currency = 'SGD',
  }) : super(attachAuth: false);

  final bool collaborators;
  final String minorRepairCap;
  final String? country;
  final String currency;
  final requests = <Map<String, dynamic>>[];
  ApiFailure? failure;
  Completer<void>? saving;

  @override
  Future<List<RenewalReminder>> renewals() async => const [
    RenewalReminder(
      id: 'tenancy-1',
      property: '12 Green Road',
      tenant: 'Tenant',
      endDate: '2026-11-01',
    ),
  ];

  @override
  Future<List<RenewalReminder>> renewalWork({
    String? agencyId,
    bool personal = false,
  }) => renewals();

  @override
  Future<TenancyCeaPack> tenancyCeaPack(String tenancyId) async =>
      TenancyCeaPack.fromJson({
        'tenancyId': tenancyId,
        'applicable': true,
        'isHdb': false,
        'defaults': {
          'propertyAddress': '12 Green Road',
          'rentalStartDate': '2026-11-02',
          'rentalEndDate': '2028-11-01',
          'monthlyRent': '3000',
          'landlord': {'id': 'l-1', 'name': 'Landlord'},
          'tenant': {'id': 't-1', 'name': 'Tenant'},
          'estateAgent': {'name': 'PropCo', 'licenceNo': 'L123', 'address': '1 Rd'},
          'salesperson': {'name': 'Agent', 'registrationNo': 'R123', 'telephone': '9123'},
        },
        'summary': {
          'overallReady': false,
          'checklistStatus': 'NOT_STARTED',
          'checklistOccupierCount': 0,
          'checklistEvidenceCount': 0,
        },
        'agreements': const [],
        'cddCases': const [],
      });

  @override
  Future<Map<String, dynamic>> renewal(String tenancyId) async => {
    'id': tenancyId,
    'property': '12 Green Road',
    'tenant': 'Tenant',
    'endDate': '2026-11-01',
    'monthlyRent': '3000',
    'deposit': '6000',
    'minorRepairCap': minorRepairCap,
    'currency': currency,
    if (country != null) 'country': country,
    if (collaborators)
      'collaborators': [
        {
          'stakeholderId': 'nimin',
          'name': 'Nimin',
          'email': 'nimin@example.test',
        },
      ],
  };

  @override
  Future<String> createRenewal(
    String tenancyId,
    Map<String, dynamic> data,
  ) async {
    expect(tenancyId, 'tenancy-1');
    requests.add(data);
    if (saving != null) await saving!.future;
    if (failure != null) throw failure!;
    return 'new-inspection';
  }
}

void main() {
  Future<void> open(WidgetTester tester, _FakeApi api) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 1000);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(context).push<void>(
                MaterialPageRoute(
                  builder: (_) =>
                      RenewalScreen(tenancyId: 'tenancy-1', api: api),
                ),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  for (final collaborators in [false, true]) {
    testWidgets(
      'renewal is private by default with existing collaborators: $collaborators',
      (tester) async {
        final api = _FakeApi(collaborators: collaborators);
        await open(tester, api);
        if (collaborators) {
          expect(
            find.text('Keep sharing this renewal with Nimin'),
            findsOneWidget,
          );
          expect(
            tester
                .widget<CheckboxListTile>(find.byType(CheckboxListTile))
                .value,
            isFalse,
          );
        } else {
          expect(find.byType(CheckboxListTile), findsNothing);
        }
        await tester.ensureVisible(find.text('Create renewal check-in'));
        await tester.tap(find.text('Create renewal check-in'));
        await tester.pumpAndSettle();
        expect(api.requests.single['keepCollaborators'], isFalse);
        expect(find.byType(RenewalScreen), findsNothing);
      },
    );
  }

  testWidgets(
    'renewal keeps sharing only after explicit selection and retains that choice on failure',
    (tester) async {
      final api = _FakeApi()..failure = ApiFailure.noConnection;
      await open(tester, api);
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      await tester.ensureVisible(find.text('Create renewal check-in'));
      await tester.tap(find.text('Create renewal check-in'));
      await tester.pumpAndSettle();
      expect(api.requests.single['keepCollaborators'], isTrue);
      expect(
        tester.widget<CheckboxListTile>(find.byType(CheckboxListTile)).value,
        isTrue,
      );
      expect(find.text(ApiFailure.noConnection.message), findsOneWidget);

      api.failure = null;
      api.saving = Completer<void>();
      await tester.dragUntilVisible(
        find.text('Create renewal check-in'),
        find.byType(ListView),
        const Offset(0, -150),
      );
      await tester.pumpAndSettle();
      final submit = tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Create renewal check-in'),
          )
          .onPressed!;
      submit();
      submit();
      await tester.pump();
      expect(api.requests.length, 2);
      expect(
        tester
            .widget<CheckboxListTile>(find.byType(CheckboxListTile))
            .onChanged,
        isNull,
      );
      expect(
        tester.widget<TextFormField>(find.byType(TextFormField).first).enabled,
        isFalse,
      );
      api.saving!.complete();
      await tester.pumpAndSettle();
      expect(api.requests.last['keepCollaborators'], isTrue);
      expect(find.byType(RenewalScreen), findsNothing);
    },
  );

  testWidgets(
    'renewal prefills minor repair cap, validates it, and sends edits to the API',
    (tester) async {
      final api = _FakeApi(collaborators: false, minorRepairCap: '150');
      await open(tester, api);
      final capField = find.widgetWithText(
        TextFormField,
        'Minor repair cap (SGD)',
      );
      expect(capField, findsOneWidget);
      expect(
        tester.widget<TextFormField>(capField).controller?.text,
        '150',
      );
      await tester.enterText(capField, 'abc');
      await tester.ensureVisible(find.text('Create renewal check-in'));
      await tester.tap(find.text('Create renewal check-in'));
      await tester.pumpAndSettle();
      expect(find.text('Enter an amount like 150'), findsOneWidget);
      expect(api.requests, isEmpty);

      await tester.enterText(capField, '200');
      await tester.ensureVisible(find.text('Create renewal check-in'));
      await tester.tap(find.text('Create renewal check-in'));
      await tester.pumpAndSettle();
      expect(api.requests.single['minorRepairCap'], '200');
      expect(find.byType(RenewalScreen), findsNothing);
    },
  );

  testWidgets(
    'RenewalReminders hides card and calls onRenewed after Singapore ONGOING renewal opens CEA forms',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 1000);
      addTearDown(tester.view.reset);

      final api = _FakeApi(collaborators: false, country: 'SG', currency: 'SGD');
      var renewedCalls = 0;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: RenewalReminders(
              api: api,
              onRenewed: () async {
                renewedCalls++;
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Renewal due'), findsOneWidget);
      await tester.tap(find.text('Start renewal'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Lease & CEA forms'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Renew lease & open CEA forms'));
      await tester.tap(find.text('Renew lease & open CEA forms'));
      await tester.pumpAndSettle();

      expect(api.requests.single['mode'], 'ONGOING');
      expect(find.byType(CeaComplianceScreen), findsOneWidget);
      expect(renewedCalls, 1);

      // Navigating back from CEA returns directly to the home list with the card gone.
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(RenewalScreen), findsNothing);
      expect(find.text('Renewal due'), findsNothing);
    },
  );

  testWidgets(
    'RenewalReminders hides card and calls onRenewed after Malaysia ONGOING renewal',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 1000);
      addTearDown(tester.view.reset);

      final api = _FakeApi(collaborators: false, country: 'MY', currency: 'MYR');
      var renewedCalls = 0;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: RenewalReminders(
              api: api,
              onRenewed: () async {
                renewedCalls++;
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Renewal due'), findsOneWidget);
      await tester.tap(find.text('Start renewal'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Renew lease only'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Renew lease'));
      await tester.tap(find.text('Renew lease'));
      await tester.pumpAndSettle();

      expect(api.requests.single['mode'], 'ONGOING');
      expect(find.byType(RenewalScreen), findsNothing);
      expect(find.byType(CeaComplianceScreen), findsNothing);
      expect(find.text('Renewal due'), findsNothing);
      expect(renewedCalls, 1);
    },
  );

  testWidgets(
    'RenewalReminders passes team agencyId into RenewalScreen',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 1000);
      addTearDown(tester.view.reset);

      final api = _FakeApi(collaborators: false, country: 'SG', currency: 'SGD');
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: RenewalReminders(
              api: api,
              agencyId: 'agency-team-42',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Start renewal'));
      await tester.pumpAndSettle();

      final renewalScreen = tester.widget<RenewalScreen>(
        find.byType(RenewalScreen),
      );
      expect(renewalScreen.agencyId, 'agency-team-42');
    },
  );
}
