import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/screens/blast_channel_tray.dart';
import 'package:kivilo/screens/listing_blast_section.dart';
import 'package:kivilo/screens/social_channels_drawer.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/external_url.dart';
import 'package:kivilo/services/watermark_exporter.dart';
import 'package:kivilo/services/whatsapp_share.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

class _StubHttpAdapter implements HttpClientAdapter {
  _StubHttpAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);

  @override
  void close({bool force = false}) {}
}

Uint8List _tinyValidPngBytes() {
  final image = img.Image(width: 64, height: 64);
  img.fill(image, color: img.ColorRgb8(210, 220, 230));
  return Uint8List.fromList(img.encodePng(image));
}

class _FakeBlastV2Api extends Api {
  _FakeBlastV2Api({required this.workspace});

  PropertyListingWorkspace workspace;
  final List<Map<String, dynamic>> savedListingBodies = [];
  final List<Map<String, dynamic>> placementUpdates = [];
  final List<Map<String, dynamic>> stopCalls = [];
  final List<Map<String, dynamic>> flyerDownloads = [];
  final List<Map<String, dynamic>> socialPublishCalls = [];
  final List<String> socialWithdrawCalls = [];
  final List<Map<String, dynamic>> connectedChannels = [];
  final List<String> deletedChannelIds = [];
  final List<Map<String, dynamic>> createdCobrokeGrants = [];
  final List<String> revokedCobrokeGrantIds = [];

  @override
  Future<PropertyListingWorkspace> propertyListing(String propertyId) async =>
      workspace;

  @override
  Future<PropertyListingWorkspace> savePropertyListing(
    String propertyId,
    Map<String, dynamic> body,
  ) async {
    savedListingBodies.add(Map<String, dynamic>.from(body));
    final l = workspace.listing;
    final nextPublished = body.containsKey('published')
        ? body['published'] == true
        : l.published;
    final nextLicence = body.containsKey('agencyLicence')
        ? body['agencyLicence'] as String?
        : l.agencyLicence;
    final confirmedAuth = body['confirmExternalAuthority'] == true;
    final nextAuthCode = confirmedAuth
        ? 'EXTERNAL_SIGNED'
        : l.authorityFormCode;
    final nextAuthAt = confirmedAuth
        ? '2026-12-23T03:00:00Z'
        : l.authorityConfirmedAt;

    final reopenClosed = body['reopenClosed'] == true;
    final nextClosedReason = (nextPublished && reopenClosed)
        ? null
        : l.closedReason;
    final nextClosedAt = (nextPublished && reopenClosed) ? null : l.closedAt;
    final effectivePublished =
        nextClosedReason != null && !reopenClosed ? false : nextPublished;

    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: PropertyListingInfo(
        id: l.id ?? 'lst-v2',
        slug: l.slug ?? 'marina-2br',
        published: effectivePublished,
        listingType: body['listingType'] as String? ?? l.listingType,
        title: body['title'] as String? ?? l.title,
        askingPrice: body.containsKey('askingPrice')
            ? (body['askingPrice'] as num?)?.toInt()
            : l.askingPrice,
        bedrooms: body.containsKey('bedrooms')
            ? (body['bedrooms'] as num?)?.toInt()
            : l.bedrooms,
        bathrooms: body.containsKey('bathrooms')
            ? (body['bathrooms'] as num?)?.toInt()
            : l.bathrooms,
        areaSqft: body.containsKey('areaSqft')
            ? (body['areaSqft'] as num?)?.toInt()
            : l.areaSqft,
        furnishing: body.containsKey('furnishing')
            ? body['furnishing'] as String?
            : l.furnishing,
        availableFrom: body.containsKey('availableFrom')
            ? body['availableFrom'] as String?
            : l.availableFrom,
        description: body.containsKey('description')
            ? body['description'] as String?
            : l.description,
        whatsappNumber: body.containsKey('whatsappNumber')
            ? body['whatsappNumber'] as String?
            : l.whatsappNumber,
        agentName: body.containsKey('agentName')
            ? body['agentName'] as String?
            : l.agentName,
        agentCea: body.containsKey('agentCea')
            ? body['agentCea'] as String?
            : l.agentCea,
        agencyName: body.containsKey('agencyName')
            ? body['agencyName'] as String?
            : l.agencyName,
        publicUrl: l.publicUrl ?? 'https://my.kivilo.app/l/marina-2br',
        cobrokeUrl:
            l.cobrokeUrl ?? 'https://my.kivilo.app/l/marina-2br?mode=cobroke',
        agencyLicence: nextLicence,
        agencyPhone: body.containsKey('agencyPhone')
            ? body['agencyPhone'] as String?
            : l.agencyPhone,
        agencyAddress: body.containsKey('agencyAddress')
            ? body['agencyAddress'] as String?
            : l.agencyAddress,
        floorLevel: body.containsKey('floorLevel')
            ? body['floorLevel'] as String?
            : l.floorLevel,
        hideUnitNumber: body.containsKey('hideUnitNumber')
            ? body['hideUnitNumber'] == true
            : l.hideUnitNumber,
        publicAddress: l.publicAddress,
        authorityConfirmedAt: nextAuthAt,
        authorityFormCode: nextAuthCode,
        featuredAssetIds: l.featuredAssetIds,
        portalPhotoAssetIds: l.portalPhotoAssetIds,
        allowStagedOnPortals: body.containsKey('allowStagedOnPortals')
            ? body['allowStagedOnPortals'] == true
            : l.allowStagedOnPortals,
        closedReason: nextClosedReason,
        closedAt: nextClosedAt,
        portalHeadline: l.portalHeadline,
        portalCleanDescription: l.portalCleanDescription,
        whatsappCoBrokeCopy: l.whatsappCoBrokeCopy,
        whatsappOwnerProofCopy: l.whatsappOwnerProofCopy,
        whatsappOwnerUpdateCopy: l.whatsappOwnerUpdateCopy,
        withdrawalNoticeCopy: l.withdrawalNoticeCopy,
      ),
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      floorPlans: workspace.floorPlans,
      canEditFloorPlans: workspace.canEditFloorPlans,
      preflight: ListingPreflight(
        ready: true,
        hasBlocker: false,
        identityComplete: (nextLicence ?? '').isNotEmpty,
        missingIdentityFields:
            (nextLicence ?? '').isEmpty ? const ['agencyLicence'] : const [],
        authorityVerified: nextAuthCode != null,
        authoritySource: nextAuthCode,
        portalOriginalsCount: workspace.portalPhotos.length,
        stagedPhotosCount: workspace.showcasePhotos
            .where((p) => p.isVirtuallyStaged)
            .length,
        issues: const [],
      ),
      placements: workspace.placements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: workspace.cobrokeGrants,
      socialChannels: workspace.socialChannels,
    );
    return workspace;
  }

  @override
  Future<({ListingPlacement? placement, List<ListingPlacement> placements})>
  updateListingPlacement(
    String propertyId, {
    required String channelKey,
    required String status,
    String? externalUrl,
    bool includeExternalUrl = false,
    String? note,
  }) async {
    placementUpdates.add({
      'channelKey': channelKey,
      'status': status,
      'externalUrl': externalUrl,
      'includeExternalUrl': includeExternalUrl,
      'note': note,
    });
    ListingPlacement? updatedOne;
    final nextPlacements = workspace.placements.map((p) {
      if (p.channelKey != channelKey) return p;
      updatedOne = ListingPlacement(
        channelKey: p.channelKey,
        label: p.label,
        kind: p.kind,
        status: status,
        externalUrl: includeExternalUrl
            ? externalUrl
            : (externalUrl ?? p.externalUrl),
        externalId: p.externalId,
        blastedAt: status == 'LIVE' ? '2026-12-23T03:10:00Z' : p.blastedAt,
        removedAt: status == 'REMOVED' ? '2026-12-23T03:20:00Z' : p.removedAt,
        note: note ?? p.note,
      );
      return updatedOne!;
    }).toList();
    final l = workspace.listing;
    final liveLabels = nextPlacements
        .where((p) => p.isPortal && p.isLive)
        .map((p) => p.label)
        .toList();
    final nextOwnerUpdate = liveLabels.isEmpty
        ? l.whatsappOwnerUpdateCopy
        : 'Update for ${workspace.displayAddress}: Live portals: ${liveLabels.join(', ')}';
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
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
        whatsappOwnerUpdateCopy: nextOwnerUpdate,
        withdrawalNoticeCopy: l.withdrawalNoticeCopy,
      ),
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      floorPlans: workspace.floorPlans,
      canEditFloorPlans: workspace.canEditFloorPlans,
      preflight: workspace.preflight,
      placements: nextPlacements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: workspace.cobrokeGrants,
      socialChannels: workspace.socialChannels,
    );
    return (placement: updatedOne, placements: nextPlacements);
  }

  @override
  Future<StopMarketingResult> stopListingMarketing(
    String propertyId, {
    required String reason,
    bool autoWithdrawSocial = true,
  }) async {
    stopCalls.add({
      'reason': reason,
      'autoWithdrawSocial': autoWithdrawSocial,
    });
    final nextPlacements = workspace.placements.map((p) {
      if (p.isPortal && (p.isLive || p.needsUpdate)) {
        return ListingPlacement(
          channelKey: p.channelKey,
          label: p.label,
          kind: p.kind,
          status: 'REMOVAL_REQUIRED',
          externalUrl: p.externalUrl,
        );
      }
      return p;
    }).toList();
    final l = workspace.listing;
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: PropertyListingInfo(
        id: l.id,
        slug: l.slug,
        published: false,
        listingType: l.listingType,
        title: l.title,
        askingPrice: l.askingPrice,
        bedrooms: l.bedrooms,
        bathrooms: l.bathrooms,
        areaSqft: l.areaSqft,
        agencyName: l.agencyName,
        agencyLicence: l.agencyLicence,
        agentName: l.agentName,
        agentCea: l.agentCea,
        whatsappNumber: l.whatsappNumber,
        publicAddress: l.publicAddress,
        closedReason: reason,
        closedAt: '2026-12-23T03:30:00Z',
      ),
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      preflight: workspace.preflight,
      placements: nextPlacements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: const [],
      socialChannels: workspace.socialChannels,
    );
    return StopMarketingResult(
      ok: true,
      closedReason: reason,
      closedAt: '2026-12-23T03:30:00Z',
      placements: nextPlacements,
      autoWithdrawn: const ['Telegram Channel'],
      manualRemovalRequired: const ['PropertyGuru'],
      withdrawalNoticeCopy:
          'Update: ${workspace.displayAddress} is now rented. Please take down forwarded listings.',
    );
  }

  @override
  Future<Uint8List> downloadListingFlyer(
    String propertyId, {
    required String format,
    String mode = 'branded',
  }) async {
    flyerDownloads.add({'format': format, 'mode': mode});
    return Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xD9]);
  }

  @override
  Future<SocialPublishResult> publishListingSocial(
    String propertyId, {
    required String socialChannelId,
    String? caption,
    String assetFormat = 'bento',
  }) async {
    socialPublishCalls.add({
      'socialChannelId': socialChannelId,
      'caption': caption,
      'assetFormat': assetFormat,
    });
    final channel = workspace.socialChannels
        .where((c) => c.id == socialChannelId)
        .firstOrNull;
    final key = channel?.placementChannelKey ?? 'social:telegram:$socialChannelId';
    final placement = ListingPlacement(
      channelKey: key,
      label: channel?.displayName ?? 'Telegram',
      kind: 'social',
      status: 'LIVE',
      externalId: 'msg-42',
      externalUrl: 'https://t.me/d9rentals/42',
    );
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: workspace.listing,
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      preflight: workspace.preflight,
      placements: [
        ...workspace.placements.where((p) => p.channelKey != key),
        placement,
      ],
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: workspace.cobrokeGrants,
      socialChannels: workspace.socialChannels,
    );
    return SocialPublishResult(
      ok: true,
      placement: placement,
      externalId: 'msg-42',
      externalUrl: 'https://t.me/d9rentals/42',
    );
  }

  @override
  Future<SocialWithdrawResult> withdrawListingSocial(
    String propertyId, {
    required String channelKey,
  }) async {
    socialWithdrawCalls.add(channelKey);
    final nextPlacements = workspace.placements
        .map(
          (p) => p.channelKey == channelKey
              ? ListingPlacement(
                  channelKey: p.channelKey,
                  label: p.label,
                  kind: p.kind,
                  status: 'REMOVED',
                  externalUrl: p.externalUrl,
                  externalId: p.externalId,
                  removedAt: '2026-12-23T03:40:00Z',
                )
              : p,
        )
        .toList();
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: workspace.listing,
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      preflight: workspace.preflight,
      placements: nextPlacements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: workspace.cobrokeGrants,
      socialChannels: workspace.socialChannels,
    );
    return SocialWithdrawResult(
      ok: true,
      withdrawn: true,
      status: 'REMOVED',
      channelKey: channelKey,
    );
  }

  @override
  Future<List<SocialChannelItem>> listSocialChannels() async =>
      workspace.socialChannels;

  @override
  Future<SocialChannelItem> connectSocialChannel({
    required String provider,
    required String displayName,
    required String externalTargetId,
    required String token,
  }) async {
    connectedChannels.add({
      'provider': provider,
      'displayName': displayName,
      'externalTargetId': externalTargetId,
      'token': token,
    });
    final item = SocialChannelItem(
      id: 'soc-${connectedChannels.length + 10}',
      provider: provider,
      displayName: displayName,
      externalTargetId: externalTargetId,
      enabled: true,
    );
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: workspace.listing,
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      preflight: workspace.preflight,
      placements: workspace.placements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: workspace.cobrokeGrants,
      socialChannels: [...workspace.socialChannels, item],
    );
    return item;
  }

  @override
  Future<void> deleteSocialChannel(String id) async {
    deletedChannelIds.add(id);
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: workspace.listing,
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      preflight: workspace.preflight,
      placements: workspace.placements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: workspace.cobrokeGrants,
      socialChannels:
          workspace.socialChannels.where((c) => c.id != id).toList(),
    );
  }

  @override
  Future<CobrokeGrantItem> createCobrokeGrant(
    String propertyId, {
    required String cobrokeName,
    required String cobrokeCea,
    required String cobrokePhone,
    required String cobrokeAgencyName,
    required String cobrokeAgencyLicence,
    String? cobrokeAgencyPhone,
  }) async {
    createdCobrokeGrants.add({
      'cobrokeName': cobrokeName,
      'cobrokeCea': cobrokeCea,
      'cobrokePhone': cobrokePhone,
      'cobrokeAgencyName': cobrokeAgencyName,
      'cobrokeAgencyLicence': cobrokeAgencyLicence,
      'cobrokeAgencyPhone': ?cobrokeAgencyPhone,
    });
    final grant = CobrokeGrantItem(
      id: 'cb-${createdCobrokeGrants.length}',
      token: 'tok-cb-1',
      url: 'https://my.kivilo.app/l/cb/tok-cb-1',
      cobrokeName: cobrokeName,
      cobrokeCea: cobrokeCea,
      cobrokePhone: cobrokePhone,
      cobrokeAgencyName: cobrokeAgencyName,
      cobrokeAgencyLicence: cobrokeAgencyLicence,
      cobrokeAgencyPhone: cobrokeAgencyPhone,
      status: 'ACTIVE',
      createdAt: '2026-12-23T03:00:00Z',
    );
    workspace = PropertyListingWorkspace(
      propertyId: workspace.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      currency: workspace.currency,
      listing: workspace.listing,
      channels: workspace.channels,
      analytics: workspace.analytics,
      enquiries: workspace.enquiries,
      preflight: workspace.preflight,
      placements: workspace.placements,
      portalPhotos: workspace.portalPhotos,
      showcasePhotos: workspace.showcasePhotos,
      cobrokeGrants: [grant, ...workspace.cobrokeGrants],
      socialChannels: workspace.socialChannels,
    );
    return grant;
  }

  @override
  Future<void> revokeCobrokeGrant(String propertyId, String grantId) async {
    revokedCobrokeGrantIds.add(grantId);
  }
}

