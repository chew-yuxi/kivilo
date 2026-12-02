import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:gal/gal.dart';
import 'package:image/image.dart' as img;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../models/maintenance.dart';

enum WatermarkPlacement { bottomRight, bottomLeft, diagonal }

class WatermarkOptions {
  const WatermarkOptions({
    this.agentName,
    this.branding,
    this.logoBytes,
    this.country = 'SG',
    this.placement = WatermarkPlacement.bottomRight,
    this.opacity = 0.85,
    this.isVirtuallyStaged = false,
    this.includeBranding = true,
  });

  final String? agentName;
  final AgentBranding? branding;
  final Uint8List? logoBytes;
  final String country;
  final WatermarkPlacement placement;
  final double opacity;

  /// Mandatory CEA-safe disclosure: always draws a clean bottom-right
  /// "Virtually staged" pill badge on exported staged photos.
  final bool isVirtuallyStaged;

  /// When false, omits agency branding lines and logo while retaining the
  /// mandatory "Virtually staged" pill when [isVirtuallyStaged] is true.
  final bool includeBranding;

  List<String> get lines {
    if (!includeBranding) return const [];
    final regLabel = country == 'MY' ? 'REN' : 'CEA';
    final reg = branding?.ceaRegistration?.trim();
    final name = agentName?.trim();
    final agency = branding?.agencyName.trim();
    final phone = branding?.phone?.trim();

    final firstParts = <String>[
      if (name != null && name.isNotEmpty) name,
      if (reg != null && reg.isNotEmpty) '$regLabel $reg',
    ];
    final secondParts = <String>[
      if (agency != null && agency.isNotEmpty) agency,
      if (phone != null && phone.isNotEmpty) phone,
    ];
    return [
      if (firstParts.isNotEmpty) firstParts.join(' · '),
      if (secondParts.isNotEmpty) secondParts.join(' · '),
    ];
  }
}

typedef PhotoLibrarySaver = Future<void> Function(
  Uint8List bytes, {
  required String name,
});

typedef PhotoSharer = Future<void> Function(
  Uint8List bytes, {
  required String name,
  String? text,
});

/// Pure Dart watermark compositor using `dart:ui` Canvas and `package:image`.
/// Zero new native plugins; saves directly via the existing `gal` plugin.
class WatermarkExporter {
  static const stagedDisclosureText = 'Virtually staged';

  static Future<ui.Image> _decodeUiImage(Uint8List bytes) async {
    final codec = await ui.instantiateImageCodec(bytes);
    final frame = await codec.getNextFrame();
    codec.dispose();
    return frame.image;
  }

  /// Composites agent branding watermark (and mandatory "Virtually staged" pill
  /// when [options.isVirtuallyStaged] is true) onto [photoBytes] and returns
  /// high-quality JPEG bytes.
  static Future<Uint8List> compose(
    Uint8List photoBytes,
    WatermarkOptions options,
  ) async {
    if (!options.includeBranding && !options.isVirtuallyStaged) {
      return photoBytes;
    }
    final baseImage = await _decodeUiImage(photoBytes);
    ui.Image? logoImage;
    if (options.includeBranding &&
        options.logoBytes != null &&
        options.logoBytes!.isNotEmpty) {
      try {
        logoImage = await _decodeUiImage(options.logoBytes!);
      } catch (_) {
        logoImage = null;
      }
    }

    try {
      final width = baseImage.width.toDouble();
      final height = baseImage.height.toDouble();
      final shortSide = math.min(width, height);
      final margin = math.max(16.0, shortSide * 0.03);
      final alpha = options.opacity.clamp(0.25, 1.0).toDouble();

      final recorder = ui.PictureRecorder();
      final canvas = ui.Canvas(recorder, Rect.fromLTWH(0, 0, width, height));
      canvas.drawImage(baseImage, Offset.zero, Paint());

      final lines = options.lines;
      final titleFontSize = math.max(16.0, shortSide * 0.028);
      final subFontSize = math.max(13.0, shortSide * 0.022);
      final pillFontSize = math.max(13.0, shortSide * 0.022);

      // Compute mandatory disclosure pill height so bottom-right watermark
      // never overlaps it.
      final stagedPillHeight = pillFontSize * 1.9;
      final reserveStagedSpace =
          options.isVirtuallyStaged &&
              options.placement == WatermarkPlacement.bottomRight
          ? stagedPillHeight + 10.0
          : 0.0;

      if (options.includeBranding && (lines.isNotEmpty || logoImage != null)) {
        if (options.placement == WatermarkPlacement.diagonal) {
          _drawDiagonalWatermark(
            canvas,
            Size(width, height),
            lines: lines.isEmpty ? const ['Kivilo'] : lines,
            titleFontSize: titleFontSize * 1.3,
            subFontSize: subFontSize * 1.2,
            alpha: alpha * 0.72,
          );
        } else {
          _drawCornerWatermark(
            canvas,
            Size(width, height),
            lines: lines,
            logoImage: logoImage,
            titleFontSize: titleFontSize,
            subFontSize: subFontSize,
            margin: margin,
            reserveBottomSpace: reserveStagedSpace,
            alignLeft: options.placement == WatermarkPlacement.bottomLeft,
            alpha: alpha,
          );
        }
      }

      if (options.isVirtuallyStaged) {
        _drawStagedDisclosurePill(
          canvas,
          Size(width, height),
          fontSize: pillFontSize,
          margin: margin,
        );
      }

      final rendered = await recorder.endRecording().toImage(
        baseImage.width,
        baseImage.height,
      );
      try {
        final pngData = await rendered.toByteData(
          format: ui.ImageByteFormat.png,
        );
        if (pngData == null) {
          throw StateError('Unable to encode watermarked photo');
        }
        final pngBytes = pngData.buffer.asUint8List(
          pngData.offsetInBytes,
          pngData.lengthInBytes,
        );
        final decoded = img.decodePng(pngBytes);
        if (decoded == null) return pngBytes;
        return Uint8List.fromList(img.encodeJpg(decoded, quality: 92));
      } finally {
        rendered.dispose();
      }
    } finally {
      baseImage.dispose();
      logoImage?.dispose();
    }
  }

