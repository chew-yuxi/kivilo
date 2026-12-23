import 'dart:io';
import 'dart:isolate';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
    this.agencyPhone,
    this.logoBytes,
    this.country = 'SG',
    this.placement = WatermarkPlacement.bottomRight,
    this.opacity = 0.85,
    this.isVirtuallyStaged = false,
    this.includeBranding = true,
  });

  final String? agentName;
  final AgentBranding? branding;

  /// Optional distinct firm office phone (required alongside negotiator mobile
  /// on Malaysia BOVAEP / MEAS 6.2 advertisements).
  final String? agencyPhone;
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

  static String formatRegistration(String raw, {required String country}) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return '';
    if (country == 'MY') {
      if (RegExp(
        r'^(?:REN|REA|PEA)(?=$|[\s\d\-/])',
        caseSensitive: false,
      ).hasMatch(trimmed)) {
        return trimmed;
      }
      return 'REN $trimmed';
    }
    if (RegExp(
      r'^CEA(?=$|[\s\d\-/])',
      caseSensitive: false,
    ).hasMatch(trimmed)) {
      return trimmed;
    }
    return 'CEA $trimmed';
  }

  static String formatAgencyLicence(String raw, {required String country}) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return '';
    if (country == 'MY') {
      return trimmed;
    }
    if (RegExp(r'^Licence\b', caseSensitive: false).hasMatch(trimmed)) {
      return trimmed;
    }
    return 'Licence $trimmed';
  }

  List<String> get lines {
    if (!includeBranding) return const [];
    final rawReg = branding?.ceaRegistration?.trim();
    final formattedReg = rawReg != null && rawReg.isNotEmpty
        ? formatRegistration(rawReg, country: country)
        : null;
    final name = agentName?.trim();
    final agency = branding?.agencyName.trim();
    final licence = branding?.agencyLicence?.trim();
    final formattedLicence = licence != null && licence.isNotEmpty
        ? formatAgencyLicence(licence, country: country)
        : null;
    final mobile = branding?.phone?.trim() ?? '';
    final office = agencyPhone?.trim() ?? '';
    final distinctPhones =
        mobile.isNotEmpty &&
        office.isNotEmpty &&
        mobile.replaceAll(RegExp(r'\s+'), '') !=
            office.replaceAll(RegExp(r'\s+'), '');

    final firstParts = <String>[
      if (name != null && name.isNotEmpty) name,
      if (formattedReg != null && formattedReg.isNotEmpty) formattedReg,
      if (distinctPhones) mobile,
    ];
    final secondParts = <String>[
      if (agency != null && agency.isNotEmpty) agency,
      if (formattedLicence != null && formattedLicence.isNotEmpty)
        formattedLicence,
      if (distinctPhones)
        office
      else if (mobile.isNotEmpty)
        mobile
      else if (office.isNotEmpty)
        office,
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

typedef AlbumLibrarySaver = Future<void> Function(
  Uint8List bytes, {
  required String name,
  required String album,
});

typedef PhotoSharer = Future<void> Function(
  Uint8List bytes, {
  required String name,
  String? text,
});

typedef MultiFileSharer = Future<void> Function(List<XFile> files);
typedef CaptionCopier = Future<void> Function(String caption);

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

  @visibleForTesting
  static List<TextPainter> layoutCornerPainters({
    required List<String> lines,
    required double titleFontSize,
    required double subFontSize,
    required double maxTextWidth,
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
      )..layout(maxWidth: maxTextWidth);
      painters.add(painter);
    }
    return painters;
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
    final reservedLogoW = logoW;
    final logoGap = logoImage != null && lines.isNotEmpty ? 12.0 : 0.0;
    final maxTextWidth = math.max(
      24.0,
      math.min(
        canvasSize.width * 0.84,
        maxBoxWidth - padX * 2 - logoW - logoGap,
      ),
    );

    final painters = layoutCornerPainters(
      lines: lines,
      titleFontSize: titleFontSize,
      subFontSize: subFontSize,
      maxTextWidth: maxTextWidth,
      alpha: alpha,
    );

    final textWidth = painters.fold<double>(
      0,
      (maxW, painter) => math.max(maxW, painter.width),
    );
    final textHeight = painters.isEmpty
        ? 0.0
        : painters.fold<double>(0, (sum, painter) => sum + painter.height) +
              (painters.length - 1) * lineGap;
    if (logoImage != null) {
      logoH = math.max(
        math.min(textHeight, titleFontSize * 2.6),
        titleFontSize * 1.5,
      );
      logoW = logoH * (logoImage.width / math.max(1, logoImage.height));
      final maxAllowedLogoW = math.min(canvasSize.width * 0.22, reservedLogoW);
      if (logoW > maxAllowedLogoW && maxAllowedLogoW > 0) {
        logoW = maxAllowedLogoW;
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

  @visibleForTesting
  static AlbumLibrarySaver? debugAlbumSaverOverride;

  @visibleForTesting
  static MultiFileSharer? debugMultiFileSharerOverride;

  @visibleForTesting
  static CaptionCopier? debugCaptionCopierOverride;

  /// Saves an ordered batch of photos into a dedicated album in Apple Photos or
  /// Android Gallery so agents can upload them cleanly into property portals.
  static Future<int> saveOrderedAlbumBatch(
    List<({Uint8List bytes, String fileName})> items, {
    required String albumName,
    AlbumLibrarySaver? saver,
  }) async {
    final cleanAlbum = albumName.trim().isEmpty ? 'Kivilo' : albumName.trim();
    final resolvedSaver = saver ?? debugAlbumSaverOverride;
    var saved = 0;
    for (final item in items) {
      if (resolvedSaver != null) {
        await resolvedSaver(item.bytes, name: item.fileName, album: cleanAlbum);
      } else {
        await Gal.putImageBytes(
          item.bytes,
          name: item.fileName,
          album: cleanAlbum,
        );
      }
      saved += 1;
    }
    return saved;
  }

  /// Copies [caption] to the system clipboard first, writes [files] to temp
  /// storage, and opens the native share sheet with [files] and [caption] text
  /// so targets that accept text receive it while clipboard remains a backup.
  static Future<void> shareFilesWithCopiedCaption({
    required List<({Uint8List bytes, String fileName})> files,
    required String caption,
    CaptionCopier? copyCaption,
    MultiFileSharer? sharer,
  }) async {
    final trimmedCaption = caption.trim();
    if (trimmedCaption.isNotEmpty) {
      final copier = copyCaption ?? debugCaptionCopierOverride;
      if (copier != null) {
        await copier(trimmedCaption);
      } else {
        await Clipboard.setData(ClipboardData(text: trimmedCaption));
      }
    }
    final resolvedSharer = sharer ?? debugMultiFileSharerOverride;
    final xFiles = <XFile>[];
    if (resolvedSharer != null) {
      for (var i = 0; i < files.length; i++) {
        final item = files[i];
        final safeName = item.fileName.trim().isEmpty
            ? 'kivilo-share-$i.jpg'
            : item.fileName.trim();
        final lower = safeName.toLowerCase();
        final mimeType = lower.endsWith('.pdf')
            ? 'application/pdf'
            : lower.endsWith('.png')
            ? 'image/png'
            : 'image/jpeg';
        xFiles.add(
          XFile.fromData(item.bytes, mimeType: mimeType, name: safeName),
        );
      }
      await resolvedSharer(xFiles);
      return;
    }
    final dir = await getTemporaryDirectory();
    for (var i = 0; i < files.length; i++) {
      final item = files[i];
      final safeName = item.fileName.trim().isEmpty
          ? 'kivilo-share-$i.jpg'
          : item.fileName.trim();
      final lower = safeName.toLowerCase();
      final mimeType = lower.endsWith('.pdf')
          ? 'application/pdf'
          : lower.endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';
      final file = File('${dir.path}/$safeName');
      await file.writeAsBytes(item.bytes, flush: true);
      xFiles.add(XFile(file.path, mimeType: mimeType, name: safeName));
    }
    await SharePlus.instance.share(
      ShareParams(
        files: xFiles,
        text: trimmedCaption.isEmpty ? null : trimmedCaption,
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
