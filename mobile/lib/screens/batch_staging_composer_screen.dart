import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import 'photo_studio_editor_screen.dart';

class BatchComposerOutcome {
  const BatchComposerOutcome({
    required this.batchResult,
    required this.uploadedDetections,
    required this.defaultStyle,
    required this.quality,
  });

  final MarketingStagingBatchResult batchResult;
  final Map<String, RoomDetection> uploadedDetections;
  final String defaultStyle;
  final String quality;
}

class BatchStagingComposerScreen extends StatefulWidget {
  const BatchStagingComposerScreen({
    super.key,
    required this.propertyId,
    required this.workspace,
    required this.api,
    required this.imageFor,
    this.onUpgrade,
    this.onUpgradeInline,
    this.initialFiles,
    this.uploadFile,
    this.initialSortOrder = 0,
    this.onAssetUploaded,
    this.initialGroups = const [],
    this.preselectedIds,
    this.initialStyle = 'MODERN_CONDO',
    this.initialQuality = 'STANDARD',
  });

  final String propertyId;
  final MarketingWorkspace workspace;
  final Api api;
  final ImageProvider Function(String url) imageFor;
  final Future<void> Function()? onUpgrade;
  final Future<StagingUsage?> Function()? onUpgradeInline;

  /// Non-empty when invoked directly after picking photos from the phone.
  final List<XFile>? initialFiles;
  final Future<MarketingAsset> Function(XFile file, int sortOrder)? uploadFile;
  final int initialSortOrder;
  final void Function(MarketingAsset asset)? onAssetUploaded;

  /// Populated when opened on existing property photos (`Stage photos` / `Select`).
  final List<StudioPhotoGroup> initialGroups;
  final Set<String>? preselectedIds;
  final String initialStyle;
  final String initialQuality;

  @override
  State<BatchStagingComposerScreen> createState() =>
      _BatchStagingComposerScreenState();
}

enum _ExistingScope { selected, unstaged, all }

enum _UploadState { uploading, ready, error }

class _ComposerSlot {
  _ComposerSlot({
    required this.slotId,
    required this.sortOrder,
    required this.uploadState,
    required this.roomLabel,
    required this.stage,
    required this.style,
    this.file,
    this.asset,
    this.reason,
  });

  final String slotId;
  final int sortOrder;
  final XFile? file;
  Uint8List? previewBytes;
  _UploadState uploadState;
  MarketingAsset? asset;
  String? errorText;
  String roomLabel;
  bool stage;
  String style;
  String? reason;
  bool manualOverride = false;
}

