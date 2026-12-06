import 'dart:typed_data';

/// Normalizes a room label into a canonical key matching the server's
/// `normalizeRoomKey` so pins link rooms across check-in, check-out, and renewals.
String normalizeRoomKey(String label) {
  final cleaned = label
      .trim()
      .toLowerCase()
      .replaceAll(RegExp(r'[_-]+'), ' ')
      .replaceAll(RegExp(r"[^a-z0-9/\s&']"), ' ')
      .replaceAll(RegExp(r'\s+'), ' ')
      .trim();
  if (cleaned.isEmpty) return '';
  for (final (pattern, canonical) in _roomAliases) {
    if (pattern.hasMatch(cleaned)) return canonical;
  }
  return cleaned;
}

final _roomAliases = <(RegExp, String)>[
  (
    RegExp(
      r'^(?:living(?:\s*(?:/|&|and)\s*dining)?|liv\.?\s*(?:/|&|and)\s*din(?:ing)?|living\s*(?:room|area|hall)|lounge)$',
    ),
    'living room',
  ),
  (RegExp(r'^(?:dining(?:\s*(?:room|area))?)$'), 'dining room'),
  (
    RegExp(
      r'^(?:mbr|m\.?\s*b\.?\s*r\.?|master(?:\s*(?:bed(?:room)?|suite|br))?|main\s*bed(?:room)?)$',
    ),
    'master bedroom',
  ),
  (
    RegExp(
      r'^(?:master\s*(?:bath(?:room)?|ensuite|en\s*suite|toilet|wc)|m\.?\s*bath(?:room)?|mbath|m\.?\s*b\.?|bath(?:room)?\s*1|b\s*1)$',
    ),
    'master bathroom',
  ),
  (
    RegExp(
      r'^(?:common\s*(?:bath(?:room)?|toilet|wc)|c\.?\s*bath(?:room)?|bath(?:room)?\s*2|b\s*2|guest\s*bath(?:room)?)$',
    ),
    'common bathroom',
  ),
  (RegExp(r'^(?:bath(?:room)?\s*3|b\s*3)$'), 'bathroom 3'),
  (RegExp(r'^(?:bath(?:room)?\s*4|b\s*4)$'), 'bathroom 4'),
  (RegExp(r'^(?:bath(?:room)?|toilet|wc|powder\s*room)$'), 'bathroom'),
  (RegExp(r'^(?:(?:(?:wet|dry)\s+)?kitchen(?:ette)?|kit\.?)$'), 'kitchen'),
  (
    RegExp(r'^(?:bed(?:room)?\s*2|br\s*2|junior\s*master(?:\s*bed(?:room)?)?)$'),
    'bedroom 2',
  ),
  (RegExp(r'^(?:bed(?:room)?\s*3|br\s*3)$'), 'bedroom 3'),
  (RegExp(r'^(?:bed(?:room)?\s*4|br\s*4)$'), 'bedroom 4'),
  (RegExp(r'^(?:bed(?:room)?\s*5|br\s*5)$'), 'bedroom 5'),
  (RegExp(r'^(?:bed(?:room)?\s*1|br\s*1|bed(?:room)?)$'), 'bedroom 1'),
  (RegExp(r'^(?:study(?:\s*room)?|home\s*office|office)$'), 'study'),
  (
    RegExp(
      r'^(?:bal\.?|balc(?:ony)?|p\.?\s*e\.?\s*s\.?|private\s*enclosed\s*space|patio|terrace|roof\s*terrace)$',
    ),
    'balcony',
  ),
  (
    RegExp(
      r"^(?:util\.?|utility(?:\s*/\s*yard)?|yard|service\s*yard|household\s*shelter|bomb\s*shelter|h\.?\s*s\.?|store(?:\s*room)?|storeroom|helper(?:'s)?\s*room|maid(?:'s)?\s*room)$",
    ),
    'utility / yard',
  ),
  (
    RegExp(r'^(?:foyer|entrance(?:\s*hall)?|entryway|hallway|porch|car\s*porch)$'),
    'entrance',
  ),
];

class FloorPlanPin {
  const FloorPlanPin({
    required this.id,
    required this.x,
    required this.y,
    required this.label,
    required this.roomKey,
  });

  final String id;
  final double x;
  final double y;
  final String label;
  final String roomKey;

  FloorPlanPin copyWith({
    String? id,
    double? x,
    double? y,
    String? label,
    String? roomKey,
  }) => FloorPlanPin(
    id: id ?? this.id,
    x: x ?? this.x,
    y: y ?? this.y,
    label: label ?? this.label,
    roomKey: roomKey ?? this.roomKey,
  );

  Map<String, dynamic> toPayload() => {
    'x': x.clamp(0.0, 1.0),
    'y': y.clamp(0.0, 1.0),
    'label': label,
  };

  factory FloorPlanPin.fromJson(Map<String, dynamic> json) => FloorPlanPin(
    id: json['id'] as String,
    x: (json['x'] as num).toDouble().clamp(0.0, 1.0),
    y: (json['y'] as num).toDouble().clamp(0.0, 1.0),
    label: json['label'] as String,
    roomKey: (json['roomKey'] as String?) ?? normalizeRoomKey(json['label'] as String),
  );
}

class PropertyFloorPlan {
  const PropertyFloorPlan({
    required this.id,
    required this.label,
    required this.sortOrder,
    required this.mimeType,
    this.width,
    this.height,
    this.source = 'UPLOAD',
    this.areaSqm,
    required this.url,
    this.posterUrl,
    required this.createdAt,
    this.pins = const [],
    this.memoryBytes,
  });

  final String id;
  final String label;
  final int sortOrder;
  final String mimeType;
  final int? width;
  final int? height;
  final String source;
  final double? areaSqm;
  final String url;
  final String? posterUrl;
  final String createdAt;
  final List<FloorPlanPin> pins;

  /// Optional in-memory bytes for offline previews and headless widget rendering tests.
  final Uint8List? memoryBytes;

  bool get isPdf => mimeType == 'application/pdf';
  bool get isLidar => source == 'LIDAR';

  double get aspectRatio {
    if (width != null && height != null && width! > 0 && height! > 0) {
      return width! / height!;
    }
    return 4 / 3;
  }

  factory PropertyFloorPlan.fromJson(Map<String, dynamic> json) =>
      PropertyFloorPlan(
        id: json['id'] as String,
        label: json['label'] as String,
        sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 0,
        mimeType: json['mimeType'] as String,
        width: (json['width'] as num?)?.toInt(),
        height: (json['height'] as num?)?.toInt(),
        source: (json['source'] as String?) ?? 'UPLOAD',
        areaSqm: (json['areaSqm'] as num?)?.toDouble(),
        url: json['url'] as String,
        posterUrl: json['posterUrl'] as String?,
        createdAt: json['createdAt'] as String,
        pins: ((json['pins'] as List<dynamic>?) ?? const [])
            .map((pin) => FloorPlanPin.fromJson(pin as Map<String, dynamic>))
            .toList(),
      );

  static List<PropertyFloorPlan> listFromJson(Object? json) =>
      ((json as List<dynamic>?) ?? const [])
          .map(
            (plan) => PropertyFloorPlan.fromJson(plan as Map<String, dynamic>),
          )
          .toList();
}
