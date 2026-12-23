import 'floor_plan.dart';

const Object _unset = Object();

class StagingUsage {
  const StagingUsage({
    required this.used,
    required this.limit,
    required this.remaining,
    required this.plan,
    this.isTrial = false,
    this.unlimited = false,
    this.needsMoreSeats = false,
    this.topupRemaining = 0,
    int? allowanceRemaining,
  }) : allowanceRemaining =
           allowanceRemaining ??
           (unlimited
               ? remaining
               : needsMoreSeats
               ? 0
               : (limit > used ? limit - used : 0));

  final int used;
  final int limit;
  final int remaining;
  final String plan; // FREE | PRO
  final bool isTrial;
  final bool unlimited;
  final bool needsMoreSeats;
  final int topupRemaining;
  final int allowanceRemaining;

  /// True when referral or top-up credits are present, or total remaining exceeds
  /// the base plan allowance so a "remaining of limit" fraction would be misleading.
  bool get hasBonusCredits => topupRemaining > 0 || remaining > limit;

  /// Whether this workspace is eligible for an in-app Pro upgrade prompt.
  bool get canUpgrade =>
      !unlimited && !needsMoreSeats && (isTrial || plan != 'PRO');

  factory StagingUsage.fromJson(Map<String, dynamic> json) {
    final plan = json['plan'] as String? ?? 'FREE';
    final unlimited = json['unlimited'] == true;
    final needsMoreSeats = json['needsMoreSeats'] == true;
    return StagingUsage(
      used: (json['used'] as num?)?.toInt() ?? 0,
      limit: (json['limit'] as num?)?.toInt() ?? (plan == 'PRO' ? 100 : 3),
      remaining: (json['remaining'] as num?)?.toInt() ?? 0,
      plan: plan,
      isTrial:
          !unlimited &&
          !needsMoreSeats &&
          (json['isTrial'] == true || plan == 'FREE'),
      unlimited: unlimited,
      needsMoreSeats: needsMoreSeats,
      topupRemaining: (json['topupRemaining'] as num?)?.toInt() ?? 0,
      allowanceRemaining: (json['allowanceRemaining'] as num?)?.toInt(),
    );
  }
}

class PropertyListingSummary {
  const PropertyListingSummary({
    required this.id,
    required this.slug,
    required this.published,
    required this.listingType,
    this.askingPrice,
    this.views = 0,
    this.enquiries = 0,
    this.url,
  });

  final String id;
  final String slug;
  final bool published;
  final String listingType;
  final int? askingPrice;
  final int views;
  final int enquiries;
  final String? url;

  factory PropertyListingSummary.fromJson(Map<String, dynamic> json) =>
      PropertyListingSummary(
        id: json['id'] as String,
        slug: json['slug'] as String,
        published: json['published'] == true,
        listingType: json['listingType'] as String? ?? 'RENT',
        askingPrice: (json['askingPrice'] as num?)?.toInt(),
        views: (json['views'] as num?)?.toInt() ?? 0,
        enquiries: (json['enquiries'] as num?)?.toInt() ?? 0,
        url: json['url'] as String?,
      );
}

class StudioPropertyCard {
  const StudioPropertyCard({
    required this.id,
    required this.address,
    required this.country,
    required this.currency,
    required this.propertyType,
    required this.hasTenancy,
    required this.totalPhotos,
    required this.originalCount,
    required this.enhancedCount,
    required this.stagedCount,
    this.pendingStagingCount = 0,
    this.agencyName,
    this.coverUrl,
    this.listing,
  });

  final String id;
  final String address;
  final String country;
  final String currency;
  final String propertyType;
  final String? agencyName;
  final bool hasTenancy;
  final String? coverUrl;
  final int totalPhotos;
  final int originalCount;
  final int enhancedCount;
  final int stagedCount;
  final int pendingStagingCount;
  final PropertyListingSummary? listing;

  factory StudioPropertyCard.fromJson(Map<String, dynamic> json) =>
      StudioPropertyCard(
        id: json['id'] as String,
        address: json['address'] as String,
        country: json['country'] as String? ?? 'SG',
        currency: json['currency'] as String? ?? 'SGD',
        propertyType: json['propertyType'] as String? ?? 'PRIVATE_NON_LANDED',
        agencyName: json['agencyName'] as String?,
        hasTenancy: json['hasTenancy'] == true,
        coverUrl: json['coverUrl'] as String?,
        totalPhotos: (json['totalPhotos'] as num?)?.toInt() ?? 0,
        originalCount: (json['originalCount'] as num?)?.toInt() ?? 0,
        enhancedCount: (json['enhancedCount'] as num?)?.toInt() ?? 0,
        stagedCount: (json['stagedCount'] as num?)?.toInt() ?? 0,
        pendingStagingCount:
            (json['pendingStagingCount'] as num?)?.toInt() ?? 0,
        listing: json['listing'] == null
            ? null
            : PropertyListingSummary.fromJson(
                json['listing'] as Map<String, dynamic>,
              ),
      );
}

class StudioOverview {
  const StudioOverview({
    required this.stagingEnabled,
    required this.stagingUsage,
    required this.origin,
    required this.properties,
  });

