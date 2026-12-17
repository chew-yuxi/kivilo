import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:gal/gal.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/listing.dart';
import '../models/maintenance.dart';
import '../models/marketing_asset.dart';
import '../services/api.dart';
import '../services/app_review_prompt.dart';
import '../services/apple_billing.dart';
import '../services/photo_cache.dart';
import '../services/play_billing.dart';
import '../services/store_billing.dart';
import '../services/watermark_exporter.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';
import '../ui/page_context_title.dart';
import '../widgets/campaign_copy_kickoff_drawer.dart';
import 'batch_staging_composer_screen.dart';
import 'batch_staging_review_screen.dart';
import 'billing_screen.dart';
import 'branding_drawer.dart';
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
    this.billing,
    this.initialTab = 0,
    this.promptListingCopy = false,
    this.promptUploadOnOpen = false,
    this.imageProviderBuilder,
    this.bytesLoader,
    this.photoSaver,
    this.photoSharer,
    this.watermarkComposer,
    this.picker,
  });

  final String propertyId;
  final String? propertyAddress;
  final Api? api;
  final StoreBilling? billing;
  final int initialTab;
  final bool promptListingCopy;
  final bool promptUploadOnOpen;
  final MarketingImageProviderBuilder? imageProviderBuilder;
  final MarketingBytesLoader? bytesLoader;
  final PhotoLibrarySaver? photoSaver;
  final PhotoSharer? photoSharer;
  final WatermarkComposer? watermarkComposer;
  final ImagePicker? picker;

  @override
  State<MarketingPhotosScreen> createState() => _MarketingPhotosScreenState();
}

