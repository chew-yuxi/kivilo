import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/marketing_photos_screen.dart';
import 'package:kivilo/screens/profile_branding_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/workspace.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/kivilo_search_sheet.dart';

class _FeaturesWaveApi extends Api {
  _FeaturesWaveApi({
    UserProfile? initialProfile,
    AgentBranding? initialBranding,
    List<StudioPropertyCard>? studioCards,
  }) : _profile =
           initialProfile ??
           const UserProfile(
             id: 'agent-1',
             name: 'Rachel Tan',
             phone: '+65 9111 2222',
             country: 'SG',
             email: 'rachel@kivilo.app',
             roles: ['AGENT'],
           ),
       _branding = initialBranding,
       _studioCards = List<StudioPropertyCard>.from(
         studioCards ??
             const [
               StudioPropertyCard(
                 id: 'prop-2',
                 address: '8 Farrer Road, #05-04',
                 country: 'SG',
                 currency: 'SGD',
                 propertyType: 'PRIVATE_NON_LANDED',
                 agencyName: 'Harbour Homes',
                 hasTenancy: false,
                 totalPhotos: 6,
                 originalCount: 4,
                 enhancedCount: 0,
                 stagedCount: 2,
                 listing: PropertyListingSummary(
                   id: 'list-2',
                   slug: 'farrer-8',
                   published: true,
                   listingType: 'RENT',
                   views: 42,
                   enquiries: 3,
                 ),
               ),
             ],
       ),
       super(attachAuth: false);

  UserProfile _profile;
  AgentBranding? _branding;
  final List<StudioPropertyCard> _studioCards;

  final List<Map<String, dynamic>> profileUpdates = [];
  final List<Map<String, dynamic>> brandingSaves = [];
  final List<String> deletedCampaignIds = [];

  @override
  Future<String?> workspacePreference() async => 'personal';

  @override
  Future<UserProfile> me() async => _profile;

  @override
  Future<UserProfile> updateProfile({
    String? name,
    String? phone,
    String? country,
  }) async {
    profileUpdates.add({'name': name, 'phone': phone, 'country': country});
    _profile = UserProfile(
      id: _profile.id,
      name: name ?? _profile.name,
      phone: phone ?? _profile.phone,
      country: country ?? _profile.country,
      email: _profile.email,
      roles: _profile.roles,
    );
    return _profile;
  }

  @override
  Future<AgentBranding?> branding() async => _branding;

  @override
  Future<AgentBranding?> saveBranding(Map<String, dynamic> body) async {
    brandingSaves.add(body);
    _branding = AgentBranding(
      agencyName: body['agencyName'] as String? ?? '',
      agencyLicence: body['agencyLicence'] as String?,
      ceaRegistration: body['ceaRegistration'] as String?,
      phone: body['phone'] as String?,
    );
    return _branding;
  }

  @override
  Future<AgentBranding?> uploadBrandingLogo(Uint8List bytes) async => _branding;

  @override
  Future<AgentBranding?> removeBrandingLogo() async => _branding;

  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async => StudioOverview(
    stagingEnabled: true,
    stagingUsage: const StagingUsage(
      used: 2,
      limit: 60,
      remaining: 58,
      plan: 'PRO',
    ),
    origin: 'https://my.kivilo.app',
    properties: List<StudioPropertyCard>.unmodifiable(_studioCards),
  );

