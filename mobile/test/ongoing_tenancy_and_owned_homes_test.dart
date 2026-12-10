import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/new_tenancy_screen.dart';
import 'package:kivilo/screens/party_homes_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/workspace.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _FakeTenancyApi extends Api {
  _FakeTenancyApi({
    this.owned = const [],
    this.overview,
  }) : super(attachAuth: false);

  final List<OwnedPropertySummary> owned;
  PropertyOverview? overview;
  final submittedTenancies = <Map<String, dynamic>>[];
  int inviteCalls = 0;
  int tenantInviteCalls = 0;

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

  @override
  Future<List<Contact>> contacts() async => const [
    Contact(
      name: 'Saved Landlord',
      email: 'saved-landlord@example.com',
      roles: ['LANDLORD'],
    ),
    Contact(
      name: 'Saved Tenant',
      email: 'saved-tenant@example.com',
      roles: ['TENANT'],
    ),
  ];

  @override
  Future<PropertyOverview> propertyOverview(String id) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return overview!;
  }

  @override
  Future<Map<String, dynamic>> invitePropertyLandlord(String propertyId) async {
    inviteCalls++;
    const invitedAt = '2026-12-08T10:00:00.000Z';
    if (overview != null) {
      overview = PropertyOverview(
        id: overview!.id,
        address: overview!.address,
        line1: overview!.line1,
        unit: overview!.unit,
        postalCode: overview!.postalCode,
        propertyType: overview!.propertyType,
        state: overview!.state,
        stage: overview!.stage,
        stageLabel: overview!.stageLabel,
        canOpenTimeline: overview!.canOpenTimeline,
        canEditPropertyDetails: overview!.canEditPropertyDetails,
        landlordId: overview!.landlordId,
        landlordName: overview!.landlordName,
        landlordEmail: overview!.landlordEmail,
        canInviteLandlord: overview!.canInviteLandlord,
        landlordInvitedAt: invitedAt,
        canInviteTenant: overview!.canInviteTenant,
        tenantInvitedAt: overview!.tenantInvitedAt,
        terms: overview!.terms,
      );
    }
    return {
      'sentTo': overview?.landlordEmail ?? 'owner@example.com',
      'invitedAt': invitedAt,
    };
  }

  @override
  Future<Map<String, dynamic>> invitePropertyTenant(String propertyId) async {
    tenantInviteCalls++;
    const invitedAt = '2026-12-10T03:00:00.000Z';
    if (overview != null) {
      overview = PropertyOverview(
        id: overview!.id,
        address: overview!.address,
        line1: overview!.line1,
        unit: overview!.unit,
        postalCode: overview!.postalCode,
        propertyType: overview!.propertyType,
        state: overview!.state,
        stage: overview!.stage,
        stageLabel: overview!.stageLabel,
        canOpenTimeline: overview!.canOpenTimeline,
        canEditPropertyDetails: overview!.canEditPropertyDetails,
        landlordId: overview!.landlordId,
        landlordName: overview!.landlordName,
        landlordEmail: overview!.landlordEmail,
        canInviteLandlord: overview!.canInviteLandlord,
        landlordInvitedAt: overview!.landlordInvitedAt,
        canInviteTenant: overview!.canInviteTenant,
        tenantInvitedAt: invitedAt,
        terms: overview!.terms,
      );
    }
    return {
      'sentTo': overview?.terms.firstOrNull?.tenantEmail ?? 'tenant@example.com',
      'invitedAt': invitedAt,
    };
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

  testWidgets(
    'NewTenancyScreen contact pickers fill landlord and tenant fields',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _FakeTenancyApi();
      await tester.pumpWidget(
        MaterialApp(
          home: NewTenancyScreen(
            api: api,
            propertyId: 'prop-1',
            address: '18 Cairnhill Circle',
            currency: 'SGD',
          ),
        ),
      );

      final buttons = find.text('Choose from your contacts');
      expect(buttons, findsNWidgets(2));

      await tester.ensureVisible(buttons.at(0));
      await tester.tap(buttons.at(0));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Saved Landlord'));
      await tester.pumpAndSettle();

      await tester.ensureVisible(buttons.at(1));
      await tester.tap(buttons.at(1));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Saved Tenant'));
      await tester.pumpAndSettle();

      final saveButton = find.widgetWithText(FilledButton, 'Add ongoing tenancy');
      await tester.dragUntilVisible(
        saveButton,
        find.byType(ListView),
        const Offset(0, -300),
      );
      await tester.tap(saveButton);
      await tester.pumpAndSettle();

      expect(api.submittedTenancies.single, containsPair('landlordName', 'Saved Landlord'));
      expect(
        api.submittedTenancies.single,
        containsPair('landlordEmail', 'saved-landlord@example.com'),
      );
      expect(api.submittedTenancies.single, containsPair('tenantName', 'Saved Tenant'));
      expect(
        api.submittedTenancies.single,
        containsPair('tenantEmail', 'saved-tenant@example.com'),
      );
    },
  );

  testWidgets(
    'PropertyScreen shows landlord status cue, sends invite email, and shows Resend with sent date',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _FakeTenancyApi(
        overview: const PropertyOverview(
          id: 'prop-1',
          address: '#08-01, 18 Cairnhill Circle, Singapore 229767',
          line1: '18 Cairnhill Circle',
          unit: '#08-01',
          postalCode: '229767',
          propertyType: 'PRIVATE_NON_LANDED',
          state: 'ACTIVE',
          stage: 'PRE_LEASE',
          stageLabel: 'Ready to lease',
          canOpenTimeline: false,
          canEditPropertyDetails: true,
          landlordId: 'landlord-1',
          landlordName: 'Owner Tan',
          landlordEmail: 'owner@example.com',
          canInviteLandlord: true,
          terms: [],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PropertyScreen(propertyId: 'prop-1', api: api),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.text(
          'Appears in their Homes I own when they sign in with owner@example.com.',
        ),
        findsOneWidget,
      );
      expect(find.text('Send invite email'), findsOneWidget);
      expect(find.text('Share invite'), findsOneWidget);

      await tester.tap(find.text('Send invite email'));
      await tester.pumpAndSettle();

      expect(api.inviteCalls, 1);
      expect(find.text('Invite sent to owner@example.com.'), findsOneWidget);
      expect(find.text('Resend invite email'), findsOneWidget);
      expect(find.textContaining('Invite sent 8 Dec 2026'), findsOneWidget);
    },
  );

  testWidgets(
    'PropertyScreen shows tenant status cue, sends tenant invite, and shows Resend with sent date',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _FakeTenancyApi(
        overview: PropertyOverview(
          id: 'prop-2',
          address: '#10-02, 20 Marina Way, Singapore 018984',
          line1: '20 Marina Way',
          unit: '#10-02',
          postalCode: '018984',
          propertyType: 'PRIVATE_NON_LANDED',
          state: 'ACTIVE',
          stage: 'RUNNING',
          stageLabel: 'Ongoing tenancy',
          canOpenTimeline: false,
          canEditPropertyDetails: true,
          landlordId: 'landlord-1',
          landlordName: 'Owner Tan',
          landlordEmail: 'owner@example.com',
          canInviteLandlord: true,
          canInviteTenant: true,
          terms: const [
            PropertyTerm(
              tenancyId: 'tenancy-2',
              startDate: '2026-12-01T00:00:00.000Z',
              endDate: '2027-11-30T00:00:00.000Z',
              tenant: 'Tenant Ng',
              landlord: 'Owner Tan',
              landlordEmail: 'owner@example.com',
              tenantEmail: 'tenant@example.com',
              canEditDetails: true,
              reports: [],
            ),
          ],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PropertyScreen(propertyId: 'prop-2', api: api),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.text(
          'Appears in their Homes I rent when they sign in with tenant@example.com.',
        ),
        findsOneWidget,
      );
      expect(find.text('Send tenant invite'), findsOneWidget);
      expect(find.text('Share tenant invite'), findsOneWidget);

      await tester.ensureVisible(find.text('Send tenant invite'));
      await tester.tap(find.text('Send tenant invite'));
      await tester.pumpAndSettle();

      expect(api.tenantInviteCalls, 1);
      expect(find.text('Invite sent to tenant@example.com.'), findsOneWidget);
      expect(find.text('Resend tenant invite'), findsOneWidget);
      expect(find.textContaining('Tenant invite sent 10 Dec 2026'), findsOneWidget);
    },
  );
}
