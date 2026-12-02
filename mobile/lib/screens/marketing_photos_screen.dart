import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:gal/gal.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../services/photo_cache.dart';
import '../services/watermark_exporter.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/page_context_title.dart';
import 'listing_blast_section.dart';
import 'photo_studio_editor_screen.dart';

typedef MarketingImageProviderBuilder = ImageProvider Function(String url);
typedef MarketingBytesLoader = Future<Uint8List> Function(String url);
typedef WatermarkComposer =
    Future<Uint8List> Function(Uint8List photoBytes, WatermarkOptions options);

/// Property-level Pro Marketing Studio: visual 2-column room gallery that launches
/// the full-screen darkroom PhotoStudioEditorScreen on tap, plus the Listing & blast
/// tab for publishing trackable portal links and viewing channel analytics.
class MarketingPhotosScreen extends StatefulWidget {
  const MarketingPhotosScreen({
    super.key,
    required this.propertyId,
    this.propertyAddress,
    this.api,
    this.imageProviderBuilder,
    this.bytesLoader,
    this.photoSaver,
    this.watermarkComposer,
    this.initialExportAssetId,
  });

  final String propertyId;
  final String? propertyAddress;
  final Api? api;
  final MarketingImageProviderBuilder? imageProviderBuilder;
  final MarketingBytesLoader? bytesLoader;
  final PhotoLibrarySaver? photoSaver;
  final WatermarkComposer? watermarkComposer;
  final String? initialExportAssetId;

  @override
  State<MarketingPhotosScreen> createState() => _MarketingPhotosScreenState();
}

class _MarketingPhotosScreenState extends State<MarketingPhotosScreen> {
  static const _allRoomsFilter = '__all__';
  static const _customRoomSentinel = '__custom__';

  late final _api = widget.api ?? Api();
  late Loading<MarketingWorkspace> _loading = _api.load(
    () => _api.marketingAssets(widget.propertyId),
    retainKey: 'marketing:${widget.propertyId}',
  );

  String _roomFilter = _allRoomsFilter;
  String _uploadRoomChoice = marketingAutoRoomLabel;
  final _customRoomController = TextEditingController();
  bool _uploading = false;
  String? _agentName;
  int _activeTab = 0;

  @override
  void initState() {
    super.initState();
    _loadAgentName();
  }

  Future<void> _loadAgentName() async {
    try {
      final profile = await _api.me();
      if (mounted) setState(() => _agentName = profile.name);
    } catch (_) {
      // Optional for watermark; agency branding still works without it.
    }
  }

  @override
  void dispose() {
    _customRoomController.dispose();
    super.dispose();
  }

  Future<MarketingWorkspace?> _refresh() async {
    final next = _api.load(
      () => _api.marketingAssets(widget.propertyId),
      savedFirst: false,
      retainKey: 'marketing:${widget.propertyId}',
    );
    setState(() => _loading = next);
    try {
      return await next.fresh;
    } catch (_) {
      return null;
    }
  }

  ImageProvider _imageFor(String url) =>
      widget.imageProviderBuilder?.call(url) ?? StoredNetworkImage(url);

  Future<Uint8List> _bytesFor(String url) async {
    if (widget.bytesLoader != null) return widget.bytesLoader!(url);
    final client = HttpClient();
    try {
      final request = await client.getUrl(Uri.parse(url));
      final response = await request.close();
      if (response.statusCode != 200) {
        throw ApiFailure(
          'Could not download photo (HTTP ${response.statusCode}).',
          response.statusCode,
        );
      }
      final builder = BytesBuilder(copy: false);
      await for (final chunk in response) {
        builder.add(chunk);
      }
      return builder.takeBytes();
    } finally {
      client.close(force: true);
    }
  }

