import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/new_tenancy_screen.dart';
import 'package:kivilo/screens/party_homes_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/workspace.dart';

class _FakeTenancyApi extends Api {
  _FakeTenancyApi({
    this.owned = const [],
  }) : super(attachAuth: false);

  final List<OwnedPropertySummary> owned;
  final submittedTenancies = <Map<String, dynamic>>[];

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'owner-1',
    name: 'Owner Tan',
    roles: ['LANDLORD'],
    contexts: UserContexts(work: false, landlord: true, tenant: false),
  );

  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);

  @override
  Future<String?> workspacePreference() async => 'party:LANDLORD';

  @override
  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const [];
  }

  @override
  Future<List<OwnedPropertySummary>> ownedProperties() async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return owned;
  }

  @override
  Future<Map<String, dynamic>> createOngoingTenancy(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    submittedTenancies.add({'propertyId': propertyId, ...body});
    return {'id': 'tenancy-created', 'propertyId': propertyId};
  }
}

Finder _field(String label) => find.byWidgetPredicate(
  (widget) => widget is TextField && widget.decoration?.labelText == label,
);

void main() {
  testWidgets(
    'NewTenancyScreen pre-fills landlord, sends sameLandlord: true when unchanged, and submits custom landlord when edited',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _FakeTenancyApi();
      bool? popped;

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () async {
                  popped = await Navigator.of(context).push<bool>(
                    MaterialPageRoute(
                      builder: (_) => NewTenancyScreen(
                        api: api,
                        propertyId: 'prop-1',
                        address: '18 Cairnhill Circle',
                        currency: 'SGD',
                        defaultLandlordName: 'Owner Tan',
                        defaultLandlordEmail: 'owner@example.com',
                      ),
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

      await tester.enterText(_field(t.newTenantName), 'Tenant Ng');
      final listScroll = find.descendant(
        of: find.byType(ListView),
        matching: find.byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
        ),
      );
      final saveButton = find.widgetWithText(FilledButton, 'Add ongoing tenancy');
      await tester.scrollUntilVisible(saveButton, 300, scrollable: listScroll);
      await tester.tap(saveButton);
      await tester.pumpAndSettle();

      expect(popped, isTrue);
      expect(api.submittedTenancies.single['sameLandlord'], isTrue);
      expect(api.submittedTenancies.single['tenantName'], 'Tenant Ng');
      expect(api.submittedTenancies.single['preservesBlankAmounts'], isTrue);

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();

      await tester.enterText(_field(t.newLandlordName), 'New Landlord');
      await tester.enterText(_field(t.landlordEmailOptional), 'NEW@example.com');
      await tester.enterText(_field(t.newTenantName), 'Second Tenant');
      await tester.scrollUntilVisible(saveButton, 300, scrollable: listScroll);
      await tester.tap(saveButton);
      await tester.pumpAndSettle();

      expect(api.submittedTenancies.length, 2);
      expect(api.submittedTenancies.last.containsKey('sameLandlord'), isFalse);
      expect(api.submittedTenancies.last['landlordName'], 'New Landlord');
      expect(api.submittedTenancies.last['landlordEmail'], 'new@example.com');
    },
  );

  testWidgets(
    'PartyHomesScreen shows pre-lease owned properties under Homes I own before any tenancy exists',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _FakeTenancyApi(
        owned: const [
          OwnedPropertySummary(
            id: 'prop-pre',
            address: '#08-01, 18 Cairnhill Circle, Singapore 229767',
            bedrooms: 3,
            bathrooms: 2,
            areaSqft: 1250,
            agentName: 'Sarah Lim',
            agencyName: 'Cairnhill Realty',
          ),
          OwnedPropertySummary(
            id: 'prop-live',
            address: '22 Scotts Road, Singapore 228220',
            marketingPhotoCount: 5,
            listingSlug: '22-scotts',
            listingPublished: true,
            listingViews: 19,
            listingEnquiries: 4,
          ),
        ],
      );
      final workspace = Workspace(api);
      await workspace.refresh();

      await tester.pumpWidget(
        MaterialApp(
          home: PartyHomesScreen(api: api, workspace: workspace),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text(t.homesIOwn), findsOneWidget);
      expect(find.text('#08-01, 18 Cairnhill Circle, Singapore 229767'), findsOneWidget);
      expect(find.text('No tenant yet'), findsOneWidget);
      expect(find.text('Agent: Sarah Lim, Cairnhill Realty'), findsOneWidget);
      expect(find.text('22 Scotts Road, Singapore 228220'), findsOneWidget);
      expect(find.text('Listed'), findsOneWidget);
      expect(find.text('View public listing'), findsOneWidget);
    },
  );

  testWidgets(
    'PartyHomeCard explains an active tenancy with zero handover reports cleanly',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: PartyHomeCard(
              tenancy: const TenancySummary(
                id: 'tenancy-0',
                role: 'LANDLORD',
                propertyId: 'prop-1',
                property: '10 Marina Way',
                postalCode: '018983',
                landlord: 'Owner Tan',
                tenant: 'Tenant Ng',
                maintenanceCases: 1,
                inspections: 0,
              ),
              party: 'LANDLORD',
              api: _FakeTenancyApi(),
              onOpen: (_) async {},
            ),
          ),
        ),
      );

      expect(
        find.text('Active tenancy, no handover report attached.'),
        findsOneWidget,
      );
    },
  );
}
