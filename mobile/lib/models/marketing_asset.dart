import '../l10n/l10n.dart';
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

String marketingStagingStyleLabel(String style) => switch (style) {
  'MODERN_CONDO' => t.marketingStyleModernCondo,
  'JAPANDI' => t.marketingStyleJapandi,
  'LUXURY_GCB' => t.marketingStyleLuxuryGcb,
  'MINIMALIST' => t.marketingStyleMinimalist,
  'DECLUTTER_ONLY' => t.marketingStyleDeclutterOnly,
  'DAY_TO_DUSK' => 'Blue sky & twilight',
  _ => style,
};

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
  );
}

class MarketingWorkspace {
  const MarketingWorkspace({
    required this.propertyId,
    required this.propertyAddress,
    required this.country,
    required this.stagingEnabled,
    required this.assets,
    this.stagingUsage,
    this.branding,
  });

  final String propertyId;
  final String propertyAddress;
  final String country;
  final bool stagingEnabled;
  final StagingUsage? stagingUsage;
  final List<MarketingAsset> assets;
  final AgentBranding? branding;

  factory MarketingWorkspace.fromJson(Map<String, dynamic> json) =>
      MarketingWorkspace(
        propertyId: json['propertyId'] as String,
        propertyAddress: json['propertyAddress'] as String,
        country: json['country'] as String? ?? 'SG',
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
        branding: AgentBranding.fromResponse(json),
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
