import 'dart:async';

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
import 'package:kivilo/models/referral_summary.dart';
import 'package:kivilo/models/report.dart';
import 'package:kivilo/screens/billing_screen.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/screens/listing_blast_section.dart';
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
  final bool claimAlreadyClaimed;
  final int claimCreditsGranted;
  final List<AgencySummary> extraAgencies;
  final claimedCodes = <String>[];
  int fetchReferralsCalls = 0;

  @override
  String? get currentOwnerId => 'agent-1';

  @override
  Future<String?> workspacePreference() async => 'personal';

  @override
  Future<AgencyIndex> agencies() async =>
      AgencyIndex(agencies: extraAgencies, invitations: const []);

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
    this.isAgent,
    this.shareUrl,
    this.shareFailsWith404 = false,
    this.signingParties = const [],
    this.listingWorkspace,
  }) : super(attachAuth: false, cache: ReadCache());

  final String reportStatus;
  final String inspectionStatus;
  final int? signingRound;
  final String? signAs;
  final bool? isAgent;
  final String? shareUrl;
  final bool shareFailsWith404;
  final List<Map<String, dynamic>> signingParties;
  final PropertyListingWorkspace? listingWorkspace;
  int shareCalls = 0;

  @override
  Future<SignedReport> report(String inspectionId) async =>
      SignedReport.fromJson({
        'id': inspectionId,
        'kind': 'CHECK_IN',
        'status': reportStatus,
        'signingRound': signingRound,
        'signAs': signAs,
        if (isAgent != null) 'isAgent': isAgent,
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
  Future<InspectionDetail> inspection(String id) async =>
      InspectionDetail.fromJson({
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
        'shareToken': 'tok-123',
        'shareUrl': 'https://my.kivilo.app/reports/tok-123',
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

  @override
  Future<String> share(String inspectionId) async {
    shareCalls++;
    if (shareFailsWith404) {
      throw const ApiFailure('Not found', 404);
    }
    return 'https://my.kivilo.app/reports/tok-123';
  }

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async =>
      listingWorkspace!;
}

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
        'https://my.kivilo.app/sign/insp-1',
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
      expect(messages[5], contains('Give 3 staging credits, get 5'));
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
        find.text('每月 100 次 AI 虚拟软装额度（含 2K 工作室高清）'),
        250,
      );
      expect(find.text('每月 100 次 AI 虚拟软装额度（含 2K 工作室高清）'), findsOneWidget);
      expect(find.text('不限活跃房源与续约数量'), findsOneWidget);
      expect(find.text('60 秒房间实拍巡检视频'), findsOneWidget);
      expect(find.text('不限次数客户尽职调查'), findsOneWidget);
      expect(find.text('50 GB 工作区云端存储空间'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('送出 3 次虚拟软装额度，赚取 5 次'),
        250,
      );
      expect(find.text('邀请中介'), findsOneWidget);
      expect(find.text('送出 3 次虚拟软装额度，赚取 5 次'), findsOneWidget);
      expect(find.text('复制链接'), findsOneWidget);
      expect(find.text('通过 WhatsApp 分享'), findsOneWidget);
      expect(find.text('有推荐码？'), findsOneWidget);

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
        find.text('เครดิตจัดแต่งห้องเสมือนจริง AI 100 ครั้งทุกเดือน (รวม 2K Studio HD)'),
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
      expect(tester.takeException(), isNull);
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

      // Top "Share on WhatsApp" button uses the WhatsApp channel's trackedUrl.
      await tester.tap(find.text('Share on WhatsApp'));
      await tester.pumpAndSettle();
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/l/marina-0802?src=wa'),
      );

      // Only the WhatsApp channel row renders a per-row WhatsApp icon button
      // (1 top button + 1 WhatsApp row button = 2 total KiviloWhatsAppIcon widgets).
      expect(find.byType(KiviloWhatsAppIcon), findsNWidgets(2));
    });
  });
}