PropertyListingWorkspace _sampleWorkspace({
  bool published = false,
  String? agencyLicence = 'L3008022J',
  String? authorityFormCode = 'FORM_3',
  String? closedReason,
  List<ListingPlacement>? placements,
  List<ListingPreflightIssue> issues = const [],
}) => PropertyListingWorkspace(
  propertyId: 'prop-1',
  propertyAddress: '2 Marina Boulevard #28-04, Singapore 018987',
  country: 'SG',
  currency: 'SGD',
  listing: PropertyListingInfo(
    id: 'lst-1',
    slug: 'marina-2br',
    published: published,
    listingType: 'RENT',
    title: 'Bright High-Floor 2BR at Marina Bay',
    askingPrice: 6800,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1120,
    furnishing: 'FULLY_FURNISHED',
    floorLevel: 'HIGH_FLOOR',
    hideUnitNumber: true,
    publicAddress: '2 Marina Boulevard, High Floor, Singapore 018987',
    whatsappNumber: '+65 9123 4567',
    agentName: 'Alex Tan',
    agentCea: 'R012345A',
    agencyName: 'PropNex Realty Pte Ltd',
    agencyLicence: agencyLicence,
    agencyPhone: '+65 6820 8000',
    authorityConfirmedAt:
        authorityFormCode != null ? '2026-12-20T00:00:00Z' : null,
    authorityFormCode: authorityFormCode,
    publicUrl: 'https://my.kivilo.app/l/marina-2br',
    cobrokeUrl: 'https://my.kivilo.app/l/marina-2br?mode=cobroke',
    closedReason: closedReason,
    closedAt: closedReason != null ? '2026-12-23T03:00:00Z' : null,
    portalHeadline: 'High-Floor 2BR Condo near Downtown MRT',
    portalCleanDescription:
        'Bright 2-bedroom residence on a high floor with unblocked Marina Bay views.',
    whatsappCoBrokeCopy:
        'CO-BROKE FACT SHEET\n2 Marina Boulevard, High Floor\nS\$6,800/mo, 2 Bed, 2 Bath, 1,120 sqft\nAlex Tan, CEA R012345A, PropNex Realty, Licence L3008022J',
    whatsappOwnerProofCopy:
        'Hi landlord, your listing at 2 Marina Boulevard is now live: https://my.kivilo.app/l/marina-2br',
    whatsappOwnerUpdateCopy:
        'Update for 2 Marina Boulevard: 48 views and 3 enquiries so far.',
  ),
  channels: const [
    ListingChannel(
      key: 'whatsapp',
      label: 'WhatsApp',
      kind: 'share',
      trackedUrl: 'https://my.kivilo.app/l/marina-2br?src=wa',
    ),
    ListingChannel(
      key: 'cobroke',
      label: 'Co-broke',
      kind: 'share',
      trackedUrl: 'https://my.kivilo.app/l/marina-2br?mode=cobroke',
    ),
    ListingChannel(
      key: 'propertyguru',
      label: 'PropertyGuru',
      kind: 'portal',
      portalUrl: 'https://agentnet.propertyguru.com.sg/',
      portalCta: 'Open AgentNet',
      portalCopy: 'Clean PropertyGuru copy',
    ),
    ListingChannel(
      key: '99co',
      label: '99.co (syncs to SRX)',
      kind: 'portal',
      portalUrl: 'https://www.99.co/agents',
      portalCta: 'Open 99.co',
      portalCopy: 'Clean 99.co copy',
    ),
    ListingChannel(
      key: 'edgeprop',
      label: 'EdgeProp',
      kind: 'portal',
      portalUrl: 'https://www.edgeprop.sg/agent',
      portalCta: 'Open EdgeProp',
      portalCopy: 'Clean EdgeProp copy',
    ),
  ],
  analytics: const ListingAnalytics(
    totalViews: 48,
    uniqueVisitors: 32,
    photoClicks: 19,
    whatsappClicks: 6,
    callClicks: 2,
    enquiriesCount: 3,
  ),
  enquiries: const [
    ListingEnquiryItem(
      id: 'enq-1',
      source: 'whatsapp',
      sourceLabel: 'WhatsApp',
      name: 'Rachel Lim',
      contact: '+65 9888 7766',
      message: 'Is viewing available this Saturday afternoon?',
      createdAt: '2026-12-22T10:00:00Z',
    ),
  ],
  preflight: ListingPreflight(
    ready: agencyLicence != null && authorityFormCode != null,
    hasBlocker: false,
    identityComplete: agencyLicence != null,
    missingIdentityFields:
        agencyLicence == null ? const ['agencyLicence'] : const [],
    authorityVerified: authorityFormCode != null,
    authoritySource: authorityFormCode,
    portalOriginalsCount: 2,
    stagedPhotosCount: 1,
    issues: issues,
  ),
  placements: placements ??
      const [
        ListingPlacement(
          channelKey: 'propertyguru',
          label: 'PropertyGuru',
          kind: 'portal',
          status: 'PREPARED',
        ),
        ListingPlacement(
          channelKey: '99co',
          label: '99.co (syncs to SRX)',
          kind: 'portal',
          status: 'PREPARED',
        ),
        ListingPlacement(
          channelKey: 'edgeprop',
          label: 'EdgeProp',
          kind: 'portal',
          status: 'PREPARED',
        ),
      ],
  portalPhotos: const [
    ListingPhotoExportItem(
      id: 'ph-1',
      roomLabel: 'Living room',
      variant: 'ORIGINAL',
      isVirtuallyStaged: false,
      url: 'mem://living.jpg',
      fileName: '01-living.jpg',
    ),
    ListingPhotoExportItem(
      id: 'ph-2',
      roomLabel: 'Master bedroom',
      variant: 'ORIGINAL',
      isVirtuallyStaged: false,
      url: 'mem://master.jpg',
      fileName: '02-master.jpg',
    ),
  ],
  showcasePhotos: const [
    ListingPhotoExportItem(
      id: 'ph-3',
      roomLabel: 'Living room',
      variant: 'STAGED',
      isVirtuallyStaged: true,
      url: 'mem://living-staged.jpg',
      originalUrl: 'mem://living.jpg',
      fileName: '01-living-staged.jpg',
    ),
  ],
  socialChannels: const [
    SocialChannelItem(
      id: 'soc-1',
      provider: 'TELEGRAM_CHANNEL',
      displayName: 'Marina Bay Rentals',
      externalTargetId: '@marinabay_rentals',
      enabled: true,
    ),
  ],
);