class _BatchStagingComposerScreenState
    extends State<BatchStagingComposerScreen> {
  static const int _maxBatch = 30;
  static const int _uploadConcurrency = 4;

  late String _defaultStyle = widget.initialStyle;
  late String _quality = () {
    final usage = widget.workspace.stagingUsage;
    final canHd = usage == null || usage.unlimited || usage.remaining >= 2;
    return canHd ? widget.initialQuality : 'STANDARD';
  }();
  late bool _smartMode;
  _ExistingScope _scope = _ExistingScope.unstaged;
  bool _autoSubmitArmed = false;
  bool _finishOriginalsWhenUploaded = false;
  bool _upgradingInline = false;
  bool _submitting = false;

  final List<_ComposerSlot> _slots = <_ComposerSlot>[];
  final Map<String, RoomDetection> _uploadedDetections =
      <String, RoomDetection>{};
  int _uploadFinishedCount = 0;
  StagingUsage? _usageOverride;

  bool get _isDropMode =>
      widget.initialFiles != null && widget.initialFiles!.isNotEmpty;

  @override
  void didUpdateWidget(covariant BatchStagingComposerScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    final usage = _usageOverride ?? widget.workspace.stagingUsage;
    if (_quality == 'STUDIO_HD' &&
        usage != null &&
        !usage.unlimited &&
        usage.remaining < 2) {
      _quality = 'STANDARD';
    }
  }

  @override
  void dispose() {
    for (final slot in _slots) {
      slot.previewBytes = null;
    }
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    if (_isDropMode) {
      _smartMode = true;
      final files = widget.initialFiles!.take(_maxBatch).toList();
      for (var i = 0; i < files.length; i++) {
        _slots.add(
          _ComposerSlot(
            slotId: 'drop-$i',
            sortOrder: widget.initialSortOrder + i,
            file: files[i],
            uploadState: _UploadState.uploading,
            roomLabel: 'Detecting...',
            stage: true,
            style: _defaultStyle,
          ),
        );
      }
      unawaited(_preloadPreviews());
      unawaited(_runUploadWorkers());
    } else {
      final hasPreselection =
          widget.preselectedIds != null && widget.preselectedIds!.isNotEmpty;
      final unstagedCount = widget.initialGroups
          .where((g) => !g.variants.any((v) => v.isStaged))
          .length;
      _scope = hasPreselection
          ? _ExistingScope.selected
          : unstagedCount > 0
          ? _ExistingScope.unstaged
          : _ExistingScope.all;
      _smartMode = !hasPreselection;
      _rebuildExistingSlots();
    }
  }

  Future<void> _preloadPreviews() async {
    for (final slot in _slots) {
      if (slot.asset != null) continue;
      final file = slot.file;
      if (file == null) continue;
      if (!kIsWeb && file.path.isNotEmpty && File(file.path).existsSync()) {
        // Real gallery files render via downsampled FileImage without holding full bytes.
        continue;
      }
      try {
        final bytes = await file.readAsBytes();
        if (!mounted || slot.asset != null) return;
        setState(() => slot.previewBytes = bytes);
      } catch (_) {
        // Upload worker or network image still populates preview when ready.
      }
    }
  }

  Future<void> _runUploadWorkers() => _uploadSlots(_slots.toList());

  bool _canAffordCurrentSelection() {
    final usage = _usageOverride ?? widget.workspace.stagingUsage;
    final unlimited = usage == null || usage.unlimited;
    final remaining = usage?.remaining ?? 999;
    final canHd = usage == null || usage.unlimited || usage.remaining >= 2;
    final effectiveQuality =
        (_quality == 'STUDIO_HD' && !canHd) ? 'STANDARD' : _quality;
    final costPerPhoto = marketingQualityCreditCost(effectiveQuality);
    final targetCount = math.min(
      _slots
          .where((s) => s.uploadState != _UploadState.error && s.stage)
          .length,
      _maxBatch,
    );
    final totalCost = targetCount * costPerPhoto;
    return targetCount > 0 && (unlimited || remaining >= totalCost);
  }

  void _disarmIfUnaffordable() {
    if (_autoSubmitArmed && !_canAffordCurrentSelection()) {
      _autoSubmitArmed = false;
    }
  }

  void _retryFailedUploads() {
    final failed = _slots
        .where((s) => s.uploadState == _UploadState.error && s.file != null)
        .toList();
    if (failed.isEmpty) return;
    setState(() {
      _autoSubmitArmed = false;
      _uploadFinishedCount = math.max(0, _uploadFinishedCount - failed.length);
      for (final slot in failed) {
        slot.uploadState = _UploadState.uploading;
        slot.roomLabel = 'Detecting...';
        slot.errorText = null;
        slot.stage = true;
        slot.style = _defaultStyle;
        slot.reason = null;
      }
    });
    unawaited(_uploadSlots(failed));
  }

  Future<void> _uploadSlots(List<_ComposerSlot> targetSlots) async {
    final uploadFn = widget.uploadFile;
    if (uploadFn == null || targetSlots.isEmpty) return;
    var cursor = 0;
    final total = targetSlots.length;
    final workers = math.min(_uploadConcurrency, total);

    Future<void> worker() async {
      while (true) {
        if (!mounted) return;
        final idx = cursor;
        if (idx >= total) return;
        cursor += 1;
        final slot = targetSlots[idx];
        final file = slot.file!;
        try {
          final asset = await uploadFn(file, slot.sortOrder);
          if (asset.roomDetection != null) {
            _uploadedDetections[asset.id] = asset.roomDetection!;
          }
          widget.onAssetUploaded?.call(asset);
          if (!mounted) return;
          setState(() {
            _uploadFinishedCount += 1;
            slot.uploadState = _UploadState.ready;
            slot.asset = asset;
            slot.previewBytes = null;
            slot.roomLabel = asset.roomLabel;
            if (!slot.manualOverride) {
              if (_smartMode) {
                final plan = smartBatchActionForRoom(
                  asset.roomLabel,
                  _defaultStyle,
                );
                slot.stage = plan.stage;
                slot.style = plan.style ?? _defaultStyle;
                slot.reason = plan.reason;
              } else {
                slot.stage = true;
                slot.style = _defaultStyle;
                slot.reason = null;
              }
            }
          });
        } catch (err) {
          if (!mounted) return;
          setState(() {
            _uploadFinishedCount += 1;
            slot.uploadState = _UploadState.error;
            slot.stage = false;
            slot.roomLabel = 'Upload failed';
            slot.errorText = plainError(err);
          });
        }
      }
    }

    await Future.wait([for (var i = 0; i < workers; i++) worker()]);
    if (!mounted) return;

    // Ensure a batch of only kitchens/bathrooms does not default to 0 staged shots.
    final readyUnmasked = _slots
        .where((s) => s.uploadState == _UploadState.ready)
        .toList();
    if (readyUnmasked.isNotEmpty &&
        readyUnmasked.every((s) => !s.stage && !s.manualOverride)) {
      setState(() {
        for (final s in readyUnmasked) {
          s.stage = true;
          s.style = _defaultStyle;
          s.reason = null;
        }
      });
    }

    final stillUploading = _slots.any(
      (s) => s.uploadState == _UploadState.uploading,
    );
    if (!stillUploading && mounted) {
      if (_finishOriginalsWhenUploaded) {
        final hasFailures = _slots.any(
          (s) => s.uploadState == _UploadState.error,
        );
        if (hasFailures) {
          setState(() => _finishOriginalsWhenUploaded = false);
          return;
        }
        Navigator.pop(context);
        return;
      }
      if (_autoSubmitArmed) {
        if (_canAffordCurrentSelection()) {
          unawaited(_submitBatch());
        } else {
          setState(() => _autoSubmitArmed = false);
        }
      }
    }
  }

  void _rebuildExistingSlots() {
    final preselected = widget.preselectedIds ?? const <String>{};
    final matching = switch (_scope) {
      _ExistingScope.selected => widget.initialGroups.where(
        (g) => preselected.contains(g.original.id),
      ),
      _ExistingScope.unstaged => widget.initialGroups.where(
        (g) => !g.variants.any((v) => v.isStaged),
      ),
      _ExistingScope.all => widget.initialGroups,
    }.take(_maxBatch).toList();

    final plan = buildSmartBatchPlan([
      for (final g in matching)
        (id: g.original.id, roomLabel: g.original.roomLabel),
    ], _defaultStyle);

    _slots
      ..clear()
      ..addAll([
        for (var i = 0; i < matching.length; i++)
          () {
            final g = matching[i];
            final decision = plan[g.original.id];
            return _ComposerSlot(
              slotId: g.original.id,
              sortOrder: g.original.sortOrder,
              uploadState: _UploadState.ready,
              asset: g.original,
              roomLabel: g.original.roomLabel,
              stage: _smartMode ? (decision?.stage ?? true) : true,
              style: _smartMode
                  ? (decision?.style ?? _defaultStyle)
                  : _defaultStyle,
              reason: _smartMode ? decision?.reason : null,
            );
          }(),
      ]);
  }

  void _applyDefaultStyle(String nextStyle) {
    HapticFeedback.selectionClick();
    setState(() {
      _defaultStyle = nextStyle;
      for (final slot in _slots) {
        if (slot.manualOverride || !slot.stage) continue;
        if (slot.reason == 'Exterior' && nextStyle != 'DECLUTTER_ONLY') {
          continue;
        }
        slot.style = nextStyle;
      }
      _disarmIfUnaffordable();
    });
  }

  void _toggleSmartMode(bool smart) {
    HapticFeedback.selectionClick();
    setState(() {
      _smartMode = smart;
      if (!smart) {
        for (final slot in _slots) {
          if (slot.manualOverride || slot.uploadState == _UploadState.error) {
            continue;
          }
          slot.stage = true;
          slot.style = _defaultStyle;
          slot.reason = null;
        }
        _disarmIfUnaffordable();
        return;
      }
      final readyRooms = _slots
          .where((s) => !s.manualOverride && s.uploadState == _UploadState.ready)
          .toList();
      final plan = buildSmartBatchPlan([
        for (final s in readyRooms) (id: s.slotId, roomLabel: s.roomLabel),
      ], _defaultStyle);
      for (final slot in _slots) {
        if (slot.manualOverride || slot.uploadState == _UploadState.error) {
          continue;
        }
        if (slot.uploadState == _UploadState.uploading) {
          slot.stage = true;
          slot.style = _defaultStyle;
          slot.reason = null;
        } else {
          final decision =
              plan[slot.slotId] ??
              smartBatchActionForRoom(slot.roomLabel, _defaultStyle);
          slot.stage = decision.stage;
          slot.style = decision.style ?? _defaultStyle;
          slot.reason = decision.reason;
        }
      }
      _disarmIfUnaffordable();
    });
  }

  void _capFirstN(int maxAffordable) {
    setState(() {
      var kept = 0;
      for (final slot in _slots) {
        if (slot.uploadState == _UploadState.error || !slot.stage) continue;
        if (kept < maxAffordable) {
          kept += 1;
          slot.manualOverride = true;
        } else {
          slot.stage = false;
          slot.reason = 'Capped';
          slot.manualOverride = true;
        }
      }
    });
  }

  Future<void> _openSlotEditor(_ComposerSlot slot) async {
    if (slot.uploadState == _UploadState.error) return;
    final choice = await showKiviloDrawer<(bool, String?)>(
      context: context,
      builder: (drawerContext) {
        final kivilo = drawerContext.kivilo;
        return KiviloDrawer(
          title: Text(slot.roomLabel),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final style in marketingStagingStyles)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _StyleOptionTile(
                    title: marketingStagingStyleLabel(
                      style,
                      country: widget.workspace.country,
                    ),
                    subtitle: marketingStyleDescriptions[style] ?? '',
                    selected: slot.stage && slot.style == style,
                    onTap: () => Navigator.pop(drawerContext, (true, style)),
                  ),
                ),
              const SizedBox(height: 2),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: !slot.stage ? kivilo.amber : null,
                ),
                onPressed: () => Navigator.pop(drawerContext, (false, null)),
                icon: const Icon(Icons.do_not_disturb_on_outlined, size: 18),
                label: const Text('Skip this photo (save credit)'),
              ),
            ],
          ),
        );
      },
    );
    if (choice == null || !mounted) return;
    HapticFeedback.selectionClick();
    setState(() {
      slot.manualOverride = true;
      slot.stage = choice.$1;
      if (choice.$2 != null) slot.style = choice.$2!;
      slot.reason = choice.$1 ? null : 'Skipped';
      _disarmIfUnaffordable();
    });
  }

  Future<void> _confirmLeaveWhileUploading() async {
    if (_submitting) return;
    final uploadingCount = _slots
        .where((s) => s.uploadState == _UploadState.uploading)
        .length;
    if (uploadingCount == 0) {
      if (mounted) Navigator.pop(context);
      return;
    }
    final leave = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Leave while uploading?'),
        content: Text(
          '$uploadingCount ${uploadingCount == 1 ? 'photo is' : 'photos are'} still uploading. Leaving now will stop queueing this batch.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Keep uploading'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Leave anyway'),
          ),
        ],
      ),
    );
    if (leave == true && mounted) {
      Navigator.pop(context);
    }
  }

  void _keepOriginalsOnly() {
    final uploadingCount = _slots
        .where((s) => s.uploadState == _UploadState.uploading)
        .length;
    if (uploadingCount == 0) {
      if (mounted) Navigator.pop(context);
      return;
    }
    HapticFeedback.selectionClick();
    setState(() {
      _autoSubmitArmed = false;
      _finishOriginalsWhenUploaded = true;
    });
  }

  Future<void> _handleInlineUpgrade() async {
    if (_upgradingInline) return;
    if (widget.onUpgradeInline != null) {
      setState(() => _upgradingInline = true);
      try {
        final fresh = await widget.onUpgradeInline!();
        if (!mounted) return;
        if (fresh != null) {
          setState(() {
            _usageOverride = fresh;
            if (_quality == 'STUDIO_HD' &&
                !fresh.unlimited &&
                fresh.remaining < 2) {
              _quality = 'STANDARD';
            }
            _disarmIfUnaffordable();
          });
        }
      } catch (error) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(plainError(error))),
          );
        }
      } finally {
        if (mounted) setState(() => _upgradingInline = false);
      }
      return;
    }
    if (widget.onUpgrade != null && mounted) {
      Navigator.pop(context);
      unawaited(widget.onUpgrade!());
    }
  }

  Future<void> _submitBatch() async {
    if (_submitting) return;
    final uploadingCount = _slots
        .where((s) => s.uploadState == _UploadState.uploading)
        .length;
    if (uploadingCount > 0) {
      HapticFeedback.selectionClick();
      setState(() {
        _autoSubmitArmed = !_autoSubmitArmed;
        if (_autoSubmitArmed) _finishOriginalsWhenUploaded = false;
      });
      return;
    }

    final items = <BatchStagingItem>[
      for (final slot in _slots)
        if (slot.uploadState == _UploadState.ready &&
            slot.stage &&
            slot.asset != null)
          BatchStagingItem(assetId: slot.asset!.id, style: slot.style),
    ].take(_maxBatch).toList();

    if (items.isEmpty) {
      if (_autoSubmitArmed) {
        setState(() => _autoSubmitArmed = false);
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('No uploaded photos selected to stage.'),
        ),
      );
      return;
    }

    final usage = _usageOverride ?? widget.workspace.stagingUsage;
    final submitQuality =
        (_quality == 'STUDIO_HD' &&
            usage != null &&
            !usage.unlimited &&
            usage.remaining < 2)
        ? 'STANDARD'
        : _quality;
    setState(() {
      _quality = submitQuality;
      _submitting = true;
      _autoSubmitArmed = false;
    });
    try {
      final result = await widget.api.stageMarketingBatch(
        widget.propertyId,
        items: items,
        quality: submitQuality,
      );
      if (!mounted) return;
      Navigator.pop(
        context,
        BatchComposerOutcome(
          batchResult: result,
          uploadedDetections: Map.of(_uploadedDetections),
          defaultStyle: _defaultStyle,
          quality: submitQuality,
        ),
      );
    } catch (error) {
      if (!mounted) return;
      final is403 = error is ApiFailure && error.statusCode == 403;
      if (is403) {
        try {
          final fresh = await widget.api.marketingAssets(widget.propertyId);
          if (mounted && fresh.stagingUsage != null) {
            final nextUsage = fresh.stagingUsage!;
            setState(() {
              _usageOverride = nextUsage;
              if (_quality == 'STUDIO_HD' &&
                  !nextUsage.unlimited &&
                  nextUsage.remaining < 2) {
                _quality = 'STANDARD';
              }
            });
          }
        } catch (_) {}
        if (!mounted) return;
      }
      final latestUsage = _usageOverride ?? widget.workspace.stagingUsage;
      final canUpgrade = latestUsage?.canUpgrade ?? false;
      final hasUpgrade =
          canUpgrade &&
          (widget.onUpgradeInline != null || widget.onUpgrade != null);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(plainError(error)),
          action: is403 && hasUpgrade
              ? SnackBarAction(
                  label: t.upgradeShort,
                  onPressed: () => unawaited(_handleInlineUpgrade()),
                )
              : null,
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final usage = _usageOverride ?? widget.workspace.stagingUsage;
    final needsMoreSeats = usage?.needsMoreSeats == true;
    final canStandard =
        usage == null || usage.unlimited || usage.remaining >= 1;
    final canHd = usage == null || usage.unlimited || usage.remaining >= 2;
    final unlimited = usage == null || usage.unlimited;
    final remaining = usage?.remaining ?? 999;
    final effectiveQuality =
        (_quality == 'STUDIO_HD' && !canHd)
            ? 'STANDARD'
            : _quality;
    final costPerPhoto = marketingQualityCreditCost(effectiveQuality);

    final uploadingCount = _slots
        .where((s) => s.uploadState == _UploadState.uploading)
        .length;
    final failedUploadCount = _slots
        .where((s) => s.uploadState == _UploadState.error)
        .length;
    final enabledSlots = _slots
        .where((s) => s.uploadState != _UploadState.error && s.stage)
        .toList();
    final targetCount = math.min(enabledSlots.length, _maxBatch);
    final totalCost = targetCount * costPerPhoto;
    final canAffordAll = targetCount > 0 && (unlimited || remaining >= totalCost);
    final hasShortfall = !unlimited && targetCount > 0 && totalCost > remaining;
    final maxAffordable = unlimited ? _maxBatch : (remaining ~/ costPerPhoto);
    final skippedCount = _slots
        .where((s) => s.uploadState != _UploadState.error && !s.stage)
        .length;
    final canUpgrade = usage?.canUpgrade ?? false;
    final hasUpgradeAction =
        canUpgrade &&
        (widget.onUpgradeInline != null || widget.onUpgrade != null);
    final canCapToAffordable = maxAffordable > 0 && !needsMoreSeats;

    final selectedScopeCount = widget.preselectedIds?.length ?? 0;
    final unstagedScopeCount = widget.initialGroups
        .where((g) => !g.variants.any((v) => v.isStaged))
        .length;
    final allScopeCount = widget.initialGroups.length;
    final checkColor = dark ? kivilo.pillActiveFg : kivilo.ink;
    final photoWord = targetCount == 1 ? 'photo' : 'photos';
    final creditWord = totalCost == 1 ? 'credit' : 'credits';

    return PopScope<BatchComposerOutcome>(
      canPop: !_submitting && uploadingCount == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || _submitting) return;
        if (uploadingCount > 0) {
          unawaited(_confirmLeaveWhileUploading());
        }
      },
      child: Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(
        centerTitle: false,
        leading: IconButton(
          tooltip: t.cancel,
          icon: const Icon(Icons.close),
          onPressed: _submitting ? null : _confirmLeaveWhileUploading,
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Batch virtual staging',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              uploadingCount > 0
                  ? 'Uploading ${math.min(_uploadFinishedCount + 1, _slots.length)} of ${_slots.length}... pick styles now'
                  : 'Runs in background, safe to leave',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: text.bodySmall?.copyWith(
                color: kivilo.inkSecondary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          color: kivilo.canvas,
          border: Border(
            top: BorderSide(color: kivilo.hairline),
          ),
        ),
        child: KiviloActionFooter(
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(context).height * 0.56,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (hasShortfall) ...[
                    KiviloNotice(
                      tone: KiviloTone.warning,
                      child: needsMoreSeats
                          ? Text(
                              t.stagingBatchAddSeatsNote,
                              style: text.bodySmall?.copyWith(
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            )
                          : maxAffordable > 0
                          ? Text(
                              t.stagingBatchNeedsCredits(
                                totalCost,
                                remaining,
                              ),
                              style: text.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            )
                          : remaining <= 0
                          ? Text(
                              canUpgrade
                                  ? '0 credits left. Upgrade to stage these rooms, or keep the originals for free.'
                                  : '0 credits left for this cycle. Keep the originals for free or check Account.',
                              style: text.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            )
                          : Text(
                              t.stagingBatchNeedsPerPhoto(
                                costPerPhoto,
                                remaining,
                              ),
                              style: text.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                                fontFeatures: const [
                                  FontFeature.tabularFigures(),
                                ],
                              ),
                            ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (_autoSubmitArmed && uploadingCount > 0) ...[
                    KiviloNotice(
                      tone: KiviloTone.info,
                      child: Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 8,
                        children: [
                          Text(
                            'Queued. Starting automatically after $uploadingCount remaining ${uploadingCount == 1 ? 'upload' : 'uploads'}.',
                            style: const TextStyle(
                              fontFeatures: [FontFeature.tabularFigures()],
                            ),
                          ),
                          TextButton(
                            style: TextButton.styleFrom(
                              padding: EdgeInsets.zero,
                              minimumSize: const Size(0, 32),
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            onPressed: () =>
                                setState(() => _autoSubmitArmed = false),
                            child: const Text('Cancel auto-start'),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (!hasShortfall) ...[
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 4,
                      children: [
                        Text(
                          [
                            '$targetCount $photoWord, $totalCost $creditWord',
                            if (skippedCount > 0) '$skippedCount skipped',
                          ].join(', '),
                          style: text.titleSmall?.copyWith(
                            fontFeatures: const [FontFeature.tabularFigures()],
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          unlimited
                              ? 'Unlimited plan'
                              : '${math.max(0, remaining - totalCost)} left after',
                          style: text.bodySmall?.copyWith(
                            color: kivilo.inkSecondary,
                            fontFeatures: const [FontFeature.tabularFigures()],
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (hasShortfall && hasUpgradeAction)
                    FilledButton(
                      onPressed: _upgradingInline
                          ? null
                          : () => unawaited(_handleInlineUpgrade()),
                      child: Text(
                        _upgradingInline ? 'Checking plan...' : t.upgradeToPro,
                      ),
                    )
                  else
                    FilledButton.icon(
                      onPressed: (_submitting || !canAffordAll)
                          ? null
                          : _submitBatch,
                      icon: const Icon(Icons.bolt_outlined, size: 18),
                      label: Text(
                        _submitting
                            ? 'Queueing batch...'
                            : !canAffordAll
                            ? (targetCount == 0
                                  ? 'Select photos to stage'
                                  : t.stagingNotEnoughCredits)
                            : _autoSubmitArmed && uploadingCount > 0
                            ? 'Queued: stage $targetCount $photoWord'
                            : uploadingCount > 0
                            ? 'Upload & stage $targetCount $photoWord'
                            : unlimited
                            ? 'Stage $targetCount $photoWord'
                            : 'Stage $targetCount $photoWord ($totalCost $creditWord)',
                      ),
                    ),
                  if (hasShortfall && canCapToAffordable) ...[
                    const SizedBox(height: 8),
                    OutlinedButton(
                      onPressed: () => _capFirstN(maxAffordable),
                      child: Text(t.stagingBatchStageFirst(maxAffordable)),
                    ),
                  ],
                  if (_isDropMode) ...[
                    const SizedBox(height: 4),
                    Center(
                      child: TextButton(
                        style: TextButton.styleFrom(
                          backgroundColor: Colors.transparent,
                          foregroundColor: kivilo.inkSecondary,
                          minimumSize: const Size(44, 44),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        onPressed:
                            (_submitting ||
                                (_finishOriginalsWhenUploaded &&
                                    uploadingCount > 0))
                            ? null
                            : _keepOriginalsOnly,
                        child: Text(
                          _finishOriginalsWhenUploaded && uploadingCount > 0
                              ? 'Finishing upload, then keeping originals...'
                              : 'Keep originals only (free)',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
      body: KiviloContent(
        maxWidth: 840,
        child: ListView(
          padding: kiviloScreenPadding,
          children: [
            if (_isDropMode && uploadingCount > 0) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(99),
                child: LinearProgressIndicator(
                  value: (_uploadFinishedCount / _slots.length).clamp(
                    0.05,
                    1.0,
                  ),
                  minHeight: 4,
                  backgroundColor: kivilo.surfaceRaised,
                  color: kivilo.ctaBg,
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (failedUploadCount > 0) ...[
              KiviloNotice(
                tone: KiviloTone.warning,
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    Text(
                      '$failedUploadCount ${failedUploadCount == 1 ? 'photo' : 'photos'} failed to upload and will not be staged.',
                    ),
                    TextButton(
                      style: TextButton.styleFrom(
                        padding: EdgeInsets.zero,
                        minimumSize: const Size(0, 32),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: _retryFailedUploads,
                      child: const Text('Retry'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
            if (!_isDropMode) ...[
              Text('Photos to stage', style: text.titleSmall),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  if (selectedScopeCount > 0)
                    ChoiceChip(
                      label: Text('Selected ($selectedScopeCount)'),
                      selected: _scope == _ExistingScope.selected,
                      showCheckmark: true,
                      checkmarkColor: checkColor,
                      onSelected: (_) => setState(() {
                        _scope = _ExistingScope.selected;
                        _smartMode = false;
                        _rebuildExistingSlots();
                      }),
                    ),
                  if (unstagedScopeCount > 0)
                    ChoiceChip(
                      label: Text('Unstaged ($unstagedScopeCount)'),
                      selected: _scope == _ExistingScope.unstaged,
                      showCheckmark: true,
                      checkmarkColor: checkColor,
                      onSelected: (_) => setState(() {
                        _scope = _ExistingScope.unstaged;
                        _smartMode = true;
                        _rebuildExistingSlots();
                      }),
                    ),
                  ChoiceChip(
                    label: Text('All photos ($allScopeCount)'),
                    selected: _scope == _ExistingScope.all,
                    showCheckmark: true,
                    checkmarkColor: checkColor,
                    onSelected: (_) => setState(() {
                      _scope = _ExistingScope.all;
                      _smartMode = true;
                      _rebuildExistingSlots();
                    }),
                  ),
                ],
              ),
              const SizedBox(height: 14),
            ],
            Text('Room plan', style: text.titleSmall),
            const SizedBox(height: 6),
            KiviloSegmentedControl<bool>(
              value: _smartMode,
              options: const [
                KiviloSegmentOption(value: true, label: 'Smart defaults'),
                KiviloSegmentOption(value: false, label: 'Stage all'),
              ],
              onChanged: (value) {
                if (value != null) _toggleSmartMode(value);
              },
            ),
            const SizedBox(height: 4),
            Text(
              _smartMode
                  ? 'Interiors use your default style, balconies get Blue sky, kitchens & baths are skipped. Tap any photo below to change.'
                  : 'All active photos will be staged in your chosen style. Tap any photo below to skip or customize.',
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
            ),
            const SizedBox(height: 14),
            Text('Default style', style: text.titleSmall),
            const SizedBox(height: 6),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final style in marketingStagingStyles) ...[
                    _StylePillButton(
                      label: marketingStagingStyleLabel(
                        style,
                        country: widget.workspace.country,
                      ),
                      selected: _defaultStyle == style,
                      onTap: () => _applyDefaultStyle(style),
                    ),
                    const SizedBox(width: 8),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 14),
            Text('Photo quality', style: text.titleSmall),
            const SizedBox(height: 6),
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: MarketingQualityOptionCard(
                      title: t.stagingQualityStandardTitle,
                      subtitle: t.stagingQualityStandardSubtitle,
                      selected: effectiveQuality == 'STANDARD' && canStandard,
                      enabled: canStandard,
                      onTap: () {
                        HapticFeedback.selectionClick();
                        setState(() {
                          _quality = 'STANDARD';
                          _disarmIfUnaffordable();
                        });
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: MarketingQualityOptionCard(
                      title: t.stagingQualityHdTitle,
                      subtitle: canHd
                          ? t.stagingQualityHdSubtitle
                          : t.stagingQualityHdNeedsCredits,
                      selected: effectiveQuality == 'STUDIO_HD' && canHd,
                      enabled: canHd,
                      onTap: () {
                        HapticFeedback.selectionClick();
                        setState(() {
                          _quality = 'STUDIO_HD';
                          _disarmIfUnaffordable();
                        });
                      },
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Photos in this batch (${_slots.length})',
              style: text.titleSmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 8),
            LayoutBuilder(
              builder: (context, constraints) {
                final cols = constraints.maxWidth >= 600
                    ? 4
                    : constraints.maxWidth >= 340
                    ? 3
                    : 2;
                return GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: cols,
                    crossAxisSpacing: 8,
                    mainAxisSpacing: 8,
                    childAspectRatio: 0.78,
                  ),
                  itemCount: _slots.length,
                  itemBuilder: (context, index) {
                    final slot = _slots[index];
                    return _ComposerTile(
                      slot: slot,
                      country: widget.workspace.country,
                      imageFor: widget.imageFor,
                      onTap: () => _openSlotEditor(slot),
                    );
                  },
                );
              },
            ),
            const SizedBox(height: 12),
            Text(
              widget.workspace.country == 'MY'
                  ? 'A "Virtually staged" label is added automatically for listing transparency.'
                  : t.marketingStagedDisclosure,
              style: text.bodySmall?.copyWith(color: kivilo.inkSecondary),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
      ),
    );
  }
}

class _StylePillButton extends StatelessWidget {
  const _StylePillButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: selected ? kivilo.roseBlush : kivilo.surface,
      shape: StadiumBorder(
        side: selected
            ? BorderSide(color: kivilo.accent, width: 1.5)
            : BorderSide.none,
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Text(
            label,
            style: text.labelLarge?.copyWith(
              color: selected ? kivilo.accent : kivilo.ink,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }
}

class _StyleOptionTile extends StatelessWidget {
  const _StyleOptionTile({
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    return Material(
      color: selected ? kivilo.roseBlush : kivilo.surfaceRaised,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: selected
            ? BorderSide(color: kivilo.accent, width: 1.5)
            : BorderSide.none,
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: text.titleSmall?.copyWith(
                        color: selected ? kivilo.accent : kivilo.ink,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: text.bodySmall?.copyWith(
                        color: kivilo.inkSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(
                selected ? Icons.check_circle : Icons.circle_outlined,
                color: selected ? kivilo.accent : kivilo.inkSubtle,
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ComposerTile extends StatelessWidget {
  const _ComposerTile({
    required this.slot,
    required this.imageFor,
    required this.onTap,
    this.country = 'SG',
  });

  final _ComposerSlot slot;
  final String country;
  final ImageProvider Function(String url) imageFor;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final isError = slot.uploadState == _UploadState.error;
    final isUploading = slot.uploadState == _UploadState.uploading;
    final isStage = !isError && slot.stage;

    ImageProvider? provider;
    if (slot.asset != null) {
      provider = imageFor(slot.asset!.posterUrl ?? slot.asset!.url);
    } else if (slot.previewBytes != null) {
      provider = ResizeImage.resizeIfNeeded(
        240,
        null,
        MemoryImage(slot.previewBytes!),
      );
    } else if (slot.file != null &&
        !kIsWeb &&
        slot.file!.path.isNotEmpty &&
        File(slot.file!.path).existsSync()) {
      provider = ResizeImage.resizeIfNeeded(
        240,
        null,
        FileImage(File(slot.file!.path)),
      );
    }

    return Opacity(
      opacity: isError || !isStage ? 0.62 : 1.0,
      child: Card(
        clipBehavior: Clip.antiAlias,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: isError
              ? BorderSide(color: kivilo.amber, width: 1.4)
              : isStage
              ? BorderSide(color: kivilo.accent, width: 1.4)
              : BorderSide.none,
        ),
        child: InkWell(
          onTap: isError ? null : onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    if (provider != null)
                      Image(
                        image: ResizeImage.resizeIfNeeded(240, null, provider),
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => Container(
                          color: kivilo.surfaceRaised,
                          alignment: Alignment.center,
                          child: Icon(
                            Icons.photo_outlined,
                            color: kivilo.inkSubtle,
                          ),
                        ),
                      )
                    else
                      Container(
                        color: kivilo.surfaceRaised,
                        alignment: Alignment.center,
                        child: Icon(
                          Icons.photo_outlined,
                          color: kivilo.inkSubtle,
                        ),
                      ),
                    Positioned(
                      top: 6,
                      right: 6,
                      child: Container(
                        width: 22,
                        height: 22,
                        decoration: BoxDecoration(
                          color: isError
                              ? kivilo.amber
                              : isStage
                              ? Colors.white
                              : Colors.black.withValues(alpha: 0.55),
                          shape: BoxShape.circle,
                        ),
                        alignment: Alignment.center,
                        child: Icon(
                          isError
                              ? Icons.warning_amber_outlined
                              : isStage
                              ? Icons.check_circle
                              : Icons.circle_outlined,
                          size: 20,
                          color: isError
                              ? Colors.white
                              : isStage
                              ? kivilo.accent
                              : Colors.white,
                        ),
                      ),
                    ),
                    if (isUploading)
                      Positioned(
                        left: 6,
                        bottom: 6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.78),
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: const Text(
                            'Uploading...',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              Container(
                color: kivilo.surface,
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      slot.roomLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      isError
                          ? 'Failed'
                          : isStage
                          ? shortMarketingStyleLabel(slot.style, country: country)
                          : (slot.reason ?? 'Skipped'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: isStage ? kivilo.accent : kivilo.inkSecondary,
                        fontWeight: FontWeight.w600,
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
    );
  }
}
