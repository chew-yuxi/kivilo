import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../services/watermark_exporter.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';
import 'marketing_photos_screen.dart';

/// A single room photograph together with its derived Enhanced / Staged looks.
class StudioPhotoGroup {
  const StudioPhotoGroup({required this.original, required this.variants});

  final MarketingAsset original;
  final List<MarketingAsset> variants;

  /// Best look to represent this shot in the gallery (Staged > Enhanced > Original).
  MarketingAsset get heroAsset {
    for (final v in variants.reversed) {
      if (v.isStaged) return v;
    }
    for (final v in variants.reversed) {
      if (v.isEnhanced) return v;
    }
    return original;
  }

  List<MarketingAsset> get allLooks => [original, ...variants];
}

const _styleDescriptions = <String, String>{
  'MODERN_CONDO': 'Contemporary warm neutral furniture, timber accents & greenery',
  'JAPANDI': 'Calm light oak, linen seating & uncluttered zen balance',
  'LUXURY_GCB': 'Tailored designer furniture, marble, walnut & brass accents',
  'MINIMALIST': 'Pared-back geometric lines & generous open floor space',
  'DECLUTTER_ONLY': 'Removes boxes, cables & loose items without adding furniture',
  'DAY_TO_DUSK': 'Crisp blue sky or golden-hour twilight glow for balconies & exteriors',
};

/// Dedicated full-screen darkroom Photo Studio Editor for one property's shoot.
/// Supports instant Before/After split compare, look filmstrip switching, free HDR
/// lighting polish, AI virtual staging with style drawer, room rename, watermark
/// export, and next/previous shot navigation.
class PhotoStudioEditorScreen extends StatefulWidget {
  const PhotoStudioEditorScreen({
    super.key,
    required this.propertyId,
    required this.workspace,
    required this.groups,
    required this.initialIndex,
    required this.api,
    required this.imageFor,
    required this.bytesFor,
    required this.onWorkspaceChanged,
    this.agentName,
    this.photoSaver,
    this.watermarkComposer,
  });

  final String propertyId;
  final MarketingWorkspace workspace;
  final List<StudioPhotoGroup> groups;
  final int initialIndex;
  final Api api;
  final ImageProvider Function(String url) imageFor;
  final Future<Uint8List> Function(String url) bytesFor;
  final Future<MarketingWorkspace?> Function() onWorkspaceChanged;
  final String? agentName;
  final PhotoLibrarySaver? photoSaver;
  final WatermarkComposer? watermarkComposer;

  @override
  State<PhotoStudioEditorScreen> createState() =>
      _PhotoStudioEditorScreenState();
}

class _PhotoStudioEditorScreenState extends State<PhotoStudioEditorScreen> {
  static const _darkBg = Color(0xFF0E0F12);
  static const _darkSurface = Color(0xFF1A1D24);
  static const _darkBorder = Color(0xFF2B303B);

  late MarketingWorkspace _workspace = widget.workspace;
  late List<StudioPhotoGroup> _groups = List.of(widget.groups);
  late int _index = widget.initialIndex.clamp(0, widget.groups.length - 1);
  late String _selectedAssetId;

  bool _compareMode = true;
  double _split = 0.5;
  String? _busyMessage;
  String _stagingStyle = marketingStagingStyles.first;
  String _stagingQuality = 'STANDARD';

  StudioPhotoGroup get _currentGroup => _groups[_index];

  MarketingAsset get _selectedAsset {
    for (final look in _currentGroup.allLooks) {
      if (look.id == _selectedAssetId) return look;
    }
    return _currentGroup.heroAsset;
  }

  @override
  void initState() {
    super.initState();
    _selectedAssetId = _currentGroup.heroAsset.id;
  }

  void _goToIndex(int next) {
    if (next < 0 || next >= _groups.length) return;
    setState(() {
      _index = next;
      _selectedAssetId = _groups[next].heroAsset.id;
      _split = 0.5;
      _compareMode = true;
    });
  }

