import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:in_app_purchase_android/billing_client_wrappers.dart';
import 'package:in_app_purchase_android/in_app_purchase_android.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/billing.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/marketing_asset.dart';
import 'package:kivilo/models/referral_summary.dart';
import 'package:kivilo/models/report.dart';
import 'package:kivilo/screens/batch_staging_composer_screen.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/listing_blast_section.dart';
import 'package:kivilo/screens/photo_studio_editor_screen.dart';
import 'package:kivilo/screens/report_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/external_url.dart';
import 'package:kivilo/services/play_billing.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/whatsapp_share.dart';
import 'package:kivilo/ui/kivilo_icons.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:url_launcher/url_launcher.dart';

class _ReferralBillingApi extends Api {
  _ReferralBillingApi({
    this.referralSummary,
    this.claimAlreadyClaimed = false,
    this.claimCreditsGranted = 3,
    this.extraAgencies = const [],
  }) : super(attachAuth: false, cache: ReadCache());

  ReferralSummary? referralSummary;
  bool failReferrals = false;
  bool failAgencies = false;
  final bool claimAlreadyClaimed;
  final int claimCreditsGranted;
  final List<AgencySummary> extraAgencies;
  final claimedCodes = <String>[];
  int fetchReferralsCalls = 0;
  int agenciesCalls = 0;

  @override
  String? get currentOwnerId => 'agent-1';

  @override
  Future<String?> workspacePreference() async => 'personal';

  @override
  Future<AgencyIndex> agencies() async {
    agenciesCalls++;
    if (failAgencies) {
      throw ApiFailure.noConnection;
    }
    return AgencyIndex(agencies: extraAgencies, invitations: const []);
  }

  @override
  Future<StoreBillingStatus> playBillingStatus(String agencyId) async =>
      const StoreBillingStatus(
        products: [
          StorePlanProduct(
            productId: 'kivilo_pro',
            basePlanId: 'monthly',
            seats: 1,
          ),
        ],
        canPurchase: true,
        canManageBilling: true,
        seats: 1,
        seatsNeeded: 1,
        activeProperties: 2,
        limit: 5,
        pro: false,
      );

  @override
  Future<ReferralSummary?> fetchReferrals() async {
    fetchReferralsCalls++;
    if (failReferrals) {
      throw const ApiFailure('Server error', 500);
    }
    return referralSummary;
  }

  @override
  Future<ReferralClaimResult> claimReferralCode(String code) async {
    claimedCodes.add(code);
    final updated = ReferralSummary(
      code: referralSummary?.code ?? 'KVL8H2M9',
      shareUrl:
          referralSummary?.shareUrl ??
          'https://my.kivilo.app/login?ref=KVL8H2M9',
      whatsappText:
          referralSummary?.whatsappText ??
          'Join me on Kivilo: https://my.kivilo.app/login?ref=KVL8H2M9',
      welcomeCredits: 3,
      rewardCredits: 5,
      rewardedCount: referralSummary?.rewardedCount ?? 0,
      pendingCount: referralSummary?.pendingCount ?? 0,
      totalEarnedCredits: referralSummary?.totalEarnedCredits ?? 0,
      maxRewarded: 20,
      claimedCode: code,
      canClaim: false,
    );
    referralSummary = updated;
    return ReferralClaimResult(
      referralId: 'ref-1',
      code: code,
      creditsGranted: claimCreditsGranted,
      alreadyClaimed: claimAlreadyClaimed,
      summary: updated,
    );
  }
}

class _FakePlayStore extends InAppPurchasePlatform {
  final updates = StreamController<List<PurchaseDetails>>.broadcast();
  final details = <ProductDetails>[];

  @override
  Stream<List<PurchaseDetails>> get purchaseStream => updates.stream;

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<ProductDetailsResponse> queryProductDetails(
    Set<String> identifiers,
  ) async => ProductDetailsResponse(productDetails: details, notFoundIDs: []);

  @override
  Future<void> restorePurchases({String? applicationUserName}) async {}
}

GooglePlayProductDetails _playProduct() =>
    GooglePlayProductDetails.fromProductDetails(
      ProductDetailsWrapper(
        productId: 'kivilo_pro',
        title: 'Kivilo Pro',
        name: 'Kivilo Pro',
        description: 'Unlimited active properties',
        productType: ProductType.subs,
        subscriptionOfferDetails: [
          SubscriptionOfferDetailsWrapper(
            basePlanId: 'monthly',
            offerTags: const [],
            offerIdToken: 'kivilo_pro:monthly',
            pricingPhases: [
              PricingPhaseWrapper(
                billingCycleCount: 0,
                billingPeriod: 'P1M',
                formattedPrice: 'SGD 39.00',
                priceAmountMicros: 39000000,
                priceCurrencyCode: 'SGD',
                recurrenceMode: RecurrenceMode.infiniteRecurring,
              ),
            ],
          ),
        ],
      ),
    ).single;

class _ShareApi extends Api {
  _ShareApi({
    this.reportStatus = 'COMPLETED',
    this.inspectionStatus = 'COMPLETED',
    this.signingRound = 2,
    this.signAs,
    this.viewerRole,
    this.isAgent,
    this.shareToken,
    this.shareUrl,
    this.inspectionShareToken = 'tok-123',
    this.inspectionShareUrl = 'https://my.kivilo.app/reports/tok-123',
    this.mintedShareUrl = 'https://my.kivilo.app/reports/tok-123',
    this.failSecondInspectionFetch = false,
    this.shareFailsWith404 = false,
    this.signingParties = const [],
    this.listingWorkspace,
    this.refreshedMarketingWorkspace,
  }) : super(attachAuth: false, cache: ReadCache());

  final String reportStatus;
  final String inspectionStatus;
  final int? signingRound;
  final String? signAs;
  final String? viewerRole;
  final bool? isAgent;
  String? shareToken;
  String? shareUrl;
  String? inspectionShareToken;
  String? inspectionShareUrl;
  String mintedShareUrl;
  final bool failSecondInspectionFetch;
  final bool shareFailsWith404;
  final List<Map<String, dynamic>> signingParties;
  final PropertyListingWorkspace? listingWorkspace;
  final MarketingWorkspace? refreshedMarketingWorkspace;
  int shareCalls = 0;
  int inspectionCalls = 0;

