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
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/page_context_title.dart';
import 'listing_blast_section.dart';

typedef MarketingImageProviderBuilder = ImageProvider Function(String url);
typedef MarketingBytesLoader = Future<Uint8List> Function(String url);
typedef WatermarkComposer =
    Future<Uint8List> Function(Uint8List photoBytes, WatermarkOptions options);

/// Marketing Shoot Mode, deterministic HDR lighting polish, virtual staging,
/// interactive Before/After comparison, and watermark export. Strictly separated
/// from legal Condition Reports.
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

  /// Optional test/preview hook to highlight a specific asset in the compare view.
  final String? initialExportAssetId;

  @override
  State<MarketingPhotosScreen> createState() => _MarketingPhotosScreenState();
}

class _MarketingPhotosScreenState extends State<MarketingPhotosScreen> {
  static const _customRoomSentinel = '__custom__';

  late final _api = widget.api ?? Api();
  late Loading<MarketingWorkspace> _loading = _api.load(
    () => _api.marketingAssets(widget.propertyId),
    retainKey: 'marketing:${widget.propertyId}',
  );

  String _roomChoice = marketingRoomPresets.first;
  final _customRoomController = TextEditingController();
  String _stagingStyle = marketingStagingStyles.first;
  String? _selectedCompareRootId;
  String? _selectedCompareVariantId;
  double _compareSplit = 0.5;
  bool _uploading = false;
  String? _busyKey;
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

  String get _activeRoomLabel {
    if (_roomChoice != _customRoomSentinel) return _roomChoice;
    final typed = _customRoomController.text.trim();
    return typed.isEmpty ? marketingRoomPresets.first : typed;
  }

  ImageProvider _imageFor(String url) =>
      widget.imageProviderBuilder?.call(url) ?? StoredNetworkImage(url);

  Future<Uint8List> _bytesFor(String url) =>
      widget.bytesLoader?.call(url) ?? PhotoCache.bytes(url);

  Future<void> _refresh() async {
    final next = _api.load(
      () => _api.marketingAssets(widget.propertyId),
      savedFirst: false,
      retainKey: 'marketing:${widget.propertyId}',
    );
    setState(() => _loading = next);
    await next.fresh;
  }

