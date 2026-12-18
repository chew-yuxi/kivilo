import '../l10n/l10n.dart';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';
import 'package:flutter/rendering.dart' show ScrollCacheExtent;

import '../models/cdd.dart';
import '../models/property_work.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/lidar_scanner.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marketing_icon.dart';
import '../ui/page_context_title.dart';
import '../widgets/floor_plan_map.dart';
import 'cdd_screen.dart';
import 'cea_compliance_screen.dart';
import 'inspection_screen.dart';
import 'marketing_photos_screen.dart';
import 'new_inspection_screen.dart';
import 'new_tenancy_screen.dart';
import 'property_card.dart';
import 'property_details_screen.dart';
import 'property_history_screen.dart';
import 'property_settings_screen.dart';
import 'property_timeline_screen.dart';
import 'renewal_screen.dart';
import 'tenancy_screen.dart';
import 'tenancy_access_screen.dart';
import 'tenancy_details_screen.dart';
import 'supporting_documents_screen.dart';

/// A stage's text and fill colours, shared by the pill and the property card.
(Color, Color) propertyStageColors(String stage, {KiviloPalette? palette}) {
  final p = palette ?? KiviloPalette.light;
  return switch (stage) {
    'RUNNING' => (p.green, p.greenSoft),
    'PRE_LEASE' ||
    'CHECK_IN_AWAITING' ||
    'CHECK_OUT_AWAITING' => (p.accent, p.roseBlush),
    'ENDED' => (p.inkSecondary, p.surface),
    _ => (p.amber, p.amberSoft),
  };
}

class PropertyStagePill extends StatelessWidget {
  const PropertyStagePill({
    super.key,
    required this.stage,
    required this.label,
  });
  final String stage;
  final String label;

