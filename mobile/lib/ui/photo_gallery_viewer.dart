import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../services/photo_cache.dart';
import 'kivilo_routes.dart';
import 'kivilo_theme.dart';
import 'marked_network_photo.dart';
import 'save_photo_copy.dart';

class GalleryPhoto {
  const GalleryPhoto({
    required this.url,
    this.posterUrl,
    this.annotations,
    this.title,
    this.caption,
  });

  final String url;
  final String? posterUrl;
  final Map<String, dynamic>? annotations;
  final String? title;
  final String? caption;
}

/// Full-screen swipeable photo gallery with pinch-to-zoom, preserved mark
/// overlays, page counter, and optional save-to-library control.
class PhotoGalleryViewer extends StatefulWidget {
  const PhotoGalleryViewer({
    super.key,
    required this.photos,
    this.initialIndex = 0,
    this.allowSaveCopy = false,
  });

  final List<GalleryPhoto> photos;
  final int initialIndex;
  final bool allowSaveCopy;

  @override
  State<PhotoGalleryViewer> createState() => _PhotoGalleryViewerState();
}

class _PhotoGalleryViewerState extends State<PhotoGalleryViewer> {
  late int _index = widget.photos.isEmpty
      ? 0
      : widget.initialIndex.clamp(0, widget.photos.length - 1);
  late final PageController _controller = PageController(initialPage: _index);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final current = widget.photos[_index];
    final title = current.title?.trim().isNotEmpty == true
        ? current.title!.trim()
        : t.photo;
    final caption = current.caption?.trim();
    final multiple = widget.photos.length > 1;

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        systemOverlayStyle: SystemUiOverlayStyle.light,
        title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          if (multiple)
            Center(
              child: Padding(
                padding: const EdgeInsets.only(right: 16),
                child: Text(
                  '${_index + 1} / ${widget.photos.length}',
                  style: const TextStyle(
                    color: Colors.white70,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
        ],
      ),
      body: PageView.builder(
        controller: _controller,
        itemCount: widget.photos.length,
        onPageChanged: (next) {
          HapticFeedback.selectionClick();
          setState(() => _index = next);
        },
        itemBuilder: (context, index) {
          final photo = widget.photos[index];
          return Center(
            child: InteractiveViewer(
              minScale: 0.8,
              maxScale: 5,
              child: MarkedNetworkPhoto(
                url: photo.url,
                placeholderUrl: photo.posterUrl,
                annotations: photo.annotations,
                fit: BoxFit.contain,
              ),
            ),
          );
        },
      ),
      bottomNavigationBar: SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (caption != null && caption.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                child: Text(
                  caption,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white70, fontSize: 13),
                ),
              ),
            if (multiple && widget.photos.length <= 12)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (var i = 0; i < widget.photos.length; i++)
                      AnimatedContainer(
                        duration: MediaQuery.disableAnimationsOf(context)
                            ? Duration.zero
                            : const Duration(milliseconds: 180),
                        width: i == _index ? 18 : 6,
                        height: 6,
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        decoration: BoxDecoration(
                          color: i == _index
                              ? KiviloColors.pink
                              : Colors.white30,
                          borderRadius: BorderRadius.circular(99),
                        ),
                      ),
                  ],
                ),
              ),
            if (widget.allowSaveCopy)
              SavePhotoCopy(
                key: ValueKey((_index, current.url)),
                bytes: () => PhotoCache.bytes(current.url),
                onDark: true,
              ),
          ],
        ),
      ),
    );
  }
}

Future<void> openPhotoGallery(
  BuildContext context, {
  required List<GalleryPhoto> photos,
  int initialIndex = 0,
  bool allowSaveCopy = false,
}) {
  if (photos.isEmpty) return Future.value();
  return Navigator.of(context).push<void>(
    kiviloMediaRoute(
      (_) => PhotoGalleryViewer(
        photos: photos,
        initialIndex: initialIndex,
        allowSaveCopy: allowSaveCopy,
      ),
    ),
  );
}