  Future<void> _syncWorkspace({String? preferAssetId}) async {
    final fresh = await widget.onWorkspaceChanged();
    if (!mounted || fresh == null) return;
    final nextGroups = buildStudioPhotoGroups(fresh.assets);
    if (nextGroups.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    final currentOriginalId = _currentGroup.original.id;
    final matchedIndex = nextGroups.indexWhere(
      (g) => g.original.id == currentOriginalId,
    );
    setState(() {
      _workspace = fresh;
      _groups = nextGroups;
      _index = matchedIndex >= 0
          ? matchedIndex
          : _index.clamp(0, nextGroups.length - 1);
      if (preferAssetId != null &&
          _groups[_index].allLooks.any((a) => a.id == preferAssetId)) {
        _selectedAssetId = preferAssetId;
        _compareMode = true;
        _split = 0.5;
      } else if (!_groups[_index].allLooks.any(
        (a) => a.id == _selectedAssetId,
      )) {
        _selectedAssetId = _groups[_index].heroAsset.id;
      }
    });
  }

  Future<void> _precacheAsset(MarketingAsset asset) async {
    if (!mounted) return;
    try {
      await Future.wait([
        precacheImage(widget.imageFor(asset.url), context),
        if (asset.posterUrl != null && asset.posterUrl != asset.url)
          precacheImage(widget.imageFor(asset.posterUrl!), context),
      ]).timeout(const Duration(seconds: 12));
    } catch (_) {
      // Fallback frameBuilder inside the viewer handles slow networks cleanly.
    }
  }

  Future<void> _enhance() async {
    if (_busyMessage != null) return;
    final original = _currentGroup.original;
    setState(() => _busyMessage = 'Polishing lighting and shadows...');
    try {
      final created = await widget.api.enhanceMarketingAsset(
        widget.propertyId,
        original.id,
      );
      await _syncWorkspace(preferAssetId: created.id);
      if (mounted) setState(() => _busyMessage = 'Loading enhanced photo...');
      await _precacheAsset(created);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyMessage = null);
    }
  }

