import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/ui/kivilo_components.dart';

const _team = AgencySummary(
  id: 'team',
  name: 'Cairnhill Realty',
  role: 'AGENT',
  memberCount: 4,
);

class _PropertyApi extends Api {
  _PropertyApi() : super(attachAuth: false);
  final submissions = <Map<String, Object?>>[];
  bool failOnce = false;
  List<Contact> contactList = const [
    Contact(
      name: 'Owner Lim',
      email: 'owner@example.com',
      roles: ['LANDLORD'],
    ),
  ];

  @override
  Future<List<Contact>> contacts() async => contactList;
  @override
  Future<List<AddressMatch>> searchAddresses(
    String query, {
    String country = 'SG',
  }) async => [
    const AddressMatch(
      line1: '8 Scotts Road',
      postalCode: '228238',
      suggestedPropertyType: 'HDB',
      suggestedBedrooms: 3,
    ),
  ];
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
    submissions.add({
      'line1': line1,
      'postal': postalCode,
      'type': propertyType,
      'team': agencyId,
      'bedrooms': bedrooms,
      'landlordName': landlordName,
      'landlordEmail': landlordEmail,
    });
    if (failOnce) {
      failOnce = false;
      throw StateError('Offline');
    }
    return {
      'id': 'new',
      'address': line1,
      'landlordName': landlordName,
      'landlordEmail': landlordEmail,
    };
  }
}