  @override
  Future<void> deleteMarketingCampaign(String propertyId) async {
    deletedCampaignIds.add(propertyId);
    _studioCards.removeWhere((card) => card.id == propertyId);
  }

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async =>
      MarketingWorkspace(
        propertyId: propertyId,
        propertyAddress: '8 Farrer Road, #05-04',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: const StagingUsage(
          used: 2,
          limit: 60,
          remaining: 58,
          plan: 'PRO',
        ),
        assets: const [],
        branding: _branding,
      );

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async =>
      PropertyListingWorkspace(
        propertyId: propertyId,
        propertyAddress: '8 Farrer Road, #05-04',
        country: 'SG',
        currency: 'SGD',
        listing: const PropertyListingInfo(
          published: false,
          listingType: 'RENT',
          title: '8 Farrer Road, #05-04',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
      );
}

List<PropertyWorkItem> _sampleProperties() => [
  PropertyWorkItem.fromJson({
    'id': 'prop-1',
    'address': '18 Cairnhill Rise, #09-02',
    'country': 'SG',
    'state': 'ACTIVE',
    'tenant': 'Wei Ling Tan',
    'landlord': 'David Lim',
    'agencyName': 'Harbour Homes',
    'stage': 'RUNNING',
    'stageLabel': 'Tenancy running',
    'nextStep': 'Check-in signed',
    'attention': {
      'openRepairs': 0,
      'pendingUpdates': 0,
      'depositAnswersMissing': 0,
    },
    'reports': 1,
    'tenancies': 1,
    'marketingPhotoCount': 0,
  }),
  PropertyWorkItem.fromJson({
    'id': 'prop-2',
    'address': '8 Farrer Road, #05-04',
    'country': 'SG',
    'state': 'ACTIVE',
    'tenant': '',
    'landlord': 'Mei Hui Chua',
    'stage': 'PRE_LEASE',
    'stageLabel': 'Ready to lease',
    'nextStep': '6 marketing photos',
    'attention': {
      'openRepairs': 0,
      'pendingUpdates': 0,
      'depositAnswersMissing': 0,
    },
    'reports': 0,
    'tenancies': 0,
    'marketingPhotoCount': 6,
    'listingPublished': true,
    'listingViews': 42,
    'listingEnquiries': 3,
  }),
];

void main() {
  testWidgets(
    'KiviloSearchSheet searches properties, landlords, tenants, and differentiated campaigns',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _FeaturesWaveApi();
      final workspace = Workspace(api);
      final properties = _sampleProperties();
      KiviloSearchResult? picked;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: FilledButton(
                  onPressed: () async {
                    picked = await showKiviloSearchSheet(
                      context: context,
                      api: api,
                      workspace: workspace,
                      properties: properties,
                    );
                  },
                  child: const Text('Open search'),
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open search'));
      await tester.pumpAndSettle();

      // Differentiated Properties vs Marketing campaigns sections.
      expect(find.text('PROPERTIES (2)'), findsOneWidget);
      expect(find.text('MARKETING CAMPAIGNS (1)'), findsOneWidget);

      // Search by landlord name matches property.
      await tester.enterText(find.byType(TextField), 'David Lim');
      await tester.pumpAndSettle();
      expect(find.text('PROPERTIES (1)'), findsOneWidget);
      expect(find.text('18 Cairnhill Rise, #09-02'), findsOneWidget);
      expect(find.text('MARKETING CAMPAIGNS (1)'), findsNothing);

      // Search by tenant name matches property.
      await tester.enterText(find.byType(TextField), 'Wei Ling Tan');
      await tester.pumpAndSettle();
      expect(find.text('PROPERTIES (1)'), findsOneWidget);
      expect(find.text('18 Cairnhill Rise, #09-02'), findsOneWidget);

      // Clearing search shows both again; tapping Campaigns pill scopes only campaigns.
      await tester.tap(find.byTooltip('Clear search'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Campaigns'));
      await tester.tap(find.text('Campaigns'));
      await tester.pumpAndSettle();
      expect(find.text('PROPERTIES (2)'), findsNothing);
      expect(find.text('MARKETING CAMPAIGNS (1)'), findsOneWidget);
      expect(find.text('8 Farrer Road, #05-04'), findsOneWidget);

      // Selecting a campaign returns KiviloCampaignSearchResult.
      await tester.tap(find.text('8 Farrer Road, #05-04'));
      await tester.pumpAndSettle();
      expect(picked, isA<KiviloCampaignSearchResult>());
      expect((picked! as KiviloCampaignSearchResult).propertyId, 'prop-2');

      // Reopen, filter to Properties, and select Cairnhill Rise.
      picked = null;
      await tester.tap(find.text('Open search'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Properties'));
      await tester.tap(find.text('Properties'));
      await tester.pumpAndSettle();
      expect(find.text('MARKETING CAMPAIGNS (1)'), findsNothing);
      await tester.tap(find.text('18 Cairnhill Rise, #09-02'));
      await tester.pumpAndSettle();
      expect(picked, isA<KiviloPropertySearchResult>());
      expect((picked! as KiviloPropertySearchResult).property.id, 'prop-1');
    },
  );

  testWidgets(
    'ProfileBrandingScreen updates profile without agencyName and saves branding when provided',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 900);
      addTearDown(tester.view.reset);

      final api = _FeaturesWaveApi();
      final workspace = Workspace(api)..profile = await api.me();
      UserProfile? returned;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: FilledButton(
                  onPressed: () async {
                    returned = await Navigator.of(context).push<UserProfile>(
                      MaterialPageRoute(
                        builder: (_) => ProfileBrandingScreen(
                          api: api,
                          workspace: workspace,
                        ),
                      ),
                    );
                  },
                  child: const Text('Open profile'),
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open profile'));
      await tester.pumpAndSettle();

      // Shows email and existing phone without requiring agency name.
      expect(find.text('rachel@kivilo.app'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Your name'),
        'Rachel Tan Wei',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Phone / WhatsApp'),
        '+65 9888 7777',
      );
      await tester.pumpAndSettle();

      // Live preview mirrors the edited name and phone right away.
      expect(find.text('Rachel Tan Wei'), findsNWidgets(2));
      expect(find.text('+65 9888 7777'), findsNWidgets(2));

      await tester.tap(find.text('Save changes'));
      await tester.pumpAndSettle();

      expect(api.profileUpdates, hasLength(1));
      expect(api.profileUpdates.single['name'], 'Rachel Tan Wei');
      expect(api.profileUpdates.single['phone'], '+65 9888 7777');
      expect(api.brandingSaves, isEmpty);
      expect(returned?.name, 'Rachel Tan Wei');

      // Now open again and enter agency branding details.
      await tester.tap(find.text('Open profile'));
      await tester.pumpAndSettle();

      final agencyField = find.widgetWithText(TextField, 'Agency name');
      await tester.ensureVisible(agencyField);
      await tester.enterText(agencyField, 'Harbour Homes Realty');
      final ceaField = find.widgetWithText(
        TextField,
        'Your CEA registration (optional)',
      );
      await tester.ensureVisible(ceaField);
      await tester.enterText(ceaField, 'R061234B');
      await tester.pumpAndSettle();

      await tester.drag(find.byType(ListView), const Offset(0, 600));
      await tester.pumpAndSettle();
      expect(find.text('Harbour Homes Realty'), findsNWidgets(2));
      expect(find.text('Rachel Tan Wei, CEA R061234B'), findsOneWidget);

      await tester.tap(find.text('Save changes'));
      await tester.pumpAndSettle();

      expect(api.brandingSaves, hasLength(1));
      expect(api.brandingSaves.single['agencyName'], 'Harbour Homes Realty');
      expect(api.brandingSaves.single['ceaRegistration'], 'R061234B');
    },
  );

  testWidgets(
    'StudioScreen and MarketingPhotosScreen confirm and delete a marketing campaign',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      final api = _FeaturesWaveApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: StudioScreen(api: api, autoShowWalkthrough: false),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('8 Farrer Road, #05-04'), findsOneWidget);
      await tester.tap(find.byTooltip('Campaign options'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete marketing campaign'));
      await tester.pumpAndSettle();
      expect(find.text('Delete marketing campaign?'), findsOneWidget);
      await tester.tap(find.text('Delete campaign'));
      await tester.pumpAndSettle();

      expect(api.deletedCampaignIds, ['prop-2']);
      expect(find.text('Marketing campaign deleted'), findsOneWidget);

      // Verify MarketingPhotosScreen AppBar menu deletes too.
      final api2 = _FeaturesWaveApi();
      var popped = false;
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: FilledButton(
                  onPressed: () async {
                    await Navigator.of(context).push<void>(
                      MaterialPageRoute(
                        builder: (_) => MarketingPhotosScreen(
                          propertyId: 'prop-2',
                          propertyAddress: '8 Farrer Road, #05-04',
                          api: api2,
                        ),
                      ),
                    );
                    popped = true;
                  },
                  child: const Text('Open studio'),
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open studio'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Campaign options'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete marketing campaign'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete campaign'));
      await tester.pumpAndSettle();

      expect(api2.deletedCampaignIds, ['prop-2']);
      expect(popped, isTrue);
    },
  );
}
