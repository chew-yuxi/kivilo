import '../l10n/l10n.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:in_app_purchase_platform_interface/in_app_purchase_platform_interface.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/agency.dart';
import '../models/billing.dart';
import '../services/api.dart';
import '../config.dart';
import '../services/store_billing.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';

class BillingScreen extends StatefulWidget {
  const BillingScreen({super.key, required this.api, required this.billing});
  final Api api;
  final StoreBilling billing;

  @override
  State<BillingScreen> createState() => _BillingScreenState();
}

class _BillingScreenState extends State<BillingScreen>
    with WidgetsBindingObserver {
  List<AgencySummary> _teams = [];
  String _workspace = 'personal';
  StoreBillingStatus? _status;
  List<ProductDetails> _products = [];
  String? _selectedProduct;
  String? _error;
  bool _loading = true;
  bool _refreshing = false;
  bool _initialized = false;
  int _generation = 0;
  late final StreamSubscription<void> _changes;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _changes = widget.billing.planChanges.listen((_) => _load());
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
    if (state == AppLifecycleState.resumed) unawaited(_load());
  }

  Future<void> _initialize() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final (teams, preference) = await (
        widget.api.agencies(),
        widget.api.workspacePreference(),
      ).wait;
      if (!mounted) return;
      _teams = teams.agencies;
      _workspace = _teams.any((team) => team.id == preference)
          ? preference!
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
    try {
      final status = await widget.billing.status(_workspace);
      final products = status.canPurchase
          ? await widget.billing.products(status.products)
          : <ProductDetails>[];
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
        _products = products;
        _selectedProduct = selected;
      });
    } catch (error) {
      if (mounted && generation == _generation) {
        setState(() => _error = plainError(error));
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
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        throw ApiFailure(
          t.billingOpenStoreFailed(widget.billing.storeName),
          null,
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    }
  }

  Future<void> _openTerms(String url) async {
    try {
      if (!await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      )) {
        throw ApiFailure(t.couldNotOpenPageTryAgain, null);
      }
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
              onRefresh: () => _load(refreshing: true),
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
                    Text(
                      status.pro ? t.billingPlanPro : t.billingPlanFree,
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      status.hasUnlimitedProperties
                          ? t.billingActivePropertiesUnlimitedUsage(
                              status.activeProperties,
                            )
                          : t.billingActivePropertiesUsage(
                              status.activeProperties,
                              status.limit,
                            ),
                    ),
                    if (status.pro)
                      Text(
                        '${status.seats} ${status.seats == 1 ? t.seat : t.seats}',
                      ),
                    if (status.currentPeriodEnd != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        '${status.cancelAtPeriodEnd ? t.accessUntil : t.currentPeriodEnds} ${MaterialLocalizations.of(context).formatMediumDate(status.currentPeriodEnd!.toLocal())}',
                      ),
                    ],
                    if (!status.canManageBilling) ...[
                      const SizedBox(height: 16),
                      Text(
                        status.managedByName == null
                            ? t.askYourTeamOwnerOrManagerAbout
                            : t.billingManagedBy(status.managedByName!),
                      ),
                    ],
                    if (status.provider == 'stripe') ...[
                      const SizedBox(height: 16),
                      Text(t.thisPlanWasPurchasedOnTheKivilo),
                    ],
                    if (status.provider == widget.billing.provider &&
                        status.canManageBilling) ...[
                      const SizedBox(height: 16),
                      OutlinedButton(
                        onPressed: busy ? null : _manage,
                        child: Text(t.billingManageInStore(widget.billing.storeName)),
                      ),
                    ],
                    if (status.canPurchase) ...[
                      const SizedBox(height: 24),
                      Text(
                        team == null
                            ? t.proForYourPersonalWork
                            : t.billingProForTeam(team.name),
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      if (team != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          t.billingTeamSeatSummary(
                            status.seatsNeeded,
                            status.seatsNeeded == 1 ? t.seat : t.seats,
                          ),
                        ),
                        if (widget.billing.provider == 'apple') ...[
                          const SizedBox(height: kiviloHeadingGap),
                          Text(t.yourAppleAccountCanSubscribeForOne),
                        ],
                      ],
                      const SizedBox(height: 16),
                      if (_products.isEmpty && !_loading)
                        Text(
                          t.billingNoStorePlans(widget.billing.storeName),
                        ),
                      if (_products.isNotEmpty) ...[
                        if (team != null) ...[
                          KiviloSelectField<String>(
                            label: t.seatsLabel,
                            sheetTitle: t.billingChooseSeats,
                            value: _selectedProduct!,
                            enabled: !busy,
                            options: [
                              for (final product in _products)
                                KiviloSelectOption(
                                  value: product.id,
                                  label:
                                      '${_seats(product.id)} ${_seats(product.id) == 1 ? t.seat : t.seats}',
                                  description: t
                                      .billingSeatOptionUnlimitedDescription(
                                        product.price,
                                      ),
                                ),
                            ],
                            onChanged: (value) =>
                                setState(() => _selectedProduct = value),
                          ),
                          const SizedBox(height: kiviloHeadingGap),
                        ],
                        if (selected != null) ...[
                          Text(
                            t.billingPricePerMonth(selected.price),
                            style: Theme.of(context).textTheme.headlineSmall,
                          ),
                          const SizedBox(height: 4),
                          Text(t.billingUnlimitedActiveProperties),
                          const SizedBox(height: 4),
                          Text(t.billingProExtraBenefits),
                          const SizedBox(height: kiviloHeadingGap),
                          Text(
                            t.billingRenewsAutomatically(
                              widget.billing.storeName,
                            ),
                          ),
                        ],
                        if (team != null &&
                            status.provider == widget.billing.provider &&
                            !currentPlan) ...[
                          const SizedBox(height: kiviloHeadingGap),
                          Text(
                            widget.billing.provider == 'apple'
                                ? t.moreSeatsTakeEffectImmediatelyFewerSeats
                                : t.aSeatChangeReplacesThisSubscriptionImmediately,
                          ),
                        ],
                        if (!currentPlan) ...[
                          const SizedBox(height: kiviloButtonGap),
                          FilledButton(
                            onPressed: busy || selected == null
                                ? null
                                : () => widget.billing.purchase(
                                    agencyId: _workspace,
                                    product: selected,
                                  ),
                            child: Text(
                              status.provider == widget.billing.provider
                                  ? t.billingChangePlanInStore(
                                      widget.billing.storeName,
                                    )
                                  : t.billingSubscribeWithStore(
                                      widget.billing.storeName,
                                    ),
                            ),
                          ),
                        ],
                      ],
                    ] else if (status.canManageBilling &&
                        status.provider == null) ...[
                      const SizedBox(height: 16),
                      Text(
                        t.storePlanUnavailable(widget.billing.storeName),
                      ),
                    ],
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
                        : 'Payment is charged to your Google Play account. Subscriptions renew monthly until canceled in Google Play subscriptions.',
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  TextButton(
                    style: kiviloTertiaryStyle(context),
                    onPressed: () => _openTerms(
                      widget.billing.provider == 'apple'
                          ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
                          : Uri.parse(
                              Config.apiBase,
                            ).resolve('/terms').toString(),
                    ),
                    child: Text(t.termsOfUse),
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  TextButton(
                    style: kiviloTertiaryStyle(context),
                    onPressed: () => _openTerms(
                      Uri.parse(
                        Config.apiBase,
                      ).resolve('/privacy').toString(),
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