  final bool stagingEnabled;
  final StagingUsage stagingUsage;
  final String origin;
  final List<StudioPropertyCard> properties;

  factory StudioOverview.fromJson(Map<String, dynamic> json) => StudioOverview(
    stagingEnabled: json['stagingEnabled'] == true,
    stagingUsage: json['stagingUsage'] == null
        ? const StagingUsage(
            used: 0,
            limit: 3,
            remaining: 3,
            plan: 'FREE',
            isTrial: true,
          )
        : StagingUsage.fromJson(json['stagingUsage'] as Map<String, dynamic>),
    origin: json['origin'] as String? ?? 'https://my.kivilo.app',
    properties: ((json['properties'] as List<dynamic>?) ?? const [])
        .map((e) => StudioPropertyCard.fromJson(e as Map<String, dynamic>))
        .toList(),
  );
}

class ListingChannel {
  const ListingChannel({
    required this.key,
    required this.label,
    this.kind,
    this.portalUrl,
    this.portalCta,
    this.trackedUrl,
    this.portalCopy,
  });

  final String key;
  final String label;
  final String? kind; // share | portal | social
  final String? portalUrl;
  final String? portalCta;
  final String? trackedUrl;
  final String? portalCopy;

  bool get isPortal =>
      kind == 'portal' ||
      (kind == null && portalUrl != null && trackedUrl == null);

  factory ListingChannel.fromJson(Map<String, dynamic> json) => ListingChannel(
    key: json['key'] as String,
    label: json['label'] as String,
    kind: json['kind'] as String?,
    portalUrl: json['portalUrl'] as String?,
    portalCta: json['portalCta'] as String?,
    trackedUrl: json['trackedUrl'] as String?,
    portalCopy: json['portalCopy'] as String?,
  );
}

class ListingSourceMetric {
  const ListingSourceMetric({
    required this.source,
    required this.label,
    required this.views,
    required this.uniqueVisitors,
    required this.photoClicks,
    required this.whatsappClicks,
    required this.callClicks,
    required this.enquiries,
  });

  final String source;
  final String label;
  final int views;
  final int uniqueVisitors;
  final int photoClicks;
  final int whatsappClicks;
  final int callClicks;
  final int enquiries;

  factory ListingSourceMetric.fromJson(Map<String, dynamic> json) =>
      ListingSourceMetric(
        source: json['source'] as String,
        label: json['label'] as String,
        views: (json['views'] as num?)?.toInt() ?? 0,
        uniqueVisitors: (json['uniqueVisitors'] as num?)?.toInt() ?? 0,
        photoClicks: (json['photoClicks'] as num?)?.toInt() ?? 0,
        whatsappClicks: (json['whatsappClicks'] as num?)?.toInt() ?? 0,
        callClicks: (json['callClicks'] as num?)?.toInt() ?? 0,
        enquiries: (json['enquiries'] as num?)?.toInt() ?? 0,
      );
}

class ListingAnalytics {
  const ListingAnalytics({
    this.totalViews = 0,
    this.uniqueVisitors = 0,
    this.photoClicks = 0,
    this.whatsappClicks = 0,
    this.callClicks = 0,
    this.enquiriesCount = 0,
    this.bySource = const [],
  });

  final int totalViews;
  final int uniqueVisitors;
  final int photoClicks;
  final int whatsappClicks;
  final int callClicks;
  final int enquiriesCount;
  final List<ListingSourceMetric> bySource;