  static void _drawCornerWatermark(
    Canvas canvas,
    Size canvasSize, {
    required List<String> lines,
    required ui.Image? logoImage,
    required double titleFontSize,
    required double subFontSize,
    required double margin,
    required double reserveBottomSpace,
    required bool alignLeft,
    required double alpha,
  }) {
    final painters = <TextPainter>[];
    for (var i = 0; i < lines.length; i++) {
      final painter = TextPainter(
        text: TextSpan(
          text: lines[i],
          style: TextStyle(
            color: Colors.white.withValues(
              alpha: i == 0 ? alpha : alpha * 0.88,
            ),
            fontSize: i == 0 ? titleFontSize : subFontSize,
            fontWeight: i == 0 ? FontWeight.w600 : FontWeight.w500,
          ),
        ),
        textDirection: TextDirection.ltr,
        maxLines: 1,
      )..layout(maxWidth: canvasSize.width * 0.72);
      painters.add(painter);
    }

    final padX = titleFontSize * 0.75;
    final padY = titleFontSize * 0.5;
    final lineGap = 6.0;
    final textWidth = painters.fold<double>(
      0,
      (maxW, painter) => math.max(maxW, painter.width),
    );
    final textHeight = painters.isEmpty
        ? 0.0
        : painters.fold<double>(0, (sum, painter) => sum + painter.height) +
              (painters.length - 1) * lineGap;

    double logoW = 0;
    double logoH = 0;
    if (logoImage != null) {
      logoH = math.max(textHeight, titleFontSize * 1.5);
      logoW = logoH * (logoImage.width / math.max(1, logoImage.height));
      if (logoW > canvasSize.width * 0.22) {
        logoW = canvasSize.width * 0.22;
        logoH = logoW * (logoImage.height / math.max(1, logoImage.width));
      }
    }
    final logoGap = logoImage != null && painters.isNotEmpty ? 12.0 : 0.0;
    final boxW = padX * 2 + logoW + logoGap + textWidth;
    final boxH = padY * 2 + math.max(textHeight, logoH);

    final left = alignLeft ? margin : canvasSize.width - margin - boxW;
    final top = canvasSize.height - margin - boxH - reserveBottomSpace;

    final rect = RRect.fromRectAndRadius(
      Rect.fromLTWH(left, top, boxW, boxH),
      const Radius.circular(10),
    );
    canvas.drawRRect(
      rect,
      Paint()..color = const Color(0xFF111827).withValues(alpha: 0.78 * alpha),
    );

    var cursorX = left + padX;
    if (logoImage != null) {
      final logoTop = top + (boxH - logoH) / 2;
      canvas.drawImageRect(
        logoImage,
        Rect.fromLTWH(
          0,
          0,
          logoImage.width.toDouble(),
          logoImage.height.toDouble(),
        ),
        Rect.fromLTWH(cursorX, logoTop, logoW, logoH),
        Paint()..color = Colors.white.withValues(alpha: alpha),
      );
      cursorX += logoW + logoGap;
    }

    var cursorY = top + (boxH - textHeight) / 2;
    for (final painter in painters) {
      painter.paint(canvas, Offset(cursorX, cursorY));
      cursorY += painter.height + lineGap;
    }
  }

