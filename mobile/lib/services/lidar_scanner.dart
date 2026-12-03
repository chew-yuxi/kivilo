import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import 'api_failure.dart';

class LidarPinHint {
  const LidarPinHint({
    required this.label,
    required this.x,
    required this.y,
  });

  final String label;
  final double x;
  final double y;

  Map<String, dynamic> toJson() => {'label': label, 'x': x, 'y': y};

  factory LidarPinHint.fromJson(Map<String, dynamic> json) => LidarPinHint(
    label: json['label'] as String,
    x: (json['x'] as num).toDouble().clamp(0.0, 1.0),
    y: (json['y'] as num).toDouble().clamp(0.0, 1.0),
  );
}

class LidarScanResult {
  const LidarScanResult({
    required this.imagePath,
    required this.width,
    required this.height,
    this.areaSqm,
    required this.label,
    this.pins = const [],
  });

  final String imagePath;
  final int width;
  final int height;
  final double? areaSqm;
  final String label;
  final List<LidarPinHint> pins;

  factory LidarScanResult.fromJson(Map<String, dynamic> json) =>
      LidarScanResult(
        imagePath: json['imagePath'] as String,
        width: (json['width'] as num).toInt(),
        height: (json['height'] as num).toInt(),
        areaSqm: (json['areaSqm'] as num?)?.toDouble(),
        label: (json['label'] as String?) ?? 'Scanned floor plan',
        pins: ((json['pins'] as List<dynamic>?) ?? const [])
            .map(
              (entry) => LidarPinHint.fromJson(
                Map<String, dynamic>.from(entry as Map),
              ),
            )
            .toList(),
      );
}

/// Progressive iOS Pro LiDAR scanner backed by Apple's RoomPlan framework via
/// MethodChannel `app.kivilo/room_plan`. Returns `false` cleanly on Android,
/// web, tests, and non-LiDAR iPhones.
class LidarScanner {
  const LidarScanner({
    MethodChannel? channel,
    this.platformIsIos,
  }) : _channel = channel ?? defaultChannel;

  static const defaultChannel = MethodChannel('app.kivilo/room_plan');

  final MethodChannel _channel;
  final bool? platformIsIos;

  bool get _isIos => platformIsIos ?? (!kIsWeb && Platform.isIOS);

  Future<bool> isSupported() async {
    if (!_isIos) return false;
    try {
      final supported = await _channel.invokeMethod<bool>('isSupported');
      return supported == true;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// Launches Apple's native RoomCaptureView and returns the projected 2D PNG
  /// floor plan, estimated area in sqm, and pin hints, or `null` if cancelled
  /// or unsupported.
  Future<LidarScanResult?> scanRoom() async {
    if (!_isIos) return null;
    try {
      final raw = await _channel.invokeMethod<Object?>('scanRoom');
      if (raw is! Map) return null;
      return LidarScanResult.fromJson(Map<String, dynamic>.from(raw));
    } on MissingPluginException {
      return null;
    } on PlatformException {
      throw ApiFailure(t.lidarScanFailed, null);
    }
  }
}