  Future<void> _pickAndUpload({required bool camera}) async {
    if (_uploading) return;
    final picker = ImagePicker();
    final files = <XFile>[];
    if (camera) {
      final shot = await picker.pickImage(
        source: ImageSource.camera,
        maxWidth: 2048,
        maxHeight: 2048,
        imageQuality: 88,
      );
      if (shot != null) files.add(shot);
    } else {
      final picked = await picker.pickMultiImage(
        maxWidth: 2048,
        maxHeight: 2048,
        imageQuality: 88,
      );
      files.addAll(picked);
    }
    if (files.isEmpty || !mounted) return;

    setState(() => _uploading = true);
    try {
      final roomLabel = _activeRoomLabel;
      for (final file in files) {
        final bytes = await file.readAsBytes();
        final mimeType = _detectImageMime(bytes);
        final target = await _api.requestMarketingUpload(
          widget.propertyId,
          mimeType: mimeType,
          roomLabel: roomLabel,
        );
        await _api.uploadBytesToSignedUrl(target.signedUrl, bytes, mimeType);
        await _api.registerMarketingAsset(
          widget.propertyId,
          assetId: target.assetId,
          storagePath: target.storagePath,
          mimeType: mimeType,
          roomLabel: roomLabel,
        );
      }
      if (!mounted) return;
      await _refresh();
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

  static String _detectImageMime(Uint8List bytes) {
    if (bytes.length >= 8 &&
        bytes[0] == 0x89 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x4E &&
        bytes[3] == 0x47) {
      return 'image/png';
    }
    if (bytes.length >= 12 &&
        bytes[0] == 0x52 &&
        bytes[1] == 0x49 &&
        bytes[2] == 0x46 &&
        bytes[3] == 0x46 &&
        bytes[8] == 0x57 &&
        bytes[9] == 0x45 &&
        bytes[10] == 0x42 &&
        bytes[11] == 0x50) {
      return 'image/webp';
    }
    return 'image/jpeg';
  }

  Future<void> _enhance(MarketingAsset asset) async {
    setState(() => _busyKey = 'enhance:${asset.id}');
    try {
      final created = await _api.enhanceMarketingAsset(
        widget.propertyId,
        asset.id,
      );
      if (!mounted) return;
      setState(() {
        _selectedCompareRootId = created.sourceAssetId ?? asset.id;
        _selectedCompareVariantId = created.id;
        _compareSplit = 0.5;
      });
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }

  Future<void> _openStageDrawer(MarketingAsset asset) async {
    var chosenStyle = _stagingStyle;
    final confirmed = await showKiviloDrawer<String>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, setSheetState) => KiviloDrawer(
          title: Text(t.marketingStageRoom),
          content: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              KiviloSelectField<String>(
                label: t.marketingStagingStyle,
                value: chosenStyle,
                options: [
                  for (final style in marketingStagingStyles)
                    KiviloSelectOption(
                      value: style,
                      label: marketingStagingStyleLabel(style),
                    ),
                ],
                onChanged: (next) => setSheetState(() => chosenStyle = next),
              ),
              const SizedBox(height: 12),
              KiviloNotice(
                tone: KiviloTone.info,
                child: Text(t.marketingStagedDisclosure),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(sheetContext),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(sheetContext, chosenStyle),
              child: Text(t.marketingStageRoom),
            ),
          ],
        ),
      ),
    );
    if (confirmed == null || !mounted) return;
    setState(() {
      _stagingStyle = confirmed;
      _busyKey = 'stage:${asset.id}';
    });
    try {
      final created = await _api.stageMarketingAsset(
        widget.propertyId,
        asset.id,
        style: confirmed,
      );
      if (!mounted) return;
      setState(() {
        _selectedCompareRootId = created.sourceAssetId ?? asset.id;
        _selectedCompareVariantId = created.id;
        _compareSplit = 0.5;
      });
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }

