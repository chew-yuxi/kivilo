import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:gal/gal.dart';

import '../l10n/l10n.dart';
import '../models/floor_plan.dart';
import '../models/listing.dart';
import '../models/maintenance.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/external_url.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/watermark_exporter.dart';
import '../services/whatsapp_share.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_icons.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../widgets/floor_plan_map.dart';
import 'billing_screen.dart';
import 'blast_channel_tray.dart';
import 'social_channels_drawer.dart';

/// Embedded 4-Phase Marketing Blast workspace inside MarketingPhotosScreen:
/// Phase 1: Readiness header + Details editor sheet
/// Phase 2: 20-Second Pre-Flight Check drawer (CEA/BOVAEP + Authority + Clean Photos + Linter)
/// Phase 3: 3-Wave Blast Queue (WhatsApp/Co-Broke, Portals tray, Flyers & Social Auto-Post)
/// Phase 4: Live Tracker, Owner Update, Enquiries, and One-Tap Pull Down
class ListingBlastSection extends StatefulWidget {
  const ListingBlastSection({
    super.key,
    required this.propertyId,
    required this.api,
    this.freshOnly = false,
    this.billing,
  });

  final String propertyId;
  final Api api;
  final bool freshOnly;
  final StoreBilling? billing;

  @override
  State<ListingBlastSection> createState() => _ListingBlastSectionState();
}

class _ListingBlastSectionState extends State<ListingBlastSection> {
  late Loading<PropertyListingWorkspace> _loading = widget.api.load(
    () => widget.api.propertyListing(widget.propertyId),
    savedFirst: !widget.freshOnly,
    retainKey: widget.freshOnly ? null : 'listing:${widget.propertyId}',
  );

  final _scrollController = ScrollController();
  final _blastQueueKey = GlobalKey();

