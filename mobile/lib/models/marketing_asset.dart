import '../l10n/l10n.dart';
import 'floor_plan.dart';
import 'listing.dart';
import 'maintenance.dart';

const marketingAutoRoomLabel = 'Auto';

const marketingRoomPresets = <String>[
  'Living room',
  'Master bedroom',
  'Bedroom',
  'Dining room',
  'Kitchen',
  'Bathroom',
  'Balcony',
  'Study',
  'Exterior',
];

const marketingStagingStyles = <String>[
  'MODERN_CONDO',
  'JAPANDI',
  'LUXURY_GCB',
  'MINIMALIST',
  'DECLUTTER_ONLY',
  'DAY_TO_DUSK',
];

const marketingQualityTiers = <String>['STANDARD', 'STUDIO_HD'];

int marketingQualityCreditCost(String quality) =>
    quality == 'STUDIO_HD' ? 2 : 1;

String marketingStagingStyleLabel(String style, {String country = 'SG'}) {
  if (style == 'LUXURY_GCB' &&
      country == 'MY' &&
      AppLanguage.locale.languageCode == 'en') {
    return 'Luxury bungalow';
  }
  return switch (style) {
    'MODERN_CONDO' => t.marketingStyleModernCondo,
    'JAPANDI' => t.marketingStyleJapandi,
    'LUXURY_GCB' => t.marketingStyleLuxuryGcb,
    'MINIMALIST' => t.marketingStyleMinimalist,
    'DECLUTTER_ONLY' => t.marketingStyleDeclutterOnly,
    'DAY_TO_DUSK' => 'Blue sky & twilight',
    _ => style,
  };
}

class MarketingUploadTarget {
  const MarketingUploadTarget({
    required this.assetId,
    required this.storagePath,
    required this.signedUrl,
  });

  final String assetId;
  final String storagePath;
  final String signedUrl;

  factory MarketingUploadTarget.fromJson(Map<String, dynamic> json) =>
      MarketingUploadTarget(
        assetId: json['assetId'] as String,
        storagePath: json['storagePath'] as String,
        signedUrl: json['signedUrl'] as String,
      );
}

class RoomDetection {
  const RoomDetection({
    required this.label,
    required this.suggestedLabel,
    required this.confidence,
    required this.alternatives,
    this.mismatch = false,
    this.currentLabel = '',
  });

  final String label;
  final String suggestedLabel;
  final String confidence; // high | low
  final List<String> alternatives;
  final bool mismatch;
  final String currentLabel;

  bool get isHighConfidence => confidence == 'high';

  RoomDetection copyWith({
    String? label,
    String? suggestedLabel,
    String? confidence,
    List<String>? alternatives,
    bool? mismatch,
    String? currentLabel,
  }) => RoomDetection(
    label: label ?? this.label,
    suggestedLabel: suggestedLabel ?? this.suggestedLabel,
    confidence: confidence ?? this.confidence,
    alternatives: alternatives ?? this.alternatives,
    mismatch: mismatch ?? this.mismatch,
    currentLabel: currentLabel ?? this.currentLabel,
  );

  factory RoomDetection.fromJson(Map<String, dynamic> json) => RoomDetection(
    label: json['label'] as String? ?? 'Room',
    suggestedLabel:
        json['suggestedLabel'] as String? ?? json['label'] as String? ?? 'Room',
    confidence: json['confidence'] as String? ?? 'low',
    alternatives: (json['alternatives'] as List<dynamic>? ?? const [])
        .whereType<String>()
        .toList(),
    mismatch: json['mismatch'] as bool? ?? false,
    currentLabel: json['currentLabel'] as String? ?? '',
  );
}

class MarketingAsset {
  const MarketingAsset({
    required this.id,
    required this.propertyId,
    required this.roomLabel,
    required this.variant,
    required this.mimeType,
    required this.sortOrder,
    required this.createdAt,
    required this.url,
    this.stagingStyle,
    this.qualityTier = 'STANDARD',
    this.creditsCost = 1,
    this.sourceAssetId,
    this.posterUrl,
    this.width,
    this.height,
    this.roomDetection,
  });

  final String id;
  final String propertyId;
  final String roomLabel;
  final String variant; // ORIGINAL | ENHANCED | STAGED
  final String? stagingStyle;
  final String qualityTier;
  final int creditsCost;
  final String? sourceAssetId;
  final String mimeType;
  final int? width;
  final int? height;
  final int sortOrder;
  final String createdAt;
  final String url;
  final String? posterUrl;
  final RoomDetection? roomDetection;

  bool get isOriginal => variant == 'ORIGINAL';
  bool get isEnhanced => variant == 'ENHANCED';
  bool get isStaged => variant == 'STAGED';