  Future<void> _confirmDelete(MarketingAsset asset) async {
    final ok = await showKiviloDrawer<bool>(
      context: context,
      builder: (sheetContext) => KiviloDrawer(
        title: Text(t.marketingDeleteTitle),
        content: Text(t.marketingDeleteBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(sheetContext, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(sheetContext, true),
            child: Text(t.delete),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busyKey = 'delete:${asset.id}');
    try {
      await _api.deleteMarketingAsset(widget.propertyId, asset.id);
      if (!mounted) return;
      if (_selectedCompareRootId == asset.id ||
          _selectedCompareVariantId == asset.id) {
        setState(() {
          _selectedCompareRootId = null;
          _selectedCompareVariantId = null;
        });
      }
      await _refresh();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }

  Future<void> _openWatermarkDrawer(
    MarketingAsset asset,
    MarketingWorkspace workspace,
  ) async {
    await showKiviloDrawer<void>(
      context: context,
      builder: (sheetContext) => _WatermarkExportSheet(
        asset: asset,
        workspace: workspace,
        agentName: _agentName,
        imageProvider: _imageFor(asset.posterUrl ?? asset.url),
        loadBytes: () => _bytesFor(asset.url),
        loadLogoBytes: workspace.branding?.logoUrl == null
            ? null
            : () => _bytesFor(workspace.branding!.logoUrl!),
        photoSaver: widget.photoSaver,
        watermarkComposer: widget.watermarkComposer,
      ),
    );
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
      body: Column(
        children: [
          KiviloViewTabs(
            labels: const ['Photos & staging', 'Listing & blast'],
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
                    maxWidth: 840,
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
                        final groups = _groupAssets(workspace.assets);
                        final comparePair = _resolveComparePair(
                          workspace.assets,
                        );
                        final usage = workspace.stagingUsage;

                        return RefreshIndicator(
                          onRefresh: _refresh,
                          child: ListView(
                            padding: kiviloScreenPadding,
                            children: [
                              KiviloNotice(
                                tone: KiviloTone.info,
                                child: Text(
                                  usage == null
                                      ? t.marketingPhotosSeparateNotice
                                      : '${t.marketingPhotosSeparateNotice}\nVirtual staging: ${usage.remaining} of ${usage.limit} left this month (${usage.plan}).',
                                ),
                              ),
                  const SizedBox(height: kiviloSectionGap),
                  _uploadCard(),
                  if (comparePair != null) ...[
                    const SizedBox(height: kiviloSectionGap),
                    _compareCard(comparePair, workspace),
                  ],
                  const SizedBox(height: kiviloSectionGap),
                  if (groups.isEmpty)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          children: [
                            const Icon(
                              Icons.photo_camera_outlined,
                              size: 36,
                              color: KiviloColors.subtle,
                            ),
                            const SizedBox(height: 12),
                            Text(
                              t.marketingNoPhotosTitle,
                              style: Theme.of(context).textTheme.titleMedium,
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 6),
                            Text(
                              t.marketingNoPhotosBody,
                              style: Theme.of(context).textTheme.bodyMedium,
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    )
                  else
                    for (final entry in groups) ...[
                      KiviloSectionHeading(title: entry.roomLabel),
                      const SizedBox(height: kiviloHeadingGap),
                      for (final item in entry.items) ...[
                        _photoCard(item.root, item.variants, workspace),
                        const SizedBox(height: 16),
                      ],
                      const SizedBox(height: 12),
                    ],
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

  Widget _uploadCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            KiviloSelectField<String>(
              label: t.marketingRoomLabel,
              value: _roomChoice,
              options: [
                for (final preset in marketingRoomPresets)
                  KiviloSelectOption(value: preset, label: preset),
                KiviloSelectOption(
                  value: _customRoomSentinel,
                  label: t.marketingCustomRoom,
                ),
              ],
              onChanged: (value) => setState(() => _roomChoice = value),
            ),
            if (_roomChoice == _customRoomSentinel) ...[
              const SizedBox(height: 12),
              TextField(
                controller: _customRoomController,
                decoration: InputDecoration(
                  labelText: t.marketingCustomRoom,
                  hintText: t.marketingCustomRoomHint,
                ),
              ),
            ],
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: _uploading
                  ? null
                  : () => _pickAndUpload(camera: true),
              icon: const Icon(Icons.add_a_photo_outlined),
              label: Text(
                _uploading ? t.marketingUploading : t.marketingTakePhotos,
              ),
            ),
            const SizedBox(height: kiviloButtonGap),
            OutlinedButton.icon(
              onPressed: _uploading
                  ? null
                  : () => _pickAndUpload(camera: false),
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: Text(t.marketingChoosePhotos),
            ),
          ],
        ),
      ),
    );
  }

  Widget _compareCard(
    _ComparePair pair,
    MarketingWorkspace workspace,
  ) {
    final target = pair.selected;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            KiviloEyebrow(t.marketingCompare),
            const SizedBox(height: 4),
            Text(
              pair.original.roomLabel,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            if (pair.variants.length > 1) ...[
              const SizedBox(height: 12),
              KiviloSegmentedControl<String>(
                value: target.id,
                options: [
                  for (final variant in pair.variants)
                    KiviloSegmentOption(
                      value: variant.id,
                      label: variant.isStaged
                          ? t.marketingStaged
                          : t.marketingEnhanced,
                    ),
                ],
                onChanged: (id) {
                  if (id != null) {
                    setState(() => _selectedCompareVariantId = id);
                  }
                },
              ),
            ],
            const SizedBox(height: 12),
            BeforeAfterComparisonViewer(
              beforeImage: _imageFor(pair.original.url),
              afterImage: _imageFor(target.url),
              beforeLabel: t.marketingOriginal,
              afterLabel: target.isStaged
                  ? t.marketingStaged
                  : t.marketingEnhanced,
              split: _compareSplit,
              onSplitChanged: (next) => setState(() => _compareSplit = next),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () => _openWatermarkDrawer(target, workspace),
              icon: const Icon(Icons.save_alt),
              label: Text(
                '${t.marketingExport} (${target.isStaged ? t.marketingStaged : t.marketingEnhanced})',
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _photoCard(
    MarketingAsset original,
    List<MarketingAsset> variants,
    MarketingWorkspace workspace,
  ) {
    final busy = _busyKey != null;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AspectRatio(
            aspectRatio: 4 / 3,
            child: Stack(
              fit: StackFit.expand,
              children: [
                Image(
                  image: _imageFor(original.posterUrl ?? original.url),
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
                  top: 10,
                  left: 10,
                  child: _DarkPill(label: t.marketingOriginal),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (variants.isNotEmpty) ...[
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final variant in variants)
                        ChoiceChip(
                          selected: _selectedCompareVariantId == variant.id,
                          label: Text(
                            variant.isStaged
                                ? '${t.marketingStaged}${variant.stagingStyle == null ? '' : ' · ${marketingStagingStyleLabel(variant.stagingStyle!)}'}'
                                : t.marketingEnhanced,
                          ),
                          onSelected: (_) => setState(() {
                            _selectedCompareRootId = original.id;
                            _selectedCompareVariantId = variant.id;
                            _compareSplit = 0.5;
                          }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                ],
                OutlinedButton.icon(
                  onPressed: busy ? null : () => _enhance(original),
                  icon: const Icon(Icons.flash_on),
                  label: Text(
                    _busyKey == 'enhance:${original.id}'
                        ? t.marketingEnhancing
                        : t.marketingEnhanceFree,
                  ),
                ),
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  onPressed: busy ? null : () => _openStageDrawer(original),
                  icon: const Icon(Icons.home_outlined),
                  label: Text(
                    _busyKey == 'stage:${original.id}'
                        ? t.marketingStaging
                        : t.marketingStageRoom,
                  ),
                ),
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  onPressed: busy
                      ? null
                      : () => _openWatermarkDrawer(original, workspace),
                  icon: const Icon(Icons.save_alt),
                  label: Text(t.marketingExport),
                ),
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  style: kiviloDangerOutlined,
                  onPressed: busy ? null : () => _confirmDelete(original),
                  icon: const Icon(Icons.delete_outline),
                  label: Text(t.delete),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  List<_RoomGroup> _groupAssets(List<MarketingAsset> assets) {
    final byId = {for (final asset in assets) asset.id: asset};
    final derived = <String, List<MarketingAsset>>{};
    final roots = <MarketingAsset>[];

    for (final asset in assets) {
      if (asset.sourceAssetId != null &&
          byId.containsKey(asset.sourceAssetId)) {
        derived.putIfAbsent(asset.sourceAssetId!, () => []).add(asset);
      } else {
        roots.add(asset);
      }
    }

    final byRoom = <String, List<_PhotoItem>>{};
    for (final root in roots) {
      byRoom
          .putIfAbsent(root.roomLabel, () => [])
          .add(_PhotoItem(root: root, variants: derived[root.id] ?? const []));
    }
    return [
      for (final entry in byRoom.entries)
        _RoomGroup(roomLabel: entry.key, items: entry.value),
    ];
  }

  _ComparePair? _resolveComparePair(List<MarketingAsset> assets) {
    final byId = {for (final asset in assets) asset.id: asset};
    final derived = <String, List<MarketingAsset>>{};
    for (final asset in assets) {
      if (asset.sourceAssetId != null &&
          byId.containsKey(asset.sourceAssetId)) {
        derived.putIfAbsent(asset.sourceAssetId!, () => []).add(asset);
      }
    }
    if (derived.isEmpty) return null;

    final rootId =
        _selectedCompareRootId != null &&
            derived.containsKey(_selectedCompareRootId)
        ? _selectedCompareRootId!
        : derived.keys.first;
    final original = byId[rootId];
    final variants = derived[rootId];
    if (original == null || variants == null || variants.isEmpty) return null;

    final selected = variants.firstWhere(
      (variant) => variant.id == _selectedCompareVariantId,
      orElse: () => variants.last,
    );
    return _ComparePair(
      original: original,
      variants: variants,
      selected: selected,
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
            borderRadius: BorderRadius.circular(12),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onHorizontalDragUpdate: (details) =>
                  updateFromDx(details.localPosition.dx),
              onTapDown: (details) => updateFromDx(details.localPosition.dx),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image(image: afterImage, fit: BoxFit.cover),
                  ClipRect(
                    clipper: _LeftSplitClipper(clamped),
                    child: Image(image: beforeImage, fit: BoxFit.cover),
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

class _WatermarkExportSheet extends StatefulWidget {
  const _WatermarkExportSheet({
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
  State<_WatermarkExportSheet> createState() => _WatermarkExportSheetState();
}

class _WatermarkExportSheetState extends State<_WatermarkExportSheet> {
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
        final composited = await widget.watermarkComposer!(photoBytes, options);
        final name =
            'Kivilo-Marketing-${DateTime.now().microsecondsSinceEpoch}';
        if (widget.photoSaver != null) {
          await widget.photoSaver!(composited, name: name);
        } else {
          await Gal.putImageBytes(composited, name: name);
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
    final options = _options;
    final lines = options.lines;
    return KiviloDrawer(
      title: Text(t.marketingExportTitle),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AspectRatio(
            aspectRatio: 4 / 3,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image(image: widget.imageProvider, fit: BoxFit.cover),
                  if (lines.isNotEmpty)
                    _WatermarkPreviewOverlay(
                      lines: lines,
                      placement: _placement,
                      opacity: _opacity,
                      reserveStagedBadge: widget.asset.isStaged,
                    ),
                  if (widget.asset.isStaged)
                    const Positioned(
                      right: 10,
                      bottom: 10,
                      child: _DarkPill(
                        label: WatermarkExporter.stagedDisclosureText,
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            t.marketingWatermarkPlacement,
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 6),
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
                '${t.marketingWatermarkOpacity} · ${(_opacity * 100).round()}%',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              Expanded(
                child: Slider(
                  value: _opacity,
                  min: 0.3,
                  max: 1.0,
                  divisions: 14,
                  activeColor: KiviloColors.actionPink,
                  onChanged: (value) => setState(() => _opacity = value),
                ),
              ),
            ],
          ),
          if (widget.asset.isStaged) ...[
            const SizedBox(height: 8),
            KiviloNotice(
              tone: KiviloTone.info,
              child: Text(t.marketingStagedDisclosure),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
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
          icon: const Icon(Icons.save_alt, size: 18),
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
    required this.reserveStagedBadge,
  });

  final List<String> lines;
  final WatermarkPlacement placement;
  final double opacity;
  final bool reserveStagedBadge;

  @override
  Widget build(BuildContext context) {
    if (placement == WatermarkPlacement.diagonal) {
      return IgnorePointer(
        child: Center(
          child: Transform.rotate(
            angle: -math.pi / 6,
            child: Opacity(
              opacity: (opacity * 0.75).clamp(0.2, 1.0),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (var i = 0; i < lines.length; i++)
                    Text(
                      lines[i],
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: i == 0 ? 18 : 13,
                        fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w500,
                        shadows: const [
                          Shadow(color: Colors.black54, blurRadius: 4),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final bottomOffset =
        reserveStagedBadge && placement == WatermarkPlacement.bottomRight
        ? 44.0
        : 10.0;
    return Positioned(
      left: placement == WatermarkPlacement.bottomLeft ? 10 : null,
      right: placement == WatermarkPlacement.bottomRight ? 10 : null,
      bottom: bottomOffset,
      child: Opacity(
        opacity: opacity,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: KiviloColors.ink.withValues(alpha: 0.78),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var i = 0; i < lines.length; i++)
                Text(
                  lines[i],
                  style: TextStyle(
                    color: i == 0 ? Colors.white : Colors.white70,
                    fontSize: i == 0 ? 11 : 10,
                    fontWeight: i == 0 ? FontWeight.w600 : FontWeight.w500,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PhotoItem {
  const _PhotoItem({required this.root, required this.variants});
  final MarketingAsset root;
  final List<MarketingAsset> variants;
}

class _RoomGroup {
  const _RoomGroup({required this.roomLabel, required this.items});
  final String roomLabel;
  final List<_PhotoItem> items;
}

class _ComparePair {
  const _ComparePair({
    required this.original,
    required this.variants,
    required this.selected,
  });
  final MarketingAsset original;
  final List<MarketingAsset> variants;
  final MarketingAsset selected;
}