  Future<void> _openStageSheet() async {
    if (_busyMessage != null) return;
    final usage = _workspace.stagingUsage;
    final remaining = usage?.remaining ?? 1;
    var chosenStyle = _stagingStyle;
    var chosenQuality =
        (usage?.unlimited == true || remaining >= 2) ? _stagingQuality : 'STANDARD';
    final picked = await showKiviloDrawer<(String, String)>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) {
          final canHd =
              usage == null || usage.unlimited || usage.remaining >= 2;
          final cost = marketingQualityCreditCost(chosenQuality);
          final canAfford =
              usage == null || usage.unlimited || usage.remaining >= cost;
          final noticeText = usage == null
              ? null
              : usage.unlimited
              ? 'Unlimited staging credits enabled. Walls, ceiling & room size stay locked.'
              : !canAfford
              ? usage.isTrial
                    ? 'You have used your 1 free staging credit. Pro includes 60 credits every month and Studio HD.'
                    : usage.remaining > 0
                    ? 'Studio HD needs $cost credits and you have ${usage.remaining} left. Switch to Standard (1 credit) instead.'
                    : 'You have used all ${usage.limit} staging credits for this month. Your credits reset on the 1st of next month.'
              : usage.isTrial
              ? '${usage.remaining} of ${usage.limit} free trial credit left. Walls, ceiling & room size stay locked.'
              : '${usage.remaining} of ${usage.limit} credits left this month (${usage.plan}). Walls, ceiling & room size stay locked.';
          return KiviloDrawer(
            title: const Text('Virtual staging'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (noticeText != null) ...[
                  KiviloNotice(
                    tone: canAfford ? KiviloTone.info : KiviloTone.warning,
                    child: Text(noticeText),
                  ),
                  const SizedBox(height: 12),
                ],
                Text(
                  'Render quality',
                  style: Theme.of(sheetContext).textTheme.titleSmall,
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: _QualityOptionCard(
                        title: 'Standard',
                        subtitle: 'Fast · 1 credit',
                        selected: chosenQuality == 'STANDARD',
                        enabled: true,
                        onTap: () =>
                            setSheetState(() => chosenQuality = 'STANDARD'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _QualityOptionCard(
                        title: 'Studio HD',
                        subtitle: canHd
                            ? '2K detail · 2 credits'
                            : 'Needs 2 credits (Pro)',
                        selected: chosenQuality == 'STUDIO_HD',
                        enabled: canHd,
                        onTap: () =>
                            setSheetState(() => chosenQuality = 'STUDIO_HD'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Text(
                  'Style',
                  style: Theme.of(sheetContext).textTheme.titleSmall,
                ),
                const SizedBox(height: 6),
                for (final style in marketingStagingStyles) ...[
                  Material(
                    color: chosenStyle == style
                        ? KiviloColors.pinkSoft
                        : Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(
                        color: chosenStyle == style
                            ? KiviloColors.pink
                            : KiviloColors.border,
                        width: chosenStyle == style ? 1.5 : 1,
                      ),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => setSheetState(() => chosenStyle = style),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    marketingStagingStyleLabel(style),
                                    style: Theme.of(sheetContext)
                                        .textTheme
                                        .titleSmall
                                        ?.copyWith(
                                          color: chosenStyle == style
                                              ? KiviloColors.pinkDark
                                              : KiviloColors.ink,
                                          fontWeight: FontWeight.w700,
                                        ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    _styleDescriptions[style] ?? '',
                                    style: Theme.of(
                                      sheetContext,
                                    ).textTheme.bodySmall,
                                  ),
                                ],
                              ),
                            ),
                            Icon(
                              chosenStyle == style
                                  ? Icons.check_circle
                                  : Icons.circle_outlined,
                              color: chosenStyle == style
                                  ? KiviloColors.pink
                                  : KiviloColors.subtle,
                              size: 20,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                const SizedBox(height: 4),
                Text(
                  t.marketingStagedDisclosure,
                  style: Theme.of(sheetContext).textTheme.bodySmall,
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(sheetContext),
                child: Text(t.cancel),
              ),
              FilledButton(
                onPressed: canAfford
                    ? () => Navigator.pop(
                        sheetContext,
                        (chosenStyle, chosenQuality),
                      )
                    : null,
                child: Text(
                  canAfford ? t.marketingStageRoom : 'Not enough credits',
                ),
              ),
            ],
          );
        },
      ),
    );
    if (picked == null || !mounted) return;
    final (selectedStyle, selectedQuality) = picked;
    _stagingStyle = selectedStyle;
    _stagingQuality = selectedQuality;
    final original = _currentGroup.original;
    final labelLower = original.roomLabel.trim().toLowerCase();
    final subject = (labelLower == 'room' || labelLower == 'auto')
        ? 'photo'
        : original.roomLabel;
    setState(
      () => _busyMessage =
          '${selectedQuality == 'STUDIO_HD' ? 'Rendering Studio HD' : 'Staging'} $subject in ${marketingStagingStyleLabel(selectedStyle)}...',
    );
    try {
      final created = await widget.api.stageMarketingAsset(
        widget.propertyId,
        original.id,
        style: selectedStyle,
        quality: selectedQuality,
      );
      await _syncWorkspace(preferAssetId: created.id);
      if (mounted) setState(() => _busyMessage = 'Loading staged photo...');
      await _precacheAsset(created);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyMessage = null);
    }
  }

  Future<void> _renameRoom() async {
    if (_busyMessage != null) return;
    final original = _currentGroup.original;
    final controller = TextEditingController(text: original.roomLabel);
    final nextLabel = await showKiviloDrawer<String>(
      context: context,
      builder: (sheetContext) => KiviloDrawer(
        title: const Text('Room label'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                for (final preset in marketingRoomPresets)
                  ChoiceChip(
                    label: Text(preset),
                    selected: controller.text.trim() == preset,
                    showCheckmark: true,
                    onSelected: (_) => Navigator.pop(sheetContext, preset),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(
                labelText: 'Custom room name',
                hintText: 'e.g. Master bedroom or Study',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(sheetContext),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () {
              final value = capitalizeRoomName(controller.text);
              if (value.isNotEmpty) Navigator.pop(sheetContext, value);
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (nextLabel == null || nextLabel == original.roomLabel || !mounted) {
      return;
    }
    setState(() => _busyMessage = 'Updating room label...');
    try {
      await widget.api.updateMarketingAsset(
        widget.propertyId,
        original.id,
        roomLabel: nextLabel,
      );
      await _syncWorkspace(preferAssetId: _selectedAsset.id);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyMessage = null);
    }
  }

  Future<void> _exportWatermark() async {
    if (_busyMessage != null) return;
    final asset = _selectedAsset;
    await showKiviloDrawer<void>(
      context: context,
      builder: (_) => MarketingWatermarkSheet(
        asset: asset,
        workspace: _workspace,
        agentName: widget.agentName,
        imageProvider: widget.imageFor(asset.posterUrl ?? asset.url),
        loadBytes: () => widget.bytesFor(asset.url),
        loadLogoBytes: _workspace.branding?.logoUrl == null
            ? null
            : () => widget.bytesFor(_workspace.branding!.logoUrl!),
        photoSaver: widget.photoSaver,
        watermarkComposer: widget.watermarkComposer,
      ),
    );
  }

  Future<void> _confirmDelete() async {
    if (_busyMessage != null) return;
    final asset = _selectedAsset;
    final isVariant = !asset.isOriginal;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (sheetContext) => KiviloDrawer(
        title: Text(isVariant ? 'Delete this version?' : t.marketingDeleteTitle),
        content: Text(
          isVariant
              ? 'This removes only this ${_lookName(asset)} version. Your original photo stays untouched.'
              : t.marketingDeleteBody,
        ),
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
    if (confirmed != true || !mounted) return;
    setState(() => _busyMessage = 'Deleting...');
    try {
      await widget.api.deleteMarketingAsset(widget.propertyId, asset.id);
      await _syncWorkspace();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(error))));
      }
    } finally {
      if (mounted) setState(() => _busyMessage = null);
    }
  }

  String _lookName(MarketingAsset asset) {
    if (asset.isOriginal) return t.marketingOriginal;
    if (asset.isEnhanced) return 'HDR';
    return asset.stagingStyle != null
        ? marketingStagingStyleLabel(asset.stagingStyle!)
        : t.marketingStaged;
  }

  @override
  Widget build(BuildContext context) {
    final group = _currentGroup;
    final selected = _selectedAsset;
    final canCompare = !selected.isOriginal;
    final busy = _busyMessage != null;
    final usage = _workspace.stagingUsage;

    return Scaffold(
      backgroundColor: _darkBg,
      body: SafeArea(
        child: Column(
          children: [
            // Top darkroom bar
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.arrow_back, color: Colors.white),
                    tooltip: 'Back',
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                  Expanded(
                    child: InkWell(
                      onTap: busy ? null : _renameRoom,
                      borderRadius: BorderRadius.circular(10),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 6,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Flexible(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Flexible(
                                        child: Text(
                                          group.original.roomLabel,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 16,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      const Icon(
                                        Icons.edit_outlined,
                                        color: Colors.white70,
                                        size: 15,
                                      ),
                                    ],
                                  ),
                                  Text(
                                    'Shot ${_index + 1} of ${_groups.length}',
                                    style: const TextStyle(
                                      color: Colors.white60,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (canCompare)
                    Padding(
                      padding: const EdgeInsets.only(right: 4),
                      child: InkWell(
                        onTap: () =>
                            setState(() => _compareMode = !_compareMode),
                        borderRadius: BorderRadius.circular(99),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: _compareMode
                                ? KiviloColors.pink
                                : _darkSurface,
                            borderRadius: BorderRadius.circular(99),
                            border: Border.all(
                              color: _compareMode
                                  ? KiviloColors.pink
                                  : _darkBorder,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(
                                Icons.compare_arrows_outlined,
                                size: 15,
                                color: Colors.white,
                              ),
                              const SizedBox(width: 5),
                              Text(
                                _compareMode ? 'Compare' : 'Full',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  if (_groups.length > 1) ...[
                    IconButton(
                      icon: const Icon(
                        Icons.chevron_right,
                        color: Colors.white,
                      ),
                      tooltip: 'Next shot',
                      onPressed: busy
                          ? null
                          : () => _goToIndex((_index + 1) % _groups.length),
                    ),
                  ],
                ],
              ),
            ),

            // Center interactive darkroom canvas
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 6,
                ),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Center(
                      child: canCompare && _compareMode
                          ? BeforeAfterComparisonViewer(
                              beforeImage: widget.imageFor(group.original.url),
                              afterImage: widget.imageFor(selected.url),
                              beforeLabel: t.marketingOriginal,
                              afterLabel: selected.isStaged
                                  ? t.marketingStaged
                                  : t.marketingEnhanced,
                              split: _split,
                              onSplitChanged: (next) =>
                                  setState(() => _split = next),
                            )
                          : GestureDetector(
                              onHorizontalDragEnd: _groups.length <= 1
                                  ? null
                                  : (details) {
                                      final vx = details.primaryVelocity ?? 0;
                                      if (vx < -300 &&
                                          _index < _groups.length - 1) {
                                        _goToIndex(_index + 1);
                                      } else if (vx > 300 && _index > 0) {
                                        _goToIndex(_index - 1);
                                      }
                                    },
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(14),
                                child: AspectRatio(
                                  aspectRatio: 4 / 3,
                                  child: Stack(
                                    fit: StackFit.expand,
                                    children: [
                                      const ColoredBox(color: Color(0xFF1A1F2B)),
                                      InteractiveViewer(
                                        minScale: 1,
                                        maxScale: 4,
                                        child: Image(
                                          image: widget.imageFor(selected.url),
                                          fit: BoxFit.cover,
                                          frameBuilder:
                                              (_, child, frame, wasSync) {
                                                if (wasSync || frame != null) {
                                                  return child;
                                                }
                                                return const ColoredBox(
                                                  color: Color(0xFF1A1F2B),
                                                  child: Center(
                                                    child: Row(
                                                      mainAxisSize:
                                                          MainAxisSize.min,
                                                      children: [
                                                        Icon(
                                                          Icons
                                                              .photo_camera_outlined,
                                                          size: 16,
                                                          color: Colors.white70,
                                                        ),
                                                        SizedBox(width: 6),
                                                        Text(
                                                          'Loading photo...',
                                                          style: TextStyle(
                                                            color:
                                                                Colors.white70,
                                                            fontSize: 12,
                                                            fontWeight:
                                                                FontWeight.w500,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                );
                                              },
                                          errorBuilder: (_, _, _) =>
                                              const ColoredBox(
                                                color: Color(0xFF1A1F2B),
                                                child: Center(
                                                  child: Column(
                                                    mainAxisSize:
                                                        MainAxisSize.min,
                                                    children: [
                                                      Icon(
                                                        Icons
                                                            .photo_camera_outlined,
                                                        color: Colors.white54,
                                                        size: 28,
                                                      ),
                                                      SizedBox(height: 6),
                                                      Text(
                                                        'Could not load photo',
                                                        style: TextStyle(
                                                          color: Colors.white60,
                                                          fontSize: 12,
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ),
                                        ),
                                      ),
                                    Positioned(
                                      top: 10,
                                      left: 10,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 5,
                                        ),
                                        decoration: BoxDecoration(
                                          color: selected.isStaged
                                              ? KiviloColors.pink
                                              : Colors.black.withValues(
                                                  alpha: 0.72,
                                                ),
                                          borderRadius: BorderRadius.circular(
                                            99,
                                          ),
                                        ),
                                        child: Text(
                                          selected.isStaged
                                              ? t.marketingStaged
                                              : _lookName(selected),
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 12,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                    ),
                    if (_busyMessage != null)
                      Positioned.fill(
                        child: Container(
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.72),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          alignment: Alignment.center,
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const CircularProgressIndicator(
                                color: KiviloColors.pink,
                              ),
                              const SizedBox(height: 14),
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 24,
                                ),
                                child: Text(
                                  _busyMessage!,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),

            // Looks filmstrip
            SizedBox(
              height: 82,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 8, 20, 8),
                itemCount: group.allLooks.length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, idx) {
                  final look = group.allLooks[idx];
                  final active = look.id == selected.id;
                  return GestureDetector(
                    onTap: busy
                        ? null
                        : () => setState(() {
                            _selectedAssetId = look.id;
                            _split = 0.5;
                            _compareMode = !look.isOriginal;
                          }),
                    child: Column(
                      children: [
                        Container(
                          width: 66,
                          height: 46,
                          decoration: BoxDecoration(
                            color: const Color(0xFF1A1F2B),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: active ? KiviloColors.pink : _darkBorder,
                              width: active ? 2.2 : 1,
                            ),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: Image(
                            image: widget.imageFor(look.posterUrl ?? look.url),
                            fit: BoxFit.cover,
                            frameBuilder: (_, child, frame, wasSync) {
                              if (wasSync || frame != null) return child;
                              return const Center(
                                child: Icon(
                                  Icons.photo_camera_outlined,
                                  size: 16,
                                  color: Colors.white38,
                                ),
                              );
                            },
                          ),
                        ),
                        const SizedBox(height: 4),
                        SizedBox(
                          width: 72,
                          child: Text(
                            _lookName(look),
                            textAlign: TextAlign.center,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: active ? Colors.white : Colors.white60,
                              fontSize: 11,
                              fontWeight: active
                                  ? FontWeight.w700
                                  : FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),

            // Bottom 4-tool pro studio dock
            Container(
              decoration: const BoxDecoration(
                color: _darkSurface,
                border: Border(top: BorderSide(color: _darkBorder)),
              ),
              padding: const EdgeInsets.fromLTRB(8, 10, 8, 12),
              child: Row(
                children: [
                  Expanded(
                    child: _StudioDockTool(
                      icon: Icons.flash_on,
                      label: 'Lighting',
                      badge: 'Free',
                      onTap: busy ? null : _enhance,
                    ),
                  ),
                  Expanded(
                    child: _StudioDockTool(
                      icon: Icons.home_outlined,
                      label: 'Stage AI',
                      badge: usage == null
                          ? null
                          : usage.unlimited
                              ? 'Unlimited'
                              : '${usage.remaining} left',
                      primary: true,
                      onTap: busy ? null : _openStageSheet,
                    ),
                  ),
                  Expanded(
                    child: _StudioDockTool(
                      icon: Icons.share_outlined,
                      label: 'Export',
                      onTap: busy ? null : _exportWatermark,
                    ),
                  ),
                  Expanded(
                    child: _StudioDockTool(
                      icon: Icons.delete_outline,
                      label: 'Delete',
                      danger: true,
                      onTap: busy ? null : _confirmDelete,
                    ),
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

class _StudioDockTool extends StatelessWidget {
  const _StudioDockTool({
    required this.icon,
    required this.label,
    required this.onTap,
    this.badge,
    this.primary = false,
    this.danger = false,
  });

  final IconData icon;
  final String label;
  final String? badge;
  final bool primary;
  final bool danger;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final fg = onTap == null
        ? Colors.white30
        : primary
        ? Colors.white
        : danger
        ? const Color(0xFFFCA5A5)
        : Colors.white;
    return Material(
      color: primary ? KiviloColors.pink : Colors.transparent,
      borderRadius: BorderRadius.circular(12),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, color: fg, size: 22),
              const SizedBox(height: 4),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: fg,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (badge != null) ...[
                const SizedBox(height: 1),
                Text(
                  badge!,
                  maxLines: 1,
                  style: TextStyle(
                    color: primary ? Colors.white70 : Colors.white54,
                    fontSize: 10,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

List<StudioPhotoGroup> buildStudioPhotoGroups(List<MarketingAsset> assets) {
  final byId = {for (final asset in assets) asset.id: asset};
  final derived = <String, List<MarketingAsset>>{};
  final roots = <MarketingAsset>[];

  for (final asset in assets) {
    if (asset.sourceAssetId != null && byId.containsKey(asset.sourceAssetId)) {
      derived.putIfAbsent(asset.sourceAssetId!, () => []).add(asset);
    } else {
      roots.add(asset);
    }
  }

  return [
    for (final root in roots)
      StudioPhotoGroup(
        original: root,
        variants: derived[root.id] ?? const [],
      ),
  ];
}

class _QualityOptionCard extends StatelessWidget {
  const _QualityOptionCard({
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.enabled,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Material(
      color: selected
          ? KiviloColors.pinkSoft
          : enabled
              ? Colors.white
              : KiviloColors.canvas,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: selected ? KiviloColors.pink : KiviloColors.border,
          width: selected ? 1.5 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: enabled ? onTap : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.titleSmall?.copyWith(
                        color: !enabled
                            ? KiviloColors.muted
                            : selected
                                ? KiviloColors.pinkDark
                                : KiviloColors.ink,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  Icon(
                    selected ? Icons.check_circle : Icons.circle_outlined,
                    size: 16,
                    color: !enabled
                        ? KiviloColors.border
                        : selected
                            ? KiviloColors.pink
                            : KiviloColors.subtle,
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: text.bodySmall?.copyWith(
                  color: !enabled ? KiviloColors.muted : KiviloColors.subtle,
                  fontSize: 11,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