  factory MarketingAsset.fromJson(Map<String, dynamic> json) => MarketingAsset(
    id: json['id'] as String,
    propertyId: json['propertyId'] as String,
    roomLabel: json['roomLabel'] as String,
    variant: json['variant'] as String,
    stagingStyle: json['stagingStyle'] as String?,
    qualityTier: json['qualityTier'] as String? ?? 'STANDARD',
    creditsCost: (json['creditsCost'] as num?)?.toInt() ?? 1,
    sourceAssetId: json['sourceAssetId'] as String?,
    mimeType: json['mimeType'] as String,
    width: (json['width'] as num?)?.toInt(),
    height: (json['height'] as num?)?.toInt(),
    sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 0,
    createdAt: json['createdAt'] as String,
    url: json['url'] as String,
    posterUrl: json['posterUrl'] as String?,
    roomDetection: json['roomDetection'] is Map<String, dynamic>
        ? RoomDetection.fromJson(json['roomDetection'] as Map<String, dynamic>)
        : null,
  );
}

class MarketingStagingJob {
  const MarketingStagingJob({
    required this.id,
    required this.batchId,
    required this.sourceAssetId,
    required this.style,
    required this.qualityTier,
    required this.creditsCost,
    required this.status,
    required this.createdAt,
    this.resultAssetId,
    this.errorMessage,
    this.completedAt,
  });

  final String id;
  final String batchId;
  final String sourceAssetId;
  final String style;
  final String qualityTier;
  final int creditsCost;
  final String status; // QUEUED | PROCESSING | COMPLETED | FAILED
  final String? resultAssetId;
  final String? errorMessage;
  final String createdAt;
  final String? completedAt;

  bool get isQueued => status == 'QUEUED';
  bool get isProcessing => status == 'PROCESSING';
  bool get isActive => isQueued || isProcessing;
  bool get isCompleted => status == 'COMPLETED';
  bool get isFailed => status == 'FAILED';

  factory MarketingStagingJob.fromJson(Map<String, dynamic> json) =>
      MarketingStagingJob(
        id: json['id'] as String,
        batchId: json['batchId'] as String,
        sourceAssetId: json['sourceAssetId'] as String,
        style: json['style'] as String? ?? 'MODERN_CONDO',
        qualityTier: json['qualityTier'] as String? ?? 'STANDARD',
        creditsCost: (json['creditsCost'] as num?)?.toInt() ?? 1,
        status: json['status'] as String? ?? 'QUEUED',
        resultAssetId: json['resultAssetId'] as String?,
        errorMessage: json['errorMessage'] as String?,
        createdAt: json['createdAt'] as String? ?? '',
        completedAt: json['completedAt'] as String?,
      );
}

class MarketingStagingBatchResult {
  const MarketingStagingBatchResult({
    required this.batchId,
    required this.jobs,
    this.stagingUsage,
    this.skippedDuplicateCount = 0,
  });

  final String batchId;
  final List<MarketingStagingJob> jobs;
  final StagingUsage? stagingUsage;
  final int skippedDuplicateCount;

  factory MarketingStagingBatchResult.fromJson(Map<String, dynamic> json) =>
      MarketingStagingBatchResult(
        batchId: json['batchId'] as String,
        jobs: ((json['jobs'] as List<dynamic>?) ?? const [])
            .map((e) => MarketingStagingJob.fromJson(e as Map<String, dynamic>))
            .toList(),
        stagingUsage: json['stagingUsage'] == null
            ? null
            : StagingUsage.fromJson(
                json['stagingUsage'] as Map<String, dynamic>,
              ),
        skippedDuplicateCount:
            (json['skippedDuplicateCount'] as num?)?.toInt() ?? 0,
      );
}

class MarketingWorkspace {
  const MarketingWorkspace({
    required this.propertyId,
    required this.propertyAddress,
    required this.country,
    required this.stagingEnabled,
    required this.assets,
    this.agencyId,
    this.stagingJobs = const [],
    this.stagingUsage,
    this.branding,
    this.hasListingDescription = false,
    this.listingType = 'RENT',
    this.listingAskingPrice,
    this.floorPlans = const [],
    this.canEditFloorPlans = false,
  });

  final String propertyId;
  final String propertyAddress;
  final String country;
  final String? agencyId;
  final bool stagingEnabled;
  final StagingUsage? stagingUsage;
  final List<MarketingAsset> assets;
  final List<MarketingStagingJob> stagingJobs;
  final AgentBranding? branding;
  final bool hasListingDescription;
  final String listingType;
  final int? listingAskingPrice;
  final List<PropertyFloorPlan> floorPlans;
  final bool canEditFloorPlans;