  @override
  Future<SignedReport> report(String inspectionId) async =>
      SignedReport.fromJson({
        'id': inspectionId,
        'kind': 'CHECK_IN',
        'status': reportStatus,
        'signingRound': signingRound,
        'signAs': signAs,
        if (viewerRole != null) 'viewerRole': viewerRole,
        if (isAgent != null) 'isAgent': isAgent,
        if (shareToken != null) 'shareToken': shareToken,
        if (shareUrl != null) 'shareUrl': shareUrl,
        'property': '12 Marina Boulevard #08-02',
        'landlord': 'Tan Wei Ming',
        'tenant': 'Priya Raman',
        'agent': 'Jocelyn Ng',
        'startDate': '2026-10-01T00:00:00.000Z',
        'endDate': '2027-09-30T00:00:00.000Z',
        'deposit': '5000',
        'rooms': const <Map<String, dynamic>>[],
        'signatures': const <Map<String, dynamic>>[],
      });

  @override
  Future<InspectionDetail> inspection(String id) async {
    inspectionCalls++;
    if (failSecondInspectionFetch && inspectionCalls > 2) {
      throw ApiFailure.noConnection;
    }
    return InspectionDetail.fromJson({
      'id': id,
      'kind': 'CHECK_IN',
      'status': inspectionStatus,
      'signingRound': signingRound,
      'property': '12 Marina Boulevard #08-02',
      'landlord': 'Tan Wei Ming',
      'tenant': 'Priya Raman',
      'landlordId': 'landlord-1',
      'tenantId': 'tenant-1',
      'summary': null,
      'baselineId': null,
      'checkOutId': null,
      'shareToken': inspectionShareToken,
      'shareUrl': inspectionShareUrl,
      'rooms': const <Map<String, dynamic>>[],
      'signatures': const <Map<String, dynamic>>[],
      'signingParties': signingParties,
      'findings': const <Map<String, dynamic>>[],
      'maintenanceHistory': const <Map<String, dynamic>>[],
      'checkOutItems': const <Map<String, dynamic>>[],
      'checkInItems': const <Map<String, dynamic>>[],
      'latestAssessment': null,
      'assessmentDraftChanged': false,
    });
  }

  @override
  Future<String> share(String inspectionId) async {
    shareCalls++;
    if (shareFailsWith404) {
      throw const ApiFailure('Not found', 404);
    }
    inspectionShareUrl = mintedShareUrl;
    shareUrl = mintedShareUrl;
    return mintedShareUrl;
  }

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async =>
      listingWorkspace!;

  @override
  Future<MarketingWorkspace> marketingAssets(String propertyId) async =>
      refreshedMarketingWorkspace!;

  @override
  Future<MarketingStagingBatchResult> stageMarketingBatch(
    String propertyId, {
    List<String>? assetIds,
    String? style,
    List<BatchStagingItem>? items,
    String quality = 'STANDARD',
  }) async {
    throw const ApiFailure('Not enough credits', 403, code: 'staging_limit_reached');
  }
}

final Uint8List _tinyPng = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
);

class _StatusAdapter implements HttpClientAdapter {
  _StatusAdapter(this.statusCode, this.body);
  final int statusCode;
  final String body;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    body,
    statusCode,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );
}

DioException _dioError(int statusCode, Map<String, dynamic> data) =>
    DioException(
      requestOptions: RequestOptions(path: '/api/v1/referrals/claim'),
      response: Response(
        requestOptions: RequestOptions(path: '/api/v1/referrals/claim'),
        statusCode: statusCode,
        data: data,
      ),
      type: DioExceptionType.badResponse,
    );

