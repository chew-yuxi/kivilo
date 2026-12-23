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
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../widgets/floor_plan_map.dart';
import 'billing_screen.dart';
import 'blast_channel_tray.dart';
import 'listing_blast_drawers.dart';
import 'listing_blast_sections.dart';
import 'social_channels_drawer.dart';

/// Embedded listing and sharing workspace inside MarketingPhotosScreen.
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

  PropertyListingWorkspace? _lastData;
  bool _exportingFloorPlan = false;
  bool _moreFormatsExpanded = false;
  bool _confirmRestartWithRemovals = false;
  String? _activeFlyerKey;
  String? _postingSocialId;
  String? _withdrawingSocialKey;
  String? _updatingPlacementKey;
  String? _lastWithdrawalNotice;
  String? _savedAlbumSignature;
  int? _savedAlbumCount;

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
    _replaceWorkspace(
      current.copyWith(
        listing: current.listing.copyWith(whatsappOwnerUpdateCopy: null),
        placements: updatedPlacements,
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

  static String _formatThousands(int value) {
    final raw = value.toString();
    final buffer = StringBuffer();
    for (var i = 0; i < raw.length; i++) {
      if (i > 0 && (raw.length - i) % 3 == 0) buffer.write(',');
      buffer.write(raw[i]);
    }
    return buffer.toString();
  }

  static String _formatAskingPrice(PropertyListingWorkspace data) {
    final price = data.listing.askingPrice;
    if (price == null) return 'Price on enquiry';
    final formatted =
        '${currencySymbol(data.currency)}${_formatThousands(price)}';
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

  static String _furnishingLabel(String code) => switch (code) {
    'FULLY_FURNISHED' => 'Fully furnished',
    'PARTIALLY_FURNISHED' => 'Partially furnished',
    'UNFURNISHED' => 'Unfurnished',
    _ => code,
  };

  static String _specsSummary(PropertyListingInfo listing) {
    return [
      if (listing.bedrooms != null) '${listing.bedrooms} bed',
      if (listing.bathrooms != null) '${listing.bathrooms} bath',
      if (listing.areaSqft != null) '${_formatThousands(listing.areaSqft!)} sqft',
      if (listing.floorLevel != null && listing.floorLevel!.isNotEmpty)
        _floorLevelLabel(listing.floorLevel!),
      if (listing.furnishing != null && listing.furnishing!.isNotEmpty)
        _furnishingLabel(listing.furnishing!),
    ].join(', ');
  }

  static String _defaultRemovalNotice(PropertyListingWorkspace data) {
    final reason = _closedReasonLabel(data.listing.closedReason ?? 'WITHDRAWN');
    return 'Update: ${data.displayAddress} is no longer available ($reason). Please remove any co-broke posts or forwarded flyers. Thank you.';
  }

  List<ListingPlacement> _resolvedPortalPlacements(
    PropertyListingWorkspace data,
  ) {
    final existing = data.placements.where((p) => p.isPortal).toList();
    if (existing.isNotEmpty) return existing;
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
            ('propertyguru_my', 'PropertyGuru MY'),
            ('iproperty', 'iProperty'),
            ('edgeprop_my', 'EdgeProp MY'),
            ('mudah', 'Mudah'),
          ]
        : const [
            ('propertyguru', 'PropertyGuru'),
            ('99co', '99.co'),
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

  static String? _safePublicHeadline(PropertyListingWorkspace data) {
    final sanitized = data.listing.portalHeadline?.trim();
    if (sanitized != null && sanitized.isNotEmpty) return sanitized;
    if (!data.listing.hideUnitNumber) {
      final raw = data.listing.title.trim();
      if (raw.isNotEmpty) return raw;
    }
    return null;
  }

  String _ownerPreviewCopy(PropertyListingWorkspace data) {
    final server = data.listing.whatsappOwnerProofCopy?.trim();
    if (server != null && server.isNotEmpty) return server;
    final link = data.listing.publicUrl ?? '';
    return 'Hi, your unit at ${data.displayAddress} is now live on Kivilo.\nPreview your listing page here: $link';
  }

  String _ownerStatsCopy(PropertyListingWorkspace data) {
    final server = data.listing.whatsappOwnerUpdateCopy?.trim();
    if (server != null && server.isNotEmpty) return server;
    final stats = data.analytics;
    final livePortals = _resolvedPortalPlacements(
      data,
    ).where((p) => p.isLive).map((p) => formatPortalTitle(p).name).toList();
    final portalsLine = livePortals.isEmpty
        ? 'Live portals: 0'
        : 'Live portals (${livePortals.length}): ${livePortals.join(', ')}';
    return 'Quick marketing update for ${data.displayAddress}:\n'
        'Views: ${stats.totalViews} (${stats.uniqueVisitors} unique)\n'
        'Enquiries: ${stats.enquiriesCount}\n'
        'WhatsApp and calls: ${stats.whatsappClicks + stats.callClicks}\n'
        '$portalsLine';
  }

  int _totalPhotoCount(PropertyListingWorkspace data) =>
      data.showcasePhotos.length + data.portalPhotos.length;

  String _cobrokeFactSheetCopy(PropertyListingWorkspace data) {
    final server = data.listing.whatsappCoBrokeCopy?.trim();
    if (server != null && server.isNotEmpty) return server;
    final l = data.listing;
    final link =
        l.cobrokeUrl ?? _channelForKey(data, 'cobroke')?.trackedUrl ?? '';
    return whatsappListingMessage(
      address: data.displayAddress,
      listingLink: link,
      headline: _safePublicHeadline(data),
      askingPriceLabel: l.askingPrice != null ? _formatAskingPrice(data) : null,
      specsSummary: _specsSummary(l),
      agentName: l.agentName,
      agentCea: l.agentCea,
      agencyName: l.agencyName,
      agencyLicence: l.agencyLicence,
      contactPhone: l.whatsappNumber,
      agencyPhone: l.agencyPhone,
      country: data.country,
      photoCount: _totalPhotoCount(data),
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
      askingPriceLabel: l.askingPrice != null ? _formatAskingPrice(data) : null,
      specsSummary: _specsSummary(l),
      availableFromLabel: l.availableFrom != null
          ? calendarDate(l.availableFrom!)
          : null,
      agentName: l.agentName,
      agentCea: l.agentCea,
      agencyName: l.agencyName,
      agencyLicence: l.agencyLicence,
      contactPhone: l.whatsappNumber,
      agencyPhone: l.agencyPhone,
      country: data.country,
      includeViewingNote: true,
      photoCount: _totalPhotoCount(data),
    );
  }

  String _storyCaptionCopy(PropertyListingWorkspace data) {
    final l = data.listing;
    final link =
        buildTrackedListingUrl(l.publicUrl, 'instagram') ??
        _channelForKey(data, 'instagram')?.trackedUrl ??
        l.publicUrl ??
        '';
    return whatsappListingMessage(
      address: data.displayAddress,
      listingLink: link,
      headline: _safePublicHeadline(data),
      askingPriceLabel: l.askingPrice != null ? _formatAskingPrice(data) : null,
      specsSummary: _specsSummary(l),
      availableFromLabel: l.availableFrom != null
          ? calendarDate(l.availableFrom!)
          : null,
      agentName: l.agentName,
      agentCea: l.agentCea,
      agencyName: l.agencyName,
      agencyLicence: l.agencyLicence,
      contactPhone: l.whatsappNumber,
      agencyPhone: l.agencyPhone,
      country: data.country,
      photoCount: _totalPhotoCount(data),
    );
  }

  String? _unbrandedLink(PropertyListingWorkspace data) {
    final direct = data.listing.cobrokeUrl?.trim();
    if (direct != null && direct.isNotEmpty) return direct;
    final channelUrl = _channelForKey(data, 'cobroke')?.trackedUrl?.trim();
    return (channelUrl != null && channelUrl.isNotEmpty) ? channelUrl : null;
  }

  Future<PropertyListingWorkspace?> _openEditDetailsDrawer(
    PropertyListingWorkspace data, {
    bool continueToPublish = false,
  }) async {
    final saved = await showEditListingDetailsDrawer(
      context: context,
      api: widget.api,
      workspace: data,
      onError: _showErrorSnackBar,
      onUpgrade: _billing != null ? () => unawaited(_openUpgrade()) : null,
      continueToPublish: continueToPublish,
    );
    if (saved != null && mounted) {
      _replaceWorkspace(saved);
      if (!continueToPublish) {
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

  PropertyListingWorkspace _applyBeforePublishDraft(
    PropertyListingWorkspace data,
    BeforePublishDraft draft,
  ) {
    final l = data.listing;
    return data.copyWith(
      listing: l.copyWith(
        agentName: draft.agentName ?? l.agentName,
        agentCea: draft.agentCea ?? l.agentCea,
        whatsappNumber: draft.whatsappNumber ?? l.whatsappNumber,
        agencyName: draft.agencyName ?? l.agencyName,
        agencyLicence: draft.agencyLicence ?? l.agencyLicence,
        agencyPhone: draft.agencyPhone ?? l.agencyPhone,
        agencyAddress: draft.agencyAddress ?? l.agencyAddress,
      ),
    );
  }

  Future<void> _openBeforeYouPublish(
    PropertyListingWorkspace data, {
    bool reopenClosed = false,
    BeforePublishDraft? initialDraft,
  }) async {
    final outcome = await showBeforeYouPublishDrawer(
      context: context,
      api: widget.api,
      workspace: data,
      reopenClosed: reopenClosed,
      initialDraft: initialDraft,
    );
    if (!mounted || outcome == null) return;
    switch (outcome) {
      case BeforePublishPublished(:final workspace):
        _replaceWorkspace(workspace);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Listing is live on Kivilo.')),
        );
      case BeforePublishEditDetails(:final draft):
        final mergedForEdit = _applyBeforePublishDraft(data, draft);
        final updated = await _openEditDetailsDrawer(
          mergedForEdit,
          continueToPublish: true,
        );
        if (updated != null && mounted) {
          await _openBeforeYouPublish(
            updated,
            reopenClosed: reopenClosed,
            initialDraft: draft,
          );
        }
    }
  }

  Future<void> _startNewListing(PropertyListingWorkspace data) async {
    setState(() => _confirmRestartWithRemovals = false);
    final updated = await _openEditDetailsDrawer(
      data,
      continueToPublish: true,
    );
    if (updated != null && mounted) {
      await _openBeforeYouPublish(updated, reopenClosed: true);
    }
  }

  Future<void> _openWhatsappSheet(PropertyListingWorkspace data) async {
    final choice = await showWhatsappRecipientDrawer(
      context: context,
      isSale: data.listing.listingType == 'SALE',
      hasPhotos: _totalPhotoCount(data) > 0,
      publicUrl: data.listing.publicUrl,
      cobrokeUrl: _unbrandedLink(data),
      onOpenUrl: (url) => unawaited(_openExternal(url)),
    );
    if (!mounted || choice == null) return;
    try {
      switch (choice) {
        case WhatsappRecipient.prospect:
          await shareOnWhatsApp(_warmClientCopy(data));
        case WhatsappRecipient.cobrokeAgent:
          await shareOnWhatsApp(_cobrokeFactSheetCopy(data));
        case WhatsappRecipient.landlord:
          await shareOnWhatsApp(_ownerPreviewCopy(data));
      }
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  Future<void> _shareToLandlord(PropertyListingWorkspace data) async {
    try {
      await shareOnWhatsApp(_ownerPreviewCopy(data));
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  Future<void> _shareOwnerStats(PropertyListingWorkspace data) async {
    try {
      await shareOnWhatsApp(_ownerStatsCopy(data));
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    }
  }

  String _normaliseDialDigits(String contact, String country) {
    final digits = extractCallablePhone(contact);
    if (digits == null) return '';
    if (country == 'SG' && digits.length == 8) return '65$digits';
    if (country == 'MY' && digits.startsWith('0') && digits.length >= 9) {
      return '60${digits.substring(1)}';
    }
    return digits;
  }

  Future<void> _replyEnquiryWhatsApp(
    PropertyListingWorkspace data,
    ListingEnquiryItem enquiry,
  ) async {
    final digits = _normaliseDialDigits(enquiry.contact, data.country);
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

  Future<void> _replyEnquiryEmail(
    PropertyListingWorkspace data,
    ListingEnquiryItem enquiry,
  ) async {
    final subject = Uri.encodeComponent('Enquiry: ${data.displayAddress}');
    final body = Uri.encodeComponent(
      'Hi ${enquiry.name},\n\nThanks for enquiring about ${data.displayAddress}. When would you like to arrange a viewing?',
    );
    await _openExternal(
      'mailto:${enquiry.contact.trim()}?subject=$subject&body=$body',
    );
  }

  Future<void> _callEnquiry(
    PropertyListingWorkspace data,
    ListingEnquiryItem enquiry,
  ) async {
    final digits = _normaliseDialDigits(enquiry.contact, data.country);
    if (digits.isEmpty) return;
    await _openExternal('tel:+$digits');
  }

  Future<void> _shareFlyerWithCaption(
    PropertyListingWorkspace data, {
    required String flyerKey,
    required String format,
    required String mode,
    required String fileName,
    required String caption,
  }) async {
    if (_activeFlyerKey != null) return;
    var activeData = data;
    if (format == 'pdf' &&
        activeData.country == 'MY' &&
        (activeData.listing.agencyAddress ?? '').trim().isEmpty) {
      final updated = await showMalaysiaFirmAddressDrawer(
        context: context,
        api: widget.api,
        workspace: activeData,
      );
      if (updated == null || !mounted) return;
      _replaceWorkspace(updated);
      activeData = updated;
    }

    setState(() => _activeFlyerKey = flyerKey);
    try {
      final bytes = await widget.api.downloadListingFlyer(
        widget.propertyId,
        format: format,
        mode: mode,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Caption copied automatically so you can paste when sharing.',
            ),
          ),
        );
      }
      await WatermarkExporter.shareFilesWithCopiedCaption(
        files: [(bytes: bytes, fileName: fileName)],
        caption: caption,
      );
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _activeFlyerKey = null);
    }
  }

  Future<void> _openPartnerLinksDrawer(PropertyListingWorkspace data) async {
    var changedViaCallback = false;
    final changed = await showPartnerAgentLinkDrawer(
      context: context,
      api: widget.api,
      workspace: data,
      onChanged: (grants) {
        changedViaCallback = true;
        if (mounted) {
          _replaceWorkspace((_lastData ?? data).copyWith(cobrokeGrants: grants));
        }
      },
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
      preflight: data.resolvedPreflight,
      onOpenChecks: () => unawaited(_openBeforeYouPublish(data)),
      savedAlbumSignature: _savedAlbumSignature,
      savedAlbumCount: _savedAlbumCount,
      onAlbumSaved: (signature, count) {
        if (mounted) {
          setState(() {
            _savedAlbumSignature = signature;
            _savedAlbumCount = count;
          });
        }
      },
      onPlacementsChanged: (next) {
        lastNotified = next;
        if (mounted) _updatePlacementsLocal(_lastData ?? data, next);
      },
    );
    if (updated != null && !identical(updated, lastNotified) && mounted) {
      _updatePlacementsLocal(_lastData ?? data, updated);
    }
  }

  Future<void> _updatePlacementStatus(
    PropertyListingWorkspace data,
    String channelKey,
    String status, {
    String? toast,
  }) async {
    if (_updatingPlacementKey != null) return;
    setState(() => _updatingPlacementKey = channelKey);
    try {
      final res = await widget.api.updateListingPlacement(
        widget.propertyId,
        channelKey: channelKey,
        status: status,
      );
      if (!mounted) return;
      _updatePlacementsLocal(data, res.placements);
      if (toast != null && toast.isNotEmpty) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(toast)));
      }
    } catch (error) {
      if (mounted) _showErrorSnackBar(error);
    } finally {
      if (mounted) setState(() => _updatingPlacementKey = null);
    }
  }

  Future<void> _confirmPlacementRemoved(
    PropertyListingWorkspace data,
    ListingPlacement placement,
  ) => _updatePlacementStatus(
    data,
    placement.channelKey,
    'REMOVED',
    toast: 'Marked ${formatPortalTitle(placement).name} as removed.',
  );

  Future<void> _reviewAndPostSocial(
    PropertyListingWorkspace data,
    SocialChannelItem channel,
  ) async {
    if (_postingSocialId != null) return;
    final reviewedCaption = await showSocialPostPreviewDrawer(
      context: context,
      channel: channel,
      workspace: data,
      formattedPrice: _formatAskingPrice(data),
      specsSummary: _specsSummary(data.listing),
      loadFlyerBytes: () => widget.api.downloadListingFlyer(
        widget.propertyId,
        format: 'bento',
        mode: 'branded',
      ),
    );
    if (reviewedCaption == null || reviewedCaption.trim().isEmpty || !mounted) {
      return;
    }
    setState(() => _postingSocialId = channel.id);
    try {
      final result = await widget.api.publishListingSocial(
        widget.propertyId,
        socialChannelId: channel.id,
        caption: reviewedCaption.trim(),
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
    SocialChannelItem? channel,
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
      final label = channel?.displayName ?? placement.label;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            result.withdrawn
                ? 'Removed post from $label.'
                : (result.reason ??
                      'Remove this post directly in ${channel?.providerLabel ?? label}.'),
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
      _replaceWorkspace((_lastData ?? data).copyWith(socialChannels: channels));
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

  Future<void> _openStopAdvertising(PropertyListingWorkspace data) async {
    final result = await showStopAdvertisingDrawer(
      context: context,
      api: widget.api,
      workspace: data,
    );
    if (result != null && mounted) {
      _lastWithdrawalNotice = result.withdrawalNoticeCopy;
      final refreshed = await _refresh();
      if (refreshed == null && mounted) {
        _replaceWorkspace(
          data.copyWith(
            listing: data.listing.copyWith(
              published: false,
              closedReason: result.closedReason,
              closedAt: result.closedAt,
              withdrawalNoticeCopy: result.withdrawalNoticeCopy.isNotEmpty
                  ? result.withdrawalNoticeCopy
                  : data.listing.withdrawalNoticeCopy,
            ),
            placements: result.placements.isNotEmpty
                ? result.placements
                : data.placements,
            cobrokeGrants: const [],
          ),
        );
      }
      if (!mounted) return;
      final removedMsg = result.autoWithdrawn.isEmpty
          ? 'Advertising stopped and Kivilo links closed.'
          : 'Advertising stopped. Removed ${result.autoWithdrawn.length} social post${result.autoWithdrawn.length == 1 ? '' : 's'}.';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(removedMsg)));
    }
  }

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
      await Gal.putImageBytes(
        bytes,
        name: 'Kivilo-FloorPlan-${DateTime.now().microsecondsSinceEpoch}',
      );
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
        if (snapshot.hasData) _lastData = snapshot.data!;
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
        if (data == null) return const KiviloListSkeleton(rows: 4);

        final listing = data.listing;
        final preflight = data.resolvedPreflight;
        final authorityBlocked =
            listing.published &&
            !listing.isClosed &&
            !preflight.authorityVerified;
        final portals = _resolvedPortalPlacements(data);
        final updateRequiredPortals = data.placements
            .where((p) => p.isPortal && p.needsUpdate)
            .toList();
        final updateRequiredSocial = data.placements
            .where((p) => p.isSocial && p.needsUpdate)
            .toList();
        final removalRequiredPlacements = data.placements
            .where((p) => p.needsRemoval)
            .toList();
        final enabledChannels = data.socialChannels
            .where((c) => c.enabled)
            .toList();
        final livePortalsCount = portals.where((p) => p.isLive).length;
        final stats = data.analytics;
        final hasAnyUpdates =
            updateRequiredPortals.isNotEmpty || updateRequiredSocial.isNotEmpty;
        final showActivity =
            listing.published &&
            !listing.isClosed &&
            (stats.totalViews > 0 ||
                stats.enquiriesCount > 0 ||
                livePortalsCount > 0 ||
                data.enquiries.isNotEmpty);
        final canSendOwnerStats =
            stats.totalViews > 0 ||
            stats.enquiriesCount > 0 ||
            livePortalsCount > 0;

        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            controller: _scrollController,
            physics: const AlwaysScrollableScrollPhysics(),
            padding: kiviloScreenPadding,
            children: [
              if (listing.isClosed) ...[
                ClosedStateBanner(
                  data: data,
                  reasonLabel: _closedReasonLabel(listing.closedReason!),
                  removalRequiredPlacements: removalRequiredPlacements,
                  updatingPlacementKey: _updatingPlacementKey,
                  confirmRestartInline: _confirmRestartWithRemovals,
                  onOpenPortal: (p) => _openPortalTray(data, p),
                  onOpenExternal: _openExternal,
                  onConfirmRemoved: (p) => _confirmPlacementRemoved(data, p),
                  onCopyRemovalMessage: () {
                    final serverNotice = listing.withdrawalNoticeCopy?.trim();
                    final notice =
                        (serverNotice != null && serverNotice.isNotEmpty)
                        ? serverNotice
                        : (_lastWithdrawalNotice != null &&
                              _lastWithdrawalNotice!.trim().isNotEmpty)
                        ? _lastWithdrawalNotice!
                        : _defaultRemovalNotice(data);
                    unawaited(_copy(notice, 'Removal message copied.'));
                  },
                  onTapStartNewListing: () {
                    if (removalRequiredPlacements.isNotEmpty &&
                        !_confirmRestartWithRemovals) {
                      setState(() => _confirmRestartWithRemovals = true);
                    } else {
                      unawaited(_startNewListing(data));
                    }
                  },
                  onCancelRestart: () =>
                      setState(() => _confirmRestartWithRemovals = false),
                ),
                const SizedBox(height: 16),
              ],
              ListingHeaderCard(
                data: data,
                preflight: preflight,
                authorityBlocked: authorityBlocked,
                hasUpdatesNeeded: hasAnyUpdates,
                formattedPrice: _formatAskingPrice(data),
                specsLine: _specsSummary(listing),
                onEditDetails: () => _openEditDetailsDrawer(data),
                onPreview:
                    listing.published &&
                        !authorityBlocked &&
                        !listing.isClosed &&
                        listing.publicUrl != null
                    ? () => _openExternal(listing.publicUrl!)
                    : null,
                onPrimaryAction: listing.isClosed || authorityBlocked
                    ? null
                    : listing.published
                    ? () => _openWhatsappSheet(data)
                    : () => _openBeforeYouPublish(data),
              ),
              if (authorityBlocked) ...[
                const SizedBox(height: 16),
                PermissionNeededCard(
                  onConfirmPermission: () => _openBeforeYouPublish(data),
                ),
              ],
              if (listing.published &&
                  !listing.isClosed &&
                  !authorityBlocked &&
                  hasAnyUpdates) ...[
                const SizedBox(height: 16),
                UpdatesNeededBanner(
                  portals: updateRequiredPortals,
                  socialPosts: updateRequiredSocial,
                  withdrawingSocialKey: _withdrawingSocialKey,
                  updatingPlacementKey: _updatingPlacementKey,
                  onTapPortal: (p) => _openPortalTray(data, p),
                  onOpenSocialPost: _openExternal,
                  onWithdrawSocial: (p) {
                    final channel = enabledChannels
                        .where((c) => c.placementChannelKey == p.channelKey)
                        .firstOrNull;
                    unawaited(_withdrawSocial(data, channel, p));
                  },
                  onUpdatePlacement: (channelKey, status) => unawaited(
                    _updatePlacementStatus(
                      data,
                      channelKey,
                      status,
                      toast: status == 'REMOVED'
                          ? 'Marked as deleted.'
                          : 'Marked as updated.',
                    ),
                  ),
                ),
              ],
              if (!listing.isClosed && !authorityBlocked) ...[
                const SizedBox(height: kiviloSectionGap),
                const KiviloSectionHeading(title: 'Share & post'),
                const SizedBox(height: 10),
                if (listing.published) ...[
                  QuickShareGroup(
                    data: data,
                    activeFlyerKey: _activeFlyerKey,
                    moreExpanded: _moreFormatsExpanded,
                    publicLink: listing.publicUrl,
                    unbrandedLink: _unbrandedLink(data),
                    onToggleMore: () => setState(
                      () => _moreFormatsExpanded = !_moreFormatsExpanded,
                    ),
                    onShareWithAgents: () => _shareFlyerWithCaption(
                      data,
                      flyerKey: 'cobroke_card',
                      format: 'bento',
                      mode: 'neutral',
                      fileName: 'kivilo-agent-flyer.jpg',
                      caption: _cobrokeFactSheetCopy(data),
                    ),
                    onCopyListingLink: () {
                      final link = listing.publicUrl?.trim();
                      if (link != null && link.isNotEmpty) {
                        unawaited(_copy(link, 'Listing link copied.'));
                      }
                    },
                    onCopyUnbrandedLink: () {
                      final link = _unbrandedLink(data);
                      if (link != null) {
                        unawaited(_copy(link, 'Unbranded link copied.'));
                      }
                    },
                    onSendToLandlord: () => _shareToLandlord(data),
                    onPrintablePdf: () => _shareFlyerWithCaption(
                      data,
                      flyerKey: 'pdf',
                      format: 'pdf',
                      mode: 'neutral',
                      fileName: 'kivilo-property-flyer.pdf',
                      caption: _cobrokeFactSheetCopy(data),
                    ),
                    onStoryPhotoCard: () => _shareFlyerWithCaption(
                      data,
                      flyerKey: 'story',
                      format: 'story',
                      mode: 'branded',
                      fileName: 'kivilo-story-card.jpg',
                      caption: _storyCaptionCopy(data),
                    ),
                    onPartnerAgentLink: () => _openPartnerLinksDrawer(data),
                    onConnectedAccounts: () => _openSocialChannelsDrawer(data),
                  ),
                  const SizedBox(height: 18),
                ],
                if (listing.published && enabledChannels.isNotEmpty) ...[
                  ConnectedAccountsSection(
                    channels: enabledChannels,
                    placements: data.placements,
                    postingSocialId: _postingSocialId,
                    withdrawingSocialKey: _withdrawingSocialKey,
                    updatingPlacementKey: _updatingPlacementKey,
                    onReviewAndPost: (ch) => _reviewAndPostSocial(data, ch),
                    onWithdraw: (ch, p) => _withdrawSocial(data, ch, p),
                    onConfirmRemoved: (p) => _confirmPlacementRemoved(data, p),
                    onUpdatePlacement: (channelKey, status) => unawaited(
                      _updatePlacementStatus(
                        data,
                        channelKey,
                        status,
                        toast: status == 'REMOVED'
                            ? 'Marked as deleted.'
                            : 'Marked as updated.',
                      ),
                    ),
                    onOpenUrl: _openExternal,
                    onManage: () => _openSocialChannelsDrawer(data),
                  ),
                  const SizedBox(height: 18),
                ],
                PortalsSection(
                  portals: portals,
                  isDraft: !listing.published,
                  onTapPortal: (p) => _openPortalTray(data, p),
                ),
                if (!listing.published) ...[
                  const SizedBox(height: 12),
                  DraftConnectedAccountsRow(
                    savedCount: enabledChannels.length,
                    onTap: () => _openSocialChannelsDrawer(data),
                  ),
                ],
              ],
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
                          label: Text(t.shareFloorPlan),
                        ),
                        OutlinedButton.icon(
                          onPressed: _exportingFloorPlan
                              ? null
                              : () => _saveFloorPlanToPhotos(data, imagePlan),
                          icon: const Icon(Icons.photo_outlined, size: 18),
                          label: Text(t.saveFloorPlanToPhotos),
                        ),
                      ],
                    ),
                  ],
              ],
              if (showActivity) ...[
                const SizedBox(height: kiviloSectionGap),
                ActivitySection(
                  data: data,
                  canSendOwnerStats: canSendOwnerStats,
                  onSendOwnerStats: () => _shareOwnerStats(data),
                  onReplyWhatsApp: (e) => _replyEnquiryWhatsApp(data, e),
                  onReplyEmail: (e) => _replyEnquiryEmail(data, e),
                  onCallEnquiry: (e) => _callEnquiry(data, e),
                  onCopyContact: (e) =>
                      _copy(e.contact, 'Copied contact for ${e.name}.'),
                ),
              ],
              if (listing.published && !listing.isClosed) ...[
                const SizedBox(height: 24),
                OutlinedButton.icon(
                  style: kiviloDangerOutlinedStyle(context),
                  onPressed: () => _openStopAdvertising(data),
                  icon: const Icon(Icons.do_not_disturb_on_outlined, size: 18),
                  label: const Text('Stop advertising'),
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}
