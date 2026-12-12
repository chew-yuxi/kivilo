import '../l10n/l10n.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import '../models/agency.dart';
import '../models/billing.dart';
import '../models/referral_summary.dart';
import '../services/api.dart';
import '../services/error_reporter.dart';
import '../services/external_url.dart';
import '../services/store_billing.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';

class BillingScreen extends StatefulWidget {
  const BillingScreen({
    super.key,
    required this.api,
    required this.billing,
    this.initialWorkspace,
  });
  final Api api;
  final StoreBilling billing;
  final String? initialWorkspace;

  @override
  State<BillingScreen> createState() => _BillingScreenState();
}

class _BillingScreenState extends State<BillingScreen>
    with WidgetsBindingObserver {
  List<AgencySummary> _teams = [];
  String _workspace = 'personal';
  StoreBillingStatus? _status;
  ReferralSummary? _referrals;
  List<ProductDetails> _products = [];
  String? _selectedProduct;
  String? _error;
  bool _loading = true;
  bool _refreshing = false;
  bool _initialized = false;
  bool _referralLoadFailed = false;
  bool _retryingReferrals = false;
  int _generation = 0;
  late final StreamSubscription<void> _changes;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _changes = widget.billing.planChanges.listen((_) {
      if (_initialized) unawaited(_load());
    });
    unawaited(_initialize());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_changes.cancel());
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _initialized) {
      unawaited(_load());
    }
  }

  Future<({ReferralSummary? summary, bool failed})>
  _fetchReferralsSafely() async {
    try {
      final result = await widget.api.fetchReferrals();
      return (summary: result, failed: false);
    } catch (error, stackTrace) {
      if (error is! ApiFailure) {
        ErrorReporter.report(error, stackTrace, 'billing_referrals');
      } else {
        debugPrint('BillingScreen fetchReferrals failed: ${error.message}');
      }
      return (summary: _referrals, failed: true);
    }
  }

  Future<void> _retryReferrals() async {
    if (_retryingReferrals || !mounted) return;
    setState(() => _retryingReferrals = true);
    final result = await _fetchReferralsSafely();
    if (!mounted) return;
    setState(() {
      _retryingReferrals = false;
      _referrals = result.summary ?? _referrals;
      _referralLoadFailed = result.failed;
    });
  }

  Future<void> _initialize() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final (teams, preference, referralResult) = await (
        widget.api.agencies(),
        widget.api.workspacePreference(),
        _fetchReferralsSafely(),
      ).wait;
      if (!mounted) return;
      _teams = teams.agencies;
      _referrals = referralResult.summary;
      _referralLoadFailed = referralResult.failed;
      final preferred = widget.initialWorkspace ?? preference;
      _workspace = preferred == 'personal'
          ? 'personal'
          : _teams.any((team) => team.id == preferred)
          ? preferred!
          : 'personal';
      _initialized = true;
      await _load();
    } catch (error) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = plainError(error);
        });
      }
    }
  }

  Future<void> _load({bool refreshing = false}) async {
    if (!mounted) return;
    final generation = ++_generation;
    setState(() {
      _loading = !refreshing;
      _refreshing = refreshing;
      _error = null;
    });
    final referralsFuture = refreshing
        ? _fetchReferralsSafely()
        : Future.value((summary: _referrals, failed: _referralLoadFailed));
    try {
      final status = await widget.billing.status(_workspace);
      final products = status.canPurchase
          ? await widget.billing.products(status.products)
          : <ProductDetails>[];
      final referralResult = await referralsFuture;
      if (!mounted || generation != _generation) return;
      final selected = products.any((product) => product.id == _selectedProduct)
          ? _selectedProduct
          : products
                    .where((product) => product.id == status.currentProductId)
                    .firstOrNull
                    ?.id ??
                products.firstOrNull?.id;
      setState(() {
        _status = status;
        _referrals = referralResult.summary ?? _referrals;
        _referralLoadFailed = referralResult.failed;
        _products = products;
        _selectedProduct = selected;
      });
    } catch (error) {
      final referralResult = await referralsFuture;
      if (mounted && generation == _generation) {
        setState(() {
          _error = plainError(error);
          if (refreshing) {
            _referrals = referralResult.summary ?? _referrals;
            _referralLoadFailed = referralResult.failed;
          }
        });
      }
    } finally {
      if (mounted && generation == _generation) {
        setState(() {
          _loading = false;
          _refreshing = false;
        });
      }
    }
  }

  Future<void> _manage() async {
    final uri = widget.billing.provider == 'apple'
        ? Uri.parse('https://apps.apple.com/account/subscriptions')
        : Uri.https('play.google.com', '/store/account/subscriptions', {
            'package': 'one.kivilo.kivilo',
            if (_status?.currentProductId case final String id) 'sku': id,
          });
    try {
      await openWebUrl(
        uri,
        failureMessage: t.billingOpenStoreFailed(widget.billing.storeName),
        allowInAppFallback: false,
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _openTerms(String url) async {
    try {
      await openWebUrl(
        Uri.parse(url),
        failureMessage: t.couldNotOpenPageTryAgain,
      );
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  int _seats(String productId) =>
      _status?.products
          .where((product) => product.productId == productId)
          .firstOrNull
          ?.seats ??
      1;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(t.plansBilling)),
    body: SafeArea(
      child: KiviloContent(
        maxWidth: 720,
        child: AnimatedBuilder(
          animation: widget.billing,
          builder: (context, _) {
            final status = _status;
            final selected = _products
                .where((product) => product.id == _selectedProduct)
                .firstOrNull;
            final busy = _loading || _refreshing || widget.billing.busy;
            final currentPlan =
                status?.pro == true && selected?.id == status?.currentProductId;
            final team = _teams
                .where((team) => team.id == _workspace)
                .firstOrNull;
            return RefreshIndicator(
              onRefresh: () =>
                  _initialized ? _load(refreshing: true) : _initialize(),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: kiviloScreenPadding,
                children: [
                  KiviloSelectField<String>(
                    label: t.settingsWorkspace,
                    sheetTitle: t.workspaceChoose,
                    value: _workspace,
                    enabled: !busy,
                    options: [
                      KiviloSelectOption(
                        value: 'personal',
                        label: t.workspacePersonal,
                      ),
                      for (final team in _teams)
                        KiviloSelectOption(value: team.id, label: team.name),
                    ],
                    onChanged: (value) {
                      setState(() {
                        _workspace = value;
                        _status = null;
                        _products = const [];
                        _selectedProduct = null;
                        _error = null;
                      });
                      unawaited(_load());
                    },
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 4,
                    child: _loading ? const LinearProgressIndicator() : null,
                  ),
                  const SizedBox(height: 12),
                  if (_error != null) ...[
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Text(
                        _error!,
                        style: TextStyle(color: context.kivilo.red),
                      ),
                    ),
                    const SizedBox(height: kiviloButtonGap),
                    TextButton(
                      onPressed: busy
                          ? null
                          : (_initialized ? _load : _initialize),
                      child: Text(t.tryAgain),
                    ),
                    const SizedBox(height: kiviloSectionGap),
                  ],
                  if (status != null) ...[
                    _PlanSummaryCard(
                      status: status,
                      storeProvider: widget.billing.provider,
                      storeName: widget.billing.storeName,
                      busy: busy,
                      onManage: _manage,
                    ),
                    if (status.canPurchase) ...[
                      const SizedBox(height: 16),
                      _ProConversionCard(
                        title: team == null
                            ? t.proForYourPersonalWork
                            : t.billingProForTeam(team.name),
                        team: team,
                        status: status,
                        products: _products,
                        selected: selected,
                        selectedProductId: _selectedProduct,
                        currentPlan: currentPlan,
                        busy: busy,
                        loading: _loading,
                        storeProvider: widget.billing.provider,
                        storeName: widget.billing.storeName,
                        seatsFor: _seats,
                        onSelectProduct: (value) =>
                            setState(() => _selectedProduct = value),
                        onPurchase: selected == null
                            ? null
                            : () => widget.billing.purchase(
                                agencyId: _workspace,
                                product: selected,
                              ),
                      ),
                    ] else if (status.canManageBilling &&
                        !status.pro &&
                        status.provider == null) ...[
                      const SizedBox(height: 16),
                      _ProInfoCard(
                        title: team == null
                            ? t.proForYourPersonalWork
                            : t.billingProForTeam(team.name),
                        note: team != null
                            ? '${t.storePlanUnavailable(widget.billing.storeName)} ${t.billingTeamManagedOnWeb}'
                            : t.storePlanUnavailable(widget.billing.storeName),
                      ),
                    ],
                  ],
                  if (_referrals case final referrals?) ...[
                    const SizedBox(height: 16),
                    _ReferralCard(
                      summary: referrals,
                      api: widget.api,
                      onSummaryUpdated: (updated) {
                        if (mounted) {
                          setState(() {
                            _referrals = updated;
                            _referralLoadFailed = false;
                          });
                        }
                      },
                    ),
                  ] else if (_referralLoadFailed) ...[
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: context.kivilo.surface,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: context.kivilo.hairline),
                      ),
                      child: Row(
                        children: [
                          KiviloGiftIcon(
                            size: 18,
                            color: context.kivilo.accent,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              t.referralLoadFailed,
                              style: Theme.of(context).textTheme.bodyMedium
                                  ?.copyWith(
                                    color: context.kivilo.inkSecondary,
                                  ),
                            ),
                          ),
                          TextButton(
                            onPressed: _retryingReferrals
                                ? null
                                : _retryReferrals,
                            child: Text(t.retry),
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (widget.billing.errorMessage != null) ...[
                    const SizedBox(height: kiviloHeadingGap),
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Text(
                        widget.billing.errorMessage!,
                        style: TextStyle(color: context.kivilo.red),
                      ),
                    ),
                  ],
                  if (widget.billing.message != null) ...[
                    const SizedBox(height: kiviloHeadingGap),
                    Text(widget.billing.message!),
                  ],
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 4,
                    child: widget.billing.busy
                        ? const LinearProgressIndicator()
                        : null,
                  ),
                  const SizedBox(height: kiviloSectionGap),
                  TextButton(
                    onPressed: busy ? null : () => widget.billing.restore(),
                    child: Text(t.restorePurchases),
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  Text(
                    t.billingRestoreDetail(widget.billing.storeName),
                  ),
                  const SizedBox(height: kiviloHeadingGap),
                  Text(
                    widget.billing.provider == 'apple'
                        ? t.paymentIsChargedToYourAppleAccount
                        : t.billingGooglePlayTerms,
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  TextButton(
                    style: kiviloTertiaryStyle(context),
                    onPressed: () => _openTerms(
                      widget.billing.provider == 'apple'
                          ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
                          : kiviloWebUri('/terms').toString(),
                    ),
                    child: Text(t.termsOfUse),
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  TextButton(
                    style: kiviloTertiaryStyle(context),
                    onPressed: () => _openTerms(
                      kiviloWebUri('/privacy').toString(),
                    ),
                    child: Text(t.settingsPrivacyPolicy),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    ),
  );
}

List<String> _proUnlocks() => [
  t.billingProUnlockStaging,
  t.billingProUnlockProperties,
  t.billingProUnlockVideos,
  t.billingProUnlockListingCopy,
  t.billingProUnlockChecks,
  t.billingProUnlockStorage,
];

class _PlanSummaryCard extends StatelessWidget {
  const _PlanSummaryCard({
    required this.status,
    required this.storeProvider,
    required this.storeName,
    required this.busy,
    required this.onManage,
  });

  final StoreBillingStatus status;
  final String storeProvider;
  final String storeName;
  final bool busy;
  final VoidCallback onManage;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final showUsageBar = !status.hasUnlimitedProperties && status.limit > 0;
    final ratio = showUsageBar
        ? (status.activeProperties / status.limit).clamp(0.0, 1.0)
        : 0.0;
    final atLimit = showUsageBar && status.activeProperties >= status.limit;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: kivilo.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: kivilo.hairline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            status.pro ? t.billingPlanPro : t.billingPlanFree,
            style: text.headlineSmall,
          ),
          const SizedBox(height: 10),
          Text(
            status.hasUnlimitedProperties
                ? t.billingActivePropertiesUnlimitedUsage(
                    status.activeProperties,
                  )
                : t.billingActivePropertiesUsage(
                    status.activeProperties,
                    status.limit,
                  ),
            style: text.bodyMedium?.copyWith(
              color: atLimit ? kivilo.red : kivilo.ink,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
          if (showUsageBar) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: LinearProgressIndicator(
                value: ratio,
                minHeight: 8,
                backgroundColor: kivilo.hairline,
                color: atLimit ? kivilo.red : kivilo.accent,
              ),
            ),
          ],
          if (status.pro) ...[
            const SizedBox(height: 6),
            Text(
              '${status.seats} ${status.seats == 1 ? t.seat : t.seats}',
              style: text.bodySmall?.copyWith(
                color: kivilo.inkSecondary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
          if (status.currentPeriodEnd != null) ...[
            const SizedBox(height: 6),
            Text(
              '${status.cancelAtPeriodEnd ? t.accessUntil : t.currentPeriodEnds} ${MaterialLocalizations.of(context).formatMediumDate(status.currentPeriodEnd!.toLocal())}',
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          if (!status.canManageBilling) ...[
            const SizedBox(height: 14),
            Text(
              status.managedByName == null
                  ? t.askYourTeamOwnerOrManagerAbout
                  : t.billingManagedBy(status.managedByName!),
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          if (status.provider == 'stripe' ||
              status.provider == 'airwallex') ...[
            const SizedBox(height: 14),
            Text(
              t.thisPlanWasPurchasedOnTheKivilo,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          if ((status.provider == 'apple' ||
                  status.provider == 'google_play') &&
              status.provider != storeProvider) ...[
            const SizedBox(height: 14),
            Text(
              status.provider == 'apple'
                  ? t.billingManagedInAppStore
                  : t.billingManagedInGooglePlay,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          if (status.provider == storeProvider && status.canManageBilling) ...[
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: busy ? null : onManage,
              child: Text(t.billingManageInStore(storeName)),
            ),
          ],
        ],
      ),
    );
  }
}

class _ProConversionCard extends StatelessWidget {
  const _ProConversionCard({
    required this.title,
    required this.team,
    required this.status,
    required this.products,
    required this.selected,
    required this.selectedProductId,
    required this.currentPlan,
    required this.busy,
    required this.loading,
    required this.storeProvider,
    required this.storeName,
    required this.seatsFor,
    required this.onSelectProduct,
    required this.onPurchase,
  });

  final String title;
  final AgencySummary? team;
  final StoreBillingStatus status;
  final List<ProductDetails> products;
  final ProductDetails? selected;
  final String? selectedProductId;
  final bool currentPlan;
  final bool busy;
  final bool loading;
  final String storeProvider;
  final String storeName;
  final int Function(String productId) seatsFor;
  final ValueChanged<String> onSelectProduct;
  final VoidCallback? onPurchase;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: status.pro
              ? kivilo.hairline
              : kivilo.accent.withValues(alpha: 0.4),
          width: status.pro ? 1 : 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: text.titleLarge),
          if (team != null) ...[
            const SizedBox(height: 8),
            Text(
              t.billingTeamSeatSummary(
                status.seatsNeeded,
                status.seatsNeeded == 1 ? t.seat : t.seats,
              ),
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
            if (storeProvider == 'apple') ...[
              const SizedBox(height: 8),
              Text(
                t.yourAppleAccountCanSubscribeForOne,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
            ],
          ],
          if (products.isEmpty && !loading) ...[
            const SizedBox(height: 12),
            Text(
              t.billingNoStorePlans(storeName),
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          if (products.isNotEmpty &&
              team != null &&
              selectedProductId != null) ...[
            const SizedBox(height: 12),
            KiviloSelectField<String>(
              label: t.seatsLabel,
              sheetTitle: t.billingChooseSeats,
              value: selectedProductId!,
              enabled: !busy,
              options: [
                for (final product in products)
                  KiviloSelectOption(
                    value: product.id,
                    label:
                        '${seatsFor(product.id)} ${seatsFor(product.id) == 1 ? t.seat : t.seats}',
                    description: t.billingSeatOptionUnlimitedDescription(
                      product.price,
                    ),
                  ),
              ],
              onChanged: onSelectProduct,
            ),
          ],
          if (products.isNotEmpty && selected != null) ...[
            const SizedBox(height: 12),
            Text(
              t.billingPricePerMonth(selected!.price),
              style: text.headlineSmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 4),
            Text(
              t.billingUnlimitedActiveProperties,
              style: text.bodyMedium?.copyWith(color: kivilo.ink),
            ),
            const SizedBox(height: 2),
            Text(
              t.billingProExtraBenefits,
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: kiviloHeadingGap),
            Text(
              t.billingRenewsAutomatically(storeName),
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
            if (team != null &&
                status.provider == storeProvider &&
                !currentPlan) ...[
              const SizedBox(height: 8),
              Text(
                storeProvider == 'apple'
                    ? t.moreSeatsTakeEffectImmediatelyFewerSeats
                    : t.aSeatChangeReplacesThisSubscriptionImmediately,
                style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              ),
            ],
          ],
          if (products.isNotEmpty && !currentPlan) ...[
            const SizedBox(height: 12),
            FilledButton(
              onPressed: busy ? null : onPurchase,
              child: Text(
                status.provider == storeProvider
                    ? t.billingChangePlanInStore(storeName)
                    : t.billingSubscribeWithStore(storeName),
              ),
            ),
          ],
          const SizedBox(height: 16),
          Divider(height: 1, color: kivilo.hairline),
          const SizedBox(height: 16),
          const _ProUnlockList(),
        ],
      ),
    );
  }
}

class _ProInfoCard extends StatelessWidget {
  const _ProInfoCard({required this.title, required this.note});

  final String title;
  final String note;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: kivilo.hairline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: text.titleLarge),
          const SizedBox(height: 14),
          const _ProUnlockList(),
          const SizedBox(height: 16),
          Divider(height: 1, color: kivilo.hairline),
          const SizedBox(height: 14),
          Text(
            note,
            style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
          ),
        ],
      ),
    );
  }
}

class _ProUnlockList extends StatelessWidget {
  const _ProUnlockList();

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final unlocks = _proUnlocks();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < unlocks.length; i++) ...[
          if (i > 0) const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 1),
                child: Icon(
                  Icons.check_circle_outline,
                  size: 18,
                  color: kivilo.accent,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  unlocks[i],
                  style: text.bodyMedium?.copyWith(color: kivilo.ink),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }
}

class _ReferralCard extends StatefulWidget {
  const _ReferralCard({
    required this.summary,
    required this.api,
    required this.onSummaryUpdated,
  });

  final ReferralSummary summary;
  final Api api;
  final ValueChanged<ReferralSummary> onSummaryUpdated;

  @override
  State<_ReferralCard> createState() => _ReferralCardState();
}

class _ReferralCardState extends State<_ReferralCard> {
  final _codeController = TextEditingController();
  bool _claimExpanded = false;
  bool _claiming = false;
  String? _claimError;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _copyLink() async {
    await Clipboard.setData(ClipboardData(text: widget.summary.shareUrl));
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(t.referralLinkCopied)));
  }

  Future<void> _shareWhatsApp() async {
    final summary = widget.summary;
    try {
      await shareOnWhatsApp(
        whatsappReferralMessage(
          shareUrl: summary.shareUrl,
          welcomeCredits: summary.welcomeCredits,
          rewardCredits: summary.rewardCredits,
          customText: summary.whatsappText,
        ),
        failureMessage: t.whatsappOpenFailed,
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _claimCode() async {
    final code = _codeController.text.trim().toUpperCase();
    if (code.isEmpty || _claiming) return;
    setState(() {
      _claiming = true;
      _claimError = null;
    });
    try {
      final result = await widget.api.claimReferralCode(code);
      if (!mounted) return;
      final refreshed = result.summary ?? await widget.api.fetchReferrals();
      if (!mounted) return;
      if (refreshed != null) {
        widget.onSummaryUpdated(refreshed);
      }
      _codeController.clear();
      setState(() => _claimExpanded = false);
      final appliedCode = result.code.isNotEmpty ? result.code : code;
      final message = !result.alreadyClaimed && result.creditsGranted > 0
          ? t.referralClaimedWithCredits(appliedCode, result.creditsGranted)
          : t.referralClaimedAlready(appliedCode);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(message)));
    } catch (error) {
      if (mounted) {
        setState(() => _claimError = plainError(error));
      }
    } finally {
      if (mounted) setState(() => _claiming = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final summary = widget.summary;
    final claimedCode = summary.claimedCode;

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: kivilo.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: kivilo.hairline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              KiviloGiftIcon(size: 18, color: kivilo.accent),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  t.referralCardEyebrow,
                  style: text.labelLarge?.copyWith(
                    color: kivilo.accent,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            t.referralCardHeadline(
              summary.welcomeCredits,
              summary.rewardCredits,
            ),
            style: text.titleLarge,
          ),
          const SizedBox(height: 6),
          Text(
            t.referralCardBody(
              summary.welcomeCredits,
              summary.rewardCredits,
              summary.maxRewarded,
            ),
            style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: kivilo.surfaceRaised,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: kivilo.hairline),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        t.referralYourCode,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      summary.code,
                      style: text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.6,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Divider(height: 1, color: kivilo.hairline),
                const SizedBox(height: 12),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: _ReferralMetric(
                        value: '${summary.totalEarnedCredits}',
                        label: t.referralCreditsEarned,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _ReferralMetric(
                        value: '${summary.rewardedCount}/${summary.maxRewarded}',
                        label: t.referralRewarded,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _ReferralMetric(
                        value: '${summary.pendingCount}',
                        label: t.referralPending,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _copyLink,
            icon: const KiviloCopyIcon(size: 18),
            label: Text(t.referralCopyLink),
          ),
          const SizedBox(height: kiviloButtonGap),
          OutlinedButton.icon(
            onPressed: _shareWhatsApp,
            icon: const KiviloWhatsAppIcon(size: 18),
            label: Text(t.shareOnWhatsApp),
          ),
          if (claimedCode != null && claimedCode.isNotEmpty) ...[
            const SizedBox(height: 14),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 1),
                  child: Icon(
                    Icons.check_circle_outline,
                    size: 18,
                    color: kivilo.green,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    t.referralAppliedStatus(claimedCode),
                    style: text.bodySmall?.copyWith(color: kivilo.green),
                  ),
                ),
              ],
            ),
          ] else if (summary.canClaim) ...[
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                style: kiviloTertiaryStyle(context).copyWith(
                  padding: const WidgetStatePropertyAll(
                    EdgeInsets.symmetric(horizontal: 2, vertical: 10),
                  ),
                ),
                onPressed: _claiming
                    ? null
                    : () => setState(() {
                        _claimExpanded = !_claimExpanded;
                        _claimError = null;
                      }),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(child: Text(t.referralHaveCode)),
                    const SizedBox(width: 4),
                    AnimatedRotation(
                      turns: _claimExpanded ? 0.5 : 0.0,
                      duration: MediaQuery.disableAnimationsOf(context)
                          ? Duration.zero
                          : const Duration(milliseconds: 180),
                      child: const Icon(
                        Icons.keyboard_arrow_down_rounded,
                        size: 18,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (_claimExpanded) ...[
              const SizedBox(height: 8),
              TextField(
                controller: _codeController,
                enabled: !_claiming,
                maxLength: 16,
                autocorrect: false,
                textCapitalization: TextCapitalization.characters,
                textInputAction: TextInputAction.done,
                onChanged: (_) => setState(() {
                  _claimError = null;
                }),
                onSubmitted: (_) => unawaited(_claimCode()),
                decoration: InputDecoration(
                  labelText: t.referralCodeLabel,
                  hintText: t.referralCodeHint,
                  errorText: _claimError,
                  counterText: '',
                ),
              ),
              const SizedBox(height: kiviloButtonGap),
              FilledButton(
                onPressed: _claiming || _codeController.text.trim().isEmpty
                    ? null
                    : _claimCode,
                child: Text(_claiming ? t.referralApplying : t.referralApply),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _ReferralMetric extends StatelessWidget {
  const _ReferralMetric({required this.value, required this.label});

  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          value,
          style: text.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
        ),
      ],
    );
  }
}
