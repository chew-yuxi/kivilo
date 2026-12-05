import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import 'marketing_photos_screen.dart';
import 'photo_studio_editor_screen.dart';

class BatchStagingReviewScreen extends StatefulWidget {
  const BatchStagingReviewScreen({
    super.key,
    required this.propertyId,
    required this.workspace,
    required this.stagedGroups,
    required this.api,
    required this.imageFor,
    this.onBatchQueued,
  });

  final String propertyId;
  final MarketingWorkspace workspace;
  final List<StudioPhotoGroup> stagedGroups;
  final Api api;
  final ImageProvider Function(String url) imageFor;
  final Future<void> Function()? onBatchQueued;

  @override
  State<BatchStagingReviewScreen> createState() =>
      _BatchStagingReviewScreenState();
}

class _BatchStagingReviewScreenState extends State<BatchStagingReviewScreen> {
  int _index = 0;
  double _split = 0.5;
  final Set<String> _excludedOriginalIds = <String>{};
  final Set<String> _restagingOriginalIds = <String>{};

  StudioPhotoGroup get _current => widget.stagedGroups[_index];

  MarketingAsset _latestStagedFor(StudioPhotoGroup group) =>
      group.variants.lastWhere(
        (v) => v.isStaged,
        orElse: () => group.heroAsset,
      );