Future<void> _open(
  WidgetTester tester,
  _PropertyApi api, {
  String country = 'SG',
  bool hasTeam = true,
  ValueChanged<NewPropertyResult?>? onResult,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(390, 844);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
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
                        agencies: hasTeam ? const [_team] : const [],
                        initialAgency: hasTeam ? _team : null,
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
  await _tap(tester, 'Open form');
}

Future<void> _tap(WidgetTester t, String label) async {
  final finder = find.text(label);
  await t.ensureVisible(finder);
  await t.pumpAndSettle();
  await t.tap(finder);
  await t.pumpAndSettle();
}

Finder _field(String label) => find.byWidgetPredicate(
  (w) => w is TextField && w.decoration?.labelText == label,
);
void main() {
  testWidgets(
    'team first, intent-first goal, address lookup and backtracking keep inputs until submission',
    (t) async {
      final api = _PropertyApi();
      NewPropertyResult? created;
      await _open(t, api, onResult: (v) => created = v);
      expect(find.text('Step 1 of 3'), findsOneWidget);
      expect(find.text('Are you working with a team?'), findsOneWidget);
      expect(
        t
            .widget<RadioGroup<String>>(find.byType(RadioGroup<String>))
            .groupValue,
        'team',
      );
      expect(
        find.text('For client work you handle independently.'),
        findsOneWidget,
      );
      expect(
        find.text('You and this team’s owners and managers can see this property.'),
        findsOneWidget,
      );
      expect(_field('Street address'), findsNothing);
      await _tap(t, 'Next');
      // Goal step -> pick Check-in -> skip agreement -> Address -> Details
      expect(find.text('What are you doing today?'), findsOneWidget);
      await _tap(t, 'Start a check-in');
      await _tap(t, 'Next');
      await _tap(t, 'Not yet, enter manually');
      await _tap(t, 'Next');
      expect(find.text('Enter the street address.'), findsOneWidget);
      await t.enterText(_field('Search address or postal code'), 'Scotts');
      await t.pump(const Duration(milliseconds: 350));
      await t.pumpAndSettle();
      await t.tap(find.widgetWithText(ListTile, '8 Scotts Road'));
      await t.pumpAndSettle();
      await _tap(t, 'Next');
      expect(
        t
            .widget<TextFormField>(find.byKey(const ValueKey('unit-beds')))
            .controller!
            .text,
        '3',
      );
      expect(
        t
            .widget<KiviloSelectField<String>>(
              find.byType(KiviloSelectField<String>),
            )
            .value,
        'HDB',
      );
      expect(
        find.text('Suggested from the address. Tap to change it.'),
        findsOneWidget,
      );
      await t.binding.handlePopRoute();
      await t.pumpAndSettle();
      expect(
        t.widget<TextField>(_field('Street address')).controller!.text,
        '8 Scotts Road',
      );
      await t.tap(find.byType(BackButton));
      await t.pumpAndSettle();
      await t.tap(find.byType(BackButton));
      await t.pumpAndSettle();
      await t.tap(find.byType(BackButton));
      await t.pumpAndSettle();
      await _tap(t, 'No team (Personal)');
      await _tap(t, 'Next');
      await _tap(t, 'Next');
      await _tap(t, 'Not yet, enter manually');
      await _tap(t, 'Next');
      expect(api.submissions, isEmpty);
      await _tap(t, 'Create & start check-in');
      expect(api.submissions.single, {
        'line1': '8 Scotts Road',
        'postal': '228238',
        'type': 'HDB',
        'team': null,
        'bedrooms': 3,
        'landlordName': null,
        'landlordEmail': null,
      });
      expect(created!.goal, NewPropertyGoal.checkIn);
      expect(find.text('Open form'), findsOneWidget);
    },
  );
  testWidgets(
    'Personal alone skips the team step and Malaysian forms allow empty unit details; a failed save is retryable',
    (t) async {
      final api = _PropertyApi()..failOnce = true;
      await _open(t, api, country: 'MY', hasTeam: false);
      expect(find.text('Step 1 of 2'), findsNothing);
      expect(find.text('No team (Personal)'), findsNothing);
      await _tap(t, 'Just save property');
      expect(find.text('Step 2 of 3'), findsOneWidget);
      await t.enterText(_field('Street address'), '8 Jalan Ampang');
      await t.enterText(_field('Postcode'), '1234');
      await _tap(t, 'Next');
      expect(find.text('Enter the 5-digit postcode.'), findsOneWidget);
      await t.enterText(_field('Postcode'), '50450');
      await _tap(t, 'Next');
      expect(find.text('Step 3 of 3'), findsOneWidget);
      expect(find.text('HDB'), findsNothing);
      await _tap(t, 'Create property');
      expect(find.text('Step 3 of 3'), findsOneWidget);
      await _tap(t, 'Create property');
      expect(api.submissions.length, 2);
      expect(api.submissions.last, api.submissions.first);
      expect(find.text('Open form'), findsOneWidget);
    },
  );
  testWidgets(
    'assigning landlord details and selecting Ongoing tenancy sends them in createProperty and NewPropertyResult',
    (t) async {
      final api = _PropertyApi();
      NewPropertyResult? created;
      await _open(t, api, hasTeam: false, onResult: (v) => created = v);
      await _tap(t, 'Track an active tenancy');
      await _tap(t, 'Next');
      await _tap(t, 'Not yet, enter manually');
      await t.enterText(_field('Street address'), '18 Cairnhill Circle');
      await t.enterText(_field('Postal code'), '229767');
      await _tap(t, 'Next');
      final landlordNameField = _field('Landlord name');
      await t.ensureVisible(landlordNameField);
      await t.enterText(landlordNameField, 'Owner Tan');
      final landlordEmailField = _field('Landlord email');
      await t.ensureVisible(landlordEmailField);
      await t.enterText(landlordEmailField, 'Owner@Example.com');
      await _tap(t, 'Create & add tenancy');
      expect(api.submissions.single, {
        'line1': '18 Cairnhill Circle',
        'postal': '229767',
        'type': 'PRIVATE_NON_LANDED',
        'team': null,
        'bedrooms': null,
        'landlordName': 'Owner Tan',
        'landlordEmail': 'owner@example.com',
      });
      expect(created!.goal, NewPropertyGoal.ongoingTenancy);
      expect(created!.landlordName, 'Owner Tan');
      expect(created!.landlordEmail, 'owner@example.com');
    },
  );
  testWidgets(
    'tapping Choose from your contacts fills landlord fields on Details step',
    (t) async {
      final api = _PropertyApi();
      await _open(t, api, hasTeam: false);
      await _tap(t, 'Just save property');
      await t.enterText(_field('Street address'), '25 Orchard Road');
      await t.enterText(_field('Postal code'), '238801');
      await _tap(t, 'Next');
      final contactsButton = find.text('Choose from your contacts');
      await t.ensureVisible(contactsButton);
      await t.tap(contactsButton);
      await t.pumpAndSettle();
      await t.tap(find.text('Owner Lim'));
      await t.pumpAndSettle();
      await _tap(t, 'Create property');
      expect(api.submissions.single, {
        'line1': '25 Orchard Road',
        'postal': '238801',
        'type': 'PRIVATE_NON_LANDED',
        'team': null,
        'bedrooms': null,
        'landlordName': 'Owner Lim',
        'landlordEmail': 'owner@example.com',
      });
    },
  );
}
