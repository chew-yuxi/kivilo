import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import 'billing_screen.dart';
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
    this.billing,
    this.onBatchQueued,
    this.onRefreshWorkspace,
  });

  final String propertyId;
  final MarketingWorkspace workspace;
  final List<StudioPhotoGroup> stagedGroups;
  final Api api;
  final ImageProvider Function(String url) imageFor;
  final StoreBilling? billing;
  final Future<void> Function()? onBatchQueued;
  final Future<MarketingWorkspace?> Function()? onRefreshWorkspace;

  @override
  State<BatchStagingReviewScreen> createState() =>
      _BatchStagingReviewScreenState();
}

class _BatchStagingReviewScreenState extends State<BatchStagingReviewScreen> {
  late MarketingWorkspace _workspace = widget.workspace;
  late List<StudioPhotoGroup> _stagedGroups = List.of(widget.stagedGroups);
  int _index = 0;
  double _split = 0.5;
  final Set<String> _excludedOriginalIds = <String>{};
  final Set<String> _restagingOriginalIds = <String>{};
  final Set<String> _restageSubmittingOriginalIds = <String>{};
  final Map<String, String> _restagingJobIds = <String, String>{};
  Timer? _pollTimer;
  bool _polling = false;
  int _consecutivePollFailures = 0;
  bool _upsellDismissed = false;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

  StudioPhotoGroup get _current => _stagedGroups[_index];

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  void _syncPollTimer() {
    if (_restagingOriginalIds.isNotEmpty && _pollTimer == null) {
      _pollTimer = Timer.periodic(
        const Duration(seconds: 2),
        (_) => unawaited(_pollRestaging()),
      );
    } else if (_restagingOriginalIds.isEmpty && _pollTimer != null) {
      _pollTimer?.cancel();
      _pollTimer = null;
    }
  }

  Future<void> _pollRestaging() async {
    if (!mounted || _polling || _restagingOriginalIds.isEmpty) return;
    _polling = true;
    try {
      final fresh = widget.onRefreshWorkspace != null
          ? await widget.onRefreshWorkspace!()
          : await widget.api.marketingAssets(widget.propertyId);
      if (!mounted) return;
      if (fresh == null) {
        _consecutivePollFailures += 1;
        if (_consecutivePollFailures >= 6) {
          setState(() {
            _restagingOriginalIds.clear();
            _restagingJobIds.clear();
          });
          _syncPollTimer();
        }
        return;
      }
      _consecutivePollFailures = 0;
      _applyWorkspace(fresh);
    } catch (_) {
      _consecutivePollFailures += 1;
      if (mounted && _consecutivePollFailures >= 6) {
        setState(() {
          _restagingOriginalIds.clear();
          _restagingJobIds.clear();
        });
        _syncPollTimer();
      }
    } finally {
      _polling = false;
    }
  }