void _assertNoForbiddenTypography(WidgetTester tester) {
  for (final element in find.byType(Text).evaluate()) {
    final textWidget = element.widget as Text;
    final value = textWidget.data ?? textWidget.textSpan?.toPlainText() ?? '';
    expect(value, isNot(contains('\u2014')), reason: 'Found em dash in "$value"');
    expect(value, isNot(contains('\u2013')), reason: 'Found en dash in "$value"');
    expect(value, isNot(contains('--')), reason: 'Found double hyphen in "$value"');
    expect(value, isNot(contains('\u00B7')), reason: 'Found middle dot in "$value"');
  }
}

void main() {
  tearDown(() {
    debugUrlLauncherOverride = null;
    debugPortalPhotoDownloaderOverride = null;
    WatermarkExporter.debugAlbumSaverOverride = null;
    WatermarkExporter.debugMultiFileSharerOverride = null;
    WatermarkExporter.debugCaptionCopierOverride = null;
  });

  group('V2 Models, WatermarkOptions & WhatsApp Phase 0 compliance', () {
    test('PropertyListingWorkspace.fromJson parses full V2 contract and legacy V1 fallback', () {
      final full = PropertyListingWorkspace.fromJson({
        'propertyId': 'prop-1',
        'propertyAddress': '2 Marina Boulevard #28-04',
        'country': 'SG',
        'currency': 'SGD',
        'listing': {
          'id': 'lst-1',
          'slug': 'marina-2br',
          'published': true,
          'listingType': 'RENT',
          'title': 'Marina Bay 2BR',
          'agencyLicence': 'L3008022J',
          'agencyPhone': '+65 6820 8000',
          'floorLevel': 'HIGH_FLOOR',
          'hideUnitNumber': true,
          'publicAddress': '2 Marina Boulevard, High Floor, Singapore 018987',
          'authorityConfirmedAt': '2026-12-20T00:00:00Z',
          'authorityFormCode': 'FORM_3',
          'featuredAssetIds': ['asset-1', 'asset-2'],
          'portalPhotoAssetIds': ['asset-1'],
          'allowStagedOnPortals': false,
          'closedReason': null,
          'closedAt': null,
          'lastPublishedRevisionAt': '2026-12-21T00:00:00Z',
          'preferredBlastChannels': ['propertyguru', '99co'],
          'portalHeadline': 'High-Floor 2BR near Downtown MRT',
          'portalCleanDescription': 'Clean portal description',
          'whatsappCoBrokeCopy': 'Co-broke copy',
          'whatsappOwnerProofCopy': 'Owner proof copy',
          'whatsappOwnerUpdateCopy': 'Owner update copy',
          'withdrawalNoticeCopy': 'Server withdrawal notice copy.',
        },
        'channels': [],
        'analytics': {'totalViews': 10},
        'enquiries': [],
        'preflight': {
          'ready': true,
          'hasBlocker': false,
          'identityComplete': true,
          'missingIdentityFields': [],
          'authorityVerified': true,
          'authoritySource': 'FORM_3',
          'portalOriginalsCount': 12,
          'stagedPhotosCount': 6,
          'issues': [
            {
              'id': 'i-1',
              'severity': 'WARN',
              'field': 'title',
              'message': 'Keep headline concise.',
              'suggestion': 'Trim to 80 characters.',
            },
          ],
        },
        'placements': [
          {
            'channelKey': 'propertyguru',
            'label': 'PropertyGuru',
            'kind': 'portal',
            'status': 'LIVE',
            'externalUrl': 'https://propertyguru.com.sg/listing/1',
          },
        ],
        'portalPhotos': [
          {
            'id': 'p-1',
            'roomLabel': 'Living',
            'variant': 'ORIGINAL',
            'isVirtuallyStaged': false,
            'url': 'https://cdn.example/1.jpg',
            'fileName': '01-living.jpg',
          },
        ],
        'showcasePhotos': [
          {
            'id': 'p-2',
            'roomLabel': 'Living',
            'variant': 'STAGED',
            'isVirtuallyStaged': true,
            'url': 'https://cdn.example/2.jpg',
            'originalUrl': 'https://cdn.example/1.jpg',
            'fileName': '01-living-staged.jpg',
          },
        ],
        'cobrokeGrants': [
          {
            'id': 'cb-1',
            'token': 'abc',
            'url': 'https://my.kivilo.app/l/cb/abc',
            'cobrokeName': 'Ben Koh',
            'cobrokeCea': 'R099999B',
            'cobrokePhone': '+65 9000 1111',
            'cobrokeAgencyName': 'ERA Realty',
            'cobrokeAgencyLicence': 'L3002382K',
            'status': 'ACTIVE',
            'createdAt': '2026-12-22T00:00:00Z',
          },
        ],
        'socialChannels': [
          {
            'id': 'soc-1',
            'provider': 'TELEGRAM_CHANNEL',
            'displayName': 'SG Prime',
            'externalTargetId': '@sgprime',
            'enabled': true,
          },
        ],
      });

      expect(full.listing.agencyLicence, 'L3008022J');
      expect(full.listing.floorLevel, 'HIGH_FLOOR');
      expect(full.listing.hideUnitNumber, isTrue);
      expect(full.listing.featuredAssetIds, ['asset-1', 'asset-2']);
      expect(full.listing.portalPhotoAssetIds, ['asset-1']);
      expect(full.listing.withdrawalNoticeCopy, 'Server withdrawal notice copy.');
      expect(full.displayAddress, '2 Marina Boulevard, High Floor, Singapore 018987');
      expect(full.preflight?.portalOriginalsCount, 12);
      expect(full.preflight?.stagedPhotosCount, 6);
      expect(full.preflight?.issues.single.severity, 'WARN');
      expect(full.placements.single.isLive, isTrue);
      expect(full.portalPhotos.single.fileName, '01-living.jpg');
      expect(full.showcasePhotos.single.originalUrl, 'https://cdn.example/1.jpg');
      expect(full.cobrokeGrants.single.cobrokeAgencyLicence, 'L3002382K');
      expect(full.socialChannels.single.providerLabel, 'Telegram');
      expect(full.socialChannels.single.placementChannelKey, 'social:telegram:soc-1');

      // Social placements with omitted kind still classify as social.
      final inferredSocial = ListingPlacement.fromJson({
        'channelKey': 'social:instagram:ig-9',
        'status': 'REMOVAL_REQUIRED',
      });
      expect(inferredSocial.isSocial, isTrue);
      expect(inferredSocial.isPortal, isFalse);

      // Legacy V1 response without any V2 fields must still parse cleanly,
      // including MY mandatory agencyPhone fallback.
      final legacy = PropertyListingWorkspace.fromJson({
        'propertyId': 'prop-old',
        'propertyAddress': '10 Jalan Ampang',
        'country': 'MY',
        'currency': 'MYR',
        'listing': {
          'published': false,
          'listingType': 'RENT',
          'title': 'Ampang Unit',
        },
        'channels': [],
        'analytics': {},
        'enquiries': [],
      });
      expect(legacy.listing.hideUnitNumber, isTrue);
      expect(legacy.listing.allowStagedOnPortals, isFalse);
      expect(legacy.displayAddress, '10 Jalan Ampang');
      expect(
        legacy.resolvedPreflight.missingIdentityFields,
        containsAll([
          'agentName',
          'agentCea',
          'whatsappNumber',
          'agencyName',
          'agencyLicence',
          'agencyPhone',
        ]),
      );
    });

    test('WatermarkOptions formats SG/MY particulars without corrupting MY prefixes or firm codes', () {
      const sgOptions = WatermarkOptions(
        agentName: 'Alex Tan',
        country: 'SG',
        branding: AgentBranding(
          agencyName: 'PropNex Realty',
          agencyLicence: 'L3008022J',
          ceaRegistration: 'R012345A',
          phone: '+65 9123 4567',
        ),
      );
      expect(sgOptions.lines, [
        'Alex Tan, CEA R012345A',
        'PropNex Realty, Licence L3008022J, +65 9123 4567',
      ]);

      // MY VEPM, EPM, E, VE, PM codes must never be wrapped into E(...),
      // REN/PEA/REA prefixes must never duplicate, and mobile + office phone stay distinct.
      for (final (rawReg, expectedReg, rawFirm) in const [
        ('REN12345', 'REN12345', 'VEPM(1)0123'),
        ('REN 12345', 'REN 12345', 'EPM(1)0123'),
        ('PEA12345', 'PEA12345', 'E(1)1439'),
        ('rea 9876', 'rea 9876', 'VE(1)0123'),
        ('23456', 'REN 23456', 'PM(1)0123'),
      ]) {
        final myOptions = WatermarkOptions(
          agentName: 'Farah Ali',
          country: 'MY',
          agencyPhone: '+60 3 2123 4567',
          branding: AgentBranding(
            agencyName: 'Hartamas Real Estate',
            agencyLicence: rawFirm,
            ceaRegistration: rawReg,
            phone: '+60 12 345 6789',
          ),
        );
        expect(myOptions.lines[0], 'Farah Ali, $expectedReg, +60 12 345 6789');
        expect(myOptions.lines[1], 'Hartamas Real Estate, $rawFirm, +60 3 2123 4567');
        expect(myOptions.lines[0], isNot(contains('REN REN')));
        expect(myOptions.lines[0], isNot(contains('REN PEA')));
        expect(myOptions.lines[1], isNot(contains('E(VEPM')));
        expect(myOptions.lines[1], isNot(contains('E(EPM')));
      }
    });

    test('whatsappListingMessage formats SG/MY particulars cleanly with distinct MY phones', () {
      final sg = whatsappListingMessage(
        address: '2 Marina Boulevard, High Floor',
        listingLink: 'https://my.kivilo.app/l/marina-2br?src=wa',
        headline: 'High-Floor 2BR',
        agentName: 'Alex Tan',
        agentCea: 'R012345A',
        agencyName: 'PropNex Realty',
        agencyLicence: 'L3008022J',
        contactPhone: '+65 9123 4567',
        country: 'SG',
      );
      expect(sg, contains('Alex Tan, CEA R012345A'));
      expect(sg, contains('PropNex Realty, Licence L3008022J, +65 9123 4567'));

      final my = whatsappListingMessage(
        address: '10 Jalan Ampang, High Floor',
        listingLink: 'https://my.kivilo.app/l/ampang?src=wa',
        agentName: 'Farah Ali',
        agentCea: 'REN23456',
        agencyName: 'Hartamas',
        agencyLicence: 'VEPM(1)0123',
        contactPhone: '+60 12 345 6789',
        agencyPhone: '+60 3 2123 4567',
        country: 'MY',
      );
      expect(my, contains('Farah Ali, REN23456, +60 12 345 6789'));
      expect(my, contains('Hartamas, VEPM(1)0123, +60 3 2123 4567'));
      expect(my, isNot(contains('REN REN')));
      expect(my, isNot(contains('E(VEPM')));

      final myPea = whatsappListingMessage(
        address: '10 Jalan Ampang, High Floor',
        listingLink: 'https://my.kivilo.app/l/ampang?src=wa',
        agentName: 'Farah Ali',
        agentCea: 'PEA12345',
        agencyName: 'Hartamas',
        agencyLicence: 'EPM(1)0456',
        contactPhone: '+60 12 345 6789',
        country: 'MY',
      );
      expect(myPea, contains('Farah Ali, PEA12345'));
      expect(myPea, contains('Hartamas, EPM(1)0456, +60 12 345 6789'));

      for (final msg in [sg, my, myPea]) {
        expect(msg, isNot(contains('\u2014')));
        expect(msg, isNot(contains('\u2013')));
        expect(msg, isNot(contains('--')));
        expect(msg, isNot(contains('\u00B7')));
      }
    });

    test('Api flyer byte-error decoding, clearable externalUrl, reopenClosed & social withdraw', () async {
      final recordedRequests = <({String method, String path, Object? data})>[];
      final dio = Dio(BaseOptions(baseUrl: 'https://api.example.test'));
      dio.httpClientAdapter = _StubHttpAdapter((options) async {
        recordedRequests.add((
          method: options.method,
          path: options.path,
          data: options.data,
        ));
        if (options.path.endsWith('/listing/flyer')) {
          final body = utf8.encode(
            jsonEncode({
              'error': 'invalid_state',
              'message': 'Add your agency licence before generating a flyer.',
            }),
          );
          return ResponseBody.fromBytes(
            body,
            400,
            headers: {
              Headers.contentTypeHeader: ['application/json'],
            },
          );
        }
        if (options.path.endsWith('/listing/placements')) {
          return ResponseBody.fromString(
            jsonEncode({
              'placement': {
                'channelKey': 'propertyguru',
                'label': 'PropertyGuru',
                'kind': 'portal',
                'status': 'LIVE',
                'externalUrl': null,
              },
              'placements': [
                {
                  'channelKey': 'propertyguru',
                  'label': 'PropertyGuru',
                  'kind': 'portal',
                  'status': 'LIVE',
                  'externalUrl': null,
                },
              ],
            }),
            200,
            headers: {
              Headers.contentTypeHeader: ['application/json'],
            },
          );
        }
        if (options.path.endsWith('/listing/publish-social') &&
            options.method == 'DELETE') {
          return ResponseBody.fromString(
            jsonEncode({
              'ok': true,
              'withdrawn': true,
              'status': 'REMOVED',
              'channelKey': 'social:telegram:soc-1',
            }),
            200,
            headers: {
              Headers.contentTypeHeader: ['application/json'],
            },
          );
        }
        return ResponseBody.fromString(
          jsonEncode({
            'propertyId': 'prop-1',
            'propertyAddress': '2 Marina Boulevard #28-04',
            'listing': {
              'published': true,
              'listingType': 'RENT',
              'title': 'Marina 2BR',
            },
            'channels': [],
            'analytics': {},
            'enquiries': [],
          }),
          200,
          headers: {
            Headers.contentTypeHeader: ['application/json'],
          },
        );
      });

      final api = Api(dio: dio, attachAuth: false);

      // 1. Byte-error JSON decoding surfaces real server message instead of Server error (400).
      await expectLater(
        api.downloadListingFlyer('prop-1', format: 'bento'),
        throwsA(
          isA<ApiFailure>().having(
            (e) => e.message,
            'message',
            'Add your agency licence before generating a flyer.',
          ),
        ),
      );

      // 2. Clearing externalUrl sends explicit externalUrl: null when includeExternalUrl is true.
      await api.updateListingPlacement(
        'prop-1',
        channelKey: 'propertyguru',
        status: 'LIVE',
        externalUrl: null,
        includeExternalUrl: true,
      );
      final placementBody = recordedRequests.last.data as Map<String, dynamic>;
      expect(placementBody.containsKey('externalUrl'), isTrue);
      expect(placementBody['externalUrl'], isNull);

      // 3. upsertPropertyListing sends required title and optional reopenClosed.
      await api.upsertPropertyListing(
        'prop-1',
        title: 'Marina 2BR',
        published: true,
        reopenClosed: true,
      );
      final upsertBody = recordedRequests.last.data as Map<String, dynamic>;
      expect(upsertBody['title'], 'Marina 2BR');
      expect(upsertBody['reopenClosed'], isTrue);

      // 4. withdrawListingSocial calls DELETE /listing/publish-social with channelKey.
      final withdrawRes = await api.withdrawListingSocial(
        'prop-1',
        channelKey: 'social:telegram:soc-1',
      );
      expect(withdrawRes.withdrawn, isTrue);
      expect(withdrawRes.status, 'REMOVED');
      expect(recordedRequests.last.method, 'DELETE');
      expect(
        recordedRequests.last.data,
        {'channelKey': 'social:telegram:soc-1'},
      );
    });

    test('saveOrderedAlbumBatch & shareFilesWithCopiedCaption work cleanly', () async {
      final saved = <({String name, String album, int length})>[];
      final count = await WatermarkExporter.saveOrderedAlbumBatch(
        [
          (bytes: Uint8List.fromList([1, 2, 3]), fileName: '01-living.jpg'),
          (bytes: Uint8List.fromList([4, 5]), fileName: '02-master.jpg'),
        ],
        albumName: 'Kivilo - 2 Marina Boulevard',
        saver: (bytes, {required name, required album}) async {
          saved.add((name: name, album: album, length: bytes.length));
        },
      );
      expect(count, 2);
      expect(saved.map((e) => e.name), ['01-living.jpg', '02-master.jpg']);
      expect(saved.every((e) => e.album == 'Kivilo - 2 Marina Boulevard'), isTrue);

      final callOrder = <String>[];
      String? copiedCaption;
      List<XFile>? sharedFiles;
      await WatermarkExporter.shareFilesWithCopiedCaption(
        files: [
          (bytes: Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xD9]), fileName: 'bento.jpg'),
        ],
        caption: 'CEA Co-Broke Copy',
        copyCaption: (caption) async {
          callOrder.add('copy');
          copiedCaption = caption;
        },
        sharer: (files) async {
          callOrder.add('share');
          sharedFiles = files;
        },
      );
      expect(callOrder, ['copy', 'share']);
      expect(copiedCaption, 'CEA Co-Broke Copy');
      expect(sharedFiles?.length, 1);
      expect(sharedFiles!.first.mimeType, 'image/jpeg');
    });
  });

  group('4-Phase Mobile-First Marketing Blast UX', () {
    testWidgets('Phase 1 -> Phase 2 Pre-Flight quick-fix -> Live Phase 3 Blast Queue', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeBlastV2Api(
        workspace: _sampleWorkspace(
          published: false,
          agencyLicence: null,
          authorityFormCode: null,
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Phase 1 readiness header checks
      expect(find.text('2 Marina Boulevard, High Floor, Singapore 018987'), findsOneWidget);
      expect(find.text('S\$6,800/mo'), findsOneWidget);
      expect(find.text('2 clean portal originals'), findsOneWidget);
      expect(find.text('1 staged'), findsOneWidget);
      expect(find.text('Prepare Marketing Blast'), findsOneWidget);
      _assertNoForbiddenTypography(tester);

      // Tap Prepare Marketing Blast -> Phase 2 Pre-Flight Drawer
      await tester.tap(find.text('Prepare Marketing Blast'));
      await tester.pumpAndSettle();

      expect(find.text('Pre-Flight Check'), findsOneWidget);
      expect(find.text('CEA Identity'), findsOneWidget);
      expect(find.text('Authority to Market'), findsOneWidget);
      expect(find.text('Clean Portal Originals'), findsOneWidget);
      expect(find.text('Portal Copy Check'), findsOneWidget);

      // Inline agency licence fix + 1-tap owner authority confirmation
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency licence (e.g. L3008022J)'),
        'L3008022J',
      );
      await tester.tap(find.text('I hold signed owner authority'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Publish & Open Blast Queue'));
      await tester.pumpAndSettle();

      expect(api.savedListingBodies.length, 1);
      expect(api.savedListingBodies.first['published'], isTrue);
      expect(api.savedListingBodies.first['agencyLicence'], 'L3008022J');
      expect(api.savedListingBodies.first['confirmExternalAuthority'], isTrue);

      // Now in Phase 3 live 3-Wave Blast Queue!
      expect(find.text('Open Blast Queue'), findsOneWidget);
      expect(find.text('Blast Queue'), findsOneWidget);
      expect(find.text('1 of 4 live'), findsOneWidget);
      expect(find.text('Wave 1'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Wave 2'),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Wave 2'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Wave 3'),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Wave 3'), findsOneWidget);
    });

    testWidgets('Phase 3 Wave 1 share, Wave 2 BlastChannelTray album + Mark Live, Wave 3 Social', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };
      debugPortalPhotoDownloaderOverride = (url) async =>
          Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xD9]);

      final savedAlbums = <String>[];
      WatermarkExporter.debugAlbumSaverOverride =
          (bytes, {required name, required album}) async {
            savedAlbums.add('$album/$name');
          };

      final sharedCaptions = <String>[];
      final sharedFileCounts = <int>[];
      WatermarkExporter.debugCaptionCopierOverride = (caption) async {
        sharedCaptions.add(caption);
      };
      WatermarkExporter.debugMultiFileSharerOverride = (files) async {
        sharedFileCounts.add(files.length);
      };

      final api = _FakeBlastV2Api(
        workspace: _sampleWorkspace(published: true),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Wave 1: Co-Broke Bento Flyer + Fact Sheet copies caption & shares neutral flyer
      await tester.scrollUntilVisible(
        find.text('Co-Broke Bento Flyer + Fact Sheet'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Co-Broke Bento Flyer + Fact Sheet'));
      await tester.pumpAndSettle();
      expect(api.flyerDownloads.length, 1);
      expect(api.flyerDownloads.first['format'], 'bento');
      expect(api.flyerDownloads.first['mode'], 'neutral');
      expect(sharedCaptions.single, contains('Licence L3008022J'));
      expect(sharedFileCounts.single, 1);

      // Wave 1: Warm / Opt-In Client opens WhatsApp with tracked URL & CEA particulars
      await tester.scrollUntilVisible(
        find.text('Warm / Opt-In Client'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      ScaffoldMessenger.of(
        tester.element(find.byType(ListingBlastSection)),
      ).clearSnackBars();
      await tester.ensureVisible(find.text('Warm / Opt-In Client'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Warm / Opt-In Client'));
      await tester.pumpAndSettle();
      expect(launched.single.host, 'wa.me');
      expect(
        launched.single.queryParameters['text'],
        contains('https://my.kivilo.app/l/marina-2br?src=wa'),
      );
      expect(
        launched.single.queryParameters['text'],
        contains('Licence L3008022J'),
      );

      // Wave 2: Tap PropertyGuru -> BlastChannelTray
      await tester.scrollUntilVisible(
        find.text('PropertyGuru'),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('PropertyGuru'));
      await tester.pumpAndSettle();

      expect(
        find.text('Save 2 Clean Originals to "Kivilo - 2 Marina Boulevard" Album'),
        findsOneWidget,
      );
      await tester.tap(
        find.text('Save 2 Clean Originals to "Kivilo - 2 Marina Boulevard" Album'),
      );
      await tester.pumpAndSettle();

      expect(savedAlbums, [
        'Kivilo - 2 Marina Boulevard/01-living.jpg',
        'Kivilo - 2 Marina Boulevard/02-master.jpg',
      ]);
      expect(
        find.text('Saved 2 Clean Originals to "Kivilo - 2 Marina Boulevard"'),
        findsOneWidget,
      );

      // Mark Live inside BlastChannelTray
      await tester.tap(find.text('Mark Live'));
      await tester.pumpAndSettle();
      expect(api.placementUpdates.last['channelKey'], 'propertyguru');
      expect(api.placementUpdates.last['status'], 'LIVE');

      // Progress updates to 2 of 4 live!
      await tester.scrollUntilVisible(
        find.text('2 of 4 live'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('2 of 4 live'), findsOneWidget);

      // Owner Update immediately includes newly live PropertyGuru.
      await tester.scrollUntilVisible(
        find.text('Send Owner Update'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Send Owner Update'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Send Owner Update'));
      await tester.pumpAndSettle();
      expect(launched.last.host, 'wa.me');
      expect(launched.last.queryParameters['text'], contains('PropertyGuru'));

      // Scroll back up to Wave 3: Official Social Auto-Post passes caption: null, flips to Live + Withdraw
      await tester.scrollUntilVisible(
        find.text('Auto-Post'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Auto-Post'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Auto-Post'));
      await tester.pumpAndSettle();
      expect(api.socialPublishCalls.single['socialChannelId'], 'soc-1');
      expect(api.socialPublishCalls.single['caption'], isNull);

      // Now shows Live pill, Open post, and Withdraw (never double-posting)
      expect(find.text('Open post'), findsOneWidget);
      expect(find.text('Withdraw'), findsOneWidget);
      expect(find.text('Auto-Post'), findsNothing);

      await tester.tap(find.text('Withdraw'));
      await tester.pumpAndSettle();
      expect(api.socialWithdrawCalls, ['social:telegram:soc-1']);
      expect(find.text('Auto-Post'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('Connect Telegram / Social Channel'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Connect Telegram / Social Channel'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Connect Telegram / Social Channel'));
      await tester.pumpAndSettle();
      expect(find.text('Official social channels'), findsOneWidget);
      await tester.tap(find.text('Done'));
      await tester.pumpAndSettle();
    });

    testWidgets('Phase 4 Amber Update Banner, Stop Marketing Pull Down & Closed State Banner', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeBlastV2Api(
        workspace: _sampleWorkspace(
          published: true,
          placements: const [
            ListingPlacement(
              channelKey: 'propertyguru',
              label: 'PropertyGuru',
              kind: 'portal',
              status: 'UPDATE_REQUIRED',
            ),
          ],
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

      // Scroll to Phase 4: Amber update banner, Analytics, Enquiries, Stop Marketing
      await tester.scrollUntilVisible(
        find.text('Refresh PropertyGuru'),
        280,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Refresh PropertyGuru'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('Reply on WhatsApp'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Send Owner Update'), findsOneWidget);
      expect(find.text('Reply on WhatsApp'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('Stop Marketing (Pull Down)'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Stop Marketing (Pull Down)'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Stop Marketing (Pull Down)'));
      await tester.pumpAndSettle();

      expect(find.text('Rented'), findsOneWidget);
      expect(find.text('Sold'), findsOneWidget);
      expect(find.text('Option issued'), findsOneWidget);
      expect(find.text('Owner withdrew'), findsOneWidget);
      expect(find.text('Agreement ended'), findsOneWidget);

      await tester.tap(find.text('Stop marketing now'));
      await tester.pumpAndSettle();

      expect(api.stopCalls.single['reason'], 'RENTED');
      expect(api.stopCalls.single['autoWithdrawSocial'], isTrue);

      // Scroll back to top -> Closed State Banner with portal removal guidance
      await tester.scrollUntilVisible(
        find.text('Stopped marketing: Rented'),
        -350,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Stopped marketing: Rented'), findsOneWidget);
      expect(find.text('Open portal'), findsOneWidget);
      expect(find.text('Confirm removed'), findsOneWidget);
      expect(find.text('Copy takedown notice'), findsOneWidget);
      expect(find.text('Start new campaign'), findsOneWidget);

      await tester.tap(find.text('Confirm removed'));
      await tester.pumpAndSettle();
      expect(api.placementUpdates.last['status'], 'REMOVED');
    });

    testWidgets('320x640 compact viewport @ 1.5x text scale in Dark & Light modes has zero overflow', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      for (final (label, theme) in [
        ('dark', buildKiviloDarkTheme()),
        ('light', buildKiviloTheme()),
      ]) {
        final api = _FakeBlastV2Api(
          workspace: _sampleWorkspace(
            published: true,
            placements: const [
              ListingPlacement(
                channelKey: 'propertyguru',
                label: 'PropertyGuru',
                kind: 'portal',
                status: 'UPDATE_REQUIRED',
              ),
              ListingPlacement(
                channelKey: '99co',
                label: '99.co (syncs to SRX)',
                kind: 'portal',
                status: 'LIVE',
              ),
            ],
          ),
        );

        await tester.pumpWidget(
          MaterialApp(
            key: ValueKey('compact-$label'),
            theme: theme,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: const TextScaler.linear(1.5),
              ),
              child: child!,
            ),
            home: Scaffold(
              body: ListingBlastSection(propertyId: 'prop-1', api: api),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull, reason: 'Overflow in $label mode');
        _assertNoForbiddenTypography(tester);

        // Scroll through the entire screen to ensure every wave & tracker renders cleanly.
        await tester.scrollUntilVisible(
          find.text('Stop Marketing (Pull Down)'),
          220,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        expect(
          tester.takeException(),
          isNull,
          reason: 'Overflow after scroll in $label mode',
        );
        _assertNoForbiddenTypography(tester);
      }
    });

    testWidgets('Pre-Flight MY full identity inline fix resolves deadlock & avoids unit leak on empty title', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final myWorkspace = PropertyListingWorkspace(
        propertyId: 'prop-my',
        propertyAddress: '10 Jalan Ampang #18-05, 50450 Kuala Lumpur',
        country: 'MY',
        currency: 'MYR',
        listing: const PropertyListingInfo(
          id: 'lst-my',
          slug: 'ampang-2br',
          published: false,
          listingType: 'RENT',
          title: '',
          askingPrice: 4500,
          hideUnitNumber: true,
          publicAddress: '10 Jalan Ampang, High Floor, 50450 Malaysia',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
        preflight: const ListingPreflight(
          ready: false,
          hasBlocker: true,
          identityComplete: false,
          missingIdentityFields: [
            'agentName',
            'agentCea',
            'whatsappNumber',
            'agencyName',
            'agencyLicence',
            'agencyPhone',
          ],
          authorityVerified: false,
          portalOriginalsCount: 2,
          issues: [
            ListingPreflightIssue(
              id: 'missing_agentName',
              severity: 'BLOCK',
              field: 'agentName',
              message: 'Add your registered name before publishing.',
            ),
            ListingPreflightIssue(
              id: 'missing_whatsappNumber',
              severity: 'BLOCK',
              field: 'whatsappNumber',
              message: 'Add your mobile contact number before publishing.',
            ),
            ListingPreflightIssue(
              id: 'missing_agencyPhone',
              severity: 'BLOCK',
              field: 'agencyPhone',
              message: 'Add your firm office phone number before publishing.',
            ),
            ListingPreflightIssue(
              id: 'missing_owner_authority',
              severity: 'BLOCK',
              field: 'authority',
              message: 'Confirm written owner authority.',
            ),
          ],
        ),
      );
      final api = _FakeBlastV2Api(workspace: myWorkspace);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-my', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Prepare Marketing Blast'));
      await tester.pumpAndSettle();

      // Check 4 Portal Copy Check must NOT duplicate identity/authority blockers as stale red blockers.
      expect(find.text('Headline and description pass portal hygiene checks.'), findsOneWidget);

      // Publish button is disabled while identity/authority are missing.
      final publishBtnBefore = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Publish & Open Blast Queue'),
      );
      expect(publishBtnBefore.onPressed, isNull);

      // Fill all 6 mandatory MY identity fields inline.
      await tester.enterText(
        find.widgetWithText(TextField, 'Agent name'),
        'Farah Ali',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'REN / PEA registration'),
        'REN23456',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'WhatsApp / contact number'),
        '+60 12 345 6789',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency name'),
        'Hartamas Real Estate',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency firm licence (e.g. E(1)1234)'),
        'VEPM(1)0123',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency office phone'),
        '+60 3 2123 4567',
      );
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.text('I hold signed owner authority'));
      await tester.tap(find.text('I hold signed owner authority'));
      await tester.pumpAndSettle();

      // Now Publish is enabled and submits all 6 fields + safe displayAddress (never #18-05)!
      await tester.tap(find.text('Publish & Open Blast Queue'));
      await tester.pumpAndSettle();

      expect(api.savedListingBodies.length, 1);
      final body = api.savedListingBodies.single;
      expect(body['agentName'], 'Farah Ali');
      expect(body['agentCea'], 'REN23456');
      expect(body['whatsappNumber'], '+60 12 345 6789');
      expect(body['agencyName'], 'Hartamas Real Estate');
      expect(body['agencyLicence'], 'VEPM(1)0123');
      expect(body['agencyPhone'], '+60 3 2123 4567');
      expect(body['title'], '10 Jalan Ampang, High Floor, 50450 Malaysia');
      expect(body['title'], isNot(contains('#18-05')));
      expect(body.containsKey('reopenClosed'), isFalse);
    });

    testWidgets('Closed listing edit stays closed, Start new campaign uses Edit -> Pre-Flight with reopenClosed, and social removal skips BlastChannelTray', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      final closedWorkspace = PropertyListingWorkspace(
        propertyId: 'prop-1',
        propertyAddress: '2 Marina Boulevard #28-04, Singapore 018987',
        country: 'SG',
        currency: 'SGD',
        listing: const PropertyListingInfo(
          id: 'lst-1',
          slug: 'marina-2br',
          published: false,
          listingType: 'RENT',
          title: '',
          askingPrice: 6800,
          hideUnitNumber: true,
          publicAddress: '2 Marina Boulevard, High Floor, Singapore 018987',
          whatsappNumber: '+65 9123 4567',
          agentName: 'Alex Tan',
          agentCea: 'R012345A',
          agencyName: 'PropNex Realty',
          agencyLicence: 'L3008022J',
          authorityConfirmedAt: '2026-12-20T00:00:00Z',
          authorityFormCode: 'FORM_3',
          closedReason: 'RENTED',
          closedAt: '2026-12-23T03:00:00Z',
          withdrawalNoticeCopy: 'Official server withdrawal notice for Marina Bay.',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
        placements: const [
          ListingPlacement(
            channelKey: 'social:instagram:ig-1',
            label: 'Instagram Pro',
            kind: 'social',
            status: 'REMOVAL_REQUIRED',
            externalUrl: 'https://instagram.com/p/abc123',
            note: 'Remove this post directly in the Instagram app.',
          ),
        ],
      );
      final api = _FakeBlastV2Api(workspace: closedWorkspace);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Social REMOVAL_REQUIRED shows Open post (not Open portal / BlastChannelTray) + Confirm removed.
      expect(find.text('Open post'), findsOneWidget);
      expect(find.text('Open portal'), findsNothing);
      await tester.tap(find.text('Open post'));
      await tester.pumpAndSettle();
      expect(launched.single.toString(), 'https://instagram.com/p/abc123');

      // Copy takedown notice uses server withdrawalNoticeCopy.
      String? copiedText;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            copiedText = (call.arguments as Map)['text'] as String?;
          }
          return null;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );
      await tester.tap(find.text('Copy takedown notice'));
      await tester.pumpAndSettle();
      expect(copiedText, 'Official server withdrawal notice for Marina Bay.');

      // Editing details directly keeps listing closed and never sends reopenClosed or #28-04.
      await tester.scrollUntilVisible(
        find.text('Edit details'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Edit details'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save details'));
      await tester.pumpAndSettle();
      expect(api.savedListingBodies.last['published'], isFalse);
      expect(api.savedListingBodies.last.containsKey('reopenClosed'), isFalse);
      expect(
        api.savedListingBodies.last['title'],
        '2 Marina Boulevard, High Floor, Singapore 018987',
      );

      // Start new campaign warns about the 1 unconfirmed removal, then opens Edit Details -> Pre-Flight.
      await tester.scrollUntilVisible(
        find.text('Start new campaign'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Start new campaign'));
      await tester.pumpAndSettle();
      expect(find.text('1 unconfirmed external removal remaining'), findsOneWidget);
      await tester.tap(find.text('Continue anyway'));
      await tester.pumpAndSettle();
      expect(find.text('Continue to Pre-Flight'), findsOneWidget);
      await tester.tap(find.text('Continue to Pre-Flight'));
      await tester.pumpAndSettle();

      expect(api.savedListingBodies.last['published'], isFalse);
      expect(api.savedListingBodies.last.containsKey('reopenClosed'), isFalse);

      expect(find.text('Pre-Flight Check'), findsOneWidget);
      await tester.tap(find.text('Publish & Open Blast Queue'));
      await tester.pumpAndSettle();
      expect(api.savedListingBodies.last['published'], isTrue);
      expect(api.savedListingBodies.last['reopenClosed'], isTrue);
    });

    testWidgets('BlastChannelTray staged pill, zero-saved error, OPENED persistence, clearable URL & iProperty fallback', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      final samplePng = _tinyValidPngBytes();
      final savedPhotos = <({String name, Uint8List bytes})>[];
      WatermarkExporter.debugAlbumSaverOverride =
          (bytes, {required name, required album}) async {
            savedPhotos.add((name: name, bytes: bytes));
          };

      final stagedWorkspace = PropertyListingWorkspace(
        propertyId: 'prop-my',
        propertyAddress: '10 Jalan Ampang, Kuala Lumpur',
        country: 'MY',
        currency: 'MYR',
        listing: const PropertyListingInfo(
          id: 'lst-my',
          slug: 'ampang-2br',
          published: true,
          listingType: 'RENT',
          title: 'Ampang 2BR',
          allowStagedOnPortals: true,
          publicAddress: '10 Jalan Ampang, High Floor, 50450 Malaysia',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
        placements: const [
          ListingPlacement(
            channelKey: 'iproperty',
            label: 'iProperty',
            kind: 'portal',
            status: 'PREPARED',
            externalUrl: 'https://www.iproperty.com.my/property/123',
          ),
        ],
        portalPhotos: const [
          ListingPhotoExportItem(
            id: 'ph-1',
            roomLabel: 'Living room',
            variant: 'ORIGINAL',
            isVirtuallyStaged: false,
            url: 'mem://orig.png',
            fileName: '01-living.jpg',
          ),
          ListingPhotoExportItem(
            id: 'ph-2',
            roomLabel: 'Living room',
            variant: 'STAGED',
            isVirtuallyStaged: true,
            url: 'mem://staged.png',
            fileName: '02-living-staged.jpg',
          ),
        ],
      );
      final api = _FakeBlastV2Api(workspace: stagedWorkspace);
      List<ListingPlacement>? observedPlacements;

      // 1. Zero downloaded bytes must NOT mark Step 1 green.
      debugPortalPhotoDownloaderOverride = (url) async => Uint8List(0);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showBlastChannelTray(
                  context: context,
                  api: api,
                  workspace: stagedWorkspace,
                  placement: stagedWorkspace.placements.single,
                  onPlacementsChanged: (next) => observedPlacements = next,
                ),
                child: const Text('Open tray'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open tray'));
      await tester.pumpAndSettle();

      // Label says "Save 2 Portal Photos..." (not Clean Originals) when staged included.
      expect(
        find.text('Save 2 Portal Photos to "Kivilo - 10 Jalan Ampang" Album'),
        findsOneWidget,
      );
      await tester.tap(
        find.text('Save 2 Portal Photos to "Kivilo - 10 Jalan Ampang" Album'),
      );
      await tester.pumpAndSettle();
      expect(
        find.textContaining('Could not download any photos'),
        findsOneWidget,
      );
      expect(find.textContaining('Saved 0'), findsNothing);

      // 2. Valid PNG bytes compose "Virtually staged" pill onto staged photo.
      debugPortalPhotoDownloaderOverride = (url) async => samplePng;
      await tester.tap(
        find.text('Save 2 Portal Photos to "Kivilo - 10 Jalan Ampang" Album'),
      );
      for (var i = 0; i < 40 && savedPhotos.length < 2; i++) {
        await tester.pump();
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 25)),
        );
      }
      await tester.pumpAndSettle();
      expect(savedPhotos.length, 2);
      // Original stays unmodified; staged photo is re-encoded as JPEG with pill!
      expect(savedPhotos[0].bytes, samplePng);
      expect(savedPhotos[1].bytes, isNot(equals(samplePng)));
      expect(savedPhotos[1].bytes[0], 0xFF);
      expect(savedPhotos[1].bytes[1], 0xD8);

      // 3. iProperty fallback URL opens https://www.iproperty.com.my/ and notifies OPENED immediately.
      await tester.tap(find.text('Open iProperty'));
      await tester.pumpAndSettle();
      expect(launched.last.toString(), 'https://www.iproperty.com.my/');
      expect(observedPlacements?.single.status, 'OPENED');

      // 4. Open saved listing button opens the saved externalUrl.
      await tester.scrollUntilVisible(
        find.text('Open saved listing'),
        150,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.tap(find.text('Open saved listing'));
      await tester.pumpAndSettle();
      expect(
        launched.last.toString(),
        'https://www.iproperty.com.my/property/123',
      );

      // 5. Clearing externalUrl and tapping Mark Live sends includeExternalUrl: true, externalUrl: null.
      await tester.enterText(
        find.widgetWithText(TextField, 'Live portal link (optional)'),
        '',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mark Live'));
      await tester.pumpAndSettle();
      expect(api.placementUpdates.last['status'], 'LIVE');
      expect(api.placementUpdates.last['includeExternalUrl'], isTrue);
      expect(api.placementUpdates.last['externalUrl'], isNull);
    });

    testWidgets('SocialChannelsDrawer validates input, shows Telegram hint, confirms delete & persists via onChanged', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeBlastV2Api(workspace: _sampleWorkspace(published: true));
      List<SocialChannelItem>? propagated;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showSocialChannelsDrawer(
                  context: context,
                  api: api,
                  initialChannels: api.workspace.socialChannels,
                  onChanged: (next) => propagated = next,
                ),
                child: const Text('Open social'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open social'));
      await tester.pumpAndSettle();

      // Telegram setup hint is visible.
      expect(
        find.text('Add your bot as channel admin first.'),
        findsOneWidget,
      );

      // Client-side validation rejects short target & short token.
      await tester.enterText(
        find.widgetWithText(TextField, 'Display name'),
        'D10 Homes',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Channel username or chat ID'),
        'a',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Telegram Bot token'),
        'short',
      );
      await tester.tap(find.text('Connect channel'));
      await tester.pumpAndSettle();
      expect(api.connectedChannels, isEmpty);
      expect(find.textContaining('at least 2 characters'), findsOneWidget);

      await tester.enterText(
        find.widgetWithText(TextField, 'Channel username or chat ID'),
        '@d10_homes',
      );
      await tester.tap(find.text('Connect channel'));
      await tester.pumpAndSettle();
      expect(api.connectedChannels, isEmpty);
      expect(find.textContaining('at least 8 characters'), findsOneWidget);

      // Valid input connects and propagates immediately via onChanged before Done is tapped.
      await tester.enterText(
        find.widgetWithText(TextField, 'Telegram Bot token'),
        '123456:ABCDEFGH_TOKEN',
      );
      await tester.tap(find.text('Connect channel'));
      await tester.pumpAndSettle();
      expect(api.connectedChannels.length, 1);
      expect(propagated?.length, 2);

      // Delete asks for confirmation first; Cancel keeps channel, Disconnect removes it.
      await tester.tap(find.byTooltip('Disconnect channel').first);
      await tester.pumpAndSettle();
      expect(find.text('Disconnect channel?'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(api.deletedChannelIds, isEmpty);

      await tester.tap(find.byTooltip('Disconnect channel').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Disconnect'));
      await tester.pumpAndSettle();
      expect(api.deletedChannelIds, ['soc-1']);
      expect(propagated?.length, 1);

      // Dismissing without tapping Done (simulating swipe/back) still kept propagated state.
      Navigator.of(tester.element(find.text('Official social channels'))).pop();
      await tester.pumpAndSettle();
      expect(propagated?.length, 1);
    });

    testWidgets('CobrokeGrantsDrawer propagates created grant via onChanged even on swipe/back dismiss', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _FakeBlastV2Api(workspace: _sampleWorkspace(published: true));

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('Authorised Co-Broke Card'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Authorised Co-Broke Card'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Authorised Co-Broke Card'));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.widgetWithText(TextField, 'Partner agent name'),
        'Ben Koh',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'CEA number'),
        'R099999B',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Phone'),
        '+65 9000 1111',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency name'),
        'ERA Realty',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency licence'),
        'L3002382K',
      );
      await tester.tap(find.text('Create & Copy Link'));
      await tester.pumpAndSettle();
      expect(api.createdCobrokeGrants.length, 1);

      // Dismiss without tapping Done (null pop result) -> parent still shows Co-Broke Cards (1).
      Navigator.of(tester.element(find.text('Authorised Co-Broke Cards'))).pop();
      await tester.pumpAndSettle();
      expect(find.text('Co-Broke Cards (1)'), findsOneWidget);
    });
  });

  group('Round 2 P1 Surgical Fixes (Mobile Edge Cases)', () {
    testWidgets('P1 #4: Published listing with expired/missing authority shows amber warning and gates Wave 1/2/3 until renewed', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final launched = <Uri>[];
      debugUrlLauncherOverride = (uri, {mode = LaunchMode.platformDefault}) async {
        launched.add(uri);
        return true;
      };

      final api = _FakeBlastV2Api(
        workspace: _sampleWorkspace(
          published: true,
          authorityFormCode: null,
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.text(
          'Owner authority expired or missing. Renew authority before sharing or reposting.',
        ),
        findsOneWidget,
      );
      expect(find.text('Renew authority'), findsOneWidget);
      _assertNoForbiddenTypography(tester);

      // Wave 1 actions are disabled while authority is expired/missing.
      await tester.scrollUntilVisible(
        find.text('Owner Launch Proof'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Owner Launch Proof'));
      await tester.pumpAndSettle();
      expect(launched, isEmpty);

      final neutralBtn = tester.widget<OutlinedButton>(
        find.widgetWithText(OutlinedButton, 'Neutral Co-Broke Link'),
      );
      expect(neutralBtn.onPressed, isNull);

      // Wave 2 portal tap does not open BlastChannelTray.
      await tester.scrollUntilVisible(
        find.text('PropertyGuru'),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('PropertyGuru'));
      await tester.pumpAndSettle();
      expect(find.text('Copy Headline'), findsNothing);

      // Wave 3 Auto-Post and flyers are disabled.
      await tester.scrollUntilVisible(
        find.text('Auto-Post'),
        220,
        scrollable: find.byType(Scrollable).first,
      );
      final autoPostBtn = tester.widget<OutlinedButton>(
        find.widgetWithText(OutlinedButton, 'Auto-Post'),
      );
      expect(autoPostBtn.onPressed, isNull);
      await tester.tap(find.text('Share A4 Co-Broke PDF'));
      await tester.pumpAndSettle();
      expect(api.flyerDownloads, isEmpty);

      // Renew authority via Pre-Flight Check -> warning disappears and Wave 1/2/3 unlock.
      await tester.scrollUntilVisible(
        find.text('Renew authority'),
        -300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Renew authority'));
      await tester.pumpAndSettle();
      expect(find.text('Pre-Flight Check'), findsOneWidget);
      await tester.tap(find.text('I hold signed owner authority'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Publish & Open Blast Queue'));
      await tester.pumpAndSettle();

      expect(
        find.text(
          'Owner authority expired or missing. Renew authority before sharing or reposting.',
        ),
        findsNothing,
      );
      final neutralBtnAfter = tester.widget<OutlinedButton>(
        find.widgetWithText(OutlinedButton, 'Neutral Co-Broke Link'),
      );
      expect(neutralBtnAfter.onPressed, isNotNull);
    });

    testWidgets('P1 #6: BlastChannelTray never falls back to raw listing.title when sanitized portalHeadline is empty', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      String? copiedText;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        (call) async {
          if (call.method == 'Clipboard.setData') {
            copiedText = (call.arguments as Map)['text'] as String?;
          }
          return null;
        },
      );
      addTearDown(
        () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
          SystemChannels.platform,
          null,
        ),
      );

      final maskedWorkspace = PropertyListingWorkspace(
        propertyId: 'prop-priv',
        propertyAddress: '2 Marina Boulevard #12-34, Singapore 018987',
        country: 'SG',
        currency: 'SGD',
        listing: const PropertyListingInfo(
          id: 'lst-priv',
          slug: 'marina-priv',
          published: true,
          listingType: 'RENT',
          title: '#12-34',
          description: 'Come view #12-34 today.',
          hideUnitNumber: true,
          publicAddress: '2 Marina Boulevard, Mid Floor, Singapore 018987',
          portalHeadline: '',
          portalCleanDescription: '',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
        placements: const [
          ListingPlacement(
            channelKey: 'propertyguru',
            label: 'PropertyGuru',
            kind: 'portal',
            status: 'PREPARED',
          ),
        ],
      );
      final api = _FakeBlastV2Api(workspace: maskedWorkspace);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showBlastChannelTray(
                  context: context,
                  api: api,
                  workspace: maskedWorkspace,
                  placement: maskedWorkspace.placements.single,
                ),
                child: const Text('Open tray'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open tray'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Copy Headline'));
      await tester.pumpAndSettle();
      expect(copiedText, '2 Marina Boulevard, Mid Floor, Singapore 018987');
      expect(copiedText, isNot(contains('#12-34')));

      await tester.tap(find.text('Copy Clean Description'));
      await tester.pumpAndSettle();
      expect(copiedText, isNot(contains('#12-34')));
      expect(copiedText, contains('2 Marina Boulevard, Mid Floor, Singapore 018987'));
    });

    test('P1 #7 & #8: Malaysia agencyAddress and cobrokeAgencyPhone models and Api payloads', () async {
      // Model JSON parsing
      final parsedWorkspace = PropertyListingWorkspace.fromJson({
        'propertyId': 'prop-my',
        'propertyAddress': '10 Jalan Ampang, Kuala Lumpur',
        'country': 'MY',
        'currency': 'MYR',
        'listing': {
          'published': true,
          'listingType': 'SALE',
          'title': 'Ampang Condo',
          'agencyAddress': 'Level 12, Menara KL, 50450 Kuala Lumpur',
        },
        'channels': [],
        'analytics': {},
        'enquiries': [],
        'cobrokeGrants': [
          {
            'id': 'cb-my-1',
            'token': 'tok-my',
            'url': 'https://my.kivilo.app/l/cb/tok-my',
            'cobrokeName': 'Farah Ali',
            'cobrokeCea': 'REN23456',
            'cobrokePhone': '+60 12 345 6789',
            'cobrokeAgencyName': 'Hartamas Real Estate',
            'cobrokeAgencyLicence': 'VEPM(1)0123',
            'cobrokeAgencyPhone': '+60 3 2123 4567',
            'status': 'ACTIVE',
            'createdAt': '2026-12-23T00:00:00Z',
          },
        ],
      });
      expect(
        parsedWorkspace.listing.agencyAddress,
        'Level 12, Menara KL, 50450 Kuala Lumpur',
      );
      expect(
        parsedWorkspace.cobrokeGrants.single.cobrokeAgencyPhone,
        '+60 3 2123 4567',
      );

      // Direct Api payload verification for agencyAddress and cobrokeAgencyPhone
      final recordedRequests = <({String path, Object? data})>[];
      final dio = Dio(BaseOptions(baseUrl: 'https://api.example.test'));
      dio.httpClientAdapter = _StubHttpAdapter((options) async {
        recordedRequests.add((path: options.path, data: options.data));
        if (options.path.endsWith('/cobroke-grants')) {
          return ResponseBody.fromString(
            jsonEncode({
              'grant': {
                'id': 'cb-my-2',
                'token': 'tok-my-2',
                'url': 'https://my.kivilo.app/l/cb/tok-my-2',
                'cobrokeName': 'Aiman Aziz',
                'cobrokeCea': 'REN55555',
                'cobrokePhone': '+60 19 888 7777',
                'cobrokeAgencyName': 'PropNex Malaysia',
                'cobrokeAgencyLicence': 'E(1)1800',
                'cobrokeAgencyPhone': '+60 3 7954 2233',
                'status': 'ACTIVE',
                'createdAt': '2026-12-23T00:00:00Z',
              },
            }),
            200,
            headers: {
              Headers.contentTypeHeader: ['application/json'],
            },
          );
        }
        return ResponseBody.fromString(
          jsonEncode({
            'propertyId': 'prop-my',
            'propertyAddress': '10 Jalan Ampang',
            'country': 'MY',
            'currency': 'MYR',
            'listing': {
              'published': true,
              'listingType': 'SALE',
              'title': 'Ampang Condo',
              'agencyAddress': 'Suite 8-1, Plaza Sentral, KL',
            },
            'channels': [],
            'analytics': {},
            'enquiries': [],
          }),
          200,
          headers: {
            Headers.contentTypeHeader: ['application/json'],
          },
        );
      });
      final wireApi = Api(dio: dio, attachAuth: false);
      await wireApi.upsertPropertyListing(
        'prop-my',
        title: 'Ampang Condo',
        agencyAddress: 'Suite 8-1, Plaza Sentral, KL',
      );
      expect(
        (recordedRequests.last.data as Map<String, dynamic>)['agencyAddress'],
        'Suite 8-1, Plaza Sentral, KL',
      );
      final createdGrant = await wireApi.createCobrokeGrant(
        'prop-my',
        cobrokeName: 'Aiman Aziz',
        cobrokeCea: 'REN55555',
        cobrokePhone: '+60 19 888 7777',
        cobrokeAgencyName: 'PropNex Malaysia',
        cobrokeAgencyLicence: 'E(1)1800',
        cobrokeAgencyPhone: '+60 3 7954 2233',
      );
      expect(
        (recordedRequests.last.data as Map<String, dynamic>)['cobrokeAgencyPhone'],
        '+60 3 7954 2233',
      );
      expect(createdGrant.cobrokeAgencyPhone, '+60 3 7954 2233');
    });

    testWidgets('P1 #7 & #8: Malaysia Edit Details and Co-Broke drawers capture agencyAddress and cobrokeAgencyPhone', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      // Drawer UI verification for MY listing
      final myWorkspace = PropertyListingWorkspace(
        propertyId: 'prop-my',
        propertyAddress: '10 Jalan Ampang, Kuala Lumpur',
        country: 'MY',
        currency: 'MYR',
        listing: const PropertyListingInfo(
          id: 'lst-my',
          slug: 'ampang-condo',
          published: true,
          listingType: 'SALE',
          title: 'Ampang Condo',
          askingPrice: 1200000,
          agentName: 'Farah Ali',
          agentCea: 'REN23456',
          whatsappNumber: '+60 12 345 6789',
          agencyName: 'Hartamas Real Estate',
          agencyLicence: 'VEPM(1)0123',
          agencyPhone: '+60 3 2123 4567',
          authorityConfirmedAt: '2026-12-20T00:00:00Z',
          authorityFormCode: 'EXTERNAL_SIGNED',
        ),
        channels: const [],
        analytics: const ListingAnalytics(),
        enquiries: const [],
        preflight: const ListingPreflight(
          ready: true,
          identityComplete: true,
          authorityVerified: true,
          authoritySource: 'EXTERNAL_SIGNED',
        ),
      );
      final api = _FakeBlastV2Api(workspace: myWorkspace);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-my', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Edit Details Drawer shows MY Firm office address (MY MEAS 6.2.7)
      await tester.tap(find.text('Edit details'));
      await tester.pumpAndSettle();
      final addressField = find.widgetWithText(
        TextField,
        'Firm office address (MY MEAS 6.2.7)',
      );
      await tester.ensureVisible(addressField);
      await tester.pumpAndSettle();
      expect(addressField, findsOneWidget);
      await tester.enterText(addressField, 'Level 12, Menara KL, 50450 KL');
      await tester.tap(find.text('Save & update listing'));
      await tester.pumpAndSettle();
      expect(
        api.savedListingBodies.last['agencyAddress'],
        'Level 12, Menara KL, 50450 KL',
      );

      // Co-Broke Grants Drawer shows Partner firm office phone for MY listings
      await tester.scrollUntilVisible(
        find.text('Authorised Co-Broke Card'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Authorised Co-Broke Card'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Authorised Co-Broke Card'));
      await tester.pumpAndSettle();

      expect(
        find.widgetWithText(TextField, 'Partner firm office phone'),
        findsOneWidget,
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Partner agent name'),
        'Aiman Aziz',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'REN / PEA'),
        'REN55555',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Phone'),
        '+60 19 888 7777',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Agency name'),
        'PropNex Malaysia',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Firm licence'),
        'E(1)1800',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Partner firm office phone'),
        '+60 3 7954 2233',
      );
      await tester.tap(find.text('Create & Copy Link'));
      await tester.pumpAndSettle();

      expect(
        api.createdCobrokeGrants.single['cobrokeAgencyPhone'],
        '+60 3 7954 2233',
      );
      expect(
        find.text('PropNex Malaysia, E(1)1800, +60 3 7954 2233'),
        findsOneWidget,
      );
    });

    testWidgets('P1 #9: WatermarkExporter wraps long statutory identity lines up to 3 lines without ellipsis truncation', (
      tester,
    ) async {
      const longOptions = WatermarkOptions(
        agentName: 'Christopher Alexander Montgomery-Tan Wei Ming III',
        country: 'MY',
        agencyPhone: '+60 3 2123 4567',
        branding: AgentBranding(
          agencyName:
              'Hartamas Premier International Real Estate Advisory Sdn Bhd KL',
          agencyLicence: 'VEPM(1)0123',
          ceaRegistration: 'REN23456',
          phone: '+60 12 345 6789',
        ),
      );
      expect(longOptions.lines.length, 2);
      expect(longOptions.lines[0], contains('REN23456'));
      expect(longOptions.lines[1], contains('VEPM(1)0123'));
      expect(longOptions.lines[1], contains('+60 3 2123 4567'));

      final painters = WatermarkExporter.layoutCornerPainters(
        lines: longOptions.lines,
        titleFontSize: 22,
        subFontSize: 18,
        maxTextWidth: 680,
        alpha: 0.9,
      );
      for (final painter in painters) {
        expect(painter.maxLines, isNull);
        expect(painter.ellipsis, isNull);
        expect(painter.didExceedMaxLines, isFalse);
      }

      // Full compose succeeds on a photo with long statutory lines.
      final photo = img.Image(width: 800, height: 600);
      img.fill(photo, color: img.ColorRgb8(180, 195, 210));
      final pngBytes = Uint8List.fromList(img.encodePng(photo));
      final composited = await tester.runAsync(
        () => WatermarkExporter.compose(pngBytes, longOptions),
      );
      expect(composited, isNotNull);
      expect(composited!.length, greaterThan(100));
      expect(composited[0], 0xFF);
      expect(composited[1], 0xD8);
    });

    testWidgets('P1 #11: ClosedStateBanner shows unconfirmed external removal count when tapping Start new campaign', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final closedWithTwoRemovals = _sampleWorkspace(
        published: false,
        closedReason: 'SOLD',
        placements: const [
          ListingPlacement(
            channelKey: 'propertyguru',
            label: 'PropertyGuru',
            kind: 'portal',
            status: 'REMOVAL_REQUIRED',
          ),
          ListingPlacement(
            channelKey: 'social:instagram:ig-1',
            label: 'Instagram Pro',
            kind: 'social',
            status: 'REMOVAL_REQUIRED',
            externalUrl: 'https://instagram.com/p/xyz',
          ),
        ],
      );
      final api = _FakeBlastV2Api(workspace: closedWithTwoRemovals);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloDarkTheme(),
          home: Scaffold(
            body: ListingBlastSection(propertyId: 'prop-1', api: api),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.textContaining('2 unconfirmed external removals remaining'),
        findsOneWidget,
      );
      _assertNoForbiddenTypography(tester);

      await tester.scrollUntilVisible(
        find.text('Start new campaign'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Start new campaign'));
      await tester.pumpAndSettle();

      expect(
        find.text('2 unconfirmed external removals remaining'),
        findsOneWidget,
      );
      expect(
        find.textContaining(
          'Unconfirmed portal and Instagram removals stay tracked until you confirm them removed.',
        ),
        findsOneWidget,
      );

      // Cancel returns to the closed banner without opening Edit Details.
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Continue to Pre-Flight'), findsNothing);

      // Confirm both removals -> Start new campaign opens Edit Details directly with no warning dialog.
      await tester.drag(find.byType(ListView), const Offset(0, 500));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Confirm removed').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Confirm removed').first);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Confirm removed').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Confirm removed').first);
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('Start new campaign'),
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.text('Start new campaign'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Start new campaign'));
      await tester.pumpAndSettle();
      expect(find.textContaining('unconfirmed external removal'), findsNothing);
      expect(find.text('Continue to Pre-Flight'), findsOneWidget);
    });
  });
}
