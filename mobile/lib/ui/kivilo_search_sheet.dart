import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../models/property_work.dart';
import '../screens/property_card.dart';
import '../screens/property_screen.dart';
import '../services/api.dart';
import '../services/photo_cache.dart';
import '../services/workspace.dart';
import 'kivilo_components.dart';
import 'kivilo_theme.dart';
import 'search_icon.dart';

/// Destination picked inside [KiviloSearchSheet].
sealed class KiviloSearchResult {
  const KiviloSearchResult();
}

class KiviloPropertySearchResult extends KiviloSearchResult {
  const KiviloPropertySearchResult(this.property);
  final PropertyWorkItem property;
}

class KiviloCampaignSearchResult extends KiviloSearchResult {
  const KiviloCampaignSearchResult({
    required this.propertyId,
    required this.address,
  });
  final String propertyId;
  final String address;
}

/// Opens the Phantom-style bottom-input search drawer across properties,
/// tenants, landlords, addresses, teams, and differentiated marketing campaigns.
Future<KiviloSearchResult?> showKiviloSearchSheet({
  required BuildContext context,
  required Api api,
  required Workspace workspace,
  required List<PropertyWorkItem> properties,
}) => showModalBottomSheet<KiviloSearchResult>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  backgroundColor: Colors.transparent,
  builder: (_) => FractionallySizedBox(
    heightFactor: 0.92,
    child: KiviloSearchSheet(
      api: api,
      workspace: workspace,
      properties: properties,
    ),
  ),
);

enum _SearchScope { all, properties, campaigns }

class _SearchCampaignItem {
  const _SearchCampaignItem({
    required this.propertyId,
    required this.address,
    required this.totalPhotos,
    required this.stagedCount,
    required this.views,
    required this.enquiries,
    required this.published,
    required this.hasListing,
    this.coverUrl,
    this.agencyName,
    this.tenant = '',
    this.landlord = '',
  });

  final String propertyId;
  final String address;
  final int totalPhotos;
  final int stagedCount;
  final int views;
  final int enquiries;
  final bool published;
  final bool hasListing;
  final String? coverUrl;
  final String? agencyName;
  final String tenant;
  final String landlord;
}

/// Interactive global search sheet with a keyboard-docked bottom search field
/// and clearly separated Properties vs Marketing campaigns sections.
class KiviloSearchSheet extends StatefulWidget {
  const KiviloSearchSheet({
    super.key,
    required this.api,
    required this.workspace,
    required this.properties,
  });

  final Api api;
  final Workspace workspace;
  final List<PropertyWorkItem> properties;

  @override
  State<KiviloSearchSheet> createState() => _KiviloSearchSheetState();
}

class _KiviloSearchSheetState extends State<KiviloSearchSheet> {
  final _controller = TextEditingController();
  final _focusNode = FocusNode();
  _SearchScope _scope = _SearchScope.all;
  late final Loading<StudioOverview> _studioLoading = widget.api.load(
    () => widget.api.studioOverview(
      agencyId: widget.workspace.agency?.id,
      personal: widget.workspace.personal,
    ),
    retainKey:
        'studio:${widget.workspace.agency?.id ?? (widget.workspace.personal ? 'personal' : 'all')}',
  );