void main() {
  tearDown(() {
    debugUrlLauncherOverride = null;
    AppLanguage.choice.value = null;
    AppLanguage.resolve(const [Locale('en')]);
  });

  group('WhatsApp URI and copy builders', () {
    test('buildWhatsAppUri builds safe percent-encoded wa.me universal link', () {
      final uri = buildWhatsAppUri(
        '  Hello from #08-02 & Co!\nhttps://my.kivilo.app/reports/abc  ',
      );
      expect(uri.scheme, 'https');
      expect(uri.host, 'wa.me');
      expect(uri.path, '/');
      expect(uri.toString(), startsWith('https://wa.me/?text='));
      expect(uri.toString(), contains('%20'));
      expect(
        uri.queryParameters['text'],
        'Hello from #08-02 & Co!\nhttps://my.kivilo.app/reports/abc',
      );
    });

    test('kiviloSigningLink defaults to https://my.kivilo.app and attaches email and round', () {
      expect(kiviloPublicWebOrigin, 'https://my.kivilo.app');
      expect(
        kiviloSigningLink('insp-1'),
        'https://my.kivilo.app/sign/insp-1',
      );
      expect(
        kiviloSigningLink('insp-1'),
        isNot(contains('nottoosweetlabs.com')),
      );
      expect(
        kiviloSigningLink(
          'insp-1',
          email: 'tenant@example.com',
          base: Uri.parse('https://my.kivilo.app'),
        ),
        'https://my.kivilo.app/sign/insp-1?email=tenant%40example.com',
      );
      expect(
        kiviloSigningLink(
          'insp-1',
          email: 'tenant@example.com',
          round: 3,
        ),
        'https://my.kivilo.app/sign/insp-1?email=tenant%40example.com&round=3',
      );
      expect(
        kiviloSigningLink('insp-1', round: 2),
        'https://my.kivilo.app/sign/insp-1?round=2',
      );
      expect(
        kiviloSigningLink('insp-1', round: 0),
        'https://my.kivilo.app/sign/insp-1?round=0',
      );
    });

    test('plain-English Singapore agent copy builders contain expected details and zero banned punctuation', () {
      final messages = [
        whatsappSigningLinkMessage(
          address: '12 Marina Boulevard #08-02',
          reportKind: 'check-in',
          signingLink: 'https://my.kivilo.app/sign/insp-1?round=2',
          recipientName: 'Priya',
        ),
        whatsappCompletedReportMessage(
          address: '12 Marina Boulevard #08-02',
          reportKind: 'check-out',
          reportLink: 'https://my.kivilo.app/reports/tok-1',
        ),
        whatsappPartyInviteMessage(
          address: '12 Marina Boulevard #08-02',
          isLandlord: true,
          partyName: 'Tan Wei Ming',
          partyEmail: 'tan@example.com',
        ),
        whatsappPartyInviteMessage(
          address: '12 Marina Boulevard #08-02',
          isLandlord: false,
          inviteLink: 'https://my.kivilo.app/login',
          partyName: 'Priya',
          partyEmail: 'priya@example.com',
        ),
        whatsappListingMessage(
          address: '12 Marina Boulevard #08-02',
          listingLink: 'https://my.kivilo.app/l/marina-0802?src=wa',
          headline: 'Bright 2BR near Downtown MRT',
        ),
        whatsappReferralMessage(
          shareUrl: 'https://my.kivilo.app/login?ref=KVL8H2M9',
        ),
      ];

      expect(messages[0], contains('Hi Priya,'));
      expect(messages[0], contains('check-in report'));
      expect(messages[0], contains('https://my.kivilo.app/sign/insp-1?round=2'));
      expect(messages[1], contains('completed check-out report'));
      expect(messages[1], contains('https://my.kivilo.app/reports/tok-1'));
      expect(messages[2], contains('https://kivilo.app'));
      expect(messages[2], contains('https://my.kivilo.app/login'));
      expect(messages[2], contains('Homes I own'));
      expect(messages[3], contains('https://kivilo.app'));
      expect(messages[3], contains('Homes I rent'));
      expect(messages[4], contains('Bright 2BR near Downtown MRT'));
      expect(messages[4], contains('https://my.kivilo.app/l/marina-0802?src=wa'));
      expect(
        messages[5],
        contains(
          'Try Kivilo with 3 bonus virtual staging credits for your next handover or listing:',
        ),
      );
      expect(messages[5], isNot(contains('Give 3 staging credits, get 5')));
      expect(messages[5], contains('https://my.kivilo.app/login?ref=KVL8H2M9'));

      for (final msg in messages) {
        expect(msg, isNot(contains('\u2014')));
        expect(msg, isNot(contains('\u2013')));
        expect(msg, isNot(contains('--')));
        expect(msg, isNot(contains('\u00B7')));
      }
    });

    test('shareOnWhatsApp opens wa.me URI through openWebUrl', () async {
      final launched = <(Uri, LaunchMode)>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add((uri, mode));
        return true;
      };

      await shareOnWhatsApp('Check-in ready: https://my.kivilo.app/sign/1');
      expect(launched, hasLength(1));
      expect(launched.single.$1.host, 'wa.me');
      expect(launched.single.$2, LaunchMode.externalApplication);
      expect(
        launched.single.$1.queryParameters['text'],
        'Check-in ready: https://my.kivilo.app/sign/1',
      );
    });
  });

  group('OTA-safe CustomPaint icons', () {
    testWidgets('KiviloWhatsAppIcon, KiviloCopyIcon and KiviloGiftIcon paint without Icon font glyphs', (
      tester,
    ) async {
      for (final theme in [buildKiviloTheme(), buildKiviloDarkTheme()]) {
        await tester.pumpWidget(
          MaterialApp(
            theme: theme,
            home: const Scaffold(
              body: Row(
                children: [
                  KiviloWhatsAppIcon(size: 18),
                  KiviloCopyIcon(size: 18),
                  KiviloGiftIcon(size: 20),
                ],
              ),
            ),
          ),
        );
        expect(find.byType(KiviloWhatsAppIcon), findsOneWidget);
        expect(find.byType(KiviloCopyIcon), findsOneWidget);
        expect(find.byType(KiviloGiftIcon), findsOneWidget);
        expect(find.byType(CustomPaint), findsWidgets);
        expect(find.byType(Icon), findsNothing);
      }
    });
  });

  group('ReferralSummary parsing, API resilience, and localized ReferralError codes', () {
    test('ReferralSummary.fromJson parses full payload and defaults cleanly', () {
      final full = ReferralSummary.fromJson({
        'code': 'KVL8H2M9',
        'shareUrl': 'https://my.kivilo.app/login?ref=KVL8H2M9',
        'whatsappText': 'Join me on Kivilo!',
        'welcomeCredits': 3,
        'rewardCredits': 5,
        'rewardedCount': 4,
        'pendingCount': 2,
        'totalEarnedCredits': 20,
        'maxRewarded': 20,
        'claimedCode': 'KVL2ABCD',
        'canClaim': false,
      });
      expect(full.code, 'KVL8H2M9');
      expect(full.shareUrl, 'https://my.kivilo.app/login?ref=KVL8H2M9');
      expect(full.whatsappText, 'Join me on Kivilo!');
      expect(full.welcomeCredits, 3);
      expect(full.rewardCredits, 5);
      expect(full.rewardedCount, 4);
      expect(full.pendingCount, 2);
      expect(full.totalEarnedCredits, 20);
      expect(full.maxRewarded, 20);
      expect(full.claimedCode, 'KVL2ABCD');
      expect(full.canClaim, isFalse);

      final minimal = ReferralSummary.fromJson({
        'code': 'KVL99999',
        'shareUrl': 'https://my.kivilo.app/login?ref=KVL99999',
        'whatsappText': '',
      });
      expect(minimal.welcomeCredits, 3);
      expect(minimal.rewardCredits, 5);
      expect(minimal.maxRewarded, 20);
      expect(minimal.claimedCode, isNull);
      expect(minimal.canClaim, isFalse);
    });

    test('Api.fetchReferrals returns null on 404 and rethrows on 500', () async {
      final dio404 = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StatusAdapter(404, '{"error":"not_found"}');
      final api404 = Api(dio: dio404, attachAuth: false, cache: ReadCache());
      expect(await api404.fetchReferrals(), isNull);

      final dio500 = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StatusAdapter(500, '{"error":"server_error"}');
      final api500 = Api(dio: dio500, attachAuth: false, cache: ReadCache());
      await expectLater(api500.fetchReferrals(), throwsA(isA<ApiFailure>()));
    });

    test('ApiFailure maps distinct referral error codes in en/zh/th and preserves serverMessage on not_found', () {
      for (final locale in const [Locale('en'), Locale('zh'), Locale('th')]) {
        AppLanguage.resolve([locale]);
        expect(
          ApiFailure.fromDio(_dioError(404, {'error': 'referral_not_found'})).message,
          t.errorReferralNotFound,
        );
        expect(
          ApiFailure.fromDio(_dioError(400, {'error': 'referral_invalid_code'})).message,
          t.errorReferralInvalidCode,
        );
        expect(
          ApiFailure.fromDio(_dioError(409, {'error': 'referral_self'})).message,
          t.errorReferralSelf,
        );
        expect(
          ApiFailure.fromDio(_dioError(409, {'error': 'referral_already_claimed'})).message,
          t.errorReferralAlreadyClaimed,
        );
        expect(
          ApiFailure.fromDio(_dioError(409, {'error': 'referral_ineligible'})).message,
          t.errorReferralIneligible,
        );
        expect(
          ApiFailure.fromDio(_dioError(404, {'error': 'not_found'})).message,
          t.errorNotFound,
        );
        expect(
          ApiFailure.fromDio(
            _dioError(404, {'error': 'not_found', 'message': 'Custom not found'}),
          ).message,
          'Custom not found',
        );
      }
    });
  });

  group('BillingScreen referral card and zh/th paywall localization', () {
    late _FakePlayStore store;
    late PlayBilling billing;
    late _ReferralBillingApi api;

    setUp(() {
      store = _FakePlayStore()..details.add(_playProduct());
      api = _ReferralBillingApi(
        referralSummary: const ReferralSummary(
          code: 'KVL8H2M9',
          shareUrl: 'https://my.kivilo.app/login?ref=KVL8H2M9',
          whatsappText:
              'Join me on Kivilo for property handovers: https://my.kivilo.app/login?ref=KVL8H2M9',
          welcomeCredits: 3,
          rewardCredits: 5,
          rewardedCount: 2,
          pendingCount: 1,
          totalEarnedCredits: 10,
          maxRewarded: 20,
          claimedCode: null,
          canClaim: true,
        ),
        extraAgencies: const [
          AgencySummary(
            id: 'team-1',
            name: 'Marina Team',
            role: 'OWNER',
            memberCount: 2,
          ),
        ],
      );
      billing = PlayBilling(
        api: api,
        store: store,
        ownedPurchases: () async => const [],
      );
    });

    tearDown(() async {
      billing.dispose();
      await store.updates.close();
    });

    testWidgets('fetches referrals once on load, not again on workspace toggle, and claims code inline', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };
      String? clipboardText;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, (call) async {
            if (call.method == 'Clipboard.setData') {
              clipboardText = (call.arguments as Map)['text'] as String?;
            }
            return null;
          });
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(SystemChannels.platform, null);
      });

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: api, billing: billing),
        ),
      );
      await tester.pumpAndSettle();

      // Fetched exactly once during initialization (not duplicated in _load).
      expect(api.fetchReferralsCalls, 1);

      // Toggling workspace must not re-fetch referrals.
      await tester.tap(find.text('Personal'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Marina Team').last);
      await tester.pumpAndSettle();
      expect(api.fetchReferralsCalls, 1);

      await tester.scrollUntilVisible(
        find.text('Give 3 staging credits, get 5'),
        300,
      );
      await tester.pumpAndSettle();

      expect(find.text('Give 3 staging credits, get 5'), findsOneWidget);
      expect(find.text('KVL8H2M9'), findsOneWidget);
      expect(find.text('10'), findsOneWidget);
      expect(find.text('2/20'), findsOneWidget);
      expect(find.text('1'), findsOneWidget);

      await tester.ensureVisible(find.text('Copy link'));
      await tester.tap(find.text('Copy link'));
      await tester.pumpAndSettle();
      expect(clipboardText, 'https://my.kivilo.app/login?ref=KVL8H2M9');
      expect(find.text('Referral link copied.'), findsOneWidget);

      await tester.ensureVisible(find.text('Share on WhatsApp'));
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/login?ref=KVL8H2M9'),
      );

      await tester.scrollUntilVisible(
        find.text('Have a referral code?'),
        200,
      );
      await tester.tap(find.text('Have a referral code?'));
      await tester.pumpAndSettle();

      final field = tester.widget<TextField>(find.byType(TextField));
      expect(field.maxLength, 16);

      await tester.enterText(find.byType(TextField), 'kvl2abcd');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Apply'));
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(api.claimedCodes, ['KVL2ABCD']);
      expect(find.text('Referral code applied: KVL2ABCD'), findsOneWidget);
      expect(
        find.text('Referral code KVL2ABCD applied. 3 staging credits added.'),
        findsOneWidget,
      );
    });

    testWidgets('shows referralClaimedAlready when alreadyClaimed is true even if creditsGranted > 0', (
      tester,
    ) async {
      final alreadyApi = _ReferralBillingApi(
        referralSummary: api.referralSummary,
        claimAlreadyClaimed: true,
        claimCreditsGranted: 3,
      );
      final alreadyBilling = PlayBilling(
        api: alreadyApi,
        store: store,
        ownedPurchases: () async => const [],
      );
      addTearDown(alreadyBilling.dispose);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: alreadyApi, billing: alreadyBilling),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(find.text('Have a referral code?'), 300);
      await tester.ensureVisible(find.text('Have a referral code?'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Have a referral code?'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'KVL2ABCD');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Apply'));
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      expect(find.text('Referral code KVL2ABCD applied.'), findsOneWidget);
      expect(find.textContaining('staging credits added'), findsNothing);
    });

    testWidgets('renders paywall and referral card fully localized in zh', (
      tester,
    ) async {
      AppLanguage.resolve(const [Locale('zh')]);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: api, billing: billing),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('每月 100 点 AI 虚拟软装额度（含高清 (2K)）'),
        250,
      );
      expect(find.text('每月 100 点 AI 虚拟软装额度（含高清 (2K)）'), findsOneWidget);
      expect(find.text('不限活跃房源与续约数量'), findsOneWidget);
      expect(find.text('60 秒房间实拍巡检视频'), findsOneWidget);
      expect(find.text('不限次数客户尽职调查'), findsOneWidget);
      expect(find.text('50 GB 工作区云端存储空间'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('送出 3 点虚拟软装额度，赚取 5 点'),
        250,
      );
      expect(find.text('邀请中介'), findsOneWidget);
      expect(find.text('送出 3 点虚拟软装额度，赚取 5 点'), findsOneWidget);
      expect(find.textContaining('将链接分享给同行中介'), findsOneWidget);
      expect(find.text('复制链接'), findsOneWidget);
      expect(find.text('通过 WhatsApp 分享'), findsOneWidget);
      expect(find.text('有推荐码？'), findsOneWidget);
      expect(t.referralApply, '应用');
      expect(t.referralApplying, '正在应用...');
      expect(t.billingTeamManagedOnWeb, isNot(contains('网页端')));

      await tester.scrollUntilVisible(
        find.textContaining('费用将从您的 Google Play 账户扣除'),
        250,
      );
      expect(find.textContaining('费用将从您的 Google Play 账户扣除'), findsOneWidget);
    });

    testWidgets('renders paywall and referral card cleanly in th on 320px viewport without overflow', (
      tester,
    ) async {
      AppLanguage.resolve(const [Locale('th')]);
      tester.view.physicalSize = const Size(320, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: api, billing: billing),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('พื้นที่เก็บข้อมูล 50 GB สำหรับพื้นที่ทำงาน'),
        250,
      );
      expect(
        find.text('เครดิตจัดแต่งห้องเสมือนจริง AI 100 เครดิตทุกเดือน (รวม 2K Studio HD)'),
        findsOneWidget,
      );
      expect(find.text('พื้นที่เก็บข้อมูล 50 GB สำหรับพื้นที่ทำงาน'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('มอบเครดิตจัดแต่งห้อง 3 เครดิต รับเพิ่ม 5 เครดิต'),
        250,
      );
      expect(find.text('แนะนำเพื่อนนายหน้า'), findsOneWidget);
      expect(find.text('มอบเครดิตจัดแต่งห้อง 3 เครดิต รับเพิ่ม 5 เครดิต'), findsOneWidget);
      expect(find.text('คัดลอกลิงก์'), findsOneWidget);
      expect(find.text('แชร์ทาง WhatsApp'), findsOneWidget);
      expect(find.text('มีรหัสแนะนำใช่ไหม?'), findsOneWidget);
      expect(t.billingTeamManagedOnWeb, isNot(contains('ผ่านเว็บไซต์')));
      expect(t.stagingFreeRemainingSummary(3), isNot(contains('ครั้ง')));
      expect(t.stagingFreeRemainingSummary(3), isNot(contains(',')));
      expect(t.stagingQualityStandardSubtitle, isNot(contains(',')));
      expect(t.stagingQualityHdSubtitle, isNot(contains(',')));
      final ex = tester.takeException();
      expect(ex, isNull, reason: '${(ex as FlutterError?)?.toStringDeep()}');
    });

    testWidgets('BillingScreen shows quiet Retry row on non-404 referral fetch failure', (
      tester,
    ) async {
      api.failReferrals = true;
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: api, billing: billing),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('Could not load referral details.'),
        250,
      );
      expect(find.text('Could not load referral details.'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);

      api.failReferrals = false;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();

      expect(find.text('Give 3 staging credits, get 5'), findsOneWidget);
      expect(find.text('Could not load referral details.'), findsNothing);
    });

    testWidgets('BillingScreen pull-to-refresh retries _initialize() after cold-start failure', (
      tester,
    ) async {
      api.failAgencies = true;
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BillingScreen(api: api, billing: billing),
        ),
      );
      await tester.pumpAndSettle();

      expect(api.agenciesCalls, 1);
      expect(find.text(t.tryAgain), findsOneWidget);
      expect(find.text(t.billingPlanFree), findsNothing);

      // Pull-to-refresh must call _initialize(), not _load(), so teams and status load.
      api.failAgencies = false;
      unawaited(
        tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator)).show(),
      );
      await tester.pumpAndSettle();

      expect(api.agenciesCalls, 2);
      expect(find.text(t.billingPlanFree), findsOneWidget);
      expect(find.text(t.tryAgain), findsNothing);

      await tester.tap(find.text('Personal'));
      await tester.pumpAndSettle();
      expect(find.text('Marina Team'), findsOneWidget);
    });
  });

  group('1-tap WhatsApp actions on ReportScreen, InspectionScreen, and ListingBlastSection', () {
    testWidgets('ReportScreen hides WhatsApp share controls for landlords and tenants', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: ReportScreen(
            id: 'insp-1',
            api: _ShareApi(reportStatus: 'COMPLETED', isAgent: false),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Share on WhatsApp'), findsNothing);
      expect(find.byType(KiviloWhatsAppIcon), findsNothing);

      // Even if canShare is accidentally passed, a party with signAs never sees WhatsApp controls.
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: ReportScreen(
            id: 'insp-2',
            api: _ShareApi(
              reportStatus: 'AWAITING_SIGNATURE',
              signAs: 'TENANT',
            ),
            canShare: true,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(KiviloWhatsAppIcon), findsNothing);
    });

    testWidgets('ReportScreen does not fall back to /sign on 404 and reuses existing shareUrl without dialog', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      // 404 from api.share() must show an error and never launch /sign/<id>.
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: ReportScreen(
            id: 'insp-404',
            api: _ShareApi(
              reportStatus: 'COMPLETED',
              isAgent: true,
              shareFailsWith404: true,
            ),
            canShare: true,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp').last);
      await tester.pumpAndSettle();
      expect(launched, isEmpty);

      // Existing shareUrl is shared directly without prompting or calling api.share().
      final existingApi = _ShareApi(
        reportStatus: 'COMPLETED',
        isAgent: true,
        shareUrl: 'https://my.kivilo.app/reports/existing-tok',
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: ReportScreen(
            key: const ValueKey('insp-existing'),
            id: 'insp-existing',
            api: existingApi,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(existingApi.shareCalls, 0);
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/reports/existing-tok'),
      );
    });

    testWidgets('ReportScreen shows ONE WhatsApp button for agents and confirms shareLinkWarning before minting', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };
      final api = _ShareApi(reportStatus: 'COMPLETED', isAgent: true);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: ReportScreen(id: 'insp-1', api: api, canShare: true),
        ),
      );
      await tester.pumpAndSettle();

      // Exactly ONE WhatsApp share button (no duplicate AppBar icon).
      expect(find.text('Share on WhatsApp'), findsOneWidget);
      expect(find.byType(KiviloWhatsAppIcon), findsOneWidget);

      // Tapping prompts with shareLinkWarning before calling api.share().
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(find.text(t.shareLinkWarning), findsOneWidget);
      expect(api.shareCalls, 0);

      // Cancelling must not mint a token or launch WhatsApp.
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(api.shareCalls, 0);
      expect(launched, isEmpty);

      // Confirming mints the link and launches WhatsApp.
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp').last);
      await tester.pumpAndSettle();

      expect(api.shareCalls, 1);
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/reports/tok-123'),
      );
      expect(
        launched.single.queryParameters['text'],
        isNot(contains('/sign/')),
      );
    });

    testWidgets('InspectionScreen includes signingRound and hides WhatsApp signing button when email is missing', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      tester.view.physicalSize = const Size(1179, 4000);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);

      final api = _ShareApi(
        inspectionStatus: 'AWAITING_SIGNATURE',
        signingRound: 4,
        signingParties: const [
          {
            'stakeholderId': 'landlord-1',
            'email': 'landlord@example.com',
            'signingEmail': null,
          },
          {
            'stakeholderId': 'tenant-1',
            'email': null,
            'signingEmail': null,
          },
        ],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: InspectionScreen(id: 'insp-1', api: api),
        ),
      );
      await tester.pumpAndSettle();

      // Only the party with an email gets the WhatsApp signing link button.
      expect(find.text('WhatsApp'), findsOneWidget);
      await tester.tap(find.text('WhatsApp'));
      await tester.pumpAndSettle();

      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/sign/insp-1?email=landlord%40example.com&round=4'),
      );
    });

    testWidgets('ListingBlastSection uses WhatsApp trackedUrl and shows per-row WhatsApp only on WhatsApp channel', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      tester.view.physicalSize = const Size(1179, 4000);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);

      final api = _ShareApi(
        listingWorkspace: const PropertyListingWorkspace(
          propertyId: 'prop-1',
          propertyAddress: '12 Marina Boulevard #08-02',
          country: 'SG',
          currency: 'SGD',
          listing: PropertyListingInfo(
            id: 'list-1',
            slug: 'marina-0802',
            published: true,
            listingType: 'RENT',
            title: 'Bright 2BR near Downtown MRT',
            publicUrl: 'https://my.kivilo.app/l/marina-0802',
            authorityConfirmedAt: '2026-12-20T00:00:00Z',
            authorityFormCode: 'FORM_3',
          ),
          channels: [
            ListingChannel(
              key: 'propertyguru',
              label: 'PropertyGuru',
              trackedUrl: 'https://my.kivilo.app/l/marina-0802?src=pg',
              portalCopy: 'PG copy',
            ),
            ListingChannel(
              key: '99co',
              label: '99.co',
              trackedUrl: 'https://my.kivilo.app/l/marina-0802?src=99co',
              portalCopy: '99co copy',
            ),
            ListingChannel(
              key: 'whatsapp',
              label: 'WhatsApp',
              trackedUrl: 'https://my.kivilo.app/l/marina-0802?src=wa',
              portalCopy: 'WA copy',
            ),
          ],
          analytics: ListingAnalytics(),
          enquiries: [],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Primary "Share on WhatsApp" opens recipient sheet; "A potential tenant" uses trackedUrl.
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('A potential tenant'));
      await tester.pumpAndSettle();
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/l/marina-0802?src=wa'),
      );

      // Live screen renders WhatsApp actions for Share on WhatsApp and Send to landlord.
      expect(find.byType(KiviloWhatsAppIcon), findsAtLeastNWidgets(2));
    });

    testWidgets('InspectionScreen launches signing link offline without refresh and confirms before minting report share', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      tester.view.physicalSize = const Size(1179, 4000);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);

      final offlineApi = _ShareApi(
        inspectionStatus: 'AWAITING_SIGNATURE',
        signingRound: 0,
        failSecondInspectionFetch: true,
        signingParties: const [
          {
            'stakeholderId': 'landlord-1',
            'email': 'landlord@example.com',
            'signingEmail': null,
          },
        ],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: InspectionScreen(id: 'insp-offline', api: offlineApi),
        ),
      );
      await tester.pumpAndSettle();
      final callsBeforeTap = offlineApi.inspectionCalls;

      await tester.tap(find.text('WhatsApp'));
      await tester.pumpAndSettle();

      // Launching WhatsApp signing link must NOT trigger _refresh() or show an error banner.
      expect(offlineApi.inspectionCalls, callsBeforeTap);
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/sign/insp-offline?email=landlord%40example.com&round=0'),
      );
      expect(find.text(t.errorNoConnection), findsNothing);

      // Completed inspection with no shareUrl prompts shareLinkWarning before calling api.share()
      // and caches the minted URL even when WhatsApp fails to open.
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async => false;
      final completedApi = _ShareApi(
        inspectionStatus: 'COMPLETED',
        inspectionShareToken: null,
        inspectionShareUrl: null,
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('insp-completed-unshared'),
          theme: buildKiviloTheme(),
          home: InspectionScreen(id: 'insp-unshared', api: completedApi),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(find.text('Share on WhatsApp'), 200);
      await tester.ensureVisible(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(completedApi.shareCalls, 0);
      await tester.tap(find.text('Share on WhatsApp').last);
      await tester.pumpAndSettle();
      expect(completedApi.shareCalls, 1);

      // Second tap reuses locally cached minted URL without calling api.share() again.
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(completedApi.shareCalls, 1);
      expect(
        launched.last.queryParameters['text'],
        contains('https://my.kivilo.app/reports/tok-123'),
      );
    });

    testWidgets('ReportScreen respects backend viewerRole/isAgent/shareToken/shareUrl and emits round=0', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      // Landlord viewerRole hides WhatsApp controls.
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('rep-landlord'),
          theme: buildKiviloTheme(),
          home: ReportScreen(
            id: 'insp-landlord',
            api: _ShareApi(
              reportStatus: 'COMPLETED',
              viewerRole: 'LANDLORD',
              isAgent: false,
              shareToken: 'tok-999',
              shareUrl: 'https://my.kivilo.app/reports/tok-999',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(KiviloWhatsAppIcon), findsNothing);

      // Agent viewerRole with shareToken resolves report URL directly without minting.
      final tokenApi = _ShareApi(
        reportStatus: 'COMPLETED',
        viewerRole: 'AGENT',
        isAgent: true,
        shareToken: 'tok-backend',
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('rep-agent-tok'),
          theme: buildKiviloTheme(),
          home: ReportScreen(id: 'insp-agent-tok', api: tokenApi),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(tokenApi.shareCalls, 0);
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/reports/tok-backend'),
      );

      // Awaiting signature round 0 includes ?round=0 in WhatsApp signing link.
      final round0Api = _ShareApi(
        reportStatus: 'AWAITING_SIGNATURE',
        signingRound: 0,
        viewerRole: 'AGENT',
        isAgent: true,
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('rep-round0'),
          theme: buildKiviloTheme(),
          home: ReportScreen(id: 'insp-r0', api: round0Api),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share signing link on WhatsApp'));
      await tester.pumpAndSettle();
      expect(
        launched.last.queryParameters['text'],
        contains('https://my.kivilo.app/sign/insp-r0?round=0'),
      );
    });

    testWidgets('ListingBlastSection scales stat grid at 1.5x without overflow and gates SG OneMap copy', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final myApi = _ShareApi(
        listingWorkspace: const PropertyListingWorkspace(
          propertyId: 'prop-my',
          propertyAddress: '10 Jalan Ampang',
          country: 'MY',
          currency: 'MYR',
          listing: PropertyListingInfo(
            id: 'list-my',
            slug: 'ampang-10',
            published: true,
            listingType: 'RENT',
            title: 'KLCC Condo',
            publicUrl: 'https://my.kivilo.app/l/ampang-10',
          ),
          channels: [],
          analytics: ListingAnalytics(
            totalViews: 120,
            uniqueVisitors: 84,
            enquiriesCount: 7,
            whatsappClicks: 11,
            photoClicks: 33,
          ),
          enquiries: [],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.5),
            ),
            child: child!,
          ),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-my', api: myApi),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.textContaining('OneMap'), findsNothing);
    });

    testWidgets('InspectionScreen and ReportScreen clear stale cached share URL after refresh when server revokes link', (
      tester,
    ) async {
      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      tester.view.physicalSize = const Size(1179, 4000);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);

      // 1. InspectionScreen: mint link, then server revokes it, then refresh clears _sharedUrl.
      final inspApi = _ShareApi(
        inspectionStatus: 'COMPLETED',
        inspectionShareToken: null,
        inspectionShareUrl: null,
        mintedShareUrl: 'https://my.kivilo.app/reports/tok-old',
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('insp-revoke'),
          theme: buildKiviloTheme(),
          home: InspectionScreen(id: 'insp-revoke', api: inspApi),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(find.text('Share on WhatsApp'), 200);
      await tester.ensureVisible(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp').last);
      await tester.pumpAndSettle();
      expect(inspApi.shareCalls, 1);
      expect(
        launched.last.queryParameters['text'],
        contains('https://my.kivilo.app/reports/tok-old'),
      );

      // Server revokes link; pull-to-refresh must drop stale cached URL so next tap prompts and mints fresh link.
      inspApi.inspectionShareToken = null;
      inspApi.inspectionShareUrl = null;
      inspApi.mintedShareUrl = 'https://my.kivilo.app/reports/tok-fresh';
      unawaited(
        tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator)).show(),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(find.text('Share on WhatsApp'), 200);
      await tester.ensureVisible(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(find.text(t.cancel), findsOneWidget);
      await tester.tap(find.text('Share on WhatsApp').last);
      await tester.pumpAndSettle();
      expect(inspApi.shareCalls, 2);
      expect(
        launched.last.queryParameters['text'],
        contains('https://my.kivilo.app/reports/tok-fresh'),
      );

      // 2. ReportScreen: initialShareUrl is cleared after explicit refresh when server returns null shareUrl.
      final reportApi = _ShareApi(
        reportStatus: 'COMPLETED',
        isAgent: true,
        shareToken: null,
        shareUrl: null,
        mintedShareUrl: 'https://my.kivilo.app/reports/tok-report-new',
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('rep-revoke'),
          theme: buildKiviloTheme(),
          home: ReportScreen(
            id: 'insp-rep-revoke',
            api: reportApi,
            canShare: true,
            initialShareUrl: 'https://my.kivilo.app/reports/tok-revoked',
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Pull-to-refresh fetches fresh report (shareUrl: null) and clears _shareUrl.
      unawaited(
        tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator)).show(),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(find.text(t.shareLinkWarning), findsOneWidget);
      await tester.tap(find.text('Share on WhatsApp').last);
      await tester.pumpAndSettle();
      expect(reportApi.shareCalls, 1);
      expect(
        launched.last.queryParameters['text'],
        contains('https://my.kivilo.app/reports/tok-report-new'),
      );
      expect(
        launched.last.queryParameters['text'],
        isNot(contains('tok-revoked')),
      );
    });
  });

  group('Referral/top-up credit math and HD fallback', () {
    test('StagingUsage parses allowanceRemaining and topupRemaining cleanly', () {
      final freeWithReferral = StagingUsage.fromJson({
        'used': 0,
        'limit': 1,
        'remaining': 4,
        'allowanceRemaining': 1,
        'topupRemaining': 3,
        'plan': 'FREE',
        'isTrial': true,
      });
      expect(freeWithReferral.allowanceRemaining, 1);
      expect(freeWithReferral.topupRemaining, 3);
      expect(freeWithReferral.hasBonusCredits, isTrue);
      expect(freeWithReferral.canUpgrade, isTrue);

      final proWithBonus = StagingUsage.fromJson({
        'used': 0,
        'limit': 100,
        'remaining': 105,
        'topupRemaining': 5,
        'plan': 'PRO',
      });
      expect(proWithBonus.allowanceRemaining, 100);
      expect(proWithBonus.topupRemaining, 5);
      expect(proWithBonus.hasBonusCredits, isTrue);
      expect(proWithBonus.canUpgrade, isFalse);
    });

    testWidgets('PhotoStudioEditorScreen never shows "4 of 1" or "105 of 100" or raw "(PRO)"', (
      tester,
    ) async {
      const original = MarketingAsset(
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-12T00:00:00.000Z',
        url: 'https://kivilo.test/orig.jpg',
      );
      const group = StudioPhotoGroup(original: original, variants: []);
      final api = _ShareApi();

      // Free user with 3 referral credits (4 total, limit 1)
      const freeReferralWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: StagingUsage(
          used: 0,
          limit: 1,
          remaining: 4,
          topupRemaining: 3,
          plan: 'FREE',
          isTrial: true,
        ),
        assets: [original],
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: freeReferralWorkspace,
            groups: const [group],
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(_tinyPng),
            bytesFor: (_) async => _tinyPng,
            onWorkspaceChanged: () async => freeReferralWorkspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      expect(find.textContaining('4 staging credits left.'), findsOneWidget);
      expect(find.textContaining('4 of 1'), findsNothing);
      await tester.tap(find.text(t.cancel));
      await tester.pumpAndSettle();

      // Pro user in zh with 105 total (100 monthly + 5 bonus): never "105/100" or "(PRO)".
      AppLanguage.resolve(const [Locale('zh')]);
      const proBonusWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: StagingUsage(
          used: 0,
          limit: 100,
          remaining: 105,
          topupRemaining: 5,
          plan: 'PRO',
          isTrial: false,
        ),
        assets: [original],
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('pro-bonus-zh'),
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: proBonusWorkspace,
            groups: const [group],
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(_tinyPng),
            bytesFor: (_) async => _tinyPng,
            onWorkspaceChanged: () async => proBonusWorkspace,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      expect(find.textContaining('105 点虚拟软装额度'), findsOneWidget);
      expect(find.textContaining('105/100'), findsNothing);
      expect(find.textContaining('PRO'), findsNothing);
    });

    testWidgets('BatchStagingComposerScreen switches HD to STANDARD when credits drop to 1', (
      tester,
    ) async {
      const original = MarketingAsset(
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-12T00:00:00.000Z',
        url: 'https://kivilo.test/orig.jpg',
      );
      const group = StudioPhotoGroup(original: original, variants: []);
      const startWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: StagingUsage(
          used: 0,
          limit: 1,
          remaining: 2,
          topupRemaining: 1,
          plan: 'FREE',
          isTrial: true,
        ),
        assets: [original],
      );
      const afterDropWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: StagingUsage(
          used: 0,
          limit: 1,
          remaining: 1,
          plan: 'FREE',
          isTrial: true,
        ),
        assets: [original],
      );

      final api = _ShareApi(refreshedMarketingWorkspace: afterDropWorkspace);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: BatchStagingComposerScreen(
            propertyId: 'prop-1',
            workspace: startWorkspace,
            api: api,
            imageFor: (_) => MemoryImage(_tinyPng),
            initialGroups: const [group],
            initialQuality: 'STUDIO_HD',
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Submit HD batch -> 403 refreshes usage down to 1 credit -> switches to STANDARD automatically.
      await tester.tap(find.text('Stage 1 photo (2 credits)'));
      await tester.pumpAndSettle();

      expect(find.text('Stage 1 photo (1 credit)'), findsOneWidget);
      expect(
        find.textContaining('You have used your 1 free staging credit'),
        findsNothing,
      );
    });

    test('ApiFailure filters "Add a credit pack" 403 copy to localized errorStagingLimit in en/zh/th', () {
      for (final locale in const [Locale('en'), Locale('zh'), Locale('th')]) {
        AppLanguage.resolve([locale]);
        final failure = ApiFailure.fromDio(
          _dioError(403, {
            'error': 'staging_limit_reached',
            'message':
                'You have used all monthly staging credits. Add a credit pack to continue.',
          }),
        );
        expect(failure.message, t.errorStagingLimit);
        expect(failure.message.toLowerCase(), isNot(contains('credit pack')));
      }
    });

    test('StagingUsage and StudioOverview default Free fallback to 3 credits', () {
      final usage = StagingUsage.fromJson(const {'plan': 'FREE'});
      expect(usage.limit, 3);

      final overview = StudioOverview.fromJson(const {'stagingEnabled': true});
      expect(overview.stagingUsage.limit, 3);
      expect(overview.stagingUsage.remaining, 3);
    });

    testWidgets('Free trial with 1 credit left shows stagingQualityHdNeedsCredits (not Pro-only) and 0 credits downgrades HD to STANDARD', (
      tester,
    ) async {
      const original = MarketingAsset(
        id: 'orig-1',
        propertyId: 'prop-1',
        roomLabel: 'Living room',
        variant: 'ORIGINAL',
        mimeType: 'image/jpeg',
        sortOrder: 0,
        createdAt: '2026-12-12T00:00:00.000Z',
        url: 'https://kivilo.test/orig.jpg',
      );
      const group = StudioPhotoGroup(original: original, variants: []);
      const trialOneLeft = MarketingWorkspace(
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
        assets: [original],
      );
      final api = _ShareApi(
        refreshedMarketingWorkspace: const MarketingWorkspace(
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
          assets: [original],
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('editor-trial-one-left'),
          theme: buildKiviloTheme(),
          home: PhotoStudioEditorScreen(
            propertyId: 'prop-1',
            workspace: trialOneLeft,
            groups: const [group],
            initialIndex: 0,
            api: api,
            imageFor: (_) => MemoryImage(_tinyPng),
            bytesFor: (_) async => _tinyPng,
            onWorkspaceChanged: () async => trialOneLeft,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stage room'));
      await tester.pumpAndSettle();
      expect(find.text(t.stagingQualityHdNeedsCredits), findsOneWidget);
      expect(find.text(t.stagingQualityHdProOnly), findsNothing);
      await tester.tap(find.text(t.cancel));
      await tester.pumpAndSettle();

      // BatchStagingComposerScreen at 1 credit left also shows needs-credits copy.
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('composer-trial-one-left'),
          theme: buildKiviloTheme(),
          home: BatchStagingComposerScreen(
            propertyId: 'prop-1',
            workspace: trialOneLeft,
            api: api,
            imageFor: (_) => MemoryImage(_tinyPng),
            initialGroups: const [group],
            initialQuality: 'STUDIO_HD',
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(t.stagingQualityHdNeedsCredits), findsOneWidget);
      expect(find.text(t.stagingQualityHdProOnly), findsNothing);

      // Submitting HD when credits drop to 0 downgrades quality to STANDARD (1 credit/photo, not 2).
      const startHdWorkspace = MarketingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '12 Marina Way',
        country: 'SG',
        stagingEnabled: true,
        stagingUsage: StagingUsage(
          used: 1,
          limit: 3,
          remaining: 2,
          plan: 'FREE',
          isTrial: true,
        ),
        assets: [original],
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('composer-drop-to-zero'),
          theme: buildKiviloTheme(),
          home: BatchStagingComposerScreen(
            propertyId: 'prop-1',
            workspace: startHdWorkspace,
            api: api,
            imageFor: (_) => MemoryImage(_tinyPng),
            initialGroups: const [group],
            initialQuality: 'STUDIO_HD',
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stage 1 photo (2 credits)'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('0 credits left'),
        findsOneWidget,
      );
      expect(find.text('Stage 1 photo (2 credits)'), findsNothing);
      final hdCard = tester.widget<MarketingQualityOptionCard>(
        find.byWidgetPredicate(
          (w) =>
              w is MarketingQualityOptionCard &&
              w.title == t.stagingQualityHdTitle,
        ),
      );
      expect(hdCard.selected, isFalse);
      expect(hdCard.enabled, isFalse);
    });

    testWidgets('visual polish regressions: bonus copy, WhatsApp signing banner, Copy icon, 320px/1.5x layout safety', (
      tester,
    ) async {
      // 1. Localized bonus referral copy + WhatsApp in awaiting-signature banner
      AppLanguage.resolve(const [Locale('en')]);
      expect(t.referralCardBody(3, 5, 20), contains('bonus'));
      expect(t.inspectionSentBody, contains('WhatsApp'));

      AppLanguage.resolve(const [Locale('zh')]);
      expect(t.referralCardBody(3, 5, 20), contains('额外'));
      expect(t.inspectionSentBody, contains('WhatsApp'));

      AppLanguage.resolve(const [Locale('th')]);
      expect(t.referralCardBody(3, 5, 20), contains('โบนัส'));
      expect(t.inspectionSentBody, contains('WhatsApp'));

      // 2. Light mode disabled button fill is clearly distinct from surfaceLight card
      expect(KiviloColors.disabled, isNot(KiviloColors.surfaceLight));

      // 3. ReportScreen at 320px Thai + 1.5x text scale renders with zero overflow
      tester.view.physicalSize = const Size(320, 700);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final reportApi = _ShareApi(
        reportStatus: 'COMPLETED',
        viewerRole: 'AGENT',
        isAgent: true,
        shareToken: 'tok-123',
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(1.5),
            ),
            child: child!,
          ),
          home: ReportScreen(id: 'insp-320-th', api: reportApi),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      // 4. ListingBlastSection uses KiviloCopyIcon for Copy text (not share icon)
      AppLanguage.resolve(const [Locale('en')]);
      tester.view.physicalSize = const Size(390, 844);
      final listingApi = _ShareApi(
        listingWorkspace: const PropertyListingWorkspace(
          propertyId: 'prop-copy',
          propertyAddress: '12 Marina Boulevard #08-02',
          country: 'SG',
          currency: 'SGD',
          listing: PropertyListingInfo(
            id: 'list-copy',
            slug: 'marina-copy',
            published: true,
            listingType: 'RENT',
            title: 'Bright 2BR',
            publicUrl: 'https://my.kivilo.app/l/marina-copy',
            cobrokeUrl: 'https://my.kivilo.app/l/marina-copy?mode=cobroke',
            authorityConfirmedAt: '2026-12-20T00:00:00Z',
            authorityFormCode: 'FORM_3',
          ),
          channels: [
            ListingChannel(
              key: 'propertyguru',
              label: 'PropertyGuru',
              trackedUrl: 'https://my.kivilo.app/l/marina-copy?src=pg',
              portalCopy: 'PG copy',
            ),
          ],
          analytics: ListingAnalytics(),
          enquiries: [],
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('listing-copy-icon'),
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-copy', api: listingApi),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(KiviloCopyIcon), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
