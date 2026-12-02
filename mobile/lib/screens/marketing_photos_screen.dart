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
    this.photoSharer,
    this.watermarkComposer,
    this.picker,
    this.initialExportAssetId,
  });

  final String propertyId;
  final String? propertyAddress;
  final Api? api;
  final MarketingImageProviderBuilder? imageProviderBuilder;
  final MarketingBytesLoader? bytesLoader;
  final PhotoLibrarySaver? photoSaver;
  final PhotoSharer? photoSharer;
  final WatermarkComposer? watermarkComposer;
  final ImagePicker? picker;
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
  int _uploadCompleted = 0;
  int _uploadTotal = 0;
  bool _savingAll = false;
  int _savedCount = 0;
  int _saveTotal = 0;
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
    if (_uploading || _savingAll) return;
    final picker = widget.picker ?? ImagePicker();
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

    setState(() {
      _uploading = true;
      _uploadCompleted = 0;
      _uploadTotal = files.length;
    });
    try {
      final uploadedAssets = <MarketingAsset>[];
      for (var start = 0; start < files.length; start += 2) {
        final chunk = files.sublist(start, math.min(start + 2, files.length));
        final chunkResults = await Future.wait([
          for (final file in chunk) _uploadSingleFile(file, roomLabel),
        ]);
        uploadedAssets.addAll(chunkResults);
      }
      final firstUploaded = uploadedAssets.isNotEmpty
          ? uploadedAssets.first
          : null;
      final updated = await _refresh();
      if (mounted && updated != null && firstUploaded != null) {
        // Open the newly shot/imported photo right inside the darkroom studio editor.
        final groups = buildStudioPhotoGroups(updated.assets);
        final idx = groups.indexWhere((g) => g.original.id == firstUploaded.id);
        if (idx >= 0) {
          final effectiveRoom = groups[idx].original.roomLabel;
          final String? initialHint = roomLabel == marketingAutoRoomLabel
              ? ((effectiveRoom.toLowerCase() == 'room' ||
                        effectiveRoom.toLowerCase() == 'auto')
                    ? 'Tap Room above to set the room name'
                    : 'Detected as $effectiveRoom · Tap name to edit')
              : null;
          await _openEditor(
            updated,
            groups,
            idx,
            initialHint: initialHint,
            initialDetection: firstUploaded.roomDetection,
          );
        }
      }
    } catch (error) {
      if (_uploadCompleted > 0 && mounted) {
        await _refresh();
      }
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) {
        setState(() {
          _uploading = false;
          _uploadCompleted = 0;
          _uploadTotal = 0;
        });
      }
    }
  }

  Future<MarketingAsset> _uploadSingleFile(XFile file, String roomLabel) async {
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
    if (mounted) {
      setState(() => _uploadCompleted += 1);
    }
    return created;
  }

  String get _uploadButtonLabel {
    if (!_uploading) return 'Add photos';
    if (_uploadTotal <= 1) return t.marketingUploading;
    final current = math.min(_uploadCompleted + 1, _uploadTotal);
    return 'Uploading $current of $_uploadTotal...';
  }

  Future<void> _saveAll(
    MarketingWorkspace workspace,
    List<StudioPhotoGroup> allGroups,
  ) async {
    if (_savingAll || _uploading || allGroups.isEmpty) return;
    setState(() {
      _savingAll = true;
      _savedCount = 0;
      _saveTotal = allGroups.length;
    });
    try {
      for (var i = 0; i < allGroups.length; i++) {
        final asset = allGroups[i].heroAsset;
        final photoBytes = await _bytesFor(asset.url);
        final options = WatermarkOptions(
          agentName: _agentName,
          branding: workspace.branding,
          country: workspace.country,
          includeBranding: false,
          isVirtuallyStaged: asset.isStaged,
        );
        await _savePhotoBytes(
          photoBytes: photoBytes,
          options: options,
          filePrefix: 'Kivilo-Marketing-${i + 1}',
          composer: widget.watermarkComposer,
          saver: widget.photoSaver,
        );
        if (mounted) setState(() => _savedCount = i + 1);
      }
      if (mounted) {
        final count = allGroups.length;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Saved $count ${count == 1 ? 'photo' : 'photos'}'),
          ),
        );
      }
    } on GalException catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(_galErrorMessage(error))));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) {
        setState(() {
          _savingAll = false;
          _savedCount = 0;
          _saveTotal = 0;
        });
      }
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
    int index, {
    String? initialHint,
    RoomDetection? initialDetection,
  }) async {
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
          photoSharer: widget.photoSharer,
          watermarkComposer: widget.watermarkComposer,
          initialHint: initialHint,
          initialDetection: initialDetection,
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
                        onPressed: (_uploading || _savingAll)
                            ? null
                            : _openAddPhotosDrawer,
                        icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                        label: Text(_uploadButtonLabel),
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
                                      child: Wrap(
                                        alignment: WrapAlignment.spaceBetween,
                                        crossAxisAlignment:
                                            WrapCrossAlignment.center,
                                        spacing: 8,
                                        runSpacing: 6,
                                        children: [
                                          Text(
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
                                          if (allGroups.isNotEmpty)
                                            TextButton.icon(
                                              style: TextButton.styleFrom(
                                                minimumSize: const Size(0, 32),
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      horizontal: 10,
                                                      vertical: 5,
                                                    ),
                                                textStyle: const TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                                tapTargetSize:
                                                    MaterialTapTargetSize
                                                        .shrinkWrap,
                                              ),
                                              onPressed:
                                                  (_savingAll || _uploading)
                                                  ? null
                                                  : () => _saveAll(
                                                      workspace,
                                                      allGroups,
                                                    ),
                                              icon: const Icon(
                                                Icons.save_alt,
                                                size: 15,
                                              ),
                                              label: Text(
                                                _savingAll
                                                    ? 'Saving ${math.min(_savedCount + 1, _saveTotal)}/$_saveTotal...'
                                                    : 'Save all',
                                              ),
                                            ),
                                        ],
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
    this.aspectRatio = 4 / 3,
  });

  final ImageProvider beforeImage;
  final ImageProvider afterImage;
  final String beforeLabel;
  final String afterLabel;
  final double split;
  final ValueChanged<double> onSplitChanged;
  final double aspectRatio;

  @override
  Widget build(BuildContext context) {
    final clamped = split.clamp(0.05, 0.95).toDouble();
    final ratio = aspectRatio.clamp(0.5, 2.0).toDouble();
    return LayoutBuilder(
      builder: (context, outer) {
        final hasWidth = outer.maxWidth.isFinite && outer.maxWidth > 0;
        final hasHeight = outer.maxHeight.isFinite && outer.maxHeight > 0;
        var width = hasWidth ? outer.maxWidth : 320.0;
        var height = width / ratio;
        if (hasHeight && height > outer.maxHeight) {
          height = outer.maxHeight;
          width = height * ratio;
        }
        final dividerX = width * clamped;

        void updateFromDx(double dx) {
          if (width <= 0) return;
          onSplitChanged((dx / width).clamp(0.05, 0.95).toDouble());
        }

        return Center(
          widthFactor: 1,
          heightFactor: 1,
          child: SizedBox(
            width: width,
            height: height,
            child: ClipRRect(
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
                      fit: BoxFit.contain,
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
                        fit: BoxFit.contain,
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
                      top: (height - 36) / 2,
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
            ),
          ),
        );
      },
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

String _galErrorMessage(GalException error) => switch (error.type) {
  GalExceptionType.permissionDenied => t.photoCopyPermission,
  GalExceptionType.notEnoughSpace => t.photoCopyStorage,
  _ => t.photoCopyFailed,
};

Future<void> _savePhotoBytes({
  required Uint8List photoBytes,
  required WatermarkOptions options,
  String? filePrefix,
  WatermarkComposer? composer,
  PhotoLibrarySaver? saver,
}) async {
  if (composer != null) {
    final composed = await composer(photoBytes, options);
    final name =
        '${filePrefix ?? 'Kivilo-Marketing'}-${DateTime.now().microsecondsSinceEpoch}';
    if (saver != null) {
      await saver(composed, name: name);
    } else {
      await Gal.putImageBytes(composed, name: name);
    }
  } else {
    await WatermarkExporter.exportAndSave(
      photoBytes: photoBytes,
      options: options,
      filePrefix: filePrefix,
      saver: saver,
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
    this.photoSharer,
    this.watermarkComposer,
  });

  final MarketingAsset asset;
  final MarketingWorkspace workspace;
  final String? agentName;
  final ImageProvider imageProvider;
  final Future<Uint8List> Function() loadBytes;
  final Future<Uint8List> Function()? loadLogoBytes;
  final PhotoLibrarySaver? photoSaver;
  final PhotoSharer? photoSharer;
  final WatermarkComposer? watermarkComposer;

  @override
  State<MarketingWatermarkSheet> createState() =>
      _MarketingWatermarkSheetState();
}

class _MarketingWatermarkSheetState extends State<MarketingWatermarkSheet> {
  bool _includeBranding = true;
  WatermarkPlacement _placement = WatermarkPlacement.bottomRight;
  double _opacity = 0.85;
  String? _activeAction; // 'save' | 'share'
  String? _error;

  bool get _busy => _activeAction != null;

  WatermarkOptions _buildOptions({Uint8List? logoBytes}) => WatermarkOptions(
    agentName: widget.agentName,
    branding: widget.workspace.branding,
    logoBytes: logoBytes,
    country: widget.workspace.country,
    placement: _placement,
    opacity: _opacity,
    isVirtuallyStaged: widget.asset.isStaged,
    includeBranding: _includeBranding,
  );

  Future<void> _export({required bool share}) async {
    if (_busy) return;
    setState(() {
      _activeAction = share ? 'share' : 'save';
      _error = null;
    });
    try {
      final photoBytes = await widget.loadBytes();
      Uint8List? logoBytes;
      if (_includeBranding && widget.loadLogoBytes != null) {
        try {
          logoBytes = await widget.loadLogoBytes!();
        } catch (_) {
          logoBytes = null;
        }
      }
      final options = _buildOptions(logoBytes: logoBytes);
      if (share) {
        final shareText = widget.asset.roomLabel;
        if (widget.watermarkComposer != null) {
          final composed = await widget.watermarkComposer!(photoBytes, options);
          final name =
              'Kivilo-Marketing-${DateTime.now().microsecondsSinceEpoch}';
          if (widget.photoSharer != null) {
            await widget.photoSharer!(composed, name: name, text: shareText);
          } else {
            await WatermarkExporter.shareBytes(
              composed,
              name: name,
              text: shareText,
            );
          }
        } else {
          await WatermarkExporter.composeAndShare(
            photoBytes: photoBytes,
            options: options,
            text: shareText,
            sharer: widget.photoSharer,
          );
        }
        if (!mounted) return;
        Navigator.pop(context);
      } else {
        await _savePhotoBytes(
          photoBytes: photoBytes,
          options: options,
          composer: widget.watermarkComposer,
          saver: widget.photoSaver,
        );
        if (!mounted) return;
        Navigator.pop(context);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(t.marketingExportSaved)));
      }
    } on GalException catch (error) {
      if (mounted) setState(() => _error = _galErrorMessage(error));
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _activeAction = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lines = _buildOptions().lines;
    MarketingAsset? fallbackSource;
    final sourceId = widget.asset.sourceAssetId;
    if (sourceId != null) {
      for (final item in widget.workspace.assets) {
        if (item.id == sourceId) {
          fallbackSource = item;
          break;
        }
      }
    }
    final previewRatio = aspectRatioForAsset(
      widget.asset,
      fallback: fallbackSource,
    );
    final previewMaxHeight = math.min(
      280.0,
      MediaQuery.sizeOf(context).height * 0.34,
    );
    return KiviloDrawer(
      title: Text(t.marketingExportTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: previewMaxHeight),
            child: Center(
              heightFactor: 1,
              child: AspectRatio(
                aspectRatio: previewRatio,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(12),
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      const ColoredBox(color: Color(0xFF1A1F2B)),
                      Image(image: widget.imageProvider, fit: BoxFit.contain),
                      if (widget.asset.isStaged)
                        const Positioned(
                          top: 10,
                          left: 10,
                          child: _DarkPill(label: 'Virtually staged'),
                        ),
                      if (_includeBranding && lines.isNotEmpty)
                        _WatermarkPreviewOverlay(
                          lines: lines,
                          placement: _placement,
                          opacity: _opacity,
                        ),
                    ],
                  ),
                ),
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
          const SizedBox(height: 12),
          InkWell(
            onTap: _busy
                ? null
                : () => setState(() => _includeBranding = !_includeBranding),
            borderRadius: BorderRadius.circular(10),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Include agency watermark',
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                  ),
                  Switch.adaptive(
                    value: _includeBranding,
                    activeTrackColor: KiviloColors.pink,
                    onChanged: _busy
                        ? null
                        : (value) => setState(() => _includeBranding = value),
                  ),
                ],
              ),
            ),
          ),
          if (_includeBranding) ...[
            const SizedBox(height: 10),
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
          ],
          if (_error != null) ...[
            const SizedBox(height: 8),
            KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: Text(t.cancel, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
        OutlinedButton.icon(
          onPressed: _busy ? null : () => _export(share: false),
          icon: const Icon(Icons.save_alt, size: 18),
          label: Text(
            _activeAction == 'save' ? t.saving : 'Save',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        FilledButton.icon(
          onPressed: _busy ? null : () => _export(share: true),
          icon: const Icon(Icons.share_outlined, size: 18),
          label: Text(
            _activeAction == 'share' ? 'Sharing...' : 'Share',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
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