  factory MarketingWorkspace.fromJson(Map<String, dynamic> json) =>
      MarketingWorkspace(
        propertyId: json['propertyId'] as String,
        propertyAddress: json['propertyAddress'] as String,
        country: json['country'] as String? ?? 'SG',
        agencyId: json['agencyId'] as String?,
        stagingEnabled: json['stagingEnabled'] as bool? ?? false,
        stagingUsage: json['stagingUsage'] == null
            ? null
            : StagingUsage.fromJson(
                json['stagingUsage'] as Map<String, dynamic>,
              ),
        assets: (json['assets'] as List<dynamic>)
            .map(
              (item) => MarketingAsset.fromJson(item as Map<String, dynamic>),
            )
            .toList(),
        stagingJobs: ((json['stagingJobs'] as List<dynamic>?) ?? const [])
            .map(
              (item) =>
                  MarketingStagingJob.fromJson(item as Map<String, dynamic>),
            )
            .toList(),
        branding: AgentBranding.fromResponse(json),
        hasListingDescription: json['hasListingDescription'] == true,
        listingType: json['listingType'] as String? ?? 'RENT',
        listingAskingPrice: (json['listingAskingPrice'] as num?)?.toInt(),
        floorPlans: ((json['floorPlans'] as List<dynamic>?) ?? const [])
            .map((p) => PropertyFloorPlan.fromJson(p as Map<String, dynamic>))
            .toList(),
        canEditFloorPlans: json['canEditFloorPlans'] == true,
      );
}

/// Returns a clamped display aspect ratio (`[0.62, 1.8]`) from [asset]'s pixel
/// dimensions, falling back to [fallback] and finally `4 / 3`.
double aspectRatioForAsset(
  MarketingAsset asset, {
  MarketingAsset? fallback,
}) {
  final w = asset.width;
  final h = asset.height;
  if (w != null && h != null && w > 0 && h > 0) {
    return (w / h).clamp(0.62, 1.8).toDouble();
  }
  if (fallback != null) {
    final fw = fallback.width;
    final fh = fallback.height;
    if (fw != null && fh != null && fw > 0 && fh > 0) {
      return (fw / fh).clamp(0.62, 1.8).toDouble();
    }
  }
  return 4 / 3;
}

class BatchStagingItem {
  const BatchStagingItem({required this.assetId, required this.style});

  final String assetId;
  final String style;

  Map<String, dynamic> toJson() => {'assetId': assetId, 'style': style};
}

class SmartBatchRoomAction {
  const SmartBatchRoomAction({
    required this.stage,
    this.style,
    this.reason,
  });

  final bool stage;
  final String? style;
  final String? reason;
}

final _exteriorRoomRe = RegExp(
  r'\b(balcony|exterior|terrace|patio|facade|pool|garden|courtyard)\b',
);
final _skipRoomRe = RegExp(
  r'\b(bathroom|toilet|washroom|kitchen|yard|bomb shelter|storeroom|store|utility|foyer|hallway|corridor)\b',
);

/// Suggests whether a marketing photo should be virtually staged, day-to-dusked,
/// or skipped by default in a multi-room shoot.
SmartBatchRoomAction smartBatchActionForRoom(
  String roomLabel,
  String defaultStyle,
) {
  final normalized = roomLabel.trim().toLowerCase();
  if (_exteriorRoomRe.hasMatch(normalized)) {
    return SmartBatchRoomAction(
      stage: true,
      style: defaultStyle == 'DECLUTTER_ONLY'
          ? 'DECLUTTER_ONLY'
          : 'DAY_TO_DUSK',
      reason: 'Exterior',
    );
  }
  if (_skipRoomRe.hasMatch(normalized)) {
    return const SmartBatchRoomAction(
      stage: false,
      reason: 'Best unstaged',
    );
  }
  return SmartBatchRoomAction(stage: true, style: defaultStyle);
}

/// Builds per-photo smart defaults, falling back to staging every photo when
/// all rooms in the batch would otherwise be skipped.
Map<String, SmartBatchRoomAction> buildSmartBatchPlan(
  List<({String id, String roomLabel})> rooms,
  String defaultStyle,
) {
  final plan = <String, SmartBatchRoomAction>{};
  var stageCount = 0;
  for (final room in rooms) {
    final decision = smartBatchActionForRoom(room.roomLabel, defaultStyle);
    plan[room.id] = decision;
    if (decision.stage) stageCount += 1;
  }
  if (rooms.isNotEmpty && stageCount == 0) {
    for (final room in rooms) {
      plan[room.id] = SmartBatchRoomAction(stage: true, style: defaultStyle);
    }
  }
  return plan;
}

String shortMarketingStyleLabel(String style, {String country = 'SG'}) =>
    switch (style) {
      'DAY_TO_DUSK' => 'Blue sky',
      'DECLUTTER_ONLY' => 'Declutter',
      _ => marketingStagingStyleLabel(style, country: country),
    };
