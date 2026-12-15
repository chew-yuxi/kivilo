import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/watermark_exporter.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_theme.dart';
import 'billing_screen.dart';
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

const marketingStyleDescriptions = <String, String>{
  'MODERN_CONDO':
      'Contemporary warm neutral furniture, timber accents & greenery',
  'JAPANDI': 'Calm light oak, linen seating & uncluttered zen balance',
  'LUXURY_GCB': 'Tailored designer furniture, marble, walnut & brass accents',
  'MINIMALIST': 'Pared-back geometric lines & generous open floor space',
  'DECLUTTER_ONLY':
      'Removes boxes, cables & loose items without adding furniture',
  'DAY_TO_DUSK':
      'Best for balconies & exteriors. Crisp blue sky or golden-hour twilight glow.',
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
    this.billing,
    this.agentName,
    this.photoSaver,
    this.photoSharer,
    this.watermarkComposer,
    this.initialHint,
    this.initialDetection,
    this.initialDetections = const {},
    this.extraRoomPresets = const [],
  });

  final String propertyId;
  final MarketingWorkspace workspace;
  final List<StudioPhotoGroup> groups;
  final int initialIndex;
  final Api api;
  final StoreBilling? billing;
  final ImageProvider Function(String url) imageFor;
  final Future<Uint8List> Function(String url) bytesFor;
  final Future<MarketingWorkspace?> Function() onWorkspaceChanged;
  final String? agentName;
  final PhotoLibrarySaver? photoSaver;
  final PhotoSharer? photoSharer;
  final WatermarkComposer? watermarkComposer;
  final String? initialHint;
  final RoomDetection? initialDetection;
  final Map<String, RoomDetection> initialDetections;
  final List<String> extraRoomPresets;

  @override
  State<PhotoStudioEditorScreen> createState() =>
      _PhotoStudioEditorScreenState();
}