class _MarketingPhotosScreenState extends State<MarketingPhotosScreen>
    with WidgetsBindingObserver {
  static const _allRoomsFilter = '__all__';

  late final _api = widget.api ?? Api();
  StoreBilling? get _billing =>
      widget.billing ?? AppleBilling.current ?? PlayBilling.current;
  late Loading<MarketingWorkspace> _loading = _api.load(
    () => _api.marketingAssets(widget.propertyId),
    retainKey: 'marketing:${widget.propertyId}',
  );

  String _roomFilter = _allRoomsFilter;
  bool _uploading = false;
  int _uploadCompleted = 0;
  int _uploadTotal = 0;
  bool _savingAll = false;
  bool _deletingCampaign = false;
  bool _queueingBatch = false;
  bool _selectMode = false;
  final Set<String> _selectedIds = <String>{};
  String? _dismissedBatchId;
  String? _watchingBatchId;
  String _batchStyle = marketingStagingStyles.first;
  String _batchQuality = 'STANDARD';
  Timer? _pollTimer;
  bool _pollingNow = false;
  int _consecutivePollFailures = 0;
  bool _editorOpen = false;
  final Map<String, RoomDetection> _cachedDetections = <String, RoomDetection>{};
  int _savedCount = 0;
  int _saveTotal = 0;
  String? _agentName;
  late int _activeTab = widget.initialTab.clamp(0, 1);
  bool _draftSavedInSession = false;
  bool _uploadPromptDismissed = false;
  int _listingRevision = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadAgentName();
    unawaited(
      _loading.fresh
          .then((workspace) {
            _syncPollForWorkspace(workspace);
          })
          .catchError((_) {}),
    );
  }

  Future<void> _openCopyKickoff(MarketingWorkspace workspace) async {
    var draftSavedDuringSheet = false;
    final outcome = await showCampaignCopyKickoffDrawer(
      context,
      propertyId: widget.propertyId,
      propertyAddress: workspace.propertyAddress,
      country: workspace.country,
      api: _api,
      initialListingType: workspace.listingType,
      initialAskingPrice: workspace.listingAskingPrice,
      onDraftSaved: () {
        draftSavedDuringSheet = true;
        if (!mounted) return;
        setState(() {
          _draftSavedInSession = true;
          _listingRevision++;
        });
      },
    );
    if (!mounted) return;
    if (outcome == CampaignKickoffOutcome.savedContinuePhotos ||
        (outcome == null && draftSavedDuringSheet)) {
      if (!_draftSavedInSession) {
        setState(() {
          _draftSavedInSession = true;
          _listingRevision++;
        });
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Listing draft saved. Add photos whenever ready.'),
        ),
      );
    } else if (outcome == CampaignKickoffOutcome.savedOpenListing) {
      setState(() {
        if (!draftSavedDuringSheet) {
          _draftSavedInSession = true;
          _listingRevision++;
        }
        _activeTab = 1;
      });
    }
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
    _pollTimer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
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
    if (state == AppLifecycleState.resumed && mounted && !_editorOpen) {
      _consecutivePollFailures = 0;
      _syncPollForWorkspace(_loading.latest);
      if (_loading.latest?.stagingJobs.any((j) => j.isActive) ?? false) {
        unawaited(_silentPoll());
      }
    }
  }

  void _syncPollForWorkspace(MarketingWorkspace? workspace) {
    if (!mounted || _editorOpen) return;
    if (workspace == null) {
      _consecutivePollFailures += 1;
      if (_consecutivePollFailures >= 8 && _pollTimer != null) {
        _pollTimer?.cancel();
        _pollTimer = null;
      }
      return;
    }
    _consecutivePollFailures = 0;
    final summary = _latestBatchSummary(workspace);
    if (summary != null && summary.hasActive) {
      _watchingBatchId = summary.batchId;
    } else if (_watchingBatchId != null) {
      final watched = _watchingBatchId;
      _watchingBatchId = null;
      if (summary != null &&
          summary.batchId == watched &&
          !summary.hasActive &&
          summary.failed == 0 &&
          summary.completed > 0) {
        unawaited(
          AppReviewPrompt.maybeRequest(trigger: ReviewTrigger.stagingBatch),
        );
      }
    }
    final hasActive = workspace.stagingJobs.any((j) => j.isActive);
    if (hasActive && _pollTimer == null) {
      _pollTimer = Timer.periodic(
        const Duration(seconds: 3),
        (_) => unawaited(_silentPoll()),
      );
    } else if (!hasActive && _pollTimer != null) {
      _pollTimer?.cancel();
      _pollTimer = null;
    }
  }

  MarketingWorkspace _fallbackWorkspaceFromBatch(
    MarketingStagingBatchResult batch,
  ) => MarketingWorkspace(
    propertyId: widget.propertyId,
    propertyAddress:
        _loading.latest?.propertyAddress ?? widget.propertyAddress ?? '',
    country: _loading.latest?.country ?? 'SG',
    agencyId: _loading.latest?.agencyId,
    stagingEnabled: _loading.latest?.stagingEnabled ?? true,
    stagingUsage: batch.stagingUsage ?? _loading.latest?.stagingUsage,
    assets: _loading.latest?.assets ?? const [],
    stagingJobs: batch.jobs,
    branding: _loading.latest?.branding,
    listingType: _loading.latest?.listingType ?? 'RENT',
    listingAskingPrice: _loading.latest?.listingAskingPrice,
    hasListingDescription: _loading.latest?.hasListingDescription ?? false,
    floorPlans: _loading.latest?.floorPlans ?? const [],
    canEditFloorPlans: _loading.latest?.canEditFloorPlans ?? false,
  );

  Future<void> _silentPoll() async {
    if (!mounted || _pollingNow) return;
    _pollingNow = true;
    try {
      final fresh = await _refresh();
      _syncPollForWorkspace(fresh);
    } finally {
      _pollingNow = false;
    }
  }

  Future<MarketingWorkspace?> _refresh() async {
    final next = _api.load(
      () => _api.marketingAssets(widget.propertyId),
      savedFirst: false,
      retainKey: 'marketing:${widget.propertyId}',
    );
    setState(() => _loading = next);
    try {
      final fresh = await next.fresh;
      _syncPollForWorkspace(fresh);
      return fresh;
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

  Future<void> _openCampaignMenu() async {
    final workspace = _loading.latest;
    final allGroups = workspace == null
        ? const <StudioPhotoGroup>[]
        : buildStudioPhotoGroups(workspace.assets);
    final stagedCount = allGroups
        .where((g) => g.variants.any((v) => v.isStaged))
        .length;
    final address =
        workspace?.propertyAddress ??
        widget.propertyAddress ??
        'this property';
    final selected = await showKiviloDrawer<String>(
      context: context,
      builder: (drawerContext) {
        final kivilo = drawerContext.kivilo;
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  address,
                  style: Theme.of(drawerContext).textTheme.titleLarge,
                ),
                const SizedBox(height: 12),
                Card(
                  color: kivilo.surface,
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_activeTab == 0) ...[
                        ListTile(
                          leading: Icon(
                            Icons.camera_alt_outlined,
                            color: kivilo.ink,
                          ),
                          title: const Text('Take photo'),
                          subtitle: const Text(
                            'Capture a room directly with your camera',
                          ),
                          onTap: () => Navigator.pop(drawerContext, 'camera'),
                        ),
                        if (stagedCount > 0) ...[
                          const Divider(height: 1),
                          ListTile(
                            leading: Icon(
                              Icons.compare_arrows_outlined,
                              color: kivilo.ink,
                            ),
                            title: const Text('Review staged photos'),
                            subtitle: const Text(
                              'Compare before and after across rooms',
                            ),
                            onTap: () => Navigator.pop(drawerContext, 'review'),
                          ),
                        ],
                        if (allGroups.isNotEmpty) ...[
                          const Divider(height: 1),
                          ListTile(
                            leading: Icon(
                              Icons.check_circle_outline,
                              color: kivilo.ink,
                            ),
                            title: const Text('Select photos'),
                            subtitle: const Text(
                              'Pick specific shots to stage in a batch',
                            ),
                            onTap: () => Navigator.pop(drawerContext, 'select'),
                          ),
                        ],
                        const Divider(height: 1),
                      ],
                      ListTile(
                        leading: Icon(Icons.delete_outline, color: kivilo.red),
                        title: Text(
                          'Delete marketing campaign',
                          style: TextStyle(
                            color: kivilo.red,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        subtitle: const Text(
                          'Remove photos, staged copies, and tracked listing',
                        ),
                        onTap: () => Navigator.pop(drawerContext, 'delete'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
    if (!mounted || selected == null) return;
    if (selected == 'camera') {
      if (!_uploading && !_savingAll) {
        await _pickAndUpload(camera: true);
      }
      return;
    }
    if (selected == 'review') {
      if (workspace != null && stagedCount > 0 && !_savingAll && !_uploading) {
        await _openReviewScreen(workspace, allGroups);
      }
      return;
    }
    if (selected == 'select') {
      if (allGroups.isNotEmpty) {
        setState(() {
          _selectMode = true;
          _selectedIds.clear();
        });
      }
      return;
    }
    if (selected != 'delete') return;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: const Text('Delete marketing campaign?'),
        content: Text(
          'This removes all marketing photos, staged copies, and the public listing link and analytics for $address. Your property, tenancies, and handover reports stay intact.',
          style: Theme.of(drawerContext).textTheme.bodyMedium,
        ),
        actions: [
          OutlinedButton(
            onPressed: () => Navigator.pop(drawerContext, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: drawerContext.kivilo.red,
              foregroundColor: dark ? Colors.black : Colors.white,
            ),
            onPressed: () => Navigator.pop(drawerContext, true),
            child: const Text('Delete campaign'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _deletingCampaign = true);
    try {
      await _api.deleteMarketingCampaign(widget.propertyId);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Marketing campaign deleted')),
      );
      Navigator.of(context).pop();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(plainError(error))));
    } finally {
      if (mounted) setState(() => _deletingCampaign = false);
    }
  }

  Future<void> _pickAndUpload({
    required bool camera,
    String roomLabel = marketingAutoRoomLabel,
    bool openComposerForSingle = false,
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

    final workspace = _loading.latest;
    final openComposer =
        !camera &&
        workspace != null &&
        workspace.stagingEnabled &&
        (files.length >= 2 || (openComposerForSingle && files.isNotEmpty));
    if (openComposer) {
      final baseSortOrder =
          (workspace.assets.fold<int>(
                -1,
                (prev, asset) => math.max(prev, asset.sortOrder),
              )) +
          1;
      final outcome = await Navigator.push<BatchComposerOutcome>(
        context,
        kiviloModalRoute(
          (_) => BatchStagingComposerScreen(
            propertyId: widget.propertyId,
            workspace: workspace,
            api: _api,
            imageFor: _imageFor,
            onUpgrade: _billing != null ? _openUpgrade : null,
            onUpgradeInline: _billing != null ? _openUpgradeInline : null,
            initialFiles: files.take(30).toList(),
            uploadFile: (file, sortOrder) =>
                _uploadSingleFile(file, roomLabel, sortOrder: sortOrder),
            initialSortOrder: baseSortOrder,
            onAssetUploaded: (asset) {
              if (asset.roomDetection != null) {
                _cachedDetections[asset.id] = asset.roomDetection!;
              }
            },
            initialStyle: _batchStyle,
            initialQuality: _batchQuality,
          ),
        ),
      );
      if (!mounted) return;
      if (outcome != null) {
        _cachedDetections.addAll(outcome.uploadedDetections);
        _batchStyle = outcome.defaultStyle;
        _batchQuality = outcome.quality;
        setState(() {
          _selectMode = false;
          _selectedIds.clear();
          _dismissedBatchId = null;
        });
        final fresh = await _refresh();
        _syncPollForWorkspace(
          fresh ?? _fallbackWorkspaceFromBatch(outcome.batchResult),
        );
        if (!mounted) return;
        final count = outcome.batchResult.jobs.length;
        final photoWord = count == 1 ? 'photo' : 'photos';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Staging $count $photoWord in the background. Safe to leave and check later.',
            ),
          ),
        );
      } else {
        await _refresh();
      }
      return;
    }

    await _uploadFiles(files, roomLabel);
  }

  Future<void> _uploadFiles(List<XFile> files, String roomLabel) async {
    if (_uploading || _savingAll || files.isEmpty) return;

    setState(() {
      _uploading = true;
      _uploadCompleted = 0;
      _uploadTotal = files.length;
    });

    final baseSortOrder =
        (_loading.latest?.assets.fold<int>(
              -1,
              (prev, asset) => math.max(prev, asset.sortOrder),
            ) ??
            -1) +
        1;
    final uploadedAssets = <MarketingAsset>[];
    final failedFiles = <XFile>[];
    Object? firstUploadError;

    Future<(XFile, MarketingAsset?)> tryUpload(
      XFile file,
      int sortOrder,
    ) async {
      try {
        final asset = await _uploadSingleFile(
          file,
          roomLabel,
          sortOrder: sortOrder,
        );
        return (file, asset);
      } catch (error) {
        firstUploadError ??= error;
        return (file, null);
      }
    }

    try {
      for (var start = 0; start < files.length; start += 2) {
        final end = math.min(start + 2, files.length);
        final chunkResults = await Future.wait([
          for (var i = start; i < end; i++)
            tryUpload(files[i], baseSortOrder + i),
        ]);
        for (final (file, asset) in chunkResults) {
          if (asset != null) {
            uploadedAssets.add(asset);
            if (asset.roomDetection != null) {
              _cachedDetections[asset.id] = asset.roomDetection!;
            }
          } else {
            failedFiles.add(file);
          }
        }
      }

      final updated = uploadedAssets.isNotEmpty ? await _refresh() : null;
      if (!mounted) return;

      if (failedFiles.isNotEmpty) {
        final err = firstUploadError;
        final isUpgradeable =
            (err is ApiFailure && err.statusCode == 403) ||
            (err != null && isQuotaUpgradeError(err));
        final usage = _loading.latest?.stagingUsage;
        final canUpgrade = usage == null || usage.canUpgrade;
        final billing =
            widget.billing ?? AppleBilling.current ?? PlayBilling.current;
        final photoWord = files.length == 1 ? 'photo' : 'photos';
        final detail = err != null ? plainError(err) : null;
        final message = files.length == 1 && detail != null
            ? detail
            : detail != null
            ? 'Uploaded ${uploadedAssets.length} of ${files.length} $photoWord. ${failedFiles.length} failed: $detail'
            : 'Uploaded ${uploadedAssets.length} of ${files.length} $photoWord. ${failedFiles.length} failed.';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(message),
            action: isUpgradeable && canUpgrade && billing != null
                ? SnackBarAction(label: t.upgradeShort, onPressed: _openUpgrade)
                : SnackBarAction(
                    label: t.retry,
                    onPressed: () => _uploadFiles(failedFiles, roomLabel),
                  ),
          ),
        );
        return;
      }

      final firstUploaded = uploadedAssets.isNotEmpty
          ? uploadedAssets.first
          : null;
      if (updated != null && firstUploaded != null) {
        final groups = buildStudioPhotoGroups(updated.assets);
        if (uploadedAssets.length == 1) {
          final initialDetections = <String, RoomDetection>{
            if (firstUploaded.roomDetection != null)
              firstUploaded.id: firstUploaded.roomDetection!,
          };
          // Single shot jumps straight into darkroom editing as before.
          final idx = groups.indexWhere(
            (g) => g.original.id == firstUploaded.id,
          );
          if (idx >= 0) {
            final effectiveRoom = groups[idx].original.roomLabel;
            final String? initialHint = roomLabel == marketingAutoRoomLabel
                ? ((effectiveRoom.toLowerCase() == 'room' ||
                          effectiveRoom.toLowerCase() == 'auto')
                      ? 'Tap Room above to set the room name'
                      : 'Detected as $effectiveRoom, tap name to edit')
                : null;
            await _openEditor(
              updated,
              groups,
              idx,
              initialHint: initialHint,
              initialDetection: firstUploaded.roomDetection,
              initialDetections: initialDetections,
            );
          }
        } else {
          final uploadedIds = uploadedAssets.map((a) => a.id).toSet();
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Uploaded ${uploadedAssets.length} photos'),
            ),
          );
          final usage = updated.stagingUsage;
          final canOpenBatch =
              updated.stagingEnabled &&
              (usage == null || usage.unlimited || usage.remaining >= 1);
          if (canOpenBatch && mounted) {
            await _openBatchComposer(
              updated,
              groups,
              preselectedIds: uploadedIds,
            );
          }
        }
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

  Future<MarketingAsset> _uploadSingleFile(
    XFile file,
    String roomLabel, {
    int? sortOrder,
  }) async {
    try {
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
      return await _api.registerMarketingAsset(
        widget.propertyId,
        assetId: target.assetId,
        storagePath: target.storagePath,
        mimeType: mime,
        roomLabel: roomLabel,
        sortOrder: sortOrder,
      );
    } finally {
      if (mounted && _uploading) {
        setState(() => _uploadCompleted += 1);
      }
    }
  }

  String get _uploadButtonLabel {
    if (!_uploading) return 'Add photos';
    if (_uploadTotal <= 1) return t.marketingUploading;
    final current = math.min(_uploadCompleted + 1, _uploadTotal);
    return 'Uploading $current of $_uploadTotal...';
  }

  Future<void> _confirmAndSaveAll(
    MarketingWorkspace workspace,
    List<StudioPhotoGroup> visibleGroups,
  ) async {
    if (_savingAll || _uploading || visibleGroups.isEmpty) return;
    final count = visibleGroups.length;
    final photoWord = count == 1 ? 'photo' : 'photos';
    final hasStaged = visibleGroups.any((g) => g.heroAsset.isStaged);
    var includeBranding = false;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => KiviloDrawer(
          title: Text('Save $count $photoWord'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Saves ${count == 1 ? 'this photo' : 'all $count $photoWord'} in the current view to your phone photo library.',
                style: Theme.of(sheetContext).textTheme.bodyMedium,
              ),
              if (hasStaged) ...[
                const SizedBox(height: 12),
                KiviloNotice(
                  tone: KiviloTone.info,
                  child: Text(t.marketingStagedDisclosure),
                ),
              ],
              const SizedBox(height: 12),
              InkWell(
                onTap: () =>
                    setSheetState(() => includeBranding = !includeBranding),
                borderRadius: BorderRadius.circular(10),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Include branding watermark',
                          style: Theme.of(sheetContext).textTheme.titleSmall,
                        ),
                      ),
                      Switch.adaptive(
                        value: includeBranding,
                        activeTrackColor: sheetContext.kivilo.ctaBg,
                        onChanged: (value) =>
                            setSheetState(() => includeBranding = value),
                      ),
                    ],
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
              onPressed: () => Navigator.pop(sheetContext, includeBranding),
              child: Text('Save $count $photoWord'),
            ),
          ],
        ),
      ),
    );
    if (confirmed == null || !mounted) return;
    await _runSaveAll(
      workspace,
      visibleGroups,
      includeBranding: confirmed,
    );
  }

  Future<void> _runSaveAll(
    MarketingWorkspace workspace,
    List<StudioPhotoGroup> targetGroups, {
    required bool includeBranding,
    Set<String>? savedAssetIds,
  }) async {
    if (_savingAll || _uploading || targetGroups.isEmpty) return;
    final doneIds = savedAssetIds ?? <String>{};
    setState(() {
      _savingAll = true;
      _savedCount = doneIds.length;
      _saveTotal = targetGroups.length;
    });
    try {
      Uint8List? logoBytes;
      final logoUrl = workspace.branding?.logoUrl;
      if (includeBranding && logoUrl != null && logoUrl.isNotEmpty) {
        try {
          logoBytes = await _bytesFor(logoUrl);
        } catch (_) {
          logoBytes = null;
        }
      }
      for (var i = 0; i < targetGroups.length; i++) {
        final asset = targetGroups[i].heroAsset;
        if (doneIds.contains(asset.id)) continue;
        final photoBytes = await _bytesFor(asset.url);
        final options = WatermarkOptions(
          agentName: _agentName,
          branding: workspace.branding,
          logoBytes: logoBytes,
          country: workspace.country,
          includeBranding: includeBranding,
          isVirtuallyStaged: asset.isStaged,
        );
        await _savePhotoBytes(
          photoBytes: photoBytes,
          options: options,
          filePrefix: 'Kivilo-Marketing-${i + 1}',
          composer: widget.watermarkComposer,
          saver: widget.photoSaver,
        );
        doneIds.add(asset.id);
        if (mounted) setState(() => _savedCount = doneIds.length);
      }
      if (mounted) {
        final count = targetGroups.length;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Saved $count ${count == 1 ? 'photo' : 'photos'}'),
          ),
        );
      }
    } catch (error) {
      if (mounted) {
        final message = error is GalException
            ? _galErrorMessage(error)
            : plainError(error);
        final total = targetGroups.length;
        final photoWord = total == 1 ? 'photo' : 'photos';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Saved ${doneIds.length} of $total $photoWord. $message'),
            action: SnackBarAction(
              label: t.retry,
              onPressed: () => _runSaveAll(
                workspace,
                targetGroups,
                includeBranding: includeBranding,
                savedAssetIds: doneIds,
              ),
            ),
          ),
        );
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
    Map<String, RoomDetection> initialDetections = const {},
  }) async {
    final floorPlanRooms = <String>[];
    final seenRooms = <String>{};
    for (final plan in workspace.floorPlans) {
      for (final pin in plan.pins) {
        final label = pin.label.trim();
        final norm = label.toLowerCase();
        if (label.isNotEmpty && seenRooms.add(norm)) {
          floorPlanRooms.add(label);
        }
      }
    }
    _editorOpen = true;
    _pollTimer?.cancel();
    _pollTimer = null;
    try {
      await Navigator.of(context).push<void>(
        kiviloMediaRoute(
          (_) => PhotoStudioEditorScreen(
            propertyId: widget.propertyId,
            workspace: workspace,
            groups: groups,
            initialIndex: index,
            api: _api,
            billing:
                widget.billing ?? AppleBilling.current ?? PlayBilling.current,
            imageFor: _imageFor,
            bytesFor: _bytesFor,
            onWorkspaceChanged: _refresh,
            agentName: _agentName,
            photoSaver: widget.photoSaver,
            photoSharer: widget.photoSharer,
            watermarkComposer: widget.watermarkComposer,
            initialHint: initialHint,
            initialDetection: initialDetection,
            initialDetections: {..._cachedDetections, ...initialDetections},
            extraRoomPresets: floorPlanRooms,
          ),
        ),
      );
    } finally {
      _editorOpen = false;
    }
    if (mounted) await _refresh();
  }

  String _usageSummary(StagingUsage usage) {
    if (usage.unlimited) return 'Unlimited staging';
    if (usage.needsMoreSeats) {
      return 'Seats needed';
    }
    if (usage.hasBonusCredits) {
      return t.stagingTotalCreditsLeftBadge(usage.remaining);
    }
    if (usage.isTrial) {
      return usage.remaining > 0
          ? t.stagingFreeTrialCreditsBadge(usage.remaining)
          : t.stagingTrialUsedBadge;
    }
    return t.stagingCreditsLeftBadge(usage.remaining, usage.limit);
  }

  Future<void> _openUpgrade() async {
    final billing = _billing;
    if (billing == null || !mounted) return;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: _api,
          billing: billing,
          initialWorkspace: _loading.latest?.agencyId ?? 'personal',
        ),
      ),
    );
    if (mounted) await _refresh();
  }

  Future<StagingUsage?> _openUpgradeInline() async {
    final billing = _billing;
    if (billing == null || !mounted) return null;
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => BillingScreen(
          api: _api,
          billing: billing,
          initialWorkspace: _loading.latest?.agencyId ?? 'personal',
        ),
      ),
    );
    if (!mounted) return null;
    final fresh = await _refresh();
    return fresh?.stagingUsage;
  }

  Future<void> _openBatchComposer(
    MarketingWorkspace workspace,
    List<StudioPhotoGroup> allGroups, {
    Set<String>? preselectedIds,
  }) async {
    if (_queueingBatch || allGroups.isEmpty) return;
    if (!workspace.stagingEnabled) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Virtual staging is not enabled on this server yet.'),
        ),
      );
      return;
    }

    final outcome = await Navigator.push<BatchComposerOutcome>(
      context,
      kiviloModalRoute(
        (_) => BatchStagingComposerScreen(
          propertyId: widget.propertyId,
          workspace: workspace,
          api: _api,
          imageFor: _imageFor,
          onUpgrade: _billing != null ? _openUpgrade : null,
          onUpgradeInline: _billing != null ? _openUpgradeInline : null,
          initialGroups: allGroups,
          preselectedIds: preselectedIds,
          initialStyle: _batchStyle,
          initialQuality: _batchQuality,
        ),
      ),
    );
    if (outcome == null || !mounted) return;
    _batchStyle = outcome.defaultStyle;
    _batchQuality = outcome.quality;
    setState(() {
      _selectMode = false;
      _selectedIds.clear();
      _dismissedBatchId = null;
    });
    final fresh = await _refresh();
    _syncPollForWorkspace(
      fresh ?? _fallbackWorkspaceFromBatch(outcome.batchResult),
    );
    if (!mounted) return;
    final count = outcome.batchResult.jobs.length;
    final photoWord = count == 1 ? 'photo' : 'photos';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          'Staging $count $photoWord in the background. Safe to leave and check later.',
        ),
      ),
    );
  }

  Future<void> _openReviewScreen(
    MarketingWorkspace workspace,
    List<StudioPhotoGroup> allGroups, {
    Set<String>? focusSourceIds,
  }) async {
    final stagedGroups = allGroups
        .where((g) => g.variants.any((v) => v.isStaged))
        .toList();
    if (stagedGroups.isEmpty) return;
    final focused = focusSourceIds != null && focusSourceIds.isNotEmpty
        ? stagedGroups
              .where((g) => focusSourceIds.contains(g.original.id))
              .toList()
        : stagedGroups;
    final targets = focused.isNotEmpty ? focused : stagedGroups;

    _editorOpen = true;
    _pollTimer?.cancel();
    _pollTimer = null;
    final List<StudioPhotoGroup>? chosen;
    try {
      chosen = await Navigator.push<List<StudioPhotoGroup>>(
        context,
        kiviloMediaRoute(
          (_) => BatchStagingReviewScreen(
            propertyId: widget.propertyId,
            workspace: workspace,
            stagedGroups: targets,
            api: _api,
            imageFor: _imageFor,
            billing:
                widget.billing ?? AppleBilling.current ?? PlayBilling.current,
            onRefreshWorkspace: _refresh,
            onBatchQueued: () async {
              if (!mounted) return;
              setState(() => _dismissedBatchId = null);
              await _refresh();
            },
          ),
        ),
      );
    } finally {
      _editorOpen = false;
    }
    if (mounted) _syncPollForWorkspace(_loading.latest);
    if (chosen == null || chosen.isEmpty || !mounted) return;
    await _confirmAndSaveAll(_loading.latest ?? workspace, chosen);
  }

  Future<void> _enqueueBatch(
    List<String> assetIds, {
    required String style,
    required String quality,
    List<BatchStagingItem>? items,
  }) async {
    if (_queueingBatch || (assetIds.isEmpty && (items == null || items.isEmpty))) {
      return;
    }
    setState(() => _queueingBatch = true);
    try {
      final batch = await _api.stageMarketingBatch(
        widget.propertyId,
        assetIds: items == null ? assetIds.take(30).toList() : const [],
        style: items == null ? style : null,
        items: items?.take(30).toList(),
        quality: quality,
      );
      if (!mounted) return;
      setState(() {
        _selectMode = false;
        _selectedIds.clear();
        _dismissedBatchId = null;
      });
      final fresh = await _refresh();
      _syncPollForWorkspace(fresh ?? _fallbackWorkspaceFromBatch(batch));
      if (!mounted) return;
      final count = batch.jobs.length;
      final photoWord = count == 1 ? 'photo' : 'photos';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Staging $count $photoWord in the background. Safe to leave and check later.',
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      final is403 = error is ApiFailure && error.statusCode == 403;
      if (is403) await _refresh();
      if (!mounted) return;
      final usage = _loading.latest?.stagingUsage;
      final canUpgrade = usage == null || usage.canUpgrade;
      final billing =
          widget.billing ?? AppleBilling.current ?? PlayBilling.current;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(plainError(error)),
          action: is403 && canUpgrade && billing != null
              ? SnackBarAction(label: t.upgradeShort, onPressed: _openUpgrade)
              : null,
        ),
      );
    } finally {
      if (mounted) setState(() => _queueingBatch = false);
    }
  }

  _BatchProgressSummary? _latestBatchSummary(MarketingWorkspace workspace) {
    if (workspace.stagingJobs.isEmpty) return null;
    final grouped = <String, List<MarketingStagingJob>>{};
    for (final job in workspace.stagingJobs) {
      grouped.putIfAbsent(job.batchId, () => []).add(job);
    }
    List<MarketingStagingJob>? chosen;
    for (final list in grouped.values) {
      if (list.any((j) => j.isActive)) {
        chosen = list;
        break;
      }
      chosen ??= list;
    }
    if (chosen == null || chosen.isEmpty) return null;
    final completedJobs = chosen.where((j) => j.isCompleted).toList();
    final failedJobs = chosen.where((j) => j.isFailed).toList();
    final active = chosen.where((j) => j.isActive).length;
    final styles = {for (final j in chosen) j.style};
    return _BatchProgressSummary(
      batchId: chosen.first.batchId,
      style: chosen.first.style,
      mixedStyles: styles.length > 1,
      qualityTier: chosen.first.qualityTier,
      total: chosen.length,
      completed: completedJobs.length,
      completedSourceIds: completedJobs.map((j) => j.sourceAssetId).toList(),
      failed: failedJobs.length,
      failedSourceIds: failedJobs.map((j) => j.sourceAssetId).toList(),
      failedItems: [
        for (final j in failedJobs)
          BatchStagingItem(assetId: j.sourceAssetId, style: j.style),
      ],
      hasActive: active > 0,
    );
  }

  Map<String, MarketingStagingJob> _latestJobsBySource(
    MarketingWorkspace workspace,
  ) {
    final map = <String, MarketingStagingJob>{};
    for (final job in workspace.stagingJobs) {
      final current = map[job.sourceAssetId];
      if (current == null) {
        map[job.sourceAssetId] = job;
      } else if (!current.isActive && job.isActive) {
        map[job.sourceAssetId] = job;
      } else if (current.isActive && job.isProcessing) {
        map[job.sourceAssetId] = job;
      }
    }
    return map;
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      backgroundColor: kivilo.canvas,
      appBar: AppBar(
        centerTitle: false,
        toolbarHeight: 72,
        title: StreamBuilder<MarketingWorkspace>(
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) => PageContextTitle(
            title: t.marketingPhotos,
            contextLabel:
                snapshot.data?.propertyAddress ??
                widget.propertyAddress ??
                t.newProperty,
          ),
        ),
        actions: [
          IconButton(
            tooltip: 'Campaign options',
            onPressed: (_uploading || _savingAll || _deletingCampaign)
                ? null
                : _openCampaignMenu,
            icon: const Icon(Icons.more_horiz),
          ),
        ],
      ),
      bottomNavigationBar: AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        alignment: Alignment.bottomCenter,
        child: _activeTab == 0
            ? StreamBuilder<MarketingWorkspace>(
                initialData: _loading.latest,
                stream: _loading.stream,
                builder: (context, snapshot) {
                  final workspace = snapshot.data;
                  final allGroups = workspace == null
                      ? const <StudioPhotoGroup>[]
                      : buildStudioPhotoGroups(workspace.assets);
                  final showUploadOnboarding =
                      widget.promptUploadOnOpen &&
                      !_uploadPromptDismissed &&
                      (workspace == null || allGroups.isEmpty);
                  if (showUploadOnboarding) {
                    return const SizedBox.shrink();
                  }
                  return DecoratedBox(
                    decoration: BoxDecoration(
                      color: kivilo.canvas,
                      border: Border(
                        top: BorderSide(color: kivilo.hairline),
                      ),
                    ),
                    child: KiviloActionFooter(
                      child: _selectMode
                          ? FilledButton.icon(
                              onPressed:
                                  (_selectedIds.isEmpty ||
                                      _queueingBatch ||
                                      workspace == null)
                                  ? null
                                  : () => _openBatchComposer(
                                      workspace,
                                      allGroups,
                                      preselectedIds: Set.of(_selectedIds),
                                    ),
                              icon: const Icon(Icons.bolt_outlined, size: 18),
                              label: Text(
                                _queueingBatch
                                    ? 'Queueing...'
                                    : 'Stage ${_selectedIds.length} ${_selectedIds.length == 1 ? 'photo' : 'photos'}',
                              ),
                            )
                          : allGroups.isNotEmpty && workspace != null
                          ? KiviloButtonRow(
                              children: [
                                FilledButton.icon(
                                  onPressed:
                                      (_uploading ||
                                          _savingAll ||
                                          _queueingBatch)
                                      ? null
                                      : () => _openBatchComposer(
                                          workspace,
                                          allGroups,
                                        ),
                                  icon: const Icon(
                                    Icons.bolt_outlined,
                                    size: 18,
                                  ),
                                  label: Text(
                                    _queueingBatch
                                        ? 'Queueing...'
                                        : 'Stage photos',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                OutlinedButton.icon(
                                  onPressed:
                                      (_uploading ||
                                          _savingAll ||
                                          _queueingBatch)
                                      ? null
                                      : () => _pickAndUpload(camera: false),
                                  icon: const Icon(
                                    Icons.add_photo_alternate_outlined,
                                    size: 18,
                                  ),
                                  label: Text(
                                    _uploadButtonLabel,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            )
                          : KiviloButtonRow(
                              children: [
                                FilledButton.icon(
                                  onPressed: (_uploading || _savingAll)
                                      ? null
                                      : () => _pickAndUpload(camera: false),
                                  icon: const Icon(
                                    Icons.add_photo_alternate_outlined,
                                    size: 18,
                                  ),
                                  label: Text(
                                    _uploadButtonLabel,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                OutlinedButton.icon(
                                  onPressed: (_uploading || _savingAll)
                                      ? null
                                      : () => _pickAndUpload(camera: true),
                                  icon: const Icon(
                                    Icons.camera_alt_outlined,
                                    size: 18,
                                  ),
                                  label: const Text(
                                    'Take photo',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                    ),
                  );
                },
              )
            : const SizedBox.shrink(),
      ),
      body: Column(
        children: [
          KiviloViewTabs(
            labels: const ['Photos', 'Listing'],
            selected: _activeTab,
            onChanged: (tab) => setState(() => _activeTab = tab),
          ),
          Expanded(
            child: IndexedStack(
              index: _activeTab,
              children: [
                KiviloContent(
                  maxWidth: 1000,
                  child: StreamBuilder<MarketingWorkspace>(
                    initialData: _loading.latest,
                    stream: _loading.stream,
                    builder: (context, snapshot) {
                      final refusal =
                          snapshot.hasError &&
                          snapshot.error is ApiFailure &&
                          const {401, 403, 404}.contains(
                            (snapshot.error as ApiFailure).statusCode,
                          );
                      if (snapshot.hasError && (!snapshot.hasData || refusal)) {
                        return KiviloMessage(
                          icon: Icons.cloud_off_outlined,
                          title: t.couldNotOpenThisProperty,
                          body: plainError(snapshot.error!),
                          actionLabel: t.retry,
                          onAction: _refresh,
                        );
                      }
                      if (!snapshot.hasData) {
                        return const KiviloListSkeleton(rows: 4);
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
                        final unstagedIds = [
                          for (final g in allGroups)
                            if (!g.variants.any((v) => v.isStaged))
                              g.original.id,
                        ];
                        final usage = workspace.stagingUsage;
                        final batchSummary = _latestBatchSummary(workspace);
                        final jobsBySource = _latestJobsBySource(workspace);
                        final showUploadOnboarding =
                            widget.promptUploadOnOpen &&
                            !_uploadPromptDismissed &&
                            allGroups.isEmpty;

                        return RefreshIndicator(
                          onRefresh: _refresh,
                          child: ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: kiviloScreenPadding,
                            children: [
                              if (showUploadOnboarding) ...[
                                Card(
                                  color: kivilo.surface,
                                  elevation: 0,
                                  margin: EdgeInsets.zero,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.all(20),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        Icon(
                                          Icons.add_photo_alternate_outlined,
                                          size: 36,
                                          color: kivilo.accent,
                                        ),
                                        const SizedBox(height: 12),
                                        Text(
                                          'Add your listing photos',
                                          style: Theme.of(context)
                                              .textTheme
                                              .titleLarge
                                              ?.copyWith(
                                                fontWeight: FontWeight.w700,
                                              ),
                                          textAlign: TextAlign.center,
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          'Pick up to 30 photos at once. Kivilo detects each room automatically so you can stage in one tap.',
                                          style: Theme.of(context)
                                              .textTheme
                                              .bodyMedium
                                              ?.copyWith(
                                                color: kivilo.inkSecondary,
                                              ),
                                          textAlign: TextAlign.center,
                                        ),
                                        const SizedBox(height: 18),
                                        FilledButton.icon(
                                          onPressed: (_uploading || _savingAll)
                                              ? null
                                              : () => _pickAndUpload(
                                                  camera: false,
                                                  openComposerForSingle: true,
                                                ),
                                          icon: const Icon(
                                            Icons.add_photo_alternate_outlined,
                                            size: 18,
                                          ),
                                          label: Text(
                                            _uploading
                                                ? _uploadButtonLabel
                                                : 'Pick photos (up to 30)',
                                          ),
                                        ),
                                        const SizedBox(height: 10),
                                        OutlinedButton.icon(
                                          style: OutlinedButton.styleFrom(
                                            side: BorderSide(
                                              color: kivilo.hairline,
                                            ),
                                          ),
                                          onPressed: (_uploading || _savingAll)
                                              ? null
                                              : () => _pickAndUpload(
                                                  camera: true,
                                                ),
                                          icon: const Icon(
                                            Icons.camera_alt_outlined,
                                            size: 18,
                                          ),
                                          label: const Text('Take a photo'),
                                        ),
                                        const SizedBox(height: 4),
                                        Center(
                                          child: TextButton(
                                            style: TextButton.styleFrom(
                                              backgroundColor:
                                                  Colors.transparent,
                                              foregroundColor:
                                                  kivilo.inkSecondary,
                                              minimumSize: const Size(44, 44),
                                              tapTargetSize:
                                                  MaterialTapTargetSize
                                                      .shrinkWrap,
                                            ),
                                            onPressed: () => setState(
                                              () => _uploadPromptDismissed =
                                                  true,
                                            ),
                                            child: const Text('Skip for now'),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 16),
                              ],
                              // Quiet gallery header row: status on left, Save all on right
                              if (_selectMode)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 6,
                                  ),
                                  decoration: BoxDecoration(
                                    color: kivilo.surface,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: Wrap(
                                    alignment: WrapAlignment.spaceBetween,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    spacing: 6,
                                    runSpacing: 4,
                                    children: [
                                      Text(
                                        '${_selectedIds.length} selected',
                                        style: Theme.of(context)
                                            .textTheme
                                            .titleSmall
                                            ?.copyWith(
                                              fontWeight: FontWeight.w700,
                                              fontFeatures: const [
                                                FontFeature.tabularFigures(),
                                              ],
                                            ),
                                      ),
                                      Wrap(
                                        spacing: 2,
                                        children: [
                                          if (unstagedIds.isNotEmpty)
                                            TextButton(
                                              style: TextButton.styleFrom(
                                                minimumSize: const Size(0, 40),
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      horizontal: 10,
                                                    ),
                                                tapTargetSize:
                                                    MaterialTapTargetSize
                                                        .shrinkWrap,
                                              ),
                                              onPressed: () => setState(() {
                                                _selectedIds
                                                  ..clear()
                                                  ..addAll(
                                                    unstagedIds.take(30),
                                                  );
                                              }),
                                              child: Text(
                                                'Unstaged (${unstagedIds.length})',
                                                style: const TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ),
                                          TextButton(
                                            style: TextButton.styleFrom(
                                              minimumSize: const Size(0, 40),
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                    horizontal: 10,
                                                  ),
                                              tapTargetSize:
                                                  MaterialTapTargetSize
                                                      .shrinkWrap,
                                            ),
                                            onPressed: () => setState(() {
                                              _selectedIds
                                                ..clear()
                                                ..addAll(
                                                  allGroups
                                                      .take(30)
                                                      .map(
                                                        (g) => g.original.id,
                                                      ),
                                                );
                                            }),
                                            child: const Text(
                                              'All',
                                              style: TextStyle(
                                                fontSize: 13,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ),
                                          TextButton(
                                            style: TextButton.styleFrom(
                                              minimumSize: const Size(0, 40),
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                    horizontal: 10,
                                                  ),
                                              tapTargetSize:
                                                  MaterialTapTargetSize
                                                      .shrinkWrap,
                                            ),
                                            onPressed: () => setState(() {
                                              _selectMode = false;
                                              _selectedIds.clear();
                                            }),
                                            child: const Text(
                                              'Done',
                                              style: TextStyle(
                                                fontSize: 13,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                )
                              else if (!showUploadOnboarding)
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.center,
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            [
                                              '${allGroups.length} ${allGroups.length == 1 ? 'shot' : 'shots'}',
                                              if (stagedCount > 0)
                                                '$stagedCount staged',
                                            ].join(', '),
                                            style: Theme.of(context)
                                                .textTheme
                                                .titleSmall
                                                ?.copyWith(
                                                  fontWeight: FontWeight.w700,
                                                  fontFeatures: const [
                                                    FontFeature.tabularFigures(),
                                                  ],
                                                ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            [
                                              if (usage != null)
                                                _usageSummary(usage),
                                              'Lighting enhance free',
                                            ].join(', '),
                                            style: Theme.of(context)
                                                .textTheme
                                                .bodySmall
                                                ?.copyWith(
                                                  color: kivilo.inkSecondary,
                                                  fontFeatures: const [
                                                    FontFeature.tabularFigures(),
                                                  ],
                                                ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    if (visible.isNotEmpty) ...[
                                      const SizedBox(width: 12),
                                      OutlinedButton.icon(
                                        style: OutlinedButton.styleFrom(
                                          minimumSize: const Size(0, 40),
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 12,
                                            vertical: 6,
                                          ),
                                          tapTargetSize:
                                              MaterialTapTargetSize.shrinkWrap,
                                        ),
                                        onPressed: (_savingAll || _uploading)
                                            ? null
                                            : () => _confirmAndSaveAll(
                                                workspace,
                                                visible,
                                              ),
                                        icon: const Icon(
                                          Icons.save_alt,
                                          size: 16,
                                        ),
                                        label: Text(
                                          _savingAll
                                              ? 'Saving ${math.min(_savedCount + 1, _saveTotal)}/$_saveTotal...'
                                              : 'Save all',
                                          style: const TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                              if (usage != null &&
                                  usage.isTrial &&
                                  usage.remaining <= 0) ...[
                                const SizedBox(height: 10),
                                Material(
                                  color: kivilo.amberSoft,
                                  borderRadius: BorderRadius.circular(10),
                                  clipBehavior: Clip.antiAlias,
                                  child: InkWell(
                                    onTap: _billing != null
                                        ? _openUpgrade
                                        : null,
                                    child: ConstrainedBox(
                                      constraints: BoxConstraints(
                                        minHeight: _billing != null ? 44 : 0,
                                      ),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 12,
                                          vertical: 8,
                                        ),
                                        child: Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                t.stagingTrialUsedUpgradeBanner,
                                                style: Theme.of(context)
                                                    .textTheme
                                                    .labelMedium
                                                    ?.copyWith(
                                                      color: kivilo.amber,
                                                      fontWeight:
                                                          FontWeight.w700,
                                                    ),
                                              ),
                                            ),
                                            if (_billing != null) ...[
                                              const SizedBox(width: 6),
                                              Icon(
                                                Icons.chevron_right,
                                                size: 18,
                                                color: kivilo.amber,
                                              ),
                                            ],
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                              if (batchSummary != null &&
                                  (batchSummary.hasActive ||
                                      batchSummary.batchId !=
                                          _dismissedBatchId)) ...[
                                const SizedBox(height: 12),
                                _StagingProgressBanner(
                                  summary: batchSummary,
                                  busy: _queueingBatch,
                                  country: workspace.country,
                                  onReview:
                                      batchSummary.completedSourceIds.isEmpty
                                      ? null
                                      : () => _openReviewScreen(
                                          workspace,
                                          allGroups,
                                          focusSourceIds: batchSummary
                                              .completedSourceIds
                                              .toSet(),
                                        ),
                                  onRetryFailed:
                                      batchSummary.failedItems.isEmpty
                                      ? null
                                      : () => _enqueueBatch(
                                          batchSummary.failedSourceIds,
                                          style: batchSummary.style,
                                          quality: batchSummary.qualityTier,
                                          items: batchSummary.failedItems,
                                        ),
                                  onDismiss: batchSummary.hasActive
                                      ? null
                                      : () => setState(
                                          () => _dismissedBatchId =
                                              batchSummary.batchId,
                                        ),
                                ),
                              ],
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
                                        checkmarkColor: dark
                                            ? kivilo.pillActiveFg
                                            : kivilo.ink,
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
                                          checkmarkColor: dark
                                              ? kivilo.pillActiveFg
                                              : kivilo.ink,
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
                              if (visible.isEmpty && !showUploadOnboarding)
                                Card(
                                  child: Padding(
                                    padding: const EdgeInsets.all(24),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        Icon(
                                          Icons.photo_camera_outlined,
                                          size: 40,
                                          color: kivilo.accent,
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
                                        if (!workspace.hasListingDescription &&
                                            !_draftSavedInSession) ...[
                                          const SizedBox(height: 16),
                                          OutlinedButton.icon(
                                            onPressed: () =>
                                                _openCopyKickoff(workspace),
                                            icon: const Icon(
                                              Icons.description_outlined,
                                              size: 18,
                                            ),
                                            label: Text(
                                              workspace.country == 'MY'
                                                  ? 'Draft listing copy (free)'
                                                  : 'Draft listing copy & nearby MRT (free)',
                                            ),
                                          ),
                                        ],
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
                                          latestJob:
                                              jobsBySource[group.original.id],
                                          selectMode: _selectMode,
                                          selected: _selectedIds.contains(
                                            group.original.id,
                                          ),
                                          onLongPress: () {
                                            HapticFeedback.mediumImpact();
                                            setState(() {
                                              _selectMode = true;
                                              if (_selectedIds.contains(
                                                group.original.id,
                                              )) {
                                                _selectedIds.remove(
                                                  group.original.id,
                                                );
                                              } else if (_selectedIds.length <
                                                  30) {
                                                _selectedIds.add(
                                                  group.original.id,
                                                );
                                              }
                                            });
                                          },
                                          onTap: _selectMode
                                              ? () {
                                                  HapticFeedback.selectionClick();
                                                  setState(() {
                                                    if (_selectedIds.contains(
                                                      group.original.id,
                                                    )) {
                                                      _selectedIds.remove(
                                                        group.original.id,
                                                      );
                                                    } else if (_selectedIds
                                                            .length <
                                                        30) {
                                                      _selectedIds.add(
                                                        group.original.id,
                                                      );
                                                    }
                                                  });
                                                }
                                              : () => _openEditor(
                                                  workspace,
                                                  allGroups,
                                                  fullIndex >= 0
                                                      ? fullIndex
                                                      : 0,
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
                KiviloContent(
                  maxWidth: 840,
                  child: ListingBlastSection(
                    key: ValueKey('listing-${widget.propertyId}-$_listingRevision'),
                    propertyId: widget.propertyId,
                    api: _api,
                    freshOnly: _listingRevision > 0,
                    billing:
                        widget.billing ??
                        AppleBilling.current ??
                        PlayBilling.current,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _BatchProgressSummary {
  const _BatchProgressSummary({
    required this.batchId,
    required this.style,
    required this.mixedStyles,
    required this.qualityTier,
    required this.total,
    required this.completed,
    required this.completedSourceIds,
    required this.failed,
    required this.failedSourceIds,
    required this.failedItems,
    required this.hasActive,
  });

  final String batchId;
  final String style;
  final bool mixedStyles;
  final String qualityTier;
  final int total;
  final int completed;
  final List<String> completedSourceIds;
  final int failed;
  final List<String> failedSourceIds;
  final List<BatchStagingItem> failedItems;
  final bool hasActive;

  int get done => completed + failed;
}

class _StagingProgressBanner extends StatelessWidget {
  const _StagingProgressBanner({
    required this.summary,
    required this.busy,
    this.country = 'SG',
    this.onReview,
    this.onRetryFailed,
    this.onDismiss,
  });

  final _BatchProgressSummary summary;
  final bool busy;
  final String country;
  final VoidCallback? onReview;
  final VoidCallback? onRetryFailed;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final photoWord = summary.total == 1 ? 'photo' : 'photos';
    final progressValue = summary.total > 0
        ? (summary.done / summary.total).clamp(0.05, 1.0)
        : 0.1;
    final styleLabel = summary.mixedStyles
        ? 'Mixed styles'
        : marketingStagingStyleLabel(summary.style, country: country);

    final String title;
    final String subtitle;
    final Color barColor;
    if (summary.hasActive) {
      title =
          'Staging ${math.min(summary.done + 1, summary.total)} of ${summary.total} $photoWord';
      subtitle =
          '$styleLabel. Runs in the background. Safe to leave, we will notify you when done.';
      barColor = kivilo.ctaBg;
    } else if (summary.failed == 0) {
      title = summary.completed == 1
          ? 'Staged photo ready'
          : 'All ${summary.completed} staged photos ready';
      subtitle = styleLabel;
      barColor = kivilo.green;
    } else {
      title =
          '${summary.completed} of ${summary.total} staged, ${summary.failed} skipped (credits refunded)';
      subtitle = styleLabel;
      barColor = kivilo.amber;
    }

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: kivilo.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: summary.hasActive ? kivilo.accent : kivilo.hairline,
          width: summary.hasActive ? 1.2 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        fontFeatures: const [FontFeature.tabularFigures()],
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
              if (onDismiss != null)
                IconButton(
                  tooltip: t.dismissLabel,
                  constraints: const BoxConstraints(
                    minWidth: 44,
                    minHeight: 44,
                  ),
                  onPressed: onDismiss,
                  icon: Icon(Icons.close, size: 18, color: kivilo.inkSubtle),
                ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: summary.hasActive ? progressValue : 1.0,
              minHeight: 5,
              backgroundColor: kivilo.surfaceRaised,
              color: barColor,
            ),
          ),
          if (!summary.hasActive && (onReview != null || onRetryFailed != null)) ...[
            const SizedBox(height: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (onReview != null)
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 44),
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                    ),
                    onPressed: busy ? null : onReview,
                    icon: const Icon(Icons.compare_arrows_outlined, size: 16),
                    label: Text(
                      'Review & export (${summary.completedSourceIds.length})',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                if (onReview != null && onRetryFailed != null)
                  const SizedBox(height: 8),
                if (onRetryFailed != null)
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size(0, 44),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                    ),
                    onPressed: busy ? null : onRetryFailed,
                    icon: const Icon(Icons.replay, size: 16),
                    label: Text(
                      'Retry ${summary.failed}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
            ),
          ],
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
    this.onLongPress,
    this.latestJob,
    this.selectMode = false,
    this.selected = false,
  });

  final StudioPhotoGroup group;
  final ImageProvider imageProvider;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;
  final MarketingStagingJob? latestJob;
  final bool selectMode;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final hero = group.heroAsset;
    final lookCount = group.allLooks.length;
    final statusLabel = hero.isStaged
        ? 'Staged'
        : hero.isEnhanced
        ? 'HDR'
        : 'Original';

    final job = latestJob;
    final jobIsActive = job != null && job.isActive;
    final showJobFailed =
        job != null &&
        job.isFailed &&
        !group.variants.any(
          (v) =>
              v.isStaged && v.createdAt.compareTo(job.createdAt) >= 0,
        );

    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: selectMode && selected
            ? BorderSide(color: kivilo.accent, width: 2.0)
            : BorderSide.none,
      ),
      child: InkWell(
        onTap: onTap,
        onLongPress: onLongPress,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image(
                    image: ResizeImage.resizeIfNeeded(
                      (MediaQuery.sizeOf(context).width *
                              MediaQuery.devicePixelRatioOf(context) /
                              2)
                          .round()
                          .clamp(180, 720),
                      null,
                      imageProvider,
                    ),
                    fit: BoxFit.cover,
                    frameBuilder: kiviloImageFadeFrameBuilder,
                    errorBuilder: (_, _, _) => Container(
                      color: kivilo.surfaceRaised,
                      alignment: Alignment.center,
                      child: Icon(
                        Icons.broken_image_outlined,
                        color: kivilo.inkSubtle,
                      ),
                    ),
                  ),
                  if (selectMode)
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        width: 24,
                        height: 24,
                        decoration: BoxDecoration(
                          color: selected
                              ? Colors.white
                              : Colors.black.withValues(alpha: 0.55),
                          shape: BoxShape.circle,
                        ),
                        alignment: Alignment.center,
                        child: Icon(
                          selected
                              ? Icons.check_circle
                              : Icons.circle_outlined,
                          size: 22,
                          color: selected ? kivilo.accent : Colors.white,
                        ),
                      ),
                    )
                  else if (jobIsActive || showJobFailed)
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: showJobFailed
                              ? kivilo.amber
                              : Colors.black.withValues(alpha: 0.8),
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (job.isQueued) ...[
                              const Icon(
                                Icons.schedule_rounded,
                                size: 11,
                                color: Colors.white,
                              ),
                              const SizedBox(width: 4),
                            ],
                            Text(
                              job.isProcessing
                                  ? 'Staging...'
                                  : job.isQueued
                                  ? 'Queued'
                                  : 'Skipped',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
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
                            ? kivilo.ctaBg
                            : KiviloColors.ink.withValues(alpha: 0.78),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        statusLabel,
                        style: TextStyle(
                          color: hero.isStaged ? kivilo.ctaFg : Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  if (job != null && job.isProcessing)
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 0,
                      child: LinearProgressIndicator(
                        minHeight: 3,
                        backgroundColor: Colors.black.withValues(alpha: 0.35),
                        color: kivilo.ctaBg,
                      ),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 8, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          group.original.roomLabel,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.titleSmall
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        if (lookCount > 1)
                          Text(
                            '$lookCount looks',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(
                                  color: kivilo.inkSecondary,
                                  fontSize: 12,
                                  fontFeatures: const [
                                    FontFeature.tabularFigures(),
                                  ],
                                ),
                          ),
                      ],
                    ),
                  ),
                  Icon(
                    Icons.chevron_right,
                    size: 16,
                    color: kivilo.inkSubtle,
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
class BeforeAfterComparisonViewer extends StatefulWidget {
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
  State<BeforeAfterComparisonViewer> createState() =>
      _BeforeAfterComparisonViewerState();
}

class _BeforeAfterComparisonViewerState
    extends State<BeforeAfterComparisonViewer> {
  late final ValueNotifier<double> _split = ValueNotifier<double>(
    widget.split.clamp(0.05, 0.95).toDouble(),
  );

  @override
  void didUpdateWidget(covariant BeforeAfterComparisonViewer oldWidget) {
    super.didUpdateWidget(oldWidget);
    final next = widget.split.clamp(0.05, 0.95).toDouble();
    if ((next - _split.value).abs() > 0.001) {
      _split.value = next;
    }
  }

  @override
  void dispose() {
    _split.dispose();
    super.dispose();
  }

  void _updateFromDx(double dx, double width) {
    if (width <= 0) return;
    _split.value = (dx / width).clamp(0.05, 0.95).toDouble();
  }

  void _commitSplit() => widget.onSplitChanged(_split.value);

  @override
  Widget build(BuildContext context) {
    final ratio = widget.aspectRatio.clamp(0.5, 2.0).toDouble();
    final beforeWidget = Image(
      image: widget.beforeImage,
      fit: BoxFit.contain,
      frameBuilder: (_, child, frame, wasSync) {
        if (wasSync || frame != null) return child;
        return const _ComparisonPlaceholder(alignment: Alignment.center);
      },
      errorBuilder: (_, _, _) => const _ComparisonError(),
    );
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
                    _updateFromDx(details.localPosition.dx, width),
                onHorizontalDragEnd: (_) => _commitSplit(),
                onHorizontalDragCancel: _commitSplit,
                onTapUp: (details) {
                  _updateFromDx(details.localPosition.dx, width);
                  _commitSplit();
                },
                child: RepaintBoundary(
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      const ColoredBox(color: Color(0xFF1A1F2B)),
                      Image(
                        image: widget.afterImage,
                        fit: BoxFit.contain,
                        frameBuilder: (_, child, frame, wasSync) {
                          if (wasSync || frame != null) return child;
                          return _ComparisonPlaceholder(
                            alignment: Alignment(
                              ((_split.value + 1.0) / 2.0) * 2.0 - 1.0,
                              0,
                            ),
                          );
                        },
                        errorBuilder: (_, _, _) => const _ComparisonError(),
                      ),
                      ValueListenableBuilder<double>(
                        valueListenable: _split,
                        child: beforeWidget,
                        builder: (context, clamped, child) {
                          final dividerX = width * clamped;
                          return Stack(
                            fit: StackFit.expand,
                            children: [
                              ClipRect(
                                clipper: _LeftSplitClipper(clamped),
                                child: child,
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
                                        color: Colors.black.withValues(
                                          alpha: 0.28,
                                        ),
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
                            ],
                          );
                        },
                      ),
                      Positioned(
                        top: 10,
                        left: 10,
                        child: _DarkPill(label: widget.beforeLabel),
                      ),
                      Positioned(
                        top: 10,
                        right: 10,
                        child: _DarkPill(label: widget.afterLabel),
                      ),
                    ],
                  ),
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
              Flexible(
                child: Text(
                  'Loading photo...',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                  ),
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
    this.api,
    this.imageFor,
    this.bytesFor,
    this.loadLogoBytes,
    this.photoSaver,
    this.photoSharer,
    this.watermarkComposer,
    this.onBrandingUpdated,
  });

  final MarketingAsset asset;
  final MarketingWorkspace workspace;
  final String? agentName;
  final ImageProvider imageProvider;
  final Future<Uint8List> Function() loadBytes;
  final Api? api;
  final ImageProvider Function(String url)? imageFor;
  final Future<Uint8List> Function(String url)? bytesFor;
  final Future<Uint8List> Function()? loadLogoBytes;
  final PhotoLibrarySaver? photoSaver;
  final PhotoSharer? photoSharer;
  final WatermarkComposer? watermarkComposer;
  final ValueChanged<AgentBranding>? onBrandingUpdated;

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
  late AgentBranding? _branding = widget.workspace.branding;

  bool get _busy => _activeAction != null;

  bool get _isBrandingEmpty {
    final branding = _branding;
    if (branding == null) return true;
    final hasName = branding.agencyName.trim().isNotEmpty;
    final hasLogo = branding.logoUrl?.trim().isNotEmpty ?? false;
    return !hasName && !hasLogo;
  }

  ImageProvider? _logoImageProvider() {
    final url = _branding?.logoUrl?.trim();
    if (url == null || url.isEmpty) return null;
    if (widget.imageFor != null) {
      final candidate = widget.imageFor!(url);
      if (candidate is! StoredNetworkImage) return candidate;
    }
    return NetworkImage(url);
  }

  WatermarkOptions _buildOptions({Uint8List? logoBytes}) => WatermarkOptions(
    agentName: widget.agentName,
    branding: _branding,
    logoBytes: logoBytes,
    country: widget.workspace.country,
    placement: _placement,
    opacity: _opacity,
    isVirtuallyStaged: widget.asset.isStaged,
    includeBranding: _includeBranding,
  );

  Future<void> _editBranding() async {
    if (_busy) return;
    final saved = await showKiviloDrawer<AgentBranding>(
      context: context,
      builder: (_) => BrandingDrawer(
        api: widget.api ?? Api(),
        current: _branding,
        agentName: widget.agentName,
        country: widget.workspace.country,
      ),
    );
    if (saved == null || !mounted) return;
    setState(() => _branding = saved);
    widget.onBrandingUpdated?.call(saved);
  }

  Future<void> _export({required bool share}) async {
    if (_busy) return;
    setState(() {
      _activeAction = share ? 'share' : 'save';
      _error = null;
    });
    try {
      final photoBytes = await widget.loadBytes();
      Uint8List? logoBytes;
      final logoUrl = _branding?.logoUrl?.trim();
      if (_includeBranding && logoUrl != null && logoUrl.isNotEmpty) {
        try {
          if (widget.bytesFor != null) {
            logoBytes = await widget.bytesFor!(logoUrl);
          } else if (widget.loadLogoBytes != null) {
            logoBytes = await widget.loadLogoBytes!();
          }
        } catch (_) {
          logoBytes = null;
        }
      }
      final options = _buildOptions(logoBytes: logoBytes);
      if (share) {
        final address = widget.workspace.propertyAddress.trim();
        final room = widget.asset.roomLabel.trim();
        final shareText = [
          if (address.isNotEmpty) address,
          if (room.isNotEmpty) room,
        ].join(', ');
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
        final savedMessage = _includeBranding
            ? t.marketingExportSaved
            : 'Photo saved';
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
        ).showSnackBar(SnackBar(content: Text(savedMessage)));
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
    final kivilo = context.kivilo;
    final lines = _buildOptions().lines;
    final logoImage = _logoImageProvider();
    final hasPreviewWatermark =
        _includeBranding &&
        (lines.isNotEmpty ||
            (_placement != WatermarkPlacement.diagonal && logoImage != null));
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
      title: Text(_includeBranding ? t.marketingExportTitle : 'Export photo'),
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
                          bottom: 10,
                          right: 10,
                          child: _DarkPill(label: 'Virtually staged'),
                        ),
                      if (hasPreviewWatermark)
                        _WatermarkPreviewOverlay(
                          lines: lines,
                          logoImage: logoImage,
                          placement: _placement,
                          opacity: _opacity,
                          reserveStagedBottom:
                              widget.asset.isStaged &&
                              _placement == WatermarkPlacement.bottomRight,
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
                      'Include branding watermark',
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                  ),
                  Switch.adaptive(
                    value: _includeBranding,
                    activeTrackColor: kivilo.ctaBg,
                    onChanged: _busy
                        ? null
                        : (value) => setState(() => _includeBranding = value),
                  ),
                ],
              ),
            ),
          ),
          if (_includeBranding && _isBrandingEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'No agency branding saved yet.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                  TextButton(
                    style: kiviloTertiaryStyle(context).copyWith(
                      minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
                      padding: const WidgetStatePropertyAll(
                        EdgeInsets.symmetric(horizontal: 10),
                      ),
                    ),
                    onPressed: _busy ? null : _editBranding,
                    child: const Text('Edit branding'),
                  ),
                ],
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
              activeColor: kivilo.accent,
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
    this.logoImage,
    this.reserveStagedBottom = false,
  });

  final List<String> lines;
  final WatermarkPlacement placement;
  final double opacity;
  final ImageProvider? logoImage;
  final bool reserveStagedBottom;

  @override
  Widget build(BuildContext context) {
    final textColumn = lines.isEmpty
        ? null
        : Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var i = 0; i < lines.length; i++)
                Text(
                  lines[i],
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: i == 0 ? 11 : 10,
                    fontWeight: i == 0 ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
            ],
          );

    final Widget content;
    if (placement != WatermarkPlacement.diagonal && logoImage != null) {
      content = Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 42, maxHeight: 28),
            child: Image(
              image: logoImage!,
              fit: BoxFit.contain,
              errorBuilder: (_, _, _) => const SizedBox.shrink(),
            ),
          ),
          if (textColumn != null) ...[
            const SizedBox(width: 8),
            Flexible(child: textColumn),
          ],
        ],
      );
    } else {
      content = textColumn ?? const SizedBox.shrink();
    }

    final pill = Opacity(
      opacity: opacity.clamp(0.35, 1.0),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: KiviloColors.ink.withValues(alpha: 0.8),
          borderRadius: BorderRadius.circular(8),
        ),
        child: content,
      ),
    );

    if (placement == WatermarkPlacement.diagonal) {
      return Center(child: Transform.rotate(angle: -math.pi / 7, child: pill));
    }
    return Positioned(
      bottom:
          placement == WatermarkPlacement.bottomRight && reserveStagedBottom
          ? 44
          : 10,
      right: placement == WatermarkPlacement.bottomRight ? 10 : null,
      left: placement == WatermarkPlacement.bottomLeft ? 10 : null,
      child: pill,
    );
  }
}