  Future<void> _regenerateCurrent() async {
    final group = _current;
    final original = group.original;
    if (_restagingOriginalIds.contains(original.id)) return;
    final currentStaged = _latestStagedFor(group);
    final initialStyle =
        currentStaged.stagingStyle ?? marketingStagingStyles.first;
    final picked = await showKiviloDrawer<String>(
      context: context,
      builder: (sheetContext) {
        var chosen = initialStyle;
        return StatefulBuilder(
          builder: (sheetContext, setSheetState) {
            final kivilo = sheetContext.kivilo;
            final text = Theme.of(sheetContext).textTheme;
            final quality = currentStaged.qualityTier == 'STUDIO_HD' &&
                    (widget.workspace.stagingUsage == null ||
                        widget.workspace.stagingUsage!.unlimited ||
                        widget.workspace.stagingUsage!.remaining >= 2)
                ? 'STUDIO_HD'
                : 'STANDARD';
            final cost = marketingQualityCreditCost(quality);
            final creditWord = cost == 1 ? 'credit' : 'credits';
            return KiviloDrawer(
              title: Text('Regenerate ${original.roomLabel}'),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (final style in marketingStagingStyles)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Material(
                        color: chosen == style
                            ? kivilo.roseBlush
                            : kivilo.surfaceRaised,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(
                            color: chosen == style
                                ? kivilo.accent
                                : kivilo.hairline,
                            width: chosen == style ? 1.5 : 1,
                          ),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: () => setSheetState(() => chosen = style),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 10,
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    marketingStagingStyleLabel(style),
                                    style: text.titleSmall?.copyWith(
                                      color: chosen == style
                                          ? kivilo.accent
                                          : kivilo.ink,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                Icon(
                                  chosen == style
                                      ? Icons.check_circle
                                      : Icons.circle_outlined,
                                  color: chosen == style
                                      ? kivilo.accent
                                      : kivilo.inkSubtle,
                                  size: 20,
                                ),
                              ],
                            ),
                          ),
                        ),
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
                  onPressed: () => Navigator.pop(sheetContext, chosen),
                  child: Text('Regenerate ($cost $creditWord)'),
                ),
              ],
            );
          },
        );
      },
    );
    if (picked == null || !mounted) return;

    setState(() => _restagingOriginalIds.add(original.id));
    try {
      final quality = currentStaged.qualityTier == 'STUDIO_HD' &&
              (widget.workspace.stagingUsage == null ||
                  widget.workspace.stagingUsage!.unlimited ||
                  widget.workspace.stagingUsage!.remaining >= 2)
          ? 'STUDIO_HD'
          : 'STANDARD';
      await widget.api.stageMarketingBatch(
        widget.propertyId,
        items: [BatchStagingItem(assetId: original.id, style: picked)],
        quality: quality,
      );
      if (widget.onBatchQueued != null) {
        unawaited(widget.onBatchQueued!());
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Re-staging ${original.roomLabel} in background.',
          ),
        ),
      );
    } catch (err) {
      if (mounted) {
        setState(() => _restagingOriginalIds.remove(original.id));
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(plainError(err))));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final group = _current;
    final original = group.original;
    final staged = _latestStagedFor(group);
    final isIncluded = !_excludedOriginalIds.contains(original.id);
    final isRestaging = _restagingOriginalIds.contains(original.id);
    final includedGroups = widget.stagedGroups
        .where((g) => !_excludedOriginalIds.contains(g.original.id))
        .toList();
    final includedCount = includedGroups.length;
    final photoWord = includedCount == 1 ? 'photo' : 'photos';
    final styleLabel = marketingStagingStyleLabel(
      staged.stagingStyle ?? 'MODERN_CONDO',
    );

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        leading: IconButton(
          tooltip: t.cancel,
          icon: const Icon(Icons.close, color: Colors.white),
          onPressed: () => Navigator.pop(context),
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Review staged',
              style: TextStyle(color: Colors.white),
            ),
            Text(
              '${_index + 1} of ${widget.stagedGroups.length}, ${original.roomLabel}',
              style: text.bodySmall?.copyWith(
                color: Colors.white70,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        actions: [
          if (widget.stagedGroups.length > 1) ...[
            IconButton(
              tooltip: 'Previous staged',
              constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
              icon: const RotatedBox(
                quarterTurns: 2,
                child: Icon(Icons.chevron_right, color: Colors.white),
              ),
              onPressed: () => setState(() {
                _index =
                    (_index - 1 + widget.stagedGroups.length) %
                    widget.stagedGroups.length;
              }),
            ),
            IconButton(
              tooltip: 'Next staged',
              constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
              icon: const Icon(Icons.chevron_right, color: Colors.white),
              onPressed: () => setState(() {
                _index = (_index + 1) % widget.stagedGroups.length;
              }),
            ),
          ],
        ],
      ),
      bottomNavigationBar: Material(
        color: const Color(0xFF0D0F14),
        child: KiviloActionFooter(
          child: FilledButton.icon(
            onPressed: includedCount == 0
                ? null
                : () => Navigator.pop(context, includedGroups),
            icon: const Icon(Icons.photo_outlined, size: 18),
            label: Text('Save $includedCount staged $photoWord'),
          ),
        ),
      ),
      body: Column(
        children: [
          Expanded(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
              child: Center(
                child: BeforeAfterComparisonViewer(
                  beforeImage: widget.imageFor(original.url),
                  afterImage: widget.imageFor(staged.url),
                  beforeLabel: 'Original',
                  afterLabel: styleLabel,
                  split: _split,
                  aspectRatio: aspectRatioForAsset(staged, fallback: original),
                  onSplitChanged: (value) => setState(() => _split = value),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: Wrap(
              spacing: 10,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: BorderSide(
                      color: isIncluded ? kivilo.green : Colors.white38,
                      width: isIncluded ? 1.5 : 1,
                    ),
                    backgroundColor: isIncluded
                        ? kivilo.green.withValues(alpha: 0.16)
                        : Colors.white.withValues(alpha: 0.06),
                  ),
                  onPressed: () {
                    HapticFeedback.selectionClick();
                    setState(() {
                      if (isIncluded) {
                        _excludedOriginalIds.add(original.id);
                      } else {
                        _excludedOriginalIds.remove(original.id);
                      }
                    });
                  },
                  icon: Icon(
                    isIncluded ? Icons.check_circle : Icons.circle_outlined,
                    size: 18,
                    color: isIncluded ? kivilo.green : Colors.white70,
                  ),
                  label: Text(isIncluded ? 'Included' : 'Excluded'),
                ),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: const BorderSide(color: Colors.white38),
                    backgroundColor: Colors.white.withValues(alpha: 0.06),
                  ),
                  onPressed: isRestaging ? null : _regenerateCurrent,
                  icon: const Icon(Icons.refresh, size: 18),
                  label: Text(isRestaging ? 'Staging...' : 'Regenerate'),
                ),
              ],
            ),
          ),
          if (widget.stagedGroups.length > 1)
            SizedBox(
              height: 76,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 8,
                ),
                itemCount: widget.stagedGroups.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (context, idx) {
                  final item = widget.stagedGroups[idx];
                  final itemStaged = _latestStagedFor(item);
                  final active = idx == _index;
                  final excluded = _excludedOriginalIds.contains(
                    item.original.id,
                  );
                  final restaging = _restagingOriginalIds.contains(
                    item.original.id,
                  );
                  return GestureDetector(
                    onTap: () => setState(() => _index = idx),
                    child: Opacity(
                      opacity: excluded ? 0.42 : 1.0,
                      child: Container(
                        width: 72,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: active
                                ? KiviloColors.darkRose
                                : Colors.white24,
                            width: active ? 2 : 1,
                          ),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Image(
                              image: ResizeImage.resizeIfNeeded(
                                180,
                                null,
                                widget.imageFor(
                                  itemStaged.posterUrl ?? itemStaged.url,
                                ),
                              ),
                              fit: BoxFit.cover,
                            ),
                            if (restaging)
                              Container(
                                color: Colors.black.withValues(alpha: 0.65),
                                alignment: Alignment.center,
                                child: const Text(
                                  'Staging',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 9,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              )
                            else
                              Positioned(
                                right: 3,
                                bottom: 3,
                                child: Icon(
                                  excluded
                                      ? Icons.circle_outlined
                                      : Icons.check_circle,
                                  size: 14,
                                  color: excluded
                                      ? Colors.white70
                                      : kivilo.green,
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}