class _PhotoStudioEditorScreenState extends State<PhotoStudioEditorScreen>
    with WidgetsBindingObserver {
  static const _darkBg = Color(0xFF0E0F12);
  static const _darkSurface = Color(0xFF1A1D24);
  static const _darkBorder = Color(0xFF2B303B);

  late MarketingWorkspace _workspace = widget.workspace;
  late List<StudioPhotoGroup> _groups = List.of(widget.groups);
  late int _index = widget.initialIndex.clamp(0, widget.groups.length - 1);
  late String _selectedAssetId;
  late String? _hint = widget.initialHint;

  final TransformationController _transformController =
      TransformationController();
  bool _isZoomed = false;
  bool _compareMode = true;
  bool _holdingOriginal = false;
  double _split = 0.5;
  String? _busyMessage;
  String _stagingStyle = marketingStagingStyles.first;
  String _stagingQuality = 'STANDARD';
  final Map<String, MarketingStagingJob> _trackedJobs = {};
  Timer? _pollTimer;
  bool _pollingNow = false;
  int _consecutivePollFailures = 0;
  final Set<Timer> _precacheTimers = <Timer>{};
  final Map<String, RoomDetection> _roomDetections = {};
  final Map<String, Future<RoomDetection?>> _detectFutures = {};
  bool _upsellDismissed = false;

  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;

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
    WidgetsBinding.instance.addObserver(this);
    _selectedAssetId = _currentGroup.heroAsset.id;
    _roomDetections.addAll(widget.initialDetections);
    for (final group in _groups) {
      final det = group.original.roomDetection;
      if (det != null) {
        _roomDetections.putIfAbsent(group.original.id, () => det);
      }
    }
    if (widget.initialDetection != null) {
      _roomDetections[_currentGroup.original.id] = widget.initialDetection!;
    }
    _transformController.addListener(_onTransformChanged);
    for (final job in _workspace.stagingJobs) {
      _trackedJobs[job.id] = job;
    }
    _syncPollTimer();
    unawaited(_prefetchDetection(_currentGroup.original));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    for (final timer in _precacheTimers) {
      timer.cancel();
    }
    _precacheTimers.clear();
    _transformController.removeListener(_onTransformChanged);
    _transformController.dispose();
    super.dispose();
  }

  MarketingStagingJob? _activeJobForOriginal(String originalId) {
    for (final job in _trackedJobs.values) {
      if (job.sourceAssetId == originalId && job.isActive) return job;
    }
    return null;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      _pollTimer?.cancel();
      _pollTimer = null;
      return;
    }
    if (state == AppLifecycleState.resumed && mounted) {
      _consecutivePollFailures = 0;
      _syncPollTimer();
      if (_trackedJobs.values.any((job) => job.isActive)) {
        unawaited(_pollWorkspace());
      }
    }
  }

  void _syncPollTimer({bool pollFailed = false}) {
    if (pollFailed) {
      _consecutivePollFailures += 1;
      if (_consecutivePollFailures >= 8 && _pollTimer != null) {
        _pollTimer?.cancel();
        _pollTimer = null;
      }
      return;
    }
    _consecutivePollFailures = 0;
    final hasActive = _trackedJobs.values.any((job) => job.isActive);
    if (hasActive && _pollTimer == null) {
      _pollTimer = Timer.periodic(
        const Duration(milliseconds: 2500),
        (_) => unawaited(_pollWorkspace()),
      );
    } else if (!hasActive && _pollTimer != null) {
      _pollTimer?.cancel();
      _pollTimer = null;
    }
  }

  Future<void> _pollWorkspace() async {
    if (!mounted || _pollingNow) return;
    _pollingNow = true;
    try {
      await _syncWorkspace(fromPoll: true);
    } finally {
      _pollingNow = false;
    }
  }

  void _onTransformChanged() {
    final zoomed = _transformController.value.getMaxScaleOnAxis() > 1.05;
    if (zoomed != _isZoomed && mounted) {
      setState(() => _isZoomed = zoomed);
    }
  }

  void _resetZoom() {
    _isZoomed = false;
    if (_transformController.value != Matrix4.identity()) {
      _transformController.value = Matrix4.identity();
    }
  }

  Future<RoomDetection?> _prefetchDetection(MarketingAsset original) {
    final existing =
        _roomDetections[original.id] ??
        widget.initialDetections[original.id] ??
        original.roomDetection;
    if (existing != null) {
      _roomDetections[original.id] = existing;
      return Future.value(existing);
    }
    final inFlight = _detectFutures[original.id];
    if (inFlight != null) return inFlight;

    final future = () async {
      try {
        final fresh = await widget.api.detectMarketingRoom(
          widget.propertyId,
          original.id,
        );
        if (mounted) {
          setState(() => _roomDetections[original.id] = fresh);
        } else {
          _roomDetections[original.id] = fresh;
        }
        return fresh;
      } catch (_) {
        return null;
      } finally {
        _detectFutures.remove(original.id);
      }
    }();
    _detectFutures[original.id] = future;
    return future;
  }

  void _goToIndex(int next) {
    if (next < 0 || next >= _groups.length) return;
    HapticFeedback.selectionClick();
    _resetZoom();
    setState(() {
      _index = next;
      _selectedAssetId = _groups[next].heroAsset.id;
      _split = 0.5;
      _compareMode = true;
      _holdingOriginal = false;
      _hint = null;
    });
    unawaited(_prefetchDetection(_groups[next].original));
  }

  Future<void> _syncWorkspace({
    String? preferAssetId,
    bool fromPoll = false,
  }) async {
    final fresh = await widget.onWorkspaceChanged();
    if (!mounted) return;
    if (fresh == null) {
      if (fromPoll) {
        _syncPollTimer(pollFailed: true);
      }
      return;
    }
    final nextGroups = buildStudioPhotoGroups(fresh.assets);
    if (nextGroups.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    String? newlyCompletedAssetId;
    MarketingStagingJob? newlyFailedJob;
    final liveJobIds = <String>{};
    for (final job in fresh.stagingJobs) {
      liveJobIds.add(job.id);
      final previous = _trackedJobs[job.id];
      if (previous != null && previous.isActive) {
        if (job.isCompleted &&
            job.resultAssetId != null &&
            job.sourceAssetId == _currentGroup.original.id) {
          newlyCompletedAssetId = job.resultAssetId;
        } else if (job.isFailed) {
          newlyFailedJob = job;
        }
      }
      _trackedJobs[job.id] = job;
    }
    _trackedJobs.removeWhere((id, _) => !liveJobIds.contains(id));

    final currentOriginalId = _currentGroup.original.id;
    final matchedIndex = nextGroups.indexWhere(
      (g) => g.original.id == currentOriginalId,
    );
    final preferredId = preferAssetId ?? newlyCompletedAssetId;
    setState(() {
      _workspace = fresh;
      _groups = nextGroups;
      _index = matchedIndex >= 0
          ? matchedIndex
          : _index.clamp(0, nextGroups.length - 1);
      _holdingOriginal = false;
      if (preferredId != null &&
          _groups[_index].allLooks.any((a) => a.id == preferredId)) {
        _selectedAssetId = preferredId;
        _compareMode = true;
        _split = 0.5;
      } else if (!_groups[_index].allLooks.any(
        (a) => a.id == _selectedAssetId,
      )) {
        _selectedAssetId = _groups[_index].heroAsset.id;
      }
    });
    _syncPollTimer();
    if (newlyCompletedAssetId != null) {
      final target = _groups[_index].allLooks
          .where((a) => a.id == newlyCompletedAssetId)
          .firstOrNull;
      if (target != null) unawaited(_precacheAsset(target));
    } else if (newlyFailedJob != null && mounted) {
      final failedJob = newlyFailedJob;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            failedJob.errorMessage ??
                'Virtual staging could not finish. Credit refunded.',
          ),
          action: SnackBarAction(
            label: t.retry,
            onPressed: () {
              final targetGroup = _groups
                  .where((g) => g.original.id == failedJob.sourceAssetId)
                  .firstOrNull;
              if (targetGroup != null) {
                unawaited(
                  _runStage(
                    targetGroup.original,
                    failedJob.style,
                    failedJob.qualityTier,
                  ),
                );
              }
            },
          ),
        ),
      );
    }
  }

  Future<void> _precacheAsset(MarketingAsset asset) async {
    if (!mounted) return;
    Timer? timeoutTimer;
    try {
      final completer = Completer<void>();
      timeoutTimer = Timer(const Duration(seconds: 12), () {
        if (!completer.isCompleted) completer.complete();
      });
      _precacheTimers.add(timeoutTimer);
      unawaited(
        Future.wait([
          precacheImage(widget.imageFor(asset.url), context),
          if (asset.posterUrl != null && asset.posterUrl != asset.url)
            precacheImage(widget.imageFor(asset.posterUrl!), context),
        ]).then(
          (_) {
            if (!completer.isCompleted) completer.complete();
          },
          onError: (_) {
            if (!completer.isCompleted) completer.complete();
          },
        ),
      );
      await completer.future;
    } catch (_) {
      // Fallback frameBuilder inside the viewer handles slow networks cleanly.
    } finally {
      if (timeoutTimer != null) {
        timeoutTimer.cancel();
        _precacheTimers.remove(timeoutTimer);
      }
    }
  }

  Future<void> _enhance() async {
    if (_busyMessage != null) return;
    for (final variant in _currentGroup.variants) {
      if (variant.isEnhanced) {
        setState(() {
          _selectedAssetId = variant.id;
          _compareMode = true;
          _split = 0.5;
          _holdingOriginal = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Showing existing HDR look')),
        );
        return;
      }
    }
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

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(api: widget.api, billing: billing),
      ),
    );
    if (mounted) await _syncWorkspace();
  }

  String _stageButtonLabel({
    required bool canAfford,
    required bool isRegenerate,
    required String style,
    required int cost,
  }) {
    if (!canAfford) return t.stagingNotEnoughCredits;
    final creditWord = cost == 1 ? 'credit' : 'credits';
    if (isRegenerate) return 'Regenerate (+$cost $creditWord)';
    if (style == 'DAY_TO_DUSK') {
      return 'Apply sky & twilight ($cost $creditWord)';
    }
    if (style == 'DECLUTTER_ONLY') {
      return 'Declutter room ($cost $creditWord)';
    }
    return 'Stage room ($cost $creditWord)';
  }

  Future<void> _openStageSheet() async {
    if (_busyMessage != null) return;
    final original = _currentGroup.original;
    final usage = _workspace.stagingUsage;
    final remaining = usage?.remaining ?? 1;
    final createdStyles = <String>{
      for (final variant in _currentGroup.variants)
        if (variant.isStaged && variant.stagingStyle != null)
          variant.stagingStyle!,
    };
    var chosenStyle = _stagingStyle;
    var chosenQuality = (usage?.unlimited == true || remaining >= 2)
        ? _stagingQuality
        : 'STANDARD';
    var currentRoomLabel = original.roomLabel;
    var detection =
        _roomDetections[original.id] ??
        widget.initialDetections[original.id] ??
        original.roomDetection;
    var checkingRoom = detection == null;
    var switchingRoom = false;
    String? roomSwitchError;
    var sheetOpen = true;
    StateSetter? sheetSetter;

    if (detection == null) {
      unawaited(
        _prefetchDetection(original).then((fresh) {
          if (!mounted) return;
          detection = fresh ?? _roomDetections[original.id];
          checkingRoom = false;
          if (sheetOpen) {
            sheetSetter?.call(() {});
          }
        }),
      );
    }

    final picked = await showKiviloDrawer<(String, String)>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) {
          sheetSetter = setSheetState;
          final canStandard =
              usage == null || usage.unlimited || usage.remaining >= 1;
          final canHd =
              usage == null || usage.unlimited || usage.remaining >= 2;
          final cost = marketingQualityCreditCost(chosenQuality);
          final canAfford =
              usage == null || usage.unlimited || usage.remaining >= cost;
          final isRegenerate = createdStyles.contains(chosenStyle);
          final activeDetection = detection;
          final showMismatchWarning =
              activeDetection != null &&
              activeDetection.isHighConfidence &&
              activeDetection.mismatch &&
              activeDetection.label.toLowerCase() !=
                  currentRoomLabel.trim().toLowerCase();
          final showConfirmChoices =
              !showMismatchWarning &&
              currentRoomLabel.trim().toLowerCase() == 'room';
          final roomChoices =
              (activeDetection != null &&
                  activeDetection.alternatives.isNotEmpty)
              ? activeDetection.alternatives
              : const ['Bedroom', 'Living room', 'Study'];
          final needsMoreSeats = usage?.needsMoreSeats == true;
          final showUpgradeCta =
              !canAfford && _billing != null && usage.canUpgrade;
          final noticeText = usage == null
              ? null
              : usage.unlimited
              ? t.stagingUnlimitedEditorNote
              : needsMoreSeats
              ? t.stagingBatchAddSeatsNote
              : !canAfford
              ? usage.remaining > 0
                    ? t.stagingHdNeedsMoreCredits(cost, usage.remaining)
                    : usage.isTrial
                    ? t.stagingTrialUsedEditorPrompt(usage.limit)
                    : t.stagingMonthlyUsedPrompt(usage.limit)
              : usage.hasBonusCredits
              ? t.stagingTotalRemainingEditorNote(usage.remaining)
              : usage.isTrial
              ? t.stagingTrialRemainingNote(usage.remaining)
              : t.stagingMonthlyRemainingEditorNote(
                  usage.remaining,
                  usage.limit,
                );
          return KiviloDrawer(
            title: const Text('Virtual staging'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (checkingRoom) ...[
                  KiviloNotice(
                    tone: KiviloTone.info,
                    child: Row(
                      children: [
                        const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                        const SizedBox(width: 10),
                        Text(
                          'Checking room...',
                          style: Theme.of(sheetContext).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                ] else if (showMismatchWarning) ...[
                  KiviloNotice(
                    tone: KiviloTone.warning,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'This looks like a ${activeDetection.label} (labeled $currentRoomLabel).',
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: switchingRoom
                              ? null
                              : () async {
                                  final target = activeDetection.label;
                                  setSheetState(() {
                                    switchingRoom = true;
                                    roomSwitchError = null;
                                  });
                                  String? err;
                                  final ok = await _applyRoomLabel(
                                    target,
                                    showBusyOverlay: false,
                                    onError: (message) => err = message,
                                  );
                                  if (!sheetOpen) return;
                                  setSheetState(() {
                                    switchingRoom = false;
                                    if (ok) {
                                      currentRoomLabel = target;
                                      detection = activeDetection.copyWith(
                                        mismatch: false,
                                        currentLabel: target,
                                      );
                                    } else {
                                      roomSwitchError = err;
                                    }
                                  });
                                },
                          child: Text(
                            switchingRoom
                                ? 'Switching...'
                                : 'Switch to ${activeDetection.label}',
                          ),
                        ),
                        if (roomSwitchError != null) ...[
                          const SizedBox(height: 8),
                          Text(
                            roomSwitchError!,
                            style: Theme.of(sheetContext).textTheme.bodySmall
                                ?.copyWith(
                                  color: sheetContext.kivilo.red,
                                  fontWeight: FontWeight.w600,
                                ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                ] else if (showConfirmChoices) ...[
                  Text(
                    'Confirm room (optional)',
                    style: Theme.of(sheetContext).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      for (final choice in roomChoices)
                        ChoiceChip(
                          label: Text(choice),
                          selected: currentRoomLabel == choice,
                          showCheckmark: true,
                          onSelected: switchingRoom
                              ? null
                              : (_) async {
                                  HapticFeedback.selectionClick();
                                  setSheetState(() {
                                    switchingRoom = true;
                                    roomSwitchError = null;
                                  });
                                  String? err;
                                  final ok = await _applyRoomLabel(
                                    choice,
                                    showBusyOverlay: false,
                                    onError: (message) => err = message,
                                  );
                                  if (!sheetOpen) return;
                                  setSheetState(() {
                                    switchingRoom = false;
                                    if (ok) {
                                      currentRoomLabel = choice;
                                    } else {
                                      roomSwitchError = err;
                                    }
                                  });
                                },
                        ),
                    ],
                  ),
                  if (roomSwitchError != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      roomSwitchError!,
                      style: Theme.of(sheetContext).textTheme.bodySmall
                          ?.copyWith(
                            color: sheetContext.kivilo.red,
                            fontWeight: FontWeight.w600,
                          ),
                    ),
                  ],
                  const SizedBox(height: 12),
                ],
                if (noticeText != null) ...[
                  KiviloNotice(
                    tone: canAfford ? KiviloTone.info : KiviloTone.warning,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(noticeText),
                        if (showUpgradeCta) ...[
                          const SizedBox(height: 10),
                          OutlinedButton(
                            onPressed: () {
                              Navigator.pop(sheetContext);
                              unawaited(_openUpgrade());
                            },
                            child: Text(t.upgradeToPro),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                Text(
                  'Render quality',
                  style: Theme.of(sheetContext).textTheme.titleSmall,
                ),
                const SizedBox(height: 6),
                IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: MarketingQualityOptionCard(
                          title: t.stagingQualityStandardTitle,
                          subtitle: t.stagingQualityStandardSubtitle,
                          selected: chosenQuality == 'STANDARD' && canStandard,
                          enabled: canStandard,
                          onTap: () {
                            HapticFeedback.selectionClick();
                            setSheetState(() => chosenQuality = 'STANDARD');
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
                          selected: chosenQuality == 'STUDIO_HD' && canHd,
                          enabled: canHd,
                          onTap: () {
                            HapticFeedback.selectionClick();
                            setSheetState(() => chosenQuality = 'STUDIO_HD');
                          },
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  'Style',
                  style: Theme.of(sheetContext).textTheme.titleSmall,
                ),
                const SizedBox(height: 6),
                for (final style in marketingStagingStyles) ...[
                  () {
                    final sheetKivilo = sheetContext.kivilo;
                    final isDark =
                        Theme.of(sheetContext).brightness == Brightness.dark;
                    final isSelected = chosenStyle == style;
                    final reduceMotion = MediaQuery.disableAnimationsOf(
                      sheetContext,
                    );
                    return AnimatedContainer(
                      duration: reduceMotion
                          ? Duration.zero
                          : const Duration(milliseconds: 160),
                      decoration: BoxDecoration(
                        color: isSelected
                            ? (isDark
                                  ? sheetKivilo.surfaceRaised
                                  : sheetKivilo.canvas)
                            : isDark
                            ? sheetKivilo.surfaceRaised
                            : sheetKivilo.surface,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: isSelected
                              ? sheetKivilo.accent
                              : Colors.transparent,
                          width: 1.5,
                        ),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Material(
                        color: Colors.transparent,
                        child: InkWell(
                          onTap: () {
                            HapticFeedback.selectionClick();
                            setSheetState(() => chosenStyle = style);
                          },
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 10,
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Flexible(
                                            child: Text(
                                              marketingStagingStyleLabel(
                                                style,
                                                country: _workspace.country,
                                              ),
                                              style: Theme.of(sheetContext)
                                                  .textTheme
                                                  .titleSmall
                                                  ?.copyWith(
                                                    color: isSelected
                                                        ? sheetKivilo.accent
                                                        : sheetKivilo.ink,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                            ),
                                          ),
                                          if (createdStyles.contains(
                                            style,
                                          )) ...[
                                            const SizedBox(width: 8),
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                    horizontal: 7,
                                                    vertical: 2,
                                                  ),
                                              decoration: BoxDecoration(
                                                color: sheetKivilo.greenSoft,
                                                borderRadius:
                                                    BorderRadius.circular(99),
                                                border: Border.all(
                                                  color: sheetKivilo.green
                                                      .withValues(alpha: 0.35),
                                                ),
                                              ),
                                              child: Text(
                                                'Created',
                                                style: TextStyle(
                                                  color: sheetKivilo.green,
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w700,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        marketingStyleDescriptions[style] ?? '',
                                        style: Theme.of(sheetContext)
                                            .textTheme
                                            .bodySmall
                                            ?.copyWith(
                                              color: isSelected
                                                  ? sheetKivilo.ink
                                                  : sheetKivilo.inkSecondary,
                                            ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Icon(
                                  isSelected
                                      ? Icons.check_circle
                                      : Icons.circle_outlined,
                                  color: isSelected
                                      ? sheetKivilo.accent
                                      : sheetKivilo.inkSubtle,
                                  size: 20,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    );
                  }(),
                  const SizedBox(height: 8),
                ],
                if (isRegenerate && canAfford) ...[
                  const SizedBox(height: 4),
                  KiviloNotice(
                    tone: KiviloTone.info,
                    child: Text(
                      'Creates a new copy alongside your existing ${marketingStagingStyleLabel(chosenStyle, country: _workspace.country)} look.',
                    ),
                  ),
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
                    ? () => Navigator.pop(sheetContext, (
                        chosenStyle,
                        chosenQuality,
                      ))
                    : null,
                child: Text(
                  _stageButtonLabel(
                    canAfford: canAfford,
                    isRegenerate: isRegenerate,
                    style: chosenStyle,
                    cost: cost,
                  ),
                  textAlign: TextAlign.center,
                ),
              ),
            ],
          );
        },
      ),
    );
    sheetOpen = false;
    if (picked == null || !mounted) return;
    final (selectedStyle, selectedQuality) = picked;
    _stagingStyle = selectedStyle;
    _stagingQuality = selectedQuality;
    await _runStage(_currentGroup.original, selectedStyle, selectedQuality);
  }

  static const _adjustmentPresets = <({String label, String note})>[
    (
      label: 'Match original fixtures',
      note:
          'Match the window grilles, door gates, and permanent fixtures to the exact colors and finishes in the original photo.',
    ),
    (
      label: 'Less furniture',
      note:
          'Use lighter, more minimal furniture with wider open floor space and remove extra decor.',
    ),
    (
      label: 'Fix lighting',
      note:
          'Make the natural daylight and furniture shadows more realistic and evenly balanced.',
    ),
    (
      label: 'Keep flooring exact',
      note:
          'Restore the exact flooring material, grain, and color from the original photo.',
    ),
  ];

  String _composeAdjustmentNote(Set<String> selectedLabels, String typed) {
    final parts = <String>[
      for (final preset in _adjustmentPresets)
        if (selectedLabels.contains(preset.label)) preset.note,
      if (typed.trim().isNotEmpty) typed.trim(),
    ];
    final joined = parts.join(' ').trim();
    return joined.length > 400 ? joined.substring(0, 400).trim() : joined;
  }

  Future<void> _openAdjustSheet() async {
    if (_busyMessage != null) return;
    final staged = _selectedAsset;
    if (!staged.isStaged) return;
    final original = _currentGroup.original;
    final usage = _workspace.stagingUsage;
    final remaining = usage?.remaining ?? 1;
    var chosenQuality =
        staged.qualityTier == 'STUDIO_HD' &&
            (usage?.unlimited == true || remaining >= 2)
        ? 'STUDIO_HD'
        : 'STANDARD';
    final selectedPresets = <String>{};
    Offset? focusPoint;
    var showingOriginal = false;
    final controller = TextEditingController();

    final picked = await showKiviloDrawer<(String, String, Offset?)>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) {
          final sheetKivilo = sheetContext.kivilo;
          final isDark = Theme.of(sheetContext).brightness == Brightness.dark;
          final canStandard =
              usage == null || usage.unlimited || usage.remaining >= 1;
          final canHd =
              usage == null || usage.unlimited || usage.remaining >= 2;
          final cost = marketingQualityCreditCost(chosenQuality);
          final canAfford =
              usage == null || usage.unlimited || usage.remaining >= cost;
          final needsMoreSeats = usage?.needsMoreSeats == true;
          final showUpgradeCta =
              !canAfford && _billing != null && usage.canUpgrade;
          final composedNote = _composeAdjustmentNote(
            selectedPresets,
            controller.text,
          );
          final creditWord = cost == 1 ? 'credit' : 'credits';
          final blockingNotice = usage == null
              ? null
              : needsMoreSeats
              ? t.stagingBatchAddSeatsNote
              : !canAfford
              ? usage.remaining > 0
                    ? t.stagingHdNeedsMoreCredits(cost, usage.remaining)
                    : usage.isTrial
                    ? t.stagingTrialUsedEditorPrompt(usage.limit)
                    : t.stagingMonthlyUsedPrompt(usage.limit)
              : null;
          final creditCaption = usage == null
              ? 'Saved as a new look beside this version.'
              : usage.unlimited
              ? 'Saved as a new look (unlimited credits).'
              : 'Saved as a new look (${usage.remaining} credits left).';

          Widget qualityPill({
            required String tier,
            required String label,
            required bool enabled,
          }) {
            final active = chosenQuality == tier && enabled;
            return Expanded(
              child: Material(
                color: active
                    ? (isDark ? sheetKivilo.surfaceRaised : sheetKivilo.canvas)
                    : Colors.transparent,
                shape: const StadiumBorder(),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: enabled
                      ? () {
                          HapticFeedback.selectionClick();
                          setSheetState(() => chosenQuality = tier);
                        }
                      : null,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    child: Text(
                      label,
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(sheetContext).textTheme.labelSmall
                          ?.copyWith(
                            color: !enabled
                                ? sheetKivilo.inkSubtle
                                : active
                                ? sheetKivilo.accent
                                : sheetKivilo.inkSecondary,
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                  ),
                ),
              ),
            );
          }

          return KiviloDrawer(
            title: const Text('Adjust this look'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Full-width 16:10 interactive pin canvas with Original / Staged toggle
                Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 245),
                    child: AspectRatio(
                      aspectRatio: 16 / 10,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: LayoutBuilder(
                          builder: (context, constraints) => Stack(
                            fit: StackFit.expand,
                            children: [
                              Positioned.fill(
                                child: GestureDetector(
                                  key: const ValueKey('adjust-pin-canvas'),
                                  behavior: HitTestBehavior.opaque,
                                  onTapDown: (details) {
                                    if (showingOriginal) {
                                      HapticFeedback.selectionClick();
                                      setSheetState(() {
                                        showingOriginal = false;
                                      });
                                      return;
                                    }
                                    final w = constraints.maxWidth;
                                    final h = constraints.maxHeight;
                                    if (w <= 0 || h <= 0) return;
                                    final nx = (details.localPosition.dx / w)
                                        .clamp(0.0, 1.0);
                                    final ny = (details.localPosition.dy / h)
                                        .clamp(0.0, 1.0);
                                    HapticFeedback.selectionClick();
                                    setSheetState(() {
                                      focusPoint = Offset(nx, ny);
                                    });
                                  },
                                  child: Stack(
                                    fit: StackFit.expand,
                                    children: [
                                      Image(
                                        image: widget.imageFor(
                                          showingOriginal
                                              ? (original.posterUrl ??
                                                    original.url)
                                              : (staged.posterUrl ??
                                                    staged.url),
                                        ),
                                        fit: BoxFit.cover,
                                        errorBuilder: (_, _, _) => ColoredBox(
                                          color: sheetKivilo.surfaceRaised,
                                        ),
                                      ),
                                      if (!showingOriginal &&
                                          focusPoint != null)
                                        Positioned(
                                          left:
                                              focusPoint!.dx *
                                                  constraints.maxWidth -
                                              15,
                                          top:
                                              focusPoint!.dy *
                                                  constraints.maxHeight -
                                              15,
                                          child: IgnorePointer(
                                            child: Container(
                                              width: 30,
                                              height: 30,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                color: KiviloColors.actionPink
                                                    .withValues(alpha: 0.24),
                                                border: Border.all(
                                                  color: Colors.white,
                                                  width: 2,
                                                ),
                                                boxShadow: [
                                                  BoxShadow(
                                                    color: KiviloColors
                                                        .actionPink
                                                        .withValues(
                                                          alpha: 0.65,
                                                        ),
                                                    blurRadius: 6,
                                                  ),
                                                ],
                                              ),
                                              child: Center(
                                                child: Container(
                                                  width: 7,
                                                  height: 7,
                                                  decoration:
                                                      const BoxDecoration(
                                                        shape: BoxShape.circle,
                                                        color: KiviloColors
                                                            .actionPink,
                                                      ),
                                                ),
                                              ),
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                              Positioned(
                                top: 8,
                                left: 8,
                                child: IgnorePointer(
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 9,
                                      vertical: 4,
                                    ),
                                    decoration: BoxDecoration(
                                      color:
                                          !showingOriginal && focusPoint != null
                                          ? KiviloColors.actionPink.withValues(
                                              alpha: 0.92,
                                            )
                                          : Colors.black.withValues(
                                              alpha: 0.70,
                                            ),
                                      borderRadius: BorderRadius.circular(999),
                                      border:
                                          !showingOriginal && focusPoint != null
                                          ? null
                                          : Border.all(
                                              color: Colors.white.withValues(
                                                alpha: 0.18,
                                              ),
                                            ),
                                    ),
                                    child: Text(
                                      showingOriginal
                                          ? 'Original reference'
                                          : focusPoint != null
                                          ? 'Spot pinned'
                                          : 'Tap to pin spot',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              Positioned(
                                top: 8,
                                right: 8,
                                child: GestureDetector(
                                  key: const ValueKey('adjust-toggle-original'),
                                  behavior: HitTestBehavior.opaque,
                                  onTap: () {
                                    HapticFeedback.selectionClick();
                                    setSheetState(() {
                                      showingOriginal = !showingOriginal;
                                    });
                                  },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 4,
                                    ),
                                    decoration: BoxDecoration(
                                      color: showingOriginal
                                          ? Colors.white
                                          : Colors.black.withValues(
                                              alpha: 0.74,
                                            ),
                                      borderRadius: BorderRadius.circular(999),
                                      border: showingOriginal
                                          ? null
                                          : Border.all(
                                              color: Colors.white.withValues(
                                                alpha: 0.24,
                                              ),
                                            ),
                                    ),
                                    child: Text(
                                      showingOriginal ? 'Staged' : 'Original',
                                      style: TextStyle(
                                        color: showingOriginal
                                            ? const Color(0xFF141519)
                                            : Colors.white,
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              if (!showingOriginal && focusPoint != null)
                                Positioned(
                                  right: 8,
                                  bottom: 8,
                                  child: GestureDetector(
                                    key: const ValueKey('adjust-clear-pin'),
                                    behavior: HitTestBehavior.opaque,
                                    onTap: () {
                                      HapticFeedback.selectionClick();
                                      setSheetState(() {
                                        focusPoint = null;
                                      });
                                    },
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 9,
                                        vertical: 4,
                                      ),
                                      decoration: BoxDecoration(
                                        color: Colors.black.withValues(
                                          alpha: 0.78,
                                        ),
                                        borderRadius: BorderRadius.circular(
                                          999,
                                        ),
                                        border: Border.all(
                                          color: Colors.white.withValues(
                                            alpha: 0.16,
                                          ),
                                        ),
                                      ),
                                      child: const Text(
                                        'Clear',
                                        style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                        ),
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
                ),
                const SizedBox(height: 12),
                // Selectable quick-fix toggle chips
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final preset in _adjustmentPresets)
                      () {
                        final active = selectedPresets.contains(preset.label);
                        return Material(
                          color: active
                              ? sheetKivilo.accent.withValues(
                                  alpha: isDark ? 0.16 : 0.10,
                                )
                              : (isDark
                                    ? sheetKivilo.surfaceRaised
                                    : sheetKivilo.surface),
                          shape: StadiumBorder(
                            side: active
                                ? BorderSide(
                                    color: sheetKivilo.accent,
                                    width: 1.25,
                                  )
                                : BorderSide.none,
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: () {
                              HapticFeedback.selectionClick();
                              setSheetState(() {
                                if (active) {
                                  selectedPresets.remove(preset.label);
                                } else {
                                  selectedPresets.add(preset.label);
                                }
                              });
                            },
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                                vertical: 7,
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (active) ...[
                                    Icon(
                                      Icons.check,
                                      size: 14,
                                      color: sheetKivilo.accent,
                                    ),
                                    const SizedBox(width: 4),
                                  ],
                                  Text(
                                    preset.label,
                                    style: Theme.of(sheetContext)
                                        .textTheme
                                        .labelSmall
                                        ?.copyWith(
                                          color: active
                                              ? sheetKivilo.accent
                                              : sheetKivilo.ink,
                                          fontWeight: FontWeight.w600,
                                        ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        );
                      }(),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: controller,
                  minLines: 2,
                  maxLines: 3,
                  maxLength: 400,
                  textInputAction: TextInputAction.newline,
                  onChanged: (_) => setSheetState(() {}),
                  buildCounter:
                      (
                        context, {
                        required currentLength,
                        required isFocused,
                        required maxLength,
                      }) {
                        if (currentLength < 300 || maxLength == null) {
                          return null;
                        }
                        return Text(
                          '$currentLength/$maxLength',
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(color: sheetKivilo.inkSubtle),
                        );
                      },
                  decoration: const InputDecoration(
                    hintText:
                        'Optional note: e.g. Make window grille black like the gate',
                  ),
                ),
                const SizedBox(height: 10),
                // Compact 1-row Kivilo segmented quality toggle
                Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(
                    color: isDark ? sheetKivilo.surface : sheetKivilo.surface,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Row(
                    children: [
                      qualityPill(
                        tier: 'STANDARD',
                        label: 'Standard (1 credit)',
                        enabled: canStandard,
                      ),
                      const SizedBox(width: 4),
                      qualityPill(
                        tier: 'STUDIO_HD',
                        label: 'HD 2K (2 credits)',
                        enabled: canHd,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  creditCaption,
                  style: Theme.of(sheetContext).textTheme.bodySmall?.copyWith(
                    color: sheetKivilo.inkSecondary,
                  ),
                ),
                if (blockingNotice != null) ...[
                  const SizedBox(height: 8),
                  KiviloNotice(
                    tone: KiviloTone.warning,
                    child: Text(
                      blockingNotice,
                      style: Theme.of(sheetContext).textTheme.bodySmall,
                    ),
                  ),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(sheetContext).pop(),
                child: Text(t.cancel),
              ),
              if (showUpgradeCta)
                FilledButton(
                  onPressed: () {
                    Navigator.of(sheetContext).pop();
                    unawaited(_openUpgrade());
                  },
                  child: Text(t.upgradeToPro, textAlign: TextAlign.center),
                )
              else
                FilledButton(
                  onPressed: (!canAfford || composedNote.length < 3)
                      ? null
                      : () => Navigator.of(
                          sheetContext,
                        ).pop((composedNote, chosenQuality, focusPoint)),
                  child: Text(
                    'Apply adjustment ($cost $creditWord)',
                    textAlign: TextAlign.center,
                  ),
                ),
            ],
          );
        },
      ),
    );
    controller.dispose();
    if (picked == null || !mounted) return;
    final (note, selectedQuality, pinnedSpot) = picked;
    _stagingQuality = selectedQuality;
    await _runAdjustment(staged, note, selectedQuality, focusPoint: pinnedSpot);
  }

  Future<void> _runAdjustment(
    MarketingAsset stagedLook,
    String adjustmentNote,
    String selectedQuality, {
    Offset? focusPoint,
  }) async {
    if (!mounted || _busyMessage != null) return;
    setState(() => _busyMessage = 'Applying adjustment...');
    try {
      final created = await widget.api.stageMarketingAsset(
        widget.propertyId,
        stagedLook.id,
        style: stagedLook.stagingStyle ?? _stagingStyle,
        quality: selectedQuality,
        adjustmentNote: adjustmentNote,
        focusX: focusPoint?.dx,
        focusY: focusPoint?.dy,
      );
      if (!mounted) return;
      await _syncWorkspace(preferAssetId: created.id);
      if (!mounted) return;
      final loaded = _currentGroup.allLooks
          .where((a) => a.id == created.id)
          .firstOrNull;
      if (loaded != null) await _precacheAsset(loaded);
      if (!mounted) return;
      setState(() {
        _compareMode = true;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Adjusted look saved alongside your previous version.'),
        ),
      );
    } catch (error) {
      final is403 = error is ApiFailure && error.statusCode == 403;
      if (is403) {
        await _syncWorkspace();
      }
      if (mounted) {
        final canUpgrade = _workspace.stagingUsage?.canUpgrade ?? false;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(plainError(error)),
            action: is403
                ? (canUpgrade && _billing != null
                      ? SnackBarAction(
                          label: t.upgradeShort,
                          onPressed: () => unawaited(_openUpgrade()),
                        )
                      : null)
                : SnackBarAction(
                    label: t.retry,
                    onPressed: () => unawaited(
                      _runAdjustment(
                        stagedLook,
                        adjustmentNote,
                        selectedQuality,
                        focusPoint: focusPoint,
                      ),
                    ),
                  ),
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _busyMessage = null);
      }
    }
  }

  Future<void> _runStage(
    MarketingAsset activeOriginal,
    String selectedStyle,
    String selectedQuality,
  ) async {
    if (!mounted || _busyMessage != null) return;
    try {
      final result = await widget.api.stageMarketingBatch(
        widget.propertyId,
        assetIds: [activeOriginal.id],
        style: selectedStyle,
        quality: selectedQuality,
      );
      if (!mounted) return;
      for (final job in result.jobs) {
        _trackedJobs[job.id] = job;
      }
      if (result.stagingUsage != null) {
        setState(() {
          _workspace = MarketingWorkspace(
            propertyId: _workspace.propertyId,
            propertyAddress: _workspace.propertyAddress,
            country: _workspace.country,
            stagingEnabled: _workspace.stagingEnabled,
            assets: _workspace.assets,
            stagingJobs: _trackedJobs.values.toList(),
            stagingUsage: result.stagingUsage,
            branding: _workspace.branding,
            hasListingDescription: _workspace.hasListingDescription,
            listingType: _workspace.listingType,
            listingAskingPrice: _workspace.listingAskingPrice,
            floorPlans: _workspace.floorPlans,
            canEditFloorPlans: _workspace.canEditFloorPlans,
          );
        });
      } else {
        setState(() {});
      }
      final completedJob = result.jobs
          .where((j) => j.isCompleted && j.resultAssetId != null)
          .firstOrNull;
      if (completedJob != null) {
        await _syncWorkspace(preferAssetId: completedJob.resultAssetId);
        final loaded = _currentGroup.allLooks
            .where((a) => a.id == completedJob.resultAssetId)
            .firstOrNull;
        if (loaded != null) await _precacheAsset(loaded);
        return;
      }
      _syncPollTimer();
    } catch (error) {
      final is403 = error is ApiFailure && error.statusCode == 403;
      if (is403) {
        await _syncWorkspace();
      }
      if (mounted) {
        final canUpgrade = _workspace.stagingUsage?.canUpgrade ?? false;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(plainError(error)),
            action: is403
                ? (canUpgrade && _billing != null
                      ? SnackBarAction(
                          label: t.upgradeShort,
                          onPressed: _openUpgrade,
                        )
                      : null)
                : SnackBarAction(
                    label: t.retry,
                    onPressed: () => _runStage(
                      activeOriginal,
                      selectedStyle,
                      selectedQuality,
                    ),
                  ),
          ),
        );
      }
    }
  }

  List<String> get _allRoomPresets {
    final seen = <String>{};
    final list = <String>[];
    for (final raw in [...widget.extraRoomPresets, ...marketingRoomPresets]) {
      final clean = raw.trim();
      final key = clean.toLowerCase();
      if (clean.isNotEmpty && seen.add(key)) {
        list.add(clean);
      }
    }
    return list;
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
                for (final preset in _allRoomPresets)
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
    await _applyRoomLabel(nextLabel);
  }

  Future<bool> _applyRoomLabel(
    String nextLabel, {
    bool showBusyOverlay = true,
    void Function(String message)? onError,
  }) async {
    if (showBusyOverlay && _busyMessage != null) return false;
    final original = _currentGroup.original;
    if (nextLabel == original.roomLabel || !mounted) return true;
    if (showBusyOverlay) {
      setState(() => _busyMessage = 'Updating room label...');
    }
    try {
      await widget.api.updateMarketingAsset(
        widget.propertyId,
        original.id,
        roomLabel: nextLabel,
      );
      final priorDetection = _roomDetections[original.id];
      if (priorDetection != null) {
        _roomDetections[original.id] = priorDetection.copyWith(
          currentLabel: nextLabel,
          mismatch: false,
        );
      }
      if (mounted) setState(() => _hint = null);
      await _syncWorkspace(preferAssetId: _selectedAsset.id);
      return true;
    } catch (error) {
      final message = plainError(error);
      if (onError != null) {
        onError(message);
      } else if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(message)));
      }
      return false;
    } finally {
      if (showBusyOverlay && mounted) setState(() => _busyMessage = null);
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
        api: widget.api,
        imageFor: widget.imageFor,
        bytesFor: widget.bytesFor,
        loadLogoBytes: _workspace.branding?.logoUrl == null
            ? null
            : () => widget.bytesFor(_workspace.branding!.logoUrl!),
        photoSaver: widget.photoSaver,
        photoSharer: widget.photoSharer,
        watermarkComposer: widget.watermarkComposer,
        onBrandingUpdated: (_) => unawaited(_syncWorkspace()),
      ),
    );
  }

  Future<void> _confirmDelete() async {
    if (_busyMessage != null) return;
    final asset = _selectedAsset;
    final isVariant = asset.id != _currentGroup.original.id;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (sheetContext) => KiviloDrawer(
        title: Text(
          isVariant ? 'Delete this version?' : t.marketingDeleteTitle,
        ),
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
    HapticFeedback.mediumImpact();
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
        ? marketingStagingStyleLabel(
            asset.stagingStyle!,
            country: _workspace.country,
          )
        : t.marketingStaged;
  }

  String _filmstripLookName(StudioPhotoGroup group, MarketingAsset asset) {
    final base = _lookName(asset);
    if (!asset.isStaged) return base;
    final sameStyle = group.variants
        .where((v) => v.isStaged && _lookName(v) == base)
        .toList();
    if (sameStyle.length <= 1) return base;
    final rank = sameStyle.indexWhere((v) => v.id == asset.id);
    if (rank <= 0) return base;
    return '$base ${rank + 1}';
  }

  @override
  Widget build(BuildContext context) {
    final group = _currentGroup;
    final selected = _selectedAsset;
    final canCompare = !selected.isOriginal && selected.id != group.original.id;
    final busy = _busyMessage != null;
    final usage = _workspace.stagingUsage;
    final photoRatio = aspectRatioForAsset(selected, fallback: group.original);
    final canPeekOriginal = !_compareMode && canCompare;
    final showingOriginal = canPeekOriginal && _holdingOriginal;
    final displayAsset = showingOriginal ? group.original : selected;
    final activeBgJob = _activeJobForOriginal(group.original.id);
    final showConfirmStrip =
        !busy && group.original.roomLabel.trim().toLowerCase() == 'room';

    return Scaffold(
      backgroundColor: _darkBg,
      bottomNavigationBar: SafeArea(
        top: false,
        child: Container(
          decoration: const BoxDecoration(
            color: _darkSurface,
            border: Border(top: BorderSide(color: _darkBorder)),
          ),
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: _StudioDockTool(
                      icon: Icons.flash_on,
                      label: 'Lighting',
                      onTap: busy ? null : _enhance,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _StudioDockTool(
                      icon: Icons.share_outlined,
                      label: 'Export',
                      onTap: busy ? null : _exportWatermark,
                    ),
                  ),
                  const SizedBox(width: 8),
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
              const SizedBox(height: 8),
              if (selected.isStaged && _workspace.stagingEnabled)
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: KiviloColors.darkRose,
                          foregroundColor: KiviloColors.ink,
                          disabledBackgroundColor: KiviloColors.darkRose
                              .withValues(alpha: 0.35),
                          disabledForegroundColor: KiviloColors.ink.withValues(
                            alpha: 0.5,
                          ),
                          minimumSize: const Size(0, 48),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 10,
                          ),
                          shape: const StadiumBorder(),
                        ),
                        onPressed: (busy || activeBgJob != null)
                            ? null
                            : _openAdjustSheet,
                        icon: const Icon(Icons.edit_outlined, size: 17),
                        label: const Text(
                          'Adjust',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          backgroundColor: const Color(0xFF242833),
                          foregroundColor: Colors.white,
                          disabledBackgroundColor: const Color(
                            0xFF242833,
                          ).withValues(alpha: 0.45),
                          disabledForegroundColor: Colors.white54,
                          side: BorderSide.none,
                          minimumSize: const Size(0, 48),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 10,
                          ),
                          shape: const StadiumBorder(),
                        ),
                        onPressed: (busy || activeBgJob != null)
                            ? null
                            : _openStageSheet,
                        icon: const Icon(Icons.home_outlined, size: 18),
                        label: Text(
                          activeBgJob != null ? 'Staging...' : 'Stage room',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ),
                  ],
                )
              else
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: KiviloColors.darkRose,
                    foregroundColor: KiviloColors.ink,
                    disabledBackgroundColor: KiviloColors.darkRose.withValues(
                      alpha: 0.35,
                    ),
                    disabledForegroundColor: KiviloColors.ink.withValues(
                      alpha: 0.5,
                    ),
                    minimumSize: const Size(0, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    shape: const StadiumBorder(),
                  ),
                  onPressed: (busy || activeBgJob != null)
                      ? null
                      : _openStageSheet,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.home_outlined, size: 18),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          activeBgJob != null ? 'Staging...' : 'Stage room',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (usage != null) ...[
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: KiviloColors.ink.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            usage.unlimited
                                ? 'Unlimited'
                                : '${usage.remaining} left',
                            maxLines: 1,
                            style: const TextStyle(
                              color: KiviloColors.ink,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // Top darkroom bar
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.arrow_back, color: Colors.white),
                    tooltip: 'Back',
                    constraints: const BoxConstraints(
                      minWidth: 44,
                      minHeight: 44,
                    ),
                    padding: const EdgeInsets.all(8),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                  Expanded(
                    child: InkWell(
                      onTap: busy ? null : _renameRoom,
                      borderRadius: BorderRadius.circular(10),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 44),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 4,
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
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
                                  const SizedBox(width: 5),
                                  const Icon(
                                    Icons.edit_outlined,
                                    color: Colors.white70,
                                    size: 15,
                                  ),
                                ],
                              ),
                              Text(
                                'Shot ${_index + 1} of ${_groups.length}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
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
                  if (_groups.length > 1) ...[
                    IconButton(
                      icon: Transform.flip(
                        flipX: true,
                        child: const Icon(
                          Icons.chevron_right,
                          color: Colors.white,
                        ),
                      ),
                      tooltip: 'Previous shot',
                      constraints: const BoxConstraints(
                        minWidth: 44,
                        minHeight: 44,
                      ),
                      padding: const EdgeInsets.all(8),
                      onPressed: busy
                          ? null
                          : () => _goToIndex(
                              (_index - 1 + _groups.length) % _groups.length,
                            ),
                    ),
                    IconButton(
                      icon: const Icon(
                        Icons.chevron_right,
                        color: Colors.white,
                      ),
                      tooltip: 'Next shot',
                      constraints: const BoxConstraints(
                        minWidth: 44,
                        minHeight: 44,
                      ),
                      padding: const EdgeInsets.all(8),
                      onPressed: busy
                          ? null
                          : () => _goToIndex((_index + 1) % _groups.length),
                    ),
                  ],
                ],
              ),
            ),

            if (activeBgJob != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 7,
                    ),
                    decoration: BoxDecoration(
                      color: _darkSurface,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: _darkBorder),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const SizedBox(
                          width: 12,
                          height: 12,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: KiviloColors.pink,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            'Staging in ${marketingStagingStyleLabel(activeBgJob.style, country: _workspace.country)}, safe to swipe or leave',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

            if (canCompare)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
                child: Center(
                  child: _DarkCompareToggle(
                    compareMode: _compareMode,
                    onChanged: (compare) {
                      HapticFeedback.selectionClick();
                      setState(() {
                        _compareMode = compare;
                        _holdingOriginal = false;
                      });
                    },
                  ),
                ),
              ),

            if (_hint != null && !showConfirmStrip)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.only(left: 12, right: 2),
                    decoration: BoxDecoration(
                      color: _darkSurface,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: _darkBorder),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Flexible(
                          child: InkWell(
                            onTap: busy ? null : _renameRoom,
                            borderRadius: BorderRadius.circular(99),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(minHeight: 44),
                              child: Center(
                                widthFactor: 1,
                                child: Text(
                                  _hint!,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white70,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 2),
                        InkWell(
                          onTap: () => setState(() => _hint = null),
                          borderRadius: BorderRadius.circular(99),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(
                              minWidth: 44,
                              minHeight: 44,
                            ),
                            child: const Center(
                              child: Icon(
                                Icons.close,
                                size: 15,
                                color: Colors.white54,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

            if (showConfirmStrip)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
                child: Builder(
                  builder: (context) {
                    final cached =
                        _roomDetections[group.original.id] ??
                        _roomDetections[selected.id] ??
                        widget.initialDetections[selected.id] ??
                        widget.initialDetections[group.original.id] ??
                        group.original.roomDetection;
                    final suggestions =
                        (cached != null && cached.alternatives.isNotEmpty)
                        ? cached.alternatives
                        : const ['Bedroom', 'Living room', 'Study'];
                    return SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          const Text(
                            'Confirm room:',
                            style: TextStyle(
                              color: Colors.white70,
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(width: 8),
                          for (final candidate in suggestions) ...[
                            _DarkSuggestionChip(
                              label: candidate,
                              onTap: () => _applyRoomLabel(candidate),
                            ),
                            const SizedBox(width: 6),
                          ],
                          _DarkSuggestionChip(
                            label: 'Other',
                            onTap: _renameRoom,
                          ),
                        ],
                      ),
                    );
                  },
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
                              aspectRatio: photoRatio,
                              onSplitChanged: (next) =>
                                  setState(() => _split = next),
                            )
                          : GestureDetector(
                              onHorizontalDragEnd:
                                  _isZoomed || _groups.length <= 1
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
                              onLongPressStart: canPeekOriginal
                                  ? (_) {
                                      HapticFeedback.lightImpact();
                                      setState(() => _holdingOriginal = true);
                                    }
                                  : null,
                              onLongPressEnd: canPeekOriginal
                                  ? (_) =>
                                        setState(() => _holdingOriginal = false)
                                  : null,
                              onLongPressCancel: canPeekOriginal
                                  ? () =>
                                        setState(() => _holdingOriginal = false)
                                  : null,
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(14),
                                child: AspectRatio(
                                  aspectRatio: photoRatio,
                                  child: Stack(
                                    fit: StackFit.expand,
                                    children: [
                                      const ColoredBox(
                                        color: Color(0xFF1A1F2B),
                                      ),
                                      InteractiveViewer(
                                        transformationController:
                                            _transformController,
                                        panEnabled: _isZoomed,
                                        minScale: 1,
                                        maxScale: 4,
                                        child: SizedBox.expand(
                                          child: Image(
                                            image: widget.imageFor(
                                              displayAsset.url,
                                            ),
                                            fit: BoxFit.contain,
                                            frameBuilder:
                                                (_, child, frame, wasSync) {
                                                  if (wasSync ||
                                                      frame != null) {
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
                                                            color:
                                                                Colors.white70,
                                                          ),
                                                          SizedBox(width: 6),
                                                          Flexible(
                                                            child: Text(
                                                              'Loading photo...',
                                                              maxLines: 1,
                                                              overflow:
                                                                  TextOverflow
                                                                      .ellipsis,
                                                              style: TextStyle(
                                                                color: Colors
                                                                    .white70,
                                                                fontSize: 12,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w500,
                                                              ),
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
                                                            color:
                                                                Colors.white60,
                                                            fontSize: 12,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                ),
                                          ),
                                        ),
                                      ),
                                      Positioned(
                                        top: 10,
                                        left: 10,
                                        right: 10,
                                        child: IgnorePointer(
                                          child: Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Flexible(
                                                child: Container(
                                                  padding:
                                                      const EdgeInsets.symmetric(
                                                        horizontal: 10,
                                                        vertical: 5,
                                                      ),
                                                  decoration: BoxDecoration(
                                                    color: showingOriginal
                                                        ? Colors.black
                                                              .withValues(
                                                                alpha: 0.78,
                                                              )
                                                        : selected.isStaged
                                                        ? KiviloColors
                                                              .actionPink
                                                        : Colors.black
                                                              .withValues(
                                                                alpha: 0.72,
                                                              ),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                          99,
                                                        ),
                                                  ),
                                                  child: Text(
                                                    showingOriginal
                                                        ? 'Original (holding)'
                                                        : selected.isStaged
                                                        ? t.marketingStaged
                                                        : _lookName(selected),
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: const TextStyle(
                                                      color: Colors.white,
                                                      fontSize: 12,
                                                      fontWeight:
                                                          FontWeight.w600,
                                                    ),
                                                  ),
                                                ),
                                              ),
                                              if (canPeekOriginal &&
                                                  !showingOriginal) ...[
                                                const SizedBox(width: 8),
                                                Flexible(
                                                  child: Container(
                                                    padding:
                                                        const EdgeInsets.symmetric(
                                                          horizontal: 9,
                                                          vertical: 5,
                                                        ),
                                                    decoration: BoxDecoration(
                                                      color: Colors.black
                                                          .withValues(
                                                            alpha: 0.62,
                                                          ),
                                                      borderRadius:
                                                          BorderRadius.circular(
                                                            99,
                                                          ),
                                                    ),
                                                    child: const Text(
                                                      'Hold to peek original',
                                                      maxLines: 1,
                                                      overflow:
                                                          TextOverflow.ellipsis,
                                                      style: TextStyle(
                                                        color: Colors.white70,
                                                        fontSize: 11,
                                                        fontWeight:
                                                            FontWeight.w500,
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ],
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                    ),
                    Positioned.fill(
                      child: IgnorePointer(
                        ignoring: _busyMessage == null,
                        child: AnimatedSwitcher(
                          duration: MediaQuery.disableAnimationsOf(context)
                              ? Duration.zero
                              : const Duration(milliseconds: 160),
                          child: _busyMessage == null
                              ? const SizedBox.shrink()
                              : Container(
                                  key: const ValueKey('busy-overlay'),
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
                      ),
                    ),
                  ],
                ),
              ),
            ),

            if (!_upsellDismissed &&
                !busy &&
                selected.isStaged &&
                usage != null &&
                usage.canUpgrade &&
                _billing != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
                child: Container(
                  padding: const EdgeInsets.fromLTRB(12, 2, 2, 2),
                  decoration: BoxDecoration(
                    color: _darkSurface,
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
                        onPressed: () =>
                            setState(() => _upsellDismissed = true),
                      ),
                    ],
                  ),
                ),
              ),

            // Looks filmstrip
            SizedBox(
              height: math.max(
                112.0,
                88.0 + MediaQuery.textScalerOf(context).scale(22.0),
              ),
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 6, 20, 6),
                itemCount: group.allLooks.length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, idx) {
                  final look = group.allLooks[idx];
                  final active = look.id == selected.id;
                  final lookRatio = aspectRatioForAsset(
                    look,
                    fallback: group.original,
                  );
                  const thumbHeight = 54.0;
                  final thumbWidth = (thumbHeight * lookRatio).clamp(
                    36.0,
                    96.0,
                  );
                  final labelWidth = thumbWidth + 20 > 74.0
                      ? thumbWidth + 20
                      : 74.0;
                  return GestureDetector(
                    onTap: busy
                        ? null
                        : () {
                            HapticFeedback.selectionClick();
                            _resetZoom();
                            setState(() {
                              _selectedAssetId = look.id;
                              _split = 0.5;
                              _compareMode =
                                  !look.isOriginal &&
                                  look.id != group.original.id;
                              _holdingOriginal = false;
                            });
                          },
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        AnimatedContainer(
                          duration: MediaQuery.disableAnimationsOf(context)
                              ? Duration.zero
                              : const Duration(milliseconds: 160),
                          padding: EdgeInsets.all(active ? 2.0 : 3.0),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(11.5),
                            border: Border.all(
                              color: active
                                  ? KiviloColors.darkRose
                                  : Colors.white.withValues(alpha: 0.14),
                              width: active ? 2.0 : 1.0,
                            ),
                          ),
                          child: SizedBox(
                            width: thumbWidth,
                            height: thumbHeight,
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(7.5),
                              child: Stack(
                                fit: StackFit.expand,
                                children: [
                                  const ColoredBox(color: Color(0xFF1A1F2B)),
                                  Image(
                                    image: ResizeImage.resizeIfNeeded(
                                      (thumbWidth *
                                              MediaQuery.devicePixelRatioOf(
                                                context,
                                              ))
                                          .ceil(),
                                      null,
                                      widget.imageFor(
                                        look.posterUrl ?? look.url,
                                      ),
                                    ),
                                    fit: BoxFit.cover,
                                    frameBuilder: (_, child, frame, wasSync) {
                                      if (wasSync || frame != null) {
                                        return child;
                                      }
                                      return const Center(
                                        child: Icon(
                                          Icons.photo_camera_outlined,
                                          size: 16,
                                          color: Colors.white38,
                                        ),
                                      );
                                    },
                                  ),
                                  if (look.qualityTier == 'STUDIO_HD')
                                    Positioned(
                                      top: 3,
                                      right: 3,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 4,
                                          vertical: 1,
                                        ),
                                        decoration: BoxDecoration(
                                          color: KiviloColors.ink.withValues(
                                            alpha: 0.85,
                                          ),
                                          borderRadius: BorderRadius.circular(
                                            4,
                                          ),
                                        ),
                                        child: const Text(
                                          'HD',
                                          style: TextStyle(
                                            color: Colors.white,
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 5),
                        SizedBox(
                          width: labelWidth,
                          child: Text(
                            _filmstripLookName(group, look),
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
    this.danger = false,
  });

  final IconData icon;
  final String label;
  final bool danger;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final fg = onTap == null
        ? Colors.white30
        : danger
        ? const Color(0xFFFCA5A5)
        : Colors.white;
    return Material(
      color: const Color(0xFF1A1B20),
      shape: const StadiumBorder(),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: SizedBox(
          height: 40,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, color: fg, size: 16),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: fg,
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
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
      StudioPhotoGroup(original: root, variants: derived[root.id] ?? const []),
  ];
}

class MarketingQualityOptionCard extends StatelessWidget {
  const MarketingQualityOptionCard({
    super.key,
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
    final kivilo = context.kivilo;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return AnimatedContainer(
      duration: reduceMotion
          ? Duration.zero
          : const Duration(milliseconds: 160),
      decoration: BoxDecoration(
        color: selected
            ? (isDark ? kivilo.surfaceRaised : kivilo.canvas)
            : isDark
            ? kivilo.surfaceRaised
            : kivilo.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: selected ? kivilo.accent : Colors.transparent,
          width: 1.5,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Material(
        color: Colors.transparent,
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
                              ? kivilo.inkSubtle
                              : selected
                              ? kivilo.accent
                              : kivilo.ink,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    Icon(
                      selected ? Icons.check_circle : Icons.circle_outlined,
                      size: 16,
                      color: !enabled
                          ? kivilo.hairline
                          : selected
                          ? kivilo.accent
                          : kivilo.inkSubtle,
                    ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: text.bodySmall?.copyWith(
                    color: !enabled
                        ? kivilo.inkSubtle
                        : selected
                        ? kivilo.ink
                        : kivilo.inkSecondary,
                    fontSize: 12,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DarkCompareToggle extends StatelessWidget {
  const _DarkCompareToggle({
    required this.compareMode,
    required this.onChanged,
  });

  final bool compareMode;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 260),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: const Color(0xFF1A1B20),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Padding(
          padding: const EdgeInsets.all(4),
          child: Stack(
            children: [
              Positioned.fill(
                child: AnimatedAlign(
                  duration: reduceMotion
                      ? Duration.zero
                      : const Duration(milliseconds: 180),
                  curve: Curves.easeOut,
                  alignment: compareMode
                      ? AlignmentDirectional.centerStart
                      : AlignmentDirectional.centerEnd,
                  child: FractionallySizedBox(
                    widthFactor: 0.5,
                    heightFactor: 1,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(999),
                      ),
                    ),
                  ),
                ),
              ),
              Row(
                children: [
                  Expanded(
                    child: _segment(
                      'Split',
                      active: compareMode,
                      onTap: () => onChanged(true),
                    ),
                  ),
                  Expanded(
                    child: _segment(
                      'Full',
                      active: !compareMode,
                      onTap: () => onChanged(false),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _segment(
    String label, {
    required bool active,
    required VoidCallback onTap,
  }) {
    return Semantics(
      button: true,
      selected: active,
      inMutuallyExclusiveGroup: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(999),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 40),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Text(
                  label,
                  maxLines: 1,
                  softWrap: false,
                  style: TextStyle(
                    color: active
                        ? Colors.black
                        : Colors.white.withValues(alpha: 0.68),
                    fontSize: 14,
                    fontWeight: active ? FontWeight.w600 : FontWeight.w500,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DarkSuggestionChip extends StatelessWidget {
  const _DarkSuggestionChip({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xFF1A1D24),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(99),
        side: const BorderSide(color: Color(0xFF2B303B)),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
          child: Center(
            widthFactor: 1,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text(
                label,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