  @override
  void dispose() {
    _controller.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  static String _norm(String raw) =>
      raw.trim().toLowerCase().replaceAll(RegExp(r'[\s_-]+'), ' ');

  List<_SearchCampaignItem> _mergedCampaigns(StudioOverview? overview) {
    final byPropertyId = <String, PropertyWorkItem>{
      for (final p in widget.properties) p.id: p,
    };
    if (overview != null) {
      return [
        for (final card in overview.properties)
          if (card.totalPhotos > 0 || card.listing != null)
            _SearchCampaignItem(
              propertyId: card.id,
              address: card.address,
              totalPhotos: card.totalPhotos,
              stagedCount: card.stagedCount,
              views: card.listing?.views ?? 0,
              enquiries: card.listing?.enquiries ?? 0,
              published: card.listing?.published ?? false,
              hasListing: card.listing != null,
              coverUrl: card.coverUrl,
              agencyName: card.agencyName,
              tenant: byPropertyId[card.id]?.tenant ?? '',
              landlord: byPropertyId[card.id]?.landlord ?? '',
            ),
      ];
    }
    return [
      for (final p in widget.properties)
        if (p.marketingPhotoCount > 0 ||
            p.listingPublished ||
            p.listingSlug != null)
          _SearchCampaignItem(
            propertyId: p.id,
            address: p.address,
            totalPhotos: p.marketingPhotoCount,
            stagedCount: 0,
            views: p.listingViews,
            enquiries: p.listingEnquiries,
            published: p.listingPublished,
            hasListing: p.listingSlug != null || p.listingPublished,
            coverUrl: p.coverUrl,
            agencyName: p.agencyName,
            tenant: p.tenant,
            landlord: p.landlord,
          ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final query = _norm(_controller.text);
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Container(
      decoration: BoxDecoration(
        color: kivilo.canvas,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              margin: const EdgeInsets.only(top: 10, bottom: 10),
              width: 38,
              height: 4,
              decoration: BoxDecoration(
                color: kivilo.inkSubtle.withValues(alpha: 0.45),
                borderRadius: BorderRadius.circular(99),
              ),
            ),
          ),
          Expanded(
            child: StreamBuilder<StudioOverview>(
              initialData: _studioLoading.latest,
              stream: _studioLoading.stream,
              builder: (context, snapshot) {
                final campaigns = _mergedCampaigns(snapshot.data);
                final matchedProps = widget.properties.where((p) {
                  if (query.isEmpty) return true;
                  final haystack = _norm(
                    '${p.address} ${p.landlord} ${p.tenant} ${p.stageLabel} ${p.agencyName ?? ''} ${p.leadAgentName ?? ''}',
                  );
                  return haystack.contains(query);
                }).toList();
                final matchedCampaigns = campaigns.where((c) {
                  if (query.isEmpty) return true;
                  final haystack = _norm(
                    '${c.address} ${c.landlord} ${c.tenant} ${c.agencyName ?? ''} ${c.published ? 'live published' : 'campaign draft'} marketing campaign',
                  );
                  return haystack.contains(query);
                }).toList();

                final showProps =
                    _scope != _SearchScope.campaigns && matchedProps.isNotEmpty;
                final showCampaigns =
                    _scope != _SearchScope.properties &&
                    matchedCampaigns.isNotEmpty;
                final totalShown =
                    (showProps ? matchedProps.length : 0) +
                    (showCampaigns ? matchedCampaigns.length : 0);

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 2, 16, 10),
                      child: KiviloFilterPills(
                        labels: const ['All', 'Properties', 'Campaigns'],
                        counts: [
                          '${matchedProps.length + matchedCampaigns.length}',
                          '${matchedProps.length}',
                          '${matchedCampaigns.length}',
                        ],
                        selected: _scope.index,
                        onChanged: (idx) =>
                            setState(() => _scope = _SearchScope.values[idx]),
                      ),
                    ),
                    Expanded(
                      child: totalShown == 0
                          ? LayoutBuilder(
                              builder: (context, constraints) =>
                                  SingleChildScrollView(
                                keyboardDismissBehavior:
                                    ScrollViewKeyboardDismissBehavior.onDrag,
                                padding: const EdgeInsets.all(24),
                                child: ConstrainedBox(
                                  constraints: BoxConstraints(
                                    minHeight: math.max(
                                      0,
                                      constraints.maxHeight - 48,
                                    ),
                                  ),
                                  child: Center(
                                    child: KiviloMessage(
                                      scrollable: false,
                                      icon: Icons.home_outlined,
                                      title: query.isEmpty
                                          ? 'Nothing to search yet'
                                          : 'No matches found',
                                      body: query.isEmpty
                                          ? 'Add a property or marketing campaign to jump straight to it from here.'
                                          : 'Try another address, tenant, landlord, or campaign keyword.',
                                      actionLabel: query.isNotEmpty
                                          ? t.inspectionsClearSearch
                                          : null,
                                      onAction: query.isNotEmpty
                                          ? () => setState(() => _controller.clear())
                                          : null,
                                    ),
                                  ),
                                ),
                              ),
                            )
                          : ListView(
                              keyboardDismissBehavior:
                                  ScrollViewKeyboardDismissBehavior.onDrag,
                              padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                              children: [
                                if (showProps) ...[
                                  KiviloEyebrow(
                                    'PROPERTIES (${matchedProps.length})',
                                  ),
                                  const SizedBox(height: 8),
                                  for (final property in matchedProps)
                                    _SearchPropertyRow(
                                      property: property,
                                      onTap: () {
                                        HapticFeedback.selectionClick();
                                        Navigator.pop(
                                          context,
                                          KiviloPropertySearchResult(property),
                                        );
                                      },
                                    ),
                                  if (showCampaigns) const SizedBox(height: 18),
                                ],
                                if (showCampaigns) ...[
                                  KiviloEyebrow(
                                    'MARKETING CAMPAIGNS (${matchedCampaigns.length})',
                                  ),
                                  const SizedBox(height: 8),
                                  for (final campaign in matchedCampaigns)
                                    _SearchCampaignRow(
                                      campaign: campaign,
                                      onTap: () {
                                        HapticFeedback.selectionClick();
                                        Navigator.pop(
                                          context,
                                          KiviloCampaignSearchResult(
                                            propertyId: campaign.propertyId,
                                            address: campaign.address,
                                          ),
                                        );
                                      },
                                    ),
                                ],
                              ],
                            ),
                    ),
                  ],
                );
              },
            ),
          ),
          AnimatedPadding(
            duration: MediaQuery.disableAnimationsOf(context)
                ? Duration.zero
                : const Duration(milliseconds: 140),
            curve: Curves.easeOutCubic,
            padding: EdgeInsets.only(bottom: bottomInset),
            child: SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                decoration: BoxDecoration(
                  color: kivilo.canvas,
                  border: Border(
                    top: BorderSide(color: kivilo.hairline, width: 0.5),
                  ),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Container(
                        height: 48,
                        decoration: BoxDecoration(
                          color: dark ? kivilo.surfaceRaised : kivilo.surface,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: dark
                                ? Colors.white.withValues(alpha: 0.04)
                                : Colors.black.withValues(alpha: 0.04),
                            width: 1,
                          ),
                        ),
                        child: TextField(
                          controller: _controller,
                          focusNode: _focusNode,
                          autofocus: true,
                          onChanged: (_) => setState(() {}),
                          textInputAction: TextInputAction.search,
                          style: text.bodyLarge?.copyWith(color: kivilo.ink),
                          decoration: InputDecoration(
                            border: InputBorder.none,
                            enabledBorder: InputBorder.none,
                            focusedBorder: InputBorder.none,
                            filled: false,
                            isDense: true,
                            hintText: 'Search properties, people',
                            hintStyle: text.bodyLarge?.copyWith(
                              color: kivilo.inkSecondary,
                            ),
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 13,
                            ),
                            prefixIcon: Padding(
                              padding: const EdgeInsets.fromLTRB(
                                14,
                                12,
                                10,
                                12,
                              ),
                              child: SearchIcon(
                                size: 18,
                                color: kivilo.inkSecondary,
                              ),
                            ),
                            prefixIconConstraints: const BoxConstraints(
                              minWidth: 40,
                              minHeight: 40,
                            ),
                            suffixIcon: _controller.text.isEmpty
                                ? null
                                : IconButton(
                                    tooltip: t.inspectionsClearSearch,
                                    onPressed: () =>
                                        setState(() => _controller.clear()),
                                    icon: Icon(
                                      Icons.close,
                                      size: 18,
                                      color: kivilo.inkSecondary,
                                    ),
                                  ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Semantics(
                      button: true,
                      label: t.close,
                      child: Tooltip(
                        message: t.close,
                        child: Material(
                          color: dark ? kivilo.surfaceRaised : kivilo.surface,
                          shape: const CircleBorder(),
                          child: InkWell(
                            customBorder: const CircleBorder(),
                            onTap: () {
                              HapticFeedback.selectionClick();
                              Navigator.pop(context);
                            },
                            child: SizedBox(
                              width: 48,
                              height: 48,
                              child: Icon(
                                Icons.close,
                                size: 20,
                                color: kivilo.ink,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SearchPropertyRow extends StatelessWidget {
  const _SearchPropertyRow({required this.property, required this.onTap});

  final PropertyWorkItem property;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final (stageColor, _) = propertyStageColors(property.stage, palette: kivilo);
    final contextLine = [
      if (property.tenant.isNotEmpty) 'Tenant: ${property.tenant}',
      if (property.landlord.isNotEmpty) 'Landlord: ${property.landlord}',
      if (property.agencyName != null) property.agencyName!,
    ].join(', ');
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final thumbSize = (40 * dpr).round().clamp(64, 160);

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: property.coverUrl != null
                      ? Image(
                          image: ResizeImage.resizeIfNeeded(
                            thumbSize,
                            thumbSize,
                            StoredNetworkImage(property.coverUrl!),
                          ),
                          fit: BoxFit.cover,
                          frameBuilder: kiviloImageFadeFrameBuilder,
                        )
                      : ColoredBox(
                          color: kivilo.surface,
                          child: Center(
                            child: Text(
                              propertyMonogram(property.address),
                              style: TextStyle(
                                color: kivilo.ink,
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      property.address,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.titleMedium?.copyWith(color: kivilo.ink),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      property.stageLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodySmall?.copyWith(
                        color: stageColor,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    if (contextLine.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        contextLine,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: kivilo.surface,
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  'Property',
                  style: text.labelSmall?.copyWith(
                    color: kivilo.inkSecondary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SearchCampaignRow extends StatelessWidget {
  const _SearchCampaignRow({required this.campaign, required this.onTap});

  final _SearchCampaignItem campaign;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final statsLine = [
      '${campaign.totalPhotos} ${campaign.totalPhotos == 1 ? 'photo' : 'photos'}',
      if (campaign.stagedCount > 0) '${campaign.stagedCount} staged',
      if (campaign.published)
        '${campaign.views} views, ${campaign.enquiries} enquiries'
      else if (campaign.hasListing)
        'Draft listing',
    ].join(', ');
    final peopleLine = [
      if (campaign.tenant.isNotEmpty) 'Tenant: ${campaign.tenant}',
      if (campaign.landlord.isNotEmpty) 'Landlord: ${campaign.landlord}',
      if (campaign.agencyName != null) campaign.agencyName!,
    ].join(', ');

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: kivilo.roseBlush,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  Icons.photo_camera_outlined,
                  size: 19,
                  color: kivilo.accent,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      campaign.address,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.titleMedium?.copyWith(color: kivilo.ink),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      statsLine,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodySmall?.copyWith(
                        color: campaign.published
                            ? kivilo.green
                            : kivilo.accent,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    if (peopleLine.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        peopleLine,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: text.bodySmall?.copyWith(
                          color: kivilo.inkSecondary,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: campaign.published
                      ? kivilo.greenSoft
                      : kivilo.roseBlush,
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  campaign.published ? 'Live' : 'Campaign',
                  style: text.labelSmall?.copyWith(
                    color: campaign.published ? kivilo.green : kivilo.accent,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
