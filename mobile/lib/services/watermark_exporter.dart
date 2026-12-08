import 'dart:io';
import 'dart:isolate';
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
      if (firstParts.isNotEmpty) firstParts.join(', '),
      if (secondParts.isNotEmpty) secondParts.join(', '),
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
    ui.Image? baseImage = await _decodeUiImage(photoBytes);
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
      final imgW = baseImage.width;
      final imgH = baseImage.height;
      final width = imgW.toDouble();
      final height = imgH.toDouble();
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

      final stagedPillSize = options.isVirtuallyStaged
          ? _stagedDisclosureSize(pillFontSize)
          : Size.zero;
      final reserveStagedSpace =
          options.isVirtuallyStaged &&
              options.placement == WatermarkPlacement.bottomRight
          ? stagedPillSize.height + 10.0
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
            stagedPillSize: stagedPillSize,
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

      final rendered = await recorder.endRecording().toImage(imgW, imgH);
      baseImage.dispose();
      baseImage = null;
      logoImage?.dispose();
      logoImage = null;
      final Uint8List rgbaBytes;
      try {
        final rawData = await rendered.toByteData(
          format: ui.ImageByteFormat.rawRgba,
        );
        if (rawData == null) {
          throw StateError('Unable to encode watermarked photo');
        }
        rgbaBytes = Uint8List.fromList(
          rawData.buffer.asUint8List(
            rawData.offsetInBytes,
            rawData.lengthInBytes,
          ),
        );
      } finally {
        rendered.dispose();
      }
      return await Isolate.run(() {
        final decoded = img.Image.fromBytes(
          width: imgW,
          height: imgH,
          bytes: rgbaBytes.buffer,
          bytesOffset: rgbaBytes.offsetInBytes,
          numChannels: 4,
          order: img.ChannelOrder.rgba,
        );
        return Uint8List.fromList(img.encodeJpg(decoded, quality: 92));
      });
    } finally {
      baseImage?.dispose();
      logoImage?.dispose();
    }
  }

  static Size _stagedDisclosureSize(double fontSize) {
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
    return Size(painter.width + padX * 2, fontSize * 1.9);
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
    required Size stagedPillSize,
    required bool alignLeft,
    required double alpha,
  }) {
    final padX = titleFontSize * 0.75;
    final padY = titleFontSize * 0.5;
    final lineGap = 6.0;
    final maxBoxWidth = math.max(80.0, canvasSize.width - margin * 2);

    // Reserve logo size cleanly within canvas bounds before laying out text.
    final estTextH = lines.isEmpty
        ? 0.0
        : titleFontSize * 1.2 +
              math.max(0, lines.length - 1) * (subFontSize * 1.2 + lineGap);
    double logoW = 0;
    double logoH = 0;
    if (logoImage != null) {
      logoH = math.max(estTextH, titleFontSize * 1.5);
      logoW = logoH * (logoImage.width / math.max(1, logoImage.height));
      if (logoW > canvasSize.width * 0.22) {
        logoW = canvasSize.width * 0.22;
        logoH = logoW * (logoImage.height / math.max(1, logoImage.width));
      }
    }
    final logoGap = logoImage != null && lines.isNotEmpty ? 12.0 : 0.0;
    final maxTextWidth = math.max(
      24.0,
      math.min(
        canvasSize.width * 0.72,
        maxBoxWidth - padX * 2 - logoW - logoGap,
      ),
    );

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
        ellipsis: '…',
      )..layout(maxWidth: maxTextWidth);
      painters.add(painter);
    }

    final textWidth = painters.fold<double>(
      0,
      (maxW, painter) => math.max(maxW, painter.width),
    );
    final textHeight = painters.isEmpty
        ? 0.0
        : painters.fold<double>(0, (sum, painter) => sum + painter.height) +
              (painters.length - 1) * lineGap;
    if (logoImage != null) {
      logoH = math.max(textHeight, titleFontSize * 1.5);
      logoW = logoH * (logoImage.width / math.max(1, logoImage.height));
      if (logoW > canvasSize.width * 0.22) {
        logoW = canvasSize.width * 0.22;
        logoH = logoW * (logoImage.height / math.max(1, logoImage.width));
      }
    }
    final resolvedLogoGap = logoImage != null && painters.isNotEmpty ? 12.0 : 0.0;
    final boxW = math.min(
      maxBoxWidth,
      padX * 2 + logoW + resolvedLogoGap + textWidth,
    );
    final boxH = padY * 2 + math.max(textHeight, logoH);

    final rawLeft = alignLeft ? margin : canvasSize.width - margin - boxW;
    final left = rawLeft
        .clamp(margin, math.max(margin, canvasSize.width - margin - boxW))
        .toDouble();
    var clearance = reserveBottomSpace;
    if (alignLeft && stagedPillSize.width > 0) {
      final pillLeft = canvasSize.width - margin - stagedPillSize.width;
      if (left + boxW + 8.0 > pillLeft) {
        clearance = math.max(clearance, stagedPillSize.height + 10.0);
      }
    }
    final top = (canvasSize.height - margin - boxH - clearance)
        .clamp(margin, math.max(margin, canvasSize.height - margin - boxH))
        .toDouble();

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