  Future<void> _openAddPhotosDrawer() async {
    if (_uploading) return;
    var selectedRoom = _uploadRoomChoice;
    final action = await showKiviloDrawer<(bool, String)>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => KiviloDrawer(
          title: const Text('Add marketing photos'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Auto-detect identifies each room (you can rename anytime)',
                style: Theme.of(sheetContext).textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  ChoiceChip(
                    label: const Text('Auto-detect'),
                    selected: selectedRoom == marketingAutoRoomLabel,
                    showCheckmark: true,
                    onSelected: (_) => setSheetState(
                      () => selectedRoom = marketingAutoRoomLabel,
                    ),
                  ),
                  for (final preset in marketingRoomPresets)
                    ChoiceChip(
                      label: Text(preset),
                      selected: selectedRoom == preset,
                      showCheckmark: true,
                      onSelected: (_) =>
                          setSheetState(() => selectedRoom = preset),
                    ),
                  ChoiceChip(
                    label: Text(t.marketingCustomRoom),
                    selected: selectedRoom == _customRoomSentinel,
                    showCheckmark: true,
                    onSelected: (_) => setSheetState(
                      () => selectedRoom = _customRoomSentinel,
                    ),
                  ),
                ],
              ),
              if (selectedRoom == _customRoomSentinel) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _customRoomController,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(
                    labelText: t.marketingCustomRoom,
                    hintText: t.marketingCustomRoomHint,
                  ),
                ),
              ],
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: () {
                  final custom = capitalizeRoomName(_customRoomController.text);
                  final label = selectedRoom == _customRoomSentinel
                      ? (custom.isEmpty ? marketingAutoRoomLabel : custom)
                      : selectedRoom;
                  Navigator.pop(sheetContext, (true, label));
                },
                icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                label: Text(t.marketingTakePhotos),
              ),
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: () {
                  final custom = capitalizeRoomName(_customRoomController.text);
                  final label = selectedRoom == _customRoomSentinel
                      ? (custom.isEmpty ? marketingAutoRoomLabel : custom)
                      : selectedRoom;
                  Navigator.pop(sheetContext, (false, label));
                },
                icon: const Icon(Icons.add_photo_alternate_outlined, size: 18),
                label: Text(t.marketingChoosePhotos),
              ),
            ],
          ),
        ),
      ),
    );
    if (action == null || !mounted) return;
    _uploadRoomChoice = selectedRoom;
    await _pickAndUpload(camera: action.$1, roomLabel: action.$2);
  }

  Future<void> _pickAndUpload({
    required bool camera,
    required String roomLabel,
  }) async {
    if (_uploading) return;
    final picker = ImagePicker();
    final files = <XFile>[];
    if (camera) {
      final shot = await picker.pickImage(
        source: ImageSource.camera,
        imageQuality: 92,
      );
      if (shot != null) files.add(shot);
    } else {
      files.addAll(await picker.pickMultiImage(imageQuality: 92));
    }
    if (files.isEmpty || !mounted) return;

    setState(() => _uploading = true);
    String? firstUploadedId;
    try {
      for (final file in files) {
        final bytes = await file.readAsBytes();
        final mime = _mimeFromPath(file.path);
        final target = await _api.requestMarketingUpload(
          widget.propertyId,
          mimeType: mime,
          roomLabel: roomLabel,
        );
        await _api.uploadBytesToSignedUrl(
          target.signedUrl,
          bytes,
          mime,
        );
        final created = await _api.registerMarketingAsset(
          widget.propertyId,
          assetId: target.assetId,
          storagePath: target.storagePath,
          mimeType: mime,
          roomLabel: roomLabel,
        );
        firstUploadedId ??= created.id;
      }
      final updated = await _refresh();
      if (mounted && updated != null && firstUploadedId != null) {
        // Open the newly shot/imported photo right inside the darkroom studio editor.
        final groups = buildStudioPhotoGroups(updated.assets);
        final idx = groups.indexWhere((g) => g.original.id == firstUploadedId);
        if (idx >= 0) {
          await _openEditor(updated, groups, idx);
        }
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  String _mimeFromPath(String path) {
    final lower = path.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  Future<void> _openEditor(
    MarketingWorkspace workspace,
    List<StudioPhotoGroup> groups,
    int index,
  ) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => PhotoStudioEditorScreen(
          propertyId: widget.propertyId,
          workspace: workspace,
          groups: groups,
          initialIndex: index,
          api: _api,
          imageFor: _imageFor,
          bytesFor: _bytesFor,
          onWorkspaceChanged: _refresh,
          agentName: _agentName,
          photoSaver: widget.photoSaver,
          watermarkComposer: widget.watermarkComposer,
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        centerTitle: false,
        toolbarHeight: 72,
        title: StreamBuilder<MarketingWorkspace>(
          stream: _loading.stream,
          builder: (context, snapshot) => PageContextTitle(
            title: t.marketingPhotos,
            contextLabel:
                snapshot.data?.propertyAddress ??
                widget.propertyAddress ??
                t.newProperty,
          ),
        ),
      ),
      bottomNavigationBar: _activeTab == 0
          ? Material(
              color: BottomNavigationBarTheme.of(context).backgroundColor,
              elevation: BottomNavigationBarTheme.of(context).elevation ?? 8,
              child: KiviloActionFooter(
                child: Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _uploading ? null : _openAddPhotosDrawer,
                        icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                        label: Text(
                          _uploading ? t.marketingUploading : 'Add photos',
                        ),
                      ),
                    ),
                    const SizedBox(width: kiviloButtonGap),
                    OutlinedButton.icon(
                      onPressed: () => setState(() => _activeTab = 1),
                      icon: const Icon(Icons.publish_outlined, size: 18),
                      label: const Text('Blast'),
                    ),
                  ],
                ),
              ),
            )
          : null,
      body: Column(
        children: [
          KiviloViewTabs(
            labels: const ['Photos', 'Listing & blast'],
            selected: _activeTab,
            onChanged: (tab) => setState(() => _activeTab = tab),
          ),
          Expanded(
            child: _activeTab == 1
                ? KiviloContent(
                    maxWidth: 840,
                    child: ListingBlastSection(
                      propertyId: widget.propertyId,
                      api: _api,
                    ),
                  )
                : KiviloContent(
                    maxWidth: 1000,
                    child: StreamBuilder<MarketingWorkspace>(
                      stream: _loading.stream,
                      builder: (context, snapshot) {
                        if (!snapshot.hasData && !snapshot.hasError) {
                          return const Center(
                            child: CircularProgressIndicator(),
                          );
                        }
                        if (snapshot.hasError) {
                          return KiviloMessage(
                            icon: Icons.cloud_off_outlined,
                            title: t.couldNotOpenThisProperty,
                            body: plainError(snapshot.error!),
                            actionLabel: t.retry,
                            onAction: _refresh,
                          );
                        }
                        final workspace = snapshot.data!;
                        final allGroups = buildStudioPhotoGroups(
                          workspace.assets,
                        );
                        final roomNames = <String>{
                          for (final g in allGroups) g.original.roomLabel,
                        }.toList();
                        final activeFilter =
                            _roomFilter == _allRoomsFilter ||
                                roomNames.contains(_roomFilter)
                            ? _roomFilter
                            : _allRoomsFilter;
                        final visible = activeFilter == _allRoomsFilter
                            ? allGroups
                            : allGroups
                                  .where(
                                    (g) => g.original.roomLabel == activeFilter,
                                  )
                                  .toList();
                        final stagedCount = allGroups
                            .where((g) => g.variants.any((v) => v.isStaged))
                            .length;
                        final usage = workspace.stagingUsage;

                        return RefreshIndicator(
                          onRefresh: _refresh,
                          child: ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: kiviloScreenPadding,
                            children: [
                              // Compact studio bar
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                decoration: BoxDecoration(
                                  color: KiviloColors.canvas,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(
                                      Icons.photo_camera_outlined,
                                      size: 18,
                                      color: KiviloColors.pinkDark,
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Text(
                                        [
                                          '${allGroups.length} ${allGroups.length == 1 ? 'shot' : 'shots'}',
                                          if (stagedCount > 0)
                                            '$stagedCount staged',
                                          if (usage != null)
                                            '${usage.remaining}/${usage.limit} AI left (${usage.plan})',
                                          'HDR free',
                                        ].join(' · '),
                                        style: Theme.of(
                                          context,
                                        ).textTheme.bodySmall,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (roomNames.length > 1) ...[
                                const SizedBox(height: 12),
                                SingleChildScrollView(
                                  scrollDirection: Axis.horizontal,
                                  child: Row(
                                    children: [
                                      ChoiceChip(
                                        label: Text('All (${allGroups.length})'),
                                        selected:
                                            activeFilter == _allRoomsFilter,
                                        showCheckmark: true,
                                        onSelected: (_) => setState(
                                          () => _roomFilter = _allRoomsFilter,
                                        ),
                                      ),
                                      for (final room in roomNames) ...[
                                        const SizedBox(width: 8),
                                        ChoiceChip(
                                          label: Text(room),
                                          selected: activeFilter == room,
                                          showCheckmark: true,
                                          onSelected: (_) => setState(
                                            () => _roomFilter = room,
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ],
                              const SizedBox(height: 16),
                              if (visible.isEmpty)
                                Card(
                                  child: Padding(
                                    padding: const EdgeInsets.all(24),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        const Icon(
                                          Icons.photo_camera_outlined,
                                          size: 40,
                                          color: KiviloColors.pinkDark,
                                        ),
                                        const SizedBox(height: 12),
                                        Text(
                                          t.marketingNoPhotosTitle,
                                          style: Theme.of(
                                            context,
                                          ).textTheme.titleMedium,
                                          textAlign: TextAlign.center,
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          'Shoot or import listing photos. Tap any photo to open the darkroom editor for free HDR polish, AI staging and watermarking.',
                                          style: Theme.of(
                                            context,
                                          ).textTheme.bodyMedium,
                                          textAlign: TextAlign.center,
                                        ),
                                      ],
                                    ),
                                  ),
                                )
                              else
                                LayoutBuilder(
                                  builder: (context, constraints) {
                                    final cols = constraints.maxWidth >= 680
                                        ? 3
                                        : 2;
                                    return GridView.builder(
                                      shrinkWrap: true,
                                      physics:
                                          const NeverScrollableScrollPhysics(),
                                      gridDelegate:
                                          SliverGridDelegateWithFixedCrossAxisCount(
                                            crossAxisCount: cols,
                                            crossAxisSpacing: 12,
                                            mainAxisSpacing: 12,
                                            childAspectRatio: 0.92,
                                          ),
                                      itemCount: visible.length,
                                      itemBuilder: (context, idx) {
                                        final group = visible[idx];
                                        final fullIndex = allGroups.indexWhere(
                                          (g) =>
                                              g.original.id ==
                                              group.original.id,
                                        );
                                        return _GalleryTile(
                                          group: group,
                                          imageProvider: _imageFor(
                                            group.heroAsset.posterUrl ??
                                                group.heroAsset.url,
                                          ),
                                          onTap: () => _openEditor(
                                            workspace,
                                            allGroups,
                                            fullIndex >= 0 ? fullIndex : 0,
                                          ),
                                        );
                                      },
                                    );
                                  },
                                ),
                              const SizedBox(height: 16),
                              Text(
                                t.marketingPhotosSeparateNotice,
                                style: Theme.of(context).textTheme.bodySmall,
                                textAlign: TextAlign.center,
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _GalleryTile extends StatelessWidget {
  const _GalleryTile({
    required this.group,
    required this.imageProvider,
    required this.onTap,
  });

  final StudioPhotoGroup group;
  final ImageProvider imageProvider;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final hero = group.heroAsset;
    final lookCount = group.allLooks.length;
    final statusLabel = hero.isStaged
        ? 'Staged'
        : hero.isEnhanced
        ? 'HDR'
        : 'Original';

    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      child: InkWell(
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image(
                    image: imageProvider,
                    fit: BoxFit.cover,
                    errorBuilder: (_, _, _) => Container(
                      color: KiviloColors.canvas,
                      alignment: Alignment.center,
                      child: const Icon(
                        Icons.broken_image_outlined,
                        color: KiviloColors.subtle,
                      ),
                    ),
                  ),
                  Positioned(
                    top: 8,
                    right: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: hero.isStaged
                            ? KiviloColors.pink
                            : KiviloColors.ink.withValues(alpha: 0.78),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        statusLabel,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  if (lookCount > 1)
                    Positioned(
                      bottom: 8,
                      right: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          '$lookCount looks',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      group.original.roomLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                  ),
                  const Icon(
                    Icons.chevron_right,
                    size: 16,
                    color: KiviloColors.subtle,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Draggable Before / After image split comparison viewer.
class BeforeAfterComparisonViewer extends StatelessWidget {
  const BeforeAfterComparisonViewer({
    super.key,
    required this.beforeImage,
    required this.afterImage,
    required this.beforeLabel,
    required this.afterLabel,
    required this.split,
    required this.onSplitChanged,
  });

  final ImageProvider beforeImage;
  final ImageProvider afterImage;
  final String beforeLabel;
  final String afterLabel;
  final double split;
  final ValueChanged<double> onSplitChanged;

  @override
  Widget build(BuildContext context) {
    final clamped = split.clamp(0.05, 0.95).toDouble();
    return AspectRatio(
      aspectRatio: 4 / 3,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth;
          final dividerX = width * clamped;

          void updateFromDx(double dx) {
            if (width <= 0) return;
            onSplitChanged((dx / width).clamp(0.05, 0.95).toDouble());
          }

          return ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onHorizontalDragUpdate: (details) =>
                  updateFromDx(details.localPosition.dx),
              onTapDown: (details) => updateFromDx(details.localPosition.dx),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  const ColoredBox(color: Color(0xFF1A1F2B)),
                  Image(
                    image: afterImage,
                    fit: BoxFit.cover,
                    frameBuilder: (_, child, frame, wasSync) {
                      if (wasSync || frame != null) return child;
                      return _ComparisonPlaceholder(
                        alignment: Alignment(
                          ((clamped + 1.0) / 2.0) * 2.0 - 1.0,
                          0,
                        ),
                      );
                    },
                    errorBuilder: (_, _, _) => const _ComparisonError(),
                  ),
                  ClipRect(
                    clipper: _LeftSplitClipper(clamped),
                    child: Image(
                      image: beforeImage,
                      fit: BoxFit.cover,
                      frameBuilder: (_, child, frame, wasSync) {
                        if (wasSync || frame != null) return child;
                        return const _ComparisonPlaceholder(
                          alignment: Alignment.center,
                        );
                      },
                      errorBuilder: (_, _, _) => const _ComparisonError(),
                    ),
                  ),
                  Positioned(
                    left: dividerX - 1.5,
                    top: 0,
                    bottom: 0,
                    child: Container(width: 3, color: Colors.white),
                  ),
                  Positioned(
                    left: dividerX - 18,
                    top: (constraints.maxHeight - 36) / 2,
                    child: Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        shape: BoxShape.circle,
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.28),
                            blurRadius: 6,
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.compare_arrows_outlined,
                        size: 20,
                        color: KiviloColors.ink,
                      ),
                    ),
                  ),
                  Positioned(
                    top: 10,
                    left: 10,
                    child: _DarkPill(label: beforeLabel),
                  ),
                  Positioned(
                    top: 10,
                    right: 10,
                    child: _DarkPill(label: afterLabel),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _LeftSplitClipper extends CustomClipper<Rect> {
  const _LeftSplitClipper(this.fraction);
  final double fraction;

  @override
  Rect getClip(Size size) =>
      Rect.fromLTWH(0, 0, size.width * fraction, size.height);

  @override
  bool shouldReclip(_LeftSplitClipper oldClipper) =>
      oldClipper.fraction != fraction;
}

class _ComparisonPlaceholder extends StatelessWidget {
  const _ComparisonPlaceholder({required this.alignment});
  final Alignment alignment;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: const Color(0xFF1A1F2B),
      child: Align(
        alignment: alignment,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          decoration: BoxDecoration(
            color: Colors.black.withValues(alpha: 0.45),
            borderRadius: BorderRadius.circular(99),
          ),
          child: const Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.photo_camera_outlined,
                size: 15,
                color: Colors.white70,
              ),
              SizedBox(width: 6),
              Text(
                'Loading photo...',
                style: TextStyle(
                  color: Colors.white70,
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ComparisonError extends StatelessWidget {
  const _ComparisonError();

  @override
  Widget build(BuildContext context) {
    return const ColoredBox(
      color: Color(0xFF1A1F2B),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.photo_camera_outlined, color: Colors.white54, size: 28),
            SizedBox(height: 6),
            Text(
              'Could not load photo',
              style: TextStyle(color: Colors.white60, fontSize: 12),
            ),
          ],
        ),
      ),
    );
  }
}

class _DarkPill extends StatelessWidget {
  const _DarkPill({required this.label});
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: KiviloColors.ink.withValues(alpha: 0.82),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

/// Shared Watermark & CEA disclosure export drawer used by PhotoStudioEditorScreen.
class MarketingWatermarkSheet extends StatefulWidget {
  const MarketingWatermarkSheet({
    super.key,
    required this.asset,
    required this.workspace,
    required this.agentName,
    required this.imageProvider,
    required this.loadBytes,
    this.loadLogoBytes,
    this.photoSaver,
    this.watermarkComposer,
  });

  final MarketingAsset asset;
  final MarketingWorkspace workspace;
  final String? agentName;
  final ImageProvider imageProvider;
  final Future<Uint8List> Function() loadBytes;
  final Future<Uint8List> Function()? loadLogoBytes;
  final PhotoLibrarySaver? photoSaver;
  final WatermarkComposer? watermarkComposer;

  @override
  State<MarketingWatermarkSheet> createState() =>
      _MarketingWatermarkSheetState();
}

class _MarketingWatermarkSheetState extends State<MarketingWatermarkSheet> {
  WatermarkPlacement _placement = WatermarkPlacement.bottomRight;
  double _opacity = 0.85;
  bool _saving = false;
  String? _error;

  WatermarkOptions get _options => WatermarkOptions(
    agentName: widget.agentName,
    branding: widget.workspace.branding,
    country: widget.workspace.country,
    placement: _placement,
    opacity: _opacity,
    isVirtuallyStaged: widget.asset.isStaged,
  );

  Future<void> _export() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final photoBytes = await widget.loadBytes();
      Uint8List? logoBytes;
      if (widget.loadLogoBytes != null) {
        try {
          logoBytes = await widget.loadLogoBytes!();
        } catch (_) {
          logoBytes = null;
        }
      }
      final options = WatermarkOptions(
        agentName: widget.agentName,
        branding: widget.workspace.branding,
        logoBytes: logoBytes,
        country: widget.workspace.country,
        placement: _placement,
        opacity: _opacity,
        isVirtuallyStaged: widget.asset.isStaged,
      );
      if (widget.watermarkComposer != null) {
        final composed = await widget.watermarkComposer!(photoBytes, options);
        final name =
            'Kivilo-Marketing-${DateTime.now().microsecondsSinceEpoch}';
        if (widget.photoSaver != null) {
          await widget.photoSaver!(composed, name: name);
        } else {
          await Gal.putImageBytes(composed, name: name);
        }
      } else {
        await WatermarkExporter.exportAndSave(
          photoBytes: photoBytes,
          options: options,
          saver: widget.photoSaver,
        );
      }
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(t.marketingExportSaved)));
    } on GalException catch (error) {
      if (mounted) {
        setState(() {
          _error = switch (error.type) {
            GalExceptionType.permissionDenied => t.photoCopyPermission,
            GalExceptionType.notEnoughSpace => t.photoCopyStorage,
            _ => t.photoCopyFailed,
          };
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lines = _options.lines;
    return KiviloDrawer(
      title: Text(t.marketingExportTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: AspectRatio(
              aspectRatio: 4 / 3,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image(image: widget.imageProvider, fit: BoxFit.cover),
                  if (widget.asset.isStaged)
                    const Positioned(
                      top: 10,
                      left: 10,
                      child: _DarkPill(label: 'Virtually staged'),
                    ),
                  if (lines.isNotEmpty)
                    _WatermarkPreviewOverlay(
                      lines: lines,
                      placement: _placement,
                      opacity: _opacity,
                    ),
                ],
              ),
            ),
          ),
          if (widget.asset.isStaged) ...[
            const SizedBox(height: 12),
            KiviloNotice(
              tone: KiviloTone.info,
              child: Text(t.marketingStagedDisclosure),
            ),
          ],
          const SizedBox(height: 14),
          Text(
            t.marketingWatermarkPlacement,
            style: Theme.of(context).textTheme.titleSmall,
          ),
          const SizedBox(height: 8),
          KiviloSegmentedControl<WatermarkPlacement>(
            value: _placement,
            options: [
              KiviloSegmentOption(
                value: WatermarkPlacement.bottomRight,
                label: t.marketingWatermarkBottomRight,
              ),
              KiviloSegmentOption(
                value: WatermarkPlacement.bottomLeft,
                label: t.marketingWatermarkBottomLeft,
              ),
              KiviloSegmentOption(
                value: WatermarkPlacement.diagonal,
                label: t.marketingWatermarkDiagonal,
              ),
            ],
            onChanged: (next) {
              if (next != null) setState(() => _placement = next);
            },
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Text(
                t.marketingWatermarkOpacity,
                style: Theme.of(context).textTheme.titleSmall,
              ),
              const Spacer(),
              Text('${(_opacity * 100).round()}%'),
            ],
          ),
          Slider(
            value: _opacity,
            min: 0.35,
            max: 1.0,
            activeColor: KiviloColors.pink,
            onChanged: (value) => setState(() => _opacity = value),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _saving ? null : () => Navigator.pop(context),
          child: Text(t.cancel),
        ),
        FilledButton.icon(
          onPressed: _saving ? null : _export,
          icon: const Icon(Icons.share_outlined, size: 18),
          label: Text(
            _saving
                ? t.saving
                : Platform.isIOS
                ? t.saveCopyPhotos
                : t.saveCopyGallery,
          ),
        ),
      ],
    );
  }
}

class _WatermarkPreviewOverlay extends StatelessWidget {
  const _WatermarkPreviewOverlay({
    required this.lines,
    required this.placement,
    required this.opacity,
  });

  final List<String> lines;
  final WatermarkPlacement placement;
  final double opacity;

  @override
  Widget build(BuildContext context) {
    final pill = Opacity(
      opacity: opacity.clamp(0.35, 1.0),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: KiviloColors.ink.withValues(alpha: 0.8),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var i = 0; i < lines.length; i++)
              Text(
                lines[i],
                style: TextStyle(
                  color: Colors.white,
                  fontSize: i == 0 ? 11 : 10,
                  fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
          ],
        ),
      ),
    );

    if (placement == WatermarkPlacement.diagonal) {
      return Center(child: Transform.rotate(angle: -math.pi / 7, child: pill));
    }
    return Positioned(
      bottom: 10,
      right: placement == WatermarkPlacement.bottomRight ? 10 : null,
      left: placement == WatermarkPlacement.bottomLeft ? 10 : null,
      child: pill,
    );
  }
}