  @override
  Widget build(BuildContext context) {
    final (color, background) = propertyStageColors(
      stage,
      palette: context.kivilo,
    );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelMedium?.copyWith(
          color: color,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// Everything at one address: every term's reports, newest first, and the way to its
/// repairs, timeline, history and settings. The server decides what this viewer may see.
class PropertyScreen extends StatefulWidget {
  const PropertyScreen({
    super.key,
    required this.propertyId,
    this.api,
    this.lidarScanner,
    this.billing,
  });
  final String propertyId;
  final Api? api;
  final LidarScanner? lidarScanner;
  final StoreBilling? billing;

  @override
  State<PropertyScreen> createState() => _PropertyScreenState();
}

class _PropertyScreenState extends State<PropertyScreen> {
  late final _api = widget.api ?? Api();
  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;
  bool _invitingLandlord = false;
  bool _invitingTenant = false;
  late Loading<PropertyOverview> _loading = _api.load(
    () => _api.propertyOverview(widget.propertyId),
    retainKey: 'property:${widget.propertyId}',
  );
  final ScrollController _scrollController = ScrollController();
  final GlobalKey _viewportKey = GlobalKey();
  final GlobalKey _overviewKey = GlobalKey();
  final GlobalKey _reportsKey = GlobalKey();
  final GlobalKey _floorPlansKey = GlobalKey();
  final GlobalKey _maintenanceKey = GlobalKey();
  final GlobalKey _assetsKey = GlobalKey();
  final GlobalKey _moreKey = GlobalKey();
  final ValueNotifier<String> _activeSection = ValueNotifier<String>(
    'overview',
  );
  final ValueNotifier<int> _refreshTick = ValueNotifier<int>(0);
  DateTime? _jumpingUntil;
  List<({String id, String label, String? count, GlobalKey key})> _currentSections =
      const [];

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
    _activeSection.dispose();
    _refreshTick.dispose();
    super.dispose();
  }

  List<({String id, String label, String? count, GlobalKey key})> _buildSections(
    PropertyOverview property,
    PropertyTerm? current,
  ) => [
    (id: 'overview', label: 'Overview', count: null, key: _overviewKey),
    if (property.terms.isNotEmpty)
      (id: 'reports', label: 'Reports', count: null, key: _reportsKey),
    if (property.state != 'TRASHED' &&
        (property.floorPlans.isNotEmpty || property.canEditFloorPlans))
      (
        id: 'floorPlans',
        label: 'Floor plans',
        count: null,
        key: _floorPlansKey,
      ),
    if (current?.tenancy != null) ...[
      (
        id: 'maintenance',
        label: 'Maintenance log',
        count: property.attention.openRepairs > 0
            ? '${property.attention.openRepairs}'
            : null,
        key: _maintenanceKey,
      ),
      (id: 'assets', label: 'Assets', count: null, key: _assetsKey),
    ],
    (id: 'more', label: 'More', count: null, key: _moreKey),
  ];

  void _onScroll() {
    if (_jumpingUntil != null && DateTime.now().isBefore(_jumpingUntil!)) {
      return;
    }
    if (_currentSections.isEmpty) return;
    final viewportBox =
        _viewportKey.currentContext?.findRenderObject() as RenderBox?;
    if (viewportBox == null || !viewportBox.hasSize) return;
    final viewportTop = viewportBox.localToGlobal(Offset.zero).dy;
    var active = _currentSections.first.id;
    for (final section in _currentSections) {
      final box = section.key.currentContext?.findRenderObject() as RenderBox?;
      if (box == null || !box.hasSize) continue;
      final dy = box.localToGlobal(Offset.zero).dy;
      if (dy <= viewportTop + 120) {
        active = section.id;
      }
    }
    if (active != _activeSection.value && mounted) {
      _activeSection.value = active;
    }
  }

  Future<void> _jumpToSection(
    ({String id, String label, String? count, GlobalKey key}) section,
  ) async {
    _activeSection.value = section.id;
    _jumpingUntil = DateTime.now().add(const Duration(milliseconds: 350));
    if (section.id == 'overview') {
      if (_scrollController.hasClients) {
        await _scrollController.animateTo(
          0,
          duration: const Duration(milliseconds: 280),
          curve: Curves.easeOutCubic,
        );
      }
      return;
    }
    final targetContext =
        section.key.currentContext ??
        (section.id == 'assets' ? _maintenanceKey.currentContext : null);
    if (targetContext == null) return;
    await Scrollable.ensureVisible(
      targetContext,
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
      alignment: 0.02,
    );
  }

  Future<void> _refresh() async {
    final next = _api.load(
      () => _api.propertyOverview(widget.propertyId),
      savedFirst: false,
      retainKey: 'property:${widget.propertyId}',
    );
    _refreshTick.value += 1;
    setState(() {
      _loading = next;
    });
    try {
      await next.fresh;
    } catch (error) {
      final refusal =
          error is ApiFailure &&
          const {401, 403, 404}.contains(error.statusCode);
      if (mounted && next.latest != null && !refusal) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _open(Widget screen) async {
    await Navigator.of(
      context,
    ).push<void>(MaterialPageRoute(builder: (_) => screen));
    if (mounted) await _refresh();
  }

  Future<void> _addOngoingTenancy(PropertyOverview property) async {
    final created = await Navigator.of(context).push<bool>(
      kiviloModalRoute(
        (_) => NewTenancyScreen(
          api: _api,
          billing: _billing,
          agencyId: property.agencyId,
          propertyId: property.id,
          address: property.address,
          currency: property.currency,
          country: property.country,
          defaultLandlordName: property.landlordName,
          defaultLandlordEmail: property.landlordEmail,
        ),
      ),
    );
    if (created == true && mounted) await _refresh();
  }

  Future<void> _startTenancyInspection(String tenancyId, String kind) async {
    try {
      final id = await _api.startTenancyInspection(tenancyId, kind: kind);
      if (mounted) await _open(InspectionScreen(id: id, api: _api));
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _renew(String tenancyId, {String? agencyId}) async {
    final inspectionId = await Navigator.of(context).push<String>(
      kiviloModalRoute(
        (_) => RenewalScreen(
          tenancyId: tenancyId,
          api: _api,
          billing: _billing,
          agencyId: agencyId,
        ),
      ),
    );
    if (!mounted) return;
    if (inspectionId == null) {
      await _refresh();
      return;
    }
    await _open(InspectionScreen(id: inspectionId, api: _api));
  }

  Future<void> _inviteParty(
    PropertyOverview property, {
    required bool isLandlord,
  }) async {
    final busy = isLandlord ? _invitingLandlord : _invitingTenant;
    if (busy) return;
    setState(() {
      if (isLandlord) {
        _invitingLandlord = true;
      } else {
        _invitingTenant = true;
      }
    });
    try {
      final result = isLandlord
          ? await _api.invitePropertyLandlord(property.id)
          : await _api.invitePropertyTenant(property.id);
      if (!mounted) return;
      final current = property.terms.firstOrNull;
      final sentTo =
          result['sentTo'] as String? ??
          (isLandlord
              ? (current?.landlordEmail ?? property.landlordEmail ?? 'the landlord')
              : (current?.tenantEmail ?? 'the tenant'));
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Invite sent to $sentTo.')),
      );
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) {
        setState(() {
          if (isLandlord) {
            _invitingLandlord = false;
          } else {
            _invitingTenant = false;
          }
        });
      }
    }
  }

  Future<void> _sharePartyInvite(
    PropertyOverview property, {
    required bool isLandlord,
    String? partyName,
    required String partyEmail,
  }) async {
    final message = whatsappPartyInviteMessage(
      address: property.address,
      isLandlord: isLandlord,
      inviteLink: kiviloPublicWebUri('/login').toString(),
      partyName: partyName,
      partyEmail: partyEmail,
    );
    await SharePlus.instance.share(ShareParams(text: message));
  }

  Future<void> _sharePartyInviteWhatsApp(
    PropertyOverview property, {
    required bool isLandlord,
    String? partyName,
    required String partyEmail,
  }) async {
    try {
      await shareOnWhatsApp(
        whatsappPartyInviteMessage(
          address: property.address,
          isLandlord: isLandlord,
          inviteLink: kiviloPublicWebUri('/login').toString(),
          partyName: partyName,
          partyEmail: partyEmail,
        ),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _startNewCheckIn(PropertyOverview property) async {
    final current = property.terms.firstOrNull;
    final id = await Navigator.of(context).push<String>(
      kiviloModalRoute(
        (_) => NewInspectionScreen(
          api: _api,
          billing: _billing,
          country: property.country,
          initialBedrooms: property.bedrooms,
          initialBathrooms: property.bathrooms,
          initialProperty: StartableProperty(
            id: property.id,
            address: property.address,
            propertyType: property.propertyType,
            country: property.country,
            lastTenant: current?.tenant ?? '',
            lastEndDate: current?.endDate ?? '',
            agencyId: property.agencyId,
            agencyName: property.agencyName,
            lastLandlordName: current?.landlord ?? property.landlordName,
            lastLandlordEmail: current?.landlordEmail ?? property.landlordEmail,
          ),
        ),
      ),
    );
    if (!mounted || id == null) return;
    await _open(InspectionScreen(id: id, api: _api));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.kivilo.canvas,
    appBar: AppBar(
      centerTitle: false,
      toolbarHeight: 72,
      title: StreamBuilder<PropertyOverview>(
        initialData: _loading.latest,
        stream: _loading.stream,
        builder: (context, snapshot) => PageContextTitle(
          title: t.newProperty,
          contextLabel: snapshot.data?.address ?? t.settingsProperties,
        ),
      ),
    ),
    body: KiviloContent(
      maxWidth: 840,
      child: StreamBuilder<PropertyOverview>(
        initialData: _loading.latest,
        stream: _loading.stream,
        builder: (context, snapshot) {
          final refusal =
              snapshot.hasError &&
              snapshot.error is ApiFailure &&
              const {401, 403, 404}.contains(
                (snapshot.error as ApiFailure).statusCode,
              );
          if (snapshot.hasError && (!snapshot.hasData || refusal)) {
            return KiviloMessage(
              icon: Icons.cloud_off_outlined,
              title: t.couldNotOpenThisProperty,
              body: plainError(snapshot.error!),
              actionLabel: 'Try again',
              onAction: _refresh,
            );
          }
          if (!snapshot.hasData) {
            return const KiviloPropertySkeleton();
          }
          final property = snapshot.data!;
          final kivilo = context.kivilo;
          final text = Theme.of(context).textTheme;
          final current = property.terms.firstOrNull;
          final showMarketingHero =
              property.canOpenMarketing &&
              property.state != 'TRASHED' &&
              (current == null || property.listing?.published == true);
          final accessTerms = property.terms
              .where((term) => term.tenancy?.role == 'AGENT')
              .toList();
          final sections = _buildSections(property, current);
          _currentSections = sections;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ValueListenableBuilder<String>(
                valueListenable: _activeSection,
                builder: (context, activeId, _) {
                  final activeIdx = sections.indexWhere((s) => s.id == activeId);
                  final selectedIdx = activeIdx < 0 ? 0 : activeIdx;
                  return Container(
                    decoration: BoxDecoration(
                      color: kivilo.canvas,
                      border: Border(
                        bottom: BorderSide(color: kivilo.hairline, width: 1),
                      ),
                    ),
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                    child: KiviloFilterPills(
                      labels: [for (final s in sections) s.label],
                      counts: [for (final s in sections) s.count],
                      selected: selectedIdx,
                      onChanged: (idx) => _jumpToSection(sections[idx]),
                    ),
                  );
                },
              ),
              Expanded(
                key: _viewportKey,
                child: RefreshIndicator(
                  onRefresh: _refresh,
                  child: ListView(
                    controller: _scrollController,
                    scrollCacheExtent: const ScrollCacheExtent.pixels(10000),
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: kiviloScreenPadding,
                    children: [
                        KeyedSubtree(
                          key: _overviewKey,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(property.address, style: text.headlineMedium),
                              const SizedBox(height: 8),
                              if (current != null) ...[
                                // The current tenancy, its people and what is next, before anything else.
                                Text('Landlord: ${current.landlord}', style: text.bodyMedium),
                                Text('Tenant: ${current.tenant}', style: text.bodyMedium),
                                const SizedBox(height: 3),
                                Text(
                                  [
                                    '${shortDate(current.startDate)} to ${shortDate(current.endDate)}',
                                    ?current.agencyName,
                                  ].join(', '),
                                  style: text.bodySmall,
                                ),
                              ] else ...[
                                if (property.landlordName != null) ...[
                                  Text(
                                    'Landlord: ${property.landlordName}',
                                    style: text.bodyMedium,
                                  ),
                                  const SizedBox(height: 3),
                                ],
                                Text(
                                  [
                                    property.agencyName ?? t.workNoTeam,
                                    if (property.bedrooms != null) '${property.bedrooms} bed',
                                    if (property.bathrooms != null)
                                      '${property.bathrooms} bath',
                                    if (property.areaSqft != null)
                                      '${property.areaSqft} sqft',
                                  ].join(', '),
                                  style: text.bodyMedium,
                                ),
                              ],
                              Builder(
                                builder: (context) {
                                  final landlordEmail =
                                      current?.landlordEmail ??
                                      property.landlordEmail;
                                  final landlordName =
                                      current?.landlord ??
                                      property.landlordName;
                                  final viewerIsAgent =
                                      current?.tenancy?.role == 'AGENT' ||
                                      property.canInviteLandlord ||
                                      property.canInviteTenant ||
                                      property.canEditPropertyDetails;
                                  final tenantEmail = current?.tenantEmail;
                                  final tenantName = current?.tenant;
                                  return Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      if (viewerIsAgent &&
                                          landlordEmail != null) ...[
                                        const SizedBox(height: 6),
                                        Text(
                                          'Appears in their Homes I own when they sign in with $landlordEmail.',
                                          style: text.bodySmall,
                                        ),
                                        if (property.landlordInvitedAt !=
                                            null) ...[
                                          const SizedBox(height: 2),
                                          Text(
                                            'Invite sent ${shortDate(property.landlordInvitedAt!)}.',
                                            style: text.bodySmall,
                                          ),
                                        ],
                                      ] else if (viewerIsAgent &&
                                          current == null &&
                                          landlordName != null &&
                                          property.canEditPropertyDetails) ...[
                                        const SizedBox(height: 6),
                                        Text(
                                          'Add their email in Property details so this home appears in their Homes I own.',
                                          style: text.bodySmall,
                                        ),
                                      ],
                                      if (property.canInviteLandlord &&
                                          landlordEmail != null) ...[
                                        const SizedBox(height: 10),
                                        Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                            OutlinedButton.icon(
                                              onPressed: _invitingLandlord
                                                  ? null
                                                  : () => _inviteParty(
                                                      property,
                                                      isLandlord: true,
                                                    ),
                                              icon: const Icon(
                                                Icons.mail_outline,
                                                size: 18,
                                              ),
                                              label: Text(
                                                _invitingLandlord
                                                    ? 'Sending...'
                                                    : property.landlordInvitedAt !=
                                                          null
                                                    ? 'Resend invite email'
                                                    : 'Send invite email',
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                            const SizedBox(height: 8),
                                            KiviloButtonRow(
                                              spacing: 8,
                                              children: [
                                                OutlinedButton.icon(
                                                  onPressed: _invitingLandlord
                                                      ? null
                                                      : () => _sharePartyInvite(
                                                          property,
                                                          isLandlord: true,
                                                          partyName:
                                                              landlordName,
                                                          partyEmail:
                                                              landlordEmail,
                                                        ),
                                                  icon: const Icon(
                                                    Icons.share_outlined,
                                                    size: 18,
                                                  ),
                                                  label: const Text(
                                                    'Share invite',
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                  ),
                                                ),
                                                OutlinedButton.icon(
                                                  onPressed: _invitingLandlord
                                                      ? null
                                                      : () =>
                                                            _sharePartyInviteWhatsApp(
                                                              property,
                                                              isLandlord: true,
                                                              partyName:
                                                                  landlordName,
                                                              partyEmail:
                                                                  landlordEmail,
                                                            ),
                                                  icon:
                                                      const KiviloWhatsAppIcon(
                                                        size: 18,
                                                      ),
                                                  label: Text(
                                                    t.whatsappLabel,
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ],
                                      if (viewerIsAgent && current != null) ...[
                                        if (tenantEmail != null) ...[
                                          const SizedBox(height: 8),
                                          Text(
                                            'Appears in their Homes I rent when they sign in with $tenantEmail.',
                                            style: text.bodySmall,
                                          ),
                                          if (property.tenantInvitedAt !=
                                              null) ...[
                                            const SizedBox(height: 2),
                                            Text(
                                              'Tenant invite sent ${shortDate(property.tenantInvitedAt!)}.',
                                              style: text.bodySmall,
                                            ),
                                          ],
                                          if (property.canInviteTenant) ...[
                                            const SizedBox(height: 10),
                                            Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.stretch,
                                              children: [
                                                OutlinedButton.icon(
                                                  onPressed: _invitingTenant
                                                      ? null
                                                      : () => _inviteParty(
                                                          property,
                                                          isLandlord: false,
                                                        ),
                                                  icon: const Icon(
                                                    Icons.mail_outline,
                                                    size: 18,
                                                  ),
                                                  label: Text(
                                                    _invitingTenant
                                                        ? 'Sending...'
                                                        : property.tenantInvitedAt !=
                                                              null
                                                        ? 'Resend tenant invite'
                                                        : 'Send tenant invite',
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                  ),
                                                ),
                                                const SizedBox(height: 8),
                                                KiviloButtonRow(
                                                  spacing: 8,
                                                  children: [
                                                    OutlinedButton.icon(
                                                      onPressed: _invitingTenant
                                                          ? null
                                                          : () =>
                                                                _sharePartyInvite(
                                                                  property,
                                                                  isLandlord:
                                                                      false,
                                                                  partyName:
                                                                      tenantName,
                                                                  partyEmail:
                                                                      tenantEmail,
                                                                ),
                                                      icon: const Icon(
                                                        Icons.share_outlined,
                                                        size: 18,
                                                      ),
                                                      label: const Text(
                                                        'Share tenant invite',
                                                        maxLines: 1,
                                                        overflow: TextOverflow
                                                            .ellipsis,
                                                      ),
                                                    ),
                                                    OutlinedButton.icon(
                                                      onPressed: _invitingTenant
                                                          ? null
                                                          : () =>
                                                                _sharePartyInviteWhatsApp(
                                                                  property,
                                                                  isLandlord:
                                                                      false,
                                                                  partyName:
                                                                      tenantName,
                                                                  partyEmail:
                                                                      tenantEmail,
                                                                ),
                                                      icon:
                                                          const KiviloWhatsAppIcon(
                                                            size: 18,
                                                          ),
                                                      label: Text(
                                                        t.whatsappLabel,
                                                        maxLines: 1,
                                                        overflow: TextOverflow
                                                            .ellipsis,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ],
                                            ),
                                          ],
                                        ] else if (current.canEditDetails) ...[
                                          const SizedBox(height: 8),
                                          Text(
                                            'Add the tenant email in Tenancy details so this home appears in their Homes I rent.',
                                            style: text.bodySmall,
                                          ),
                                        ],
                                      ],
                                    ],
                                  );
                                },
                              ),
                              const SizedBox(height: 12),
                              PropertyNextStep(
                                stage: property.state == 'TRASHED' ? 'ENDED' : property.stage,
                                label: switch (property.state) {
                                  'TRASHED' => t.recentlyDeleted,
                                  'ARCHIVED' => 'Archived, ${property.stageLabel}',
                                  _ => property.nextStep ?? property.stageLabel,
                                },
                                attention: property.attention,
                              ),
                              const SizedBox(height: 16),
                              Card(
                                clipBehavior: Clip.antiAlias,
                                child: ListTile(
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 16,
                                    vertical: 4,
                                  ),
                                  leading: const Icon(Icons.home_outlined),
                                  title: Text(t.propertyDetails),
                                  subtitle: Text(
                                    property.country == 'MY'
                                        ? t.addressUnitPostcodeAndType
                                        : t.addressUnitPostalCodeAndType,
                                  ),
                                  trailing: const Icon(Icons.chevron_right),
                                  onTap: () => _open(
                                    PropertyDetailsScreen(
                                      property: property,
                                      api: _api,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (_api.offlineCopy) ...[
                          const SizedBox(height: 12),
                          KiviloNotice(
                            tone: KiviloTone.warning,
                            child: Text(t.offlineShowingWhatWasLastLoaded),
                          ),
                        ],
                        if (showMarketingHero) ...[
                          const SizedBox(height: kiviloSectionGap),
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Row(
                                    children: [
                                      MarketingIcon(
                                        size: 22,
                                        color: kivilo.accent,
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          'Marketing & listing',
                                          style: text.titleMedium,
                                        ),
                                      ),
                                      if (property.listing?.published == true)
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 8,
                                            vertical: 3,
                                          ),
                                          decoration: BoxDecoration(
                                            color: kivilo.greenSoft,
                                            borderRadius: BorderRadius.circular(99),
                                          ),
                                          child: Text(
                                            'Live',
                                            style: text.labelSmall?.copyWith(
                                              color: kivilo.green,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    property.listing?.published == true
                                        ? '${property.marketingPhotoCount} photos, ${property.listing!.views} views, ${property.listing!.enquiries} enquiries'
                                        : '${property.marketingPhotoCount} marketing ${property.marketingPhotoCount == 1 ? 'photo' : 'photos'}, enhance lighting, stage rooms or share a tracked listing',
                                    style: text.bodySmall,
                                  ),
                                  const SizedBox(height: 12),
                                  if (current == null) ...[
                                    FilledButton.icon(
                                      onPressed: () => _open(
                                        MarketingPhotosScreen(
                                          propertyId: property.id,
                                          propertyAddress: property.address,
                                          api: _api,
                                          billing: _billing,
                                        ),
                                      ),
                                      icon: const Icon(
                                        Icons.photo_camera_outlined,
                                        size: 18,
                                      ),
                                      label: const Text('Open Marketing'),
                                    ),
                                    if (property.state == 'ACTIVE') ...[
                                      const SizedBox(height: kiviloButtonGap),
                                      OutlinedButton(
                                        onPressed: () => _startNewCheckIn(property),
                                        child: Text(t.newCheckIn),
                                      ),
                                      const SizedBox(height: kiviloButtonGap),
                                      OutlinedButton(
                                        onPressed: () =>
                                            _addOngoingTenancy(property),
                                        child: const Text('Add ongoing tenancy'),
                                      ),
                                    ],
                                  ] else
                                    OutlinedButton.icon(
                                      onPressed: () => _open(
                                        MarketingPhotosScreen(
                                          propertyId: property.id,
                                          propertyAddress: property.address,
                                          api: _api,
                                          billing: _billing,
                                        ),
                                      ),
                                      icon: const Icon(
                                        Icons.photo_camera_outlined,
                                        size: 18,
                                      ),
                                      label: const Text('Open Marketing'),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        ],
                        if (property.state == 'ACTIVE' &&
                            (current == null || property.stage == 'ENDED') &&
                            !(showMarketingHero && current == null)) ...[
                          const SizedBox(height: kiviloHeadingGap),
                          FilledButton(
                            onPressed: () => _startNewCheckIn(property),
                            child: Text(t.newCheckIn),
                          ),
                          const SizedBox(height: kiviloButtonGap),
                          OutlinedButton(
                            onPressed: () => _addOngoingTenancy(property),
                            child: const Text('Add ongoing tenancy'),
                          ),
                        ],
                        for (var termIdx = 0; termIdx < property.terms.length; termIdx++) ...[
                          if (_termCard(kivilo, property.terms[termIdx], property) case final card?) ...[
                            SizedBox(
                              key: termIdx == 0 ? _reportsKey : null,
                              height: kiviloSectionGap,
                            ),
                            KiviloSectionHeading(
                              title: property.terms[termIdx] == current
                                  ? t.reportsAndDocuments
                                  : t.earlierTenancy,
                              subtitle: property.terms[termIdx] == current
                                  ? t.thisTenancysReportsDetailsAndPaperwork
                                  : '${property.terms[termIdx].tenant}, ${shortDate(property.terms[termIdx].startDate)} to ${shortDate(property.terms[termIdx].endDate)}',
                            ),
                            const SizedBox(height: kiviloHeadingGap),
                            card,
                          ],
                        ],
                        if (property.state != 'TRASHED' &&
                            (property.floorPlans.isNotEmpty ||
                                property.canEditFloorPlans)) ...[
                          SizedBox(key: _floorPlansKey, height: kiviloSectionGap),
                          KiviloSectionHeading(title: t.floorPlansTitle),
                          const SizedBox(height: kiviloHeadingGap),
                          FloorPlanMapWidget(
                            propertyId: property.id,
                            floorPlans: property.floorPlans,
                            canEdit: property.canEditFloorPlans,
                            api: _api,
                            billing: _billing,
                            lidarScanner: widget.lidarScanner,
                            onFloorPlansChanged: (_) => _refresh(),
                          ),
                        ],
                        if (current?.tenancy case final tenancy?) ...[
                          SizedBox(key: _maintenanceKey, height: kiviloSectionGap),
                          TenancyScreen(
                            tenancy: tenancy,
                            api: _api,
                            embedded: true,
                            assetsSectionKey: _assetsKey,
                            refreshTrigger: _refreshTick,
                          ),
                        ],
                        SizedBox(key: _moreKey, height: kiviloSectionGap),
                        KiviloSectionHeading(title: t.more),
                const SizedBox(height: kiviloHeadingGap),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      if (property.state == 'ACTIVE' &&
                          current != null &&
                          property.stage != 'ENDED') ...[
                        ListTile(
                          leading: const Icon(Icons.add),
                          title: const Text('Add ongoing tenancy'),
                          subtitle: const Text(
                            'Record another active tenancy at this property',
                          ),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => _addOngoingTenancy(property),
                        ),
                        const Divider(height: 1),
                      ],
                      if (property.canOpenMarketing && !showMarketingHero) ...[
                        ListTile(
                          leading: const MarketingIcon(size: 22),
                          title: Text(t.marketingPhotos),
                          subtitle: Text(t.marketingPhotosSubtitle),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => _open(
                            MarketingPhotosScreen(
                              propertyId: property.id,
                              propertyAddress: property.address,
                              api: _api,
                              billing: _billing,
                            ),
                          ),
                        ),
                        const Divider(height: 1),
                      ],
                      if (property.canOpenTimeline) ...[
                        ListTile(
                          leading: const Icon(Icons.schedule_rounded),
                          title: Text(t.tenancyTimeline),
                          subtitle: Text(t.whatHappenedHereOverTheYearsReports),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => _open(
                            PropertyTimelineScreen(
                              propertyId: property.id,
                              api: _api,
                            ),
                          ),
                        ),
                        const Divider(height: 1),
                      ],
                      ListTile(
                        leading: const Icon(Icons.history),
                        title: Text(t.changeLog),
                        subtitle: Text(t.whoChangedWhatInKiviloAndWhen),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => _open(
                          PropertyHistoryScreen(
                            propertyId: property.id,
                            api: _api,
                          ),
                        ),
                      ),
                      const Divider(height: 1),
                      for (final term in accessTerms) ...[
                        ListTile(
                          leading: const Icon(Icons.person_outline),
                          title: Text(
                            accessTerms.length == 1
                                ? t.propertyTenancyAccess
                                : '${term.tenant} access',
                          ),
                          subtitle: Text(
                            accessTerms.length == 1
                                ? t.manageWhoCanWorkOnThisTenancy
                                : '${shortDate(term.startDate)} to ${shortDate(term.endDate)}',
                          ),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => _open(
                            TenancyAccessScreen(
                              tenancyId: term.tenancyId,
                              property: property.address,
                              api: _api,
                            ),
                          ),
                        ),
                        const Divider(height: 1),
                      ],
                      ListTile(
                        leading: const Icon(Icons.edit_outlined),
                        title: Text(switch (property.state) {
                          'ARCHIVED' => t.restoreOrDeleteProperty,
                          'TRASHED' => t.propertyRestore,
                          _ => t.archiveOrDeleteProperty,
                        }),
                        subtitle: Text(switch (property.state) {
                          'ARCHIVED' => t.returnItToActiveWorkOrMove,
                          'TRASHED' => t.returnItToActiveProperties,
                          _ => t.removeItFromActiveWorkOrMove,
                        }),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => _open(
                          PropertySettingsScreen(
                            propertyId: property.id,
                            api: _api,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
        },
      ),
    ),
  );

  Widget _partyCheckRow(
    KiviloPalette kivilo,
    PropertyTerm term,
    String role,
    String name,
    PartyCheck? check,
  ) {
    final who = role == 'LANDLORD' ? 'Landlord' : 'Tenant';
    final (icon, color, status) = switch (check) {
      null => (
        Icons.add,
        kivilo.accent,
        'Not verified yet, CEA requires it before signing',
      ),
      PartyCheck(verified: true) => (
        Icons.check_circle,
        kivilo.green,
        'Verified ${check.completedAt == null ? '' : shortDate(check.completedAt!.toIso8601String())}'
            .trim(),
      ),
      PartyCheck(status: 'ESCALATED') => (
        Icons.error_outline,
        kivilo.red,
        'Stopped: confirmed match',
      ),
      PartyCheck(needsCorrection: true) => (
        Icons.warning_amber_outlined,
        kivilo.amber,
        'Details need correcting',
      ),
      PartyCheck(status: 'NEEDS_REVIEW') => (
        Icons.fact_check_outlined,
        kivilo.accent,
        'Needs your review',
      ),
      PartyCheck(:final requestedAt) => (
        Icons.schedule_rounded,
        kivilo.inkSecondary,
        requestedAt == null
            ? 'Waiting for $name'
            : 'Waiting for $name, ${_waited(requestedAt)}',
      ),
    };
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      leading: Icon(icon, color: color),
      title: Text('$who identity: $name'),
      subtitle: Text(
        status,
        style: TextStyle(color: color == kivilo.inkSecondary ? null : color),
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => check == null
          ? _startCheck(term, role, name)
          : _open(CddCaseScreen(id: check.caseId, api: _api)),
    );
  }

  static String _waited(DateTime since) {
    final days = DateTime.now().difference(since).inDays;
    return days == 0
        ? 'form sent today'
        : 'form sent ${days == 1 ? 'a day' : '$days days'} ago';
  }

  Future<void> _startCheck(PropertyTerm term, String role, String name) async {
    final sure = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text('Verify $name?'),
        content: Text(t.kiviloEmailsThemAShortIdentityForm),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(t.verify),
          ),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    try {
      final started = await _api.verifyTenancy(term.tenancyId, roles: [role]);
      if (!mounted) return;
      if (started.isEmpty) return await _refresh();
      await _open(CddCaseScreen(id: started.first.caseId, api: _api));
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Widget? _termCard(
    KiviloPalette kivilo,
    PropertyTerm term,
    PropertyOverview property,
  ) {
    final reports = term.reports
        .where(
          (report) =>
              report.id != property.nextInspectionId ||
              property.state != 'TRASHED',
        )
        .toList();
    final rows = <Widget>[];

    void addRow(Widget row) {
      if (rows.isNotEmpty) rows.add(const Divider(height: 1));
      rows.add(row);
    }

    if (term.canStartCheckIn) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: const Icon(Icons.login_outlined),
          title: const Text('Start check-in report'),
          subtitle: const Text('Record room condition for this tenancy'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _startTenancyInspection(term.tenancyId, 'CHECK_IN'),
        ),
      );
    }
    if (term.startCheckOutFrom case final baseline?) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: const Icon(Icons.logout_outlined),
          title: Text(t.startCheckOut),
          subtitle: const Text('Use the signed check-in for this tenancy'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () async {
            try {
              final id = await _api.startCheckOut(baseline);
              if (mounted) await _open(InspectionScreen(id: id, api: _api));
            } catch (error) {
              if (mounted) {
                ScaffoldMessenger.of(
                  context,
                ).showSnackBar(SnackBar(content: Text(plainError(error))));
              }
            }
          },
        ),
      );
    } else if (term.canStartCheckOut) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: const Icon(Icons.logout_outlined),
          title: const Text('Start check-out report'),
          subtitle: const Text('Record end-of-tenancy condition and findings'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _startTenancyInspection(term.tenancyId, 'CHECK_OUT'),
        ),
      );
    }
    if (term.canRenew) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: const Icon(Icons.refresh),
          title: Text(t.renewTenancy),
          subtitle: Text(t.renewTenancyHint),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _renew(term.tenancyId, agencyId: property.agencyId),
        ),
      );
    }
    for (final report in reports) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: Icon(
            report.status == 'COMPLETED'
                ? Icons.fact_check
                : report.kind == 'CHECK_IN'
                ? Icons.login_outlined
                : Icons.logout_outlined,
            color: report.status == 'COMPLETED' ? kivilo.green : kivilo.ink,
          ),
          title: Text(
            report.status == 'COMPLETED'
                ? (report.kind == 'CHECK_OUT'
                      ? t.viewCheckOutReport
                      : t.viewCheckInReport)
                : report.status == 'AWAITING_SIGNATURE'
                ? (report.kind == 'CHECK_OUT'
                      ? t.viewCheckOutSignatures
                      : t.viewCheckInSignatures)
                : report.id == property.nextInspectionId
                ? (report.kind == 'CHECK_OUT'
                      ? t.continueCheckOut
                      : t.continueCheckIn)
                : report.kindLabel,
          ),
          subtitle: Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Align(
              alignment: Alignment.centerLeft,
              child: KiviloStatusPill(status: report.status),
            ),
          ),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _open(InspectionScreen(id: report.id, api: _api)),
        ),
      );
    }
    // CEA due diligence on each party, where the deal is (operators' preview).
    final canWorkTerm =
        term.tenancy?.role == 'AGENT' ||
        term.canEditDetails ||
        term.canRenew ||
        term.canStartCheckIn ||
        term.canStartCheckOut;
    if (property.country == 'SG' && canWorkTerm) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: const Icon(Icons.fact_check_outlined),
          title: const Text('CEA Forms & Compliance'),
          subtitle: const Text(
            'Forms 3/4/7/8, occupier pass check and client due diligence',
          ),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _open(
            CeaComplianceScreen(tenancyId: term.tenancyId, api: _api),
          ),
        ),
      );
    }
    if (term.verification case final verification?) {
      for (final (role, name, check) in [
        ('LANDLORD', term.landlord, verification.landlord),
        ('TENANT', term.tenant, verification.tenant),
      ]) {
        addRow(_partyCheckRow(kivilo, term, role, name, check));
      }
    }
    if (term == property.terms.first) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: Icon(
            term.canEditDetails
                ? Icons.edit_outlined
                : Icons.description_outlined,
          ),
          title: Text(t.tenancyDetails),
          subtitle: Text(
            [
              if (term.canEditDetails && term.landlordEmail == null)
                t.landlordEmailNotProvided,
              if (term.canEditDetails && term.tenantEmail == null)
                t.tenantEmailNotProvided,
              if (!term.canEditDetails ||
                  (term.landlordEmail != null && term.tenantEmail != null))
                t.peopleDatesRentAndDeposit,
            ].join(', '),
          ),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _open(
            TenancyDetailsScreen(property: property, term: term, api: _api),
          ),
        ),
      );
    }
    if (term.canOpenDocuments) {
      addRow(
        ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 4,
          ),
          leading: const Icon(Icons.description_outlined),
          title: Text(t.documents),
          subtitle: Text(
            term.priorConditionReportCount > 0
                ? '${t.tenancyAgreementAndSupportingFiles}, ${t.priorConditionReportAttachedCount(term.priorConditionReportCount)}'
                : t.tenancyAgreementAndSupportingFiles,
          ),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _open(
            SupportingDocumentsScreen(
              tenancyId: term.tenancyId,
              api: _api,
              billing: _billing,
            ),
          ),
        ),
      );
    }
    if (rows.isEmpty) return null;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(children: rows),
    );
  }
}