  static void _drawDiagonalWatermark(
    Canvas canvas,
    Size canvasSize, {
    required List<String> lines,
    required double titleFontSize,
    required double subFontSize,
    required double alpha,
  }) {
    canvas.save();
    canvas.translate(canvasSize.width / 2, canvasSize.height / 2);
    canvas.rotate(-math.pi / 6);

    final painters = <TextPainter>[];
    for (var i = 0; i < lines.length; i++) {
      final painter = TextPainter(
        text: TextSpan(
          text: lines[i],
          style: TextStyle(
            color: Colors.white.withValues(alpha: alpha),
            fontSize: i == 0 ? titleFontSize : subFontSize,
            fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w500,
            shadows: [
              Shadow(
                color: Colors.black.withValues(alpha: 0.35 * alpha),
                blurRadius: 6,
                offset: const Offset(0, 2),
              ),
            ],
          ),
        ),
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.center,
      )..layout(maxWidth: canvasSize.width * 0.9);
      painters.add(painter);
    }

    final totalH =
        painters.fold<double>(0, (sum, p) => sum + p.height) +
        math.max(0, painters.length - 1) * 8.0;
    var y = -totalH / 2;
    for (final painter in painters) {
      painter.paint(canvas, Offset(-painter.width / 2, y));
      y += painter.height + 8.0;
    }
    canvas.restore();
  }

  static void _drawStagedDisclosurePill(
    Canvas canvas,
    Size canvasSize, {
    required double fontSize,
    required double margin,
  }) {
    final painter = TextPainter(
      text: TextSpan(
        text: stagedDisclosureText,
        style: TextStyle(
          color: Colors.white,
          fontSize: fontSize,
          fontWeight: FontWeight.w600,
        ),
      ),
      textDirection: TextDirection.ltr,
      maxLines: 1,
    )..layout();

    final padX = fontSize * 0.75;
    final pillW = painter.width + padX * 2;
    final pillH = fontSize * 1.9;
    final left = canvasSize.width - margin - pillW;
    final top = canvasSize.height - margin - pillH;

    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(left, top, pillW, pillH),
        Radius.circular(pillH / 2),
      ),
      Paint()..color = const Color(0xFF111827).withValues(alpha: 0.9),
    );
    painter.paint(
      canvas,
      Offset(left + padX, top + (pillH - painter.height) / 2),
    );
  }

  static Future<Uint8List> exportAndSave({
    required Uint8List photoBytes,
    required WatermarkOptions options,
    String? filePrefix,
    PhotoLibrarySaver? saver,
  }) async {
    final composited = await compose(photoBytes, options);
    final name =
        '${filePrefix ?? 'Kivilo-Marketing'}-${DateTime.now().microsecondsSinceEpoch}';
    if (saver != null) {
      await saver(composited, name: name);
    } else {
      await Gal.putImageBytes(composited, name: name);
    }
    return composited;
  }

  static Future<void> shareBytes(
    Uint8List bytes, {
    required String name,
    String? text,
  }) async {
    final dir = await getTemporaryDirectory();
    final safeName = name.endsWith('.jpg') || name.endsWith('.jpeg')
        ? name
        : '$name.jpg';
    final file = File('${dir.path}/$safeName');
    await file.writeAsBytes(bytes, flush: true);
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path, mimeType: 'image/jpeg')],
        text: text,
      ),
    );
  }

  static Future<Uint8List> composeAndShare({
    required Uint8List photoBytes,
    required WatermarkOptions options,
    String? filePrefix,
    String? text,
    PhotoSharer? sharer,
  }) async {
    final composited = await compose(photoBytes, options);
    final name =
        '${filePrefix ?? 'Kivilo-Marketing'}-${DateTime.now().microsecondsSinceEpoch}';
    if (sharer != null) {
      await sharer(composited, name: name, text: text);
    } else {
      await shareBytes(composited, name: name, text: text);
    }
    return composited;
  }
}