  PropertyListingWorkspace? _lastData;
  bool _exportingFloorPlan = false;
  bool _busyFlyer = false;
  String? _postingSocialId;
  String? _withdrawingSocialKey;
  String? _updatingPlacementKey;
  String? _lastWithdrawalNotice;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(api: widget.api, billing: billing),
      ),
    );
    if (mounted) await _refresh();
  }

  void _showErrorSnackBar(Object error) {
    final billing = _billing;
    final canUpgrade = billing != null && isQuotaUpgradeError(error);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(plainError(error)),
        action: canUpgrade
            ? SnackBarAction(
                label: t.upgradeShort,
                onPressed: () => unawaited(_openUpgrade()),
              )
            : null,
      ),
    );
  }

  Future<PropertyListingWorkspace?> _refresh() async {
    final hadData = _lastData != null;
    final next = widget.api.load(
      () => widget.api.propertyListing(widget.propertyId),
      savedFirst: false,
      retainKey: 'listing:${widget.propertyId}',
    );
    if (!mounted) return null;
    setState(() => _loading = next);
    try {
      return await next.fresh;
    } catch (error) {
      final refusal =
          error is ApiFailure &&
          const {401, 403, 404}.contains(error.statusCode);
      if (mounted && hadData && !refusal && identical(_loading, next)) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
      return null;
    }
  }

  void _replaceWorkspace(PropertyListingWorkspace updated) {
    _lastData = updated;
    setState(() {
      _loading = widget.api.load(
        () async => updated,
        savedFirst: false,
        retainKey: 'listing:${widget.propertyId}',
      );
    });
  }

  Future<void> _quietRefresh() async {
    try {
      final fresh = await widget.api.propertyListing(widget.propertyId);
      if (!mounted) return;
      _replaceWorkspace(fresh);
    } catch (_) {
      // Quiet background sync; optimistic placements stay visible.
    }
  }

  void _updatePlacementsLocal(
    PropertyListingWorkspace current,
    List<ListingPlacement> updatedPlacements,
  ) {
    if (updatedPlacements.isEmpty) {
      unawaited(_quietRefresh());
      return;
    }
    final l = current.listing;
    _replaceWorkspace(
      PropertyListingWorkspace(
        propertyId: current.propertyId,
        propertyAddress: current.propertyAddress,
        country: current.country,
        currency: current.currency,
        listing: PropertyListingInfo(
          id: l.id,
          slug: l.slug,
          published: l.published,
          listingType: l.listingType,
          title: l.title,
          askingPrice: l.askingPrice,
          bedrooms: l.bedrooms,
          bathrooms: l.bathrooms,
          areaSqft: l.areaSqft,
          furnishing: l.furnishing,
          availableFrom: l.availableFrom,
          description: l.description,
          whatsappNumber: l.whatsappNumber,
          agentName: l.agentName,
          agentCea: l.agentCea,
          agencyName: l.agencyName,
          publicUrl: l.publicUrl,
          cobrokeUrl: l.cobrokeUrl,
          agencyLicence: l.agencyLicence,
          agencyPhone: l.agencyPhone,
          agencyAddress: l.agencyAddress,
          floorLevel: l.floorLevel,
          hideUnitNumber: l.hideUnitNumber,
          publicAddress: l.publicAddress,
          authorityConfirmedAt: l.authorityConfirmedAt,
          authorityFormCode: l.authorityFormCode,
          featuredAssetIds: l.featuredAssetIds,
          portalPhotoAssetIds: l.portalPhotoAssetIds,
          allowStagedOnPortals: l.allowStagedOnPortals,
          closedReason: l.closedReason,
          closedAt: l.closedAt,
          lastPublishedRevisionAt: l.lastPublishedRevisionAt,
          preferredBlastChannels: l.preferredBlastChannels,
          portalHeadline: l.portalHeadline,
          portalCleanDescription: l.portalCleanDescription,
          whatsappCoBrokeCopy: l.whatsappCoBrokeCopy,
          whatsappOwnerProofCopy: l.whatsappOwnerProofCopy,
          whatsappOwnerUpdateCopy: null,
          withdrawalNoticeCopy: l.withdrawalNoticeCopy,
        ),
        channels: current.channels,
        analytics: current.analytics,
        enquiries: current.enquiries,
        floorPlans: current.floorPlans,
        canEditFloorPlans: current.canEditFloorPlans,
        preflight: current.preflight,
        placements: updatedPlacements,
        portalPhotos: current.portalPhotos,
        showcasePhotos: current.showcasePhotos,
        cobrokeGrants: current.cobrokeGrants,
        socialChannels: current.socialChannels,
      ),
    );
    unawaited(_quietRefresh());
  }

  Future<void> _copy(String text, String toast) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(toast)));
    }
  }

  Future<void> _openExternal(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return;
    try {
      await openWebUrl(uri, failureMessage: t.couldNotOpenLink);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    }
  }

  Future<void> _scrollToBlastQueue() async {
    final ctx = _blastQueueKey.currentContext;
    if (ctx == null) return;
    await Scrollable.ensureVisible(
      ctx,
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
      alignment: 0.05,
    );
  }

  // Formatting helpers

  static String _formatThousands(int value) {
    final raw = value.toString();
    final buffer = StringBuffer();
    for (var i = 0; i < raw.length; i++) {
      final remaining = raw.length - i;
      if (i > 0 && remaining % 3 == 0) buffer.write(',');
      buffer.write(raw[i]);
    }
    return buffer.toString();
  }

  static String _formatAskingPrice(PropertyListingWorkspace data) {
    final price = data.listing.askingPrice;
    if (price == null) return 'Price on enquiry';
    final formatted = '${currencySymbol(data.currency)}${_formatThousands(price)}';
    return data.listing.listingType == 'RENT' ? '$formatted/mo' : formatted;
  }

  static String _closedReasonLabel(String reason) => switch (reason) {
    'RENTED' => 'Rented',
    'SOLD' => 'Sold',
    'OPTION_ISSUED' => 'Option issued',
    'WITHDRAWN' => 'Owner withdrew',
    'AUTHORITY_ENDED' => 'Agreement ended',
    _ => 'Closed',
  };

  static String _floorLevelLabel(String code) => switch (code) {
    'GROUND' => 'Ground',
    'LOW_FLOOR' => 'Low floor',
    'MID_FLOOR' => 'Mid floor',
    'HIGH_FLOOR' => 'High floor',
    'PENTHOUSE' => 'Penthouse',
    _ => code,
  };

  static String _authorityLabel(String? source) => switch (source) {
    'FORM_3' => 'Form 3 signed',
    'FORM_7' => 'Form 7 signed',
    'EXTERNAL_SIGNED' => 'Owner authority confirmed',
    _ => 'Authority needed',
  };

  static String _missingFieldLabel(String field, {required String country}) =>
      switch (field) {
        'agentName' => 'Agent name',
        'agentCea' => country == 'MY' ? 'REN / PEA number' : 'CEA registration',
        'agencyName' => 'Agency name',
        'agencyLicence' =>
          country == 'MY' ? 'Agency firm licence' : 'Agency licence',
        'whatsappNumber' => 'WhatsApp / contact number',
        'agencyPhone' => 'Agency office phone',
        'agencyAddress' => 'Firm office address',
        _ => field,
      };

  static String _defaultTakedownNotice(PropertyListingWorkspace data) {
    final reason = _closedReasonLabel(data.listing.closedReason ?? 'WITHDRAWN');
    return 'Update: ${data.displayAddress} is no longer available ($reason). Please remove any co-broke posts or forwarded flyers. Thank you.';
  }

  List<ListingPlacement> _resolvedPortalPlacements(
    PropertyListingWorkspace data,
  ) {
    final byKey = <String, ListingPlacement>{
      for (final p in data.placements.where((p) => p.isPortal)) p.channelKey: p,
    };
    if (byKey.isNotEmpty) {
      return data.placements.where((p) => p.isPortal).toList();
    }
    final portalChannels = data.channels.where((c) => c.isPortal).toList();
    if (portalChannels.isNotEmpty) {
      return [
        for (final c in portalChannels)
          ListingPlacement(
            channelKey: c.key,
            label: c.label,
            kind: 'portal',
            status: 'PREPARED',
          ),
      ];
    }
    final defaults = data.country == 'MY'
        ? const [
            ('propertyguru_my', 'PropertyGuru MY (+ iProperty)'),
            ('edgeprop_my', 'EdgeProp MY'),
            ('mudah', 'Mudah'),
          ]
        : const [
            ('propertyguru', 'PropertyGuru'),
            ('99co', '99.co (syncs to SRX)'),
            ('edgeprop', 'EdgeProp'),
          ];
    return [
      for (final (key, label) in defaults)
        ListingPlacement(
          channelKey: key,
          label: label,
          kind: 'portal',
          status: 'PREPARED',
        ),
    ];
  }

  ListingChannel? _channelForKey(PropertyListingWorkspace data, String key) =>
      data.channels.where((c) => c.key == key).firstOrNull;

  ({int live, int total}) _progressCounts(
    PropertyListingWorkspace data,
    List<ListingPlacement> portals,
  ) {
    final tracked = <ListingPlacement>[
      ...portals,
      ...data.placements.where((p) => p.isSocial),
    ];
    final total = tracked.length + 1; // +1 for Kivilo live listing itself
    final live =
        (data.listing.published && !data.listing.isClosed ? 1 : 0) +
        tracked.where((p) => p.isLive).length;
    return (live: live, total: total);
  }

  String _ownerProofCopy(PropertyListingWorkspace data) {
    final server = data.listing.whatsappOwnerProofCopy?.trim();
    if (server != null && server.isNotEmpty) return server;
    final link = data.listing.publicUrl ?? '';
    return 'Hi, your unit at ${data.displayAddress} is now live for marketing on Kivilo.\nPreview your listing page here: $link';
  }

  String _ownerUpdateCopy(PropertyListingWorkspace data) {
    final server = data.listing.whatsappOwnerUpdateCopy?.trim();
    if (server != null && server.isNotEmpty) return server;
    final stats = data.analytics;
    final livePortals = _resolvedPortalPlacements(
      data,
    ).where((p) => p.isLive).map((p) => p.label).toList();
    final portalsLine = livePortals.isEmpty
        ? 'Live portals: 0'
        : 'Live portals (${livePortals.length}): ${livePortals.join(', ')}';
    return 'Quick marketing update for ${data.displayAddress}:\n'
        'Views: ${stats.totalViews} (${stats.uniqueVisitors} unique)\n'
        'Enquiries: ${stats.enquiriesCount}\n'
        'WhatsApp and calls: ${stats.whatsappClicks + stats.callClicks}\n'
        '$portalsLine';
  }

  static String? _safePublicHeadline(PropertyListingWorkspace data) {
    final sanitized = data.listing.portalHeadline?.trim();
    if (sanitized != null && sanitized.isNotEmpty) return sanitized;
    if (!data.listing.hideUnitNumber) {
      final raw = data.listing.title.trim();
      if (raw.isNotEmpty) return raw;
    }
    return null;
  }

  String _cobrokeFactSheetCopy(PropertyListingWorkspace data) {
    final server = data.listing.whatsappCoBrokeCopy?.trim();
    if (server != null && server.isNotEmpty) return server;
    final l = data.listing;
    final link =
        l.cobrokeUrl ??
        _channelForKey(data, 'cobroke')?.trackedUrl ??
        l.publicUrl ??
        '';
    return whatsappListingMessage(
      address: data.displayAddress,
      listingLink: link,
      headline: _safePublicHeadline(data),
      agentName: l.agentName,
      agentCea: l.agentCea,
      agencyName: l.agencyName,
      agencyLicence: l.agencyLicence,
      contactPhone: l.whatsappNumber,
      agencyPhone: l.agencyPhone,
      country: data.country,
    );
  }

  String _warmClientCopy(PropertyListingWorkspace data) {
    final l = data.listing;
    final link =
        _channelForKey(data, 'whatsapp')?.trackedUrl ?? l.publicUrl ?? '';
    return whatsappListingMessage(
      address: data.displayAddress,
      listingLink: link,
      headline: _safePublicHeadline(data),
      agentName: l.agentName,
      agentCea: l.agentCea,
      agencyName: l.agencyName,
      agencyLicence: l.agencyLicence,
      contactPhone: l.whatsappNumber,
      agencyPhone: l.agencyPhone,
      country: data.country,
    );
  }

  // Phase 1: Full Listing Details Editor Drawer

  Future<PropertyListingWorkspace?> _openEditDetailsDrawer(
    PropertyListingWorkspace data, {
    bool continueToPreFlight = false,
  }) async {
    final saved = await showKiviloDrawer<PropertyListingWorkspace>(
      context: context,
      builder: (sheetContext) => _EditListingDetailsDrawer(
        api: widget.api,
        workspace: data,
        onError: _showErrorSnackBar,
        continueToPreFlight: continueToPreFlight,
      ),
    );
    if (saved != null && mounted) {
      _replaceWorkspace(saved);
      if (!continueToPreFlight) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              saved.listing.published
                  ? 'Listing details updated.'
                  : 'Draft details saved.',
            ),
          ),
        );
      }
    }
    return saved;
  }

  // Phase 2: 20-Second Pre-Flight Check Drawer

  Future<void> _openPreFlightDrawer(
    PropertyListingWorkspace data, {
    bool reopenClosed = false,
  }) async {
    final published = await showKiviloDrawer<PropertyListingWorkspace>(
      context: context,
      builder: (sheetContext) => _PreFlightCheckDrawer(
        api: widget.api,
        workspace: data,
        reopenClosed: reopenClosed,
      ),
    );
    if (published != null && mounted) {
      _replaceWorkspace(published);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Listing is live. Blast Queue is ready.')),
      );
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_scrollToBlastQueue());
      });
    }
  }

  Future<void> _startNewCampaign(PropertyListingWorkspace data) async {
    final updated = await _openEditDetailsDrawer(
      data,
      continueToPreFlight: true,
    );
    if (updated != null && mounted) {
      await _openPreFlightDrawer(updated, reopenClosed: true);
    }
  }

  // Phase 3: Wave 1, Wave 2, Wave 3 actions

  Future<void> _shareOwnerLaunchProof(PropertyListingWorkspace data) async {
    try {
      await shareOnWhatsApp(_ownerProofCopy(data));
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  Future<void> _shareWarmClientWhatsApp(PropertyListingWorkspace data) async {
    try {
      await shareOnWhatsApp(_warmClientCopy(data));
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  Future<void> _shareOwnerUpdateWhatsApp(PropertyListingWorkspace data) async {
    try {
      await shareOnWhatsApp(_ownerUpdateCopy(data));
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  Future<void> _replyEnquiryWhatsApp(
    PropertyListingWorkspace data,
    ListingEnquiryItem enquiry,
  ) async {
    final digits = enquiry.contact.replaceAll(RegExp(r'[^0-9]'), '');
    final greeting =
        'Hi ${enquiry.name}, thanks for enquiring about ${data.displayAddress}. When would you like to arrange a viewing?';
    final uri = digits.length >= 8
        ? Uri.parse(
            'https://wa.me/$digits?text=${Uri.encodeComponent(greeting)}',
          )
        : buildWhatsAppUri(greeting);
    try {
      await openWebUrl(uri, failureMessage: t.whatsappOpenFailed);
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  Future<void> _shareFlyerWithCaption(
    PropertyListingWorkspace data, {
    required String format,
    required String mode,
    required String fileName,
    required String caption,
    required String toast,
  }) async {
    if (_busyFlyer) return;
    setState(() => _busyFlyer = true);
    try {
      final bytes = await widget.api.downloadListingFlyer(
        widget.propertyId,
        format: format,
        mode: mode,
      );
      await WatermarkExporter.shareFilesWithCopiedCaption(
        files: [(bytes: bytes, fileName: fileName)],
        caption: caption,
      );
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(toast)));
      }
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _busyFlyer = false);
    }
  }

  Future<void> _openCobrokeGrantsDrawer(PropertyListingWorkspace data) async {
    void applyGrants(List<CobrokeGrantItem> grants) {
      final current = _lastData ?? data;
      _replaceWorkspace(
        PropertyListingWorkspace(
          propertyId: current.propertyId,
          propertyAddress: current.propertyAddress,
          country: current.country,
          currency: current.currency,
          listing: current.listing,
          channels: current.channels,
          analytics: current.analytics,
          enquiries: current.enquiries,
          floorPlans: current.floorPlans,
          canEditFloorPlans: current.canEditFloorPlans,
          preflight: current.preflight,
          placements: current.placements,
          portalPhotos: current.portalPhotos,
          showcasePhotos: current.showcasePhotos,
          cobrokeGrants: grants,
          socialChannels: current.socialChannels,
        ),
      );
    }

    var changedViaCallback = false;
    final changed = await showKiviloDrawer<bool>(
      context: context,
      builder: (sheetContext) => _CobrokeGrantsDrawer(
        api: widget.api,
        workspace: data,
        onChanged: (grants) {
          changedViaCallback = true;
          if (mounted) applyGrants(grants);
        },
      ),
    );
    if ((changed == true || changedViaCallback) && mounted) {
      unawaited(_quietRefresh());
    }
  }

  Future<void> _openPortalTray(
    PropertyListingWorkspace data,
    ListingPlacement placement,
  ) async {
    List<ListingPlacement>? lastNotified;
    final updated = await showBlastChannelTray(
      context: context,
      api: widget.api,
      workspace: data,
      placement: placement,
      channel: _channelForKey(data, placement.channelKey),
      onPlacementsChanged: (next) {
        lastNotified = next;
        if (mounted) _updatePlacementsLocal(_lastData ?? data, next);
      },
    );
    if (updated != null && !identical(updated, lastNotified) && mounted) {
      _updatePlacementsLocal(_lastData ?? data, updated);
    }
  }

  Future<void> _confirmPortalRemoved(
    PropertyListingWorkspace data,
    ListingPlacement placement,
  ) async {
    if (_updatingPlacementKey != null) return;
    setState(() => _updatingPlacementKey = placement.channelKey);
    try {
      final res = await widget.api.updateListingPlacement(
        widget.propertyId,
        channelKey: placement.channelKey,
        status: 'REMOVED',
      );
      if (!mounted) return;
      _updatePlacementsLocal(data, res.placements);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Marked ${placement.label} as removed.')),
      );
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _updatingPlacementKey = null);
    }
  }

  Future<void> _autoPostSocial(
    PropertyListingWorkspace data,
    SocialChannelItem channel,
  ) async {
    if (_postingSocialId != null) return;
    setState(() => _postingSocialId = channel.id);
    try {
      final result = await widget.api.publishListingSocial(
        widget.propertyId,
        socialChannelId: channel.id,
        caption: null,
        assetFormat: 'bento',
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            result.ok
                ? 'Posted to ${channel.displayName}.'
                : 'Could not post to ${channel.displayName}.',
          ),
        ),
      );
      await _refresh();
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _postingSocialId = null);
    }
  }

  Future<void> _withdrawSocial(
    PropertyListingWorkspace data,
    SocialChannelItem channel,
    ListingPlacement placement,
  ) async {
    if (_withdrawingSocialKey != null) return;
    setState(() => _withdrawingSocialKey = placement.channelKey);
    try {
      final result = await widget.api.withdrawListingSocial(
        widget.propertyId,
        channelKey: placement.channelKey,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            result.withdrawn
                ? 'Withdrew post from ${channel.displayName}.'
                : (result.reason ??
                      'Remove this post directly in ${channel.providerLabel}.'),
          ),
        ),
      );
      await _refresh();
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _withdrawingSocialKey = null);
    }
  }

  Future<void> _openSocialChannelsDrawer(PropertyListingWorkspace data) async {
    void applyChannels(List<SocialChannelItem> channels) {
      final current = _lastData ?? data;
      _replaceWorkspace(
        PropertyListingWorkspace(
          propertyId: current.propertyId,
          propertyAddress: current.propertyAddress,
          country: current.country,
          currency: current.currency,
          listing: current.listing,
          channels: current.channels,
          analytics: current.analytics,
          enquiries: current.enquiries,
          floorPlans: current.floorPlans,
          canEditFloorPlans: current.canEditFloorPlans,
          preflight: current.preflight,
          placements: current.placements,
          portalPhotos: current.portalPhotos,
          showcasePhotos: current.showcasePhotos,
          cobrokeGrants: current.cobrokeGrants,
          socialChannels: channels,
        ),
      );
    }

    List<SocialChannelItem>? lastNotified;
    final updated = await showSocialChannelsDrawer(
      context: context,
      api: widget.api,
      initialChannels: data.socialChannels,
      onChanged: (channels) {
        lastNotified = channels;
        if (mounted) applyChannels(channels);
      },
    );
    if (updated != null && !identical(updated, lastNotified) && mounted) {
      applyChannels(updated);
    }
  }

  // Phase 4: Stop Marketing (Pull Down) Drawer

  Future<void> _openStopMarketingDrawer(PropertyListingWorkspace data) async {
    final result = await showKiviloDrawer<StopMarketingResult>(
      context: context,
      builder: (sheetContext) => _StopMarketingDrawer(
        api: widget.api,
        workspace: data,
      ),
    );
    if (result != null && mounted) {
      _lastWithdrawalNotice = result.withdrawalNoticeCopy;
      final refreshed = await _refresh();
      if (refreshed == null && mounted) {
        _replaceWorkspace(
          PropertyListingWorkspace(
            propertyId: data.propertyId,
            propertyAddress: data.propertyAddress,
            country: data.country,
            currency: data.currency,
            listing: PropertyListingInfo(
              id: data.listing.id,
              slug: data.listing.slug,
              published: false,
              listingType: data.listing.listingType,
              title: data.listing.title,
              askingPrice: data.listing.askingPrice,
              bedrooms: data.listing.bedrooms,
              bathrooms: data.listing.bathrooms,
              areaSqft: data.listing.areaSqft,
              furnishing: data.listing.furnishing,
              availableFrom: data.listing.availableFrom,
              description: data.listing.description,
              whatsappNumber: data.listing.whatsappNumber,
              agentName: data.listing.agentName,
              agentCea: data.listing.agentCea,
              agencyName: data.listing.agencyName,
              publicUrl: data.listing.publicUrl,
              cobrokeUrl: data.listing.cobrokeUrl,
              agencyLicence: data.listing.agencyLicence,
              agencyPhone: data.listing.agencyPhone,
              agencyAddress: data.listing.agencyAddress,
              floorLevel: data.listing.floorLevel,
              hideUnitNumber: data.listing.hideUnitNumber,
              publicAddress: data.listing.publicAddress,
              authorityConfirmedAt: data.listing.authorityConfirmedAt,
              authorityFormCode: data.listing.authorityFormCode,
              featuredAssetIds: data.listing.featuredAssetIds,
              portalPhotoAssetIds: data.listing.portalPhotoAssetIds,
              allowStagedOnPortals: data.listing.allowStagedOnPortals,
              closedReason: result.closedReason,
              closedAt: result.closedAt,
              lastPublishedRevisionAt: data.listing.lastPublishedRevisionAt,
              preferredBlastChannels: data.listing.preferredBlastChannels,
              portalHeadline: data.listing.portalHeadline,
              portalCleanDescription: data.listing.portalCleanDescription,
              whatsappCoBrokeCopy: data.listing.whatsappCoBrokeCopy,
              whatsappOwnerProofCopy: data.listing.whatsappOwnerProofCopy,
              whatsappOwnerUpdateCopy: data.listing.whatsappOwnerUpdateCopy,
              withdrawalNoticeCopy: result.withdrawalNoticeCopy.isNotEmpty
                  ? result.withdrawalNoticeCopy
                  : data.listing.withdrawalNoticeCopy,
            ),
            channels: data.channels,
            analytics: data.analytics,
            enquiries: data.enquiries,
            floorPlans: data.floorPlans,
            canEditFloorPlans: data.canEditFloorPlans,
            preflight: data.preflight,
            placements: result.placements.isNotEmpty
                ? result.placements
                : data.placements,
            portalPhotos: data.portalPhotos,
            showcasePhotos: data.showcasePhotos,
            cobrokeGrants: const [],
            socialChannels: data.socialChannels,
          ),
        );
      }
      if (!mounted) return;
      final removedMsg = result.autoWithdrawn.isEmpty
          ? 'Marketing stopped and Kivilo links closed.'
          : 'Marketing stopped. Removed ${result.autoWithdrawn.length} social post${result.autoWithdrawn.length == 1 ? '' : 's'}.';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(removedMsg)));
    }
  }

  // Floor plan export helpers

  Future<Uint8List> _floorPlanBytes(
    PropertyListingWorkspace data,
    PropertyFloorPlan plan,
  ) async {
    final Uint8List raw;
    if (plan.memoryBytes != null) {
      raw = plan.memoryBytes!;
    } else {
      final client = Dio(
        BaseOptions(
          connectTimeout: const Duration(seconds: 15),
          receiveTimeout: const Duration(seconds: 30),
        ),
      );
      try {
        final res = await client.get<List<int>>(
          plan.url,
          options: Options(responseType: ResponseType.bytes),
        );
        raw = Uint8List.fromList(res.data ?? const []);
      } finally {
        client.close();
      }
    }
    final l = data.listing;
    final agent = l.agentName?.trim();
    final agency = l.agencyName?.trim();
    if ((agent == null || agent.isEmpty) &&
        (agency == null || agency.isEmpty)) {
      return raw;
    }
    return WatermarkExporter.compose(
      raw,
      WatermarkOptions(
        agentName: agent,
        branding: AgentBranding(
          agencyName: agency ?? '',
          agencyLicence: l.agencyLicence,
          ceaRegistration: l.agentCea,
          phone: l.whatsappNumber,
        ),
        agencyPhone: l.agencyPhone,
        includeBranding: true,
        isVirtuallyStaged: false,
        country: data.country,
      ),
    );
  }

  Future<void> _shareFloorPlan(
    PropertyListingWorkspace data,
    PropertyFloorPlan plan,
  ) async {
    if (_exportingFloorPlan) return;
    setState(() => _exportingFloorPlan = true);
    try {
      final bytes = await _floorPlanBytes(data, plan);
      await WatermarkExporter.shareBytes(
        bytes,
        name:
            'floor-plan-${plan.label.replaceAll(RegExp(r"[^A-Za-z0-9]+"), "-").toLowerCase()}',
        text: data.displayAddress,
      );
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _exportingFloorPlan = false);
    }
  }

  Future<void> _saveFloorPlanToPhotos(
    PropertyListingWorkspace data,
    PropertyFloorPlan plan,
  ) async {
    if (_exportingFloorPlan) return;
    setState(() => _exportingFloorPlan = true);
    try {
      final bytes = await _floorPlanBytes(data, plan);
      final name = 'Kivilo-FloorPlan-${DateTime.now().microsecondsSinceEpoch}';
      await Gal.putImageBytes(bytes, name: name);
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(t.floorPlanSavedToPhotos)));
      }
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _exportingFloorPlan = false);
    }
  }

  // Build

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<PropertyListingWorkspace>(
      initialData: _loading.latest,
      stream: _loading.stream,
      builder: (context, snapshot) {
        final refusal =
            snapshot.hasError &&
            snapshot.error is ApiFailure &&
            const {401, 403, 404}.contains(
              (snapshot.error as ApiFailure).statusCode,
            );
        if (snapshot.hasData) {
          _lastData = snapshot.data!;
        }
        final data = snapshot.data ?? (refusal ? null : _lastData);
        if (snapshot.hasError && (data == null || refusal)) {
          return KiviloMessage(
            icon: Icons.cloud_off_outlined,
            title: 'Could not load listing settings',
            body: plainError(snapshot.error!),
            actionLabel: 'Try again',
            onAction: _refresh,
          );
        }
        if (data == null) {
          return const KiviloListSkeleton(rows: 4);
        }

        final listing = data.listing;
        final preflight = data.resolvedPreflight;
        final authorityBlocked =
            listing.published &&
            !listing.isClosed &&
            !preflight.authorityVerified;
        final portals = _resolvedPortalPlacements(data);
        final updateRequiredPortals = data.placements
            .where((p) => p.needsUpdate)
            .toList();
        final removalRequiredPortals = data.placements
            .where((p) => p.needsRemoval)
            .toList();
        final progress = _progressCounts(data, portals);

        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            controller: _scrollController,
            physics: const AlwaysScrollableScrollPhysics(),
            padding: kiviloScreenPadding,
            children: [
              // Closed State Banner
              if (listing.isClosed) ...[
                _ClosedStateBanner(
                  data: data,
                  reasonLabel: _closedReasonLabel(listing.closedReason!),
                  removalRequiredPlacements: removalRequiredPortals,
                  updatingPlacementKey: _updatingPlacementKey,
                  onOpenPortal: (p) => _openPortalTray(data, p),
                  onOpenExternal: _openExternal,
                  onConfirmRemoved: (p) => _confirmPortalRemoved(data, p),
                  onCopyTakedown: () {
                    final serverNotice = listing.withdrawalNoticeCopy?.trim();
                    final notice =
                        (serverNotice != null && serverNotice.isNotEmpty)
                        ? serverNotice
                        : (_lastWithdrawalNotice != null &&
                              _lastWithdrawalNotice!.trim().isNotEmpty)
                        ? _lastWithdrawalNotice!
                        : _defaultTakedownNotice(data);
                    unawaited(_copy(notice, 'Copied takedown notice'));
                  },
                  onStartNewCampaign: () => _startNewCampaign(data),
                ),
                const SizedBox(height: 16),
              ],

              // Phase 1: Readiness Header
              _Phase1ReadinessCard(
                data: data,
                preflight: preflight,
                authorityBlocked: authorityBlocked,
                formattedPrice: _formatAskingPrice(data),
                onEditDetails: () => _openEditDetailsDrawer(data),
                onPreview:
                    listing.published &&
                        !authorityBlocked &&
                        listing.publicUrl != null
                    ? () => _openExternal(listing.publicUrl!)
                    : null,
                onPrimaryAction: listing.isClosed
                    ? null
                    : listing.published && !authorityBlocked
                    ? _scrollToBlastQueue
                    : () => _openPreFlightDrawer(data),
              ),

              // Phase 3: 3-Wave Blast Queue (active when published & open)
              if (listing.published && !listing.isClosed) ...[
                if (authorityBlocked) ...[
                  const SizedBox(height: 16),
                  _AuthorityExpiredWarningCard(
                    onRenewAuthority: () => _openPreFlightDrawer(data),
                  ),
                ],
                const SizedBox(height: kiviloSectionGap),
                Container(
                  key: _blastQueueKey,
                  child: _BlastProgressHeader(
                    live: progress.live,
                    total: progress.total,
                  ),
                ),
                const SizedBox(height: 12),

                // Wave 1: WhatsApp & Instant Share
                _WaveSectionLabel(
                  wave: 'Wave 1',
                  title: 'WhatsApp & Instant Share',
                ),
                const SizedBox(height: 8),
                _Wave1InstantShareCard(
                  data: data,
                  busyFlyer: _busyFlyer,
                  disabled: authorityBlocked,
                  onOwnerLaunchProof: () => _shareOwnerLaunchProof(data),
                  onCoBrokeBento: () => _shareFlyerWithCaption(
                    data,
                    format: 'bento',
                    mode: 'neutral',
                    fileName: 'kivilo-bento-flyer.jpg',
                    caption: _cobrokeFactSheetCopy(data),
                    toast:
                        'Fact sheet copied. Paste it as your caption when sharing.',
                  ),
                  onWarmClient: () => _shareWarmClientWhatsApp(data),
                  onCopyNeutralCobroke: () {
                    final url =
                        listing.cobrokeUrl ??
                        _channelForKey(data, 'cobroke')?.trackedUrl ??
                        listing.publicUrl;
                    if (url != null) {
                      unawaited(_copy(url, 'Copied neutral co-broke link'));
                    }
                  },
                  onManageCobrokeCards: () => _openCobrokeGrantsDrawer(data),
                ),

                // Wave 2: Portals
                const SizedBox(height: 18),
                _WaveSectionLabel(wave: 'Wave 2', title: 'Portals'),
                const SizedBox(height: 8),
                _Wave2PortalsCard(
                  portals: portals,
                  disabled: authorityBlocked,
                  onTapPortal: (p) => _openPortalTray(data, p),
                ),

                // Wave 3: Flyers & Official Social Auto-Post
                const SizedBox(height: 18),
                _WaveSectionLabel(
                  wave: 'Wave 3',
                  title: 'Flyers & Official Social Auto-Post',
                ),
                const SizedBox(height: 8),
                _Wave3FlyersAndSocialCard(
                  data: data,
                  busyFlyer: _busyFlyer,
                  disabled: authorityBlocked,
                  postingSocialId: _postingSocialId,
                  withdrawingSocialKey: _withdrawingSocialKey,
                  updatingPlacementKey: _updatingPlacementKey,
                  onSharePdf: () => _shareFlyerWithCaption(
                    data,
                    format: 'pdf',
                    mode: 'neutral',
                    fileName: 'kivilo-cobroke-flyer.pdf',
                    caption: _cobrokeFactSheetCopy(data),
                    toast: 'Co-broke fact sheet copied alongside PDF.',
                  ),
                  onShareStory: () => _shareFlyerWithCaption(
                    data,
                    format: 'story',
                    mode: 'branded',
                    fileName: 'kivilo-story-card.jpg',
                    caption: _cobrokeFactSheetCopy(data),
                    toast: 'Caption copied. Paste it onto your story.',
                  ),
                  onShareBento: () => _shareFlyerWithCaption(
                    data,
                    format: 'bento',
                    mode: 'branded',
                    fileName: 'kivilo-bento-flyer.jpg',
                    caption: _cobrokeFactSheetCopy(data),
                    toast: 'Caption copied. Paste it when sharing.',
                  ),
                  onAutoPostSocial: (channel) => _autoPostSocial(data, channel),
                  onWithdrawSocial: (channel, placement) =>
                      _withdrawSocial(data, channel, placement),
                  onConfirmSocialRemoved: (placement) =>
                      _confirmPortalRemoved(data, placement),
                  onOpenUrl: _openExternal,
                  onManageSocialChannels: () =>
                      _openSocialChannelsDrawer(data),
                ),
              ],

              // Floor Plans (preserved from existing workspace)
              if (data.floorPlans.isNotEmpty || data.canEditFloorPlans) ...[
                const SizedBox(height: kiviloSectionGap),
                KiviloSectionHeading(
                  title: t.floorPlansTitle,
                  subtitle: data.floorPlans.isNotEmpty
                      ? t.floorPlanIncludedOnListing
                      : null,
                ),
                const SizedBox(height: kiviloHeadingGap),
                FloorPlanMapWidget(
                  propertyId: widget.propertyId,
                  floorPlans: data.floorPlans,
                  canEdit: data.canEditFloorPlans,
                  api: widget.api,
                  compactEmpty: true,
                  onFloorPlansChanged: (_) async {
                    await _refresh();
                  },
                ),
                for (final imagePlan in [
                  data.floorPlans.where((p) => !p.isPdf).firstOrNull,
                ])
                  if (imagePlan != null) ...[
                    const SizedBox(height: kiviloButtonGap),
                    KiviloButtonRow(
                      stackBelowWidth: 300,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _exportingFloorPlan
                              ? null
                              : () => _shareFloorPlan(data, imagePlan),
                          icon: const Icon(Icons.share_outlined, size: 18),
                          label: Text(
                            t.shareFloorPlan,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        OutlinedButton.icon(
                          onPressed: _exportingFloorPlan
                              ? null
                              : () => _saveFloorPlanToPhotos(data, imagePlan),
                          icon: const Icon(Icons.photo_outlined, size: 18),
                          label: Text(
                            t.saveFloorPlanToPhotos,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ],
              ],

              // Phase 4: Live Tracker & One-Tap Pull Down
              if (listing.slug != null || listing.published) ...[
                const SizedBox(height: kiviloSectionGap),
                _Phase4LiveTracker(
                  data: data,
                  updateRequiredPortals: updateRequiredPortals,
                  onTapUpdatePortal: (p) => _openPortalTray(data, p),
                  onSendOwnerUpdate: () => _shareOwnerUpdateWhatsApp(data),
                  onReplyEnquiry: (e) => _replyEnquiryWhatsApp(data, e),
                  onStopMarketing: listing.published && !listing.isClosed
                      ? () => _openStopMarketingDrawer(data)
                      : null,
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}

// =============================================================================
// Closed State Banner
// =============================================================================

class _ClosedStateBanner extends StatelessWidget {
  const _ClosedStateBanner({
    required this.data,
    required this.reasonLabel,
    required this.removalRequiredPlacements,
    required this.updatingPlacementKey,
    required this.onOpenPortal,
    required this.onOpenExternal,
    required this.onConfirmRemoved,
    required this.onCopyTakedown,
    required this.onStartNewCampaign,
  });

  final PropertyListingWorkspace data;
  final String reasonLabel;
  final List<ListingPlacement> removalRequiredPlacements;
  final String? updatingPlacementKey;
  final ValueChanged<ListingPlacement> onOpenPortal;
  final ValueChanged<String> onOpenExternal;
  final ValueChanged<ListingPlacement> onConfirmRemoved;
  final VoidCallback onCopyTakedown;
  final VoidCallback onStartNewCampaign;

  Future<void> _handleStartNewCampaign(BuildContext context) async {
    final pendingCount = removalRequiredPlacements.length;
    if (pendingCount == 0) {
      onStartNewCampaign();
      return;
    }
    final labels = removalRequiredPlacements.map((p) => p.label).join(', ');
    final proceed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(
          '$pendingCount unconfirmed external removal${pendingCount == 1 ? '' : 's'} remaining',
        ),
        content: Text(
          '$labels still need${pendingCount == 1 ? 's' : ''} removal confirmation. Unconfirmed portal and Instagram removals stay tracked until you confirm them removed.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: KiviloColors.actionPink,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Continue anyway'),
          ),
        ],
      ),
    );
    if (proceed == true) {
      onStartNewCampaign();
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final hasPortals = removalRequiredPlacements.any((p) => !p.isSocial);
    final hasSocial = removalRequiredPlacements.any((p) => p.isSocial);
    final removalHeading = hasPortals && hasSocial
        ? 'Remove external posts (${removalRequiredPlacements.length})'
        : hasSocial
        ? 'Remove on social channels (${removalRequiredPlacements.length})'
        : 'Remove on external portals (${removalRequiredPlacements.length})';
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kivilo.amberSoft,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.flag_outlined, size: 20, color: kivilo.amber),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Stopped marketing: $reasonLabel',
                      style: text.titleSmall?.copyWith(color: kivilo.amber),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      data.listing.closedAt != null
                          ? 'Kivilo links and co-broke cards are closed (${shortDate(data.listing.closedAt!)}).'
                          : 'Kivilo links and co-broke cards are closed.',
                      style: text.bodySmall?.copyWith(color: kivilo.ink),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (removalRequiredPlacements.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              removalHeading,
              style: text.labelLarge?.copyWith(
                color: kivilo.ink,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 8),
            for (final placement in removalRequiredPlacements) ...[
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: kivilo.surface,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(placement.label, style: text.titleSmall),
                    if (placement.isSocial &&
                        placement.note != null &&
                        placement.note!.trim().isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(placement.note!.trim(), style: text.bodySmall),
                    ],
                    const SizedBox(height: 8),
                    KiviloButtonRow(
                      spacing: 8,
                      children: [
                        if (placement.isSocial) ...[
                          if (placement.externalUrl != null &&
                              placement.externalUrl!.trim().isNotEmpty)
                            OutlinedButton.icon(
                              onPressed: () =>
                                  onOpenExternal(placement.externalUrl!.trim()),
                              icon: const Icon(Icons.open_in_new, size: 16),
                              label: const Text(
                                'Open post',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ] else
                          OutlinedButton.icon(
                            onPressed: () => onOpenPortal(placement),
                            icon: const Icon(Icons.open_in_new, size: 16),
                            label: const Text(
                              'Open portal',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        OutlinedButton.icon(
                          onPressed:
                              updatingPlacementKey == placement.channelKey
                              ? null
                              : () => onConfirmRemoved(placement),
                          icon: const Icon(
                            Icons.check_circle_outline,
                            size: 16,
                          ),
                          label: const Text(
                            'Confirm removed',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
            OutlinedButton.icon(
              onPressed: onCopyTakedown,
              icon: const KiviloCopyIcon(size: 16),
              label: const Text('Copy takedown notice'),
            ),
            const SizedBox(height: 10),
            Text(
              '${removalRequiredPlacements.length} unconfirmed external removal${removalRequiredPlacements.length == 1 ? '' : 's'} remaining. Unconfirmed portal and Instagram removals stay tracked until confirmed removed.',
              style: text.bodySmall?.copyWith(
                color: kivilo.ink,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
          const SizedBox(height: 10),
          OutlinedButton(
            onPressed: () => unawaited(_handleStartNewCampaign(context)),
            child: const Text('Start new campaign'),
          ),
        ],
      ),
    );
  }
}

class _AuthorityExpiredWarningCard extends StatelessWidget {
  const _AuthorityExpiredWarningCard({required this.onRenewAuthority});

  final VoidCallback onRenewAuthority;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kivilo.amberSoft,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.warning_amber_outlined,
                size: 20,
                color: kivilo.amber,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Owner authority expired or missing. Renew authority before sharing or reposting.',
                  style: text.titleSmall?.copyWith(color: kivilo.amber),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: KiviloColors.actionPink,
              foregroundColor: Colors.white,
            ),
            onPressed: onRenewAuthority,
            child: const Text('Renew authority'),
          ),
        ],
      ),
    );
  }
}

// =============================================================================
// Phase 1: Readiness Header Card
// =============================================================================

class _Phase1ReadinessCard extends StatelessWidget {
  const _Phase1ReadinessCard({
    required this.data,
    required this.preflight,
    required this.formattedPrice,
    required this.onEditDetails,
    required this.onPreview,
    required this.onPrimaryAction,
    this.authorityBlocked = false,
  });

  final PropertyListingWorkspace data;
  final ListingPreflight preflight;
  final String formattedPrice;
  final VoidCallback onEditDetails;
  final VoidCallback? onPreview;
  final VoidCallback? onPrimaryAction;
  final bool authorityBlocked;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final listing = data.listing;
    final heroUrl =
        data.showcasePhotos.firstOrNull?.url ??
        data.portalPhotos.firstOrNull?.url;

    final statusTuple = listing.isClosed
        ? ('Closed', kivilo.amberSoft, kivilo.amber)
        : authorityBlocked
        ? ('Authority expired', kivilo.amberSoft, kivilo.amber)
        : listing.published
        ? ('Live', kivilo.greenSoft, kivilo.green)
        : ('Ready', kivilo.surfaceRaised, kivilo.inkSecondary);

    final specParts = <String>[
      if (listing.bedrooms != null) '${listing.bedrooms} bed',
      if (listing.bathrooms != null) '${listing.bathrooms} bath',
      if (listing.areaSqft != null)
        '${_ListingBlastSectionState._formatThousands(listing.areaSqft!)} sqft',
      if (listing.floorLevel != null && listing.floorLevel!.isNotEmpty)
        _ListingBlastSectionState._floorLevelLabel(listing.floorLevel!),
    ];

    final headlinePreview = (listing.portalHeadline?.trim().isNotEmpty == true)
        ? listing.portalHeadline!.trim()
        : listing.title.trim();

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kivilo.surface,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  width: 56,
                  height: 56,
                  color: kivilo.surfaceRaised,
                  alignment: Alignment.center,
                  child: heroUrl != null && heroUrl.startsWith('http')
                      ? Image.network(
                          heroUrl,
                          width: 56,
                          height: 56,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => Icon(
                            Icons.home_outlined,
                            color: kivilo.inkSecondary,
                          ),
                        )
                      : Icon(Icons.home_outlined, color: kivilo.inkSecondary),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: statusTuple.$2,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            statusTuple.$1,
                            style: text.labelSmall?.copyWith(
                              color: statusTuple.$3,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        Text(
                          listing.listingType == 'SALE'
                              ? 'For Sale'
                              : 'For Rent',
                          style: text.labelSmall?.copyWith(
                            color: kivilo.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      data.displayAddress,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: text.titleMedium,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 12,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                formattedPrice,
                style: text.titleLarge?.copyWith(
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              if (specParts.isNotEmpty)
                Text(
                  specParts.join(', '),
                  style: text.bodySmall?.copyWith(
                    color: kivilo.inkSecondary,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 10,
            runSpacing: 6,
            children: [
              _ReadinessCountPill(
                icon: Icons.photo_outlined,
                label:
                    '${preflight.portalOriginalsCount} clean portal original${preflight.portalOriginalsCount == 1 ? '' : 's'}',
              ),
              if (preflight.stagedPhotosCount > 0)
                _ReadinessCountPill(
                  icon: Icons.image_outlined,
                  label: '${preflight.stagedPhotosCount} staged',
                ),
            ],
          ),
          if (headlinePreview.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              headlinePreview,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: text.bodyMedium?.copyWith(color: kivilo.inkSecondary),
            ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              TextButton.icon(
                style: TextButton.styleFrom(
                  minimumSize: const Size(0, 44),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                onPressed: onEditDetails,
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: const Text('Edit details'),
              ),
              if (onPreview != null)
                TextButton.icon(
                  style: kiviloTertiaryStyle(context).copyWith(
                    minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
                    padding: const WidgetStatePropertyAll(
                      EdgeInsets.symmetric(horizontal: 12),
                    ),
                  ),
                  onPressed: onPreview,
                  icon: const Icon(Icons.visibility_outlined, size: 16),
                  label: Text(t.listingPreview),
                ),
            ],
          ),
          if (onPrimaryAction != null) ...[
            const SizedBox(height: 12),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: KiviloColors.actionPink,
                foregroundColor: Colors.white,
              ),
              onPressed: onPrimaryAction,
              child: Text(
                authorityBlocked
                    ? 'Renew authority in Pre-Flight'
                    : listing.published
                    ? 'Open Blast Queue'
                    : 'Prepare Marketing Blast',
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _ReadinessCountPill extends StatelessWidget {
  const _ReadinessCountPill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: kivilo.inkSecondary),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: text.labelSmall?.copyWith(
                color: kivilo.ink,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// =============================================================================
// Phase 3: Progress Header & 3 Waves
// =============================================================================

class _BlastProgressHeader extends StatelessWidget {
  const _BlastProgressHeader({required this.live, required this.total});

  final int live;
  final int total;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final ratio = total <= 0 ? 0.0 : (live / total).clamp(0.0, 1.0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Text('Blast Queue', style: text.titleLarge)),
            Text(
              '$live of $total live',
              style: text.labelLarge?.copyWith(
                color: live >= total ? kivilo.green : kivilo.inkSecondary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(
            value: ratio,
            minHeight: 6,
            backgroundColor: kivilo.surface,
            valueColor: AlwaysStoppedAnimation<Color>(
              live >= total ? kivilo.green : KiviloColors.actionPink,
            ),
          ),
        ),
      ],
    );
  }
}

class _WaveSectionLabel extends StatelessWidget {
  const _WaveSectionLabel({required this.wave, required this.title});

  final String wave;
  final String title;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Row(
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: kivilo.surface,
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            wave,
            style: text.labelSmall?.copyWith(
              color: kivilo.accent,
              fontWeight: FontWeight.w700,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(child: Text(title, style: text.titleMedium)),
      ],
    );
  }
}

class _Wave1InstantShareCard extends StatelessWidget {
  const _Wave1InstantShareCard({
    required this.data,
    required this.busyFlyer,
    required this.onOwnerLaunchProof,
    required this.onCoBrokeBento,
    required this.onWarmClient,
    required this.onCopyNeutralCobroke,
    required this.onManageCobrokeCards,
    this.disabled = false,
  });

  final PropertyListingWorkspace data;
  final bool busyFlyer;
  final bool disabled;
  final VoidCallback onOwnerLaunchProof;
  final VoidCallback onCoBrokeBento;
  final VoidCallback onWarmClient;
  final VoidCallback onCopyNeutralCobroke;
  final VoidCallback onManageCobrokeCards;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final activeGrants = data.cobrokeGrants.where((g) => g.isActive).length;
    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
          _ActionListTile(
            icon: KiviloWhatsAppIcon(size: 18, color: kivilo.green),
            title: 'Owner Launch Proof',
            subtitle: 'Send live listing preview to the landlord on WhatsApp.',
            onTap: disabled ? null : onOwnerLaunchProof,
          ),
          const Divider(height: 1),
          _ActionListTile(
            icon: Icon(Icons.share_outlined, size: 18, color: kivilo.ink),
            title: 'Co-Broke Bento Flyer + Fact Sheet',
            subtitle: busyFlyer
                ? 'Preparing 4:5 flyer and copying fact sheet...'
                : 'Downloads 4:5 flyer, copies CEA fact sheet, opens share sheet.',
            onTap: (busyFlyer || disabled) ? null : onCoBrokeBento,
          ),
          const Divider(height: 1),
          _ActionListTile(
            icon: KiviloWhatsAppIcon(size: 18, color: kivilo.green),
            title: 'Warm / Opt-In Client',
            subtitle: 'Send only to opted-in clients (PDPA / DNC).',
            onTap: disabled ? null : onWarmClient,
          ),
          const Divider(height: 1),
          const SizedBox(height: 10),
          KiviloButtonRow(
            spacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: disabled ? null : onCopyNeutralCobroke,
                icon: const KiviloCopyIcon(size: 16),
                label: const Text(
                  'Neutral Co-Broke Link',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              OutlinedButton.icon(
                onPressed: disabled ? null : onManageCobrokeCards,
                icon: const Icon(Icons.handshake_outlined, size: 16),
                label: Text(
                  activeGrants > 0
                      ? 'Co-Broke Cards ($activeGrants)'
                      : 'Authorised Co-Broke Card',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ],
          ),
          if (activeGrants > 0) ...[
            const SizedBox(height: 6),
            Text(
              '$activeGrants active authorised partner link${activeGrants == 1 ? '' : 's'}',
              style: text.labelSmall?.copyWith(
                color: kivilo.inkSecondary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ],
      ),
      ),
    );
  }
}

class _Wave2PortalsCard extends StatelessWidget {
  const _Wave2PortalsCard({
    required this.portals,
    required this.onTapPortal,
    this.disabled = false,
  });

  final List<ListingPlacement> portals;
  final ValueChanged<ListingPlacement> onTapPortal;
  final bool disabled;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < portals.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
            Builder(
              builder: (context) {
                final rowDisabled = disabled && !portals[i].needsRemoval;
                return Opacity(
                  opacity: rowDisabled ? 0.5 : 1.0,
                  child: InkWell(
                    onTap: rowDisabled ? null : () => onTapPortal(portals[i]),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 58),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    portals[i].label,
                                    style: text.titleSmall,
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    portals[i].needsRemoval
                                        ? 'Previous post still needs removal confirmation'
                                        : portals[i].isLive
                                        ? 'Tap to view link or refresh copy'
                                        : portals[i].needsUpdate
                                        ? 'Price or details changed, tap to refresh'
                                        : 'Tap for album export, clean copy & portal link',
                                    style: text.bodySmall,
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            _StatusChip(status: portals[i].status),
                            const SizedBox(width: 4),
                            Icon(
                              Icons.chevron_right,
                              size: 20,
                              color: kivilo.inkSubtle,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ],
        ],
      ),
    );
  }
}

class _Wave3FlyersAndSocialCard extends StatelessWidget {
  const _Wave3FlyersAndSocialCard({
    required this.data,
    required this.busyFlyer,
    required this.postingSocialId,
    required this.withdrawingSocialKey,
    required this.updatingPlacementKey,
    required this.onSharePdf,
    required this.onShareStory,
    required this.onShareBento,
    required this.onAutoPostSocial,
    required this.onWithdrawSocial,
    required this.onConfirmSocialRemoved,
    required this.onOpenUrl,
    required this.onManageSocialChannels,
    this.disabled = false,
  });

  final PropertyListingWorkspace data;
  final bool busyFlyer;
  final bool disabled;
  final String? postingSocialId;
  final String? withdrawingSocialKey;
  final String? updatingPlacementKey;
  final VoidCallback onSharePdf;
  final VoidCallback onShareStory;
  final VoidCallback onShareBento;
  final ValueChanged<SocialChannelItem> onAutoPostSocial;
  final void Function(SocialChannelItem, ListingPlacement) onWithdrawSocial;
  final ValueChanged<ListingPlacement> onConfirmSocialRemoved;
  final ValueChanged<String> onOpenUrl;
  final VoidCallback onManageSocialChannels;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final enabledChannels = data.socialChannels
        .where((c) => c.enabled)
        .toList();
    final placementsByKey = <String, ListingPlacement>{
      for (final p in data.placements) p.channelKey: p,
    };

    return Material(
      color: kivilo.surface,
      borderRadius: BorderRadius.circular(20),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _ActionListTile(
              icon: Icon(
                Icons.description_outlined,
                size: 18,
                color: kivilo.ink,
              ),
              title: 'Share A4 Co-Broke PDF',
              subtitle: 'Print-ready fact sheet with statutory particulars.',
              onTap: (busyFlyer || disabled) ? null : onSharePdf,
            ),
            const Divider(height: 1),
            _ActionListTile(
              icon: Icon(Icons.photo_outlined, size: 18, color: kivilo.ink),
              title: 'Share 9:16 Story Card',
              subtitle: 'Vertical card for Instagram, WhatsApp, and TikTok.',
              onTap: (busyFlyer || disabled) ? null : onShareStory,
            ),
            const Divider(height: 1),
            _ActionListTile(
              icon: Icon(Icons.image_outlined, size: 18, color: kivilo.ink),
              title: 'Share 4:5 Bento Flyer',
              subtitle: 'Feed-ready grid card with copied caption.',
              onTap: (busyFlyer || disabled) ? null : onShareBento,
            ),
            const Divider(height: 1),
            const SizedBox(height: 12),
            Text('Official social auto-post', style: text.titleSmall),
            const SizedBox(height: 4),
            Text(
              'Publish directly to your own Telegram channel, Facebook Page, or Instagram Business account.',
              style: text.bodySmall,
            ),
            if (enabledChannels.isNotEmpty) ...[
              const SizedBox(height: 10),
              for (final channel in enabledChannels) ...[
                Builder(
                  builder: (context) {
                    final placement =
                        placementsByKey[channel.placementChannelKey];
                    final isLive = placement != null && placement.isLive;
                    final needsRemoval =
                        placement != null && placement.needsRemoval;
                    final postUrl = placement?.externalUrl?.trim();
                    final hasPostUrl = postUrl != null && postUrl.isNotEmpty;
                    final isWithdrawing =
                        placement != null &&
                        withdrawingSocialKey == placement.channelKey;
                    final isConfirmingRemoved =
                        placement != null &&
                        updatingPlacementKey == placement.channelKey;

                    return Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: kivilo.surfaceRaised,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: LayoutBuilder(
                        builder: (context, constraints) {
                          final compact =
                              constraints.maxWidth < 280 ||
                              MediaQuery.textScalerOf(context).scale(1) >= 1.3;
                          final info = Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                spacing: 8,
                                runSpacing: 4,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Text(
                                    channel.displayName,
                                    style: text.titleSmall,
                                  ),
                                  if (isLive || needsRemoval)
                                    _StatusChip(status: placement.status),
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text(
                                channel.providerLabel,
                                style: text.bodySmall,
                              ),
                              if (needsRemoval &&
                                  placement.note != null &&
                                  placement.note!.trim().isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(
                                  placement.note!.trim(),
                                  style: text.bodySmall,
                                ),
                              ],
                            ],
                          );

                          if (isLive) {
                            return Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                info,
                                const SizedBox(height: 8),
                                KiviloButtonRow(
                                  spacing: 8,
                                  children: [
                                    if (hasPostUrl)
                                      OutlinedButton.icon(
                                        onPressed: () => onOpenUrl(postUrl),
                                        icon: const Icon(
                                          Icons.open_in_new,
                                          size: 16,
                                        ),
                                        label: const Text(
                                          'Open post',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    OutlinedButton(
                                      style: kiviloDangerOutlinedStyle(context),
                                      onPressed: isWithdrawing
                                          ? null
                                          : () => onWithdrawSocial(
                                              channel,
                                              placement,
                                            ),
                                      child: Text(
                                        isWithdrawing
                                            ? 'Withdrawing...'
                                            : 'Withdraw',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            );
                          }

                          if (needsRemoval) {
                            return Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                info,
                                const SizedBox(height: 8),
                                KiviloButtonRow(
                                  spacing: 8,
                                  children: [
                                    if (hasPostUrl)
                                      OutlinedButton.icon(
                                        onPressed: () => onOpenUrl(postUrl),
                                        icon: const Icon(
                                          Icons.open_in_new,
                                          size: 16,
                                        ),
                                        label: const Text(
                                          'Open post',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    OutlinedButton.icon(
                                      onPressed: isConfirmingRemoved
                                          ? null
                                          : () => onConfirmSocialRemoved(
                                              placement,
                                            ),
                                      icon: const Icon(
                                        Icons.check_circle_outline,
                                        size: 16,
                                      ),
                                      label: const Text(
                                        'Confirm removed',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            );
                          }

                          final button = OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(0, 44),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                              ),
                            ),
                            onPressed:
                                (disabled || postingSocialId == channel.id)
                                ? null
                                : () => onAutoPostSocial(channel),
                            child: Text(
                              postingSocialId == channel.id
                                  ? 'Posting...'
                                  : 'Auto-Post',
                            ),
                          );
                          if (compact) {
                            return Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                info,
                                const SizedBox(height: 8),
                                button,
                              ],
                            );
                          }
                          return Row(
                            children: [
                              Expanded(child: info),
                              const SizedBox(width: 8),
                              button,
                            ],
                          );
                        },
                      ),
                    );
                  },
                ),
              ],
            ],
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: onManageSocialChannels,
              icon: const Icon(Icons.add, size: 18),
              label: const Text(
                'Connect Telegram / Social Channel',
                softWrap: true,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActionListTile extends StatelessWidget {
  const _ActionListTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final Widget icon;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Opacity(
      opacity: onTap == null ? 0.5 : 1.0,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 54),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
            child: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: kivilo.surfaceRaised,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: icon,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: text.titleSmall),
                      const SizedBox(height: 2),
                      Text(subtitle, style: text.bodySmall),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Icon(Icons.chevron_right, size: 18, color: kivilo.inkSubtle),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final (label, bg, fg) = switch (status) {
      'LIVE' => ('Live', kivilo.greenSoft, kivilo.green),
      'OPENED' => ('Opened', kivilo.surfaceRaised, kivilo.ink),
      'UPDATE_REQUIRED' => ('Update', kivilo.amberSoft, kivilo.amber),
      'REMOVAL_REQUIRED' => ('Remove', kivilo.redSoft, kivilo.red),
      'REMOVED' => ('Removed', kivilo.surfaceRaised, kivilo.inkSecondary),
      _ => ('Ready', kivilo.surfaceRaised, kivilo.inkSecondary),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style: text.labelSmall?.copyWith(
          color: fg,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

// =============================================================================
// Phase 4: Live Tracker & One-Tap Pull Down
// =============================================================================

class _Phase4LiveTracker extends StatelessWidget {
  const _Phase4LiveTracker({
    required this.data,
    required this.updateRequiredPortals,
    required this.onTapUpdatePortal,
    required this.onSendOwnerUpdate,
    required this.onReplyEnquiry,
    required this.onStopMarketing,
  });

  final PropertyListingWorkspace data;
  final List<ListingPlacement> updateRequiredPortals;
  final ValueChanged<ListingPlacement> onTapUpdatePortal;
  final VoidCallback onSendOwnerUpdate;
  final ValueChanged<ListingEnquiryItem> onReplyEnquiry;
  final VoidCallback? onStopMarketing;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final stats = data.analytics;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (updateRequiredPortals.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: kivilo.amberSoft,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.warning_amber_outlined,
                      size: 18,
                      color: kivilo.amber,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Price or listing details changed. Refresh ${updateRequiredPortals.length} portal${updateRequiredPortals.length == 1 ? '' : 's'} so every channel matches.',
                        style: text.bodySmall?.copyWith(
                          color: kivilo.amber,
                          fontWeight: FontWeight.w600,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final portal in updateRequiredPortals)
                      ActionChip(
                        label: Text('Refresh ${portal.label}'),
                        onPressed: () => onTapUpdatePortal(portal),
                      ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
        ],
        KiviloSectionHeading(title: t.listingAnalyticsHeading),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, constraints) {
            const spacing = 8.0;
            final columns = constraints.maxWidth >= 240 ? 2 : 1;
            final tileWidth =
                (constraints.maxWidth - spacing * (columns - 1)) / columns;
            final boxes = [
              _StatBox(
                label: t.listingStatViews,
                value: '${stats.totalViews}',
                sub: t.listingStatUniqueCount(stats.uniqueVisitors),
              ),
              _StatBox(
                label: t.listingStatEnquiries,
                value: '${stats.enquiriesCount}',
                highlight: true,
              ),
              _StatBox(
                label: t.listingStatWhatsappCalls,
                value: '${stats.whatsappClicks + stats.callClicks}',
              ),
              _StatBox(
                label: t.listingStatPhotoClicks,
                value: '${stats.photoClicks}',
              ),
            ];
            return Wrap(
              spacing: spacing,
              runSpacing: spacing,
              children: [
                for (final box in boxes) SizedBox(width: tileWidth, child: box),
              ],
            );
          },
        ),
        if (stats.bySource.isNotEmpty) ...[
          const SizedBox(height: 10),
          Material(
            color: kivilo.surface,
            borderRadius: BorderRadius.circular(18),
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                for (var i = 0; i < stats.bySource.length; i++) ...[
                  if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                  ListTile(
                    dense: true,
                    title: Text(stats.bySource[i].label),
                    subtitle: Text(
                      '${stats.bySource[i].views} views, ${stats.bySource[i].uniqueVisitors} unique, ${stats.bySource[i].whatsappClicks + stats.bySource[i].callClicks} taps',
                      style: text.bodySmall?.copyWith(
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                    trailing: Text(
                      '${stats.bySource[i].enquiries} leads',
                      style: text.labelMedium?.copyWith(
                        color: kivilo.accent,
                        fontWeight: FontWeight.w700,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: onSendOwnerUpdate,
          icon: const KiviloWhatsAppIcon(size: 16),
          label: const Text('Send Owner Update'),
        ),
        if (data.enquiries.isNotEmpty) ...[
          const SizedBox(height: 18),
          const KiviloSectionHeading(title: 'Recent enquiries'),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(
              color: kivilo.surface,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              children: [
                for (var i = 0; i < data.enquiries.length; i++) ...[
                  if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                  Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          '${data.enquiries[i].name}, ${data.enquiries[i].contact}',
                          style: text.titleSmall,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          [
                            'via ${data.enquiries[i].sourceLabel}',
                            if (data.enquiries[i].message != null &&
                                data.enquiries[i].message!.trim().isNotEmpty)
                              data.enquiries[i].message!.trim(),
                          ].join('\n'),
                          style: text.bodySmall,
                        ),
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size(0, 44),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                              ),
                            ),
                            onPressed: () => onReplyEnquiry(data.enquiries[i]),
                            icon: const KiviloWhatsAppIcon(size: 16),
                            label: const Text('Reply on WhatsApp'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
        if (onStopMarketing != null) ...[
          const SizedBox(height: 20),
          OutlinedButton.icon(
            style: kiviloDangerOutlinedStyle(context),
            onPressed: onStopMarketing,
            icon: const Icon(Icons.do_not_disturb_on_outlined, size: 18),
            label: const Text('Stop Marketing (Pull Down)'),
          ),
        ],
      ],
    );
  }
}

// =============================================================================
// Phase 2 Drawer: 20-Second Pre-Flight Check
// =============================================================================

class _PreFlightCheckDrawer extends StatefulWidget {
  const _PreFlightCheckDrawer({
    required this.api,
    required this.workspace,
    this.reopenClosed = false,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final bool reopenClosed;

  @override
  State<_PreFlightCheckDrawer> createState() => _PreFlightCheckDrawerState();
}

class _PreFlightCheckDrawerState extends State<_PreFlightCheckDrawer> {
  static const _identityFieldKeys = {
    'agentName',
    'agentCea',
    'whatsappNumber',
    'agencyName',
    'agencyLicence',
    'agencyPhone',
    'agencyAddress',
  };
  static const _authorityFieldKeys = {
    'authority',
    'authorityConfirmedAt',
    'authorityFormCode',
  };

  late final TextEditingController _agentName = TextEditingController(
    text: widget.workspace.listing.agentName ?? '',
  );
  late final TextEditingController _agentCea = TextEditingController(
    text: widget.workspace.listing.agentCea ?? '',
  );
  late final TextEditingController _whatsappNumber = TextEditingController(
    text: widget.workspace.listing.whatsappNumber ?? '',
  );
  late final TextEditingController _agencyName = TextEditingController(
    text: widget.workspace.listing.agencyName ?? '',
  );
  late final TextEditingController _agencyLicence = TextEditingController(
    text: widget.workspace.listing.agencyLicence ?? '',
  );
  late final TextEditingController _agencyPhone = TextEditingController(
    text: widget.workspace.listing.agencyPhone ?? '',
  );
  late final TextEditingController _agencyAddress = TextEditingController(
    text: widget.workspace.listing.agencyAddress ?? '',
  );
  late bool _confirmedExternalAuthority =
      widget.workspace.resolvedPreflight.authorityVerified;
  bool _publishing = false;
  String? _error;

  @override
  void dispose() {
    _agentName.dispose();
    _agentCea.dispose();
    _whatsappNumber.dispose();
    _agencyName.dispose();
    _agencyLicence.dispose();
    _agencyPhone.dispose();
    _agencyAddress.dispose();
    super.dispose();
  }

  String _fieldText(String field) => switch (field) {
    'agentName' => _agentName.text.trim(),
    'agentCea' => _agentCea.text.trim(),
    'whatsappNumber' => _whatsappNumber.text.trim(),
    'agencyName' => _agencyName.text.trim(),
    'agencyLicence' => _agencyLicence.text.trim(),
    'agencyPhone' => _agencyPhone.text.trim(),
    'agencyAddress' => _agencyAddress.text.trim(),
    _ => '',
  };

  Set<String> _requiredIdentityFields(ListingPreflight preflight) {
    final l = widget.workspace.listing;
    final isMy = widget.workspace.country == 'MY';
    return {
      ...preflight.missingIdentityFields,
      if ((l.agentName ?? '').trim().isEmpty) 'agentName',
      if ((l.agentCea ?? '').trim().isEmpty) 'agentCea',
      if ((l.whatsappNumber ?? '').trim().isEmpty) 'whatsappNumber',
      if ((l.agencyName ?? '').trim().isEmpty) 'agencyName',
      if ((l.agencyLicence ?? '').trim().isEmpty) 'agencyLicence',
      if (isMy && (l.agencyPhone ?? '').trim().isEmpty) 'agencyPhone',
    };
  }

  List<String> _stillMissingIdentityFields(ListingPreflight preflight) {
    final required = _requiredIdentityFields(preflight);
    const ordered = [
      'agentName',
      'agentCea',
      'whatsappNumber',
      'agencyName',
      'agencyLicence',
      'agencyPhone',
      'agencyAddress',
    ];
    return [
      for (final f in ordered)
        if (required.contains(f) && _fieldText(f).isEmpty) f,
      for (final f in required)
        if (!_identityFieldKeys.contains(f)) f,
    ];
  }

  Future<void> _publish() async {
    if (_publishing) return;
    final preflight = widget.workspace.resolvedPreflight;
    final l = widget.workspace.listing;
    final stillMissing = _stillMissingIdentityFields(preflight);
    if (stillMissing.isNotEmpty) {
      final labels = stillMissing
          .map(
            (f) => _ListingBlastSectionState._missingFieldLabel(
              f,
              country: widget.workspace.country,
            ),
          )
          .join(', ');
      setState(() => _error = 'Add $labels before publishing.');
      return;
    }
    if (!preflight.authorityVerified && !_confirmedExternalAuthority) {
      setState(
        () => _error =
            'Confirm that you hold signed owner authority to market this unit.',
      );
      return;
    }

    setState(() {
      _publishing = true;
      _error = null;
    });
    try {
      final saved = await widget.api.upsertPropertyListing(
        widget.workspace.propertyId,
        published: true,
        reopenClosed: widget.reopenClosed ? true : null,
        listingType: l.listingType,
        title: l.title.trim().isEmpty
            ? widget.workspace.displayAddress
            : l.title.trim(),
        askingPrice: l.askingPrice,
        bedrooms: l.bedrooms,
        bathrooms: l.bathrooms,
        areaSqft: l.areaSqft,
        furnishing: l.furnishing,
        availableFrom: l.availableFrom,
        description: l.description,
        whatsappNumber: _whatsappNumber.text.trim().isEmpty
            ? l.whatsappNumber
            : _whatsappNumber.text.trim(),
        agentName: _agentName.text.trim().isEmpty
            ? l.agentName
            : _agentName.text.trim(),
        agentCea: _agentCea.text.trim().isEmpty
            ? l.agentCea
            : _agentCea.text.trim(),
        agencyName: _agencyName.text.trim().isEmpty
            ? l.agencyName
            : _agencyName.text.trim(),
        agencyLicence: _agencyLicence.text.trim().isEmpty
            ? l.agencyLicence
            : _agencyLicence.text.trim(),
        agencyPhone: _agencyPhone.text.trim().isEmpty
            ? l.agencyPhone
            : _agencyPhone.text.trim(),
        agencyAddress: _agencyAddress.text.trim().isEmpty
            ? l.agencyAddress
            : _agencyAddress.text.trim(),
        floorLevel: l.floorLevel,
        hideUnitNumber: l.hideUnitNumber,
        confirmExternalAuthority:
            !preflight.authorityVerified && _confirmedExternalAuthority
            ? true
            : null,
        allowStagedOnPortals: l.allowStagedOnPortals,
      );
      if (!mounted) return;
      Navigator.of(context).pop(saved);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final preflight = widget.workspace.resolvedPreflight;
    final l = widget.workspace.listing;
    final isMy = widget.workspace.country == 'MY';
    final requiredIdentity = _requiredIdentityFields(preflight);
    final stillMissing = _stillMissingIdentityFields(preflight);
    final missingAgentName = requiredIdentity.contains('agentName');
    final missingCea = requiredIdentity.contains('agentCea');
    final missingWhatsapp = requiredIdentity.contains('whatsappNumber');
    final missingAgency = requiredIdentity.contains('agencyName');
    final missingLicence = requiredIdentity.contains('agencyLicence');
    final missingAgencyPhone = requiredIdentity.contains('agencyPhone');
    final missingAgencyAddress = requiredIdentity.contains('agencyAddress');
    final hasAnyInlineIdentityInput =
        missingAgentName ||
        missingCea ||
        missingWhatsapp ||
        missingAgency ||
        missingLicence ||
        missingAgencyPhone ||
        missingAgencyAddress;
    final identityOk = stillMissing.isEmpty;
    final authorityOk =
        preflight.authorityVerified || _confirmedExternalAuthority;

    bool isHandledInIdentityOrAuthority(ListingPreflightIssue issue) {
      if (_identityFieldKeys.contains(issue.field) && issue.isBlock) {
        return true;
      }
      if (issue.field == 'identity' && issue.isBlock) {
        return true;
      }
      if (_authorityFieldKeys.contains(issue.field)) {
        return true;
      }
      return false;
    }

    final nonIdentityBlockers = preflight.issues
        .where(
          (i) =>
              i.isBlock &&
              !(_identityFieldKeys.contains(i.field) &&
                  _fieldText(i.field).isNotEmpty) &&
              !(i.field == 'identity' && identityOk) &&
              !(_authorityFieldKeys.contains(i.field) && authorityOk),
        )
        .toList();
    final visibleCopyIssues = preflight.issues
        .where((i) => !isHandledInIdentityOrAuthority(i))
        .toList();
    final copyHasBlocker = visibleCopyIssues.any((i) => i.isBlock);
    final canPublish =
        !_publishing &&
        nonIdentityBlockers.isEmpty &&
        identityOk &&
        authorityOk;

    return KiviloDrawer(
      title: const Text('Pre-Flight Check'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            '20-second check before publishing your listing and opening the Blast Queue.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          const SizedBox(height: 12),

          // Check 1: CEA / BOVAEP Identity
          _PreflightRowCard(
            passed: identityOk,
            title: isMy ? 'BOVAEP Identity' : 'CEA Identity',
            subtitle: identityOk
                ? 'Agent and agency particulars are ready for public ads.'
                : 'Add ${stillMissing.map((f) => _ListingBlastSectionState._missingFieldLabel(f, country: widget.workspace.country)).join(', ')}.',
            child: hasAnyInlineIdentityInput
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (missingAgentName) ...[
                        const SizedBox(height: 10),
                        TextField(
                          controller: _agentName,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(
                            labelText: 'Agent name',
                          ),
                        ),
                      ],
                      if (missingCea) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: _agentCea,
                          onChanged: (_) => setState(() {}),
                          decoration: InputDecoration(
                            labelText: isMy
                                ? 'REN / PEA registration'
                                : 'CEA registration',
                          ),
                        ),
                      ],
                      if (missingWhatsapp) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: _whatsappNumber,
                          keyboardType: TextInputType.phone,
                          onChanged: (_) => setState(() {}),
                          decoration: InputDecoration(
                            labelText: 'WhatsApp / contact number',
                            hintText: isMy ? '+60 12 345 6789' : '+65 9123 4567',
                          ),
                        ),
                      ],
                      if (missingAgency) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: _agencyName,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(
                            labelText: 'Agency name',
                          ),
                        ),
                      ],
                      if (missingLicence) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: _agencyLicence,
                          onChanged: (_) => setState(() {}),
                          decoration: InputDecoration(
                            labelText: isMy
                                ? 'Agency firm licence (e.g. E(1)1234)'
                                : 'Agency licence (e.g. L3008022J)',
                          ),
                        ),
                      ],
                      if (missingAgencyPhone) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: _agencyPhone,
                          keyboardType: TextInputType.phone,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(
                            labelText: 'Agency office phone',
                            hintText: '+60 3 2123 4567',
                          ),
                        ),
                      ],
                      if (missingAgencyAddress) ...[
                        const SizedBox(height: 8),
                        TextField(
                          controller: _agencyAddress,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(
                            labelText: 'Firm office address (MY MEAS 6.2.7)',
                          ),
                        ),
                      ],
                    ],
                  )
                : null,
          ),
          const SizedBox(height: 10),

          // Check 2: Authority to Market
          _PreflightRowCard(
            passed: authorityOk,
            title: 'Authority to Market',
            subtitle: preflight.authorityVerified
                ? _ListingBlastSectionState._authorityLabel(
                    preflight.authoritySource,
                  )
                : 'Confirm you hold written owner permission to advertise this unit.',
            child: preflight.authorityVerified
                ? null
                : Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: CheckboxListTile(
                      value: _confirmedExternalAuthority,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      activeColor: KiviloColors.actionPink,
                      title: Text(
                        'I hold signed owner authority',
                        style: text.bodyMedium?.copyWith(
                          color: kivilo.ink,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      onChanged: (v) => setState(
                        () => _confirmedExternalAuthority = v == true,
                      ),
                    ),
                  ),
          ),
          const SizedBox(height: 10),

          // Check 3: Clean Portal Originals
          _PreflightRowCard(
            passed: true,
            title: 'Clean Portal Originals',
            subtitle: l.allowStagedOnPortals
                ? '${preflight.portalOriginalsCount} originals plus staged photos included for portals.'
                : '${preflight.portalOriginalsCount} clean original photos queued for portals. Staged photos stay on your Kivilo showcase page.',
          ),
          const SizedBox(height: 10),

          // Check 4: Linter Warnings / Blockers
          _PreflightRowCard(
            passed: visibleCopyIssues.isEmpty,
            isWarningOnly: visibleCopyIssues.isNotEmpty && !copyHasBlocker,
            title: 'Portal Copy Check',
            subtitle: visibleCopyIssues.isEmpty
                ? 'Headline and description pass portal hygiene checks.'
                : '${visibleCopyIssues.length} item${visibleCopyIssues.length == 1 ? '' : 's'} flagged for review.',
            child: visibleCopyIssues.isEmpty
                ? null
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const SizedBox(height: 8),
                      for (final issue in visibleCopyIssues)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(
                                issue.isBlock
                                    ? Icons.error_outline
                                    : Icons.warning_amber_outlined,
                                size: 16,
                                color: issue.isBlock
                                    ? kivilo.red
                                    : kivilo.amber,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  issue.suggestion != null &&
                                          issue.suggestion!.trim().isNotEmpty
                                      ? '${issue.message} ${issue.suggestion!}'
                                      : issue.message,
                                  style: text.bodySmall?.copyWith(
                                    color: kivilo.ink,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _publishing ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: KiviloColors.actionPink,
            foregroundColor: Colors.white,
          ),
          onPressed: canPublish ? _publish : null,
          child: Text(
            _publishing ? 'Publishing...' : 'Publish & Open Blast Queue',
          ),
        ),
      ],
    );
  }
}

class _PreflightRowCard extends StatelessWidget {
  const _PreflightRowCard({
    required this.passed,
    required this.title,
    required this.subtitle,
    this.isWarningOnly = false,
    this.child,
  });

  final bool passed;
  final bool isWarningOnly;
  final String title;
  final String subtitle;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final iconColor = passed
        ? kivilo.green
        : isWarningOnly
        ? kivilo.amber
        : kivilo.red;
    final icon = passed
        ? Icons.check_circle_outline
        : isWarningOnly
        ? Icons.warning_amber_outlined
        : Icons.error_outline;

    return Material(
      color: kivilo.surfaceRaised,
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(icon, size: 18, color: iconColor),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: text.titleSmall),
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        style: text.bodySmall?.copyWith(
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            ?child,
          ],
        ),
      ),
    );
  }
}

// =============================================================================
// Phase 1 Editor Drawer: Full Listing Details
// =============================================================================

class _EditListingDetailsDrawer extends StatefulWidget {
  const _EditListingDetailsDrawer({
    required this.api,
    required this.workspace,
    required this.onError,
    this.continueToPreFlight = false,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final ValueChanged<Object> onError;
  final bool continueToPreFlight;

  @override
  State<_EditListingDetailsDrawer> createState() =>
      _EditListingDetailsDrawerState();
}

class _EditListingDetailsDrawerState extends State<_EditListingDetailsDrawer> {
  late final TextEditingController _title = TextEditingController(
    text: widget.workspace.listing.title,
  );
  late final TextEditingController _price = TextEditingController(
    text: widget.workspace.listing.askingPrice?.toString() ?? '',
  );
  late final TextEditingController _beds = TextEditingController(
    text: widget.workspace.listing.bedrooms?.toString() ?? '',
  );
  late final TextEditingController _baths = TextEditingController(
    text: widget.workspace.listing.bathrooms?.toString() ?? '',
  );
  late final TextEditingController _sqft = TextEditingController(
    text: widget.workspace.listing.areaSqft?.toString() ?? '',
  );
  late final TextEditingController _whatsapp = TextEditingController(
    text: widget.workspace.listing.whatsappNumber ?? '',
  );
  late final TextEditingController _description = TextEditingController(
    text: widget.workspace.listing.description ?? '',
  );
  late final TextEditingController _agentName = TextEditingController(
    text: widget.workspace.listing.agentName ?? '',
  );
  late final TextEditingController _agentCea = TextEditingController(
    text: widget.workspace.listing.agentCea ?? '',
  );
  late final TextEditingController _agencyName = TextEditingController(
    text: widget.workspace.listing.agencyName ?? '',
  );
  late final TextEditingController _agencyLicence = TextEditingController(
    text: widget.workspace.listing.agencyLicence ?? '',
  );
  late final TextEditingController _agencyPhone = TextEditingController(
    text: widget.workspace.listing.agencyPhone ?? '',
  );
  late final TextEditingController _agencyAddress = TextEditingController(
    text: widget.workspace.listing.agencyAddress ?? '',
  );

  late String _listingType = widget.workspace.listing.listingType;
  late String? _furnishing = widget.workspace.listing.furnishing;
  late String? _floorLevel = widget.workspace.listing.floorLevel;
  late String? _availableFrom = widget.workspace.listing.availableFrom;
  late bool _hideUnitNumber = widget.workspace.listing.hideUnitNumber;
  late bool _allowStagedOnPortals =
      widget.workspace.listing.allowStagedOnPortals;

  bool _saving = false;
  bool _generating = false;
  String? _priceError;
  String? _bedsError;
  String? _bathsError;
  String? _sqftError;
  String? _notice;
  String? _verificationNote;

  @override
  void dispose() {
    _title.dispose();
    _price.dispose();
    _beds.dispose();
    _baths.dispose();
    _sqft.dispose();
    _whatsapp.dispose();
    _description.dispose();
    _agentName.dispose();
    _agentCea.dispose();
    _agencyName.dispose();
    _agencyLicence.dispose();
    _agencyPhone.dispose();
    _agencyAddress.dispose();
    super.dispose();
  }

  ({int? value, String? error}) _parseOptionalInt(
    String raw, {
    required int min,
    int? max,
    String? minError,
  }) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return (value: null, error: null);
    var cleaned = trimmed.replaceAll(RegExp(r'[\s,]'), '');
    cleaned = cleaned.replaceFirst(
      RegExp(r'^(?:s\$|rm|\$)', caseSensitive: false),
      '',
    );
    final parsed = int.tryParse(cleaned);
    if (parsed == null) return (value: null, error: 'Enter a whole number');
    if (parsed < min) {
      return (value: null, error: minError ?? 'Enter $min or more');
    }
    if (max != null && parsed > max) {
      return (value: null, error: 'Max $max');
    }
    return (value: parsed, error: null);
  }

  Future<void> _pickAvailableFrom() async {
    final first = DateTime(2020);
    final last = DateTime(2035, 12, 31);
    final now = DateTime.now();
    final parsed = DateTime.tryParse(_availableFrom ?? '');
    var initial = parsed ?? DateTime(now.year, now.month, now.day);
    if (initial.isBefore(first)) initial = first;
    if (initial.isAfter(last)) initial = last;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: first,
      lastDate: last,
    );
    if (picked == null || !mounted) return;
    final y = picked.year.toString().padLeft(4, '0');
    final m = picked.month.toString().padLeft(2, '0');
    final d = picked.day.toString().padLeft(2, '0');
    setState(() => _availableFrom = '$y-$m-$d');
  }

  Future<void> _generateCopy() async {
    if (_generating || _saving) return;
    final priceParsed = _parseOptionalInt(_price.text, min: 0, max: 500000000);
    final bedsParsed = _parseOptionalInt(_beds.text, min: 0, max: 20);
    final bathsParsed = _parseOptionalInt(_baths.text, min: 0, max: 20);
    final sqftParsed = _parseOptionalInt(
      _sqft.text,
      min: 100,
      max: 100000,
      minError: 'Minimum 100 sqft',
    );
    if (priceParsed.error != null ||
        bedsParsed.error != null ||
        bathsParsed.error != null ||
        sqftParsed.error != null) {
      setState(() {
        _priceError = priceParsed.error;
        _bedsError = bedsParsed.error;
        _bathsError = bathsParsed.error;
        _sqftError = sqftParsed.error;
      });
      return;
    }
    setState(() {
      _generating = true;
      _notice = null;
      _verificationNote = null;
    });
    try {
      final rawHighlights = _description.text.trim();
      final clipped = rawHighlights.length > 4000
          ? rawHighlights.substring(0, 4000)
          : rawHighlights;
      final result = await widget.api.generateListingCopy(
        widget.workspace.propertyId,
        {
          'listingType': _listingType,
          'askingPrice': priceParsed.value,
          'bedrooms': bedsParsed.value,
          'bathrooms': bathsParsed.value,
          'areaSqft': sqftParsed.value,
          'furnishing': _furnishing,
          'highlights': clipped.isEmpty ? null : clipped,
        },
      );
      if (!mounted) return;
      if (result.headline.isNotEmpty) _title.text = result.headline;
      if (result.description.isNotEmpty) _description.text = result.description;
      setState(() {
        _verificationNote = !result.verified ? result.verificationNote : null;
        _notice = result.verified
            ? 'Verified with OneMap and MOE data. Review before saving.'
            : 'Drafted description from your property details. Review before saving.';
      });
    } catch (error) {
      if (mounted) {
        if (isQuotaUpgradeError(error)) {
          Navigator.of(context).pop();
        }
        widget.onError(error);
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    final priceParsed = _parseOptionalInt(_price.text, min: 0, max: 500000000);
    final bedsParsed = _parseOptionalInt(_beds.text, min: 0, max: 20);
    final bathsParsed = _parseOptionalInt(_baths.text, min: 0, max: 20);
    final sqftParsed = _parseOptionalInt(
      _sqft.text,
      min: 100,
      max: 100000,
      minError: 'Minimum 100 sqft',
    );
    if (priceParsed.error != null ||
        bedsParsed.error != null ||
        bathsParsed.error != null ||
        sqftParsed.error != null) {
      setState(() {
        _priceError = priceParsed.error;
        _bedsError = bedsParsed.error;
        _bathsError = bathsParsed.error;
        _sqftError = sqftParsed.error;
      });
      return;
    }

    setState(() {
      _saving = true;
      _priceError = null;
      _bedsError = null;
      _bathsError = null;
      _sqftError = null;
    });
    try {
      String? opt(TextEditingController c) {
        final v = c.text.trim();
        return v.isEmpty ? null : v;
      }

      final saved = await widget.api.savePropertyListing(
        widget.workspace.propertyId,
        {
          'published': widget.workspace.listing.isClosed
              ? false
              : widget.workspace.listing.published,
          'listingType': _listingType,
          'title': _title.text.trim().isEmpty
              ? widget.workspace.displayAddress
              : _title.text.trim(),
          'askingPrice': priceParsed.value,
          'bedrooms': bedsParsed.value,
          'bathrooms': bathsParsed.value,
          'areaSqft': sqftParsed.value,
          'furnishing': _furnishing,
          'floorLevel': _floorLevel,
          'hideUnitNumber': _hideUnitNumber,
          'availableFrom': _availableFrom,
          'description': opt(_description),
          'whatsappNumber': opt(_whatsapp),
          'agentName': opt(_agentName),
          'agentCea': opt(_agentCea),
          'agencyName': opt(_agencyName),
          'agencyLicence': opt(_agencyLicence),
          'agencyPhone': opt(_agencyPhone),
          'agencyAddress': opt(_agencyAddress),
          'allowStagedOnPortals': _allowStagedOnPortals,
        },
      );
      if (!mounted) return;
      Navigator.of(context).pop(saved);
    } catch (error) {
      if (mounted) {
        if (isQuotaUpgradeError(error)) {
          Navigator.of(context).pop();
        }
        widget.onError(error);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final data = widget.workspace;
    final isMy = data.country == 'MY';

    return KiviloDrawer(
      title: const Text('Listing details'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          KiviloSegmentedControl<String>(
            value: _listingType,
            options: const [
              KiviloSegmentOption(value: 'RENT', label: 'For Rent'),
              KiviloSegmentOption(value: 'SALE', label: 'For Sale'),
            ],
            onChanged: (v) {
              if (v != null) setState(() => _listingType = v);
            },
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _title,
            decoration: const InputDecoration(labelText: 'Headline'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _price,
            keyboardType: TextInputType.number,
            onChanged: (_) {
              if (_priceError != null) setState(() => _priceError = null);
            },
            decoration: InputDecoration(
              labelText: 'Asking price (${data.currency})',
              hintText: _listingType == 'RENT' ? '6800' : '2400000',
              errorText: _priceError,
              errorMaxLines: 2,
            ),
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: TextField(
                  controller: _beds,
                  keyboardType: TextInputType.number,
                  onChanged: (_) {
                    if (_bedsError != null) setState(() => _bedsError = null);
                  },
                  decoration: InputDecoration(
                    labelText: 'Beds',
                    errorText: _bedsError,
                    errorMaxLines: 2,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _baths,
                  keyboardType: TextInputType.number,
                  onChanged: (_) {
                    if (_bathsError != null) setState(() => _bathsError = null);
                  },
                  decoration: InputDecoration(
                    labelText: 'Baths',
                    errorText: _bathsError,
                    errorMaxLines: 2,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _sqft,
                  keyboardType: TextInputType.number,
                  onChanged: (_) {
                    if (_sqftError != null) setState(() => _sqftError = null);
                  },
                  decoration: InputDecoration(
                    labelText: 'Sqft',
                    errorText: _sqftError,
                    errorMaxLines: 2,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text('Floor level', style: text.labelLarge),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final (value, label) in const [
                ('GROUND', 'Ground'),
                ('LOW_FLOOR', 'Low'),
                ('MID_FLOOR', 'Mid'),
                ('HIGH_FLOOR', 'High'),
                ('PENTHOUSE', 'Penthouse'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _floorLevel == value,
                  showCheckmark: true,
                  checkmarkColor: dark ? kivilo.pillActiveFg : kivilo.ink,
                  onSelected: (selected) =>
                      setState(() => _floorLevel = selected ? value : null),
                ),
            ],
          ),
          const SizedBox(height: 8),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _hideUnitNumber,
            activeThumbColor: KiviloColors.actionPink,
            title: const Text('Hide exact unit number'),
            subtitle: const Text(
              'Shows block and floor level publicly instead of unit number.',
            ),
            onChanged: (v) => setState(() => _hideUnitNumber = v),
          ),
          const SizedBox(height: 8),
          Text('Furnishing', style: text.labelLarge),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              for (final (value, label) in const [
                ('FULLY_FURNISHED', 'Fully furnished'),
                ('PARTIALLY_FURNISHED', 'Partial'),
                ('UNFURNISHED', 'Unfurnished'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: _furnishing == value,
                  showCheckmark: true,
                  checkmarkColor: dark ? kivilo.pillActiveFg : kivilo.ink,
                  onSelected: (selected) =>
                      setState(() => _furnishing = selected ? value : null),
                ),
            ],
          ),
          const SizedBox(height: 10),
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: _saving ? null : _pickAvailableFrom,
            child: InputDecorator(
              decoration: InputDecoration(
                labelText: 'Available from',
                suffixIcon: _availableFrom != null
                    ? IconButton(
                        tooltip: 'Clear date',
                        onPressed: _saving
                            ? null
                            : () => setState(() => _availableFrom = null),
                        icon: const Icon(Icons.close, size: 18),
                      )
                    : const Icon(Icons.calendar_today_outlined, size: 18),
              ),
              child: Text(
                _availableFrom == null
                    ? 'Not specified'
                    : calendarDate(_availableFrom!),
                style: _availableFrom == null
                    ? text.bodyMedium?.copyWith(color: kivilo.inkSecondary)
                    : text.bodyLarge,
              ),
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _whatsapp,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(
              labelText: 'WhatsApp / contact number',
              hintText: '+65 9123 4567',
            ),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _generating || _saving ? null : _generateCopy,
            icon: const Icon(Icons.description_outlined, size: 18),
            label: Text(
              _generating
                  ? (data.country == 'SG'
                        ? 'Checking OneMap and MOE data...'
                        : 'Drafting listing description...')
                  : (data.country == 'SG'
                        ? 'Generate verified description (free)'
                        : 'Generate listing description (free)'),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            data.country == 'SG'
                ? 'Verified via OneMap and MOE data. Free: 3/day, Pro: unlimited.'
                : 'Free: 3/day, Pro: unlimited.',
            style: text.labelSmall?.copyWith(color: kivilo.inkSecondary),
          ),
          if (_verificationNote != null) ...[
            const SizedBox(height: 8),
            KiviloNotice(
              tone: KiviloTone.warning,
              child: Text(_verificationNote!),
            ),
          ],
          if (_notice != null) ...[
            const SizedBox(height: 8),
            KiviloNotice(tone: KiviloTone.success, child: Text(_notice!)),
          ],
          const SizedBox(height: 10),
          TextField(
            controller: _description,
            minLines: 4,
            maxLines: 7,
            style: text.bodyLarge?.copyWith(height: 1.45),
            decoration: const InputDecoration(
              labelText: 'Highlights & description',
              hintText: 'High floor, 5 min to MRT, unblocked view...',
            ),
          ),
          const SizedBox(height: 12),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _allowStagedOnPortals,
            activeThumbColor: KiviloColors.actionPink,
            title: const Text('Include staged photos in portal exports'),
            subtitle: const Text(
              'Off by default so portal albums export clean originals first.',
            ),
            onChanged: (v) => setState(() => _allowStagedOnPortals = v),
          ),
          const SizedBox(height: 10),
          Text(
            isMy ? 'Agent & agency particulars (BOVAEP)' : 'Agent & agency particulars (CEA)',
            style: text.titleSmall,
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _agentName,
                  decoration: const InputDecoration(labelText: 'Agent name'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _agentCea,
                  decoration: InputDecoration(
                    labelText: isMy ? 'REN / PEA' : 'CEA registration',
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _agencyName,
            decoration: const InputDecoration(labelText: 'Agency name'),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _agencyLicence,
                  decoration: InputDecoration(
                    labelText: isMy ? 'Firm licence' : 'Agency licence',
                    hintText: isMy ? 'E(1)1234' : 'L3008022J',
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _agencyPhone,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(
                    labelText: 'Agency phone',
                  ),
                ),
              ),
            ],
          ),
          if (isMy) ...[
            const SizedBox(height: 10),
            TextField(
              controller: _agencyAddress,
              decoration: const InputDecoration(
                labelText: 'Firm office address (MY MEAS 6.2.7)',
              ),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: KiviloColors.actionPink,
            foregroundColor: Colors.white,
          ),
          onPressed: _saving ? null : _save,
          child: Text(
            _saving
                ? 'Saving...'
                : widget.continueToPreFlight
                ? 'Continue to Pre-Flight'
                : data.listing.published
                ? 'Save & update listing'
                : 'Save details',
          ),
        ),
      ],
    );
  }
}

// =============================================================================
// Wave 1 Drawer: Authorised Co-Broke Cards
// =============================================================================

class _CobrokeGrantsDrawer extends StatefulWidget {
  const _CobrokeGrantsDrawer({
    required this.api,
    required this.workspace,
    this.onChanged,
  });

  final Api api;
  final PropertyListingWorkspace workspace;
  final ValueChanged<List<CobrokeGrantItem>>? onChanged;

  @override
  State<_CobrokeGrantsDrawer> createState() => _CobrokeGrantsDrawerState();
}

class _CobrokeGrantsDrawerState extends State<_CobrokeGrantsDrawer> {
  late List<CobrokeGrantItem> _grants = List<CobrokeGrantItem>.from(
    widget.workspace.cobrokeGrants,
  );
  final _name = TextEditingController();
  final _cea = TextEditingController();
  final _phone = TextEditingController();
  final _agency = TextEditingController();
  final _licence = TextEditingController();
  final _agencyPhone = TextEditingController();
  bool _creating = false;
  bool _changed = false;
  String? _revokingId;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _cea.dispose();
    _phone.dispose();
    _agency.dispose();
    _licence.dispose();
    _agencyPhone.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (_creating) return;
    if (_name.text.trim().isEmpty ||
        _cea.text.trim().isEmpty ||
        _phone.text.trim().isEmpty ||
        _agency.text.trim().isEmpty ||
        _licence.text.trim().isEmpty) {
      setState(
        () => _error = 'Fill in all partner agent particulars to issue a card.',
      );
      return;
    }
    setState(() {
      _creating = true;
      _error = null;
    });
    try {
      final agencyPhone = _agencyPhone.text.trim();
      final created = await widget.api.createCobrokeGrant(
        widget.workspace.propertyId,
        cobrokeName: _name.text.trim(),
        cobrokeCea: _cea.text.trim(),
        cobrokePhone: _phone.text.trim(),
        cobrokeAgencyName: _agency.text.trim(),
        cobrokeAgencyLicence: _licence.text.trim(),
        cobrokeAgencyPhone: agencyPhone.isEmpty ? null : agencyPhone,
      );
      if (!mounted) return;
      _name.clear();
      _cea.clear();
      _phone.clear();
      _agency.clear();
      _licence.clear();
      _agencyPhone.clear();
      final nextGrants = [created, ..._grants];
      setState(() {
        _grants = nextGrants;
        _changed = true;
      });
      widget.onChanged?.call(nextGrants);
      await Clipboard.setData(ClipboardData(text: created.url));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Created and copied link for ${created.cobrokeName}.',
            ),
          ),
        );
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _revoke(CobrokeGrantItem grant) async {
    if (_revokingId != null) return;
    setState(() {
      _revokingId = grant.id;
      _error = null;
    });
    try {
      await widget.api.revokeCobrokeGrant(
        widget.workspace.propertyId,
        grant.id,
      );
      if (!mounted) return;
      final nextGrants = _grants.where((g) => g.id != grant.id).toList();
      setState(() {
        _grants = nextGrants;
        _changed = true;
      });
      widget.onChanged?.call(nextGrants);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _revokingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final isMy = widget.workspace.country == 'MY';
    final activeGrants = _grants.where((g) => g.isActive).toList();

    return KiviloDrawer(
      title: const Text('Authorised Co-Broke Cards'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Issue a named co-broke link displaying your partner agent particulars. Links revoke automatically when you stop marketing.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          if (activeGrants.isNotEmpty) ...[
            const SizedBox(height: 12),
            for (final grant in activeGrants)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: kivilo.surfaceRaised,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${grant.cobrokeName}, ${grant.cobrokeCea}',
                      style: text.titleSmall,
                    ),
                    Text(
                      (grant.cobrokeAgencyPhone != null &&
                              grant.cobrokeAgencyPhone!.trim().isNotEmpty)
                          ? '${grant.cobrokeAgencyName}, ${grant.cobrokeAgencyLicence}, ${grant.cobrokeAgencyPhone!.trim()}'
                          : '${grant.cobrokeAgencyName}, ${grant.cobrokeAgencyLicence}',
                      style: text.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    KiviloButtonRow(
                      spacing: 8,
                      children: [
                        OutlinedButton.icon(
                          onPressed: () async {
                            await Clipboard.setData(
                              ClipboardData(text: grant.url),
                            );
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(
                                    'Copied link for ${grant.cobrokeName}.',
                                  ),
                                ),
                              );
                            }
                          },
                          icon: const KiviloCopyIcon(size: 16),
                          label: const Text('Copy link'),
                        ),
                        OutlinedButton(
                          style: kiviloDangerOutlinedStyle(context),
                          onPressed: _revokingId == grant.id
                              ? null
                              : () => _revoke(grant),
                          child: const Text('Revoke'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
          ],
          const SizedBox(height: 12),
          Text('Issue new card', style: text.titleSmall),
          const SizedBox(height: 8),
          TextField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Partner agent name'),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _cea,
                  decoration: InputDecoration(
                    labelText: isMy ? 'REN / PEA' : 'CEA number',
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Phone'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _agency,
                  decoration: const InputDecoration(labelText: 'Agency name'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _licence,
                  decoration: InputDecoration(
                    labelText: isMy ? 'Firm licence' : 'Agency licence',
                  ),
                ),
              ),
            ],
          ),
          if (isMy) ...[
            const SizedBox(height: 8),
            TextField(
              controller: _agencyPhone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Partner firm office phone',
              ),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _creating
              ? null
              : () => Navigator.of(context).pop(_changed),
          child: const Text('Done'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: KiviloColors.actionPink,
            foregroundColor: Colors.white,
          ),
          onPressed: _creating ? null : _create,
          child: Text(_creating ? 'Creating...' : 'Create & Copy Link'),
        ),
      ],
    );
  }
}

// =============================================================================
// Phase 4 Drawer: Stop Marketing (Pull Down)
// =============================================================================

class _StopMarketingDrawer extends StatefulWidget {
  const _StopMarketingDrawer({required this.api, required this.workspace});

  final Api api;
  final PropertyListingWorkspace workspace;

  @override
  State<_StopMarketingDrawer> createState() => _StopMarketingDrawerState();
}

class _StopMarketingDrawerState extends State<_StopMarketingDrawer> {
  String _reason = 'RENTED';
  bool _autoWithdrawSocial = true;
  bool _submitting = false;
  String? _error;

  static const _reasons = [
    ('RENTED', 'Rented'),
    ('SOLD', 'Sold'),
    ('OPTION_ISSUED', 'Option issued'),
    ('WITHDRAWN', 'Owner withdrew'),
    ('AUTHORITY_ENDED', 'Agreement ended'),
  ];

  Future<void> _confirmStop() async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final result = await widget.api.stopListingMarketing(
        widget.workspace.propertyId,
        reason: _reason,
        autoWithdrawSocial: _autoWithdrawSocial,
      );
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;

    return KiviloDrawer(
      title: const Text('Stop Marketing'),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            'Choose why marketing is ending. Kivilo links and co-broke cards close immediately, and we will guide you through removing any live external portals.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final (code, label) in _reasons)
                ChoiceChip(
                  label: Text(label),
                  selected: _reason == code,
                  showCheckmark: true,
                  checkmarkColor: dark ? kivilo.pillActiveFg : kivilo.ink,
                  onSelected: (selected) {
                    if (selected) setState(() => _reason = code);
                  },
                ),
            ],
          ),
          const SizedBox(height: 10),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _autoWithdrawSocial,
            activeThumbColor: KiviloColors.actionPink,
            title: const Text('Auto-delete connected Telegram & Facebook posts'),
            onChanged: (v) => setState(() => _autoWithdrawSocial = v),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          style: kiviloDangerFilled,
          onPressed: _submitting ? null : _confirmStop,
          child: Text(_submitting ? 'Stopping...' : 'Stop marketing now'),
        ),
      ],
    );
  }
}

// =============================================================================
// Tabular Analytics Stat Box
// =============================================================================

class _StatBox extends StatelessWidget {
  const _StatBox({
    required this.label,
    required this.value,
    this.sub,
    this.highlight = false,
  });

  final String label;
  final String value;
  final String? sub;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: highlight ? kivilo.roseBlush : kivilo.surface,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: text.labelSmall?.copyWith(
              color: highlight ? kivilo.accent : kivilo.inkSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 2),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.end,
            spacing: 6,
            runSpacing: 2,
            children: [
              Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: text.titleLarge?.copyWith(
                  color: highlight ? kivilo.accent : kivilo.ink,
                  fontWeight: FontWeight.w800,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              if (sub != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 2),
                  child: Text(
                    sub!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: text.labelSmall?.copyWith(
                      color: kivilo.inkSecondary,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
