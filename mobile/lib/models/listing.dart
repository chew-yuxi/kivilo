import 'floor_plan.dart';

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
  final String? kind; // share | portal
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

  factory PropertyListingWorkspace.fromJson(Map<String, dynamic> json) =>
      PropertyListingWorkspace(
        propertyId: json['propertyId'] as String,
        propertyAddress: json['propertyAddress'] as String,
        country: json['country'] as String? ?? 'SG',
        currency: json['currency'] as String? ?? 'SGD',
        listing: PropertyListingInfo.fromJson(
          json['listing'] as Map<String, dynamic>,
        ),
        channels: ((json['channels'] as List<dynamic>?) ?? const [])
            .map((e) => ListingChannel.fromJson(e as Map<String, dynamic>))
            .toList(),
        analytics: json['analytics'] == null
            ? const ListingAnalytics()
            : ListingAnalytics.fromJson(
                json['analytics'] as Map<String, dynamic>,
              ),
        enquiries: ((json['enquiries'] as List<dynamic>?) ?? const [])
            .map((e) => ListingEnquiryItem.fromJson(e as Map<String, dynamic>))
            .toList(),
        floorPlans: ((json['floorPlans'] as List<dynamic>?) ?? const [])
            .map((p) => PropertyFloorPlan.fromJson(p as Map<String, dynamic>))
            .toList(),
        canEditFloorPlans: json['canEditFloorPlans'] == true,
      );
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