  void _applyWorkspace(MarketingWorkspace fresh) {
    final allGroups = buildStudioPhotoGroups(fresh.assets);
    final byOriginalId = <String, StudioPhotoGroup>{
      for (final group in allGroups) group.original.id: group,
    };
    final nextGroups = <StudioPhotoGroup>[
      for (final existing in _stagedGroups)
        if ((byOriginalId[existing.original.id] ?? existing)
            .variants
            .any((v) => v.isStaged))
          byOriginalId[existing.original.id] ?? existing,
    ];
    final failedMessages = <String>[];
    final doneOriginals = <String>[];
    for (final originalId in _restagingOriginalIds) {
      if (_restageSubmittingOriginalIds.contains(originalId)) {
        continue;
      }
      final trackedJobId = _restagingJobIds[originalId];
      MarketingStagingJob? match;
      if (trackedJobId != null) {
        for (final job in fresh.stagingJobs) {
          if (job.id == trackedJobId) {
            match = job;
            break;
          }
        }
      }
      if (match == null) {
        MarketingStagingJob? activeMatch;
        MarketingStagingJob? latestMatch;
        for (final job in fresh.stagingJobs) {
          if (job.sourceAssetId != originalId) continue;
          latestMatch ??= job;
          if (job.isActive) {
            activeMatch ??= job;
          }
        }
        match = activeMatch ?? latestMatch;
      }
      if (match == null || !match.isActive) {
        doneOriginals.add(originalId);
        if (match != null && match.isFailed) {
          failedMessages.add(
            match.errorMessage ?? 'Virtual staging could not finish.',
          );
        }
      }
    }

    setState(() {
      _workspace = fresh;
      if (nextGroups.isNotEmpty) {
        final previousId = _current.original.id;
        _stagedGroups = nextGroups;
        final nextIdx = _stagedGroups.indexWhere(
          (g) => g.original.id == previousId,
        );
        _index = nextIdx >= 0
            ? nextIdx
            : _index.clamp(0, _stagedGroups.length - 1);
      }
      for (final id in doneOriginals) {
        _restagingOriginalIds.remove(id);
        _restagingJobIds.remove(id);
      }
    });
    _syncPollTimer();

    if (failedMessages.isNotEmpty && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(failedMessages.first)),
      );
    }
  }

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(api: widget.api, billing: billing),
      ),
    );
    if (!mounted) return;
    try {
      final fresh = widget.onRefreshWorkspace != null
          ? await widget.onRefreshWorkspace!()
          : await widget.api.marketingAssets(widget.propertyId);
      if (mounted && fresh != null) {
        _applyWorkspace(fresh);
      }
    } catch (_) {
      // Keep existing workspace if refresh fails after returning from billing.
    }
  }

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
                    (_workspace.stagingUsage == null ||
                        _workspace.stagingUsage!.unlimited ||
                        _workspace.stagingUsage!.remaining >= 2)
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
                                    marketingStagingStyleLabel(
                                      style,
                                      country: _workspace.country,
                                    ),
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

    setState(() {
      _restageSubmittingOriginalIds.add(original.id);
      _restagingOriginalIds.add(original.id);
      _restagingJobIds.remove(original.id);
      _consecutivePollFailures = 0;
    });
    try {
      final quality = currentStaged.qualityTier == 'STUDIO_HD' &&
              (_workspace.stagingUsage == null ||
                  _workspace.stagingUsage!.unlimited ||
                  _workspace.stagingUsage!.remaining >= 2)
          ? 'STUDIO_HD'
          : 'STANDARD';
      final batch = await widget.api.stageMarketingBatch(
        widget.propertyId,
        items: [BatchStagingItem(assetId: original.id, style: picked)],
        quality: quality,
      );
      if (!mounted) return;
      setState(() {
        _restageSubmittingOriginalIds.remove(original.id);
        _restagingOriginalIds.add(original.id);
        for (final job in batch.jobs) {
          if (job.sourceAssetId == original.id) {
            _restagingJobIds[original.id] = job.id;
          }
        }
        final newJobIds = {for (final job in batch.jobs) job.id};
        _workspace = MarketingWorkspace(
          propertyId: _workspace.propertyId,
          propertyAddress: _workspace.propertyAddress,
          country: _workspace.country,
          stagingEnabled: _workspace.stagingEnabled,
          stagingUsage: batch.stagingUsage ?? _workspace.stagingUsage,
          assets: _workspace.assets,
          stagingJobs: [
            ...batch.jobs,
            ..._workspace.stagingJobs.where((j) => !newJobIds.contains(j.id)),
          ],
          branding: _workspace.branding,
          listingType: _workspace.listingType,
          listingAskingPrice: _workspace.listingAskingPrice,
          hasListingDescription: _workspace.hasListingDescription,
        );
      });
      if (widget.onBatchQueued != null) {
        unawaited(widget.onBatchQueued!());
      }
      if (batch.jobs.any((j) => j.isActive)) {
        _syncPollTimer();
      } else {
        unawaited(_pollRestaging());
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
        setState(() {
          _restageSubmittingOriginalIds.remove(original.id);
          _restagingOriginalIds.remove(original.id);
          _restagingJobIds.remove(original.id);
        });
        _syncPollTimer();
        final is403 = err is ApiFailure && err.statusCode == 403;
        final usage = _workspace.stagingUsage;
        final canUpgrade = usage == null || usage.canUpgrade;
        final billing =
            widget.billing ?? AppleBilling.current ?? PlayBilling.current;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(plainError(err)),
            action: is403 && canUpgrade && billing != null
                ? SnackBarAction(
                    label: t.upgradeShort,
                    onPressed: () => unawaited(_openUpgrade()),
                  )
                : null,
          ),
        );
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
    final includedGroups = _stagedGroups
        .where((g) => !_excludedOriginalIds.contains(g.original.id))
        .toList();
    final includedCount = includedGroups.length;
    final photoWord = includedCount == 1 ? 'photo' : 'photos';
    final styleLabel = marketingStagingStyleLabel(
      staged.stagingStyle ?? 'MODERN_CONDO',
      country: _workspace.country,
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
              '${_index + 1} of ${_stagedGroups.length}, ${original.roomLabel}',
              style: text.bodySmall?.copyWith(
                color: Colors.white70,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ],
        ),
        actions: [
          if (_stagedGroups.length > 1) ...[
            IconButton(
              tooltip: 'Previous staged',
              constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
              icon: const RotatedBox(
                quarterTurns: 2,
                child: Icon(Icons.chevron_right, color: Colors.white),
              ),
              onPressed: () => setState(() {
                _index =
                    (_index - 1 + _stagedGroups.length) %
                    _stagedGroups.length;
              }),
            ),
            IconButton(
              tooltip: 'Next staged',
              constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
              icon: const Icon(Icons.chevron_right, color: Colors.white),
              onPressed: () => setState(() {
                _index = (_index + 1) % _stagedGroups.length;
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
            child: KiviloButtonRow(
              spacing: 10,
              children: [
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 12,
                    ),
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
                  label: Text(
                    isIncluded ? 'Included' : 'Excluded',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 12,
                    ),
                    side: const BorderSide(color: Colors.white38),
                    backgroundColor: Colors.white.withValues(alpha: 0.06),
                  ),
                  onPressed: isRestaging ? null : _regenerateCurrent,
                  icon: const Icon(Icons.refresh, size: 18),
                  label: Text(
                    isRestaging ? 'Staging...' : 'Regenerate',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
          if (!_upsellDismissed &&
              _billing != null &&
              (_workspace.stagingUsage?.canUpgrade ?? false))
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
              child: Container(
                padding: const EdgeInsets.fromLTRB(12, 2, 2, 2),
                decoration: BoxDecoration(
                  color: const Color(0xFF151822),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: KiviloColors.darkRose.withValues(alpha: 0.35),
                  ),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        t.upgradeProStagingBanner,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          height: 1.25,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(0, 34),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                        textStyle: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      onPressed: _openUpgrade,
                      child: Text(t.upgradeShort),
                    ),
                    IconButton(
                      tooltip: t.dismissLabel,
                      constraints: const BoxConstraints(
                        minWidth: 44,
                        minHeight: 44,
                      ),
                      padding: EdgeInsets.zero,
                      icon: const Icon(
                        Icons.close,
                        size: 18,
                        color: Colors.white70,
                      ),
                      onPressed: () => setState(() => _upsellDismissed = true),
                    ),
                  ],
                ),
              ),
            ),
          if (_stagedGroups.length > 1)
            SizedBox(
              height: 76,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 8,
                ),
                itemCount: _stagedGroups.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (context, idx) {
                  final item = _stagedGroups[idx];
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
                                    fontSize: 11,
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
