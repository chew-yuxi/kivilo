import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/listing_blast_section.dart';
import 'package:kivilo/screens/new_tenancy_screen.dart';
import 'package:kivilo/screens/property_screen.dart';
import 'package:kivilo/screens/renewal_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/store_billing.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _FakeBilling extends StoreBilling {
  _FakeBilling({this.customStatus});

  final StoreBillingStatus? customStatus;
  final _changes = StreamController<void>.broadcast();

  @override
  String get provider => 'apple';

  @override
  String get storeName => 'App Store';

  @override
  bool get busy => false;

  @override
  String? get errorMessage => null;

  @override
  String? get message => null;

  @override
  Stream<void> get planChanges => _changes.stream;

  @override
  Future<StoreBillingStatus> status(String workspace) async =>
      customStatus ??
      const StoreBillingStatus(
        products: [StorePlanProduct(productId: 'pro_personal', seats: 1)],
        canPurchase: true,
        canManageBilling: true,
        seats: 1,
        seatsNeeded: 1,
        activeProperties: 2,
        limit: 2,
        pro: false,
      );

  @override
  Future<List<ProductDetails>> products(List<StorePlanProduct> catalog) async =>
      [
        for (final item in catalog)
          ProductDetails(
            id: item.productId,
            title: 'Kivilo Pro',
            description: 'Monthly Pro',
            price: 'S\$39.00',
            rawPrice: 39,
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

class _AuditTestApi extends Api {
  _AuditTestApi() : super(attachAuth: false);

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'agent-1',
    name: 'Sarah Lim',
    roles: ['AGENT'],
    contexts: UserContexts(work: true, landlord: false, tenant: false),
    country: 'SG',
  );

  @override
  Future<AgencyIndex> agencies() async => const AgencyIndex(
    agencies: [
      AgencySummary(
        id: 'team-1',
        name: 'Harbour Team',
        role: 'OWNER',
        memberCount: 2,
      ),
    ],
    invitations: [],
  );

  @override
  Future<String?> workspacePreference() async => 'personal';

  @override
  Future<Map<String, dynamic>> createOngoingTenancy(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    throw ApiFailure(t.errorPlanLimit, 403, code: 'plan_limit');
  }

  @override
  Future<Map<String, dynamic>> renewal(String tenancyId) async => {
    'property': '12 Marina Way #18-04',
    'tenant': 'Alex Tan',
    'endDate': '2026-12-31',
    'monthlyRent': '4500',
    'deposit': '9000',
    'minorRepairCap': '200',
    'currency': 'SGD',
    'rooms': ['Living room'],
    'collaborators': <dynamic>[],
  };

  @override
  Future<String> createRenewal(
    String tenancyId,
    Map<String, dynamic> body,
  ) async {
    throw ApiFailure(t.errorPlanLimit, 403, code: 'plan_limit');
  }

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async =>
      const PropertyListingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way #18-04',
        country: 'SG',
        currency: 'SGD',
        listing: PropertyListingInfo(
          published: false,
          listingType: 'RENT',
          title: '2BR Marina One',
        ),
        channels: [],
        analytics: ListingAnalytics(),
        enquiries: [],
      );

  @override
  Future<GeneratedListingCopyResult> generateListingCopy(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    throw ApiFailure(
      t.errorListingCopyLimit,
      429,
      code: 'listing_copy_limit',
    );
  }

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async => const StudioOverview(
    stagingEnabled: true,
    stagingUsage: StagingUsage(
      used: 0,
      limit: 3,
      remaining: 3,
      plan: 'FREE',
      isTrial: true,
    ),
    origin: 'https://my.kivilo.app',
    properties: [],
  );

  @override
  Future<PropertyOverview> propertyOverview(String id) async =>
      const PropertyOverview(
        id: 'prop-1',
        address: '12 Marina Way #18-04, Singapore 018971',
        line1: '12 Marina Way',
        unit: '#18-04',
        postalCode: '018971',
        propertyType: 'CONDO',
        state: 'ACTIVE',
        stage: 'RUNNING',
        stageLabel: 'Running',
        canOpenTimeline: true,
        canEditPropertyDetails: true,
        terms: [
          PropertyTerm(
            tenancyId: 'ten-1',
            tenant: 'Alex Tan',
            landlord: 'Owner Ng',
            startDate: '2025-01-01',
            endDate: '2027-01-01',
            canRenew: true,
            reports: [],
          ),
        ],
      );
}