  factory ListingAnalytics.fromJson(Map<String, dynamic> json) =>
      ListingAnalytics(
        totalViews: (json['totalViews'] as num?)?.toInt() ?? 0,
        uniqueVisitors: (json['uniqueVisitors'] as num?)?.toInt() ?? 0,
        photoClicks: (json['photoClicks'] as num?)?.toInt() ?? 0,
        whatsappClicks: (json['whatsappClicks'] as num?)?.toInt() ?? 0,
        callClicks: (json['callClicks'] as num?)?.toInt() ?? 0,
        enquiriesCount: (json['enquiriesCount'] as num?)?.toInt() ?? 0,
        bySource: ((json['bySource'] as List<dynamic>?) ?? const [])
            .map((e) => ListingSourceMetric.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class ListingEnquiryItem {
  const ListingEnquiryItem({
    required this.id,
    required this.source,
    required this.sourceLabel,
    required this.name,
    required this.contact,
    required this.createdAt,
    this.message,
  });

  final String id;
  final String source;
  final String sourceLabel;
  final String name;
  final String contact;
  final String? message;
  final String createdAt;

  factory ListingEnquiryItem.fromJson(Map<String, dynamic> json) =>
      ListingEnquiryItem(
        id: json['id'] as String,
        source: json['source'] as String,
        sourceLabel: json['sourceLabel'] as String? ?? json['source'] as String,
        name: json['name'] as String,
        contact: json['contact'] as String,
        message: json['message'] as String?,
        createdAt: json['createdAt'] as String,
      );
}

class ListingPreflightIssue {
  const ListingPreflightIssue({
    required this.id,
    required this.severity,
    required this.field,
    required this.message,
    this.suggestion,
  });

  final String id;
  final String severity; // BLOCK | WARN
  final String field;
  final String message;
  final String? suggestion;

  bool get isBlock => severity == 'BLOCK';
  bool get isWarn => severity == 'WARN';

  factory ListingPreflightIssue.fromJson(Map<String, dynamic> json) =>
      ListingPreflightIssue(
        id: json['id'] as String? ?? '',
        severity: json['severity'] as String? ?? 'WARN',
        field: json['field'] as String? ?? '',
        message: json['message'] as String? ?? '',
        suggestion: json['suggestion'] as String?,
      );
}

class ListingPreflight {
  const ListingPreflight({
    this.ready = true,
    this.hasBlocker = false,
    this.identityComplete = true,
    this.missingIdentityFields = const [],
    this.authorityVerified = false,
    this.authoritySource,
    this.portalOriginalsCount = 0,
    this.stagedPhotosCount = 0,
    this.issues = const [],
  });

  final bool ready;
  final bool hasBlocker;
  final bool identityComplete;
  final List<String> missingIdentityFields;
  final bool authorityVerified;
  final String? authoritySource; // FORM_3 | FORM_7 | EXTERNAL_SIGNED
  final int portalOriginalsCount;
  final int stagedPhotosCount;
  final List<ListingPreflightIssue> issues;

  factory ListingPreflight.fromJson(Map<String, dynamic> json) =>
      ListingPreflight(
        ready: json['ready'] == true,
        hasBlocker: json['hasBlocker'] == true,
        identityComplete: json.containsKey('identityComplete')
            ? json['identityComplete'] == true
            : true,
        missingIdentityFields:
            ((json['missingIdentityFields'] as List<dynamic>?) ?? const [])
                .whereType<String>()
                .toList(),
        authorityVerified: json['authorityVerified'] == true,
        authoritySource: json['authoritySource'] as String?,
        portalOriginalsCount:
            (json['portalOriginalsCount'] as num?)?.toInt() ?? 0,
        stagedPhotosCount: (json['stagedPhotosCount'] as num?)?.toInt() ?? 0,
        issues: ((json['issues'] as List<dynamic>?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ListingPreflightIssue.fromJson)
            .toList(),
      );
}

class ListingPlacement {
  const ListingPlacement({
    required this.channelKey,
    required this.label,
    required this.kind,
    required this.status,
    this.externalUrl,
    this.externalId,
    this.blastedAt,
    this.lastRefreshedAt,
    this.removedAt,
    this.note,
  });

  final String channelKey;
  final String label;
  final String kind; // share | portal | social
  final String status; // PREPARED | OPENED | LIVE | UPDATE_REQUIRED | REMOVAL_REQUIRED | REMOVED
  final String? externalUrl;
  final String? externalId;
  final String? blastedAt;
  final String? lastRefreshedAt;
  final String? removedAt;
  final String? note;

  bool get isLive => status == 'LIVE';
  bool get isOpened => status == 'OPENED';
  bool get isPrepared => status == 'PREPARED';
  bool get needsUpdate => status == 'UPDATE_REQUIRED';
  bool get needsRemoval => status == 'REMOVAL_REQUIRED';
  bool get isRemoved => status == 'REMOVED';
  bool get isPortal => kind == 'portal';
  bool get isSocial => kind == 'social';
  bool get isShare => kind == 'share';

  factory ListingPlacement.fromJson(Map<String, dynamic> json) {
    final channelKey = json['channelKey'] as String? ?? '';
    final rawKind = json['kind'] as String?;
    final inferredKind =
        rawKind ??
        ((channelKey.startsWith('social:') ||
                const {'telegram', 'facebook', 'instagram'}.contains(channelKey))
            ? 'social'
            : const {'whatsapp', 'cobroke'}.contains(channelKey)
            ? 'share'
            : 'portal');
    return ListingPlacement(
      channelKey: channelKey,
      label: json['label'] as String? ?? channelKey,
      kind: inferredKind,
      status: json['status'] as String? ?? 'PREPARED',
      externalUrl: json['externalUrl'] as String?,
      externalId: json['externalId'] as String?,
      blastedAt: json['blastedAt'] as String?,
      lastRefreshedAt: json['lastRefreshedAt'] as String?,
      removedAt: json['removedAt'] as String?,
      note: json['note'] as String?,
    );
  }
}

class ListingPhotoExportItem {
  const ListingPhotoExportItem({
    required this.id,
    required this.roomLabel,
    required this.variant,
    required this.isVirtuallyStaged,
    required this.url,
    required this.fileName,
    this.originalUrl,
  });

  final String id;
  final String roomLabel;
  final String variant;
  final bool isVirtuallyStaged;
  final String url;
  final String? originalUrl;
  final String fileName;

  factory ListingPhotoExportItem.fromJson(Map<String, dynamic> json) =>
      ListingPhotoExportItem(
        id: json['id'] as String? ?? '',
        roomLabel: json['roomLabel'] as String? ?? 'Photo',
        variant: json['variant'] as String? ?? 'ORIGINAL',
        isVirtuallyStaged: json['isVirtuallyStaged'] == true,
        url: json['url'] as String? ?? '',
        originalUrl: json['originalUrl'] as String?,
        fileName: json['fileName'] as String? ?? 'photo.jpg',
      );
}

class CobrokeGrantItem {
  const CobrokeGrantItem({
    required this.id,
    required this.token,
    required this.url,
    required this.cobrokeName,
    required this.cobrokeCea,
    required this.cobrokePhone,
    required this.cobrokeAgencyName,
    required this.cobrokeAgencyLicence,
    required this.status,
    required this.createdAt,
    this.cobrokeAgencyPhone,
  });

  final String id;
  final String token;
  final String url;
  final String cobrokeName;
  final String cobrokeCea;
  final String cobrokePhone;
  final String cobrokeAgencyName;
  final String cobrokeAgencyLicence;
  final String? cobrokeAgencyPhone;
  final String status; // ACTIVE | REVOKED
  final String createdAt;

  bool get isActive => status == 'ACTIVE';

  factory CobrokeGrantItem.fromJson(Map<String, dynamic> json) =>
      CobrokeGrantItem(
        id: json['id'] as String? ?? '',
        token: json['token'] as String? ?? '',
        url: json['url'] as String? ?? '',
        cobrokeName: json['cobrokeName'] as String? ?? '',
        cobrokeCea: json['cobrokeCea'] as String? ?? '',
        cobrokePhone: json['cobrokePhone'] as String? ?? '',
        cobrokeAgencyName: json['cobrokeAgencyName'] as String? ?? '',
        cobrokeAgencyLicence: json['cobrokeAgencyLicence'] as String? ?? '',
        cobrokeAgencyPhone: json['cobrokeAgencyPhone'] as String?,
        status: json['status'] as String? ?? 'ACTIVE',
        createdAt: json['createdAt'] as String? ?? '',
      );
}

class SocialChannelItem {
  const SocialChannelItem({
    required this.id,
    required this.provider,
    required this.displayName,
    required this.externalTargetId,
    this.enabled = true,
  });

  final String id;
  final String provider; // TELEGRAM_CHANNEL | FACEBOOK_PAGE | INSTAGRAM_PRO
  final String displayName;
  final String externalTargetId;
  final bool enabled;

  String get providerLabel => switch (provider) {
    'TELEGRAM_CHANNEL' => 'Telegram',
    'FACEBOOK_PAGE' => 'Facebook Page',
    'INSTAGRAM_PRO' => 'Instagram Business account',
    _ => provider,
  };

  String get placementChannelKey {
    final slug = switch (provider) {
      'TELEGRAM_CHANNEL' => 'telegram',
      'FACEBOOK_PAGE' => 'facebook',
      'INSTAGRAM_PRO' => 'instagram',
      _ => provider.toLowerCase(),
    };
    return 'social:$slug:$id';
  }

  factory SocialChannelItem.fromJson(Map<String, dynamic> json) =>
      SocialChannelItem(
        id: json['id'] as String? ?? '',
        provider: json['provider'] as String? ?? 'TELEGRAM_CHANNEL',
        displayName: json['displayName'] as String? ?? '',
        externalTargetId: json['externalTargetId'] as String? ?? '',
        enabled: json.containsKey('enabled') ? json['enabled'] == true : true,
      );
}

class StopMarketingResult {
  const StopMarketingResult({
    required this.ok,
    required this.closedReason,
    this.closedAt,
    this.placements = const [],
    this.autoWithdrawn = const [],
    this.manualRemovalRequired = const [],
    this.withdrawalNoticeCopy = '',
  });

  final bool ok;
  final String closedReason;
  final String? closedAt;
  final List<ListingPlacement> placements;
  final List<String> autoWithdrawn;
  final List<String> manualRemovalRequired;
  final String withdrawalNoticeCopy;

  factory StopMarketingResult.fromJson(Map<String, dynamic> json) =>
      StopMarketingResult(
        ok: json['ok'] != false,
        closedReason: json['closedReason'] as String? ?? 'WITHDRAWN',
        closedAt: json['closedAt'] as String?,
        placements: ((json['placements'] as List<dynamic>?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ListingPlacement.fromJson)
            .toList(),
        autoWithdrawn: ((json['autoWithdrawn'] as List<dynamic>?) ?? const [])
            .whereType<String>()
            .toList(),
        manualRemovalRequired:
            ((json['manualRemovalRequired'] as List<dynamic>?) ?? const [])
                .whereType<String>()
                .toList(),
        withdrawalNoticeCopy: json['withdrawalNoticeCopy'] as String? ?? '',
      );
}

class SocialPublishResult {
  const SocialPublishResult({
    required this.ok,
    this.placement,
    this.externalId,
    this.externalUrl,
  });

  final bool ok;
  final ListingPlacement? placement;
  final String? externalId;
  final String? externalUrl;

  factory SocialPublishResult.fromJson(Map<String, dynamic> json) =>
      SocialPublishResult(
        ok: json['ok'] != false,
        placement: json['placement'] is Map<String, dynamic>
            ? ListingPlacement.fromJson(
                json['placement'] as Map<String, dynamic>,
              )
            : null,
        externalId: json['externalId'] as String?,
        externalUrl: json['externalUrl'] as String?,
      );
}

class SocialWithdrawResult {
  const SocialWithdrawResult({
    required this.ok,
    required this.withdrawn,
    required this.status,
    required this.channelKey,
    this.reason,
    this.placement,
  });

  final bool ok;
  final bool withdrawn;
  final String status; // REMOVED | REMOVAL_REQUIRED
  final String channelKey;
  final String? reason;
  final ListingPlacement? placement;

  factory SocialWithdrawResult.fromJson(Map<String, dynamic> json) =>
      SocialWithdrawResult(
        ok: json['ok'] != false,
        withdrawn: json['withdrawn'] == true,
        status: json['status'] as String? ?? 'REMOVED',
        channelKey: json['channelKey'] as String? ?? '',
        reason: json['reason'] as String?,
        placement: json['placement'] is Map<String, dynamic>
            ? ListingPlacement.fromJson(
                json['placement'] as Map<String, dynamic>,
              )
            : null,
      );
}

class PropertyListingInfo {
  const PropertyListingInfo({
    required this.published,
    required this.listingType,
    required this.title,
    this.id,
    this.slug,
    this.askingPrice,
    this.bedrooms,
    this.bathrooms,
    this.areaSqft,
    this.furnishing,
    this.availableFrom,
    this.description,
    this.whatsappNumber,
    this.agentName,
    this.agentCea,
    this.agencyName,
    this.publicUrl,
    this.cobrokeUrl,
    this.agencyLicence,
    this.agencyPhone,
    this.agencyAddress,
    this.floorLevel,
    this.hideUnitNumber = true,
    this.publicAddress,
    this.authorityConfirmedAt,
    this.authorityFormCode,
    this.featuredAssetIds = const [],
    this.portalPhotoAssetIds = const [],
    this.allowStagedOnPortals = false,
    this.closedReason,
    this.closedAt,
    this.lastPublishedRevisionAt,
    this.preferredBlastChannels = const [],
    this.portalHeadline,
    this.portalCleanDescription,
    this.whatsappCoBrokeCopy,
    this.whatsappOwnerProofCopy,
    this.whatsappOwnerUpdateCopy,
    this.withdrawalNoticeCopy,
  });

  final String? id;
  final String? slug;
  final bool published;
  final String listingType;
  final String title;
  final int? askingPrice;
  final int? bedrooms;
  final int? bathrooms;
  final int? areaSqft;
  final String? furnishing;
  final String? availableFrom;
  final String? description;
  final String? whatsappNumber;
  final String? agentName;
  final String? agentCea;
  final String? agencyName;
  final String? publicUrl;
  final String? cobrokeUrl;
  final String? agencyLicence;
  final String? agencyPhone;
  final String? agencyAddress;
  final String? floorLevel;
  final bool hideUnitNumber;
  final String? publicAddress;
  final String? authorityConfirmedAt;
  final String? authorityFormCode;
  final List<String> featuredAssetIds;
  final List<String> portalPhotoAssetIds;
  final bool allowStagedOnPortals;
  final String? closedReason;
  final String? closedAt;
  final String? lastPublishedRevisionAt;
  final List<String> preferredBlastChannels;
  final String? portalHeadline;
  final String? portalCleanDescription;
  final String? whatsappCoBrokeCopy;
  final String? whatsappOwnerProofCopy;
  final String? whatsappOwnerUpdateCopy;
  final String? withdrawalNoticeCopy;

  bool get isClosed =>
      closedReason != null && closedReason!.trim().isNotEmpty;

  PropertyListingInfo copyWith({
    Object? id = _unset,
    Object? slug = _unset,
    bool? published,
    String? listingType,
    String? title,
    Object? askingPrice = _unset,
    Object? bedrooms = _unset,
    Object? bathrooms = _unset,
    Object? areaSqft = _unset,
    Object? furnishing = _unset,
    Object? availableFrom = _unset,
    Object? description = _unset,
    Object? whatsappNumber = _unset,
    Object? agentName = _unset,
    Object? agentCea = _unset,
    Object? agencyName = _unset,
    Object? publicUrl = _unset,
    Object? cobrokeUrl = _unset,
    Object? agencyLicence = _unset,
    Object? agencyPhone = _unset,
    Object? agencyAddress = _unset,
    Object? floorLevel = _unset,
    bool? hideUnitNumber,
    Object? publicAddress = _unset,
    Object? authorityConfirmedAt = _unset,
    Object? authorityFormCode = _unset,
    List<String>? featuredAssetIds,
    List<String>? portalPhotoAssetIds,
    bool? allowStagedOnPortals,
    Object? closedReason = _unset,
    Object? closedAt = _unset,
    Object? lastPublishedRevisionAt = _unset,
    List<String>? preferredBlastChannels,
    Object? portalHeadline = _unset,
    Object? portalCleanDescription = _unset,
    Object? whatsappCoBrokeCopy = _unset,
    Object? whatsappOwnerProofCopy = _unset,
    Object? whatsappOwnerUpdateCopy = _unset,
    Object? withdrawalNoticeCopy = _unset,
  }) => PropertyListingInfo(
    id: identical(id, _unset) ? this.id : id as String?,
    slug: identical(slug, _unset) ? this.slug : slug as String?,
    published: published ?? this.published,
    listingType: listingType ?? this.listingType,
    title: title ?? this.title,
    askingPrice: identical(askingPrice, _unset)
        ? this.askingPrice
        : askingPrice as int?,
    bedrooms: identical(bedrooms, _unset) ? this.bedrooms : bedrooms as int?,
    bathrooms: identical(bathrooms, _unset)
        ? this.bathrooms
        : bathrooms as int?,
    areaSqft: identical(areaSqft, _unset) ? this.areaSqft : areaSqft as int?,
    furnishing: identical(furnishing, _unset)
        ? this.furnishing
        : furnishing as String?,
    availableFrom: identical(availableFrom, _unset)
        ? this.availableFrom
        : availableFrom as String?,
    description: identical(description, _unset)
        ? this.description
        : description as String?,
    whatsappNumber: identical(whatsappNumber, _unset)
        ? this.whatsappNumber
        : whatsappNumber as String?,
    agentName: identical(agentName, _unset)
        ? this.agentName
        : agentName as String?,
    agentCea: identical(agentCea, _unset) ? this.agentCea : agentCea as String?,
    agencyName: identical(agencyName, _unset)
        ? this.agencyName
        : agencyName as String?,
    publicUrl: identical(publicUrl, _unset)
        ? this.publicUrl
        : publicUrl as String?,
    cobrokeUrl: identical(cobrokeUrl, _unset)
        ? this.cobrokeUrl
        : cobrokeUrl as String?,
    agencyLicence: identical(agencyLicence, _unset)
        ? this.agencyLicence
        : agencyLicence as String?,
    agencyPhone: identical(agencyPhone, _unset)
        ? this.agencyPhone
        : agencyPhone as String?,
    agencyAddress: identical(agencyAddress, _unset)
        ? this.agencyAddress
        : agencyAddress as String?,
    floorLevel: identical(floorLevel, _unset)
        ? this.floorLevel
        : floorLevel as String?,
    hideUnitNumber: hideUnitNumber ?? this.hideUnitNumber,
    publicAddress: identical(publicAddress, _unset)
        ? this.publicAddress
        : publicAddress as String?,
    authorityConfirmedAt: identical(authorityConfirmedAt, _unset)
        ? this.authorityConfirmedAt
        : authorityConfirmedAt as String?,
    authorityFormCode: identical(authorityFormCode, _unset)
        ? this.authorityFormCode
        : authorityFormCode as String?,
    featuredAssetIds: featuredAssetIds ?? this.featuredAssetIds,
    portalPhotoAssetIds: portalPhotoAssetIds ?? this.portalPhotoAssetIds,
    allowStagedOnPortals: allowStagedOnPortals ?? this.allowStagedOnPortals,
    closedReason: identical(closedReason, _unset)
        ? this.closedReason
        : closedReason as String?,
    closedAt: identical(closedAt, _unset) ? this.closedAt : closedAt as String?,
    lastPublishedRevisionAt: identical(lastPublishedRevisionAt, _unset)
        ? this.lastPublishedRevisionAt
        : lastPublishedRevisionAt as String?,
    preferredBlastChannels:
        preferredBlastChannels ?? this.preferredBlastChannels,
    portalHeadline: identical(portalHeadline, _unset)
        ? this.portalHeadline
        : portalHeadline as String?,
    portalCleanDescription: identical(portalCleanDescription, _unset)
        ? this.portalCleanDescription
        : portalCleanDescription as String?,
    whatsappCoBrokeCopy: identical(whatsappCoBrokeCopy, _unset)
        ? this.whatsappCoBrokeCopy
        : whatsappCoBrokeCopy as String?,
    whatsappOwnerProofCopy: identical(whatsappOwnerProofCopy, _unset)
        ? this.whatsappOwnerProofCopy
        : whatsappOwnerProofCopy as String?,
    whatsappOwnerUpdateCopy: identical(whatsappOwnerUpdateCopy, _unset)
        ? this.whatsappOwnerUpdateCopy
        : whatsappOwnerUpdateCopy as String?,
    withdrawalNoticeCopy: identical(withdrawalNoticeCopy, _unset)
        ? this.withdrawalNoticeCopy
        : withdrawalNoticeCopy as String?,
  );

  factory PropertyListingInfo.fromJson(Map<String, dynamic> json) =>
      PropertyListingInfo(
        id: json['id'] as String?,
        slug: json['slug'] as String?,
        published: json['published'] == true,
        listingType: json['listingType'] as String? ?? 'RENT',
        title: json['title'] as String? ?? '',
        askingPrice: (json['askingPrice'] as num?)?.toInt(),
        bedrooms: (json['bedrooms'] as num?)?.toInt(),
        bathrooms: (json['bathrooms'] as num?)?.toInt(),
        areaSqft: (json['areaSqft'] as num?)?.toInt(),
        furnishing: json['furnishing'] as String?,
        availableFrom: json['availableFrom'] as String?,
        description: json['description'] as String?,
        whatsappNumber: json['whatsappNumber'] as String?,
        agentName: json['agentName'] as String?,
        agentCea: json['agentCea'] as String?,
        agencyName: json['agencyName'] as String?,
        publicUrl: json['publicUrl'] as String?,
        cobrokeUrl: json['cobrokeUrl'] as String?,
        agencyLicence: json['agencyLicence'] as String?,
        agencyPhone: json['agencyPhone'] as String?,
        agencyAddress: json['agencyAddress'] as String?,
        floorLevel: json['floorLevel'] as String?,
        hideUnitNumber: json.containsKey('hideUnitNumber')
            ? json['hideUnitNumber'] == true
            : true,
        publicAddress: json['publicAddress'] as String?,
        authorityConfirmedAt: json['authorityConfirmedAt'] as String?,
        authorityFormCode: json['authorityFormCode'] as String?,
        featuredAssetIds:
            ((json['featuredAssetIds'] as List<dynamic>?) ?? const [])
                .whereType<String>()
                .toList(),
        portalPhotoAssetIds:
            ((json['portalPhotoAssetIds'] as List<dynamic>?) ?? const [])
                .whereType<String>()
                .toList(),
        allowStagedOnPortals: json['allowStagedOnPortals'] == true,
        closedReason: json['closedReason'] as String?,
        closedAt: json['closedAt'] as String?,
        lastPublishedRevisionAt: json['lastPublishedRevisionAt'] as String?,
        preferredBlastChannels:
            ((json['preferredBlastChannels'] as List<dynamic>?) ?? const [])
                .whereType<String>()
                .toList(),
        portalHeadline: json['portalHeadline'] as String?,
        portalCleanDescription: json['portalCleanDescription'] as String?,
        whatsappCoBrokeCopy: json['whatsappCoBrokeCopy'] as String?,
        whatsappOwnerProofCopy: json['whatsappOwnerProofCopy'] as String?,
        whatsappOwnerUpdateCopy: json['whatsappOwnerUpdateCopy'] as String?,
        withdrawalNoticeCopy: json['withdrawalNoticeCopy'] as String?,
      );
}

class PropertyListingWorkspace {
  const PropertyListingWorkspace({
    required this.propertyId,
    required this.propertyAddress,
    required this.country,
    required this.currency,
    required this.listing,
    required this.channels,
    required this.analytics,
    required this.enquiries,
    this.floorPlans = const [],
    this.canEditFloorPlans = false,
    this.preflight,
    this.placements = const [],
    this.portalPhotos = const [],
    this.showcasePhotos = const [],
    this.cobrokeGrants = const [],
    this.socialChannels = const [],
  });

  final String propertyId;
  final String propertyAddress;
  final String country;
  final String currency;
  final PropertyListingInfo listing;
  final List<ListingChannel> channels;
  final ListingAnalytics analytics;
  final List<ListingEnquiryItem> enquiries;
  final List<PropertyFloorPlan> floorPlans;
  final bool canEditFloorPlans;
  final ListingPreflight? preflight;
  final List<ListingPlacement> placements;
  final List<ListingPhotoExportItem> portalPhotos;
  final List<ListingPhotoExportItem> showcasePhotos;
  final List<CobrokeGrantItem> cobrokeGrants;
  final List<SocialChannelItem> socialChannels;

  String get displayAddress {
    final pub = listing.publicAddress?.trim();
    if (pub != null && pub.isNotEmpty) return pub;
    return propertyAddress;
  }

  PropertyListingWorkspace copyWith({
    String? propertyId,
    String? propertyAddress,
    String? country,
    String? currency,
    PropertyListingInfo? listing,
    List<ListingChannel>? channels,
    ListingAnalytics? analytics,
    List<ListingEnquiryItem>? enquiries,
    List<PropertyFloorPlan>? floorPlans,
    bool? canEditFloorPlans,
    Object? preflight = _unset,
    List<ListingPlacement>? placements,
    List<ListingPhotoExportItem>? portalPhotos,
    List<ListingPhotoExportItem>? showcasePhotos,
    List<CobrokeGrantItem>? cobrokeGrants,
    List<SocialChannelItem>? socialChannels,
  }) => PropertyListingWorkspace(
    propertyId: propertyId ?? this.propertyId,
    propertyAddress: propertyAddress ?? this.propertyAddress,
    country: country ?? this.country,
    currency: currency ?? this.currency,
    listing: listing ?? this.listing,
    channels: channels ?? this.channels,
    analytics: analytics ?? this.analytics,
    enquiries: enquiries ?? this.enquiries,
    floorPlans: floorPlans ?? this.floorPlans,
    canEditFloorPlans: canEditFloorPlans ?? this.canEditFloorPlans,
    preflight: identical(preflight, _unset)
        ? this.preflight
        : preflight as ListingPreflight?,
    placements: placements ?? this.placements,
    portalPhotos: portalPhotos ?? this.portalPhotos,
    showcasePhotos: showcasePhotos ?? this.showcasePhotos,
    cobrokeGrants: cobrokeGrants ?? this.cobrokeGrants,
    socialChannels: socialChannels ?? this.socialChannels,
  );

  /// Resolves server preflight or synthesizes a safe client-side fallback when
  /// connected to an older backend response without `preflight`.
  ListingPreflight get resolvedPreflight {
    if (preflight != null) return preflight!;
    final missing = <String>[
      if ((listing.agentName ?? '').trim().isEmpty) 'agentName',
      if ((listing.agentCea ?? '').trim().isEmpty) 'agentCea',
      if ((listing.whatsappNumber ?? '').trim().isEmpty) 'whatsappNumber',
      if ((listing.agencyName ?? '').trim().isEmpty) 'agencyName',
      if ((listing.agencyLicence ?? '').trim().isEmpty) 'agencyLicence',
      if (country == 'MY' && (listing.agencyPhone ?? '').trim().isEmpty)
        'agencyPhone',
    ];
    final authorityVerified =
        listing.authorityConfirmedAt != null ||
        (listing.authorityFormCode != null &&
            listing.authorityFormCode!.trim().isNotEmpty);
    final stagedCount = showcasePhotos.where((p) => p.isVirtuallyStaged).length;
    return ListingPreflight(
      ready: missing.isEmpty && authorityVerified,
      hasBlocker: false,
      identityComplete: missing.isEmpty,
      missingIdentityFields: missing,
      authorityVerified: authorityVerified,
      authoritySource: listing.authorityFormCode,
      portalOriginalsCount: portalPhotos.length,
      stagedPhotosCount: stagedCount,
      issues: const [],
    );
  }

  static Map<String, dynamic>? _asMap(Object? raw) =>
      raw is Map ? Map<String, dynamic>.from(raw) : null;

  factory PropertyListingWorkspace.fromJson(Map<String, dynamic> json) {
    final prop = _asMap(json['property']);
    final listingMap = _asMap(json['listing']) ?? const <String, dynamic>{};
    final analyticsMap = _asMap(json['analytics']);
    final preflightMap = _asMap(json['preflight']);
    List<Map<String, dynamic>> listMaps(Object? raw) =>
        ((raw as List<dynamic>?) ?? const [])
            .whereType<Map<dynamic, dynamic>>()
            .map(Map<String, dynamic>.from)
            .toList();

    return PropertyListingWorkspace(
      propertyId:
          (json['propertyId'] as String?) ?? (prop?['id'] as String?) ?? '',
      propertyAddress:
          (json['propertyAddress'] as String?) ??
          (prop?['address'] as String?) ??
          '',
      country:
          (json['country'] as String?) ?? (prop?['country'] as String?) ?? 'SG',
      currency:
          (json['currency'] as String?) ??
          (prop?['currency'] as String?) ??
          'SGD',
      listing: PropertyListingInfo.fromJson(listingMap),
      channels: listMaps(json['channels']).map(ListingChannel.fromJson).toList(),
      analytics: analyticsMap == null
          ? const ListingAnalytics()
          : ListingAnalytics.fromJson(analyticsMap),
      enquiries: listMaps(json['enquiries'])
          .map(ListingEnquiryItem.fromJson)
          .toList(),
      floorPlans: listMaps(json['floorPlans'])
          .map(PropertyFloorPlan.fromJson)
          .toList(),
      canEditFloorPlans: json['canEditFloorPlans'] == true,
      preflight: preflightMap == null
          ? null
          : ListingPreflight.fromJson(preflightMap),
      placements: listMaps(json['placements'])
          .map(ListingPlacement.fromJson)
          .toList(),
      portalPhotos: listMaps(json['portalPhotos'])
          .map(ListingPhotoExportItem.fromJson)
          .toList(),
      showcasePhotos: listMaps(json['showcasePhotos'])
          .map(ListingPhotoExportItem.fromJson)
          .toList(),
      cobrokeGrants: listMaps(json['cobrokeGrants'])
          .map(CobrokeGrantItem.fromJson)
          .toList(),
      socialChannels: listMaps(json['socialChannels'])
          .map(SocialChannelItem.fromJson)
          .toList(),
    );
  }
}

class GeneratedListingCopyResult {
  const GeneratedListingCopyResult({
    required this.headline,
    required this.description,
    this.summary = '',
    this.mrt = const [],
    this.schools = const [],
    this.shopping = const [],
    this.conveniences = const [],
    this.verified = false,
    this.verificationNote,
    this.sources = const [],
    this.savedDraft = false,
  });

  final String headline;
  final String description;
  final String summary;
  final List<String> mrt;
  final List<String> schools;
  final List<String> shopping;
  final List<String> conveniences;
  final bool verified;
  final String? verificationNote;
  final List<String> sources;
  final bool savedDraft;

  factory GeneratedListingCopyResult.fromJson(Map<String, dynamic> json) {
    final amenities = json['amenities'] as Map<String, dynamic>? ?? const {};
    List<String> listOf(dynamic raw) =>
        (raw as List<dynamic>? ?? const []).whereType<String>().toList();
    return GeneratedListingCopyResult(
      headline: json['headline'] as String? ?? '',
      description: json['description'] as String? ?? '',
      summary: json['summary'] as String? ?? '',
      mrt: listOf(amenities['mrt']),
      schools: listOf(amenities['schools']),
      shopping: listOf(amenities['shopping']),
      conveniences: listOf(amenities['conveniences']),
      verified: json['verified'] == true,
      verificationNote: json['verificationNote'] as String?,
      sources: listOf(json['sources']),
      savedDraft: json['savedDraft'] == true,
    );
  }
}
