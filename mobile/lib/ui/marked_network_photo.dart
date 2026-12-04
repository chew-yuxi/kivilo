import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../screens/photo_mark_screen.dart';
import 'kivilo_components.dart';
import 'kivilo_theme.dart';
import '../services/photo_cache.dart';

class MarkedNetworkPhoto extends StatelessWidget {
  const MarkedNetworkPhoto({
    super.key,
    required this.url,
    this.placeholderUrl,
    this.annotations,
    this.fit = BoxFit.cover,
    this.semanticLabel,
    this.cacheWidth,
  });

  final String url;

  /// The photo's small copy, drawn at once while a full-size [url] downloads.
  final String? placeholderUrl;
  final Map<String, dynamic>? annotations;
  final BoxFit fit;
  final String? semanticLabel;
  final int? cacheWidth;

  @override
  Widget build(BuildContext context) => MarkedPhoto(
    image: StoredNetworkImage(url),
    placeholder: placeholderUrl == null
        ? null
        : StoredNetworkImage(placeholderUrl!),
    annotations: annotations,
    fit: fit,
    semanticLabel: semanticLabel,
    cacheWidth: cacheWidth,
    errorIcon: Icons.broken_image_outlined,
  );
}

/// Keeps a decoded photo visible while its local source hands over to storage.
/// Callers key each photo by its identity so another photo never inherits its frame.
/// Marks share the image's contained box and never alter the original bytes.
class MarkedPhoto extends StatelessWidget {
  const MarkedPhoto({
    super.key,
    required this.image,
    this.placeholder,
    this.annotations,
    this.fit = BoxFit.cover,
    this.semanticLabel,
    this.cacheWidth,
    this.errorIcon = Icons.broken_image,
  });

  final ImageProvider image;

  /// Drawn in the same box until [image] has its first frame. It has the same
  /// proportions, so the marks sit on it exactly as on the full photo.
  final ImageProvider? placeholder;
  final Map<String, dynamic>? annotations;
  final BoxFit fit;
  final String? semanticLabel;
  final int? cacheWidth;
  final IconData errorIcon;

  List<Map<String, dynamic>> get _marks =>
      ((annotations?['marks'] as List<dynamic>?) ?? const [])
          .cast<Map<String, dynamic>>();

  Widget _image(BuildContext context, BoxFit imageFit) {
    final kivilo = context.kivilo;
    return Image(
      image: ResizeImage.resizeIfNeeded(cacheWidth, null, image),
      fit: imageFit,
      gaplessPlayback: true,
      semanticLabel: semanticLabel,
      frameBuilder: placeholder == null
          ? kiviloImageFadeFrameBuilder
          : (_, child, frame, synchronous) => frame != null || synchronous
                ? child
                : Image(
                    image: placeholder!,
                    fit: imageFit,
                    gaplessPlayback: true,
                    // The full photo reports its own failure; a missing small copy
                    // only means nothing shows until it arrives.
                    errorBuilder: (_, _, _) => const SizedBox.shrink(),
                  ),
      errorBuilder: (_, _, _) => ColoredBox(
        color: kivilo.surfaceRaised,
        child: Icon(errorIcon, color: kivilo.inkSubtle),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final width = (annotations?['w'] as num?)?.toDouble();
    final height = (annotations?['h'] as num?)?.toDouble();
    final marks = _marks;
    final marked = marks.isNotEmpty && width != null && height != null;

    return LayoutBuilder(
      builder: (context, limits) {
        double? photoWidth = limits.hasTightWidth ? limits.maxWidth : null;
        double? photoHeight = limits.hasTightHeight ? limits.maxHeight : null;
        if (marked) {
          final maxWidth = limits.hasBoundedWidth ? limits.maxWidth : width;
          final maxHeight = limits.hasBoundedHeight ? limits.maxHeight : height;
          final scale = math.min(maxWidth / width, maxHeight / height);
          photoWidth = width * scale;
          photoHeight = height * scale;
        }
        return Center(
          widthFactor: 1,
          heightFactor: 1,
          child: SizedBox(
            width: photoWidth,
            height: photoHeight,
            child: Stack(
              fit: marked ? StackFit.expand : StackFit.passthrough,
              children: [
                _image(context, marked ? BoxFit.fill : fit),
                if (marked)
                  Positioned.fill(
                    child: CustomPaint(painter: MarkPainter(marks)),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}