void main() {
  testWidgets(
    'BillingScreen displays usage bar, all 6 Pro unlocks, and clean team owner note',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _AuditTestApi();
      final billing = _FakeBilling();

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: api, billing: billing),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.text(t.billingPlanFree), findsOneWidget);
      expect(find.text('Free plan'), findsNothing);
      await tester.scrollUntilVisible(
        find.text('50 GB workspace storage'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(
        find.text(
          '100 AI virtual staging credits every month (including 2K Studio HD)',
        ),
        findsOneWidget,
      );
      expect(
        find.text('Unlimited active properties and renewals'),
        findsOneWidget,
      );
      expect(find.text('60-second room walkthrough videos'), findsOneWidget);
      expect(
        find.text('Unlimited verified listing copy'),
        findsOneWidget,
      );
      expect(
        find.text('Unlimited client due diligence checks'),
        findsOneWidget,
      );
      expect(find.text('50 GB workspace storage'), findsOneWidget);

      final teamBilling = _FakeBilling(
        customStatus: const StoreBillingStatus(
          products: [],
          canPurchase: false,
          canManageBilling: true,
          seats: 1,
          seatsNeeded: 2,
          activeProperties: 1,
          limit: 2,
          pro: false,
          provider: null,
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(
            key: const ValueKey('team-unavailable'),
            api: api,
            billing: teamBilling,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Personal'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Harbour Team').last);
      await tester.pumpAndSettle();

      expect(
        find.textContaining(
          'Team plans are managed by a team owner or manager.',
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'NewTenancyScreen and RenewalScreen offer direct Upgrade to Pro CTA on plan_limit',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _AuditTestApi();
      final billing = _FakeBilling();

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: NewTenancyScreen(
            api: api,
            billing: billing,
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
      final listScroll = find.descendant(
        of: find.byType(ListView),
        matching: find.byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
        ),
      );
      final addBtn = find.widgetWithText(FilledButton, 'Add ongoing tenancy');
      await tester.scrollUntilVisible(addBtn, 300, scrollable: listScroll);
      await tester.tap(addBtn);
      await tester.pumpAndSettle();

      expect(find.text(t.errorPlanLimit), findsOneWidget);
      final upgradeBtn = find.widgetWithText(FilledButton, 'Upgrade to Pro');
      expect(upgradeBtn, findsOneWidget);
      await tester.ensureVisible(upgradeBtn);
      await tester.pumpAndSettle();
      await tester.tap(upgradeBtn);
      await tester.pumpAndSettle();
      expect(find.byType(BillingScreen), findsOneWidget);

      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('renewal-app'),
          theme: buildKiviloTheme(),
          home: RenewalScreen(
            tenancyId: 'ten-1',
            api: api,
            billing: billing,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final renewScroll = find.descendant(
        of: find.byType(ListView),
        matching: find.byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
        ),
      );
      final renewBtn = find.widgetWithText(FilledButton, t.createRenewal);
      await tester.scrollUntilVisible(renewBtn, 300, scrollable: renewScroll);
      await tester.tap(renewBtn);
      await tester.pumpAndSettle();

      expect(find.text(t.errorPlanLimit), findsOneWidget);
      final renewUpgrade = find.widgetWithText(FilledButton, 'Upgrade to Pro');
      expect(renewUpgrade, findsOneWidget);
      await tester.ensureVisible(renewUpgrade);
      await tester.pumpAndSettle();
      await tester.tap(renewUpgrade);
      await tester.pumpAndSettle();
      expect(find.byType(BillingScreen), findsOneWidget);
    },
  );

  testWidgets(
    'ListingBlastSection attaches Upgrade SnackBar action on listing_copy_limit',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _AuditTestApi();
      final billing = _FakeBilling();

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: ListingBlastSection(
              propertyId: 'prop-1',
              api: api,
              billing: billing,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Edit details'));
      await tester.pumpAndSettle();

      final drawerScroll = find.byType(Scrollable).last;
      final draftButton = find.text('Draft description');
      await tester.scrollUntilVisible(
        draftButton,
        300,
        scrollable: drawerScroll,
      );
      await tester.tap(draftButton);
      await tester.pumpAndSettle();

      // Editor stays open so unsaved listing edits are never lost on quota errors,
      // and inline Upgrade opens BillingScreen cleanly without discarding the drawer.
      expect(find.text('Edit listing'), findsOneWidget);
      expect(find.text(t.errorListingCopyLimit), findsOneWidget);
      expect(find.widgetWithText(SnackBarAction, 'Upgrade'), findsOneWidget);
      final inlineUpgrade = find.widgetWithText(OutlinedButton, 'Upgrade');
      await tester.ensureVisible(inlineUpgrade);
      await tester.pumpAndSettle();
      await tester.tap(inlineUpgrade);
      await tester.pumpAndSettle();
      expect(find.byType(BillingScreen), findsOneWidget);
    },
  );

  testWidgets(
    'PropertyScreen demotes Add ongoing tenancy into More when a tenancy is running',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PropertyScreen(propertyId: 'prop-1', api: _AuditTestApi()),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.widgetWithText(OutlinedButton, 'Add ongoing tenancy'),
        findsNothing,
      );
      final propScroll = find.descendant(
        of: find.byType(ListView),
        matching: find.byWidgetPredicate(
          (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
        ),
      );
      await tester.scrollUntilVisible(
        find.widgetWithText(ListTile, 'Add ongoing tenancy'),
        300,
        scrollable: propScroll,
      );
      expect(
        find.widgetWithText(ListTile, 'Add ongoing tenancy'),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'StudioScreen does not auto-open walkthrough drawer on cold first open',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(api: _AuditTestApi()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Stage & brighten in 10 seconds'), findsNothing);
      expect(find.text('Preview 4-room walkthrough'), findsOneWidget);
    },
  );

  test('store submission listings have updated limits, copy, and zero em/en dashes', () {
    final us = jsonDecode(
      File('store/submission/apple-listing-en-US.json').readAsStringSync(),
    ) as Map<String, dynamic>;
    final gb = jsonDecode(
      File('store/submission/apple-listing-en-GB.json').readAsStringSync(),
    ) as Map<String, dynamic>;
    final play = jsonDecode(
      File('store/submission/play-listing-en-US.json').readAsStringSync(),
    ) as Map<String, dynamic>;

    expect(us['subtitle'], 'Rental Handovers & AI Staging');
    final keywords = us['keywords'] as String;
    expect(keywords.contains('condo'), isTrue);
    expect(keywords.length, lessThanOrEqualTo(100));

    for (final listing in [us, gb]) {
      final desc = listing['description'] as String;
      expect(desc, contains('2 active properties'));
      expect(desc, contains('3 free virtual staging credits'));
      expect(desc, contains('for Personal workspaces'));
      expect(desc, isNot(contains('for Personal and team workspaces')));
      expect(desc, isNot(contains('narrated')));
      expect(desc, isNot(contains('\u2014')));
      expect(desc, isNot(contains('\u2013')));
      expect(listing['promotionalText'] as String, contains('2 active properties'));
    }

    final playDesc = play['fullDescription'] as String;
    expect(playDesc, contains('2 active properties'));
    expect(playDesc, contains('3 free virtual staging credits'));
    expect(playDesc, isNot(contains('narrated')));
    expect(playDesc, isNot(contains('\u2014')));
    expect(playDesc, isNot(contains('\u2013')));
  });
}
