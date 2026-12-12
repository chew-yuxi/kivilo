import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import '../l10n/l10n.dart';
import '../models/floor_plan.dart';
import '../models/inspection.dart';
import '../services/api.dart';
import '../services/apple_billing.dart';
import '../services/kivilo_auth.dart';
import '../services/play_billing.dart';
import '../services/product_events.dart';
import '../services/store_billing.dart';
import '../services/capture_backend.dart';
import '../services/capture_queue.dart';
import '../services/capture_store.dart';
import '../ui/check_in_reference_view.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_format.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_routes.dart';
import '../ui/kivilo_skeleton.dart';
import '../ui/kivilo_theme.dart';
import '../ui/marked_network_photo.dart';
import '../ui/page_context_title.dart';
import '../ui/photo_gallery_viewer.dart';
import '../widgets/floor_plan_map.dart';
import 'capture_screen.dart';
import 'photo_mark_screen.dart';
import 'video_screen.dart';
import '../services/photo_cache.dart';

class RoomScreen extends StatefulWidget {
  const RoomScreen({
    super.key,
    required this.inspectionId,
    required this.roomId,
    required this.editable,
    this.property,
    this.inspectionKind,
    this.walkthroughRooms = const [],
    this.floorPlans = const [],
    this.propertyId,
    this.api,
    this.queue,
    this.ownerId,
    this.supportDirectory,
    this.billing,
  });

  final String inspectionId;
  final String roomId;
  final bool editable;
  final String? property;
  final String? inspectionKind;

  /// All rooms of this inspection in walkthrough order, so Step 4 can jump
  /// straight to the next unreviewed room in one tap.
  final List<RoomSummary> walkthroughRooms;
  final List<PropertyFloorPlan> floorPlans;
  final String? propertyId;
  final Api? api;
  final CaptureQueue? queue;
  final String? ownerId;
  final Future<Directory> Function()? supportDirectory;
  final StoreBilling? billing;

  @override
  State<RoomScreen> createState() => _RoomScreenState();
}

class _RoomScreenState extends State<RoomScreen> {
  late final _api = widget.api ?? Api();
  late final _evidenceBackend = RoutingEvidenceBackend(_api.dio);

  /// Signed URLs kept across refreshes so thumbnails do not flash, but only while the
  /// kept URL itself has time left. Its expiry is read from the URL, never from when it
  /// was shown: the copy saved on this phone opens the screen with links that died
  /// hours ago, and timing those from the moment they appeared kept them over the
  /// server's fresh ones, so every photo stayed broken after a restart.
  final Map<String, String> _captureUrls = {};

  String _stable(String key, String fresh) {
    final kept = _captureUrls[key];
    final until = kept == null ? null : _signedUntil(kept);
    if (until != null &&
        until.isAfter(DateTime.now().add(const Duration(minutes: 10)))) {
      return kept!;
    }
    _captureUrls[key] = fresh;
    return fresh;
  }

  /// Reads expiry from S3/R2 SigV4 query parameters (`X-Amz-Date` + `X-Amz-Expires`)
  /// or a legacy JWT `token` query parameter; returns null if unreadable.
  static DateTime? _signedUntil(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null) return null;
    final amzDate = uri.queryParameters['X-Amz-Date'];
    final amzExpires = int.tryParse(uri.queryParameters['X-Amz-Expires'] ?? '');
    if (amzDate != null && amzExpires != null) {
      final match = RegExp(r'^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$').firstMatch(amzDate);
      if (match != null) {
        final issued = DateTime.utc(
          int.parse(match.group(1)!),
          int.parse(match.group(2)!),
          int.parse(match.group(3)!),
          int.parse(match.group(4)!),
          int.parse(match.group(5)!),
          int.parse(match.group(6)!),
        );
        return issued.add(Duration(seconds: amzExpires));
      }
    }
    final parts = uri.queryParameters['token']?.split('.');
    if (parts == null || parts.length != 3) return null;
    final Object? claims;
    try {
      claims = jsonDecode(
        utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
      );
    } on FormatException {
      return null;
    }
    final exp = claims is Map<String, dynamic> ? claims['exp'] : null;
    return exp is int ? DateTime.fromMillisecondsSinceEpoch(exp * 1000) : null;
  }

  late Loading<RoomDetail> _loading = _api.load(
    _load,
    retainKey: 'room:${widget.inspectionId}:${widget.roomId}',
  );
  bool _busy = false;
  bool _addingItem = false;

  /// Lines picked for one condition change, in this room only.
  bool _selecting = false;
  final _selected = <String>{};
  bool _newestFirst = true;

  /// The check-in reference starts closed, as on the web, so the inventory is what the
  /// inspector lands on; each copied row carries its own check-in line anyway.
  bool _showCheckIn = false;

  /// Calm, dismissible 4-step walkthrough guide state (session-local).
  /// Step 0: confirm/rename room, 1: wide shots, 2: items in order, 3: review & next room.
  /// Step 2 walks `room.items` in the Inventory list's own order.
  bool _guideDismissed = false;
  int? _guideStep;
  final Set<String> _checkedItemIds = <String>{};
  String? _focusedItemId;
  String? _error;

  /// A line with its own close-up stays checked when the room is reopened. Next item
  /// and Same as check-in save nothing, so those ticks last only while it is open.
  bool _itemChecked(InventoryItem item) =>
      _checkedItemIds.contains(item.id) || item.evidenceCaptureIds.isNotEmpty;

  List<EvidenceCapture> _wideRoomPhotos(RoomDetail room) {
    final linked = {for (final item in room.items) ...item.evidenceCaptureIds};
    return [
      for (final capture in room.captures)
        if (capture.kind == 'PHOTO' && !linked.contains(capture.id)) capture,
    ];
  }

  int _initialGuideStep(RoomDetail room) {
    if (room.status == 'PENDING' && room.captures.isEmpty) return 0;
    if (_wideRoomPhotos(room).length < 2) return 1;
    if (room.items.isNotEmpty && room.items.every(_itemChecked)) return 3;
    return 2;
  }

  RoomSummary? get _nextUnreviewedRoom {
    final rooms = widget.walkthroughRooms;
    if (rooms.isEmpty) return null;
    final currentIndex = rooms.indexWhere((room) => room.id == widget.roomId);
    if (currentIndex >= 0) {
      for (var i = currentIndex + 1; i < rooms.length; i++) {
        if (!rooms[i].reviewed) return rooms[i];
      }
      for (var i = 0; i < currentIndex; i++) {
        if (!rooms[i].reviewed) return rooms[i];
      }
      return null;
    }
    for (final room in rooms) {
      if (room.id != widget.roomId && !room.reviewed) return room;
    }
    return null;
  }

  void _openNextRoom(RoomSummary next) {
    final updatedRooms = [
      for (final room in widget.walkthroughRooms)
        room.id == widget.roomId
            ? RoomSummary(
                id: room.id,
                name: room.name,
                status: 'REVIEWED',
                items: room.items,
                photos: room.photos,
                videos: room.videos,
                previews: room.previews,
              )
            : room,
    ];
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => RoomScreen(
          inspectionId: widget.inspectionId,
          roomId: next.id,
          editable: widget.editable,
          property: widget.property,
          inspectionKind: widget.inspectionKind,
          walkthroughRooms: updatedRooms,
          floorPlans: widget.floorPlans,
          propertyId: widget.propertyId,
          api: _api,
          queue: widget.queue,
          ownerId: widget.ownerId,
          supportDirectory: widget.supportDirectory,
        ),
      ),
    );
  }

  Future<void> _showFloorPlanSheet() async {
    if (widget.floorPlans.isEmpty) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheetCtx) {
        final kivilo = sheetCtx.kivilo;
        final text = Theme.of(sheetCtx).textTheme;
        return SafeArea(
          child: SingleChildScrollView(
            padding: kiviloScreenPadding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(t.floorPlansTitle, style: text.titleLarge),
                          const SizedBox(height: 2),
                          Text(
                            t.floorPlanSwitchRoom,
                            style: text.bodySmall?.copyWith(
                              color: kivilo.inkSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: t.close,
                      onPressed: () => Navigator.pop(sheetCtx),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
                const SizedBox(height: kiviloHeadingGap),
                FloorPlanMapWidget(
                  propertyId: widget.propertyId ?? '',
                  floorPlans: widget.floorPlans,
                  canEdit: false,
                  showActions: false,
                  api: _api,
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _reviewAndOpenNext(RoomDetail room, RoomSummary next) async {
    if (room.items.isEmpty) {
      await _nothingToRecord(room);
    } else {
      await _reviewRoom();
    }
    if (!mounted) return;
    final latest = await _loading.fresh.catchError((_) => room);
    if (mounted && latest.status == 'REVIEWED') {
      _openNextRoom(next);
    }
  }

  Future<RoomDetail> _load() async {
    final fresh = await _api.room(widget.inspectionId, widget.roomId);
    final captures = [
      for (final capture in fresh.captures)
        EvidenceCapture(
          id: capture.id,
          kind: capture.kind,
          url: _stable(capture.id, capture.url),
          posterUrl: capture.posterUrl == null
              ? null
              : _stable('poster:${capture.id}', capture.posterUrl!),
          clientId: capture.clientId,
          note: capture.note,
          annotations: capture.annotations,
        ),
    ];
    final checkIn = fresh.checkIn;
    return RoomDetail(
      id: fresh.id,
      name: fresh.name,
      status: fresh.status,
      items: fresh.items,
      captures: captures,
      canRecordVideo: fresh.canRecordVideo,
      hasUnstampedCaptures: fresh.hasUnstampedCaptures,
      checkIn: checkIn == null
          ? null
          : CheckInReference(
              baselineId: checkIn.baselineId,
              conductedAt: checkIn.conductedAt,
              lines: checkIn.lines,
              photos: [
                for (final photo in checkIn.photos)
                  CheckInPhoto(
                    id: photo.id,
                    url: _stable(photo.id, photo.url),
                    posterUrl: photo.posterUrl == null
                        ? null
                        : _stable('poster:${photo.id}', photo.posterUrl!),
                    caption: photo.caption,
                    update: photo.update,
                    annotations: photo.annotations,
                  ),
              ],
            ),
    );
  }

  Future<RoomDetail> _refresh() {
    final next = _api.load(
      _load,
      savedFirst: false,
      retainKey: 'room:${widget.inspectionId}:${widget.roomId}',
    );
    setState(() {
      _loading = next;
    });
    return next.fresh;
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
      if (mounted) await _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _capture() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CaptureScreen(
          inspectionId: widget.inspectionId,
          roomId: widget.roomId,
          api: _api,
          queue: widget.queue,
          ownerId: widget.ownerId,
          supportDirectory: widget.supportDirectory,
          editable: widget.editable,
          billing:
              widget.billing ?? AppleBilling.current ?? PlayBilling.current,
        ),
      ),
    );
    if (!mounted) return;
    final room = await _refresh();
    if (!mounted) return;
    final step = _guideStep ?? _initialGuideStep(room);
    if (step == 1 && _wideRoomPhotos(room).length >= 2) {
      setState(() => _guideStep = 2);
    }
  }

  Future<String?> _evidenceAction(EvidenceCapture capture) =>
      showKiviloDrawer<String>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: Text(
            capture.kind == 'PHOTO' ? t.photoActions : t.videoActions,
          ),
          content: Column(
            children: [
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.open_in_full),
                title: Text(t.preview),
                subtitle: Text(t.previewDetail),
                onTap: () => Navigator.pop(context, 'preview'),
              ),
              if (widget.editable) ...[
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.notes_outlined),
                  title: Text(t.editNote),
                  subtitle: Text(t.noteHint),
                  onTap: () => Navigator.pop(context, 'note'),
                ),
                if (capture.kind == 'PHOTO')
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.gesture_outlined),
                    title: Text(t.markPhoto),
                    subtitle: Text(t.markPhotoDetail),
                    onTap: () => Navigator.pop(context, 'mark'),
                  ),
                const Divider(),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    Icons.delete_outline,
                    color: context.kivilo.red,
                  ),
                  title: Text(
                    t.deleteMedia,
                    style: TextStyle(color: context.kivilo.red),
                  ),
                  onTap: () => Navigator.pop(context, 'delete'),
                ),
              ],
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: Text(t.close),
            ),
          ],
        ),
      );

  Future<void> _openEvidenceActions(EvidenceCapture capture) async {
    if (!widget.editable) {
      await _handleEvidenceAction(capture, 'preview');
      return;
    }
    while (mounted) {
      final action = await _evidenceAction(capture);
      if (!mounted || action == null) return;
      if (action != 'note') {
        await _handleEvidenceAction(capture, action);
        return;
      }
      final result = await showKiviloDrawer<_EvidenceNoteResult>(
        context: context,
        builder: (_) => _EvidenceNoteDrawer(initial: capture.note),
      );
      if (!mounted || result == null) return;
      if (result.returnToActions) continue;
      if (result.note != null) {
        await _run(
          () => _evidenceBackend.updateNote(
            widget.inspectionId,
            capture.id,
            result.note!.trim().isEmpty ? null : result.note!.trim(),
          ),
        );
      }
      return;
    }
  }

  List<EvidenceCapture> _roomCaptures = const [];

  Future<void> _handleEvidenceAction(
    EvidenceCapture capture,
    String action, {
    List<EvidenceCapture>? gallery,
  }) async {
    if (action == 'preview') {
      if (capture.kind == 'VIDEO') {
        await Navigator.push<void>(
          context,
          kiviloMediaRoute(
            (_) => VideoScreen.network(url: capture.url),
          ),
        );
      } else {
        final source = (gallery ?? _roomCaptures)
            .where((item) => item.kind == 'PHOTO')
            .toList();
        final photos = source.isEmpty ? [capture] : source;
        final initialIndex = photos.indexWhere((item) => item.id == capture.id);
        await openPhotoGallery(
          context,
          initialIndex: initialIndex < 0 ? 0 : initialIndex,
          photos: [
            for (var i = 0; i < photos.length; i++)
              GalleryPhoto(
                url: photos[i].url,
                posterUrl: photos[i].posterUrl,
                annotations: photos[i].annotations,
                title: photos[i].note?.trim().isNotEmpty == true
                    ? photos[i].note
                    : t.photoNumber(i + 1),
              ),
          ],
        );
      }
      return;
    }
    if (action == 'mark') {
      final result = await Navigator.push<PhotoMarksResult>(
        context,
        kiviloMediaRoute(
          (_) => PhotoMarkScreen(
            image: StoredNetworkImage(capture.url),
            placeholder: capture.posterUrl == null
                ? null
                : StoredNetworkImage(capture.posterUrl!),
            annotations: capture.annotations,
          ),
        ),
      );
      if (result != null) {
        await _run(
          () => _evidenceBackend.annotate(
            widget.inspectionId,
            capture.id,
            result.annotations,
          ),
        );
      }
      return;
    }
    if (action == 'delete') {
      final confirmed = await showKiviloDrawer<bool>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: Text(
            capture.kind == 'PHOTO' ? t.deletePhotoTitle : t.deleteVideoTitle,
          ),
          content: Text(t.thisRemovesItFromTheRoomAnd),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              style: kiviloDangerFilled,
              child: Text(t.delete),
            ),
          ],
        ),
      );
      if (confirmed == true) {
        unawaited(HapticFeedback.mediumImpact());
        await _run(
          () => _evidenceBackend.deleteCapture(widget.inspectionId, capture.id),
        );
      }
    }
  }

  Future<bool> _editItem(
    InventoryItem item,
    List<EvidenceCapture> captures,
  ) async {
    final canLinkExistingMedia =
        captures.isEmpty ||
        await _mediaUploaded(captures.map((capture) => capture.id));
    // A capture may have finished uploading just before this drawer opened.
    // Start the optional media selector from that committed attachment state.
    final latest = canLinkExistingMedia && captures.isNotEmpty
        ? await _api.room(widget.inspectionId, widget.roomId)
        : null;
    if (!mounted) return false;
    final saved = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => ItemEditor(
        item: latest == null
            ? item
            : latest.items.firstWhere((current) => current.id == item.id),
        captures: latest?.captures ?? captures,
        canLinkExistingMedia: canLinkExistingMedia,
        onSave: (data) => _api.updateItem(widget.inspectionId, item.id, data),
      ),
    );
    return saved == true;
  }

  Future<void> _openItem(InventoryItem item) async {
    setState(() {
      _checkedItemIds.add(item.id);
      _focusedItemId = item.id;
    });
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => CaptureScreen(
          inspectionId: widget.inspectionId,
          roomId: widget.roomId,
          itemId: item.id,
          itemName: item.name,
          api: _api,
          onEditItem: _editItem,
          queue: widget.queue,
          ownerId: widget.ownerId,
          supportDirectory: widget.supportDirectory,
          editable: widget.editable,
          billing:
              widget.billing ?? AppleBilling.current ?? PlayBilling.current,
        ),
      ),
    );
    if (!mounted) return;
    final room = await _refresh();
    if (!mounted) return;
    final step = _guideStep ?? _initialGuideStep(room);
    if (step == 2) {
      final next = room.items
          .where((candidate) => !_itemChecked(candidate))
          .firstOrNull;
      setState(() {
        if (room.items.isNotEmpty && next == null) {
          _focusedItemId = null;
          _guideStep = 3;
        } else {
          _focusedItemId = next?.id;
        }
      });
    }
  }

  Future<void> _addItem() async {
    if (_busy || _addingItem) return;
    _addingItem = true;
    InventoryItem? added;
    List<EvidenceCapture> captures = const [];
    await _run(() async {
      final id = await _api.addItem(widget.inspectionId, widget.roomId);
      final room = await _load();
      added = room.items.firstWhere((item) => item.id == id);
      captures = room.captures;
    });
    if (!mounted || added == null) {
      if (mounted) setState(() => _addingItem = false);
      return;
    }
    try {
      final saved = await _editItem(added!, captures);
      if (!mounted) return;
      if (!saved) {
        await _run(() => _api.deleteItem(widget.inspectionId, added!.id));
        return;
      }
      final updated = await _load();
      final named = updated.items.firstWhere(
        (item) => item.id == added!.id,
        orElse: () => added!,
      );
      if (mounted) await _openItem(named);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _addingItem = false);
    }
  }

  Future<void> _duplicateItem(InventoryItem item) => _run(() async {
    await _api.duplicateItem(widget.inspectionId, item.id);
  });

  static const _conditions = {
    'NEW': 'New',
    'GOOD': 'Good',
    'FAIR': 'Fair',
    'POOR': 'Poor',
    'DAMAGED': 'Damaged',
    'MISSING': 'Missing',
    'WORN': 'Worn',
  };

  /// One condition for the selected lines, after the inspector confirms exactly which.
  Future<void> _setCondition(RoomDetail room) async {
    final count = _selected.length;
    final condition = await showKiviloDrawer<String>(
      context: context,
      builder: (context) {
        String? chosen;
        return StatefulBuilder(
          builder: (context, setDrawerState) => KiviloDrawer(
            title: Text(
              'Set condition for $count ${count == 1 ? t.line : t.lines}',
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  count == 1
                      ? 'Only the selected line in ${room.name} changes.'
                      : 'Only the selected lines in ${room.name} change.',
                ),
                RadioGroup<String>(
                  groupValue: chosen,
                  onChanged: (value) => setDrawerState(() => chosen = value),
                  child: Column(
                    children: [
                      for (final entry in _conditions.entries)
                        RadioListTile<String>(
                          value: entry.key,
                          title: Text(entry.value),
                          contentPadding: EdgeInsets.zero,
                        ),
                    ],
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: Text(t.cancel),
              ),
              FilledButton(
                onPressed: chosen == null
                    ? null
                    : () => Navigator.pop(context, chosen),
                child: Text(
                  chosen == null
                      ? t.setCondition
                      : 'Set to ${_conditions[chosen]}',
                ),
              ),
            ],
          ),
        );
      },
    );
    if (condition == null || !mounted) return;
    await _run(() async {
      await _api.setItemsCondition(
        widget.inspectionId,
        widget.roomId,
        _selected.toList(),
        condition,
      );
      if (mounted) {
        setState(() {
          _selecting = false;
          _selected.clear();
        });
      }
    });
  }

  /// Apply one note across every selected item in this room.
  Future<void> _setNoteForSelected(RoomDetail room) async {
    final count = _selected.length;
    final existingNoteCount = room.items
        .where(
          (item) =>
              _selected.contains(item.id) &&
              (item.notes?.trim().isNotEmpty ?? false),
        )
        .length;
    final note = await showKiviloDrawer<String>(
      context: context,
      builder: (_) => _BulkNoteDrawer(
        count: count,
        existingNoteCount: existingNoteCount,
      ),
    );
    if (note == null || note.isEmpty || !mounted) return;
    final ids = _selected.toList();
    await _run(() async {
      for (final id in ids) {
        await _api.updateItem(widget.inspectionId, id, {'notes': note});
      }
      if (mounted) {
        setState(() {
          _selecting = false;
          _selected.clear();
        });
      }
    });
  }

  /// Move every selected item in this room to the 30-day bin after one confirmation.
  Future<void> _deleteSelectedItems(RoomDetail room) async {
    final count = _selected.length;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text('Delete $count ${count == 1 ? t.line : t.lines}?'),
        content: Text(
          'Removed items stay in the room bin for 30 days if you need to restore them.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(context, true),
            child: Text(t.delete),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    unawaited(HapticFeedback.mediumImpact());
    final ids = _selected.toList();
    await _run(() async {
      final latestRoom = await _api.room(widget.inspectionId, widget.roomId);
      for (final id in ids) {
        if (!await _ensureMediaUploaded(latestRoom, itemId: id)) return;
      }
      for (final id in ids) {
        await _api.deleteItem(widget.inspectionId, id);
      }
      if (mounted) {
        setState(() {
          _selecting = false;
          _selected.clear();
        });
      }
    });
  }

  void _startLongPressSelect(InventoryItem item) {
    if (!widget.editable || _busy) return;
    unawaited(HapticFeedback.mediumImpact());
    setState(() {
      if (_selected.contains(item.id)) {
        _selected.remove(item.id);
        if (_selected.isEmpty) _selecting = false;
      } else {
        _selecting = true;
        _selected.add(item.id);
      }
    });
  }

  /// Specific details a reviewer may have missed, to check before review. A note only:
  /// it never blocks review, sets a photo quota, or questions an empty room.
  List<String> _missingDetails(RoomDetail room) {
    final linked = {for (final item in room.items) ...item.evidenceCaptureIds};
    return [
      if (room.items.isNotEmpty &&
          !room.captures.any((capture) => capture.kind == 'PHOTO'))
        'No photos of this room yet',
      for (final item in room.items) ...[
        if (item.category == 'APPLIANCE' &&
            (item.identifier?.trim().isEmpty ?? true))
          '${item.name}: no serial or model number',
        if (item.category == 'METER' &&
            (item.meterReading?.trim().isEmpty ?? true))
          '${item.name}: no reading',
        if ((item.condition == 'POOR' || item.condition == 'DAMAGED') &&
            (item.notes?.trim().isEmpty ?? true))
          '${item.name}: marked ${_conditions[item.condition]} with no description',
        if ((item.condition == 'POOR' || item.condition == 'DAMAGED') &&
            !item.evidenceCaptureIds.any(linked.contains))
          '${item.name}: marked ${_conditions[item.condition]} with no photo linked',
      ],
    ];
  }

  Future<void> _deleteItem(InventoryItem item) async {
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text('Delete ${item.name}?'),
        content: Text(t.thisRemovesTheLineFromTheInventory),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            style: kiviloDangerFilled,
            child: Text(t.delete),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      unawaited(HapticFeedback.mediumImpact());
      await _run(() async {
        final room = await _api.room(widget.inspectionId, widget.roomId);
        if (!await _ensureMediaUploaded(room, itemId: item.id)) return;
        await _api.deleteItem(widget.inspectionId, item.id);
      });
    }
  }

  /// A reviewed room with no items tells both parties there was nothing in it to
  /// record, so the drawer says exactly that and the request carries the
  /// confirmation the server requires.
  Future<void> _nothingToRecord(RoomDetail room) async {
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.nothingToRecordTitle(room.name)),
        content: Text(t.nothingToRecordBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(t.confirm),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await _reviewRoom(nothingToRecord: true);
    }
  }

  Future<void> _reviewRoom({bool nothingToRecord = false}) => _run(() async {
    unawaited(HapticFeedback.mediumImpact());
    final room = await _api.room(widget.inspectionId, widget.roomId);
    if (!await _ensureMediaUploaded(room)) return;
    if (room.status != 'REVIEW' && room.status != 'REVIEWED') {
      await _api.finishRoom(widget.inspectionId, widget.roomId);
    }
    await _api.markRoomReviewed(
      widget.inspectionId,
      widget.roomId,
      nothingToRecord: nothingToRecord,
    );
  });

  Future<bool> _mediaUploaded(
    Iterable<String> serverCaptureIds, {
    String? itemId,
  }) async {
    final ownerId = widget.ownerId ?? KiviloAuth.instance.currentUser?.id;
    if (ownerId == null) {
      throw ApiFailure(t.signInAgain, 401);
    }
    final queue = widget.queue ?? CaptureQueue();
    late final ({int captures, int edits}) pending;
    late final List<String> unresolved;
    try {
      final root =
          await (widget.supportDirectory ?? getApplicationSupportDirectory)();
      final pickerIntent = File('${root.path}/capture-picker.json');
      if (await pickerIntent.exists()) {
        final intent =
            jsonDecode(await pickerIntent.readAsString())
                as Map<String, dynamic>;
        if (intent['ownerId'] == ownerId &&
            intent['inspectionId'] == widget.inspectionId &&
            intent['roomId'] == widget.roomId &&
            (itemId == null || intent['itemId'] == itemId)) {
          return false;
        }
      }
      unresolved = await CaptureStore(
        queue: queue,
        root: root,
      ).reconcile(ownerId, roomId: widget.roomId);
      if (itemId == null) {
        pending = await queue.pendingForRoom(
          widget.inspectionId,
          widget.roomId,
          ownerId,
          serverCaptureIds,
        );
      } else {
        final captures = await queue.forRoom(widget.roomId, ownerId);
        pending = (
          captures: captures
              .where((capture) => capture.itemId == itemId)
              .length,
          edits: 0,
        );
      }
    } finally {
      if (widget.queue == null) await queue.close();
    }
    return pending.captures == 0 && pending.edits == 0 && unresolved.isEmpty;
  }

  Future<bool> _ensureMediaUploaded(RoomDetail room, {String? itemId}) async {
    if (await _mediaUploaded(
      room.captures.map((capture) => capture.id),
      itemId: itemId,
    )) {
      return true;
    }
    if (!mounted) return false;
    await showKiviloDrawer<void>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.stillUploading),
        content: Text(t.somePhotosOrChangesInThisRoom),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(t.ok),
          ),
        ],
      ),
    );
    return false;
  }

  Future<void> _rename(RoomDetail room) async {
    final controller = TextEditingController(text: room.name);
    final name = await showKiviloDrawer<String>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.roomRename),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 80,
          textCapitalization: TextCapitalization.words,
          decoration: InputDecoration(labelText: t.roomName),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.pop(context, capitalizeRoomName(controller.text)),
            child: Text(t.save),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name != null && name.isNotEmpty && name != room.name) {
      await _run(
        () => _api.renameRoom(widget.inspectionId, widget.roomId, name),
      );
    }
  }

  Future<void> _openRoomActions(RoomDetail room) async {
    final action = await showKiviloDrawer<String>(
      context: context,
      builder: (context) => KiviloDrawer(
        title: Text(t.roomActions),
        content: Column(
          children: [
            ListTile(
              leading: const Icon(Icons.edit_outlined),
              title: Text(t.roomRename),
              subtitle: Text(t.roomRenameDetail),
              onTap: () => Navigator.pop(context, 'rename'),
            ),
            const Divider(),
            ListTile(
              leading: Icon(
                Icons.delete_outline,
                color: context.kivilo.red,
              ),
              title: Text(
                t.roomDelete,
                style: TextStyle(color: context.kivilo.red),
              ),
              subtitle: Text(t.roomDeleteDetail),
              onTap: () => Navigator.pop(context, 'delete'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(t.close),
          ),
        ],
      ),
    );
    if (!mounted || action == null) return;
    if (action == 'rename') await _rename(room);
    if (action == 'delete') await _deleteRoom();
  }

  Future<void> _deleteRoom() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final room = await _api.room(widget.inspectionId, widget.roomId);
      if (!await _ensureMediaUploaded(room)) return;
      if (!mounted) return;
      final confirmed = await showKiviloDrawer<bool>(
        context: context,
        builder: (context) => KiviloDrawer(
          title: Text(t.roomDeleteTitle),
          content: Text(t.itsPhotosVideosAndInventoryWillBe),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              style: kiviloDangerFilled,
              child: Text(t.delete),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
      await _api.deleteRoom(widget.inspectionId, widget.roomId);
      if (mounted) Navigator.pop(context);
    } catch (error) {
      if (mounted) setState(() => _error = plainError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => ProductScreen(
    screen: ProductScreenName.room,
    child: Scaffold(
      appBar: AppBar(
        centerTitle: false,
        toolbarHeight: 72,
        title: StreamBuilder<RoomDetail>(
          initialData: _loading.latest,
          stream: _loading.stream,
          builder: (context, snapshot) => PageContextTitle(
            title: snapshot.data?.name ?? t.room,
            contextLabel: [
              if (widget.inspectionKind != null)
                widget.inspectionKind == 'CHECK_OUT' ? t.checkOut : t.checkIn,
              if (widget.property != null) widget.property!,
              if (widget.inspectionKind == null && widget.property == null)
                t.roomInventory,
            ].join(', '),
          ),
        ),
        actions: [
          if (widget.floorPlans.isNotEmpty)
            IconButton(
              tooltip: t.floorPlanTab,
              icon: const Icon(Icons.meeting_room_outlined),
              onPressed: _showFloorPlanSheet,
            ),
        ],
      ),
      bottomNavigationBar: AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        alignment: Alignment.bottomCenter,
        child: _selecting
            ? StreamBuilder<RoomDetail>(
                initialData: _loading.latest,
                stream: _loading.stream,
                builder: (context, snapshot) {
                  final room = snapshot.data;
                  if (room == null) return const SizedBox.shrink();
                  return _bulkActionBar(room);
                },
              )
            : const SizedBox.shrink(),
      ),
      body: KiviloContent(
        maxWidth: 1200,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final wide = constraints.maxWidth >= 840;
            return RefreshIndicator(
              onRefresh: _refresh,
              child: StreamBuilder<RoomDetail>(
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
                      title: t.couldNotOpenThisRoom,
                      body: plainError(snapshot.error!),
                      actionLabel: 'Try again',
                      onAction: _refresh,
                    );
                  }
                  if (!snapshot.hasData) {
                    return const KiviloListSkeleton(rows: 4);
                  }
                  final kivilo = context.kivilo;
                  final room = snapshot.data!;
                  _roomCaptures = room.captures;
                  final checkIn = room.checkIn;
                  final inventory = <Widget>[
                    if (checkIn != null) ...[
                      KiviloSectionHeading(
                        title: t.atCheckIn,
                        subtitle: checkIn.conductedAt == null
                            ? t.atCheckInSigned
                            : t.atCheckInSignedOn(
                                shortDate(checkIn.conductedAt!),
                              ),
                        action: TextButton(
                          onPressed: () =>
                              setState(() => _showCheckIn = !_showCheckIn),
                          child: Text(_showCheckIn ? t.hide : t.show),
                        ),
                      ),
                      AnimatedSize(
                        duration: MediaQuery.disableAnimationsOf(context)
                            ? Duration.zero
                            : const Duration(milliseconds: 220),
                        curve: Curves.easeOutCubic,
                        alignment: Alignment.topCenter,
                        child: _showCheckIn
                            ? Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  const SizedBox(height: kiviloHeadingGap),
                                  Card(
                                    child: Padding(
                                      padding: const EdgeInsets.fromLTRB(
                                        16,
                                        16,
                                        16,
                                        6,
                                      ),
                                      child: CheckInReferenceView(
                                        reference: checkIn,
                                      ),
                                    ),
                                  ),
                                ],
                              )
                            : const SizedBox.shrink(),
                      ),
                      const SizedBox(height: kiviloSectionGap),
                    ],
                    KiviloSectionHeading(
                      title: t.inventory,
                      subtitle: room.items.isEmpty
                          ? null
                          : t.itemsInRoom(room.items.length),
                      action: widget.editable
                          ? LayoutBuilder(
                              builder: (context, constraints) {
                                final compactStyle = TextButton.styleFrom(
                                  minimumSize: const Size(0, 40),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 8,
                                  ),
                                  tapTargetSize:
                                      MaterialTapTargetSize.shrinkWrap,
                                );
                                final buttons = <Widget>[
                                  if (room.items.length > 1 || _selecting)
                                    TextButton(
                                      style: compactStyle,
                                      onPressed: _busy
                                          ? null
                                          : () {
                                              HapticFeedback.selectionClick();
                                              setState(() {
                                                _selecting = !_selecting;
                                                _selected.clear();
                                              });
                                            },
                                      child: Text(
                                        _selecting ? t.done : t.select,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  TextButton.icon(
                                    style: compactStyle,
                                    onPressed:
                                        _busy || _addingItem || _selecting
                                        ? null
                                        : _addItem,
                                    icon: const Icon(Icons.add, size: 18),
                                    label: Text(
                                      t.add,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ];
                                if (constraints.hasBoundedWidth) {
                                  return KiviloButtonRow(
                                    spacing: 8,
                                    children: buttons,
                                  );
                                }
                                return Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    for (var i = 0; i < buttons.length; i++) ...[
                                      if (i > 0) const SizedBox(width: 8),
                                      buttons[i],
                                    ],
                                  ],
                                );
                              },
                            )
                          : null,
                    ),
                    const SizedBox(height: kiviloHeadingGap),
                    if (room.items.isEmpty)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 20,
                            vertical: 28,
                          ),
                          child: Column(
                            children: [
                              Icon(
                                Icons.inventory_2_outlined,
                                size: 32,
                                color: kivilo.inkSubtle,
                              ),
                              const SizedBox(height: 10),
                              Text(
                                widget.editable
                                    ? t.inventoryEmpty
                                    : t.noItemsRecordedLabel,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              if (widget.editable) ...[
                                const SizedBox(height: 4),
                                Text(
                                  t.addAnItemToRecordItsCondition,
                                  textAlign: TextAlign.center,
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                                const SizedBox(height: 12),
                                OutlinedButton.icon(
                                  onPressed: _busy || _addingItem
                                      ? null
                                      : _addItem,
                                  icon: const Icon(Icons.add),
                                  label: Text(t.add),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    for (final item in room.items) ...[
                      _inventoryCard(
                        item,
                        room.captures,
                        checkIn?.lines
                            .where((line) => line.key == item.baselineKey)
                            .firstOrNull,
                      ),
                      const SizedBox(height: 10),
                    ],
                  ];
                  final media = <Widget>[
                    KiviloSectionHeading(
                      title: t.media,
                      subtitle: room.captures.isEmpty
                          ? null
                          : room.captures.length == 1
                          ? t.mediaOne
                          : t.mediaMany(room.captures.length),
                      action: room.captures.length > 1
                          ? TextButton(
                              onPressed: () =>
                                  setState(() => _newestFirst = !_newestFirst),
                              child: Text(
                                _newestFirst ? t.newestFirst : t.oldestFirst,
                              ),
                            )
                          : null,
                    ),
                    const SizedBox(height: kiviloHeadingGap),
                    if (widget.editable) ...[
                      OutlinedButton.icon(
                        onPressed: _busy ? null : _capture,
                        icon: const Icon(Icons.photo_camera_outlined),
                        label: Text(
                          room.canRecordVideo
                              ? t.roomPhotosVideos
                              : t.roomPhotos,
                        ),
                      ),
                      const SizedBox(height: kiviloHeadingGap),
                    ],
                    if (room.captures.isEmpty)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 20,
                            vertical: 28,
                          ),
                          child: Column(
                            children: [
                              Icon(
                                Icons.photo_camera_back_outlined,
                                size: 32,
                                color: kivilo.inkSubtle,
                              ),
                              const SizedBox(height: 10),
                              Text(
                                widget.editable
                                    ? t.mediaEmpty
                                    : t.noPhotosOrVideosRecorded,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              if (widget.editable) ...[
                                const SizedBox(height: 4),
                                Text(
                                  t.mediaEmptyUploading,
                                  textAlign: TextAlign.center,
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    if (room.captures.isNotEmpty)
                      if (wide)
                        SizedBox(
                          height: (constraints.maxHeight * .65).clamp(360, 560),
                          child: GridView.builder(
                            key: PageStorageKey('room-media-${widget.roomId}'),
                            primary: false,
                            gridDelegate:
                                const SliverGridDelegateWithMaxCrossAxisExtent(
                                  maxCrossAxisExtent: 220,
                                  childAspectRatio: 1.15,
                                  crossAxisSpacing: 10,
                                  mainAxisSpacing: 10,
                                ),
                            itemCount: room.captures.length,
                            itemBuilder: (_, index) {
                              final number = _newestFirst
                                  ? room.captures.length - index
                                  : index + 1;
                              return _evidenceCard(
                                room.captures[number - 1],
                                number,
                              );
                            },
                          ),
                        )
                      else
                        SizedBox(
                          height: 132,
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: room.captures.length,
                            separatorBuilder: (_, _) =>
                                const SizedBox(width: 10),
                            itemBuilder: (_, index) {
                              // A capture keeps the number it was added with in either order.
                              final number = _newestFirst
                                  ? room.captures.length - index
                                  : index + 1;
                              return _evidenceCard(
                                room.captures[number - 1],
                                number,
                              );
                            },
                          ),
                        ),
                    if (widget.editable &&
                        (room.status != 'REVIEWED' ||
                            room.hasUnstampedCaptures)) ...[
                      Builder(
                        builder: (context) {
                          final guideStep = _guideStep ?? _initialGuideStep(room);
                          final suppressBottomCta =
                              room.status != 'REVIEWED' &&
                              !_guideDismissed &&
                              !_selecting &&
                              guideStep == 3;
                          final missing = _missingDetails(room);
                          if (suppressBottomCta && missing.isEmpty) {
                            return const SizedBox.shrink();
                          }
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              const SizedBox(height: kiviloSectionGap),
                              Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(18),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      if (!suppressBottomCta) ...[
                                        Text(
                                          t.finishRoom,
                                          style: Theme.of(
                                            context,
                                          ).textTheme.titleMedium,
                                        ),
                                        const SizedBox(height: 5),
                                        Text(
                                          room.items.isEmpty
                                              ? t.finishRoomEmpty
                                              : t.checkEveryItemAgainstThePhotosYour,
                                          style: Theme.of(
                                            context,
                                          ).textTheme.bodyMedium,
                                        ),
                                      ],
                                      if (missing.isNotEmpty) ...[
                                        if (!suppressBottomCta)
                                          const SizedBox(height: 12),
                                        KiviloNotice(
                                          tone: KiviloTone.warning,
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                t.worthCheckingBeforeYouReview,
                                                style: Theme.of(
                                                  context,
                                                ).textTheme.titleSmall,
                                              ),
                                              const SizedBox(height: 4),
                                              for (final detail in missing)
                                                Padding(
                                                  padding:
                                                      const EdgeInsets.only(
                                                        top: 2,
                                                      ),
                                                  child: Row(
                                                    crossAxisAlignment:
                                                        CrossAxisAlignment
                                                            .start,
                                                    children: [
                                                      Container(
                                                        width: 5,
                                                        height: 5,
                                                        margin:
                                                            const EdgeInsets.only(
                                                              top: 7,
                                                              right: 8,
                                                            ),
                                                        decoration:
                                                            BoxDecoration(
                                                              color:
                                                                  kivilo.amber,
                                                              shape: BoxShape
                                                                  .circle,
                                                            ),
                                                      ),
                                                      Expanded(
                                                        child: Text(detail),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                      ],
                                      if (!suppressBottomCta) ...[
                                        const SizedBox(height: kiviloHeadingGap),
                                        if (room.items.isEmpty)
                                          OutlinedButton(
                                            onPressed: _busy
                                                ? null
                                                : () => _nothingToRecord(room),
                                            child: Text(t.nothingToRecord),
                                          )
                                        else
                                          FilledButton.icon(
                                            onPressed:
                                                _busy ? null : _reviewRoom,
                                            icon: const Icon(
                                              Icons.check_rounded,
                                            ),
                                            label: Text(t.reviewedRoom),
                                          ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          );
                        },
                      ),
                    ],
                  ];
                  return ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: kiviloScreenPadding,
                    children: [
                      if (_api.offlineCopy) ...[
                        KiviloNotice(
                          tone: KiviloTone.warning,
                          child: Row(
                            children: [
                              Icon(
                                Icons.cloud_off_outlined,
                                color: kivilo.amber,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  t.roomOffline,
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 18),
                      ],
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: kivilo.roseBlush,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Icon(
                              Icons.meeting_room_outlined,
                              color: kivilo.accent,
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                KiviloEyebrow(t.roomRecordEyebrow),
                                const SizedBox(height: 4),
                                Text(
                                  room.name,
                                  style: Theme.of(
                                    context,
                                  ).textTheme.headlineMedium,
                                ),
                              ],
                            ),
                          ),
                          if (widget.editable)
                            IconButton(
                              onPressed: _busy
                                  ? null
                                  : () => unawaited(_openRoomActions(room)),
                              icon: const Icon(Icons.more_horiz),
                              tooltip: t.roomActions,
                            ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: KiviloStatusPill(status: room.status),
                      ),
                      if (widget.editable &&
                          room.status != 'REVIEWED' &&
                          !_selecting) ...[
                        const SizedBox(height: 10),
                        AnimatedSize(
                          duration: MediaQuery.disableAnimationsOf(context)
                              ? Duration.zero
                              : const Duration(milliseconds: 200),
                          curve: Curves.easeOutCubic,
                          alignment: Alignment.topCenter,
                          child: _guideDismissed
                              ? Align(
                                  alignment: Alignment.centerLeft,
                                  child: TextButton(
                                    style: kiviloTertiaryStyle(context),
                                    onPressed: () => setState(
                                      () => _guideDismissed = false,
                                    ),
                                    child: Text(t.walkthroughShow),
                                  ),
                                )
                              : _walkthroughGuideCard(room),
                        ),
                      ] else if (widget.editable &&
                          room.status == 'REVIEWED' &&
                          _nextUnreviewedRoom != null) ...[
                        const SizedBox(height: kiviloHeadingGap),
                        FilledButton.icon(
                          onPressed: _busy
                              ? null
                              : () => _openNextRoom(_nextUnreviewedRoom!),
                          icon: const Icon(Icons.chevron_right),
                          label: Text(
                            t.walkthroughNextRoom(_nextUnreviewedRoom!.name),
                          ),
                        ),
                      ],
                      if (!widget.editable) ...[
                        const SizedBox(height: kiviloHeadingGap),
                        KiviloNotice(
                          tone: KiviloTone.info,
                          child: Text(
                            t.thisInventoryIsFixedForSigningYou,
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                        ),
                      ],
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        KiviloNotice(
                          tone: KiviloTone.error,
                          child: Text(
                            _error!,
                            style: TextStyle(color: kivilo.red),
                          ),
                        ),
                      ],
                      const SizedBox(height: 18),
                      if (wide)
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              flex: 3,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: inventory,
                              ),
                            ),
                            const SizedBox(width: 24),
                            Expanded(
                              flex: 2,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: media,
                              ),
                            ),
                          ],
                        )
                      else ...[
                        ...inventory,
                        const SizedBox(height: kiviloSectionGap),
                        ...media,
                      ],
                      if (_busy)
                        const Center(child: CircularProgressIndicator()),
                    ],
                  );
                },
              ),
            );
          },
        ),
      ),
    ),
  );

  Future<void> _previewCheckInPhoto(
    CheckInPhoto photo,
    List<CheckInPhoto> all,
  ) {
    final photos = all.isEmpty ? [photo] : all;
    final initialIndex = photos.indexWhere((item) => item.id == photo.id);
    return openPhotoGallery(
      context,
      initialIndex: initialIndex < 0 ? 0 : initialIndex,
      photos: [
        for (final item in photos)
          GalleryPhoto(
            url: item.url,
            posterUrl: item.posterUrl,
            annotations: item.annotations,
            title: item.caption ?? t.atCheckIn,
          ),
      ],
    );
  }

  Widget _bulkActionBar(RoomDetail room) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return SafeArea(
    top: false,
    child: Material(
      color: kivilo.roseBlush,
      elevation: 8,
      child: Container(
        decoration: BoxDecoration(
          border: Border(
            top: BorderSide(
              color: dark ? kivilo.hairline : KiviloColors.pinkBorder,
            ),
          ),
        ),
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    _selected.isEmpty
                        ? t.tapLinesToSelectThem
                        : '${_selected.length} selected',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      color: kivilo.accent,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => setState(() {
                          if (_selected.length == room.items.length) {
                            _selected.clear();
                          } else {
                            _selected
                              ..clear()
                              ..addAll(room.items.map((i) => i.id));
                          }
                        }),
                  child: Text(
                    _selected.length == room.items.length
                        ? 'Clear'
                        : 'Select all',
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: _busy || _selected.isEmpty
                    ? null
                    : () => _setCondition(room),
                child: Text(
                  t.setCondition,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ),
            const SizedBox(height: 8),
            KiviloButtonRow(
              spacing: 8,
              children: [
                OutlinedButton(
                  onPressed: _busy || _selected.isEmpty
                      ? null
                      : () => _setNoteForSelected(room),
                  child: const Text(
                    'Add note',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                OutlinedButton(
                  style: kiviloDangerOutlinedStyle(context),
                  onPressed: _busy || _selected.isEmpty
                      ? null
                      : () => _deleteSelectedItems(room),
                  child: Text(
                    t.delete,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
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

  Widget _walkthroughGuideCard(RoomDetail room) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final text = Theme.of(context).textTheme;
    final step = _guideStep ?? _initialGuideStep(room);
    final isCheckOut =
        widget.inspectionKind == 'CHECK_OUT' || room.checkIn != null;
    final widePhotos = _wideRoomPhotos(room);
    final orderedItems = room.items;
    final checkedCount = orderedItems.where(_itemChecked).length;
    final checkInPhotos = room.checkIn?.photos ?? const <CheckInPhoto>[];
    final nextRoom = _nextUnreviewedRoom;

    InventoryItem? currentItem;
    int currentItemIndex = -1;
    if (orderedItems.isNotEmpty) {
      if (_focusedItemId != null) {
        final found = orderedItems.indexWhere(
          (item) => item.id == _focusedItemId,
        );
        if (found >= 0 && !_itemChecked(orderedItems[found])) {
          currentItem = orderedItems[found];
          currentItemIndex = found;
        }
      }
      if (currentItem == null) {
        final nextUnchecked = orderedItems.indexWhere(
          (item) => !_itemChecked(item),
        );
        currentItemIndex = nextUnchecked >= 0 ? nextUnchecked : 0;
        currentItem = orderedItems[currentItemIndex];
      }
    }

    final currentBaseline = currentItem == null
        ? null
        : room.checkIn?.lines
              .where((line) => line.key == currentItem!.baselineKey)
              .firstOrNull;

    void markCheckedAndAdvance(InventoryItem item) {
      setState(() {
        _checkedItemIds.add(item.id);
        final next = orderedItems
            .where((candidate) => !_itemChecked(candidate))
            .firstOrNull;
        if (next != null) {
          _focusedItemId = next.id;
        } else {
          _focusedItemId = null;
          _guideStep = 3;
        }
      });
    }

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 2,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      KiviloEyebrow(t.walkthroughGuide),
                      Text(t.walkthroughStepOf(step + 1), style: text.bodySmall),
                    ],
                  ),
                ),
                TextButton(
                  style: kiviloTertiaryStyle(context).copyWith(
                    visualDensity: VisualDensity.compact,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: () => setState(() => _guideDismissed = true),
                  child: Text(t.walkthroughHide),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                for (var i = 0; i < 4; i++) ...[
                  if (i > 0) const SizedBox(width: 6),
                  Expanded(
                    child: Semantics(
                      button: true,
                      selected: i == step,
                      label: t.walkthroughStepOf(i + 1),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(6),
                        onTap: () => setState(() => _guideStep = i),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: AnimatedContainer(
                            duration: MediaQuery.disableAnimationsOf(context)
                                ? Duration.zero
                                : const Duration(milliseconds: 180),
                            curve: Curves.easeOutCubic,
                            height: 5,
                            decoration: BoxDecoration(
                              color: i <= step
                                  ? kivilo.ctaBg
                                  : kivilo.hairline,
                              borderRadius: BorderRadius.circular(3),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 6),
            if (isCheckOut && checkInPhotos.isNotEmpty) ...[
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: kivilo.roseBlush,
                  borderRadius: BorderRadius.circular(12),
                  border: dark ? null : Border.all(color: KiviloColors.pinkBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      t.walkthroughMatchCheckInAngle,
                      style: text.titleSmall?.copyWith(
                        color: kivilo.accent,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(t.walkthroughMatchCheckInBody, style: text.bodySmall),
                    const SizedBox(height: 8),
                    SizedBox(
                      height: 72,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: checkInPhotos.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 8),
                        itemBuilder: (_, index) {
                          final photo = checkInPhotos[index];
                          return SizedBox(
                            width: 92,
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(10),
                              child: InkWell(
                                onTap: () => unawaited(
                                  _previewCheckInPhoto(photo, checkInPhotos),
                                ),
                                child: ColoredBox(
                                  color: kivilo.surface,
                                  child: MarkedNetworkPhoto(
                                    url: photo.posterUrl ?? photo.url,
                                    annotations: photo.annotations,
                                    fit: BoxFit.cover,
                                    cacheWidth:
                                        (92 *
                                                MediaQuery.devicePixelRatioOf(
                                                  context,
                                                ))
                                            .round()
                                            .clamp(140, 320),
                                  ),
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
            ],
            if (step == 0) ...[
              Text(t.walkthroughStep1Title, style: text.titleMedium),
              const SizedBox(height: 2),
              Text(t.walkthroughStep1Body, style: text.bodyMedium),
              const SizedBox(height: 10),
              KiviloButtonRow(
                spacing: 10,
                stackBelowWidth: 280,
                children: [
                  OutlinedButton(
                    onPressed: _busy ? null : () => unawaited(_rename(room)),
                    child: Text(
                      t.roomRename,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  FilledButton(
                    onPressed: _busy
                        ? null
                        : () => setState(() => _guideStep = 1),
                    child: Text(
                      t.walkthroughConfirmRoom,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ] else if (step == 1) ...[
              Wrap(
                spacing: 8,
                runSpacing: 2,
                crossAxisAlignment: WrapCrossAlignment.center,
                alignment: WrapAlignment.spaceBetween,
                children: [
                  Text(t.walkthroughStep2Title, style: text.titleMedium),
                  Text(
                    t.walkthroughWideCount(widePhotos.length),
                    style: text.bodySmall?.copyWith(
                      color: widePhotos.length >= 2
                          ? kivilo.green
                          : kivilo.inkSecondary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 2),
              Text(t.walkthroughStep2Body, style: text.bodyMedium),
              const SizedBox(height: 10),
              FilledButton.icon(
                onPressed: _busy ? null : _capture,
                icon: const Icon(Icons.photo_camera_outlined),
                label: Text(t.walkthroughTakeWideShots),
              ),
              Align(
                alignment: Alignment.center,
                child: TextButton(
                  style: kiviloTertiaryStyle(context).copyWith(
                    visualDensity: VisualDensity.compact,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: _busy
                      ? null
                      : () => setState(() => _guideStep = 2),
                  child: Text(t.walkthroughSkipToItems),
                ),
              ),
            ] else if (step == 2) ...[
              Wrap(
                spacing: 8,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                alignment: WrapAlignment.spaceBetween,
                children: [
                  Text(t.walkthroughStep3Title, style: text.titleMedium),
                  if (orderedItems.isNotEmpty)
                    Text(
                      t.walkthroughItemsProgress(
                        checkedCount,
                        orderedItems.length,
                      ),
                      style: text.bodySmall?.copyWith(
                        color: kivilo.accent,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 2),
              Text(t.walkthroughStep3Body, style: text.bodyMedium),
              if (orderedItems.isNotEmpty) ...[
                const SizedBox(height: 8),
                KiviloProgressBar(
                  value: checkedCount / orderedItems.length,
                  color: kivilo.ctaBg,
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: kivilo.surfaceRaised,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: kivilo.hairline),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          _itemTag(
                            itemCategoryLabels[currentItem!.category] ??
                                currentItem.category,
                            background: kivilo.surface,
                          ),
                          _itemTag(
                            itemConditionLabels[currentItem.condition] ??
                                currentItem.condition,
                            background: kivilo.surface,
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${currentItemIndex + 1}. ${currentItem.name}',
                        style: text.titleSmall,
                      ),
                      if (currentBaseline != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          '${t.atCheckInPrefix} ${itemConditionLabels[currentBaseline.condition] ?? currentBaseline.condition}'
                          '${currentBaseline.notes?.trim().isNotEmpty == true ? ': ${currentBaseline.notes!.trim()}' : ''}',
                          style: text.bodySmall,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                if (isCheckOut && currentBaseline != null) ...[
                  FilledButton.icon(
                    onPressed: _busy
                        ? null
                        : () => markCheckedAndAdvance(currentItem!),
                    icon: const Icon(Icons.check_rounded),
                    label: Text(t.walkthroughSameAsCheckIn),
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  OutlinedButton.icon(
                    onPressed: _busy
                        ? null
                        : () => unawaited(_openItem(currentItem!)),
                    icon: const Icon(Icons.photo_camera_outlined),
                    label: Text(t.walkthroughRecordChange),
                  ),
                ] else ...[
                  FilledButton.icon(
                    onPressed: _busy
                        ? null
                        : () => unawaited(_openItem(currentItem!)),
                    icon: const Icon(Icons.photo_camera_outlined),
                    label: Text(t.walkthroughCloseUp),
                  ),
                  const SizedBox(height: kiviloButtonGap),
                  OutlinedButton(
                    onPressed: _busy
                        ? null
                        : () => markCheckedAndAdvance(currentItem!),
                    child: Text(t.walkthroughNextItem),
                  ),
                ],
              ] else ...[
                const SizedBox(height: 10),
                FilledButton(
                  onPressed: _busy
                      ? null
                      : () => setState(() => _guideStep = 3),
                  child: Text(t.walkthroughStep4Title),
                ),
              ],
            ] else ...[
              Text(t.walkthroughStep4Title, style: text.titleMedium),
              const SizedBox(height: 2),
              Text(t.walkthroughStep4Body, style: text.bodyMedium),
              if (nextRoom == null) ...[
                const SizedBox(height: 6),
                Text(t.walkthroughAllRoomsDone, style: text.bodySmall),
              ],
              const SizedBox(height: 10),
              if (nextRoom != null)
                FilledButton.icon(
                  onPressed: _busy
                      ? null
                      : () => unawaited(_reviewAndOpenNext(room, nextRoom)),
                  icon: const Icon(Icons.check_rounded),
                  label: Text(t.walkthroughReviewAndNext(nextRoom.name)),
                )
              else if (room.items.isEmpty)
                OutlinedButton(
                  onPressed: _busy ? null : () => _nothingToRecord(room),
                  child: Text(t.nothingToRecord),
                )
              else
                FilledButton.icon(
                  onPressed: _busy ? null : _reviewRoom,
                  icon: const Icon(Icons.check_rounded),
                  label: Text(t.reviewedRoom),
                ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _evidenceCard(EvidenceCapture capture, int number) {
    final kivilo = context.kivilo;
    return Semantics(
    label: capture.kind == 'PHOTO' ? t.photo : t.video,
    child: SizedBox(
      width: 120,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: _busy ? null : () => unawaited(_openEvidenceActions(capture)),
          child: Column(
            children: [
              Expanded(
                child: SizedBox.expand(
                  child: ColoredBox(
                    color: kivilo.surfaceRaised,
                    child: capture.kind == 'PHOTO'
                        ? MarkedNetworkPhoto(
                            url: capture.posterUrl ?? capture.url,
                            annotations: capture.annotations,
                            fit: BoxFit.contain,
                            cacheWidth:
                                (120 * MediaQuery.devicePixelRatioOf(context))
                                    .round()
                                    .clamp(160, 360),
                          )
                        : VideoPoster(posterUrl: capture.posterUrl),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 7,
                ),
                child: Row(
                  children: [
                    Icon(
                      capture.kind == 'PHOTO'
                          ? Icons.photo_outlined
                          : Icons.videocam_outlined,
                      size: 14,
                      color: kivilo.inkSecondary,
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Text(
                        capture.kind == 'PHOTO'
                            ? t.photoNumber(number)
                            : t.videoNumber(number),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall,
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
  );
  }

  /// Whether a check-out row no longer says what its check-in line did. Surrounding
  /// whitespace is not a difference: this app trims every field it saves and the web
  /// keeps what was typed, so either may have touched a field nobody changed.
  static bool _differs(String? was, String? now) =>
      (was ?? '').trim() != (now ?? '').trim();

  /// "serial: ABC123", or "no serial" when the check-in left it empty.
  static String _quoted(String field, String? value) {
    final trimmed = value?.trim() ?? '';
    return trimmed.isEmpty ? t.fieldNone(field) : t.fieldValue(field, trimmed);
  }

  /// [baseline] is the check-in line a check-out row was copied from, so what it was
  /// stays in view once it is edited.
  Widget _inventoryCard(
    InventoryItem item,
    List<EvidenceCapture> captures,
    CheckInLine? baseline,
  ) {
    final attached = captures
        .where((capture) => item.evidenceCaptureIds.contains(capture.id))
        .toList();
    // The condition, which is the comparison, and anything else only where this row
    // no longer says the same, each named, so "no serial" says the serial is new.
    // An addendum's line is marked as the reference marks it.
    final atCheckIn = baseline == null
        ? null
        : [
            baseline.update ? t.atCheckInUpdatedPrefix : t.atCheckInPrefix,
            [
              itemConditionLabels[baseline.condition] ?? baseline.condition,
              if (_differs(baseline.name, item.name))
                t.fieldValue(t.fieldName, baseline.name),
              if (baseline.quantity != item.quantity) '×${baseline.quantity}',
              if (_differs(baseline.identifier, item.identifier))
                _quoted(t.fieldSerial, baseline.identifier),
              if (_differs(baseline.meterReading, item.meterReading))
                _quoted(t.fieldReading, baseline.meterReading),
              if (_differs(baseline.notes, item.notes))
                _quoted(t.fieldNotes, baseline.notes),
            ].join(', '),
          ].join(' ');
    final kivilo = context.kivilo;
    final isSelected = _selecting && _selected.contains(item.id);
    return Card(
      clipBehavior: Clip.antiAlias,
      color: isSelected ? kivilo.roseBlush : null,
      shape: isSelected
          ? RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
              side: BorderSide(color: kivilo.accent, width: 1.5),
            )
          : null,
      child: InkWell(
        onTap: !widget.editable || _busy
            ? null
            : _selecting
            ? () {
                HapticFeedback.selectionClick();
                setState(() {
                  if (_selected.contains(item.id)) {
                    _selected.remove(item.id);
                    if (_selected.isEmpty) _selecting = false;
                  } else {
                    _selected.add(item.id);
                  }
                });
              }
            : () => _openItem(item),
        onLongPress: !widget.editable || _busy
            ? null
            : () => _startLongPressSelect(item),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      item.name,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  if (widget.editable && _selecting)
                    Checkbox(
                      value: _selected.contains(item.id),
                      onChanged: _busy
                          ? null
                          : (value) => setState(() {
                              if (value!) {
                                _selected.add(item.id);
                              } else {
                                _selected.remove(item.id);
                                if (_selected.isEmpty) _selecting = false;
                              }
                            }),
                    )
                  else if (widget.editable) ...[
                    const Padding(
                      padding: EdgeInsets.all(8),
                      child: Icon(Icons.chevron_right, size: 22),
                    ),
                    IconButton(
                      tooltip: t.deleteItem,
                      visualDensity: VisualDensity.compact,
                      icon: const Icon(Icons.delete_outline, size: 20),
                      onPressed: _busy ? null : () => _deleteItem(item),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 5),
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: [
                        _itemTag(
                          itemCategoryLabels[item.category] ?? item.category,
                        ),
                        _itemTag(
                          itemConditionLabels[item.condition] ?? item.condition,
                        ),
                        _itemTag(t.quantityShort(item.quantity)),
                      ],
                    ),
                  ),
                  if (widget.editable && !_selecting)
                    TextButton(
                      style: TextButton.styleFrom(
                        backgroundColor: Colors.transparent,
                        foregroundColor: context.kivilo.inkSecondary,
                        minimumSize: const Size(0, 36),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 6,
                        ),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        textStyle: Theme.of(context).textTheme.labelMedium
                            ?.copyWith(fontWeight: FontWeight.w500),
                      ),
                      onPressed: _busy ? null : () => _duplicateItem(item),
                      child: Text(t.duplicate),
                    ),
                ],
              ),
              if (item.identifier != null) ...[
                const SizedBox(height: 10),
                Text(
                  t.identifierLine(item.identifier!),
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ],
              if (item.meterReading != null) ...[
                const SizedBox(height: 5),
                Text(
                  t.readingLine(item.meterReading!),
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ],
              if (item.notes != null) ...[
                const SizedBox(height: 9),
                Text(
                  item.notes!,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ],
              if (atCheckIn != null) ...[
                const SizedBox(height: 9),
                Text(atCheckIn, style: Theme.of(context).textTheme.bodySmall),
              ],
              if (attached.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text(
                  t.attachedMedia,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
                const SizedBox(height: 7),
                Wrap(
                  spacing: 9,
                  runSpacing: 9,
                  children: [
                    for (final capture in attached)
                      _attachedMediaPreview(
                        item,
                        capture,
                        captures.indexOf(capture) + 1,
                        attached,
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _attachedMediaPreview(
    InventoryItem item,
    EvidenceCapture capture,
    int number,
    List<EvidenceCapture> attached,
  ) {
    final label = capture.kind == 'PHOTO' && capture.annotations != null
        ? t.markedPhotoNumber(number)
        : capture.kind == 'PHOTO'
        ? t.photoNumber(number)
        : t.videoNumber(number);
    return Semantics(
      button: true,
      label: t.openAttachedTo(label, item.name),
      child: SizedBox(
        width: 94,
        height: 104,
        child: Card(
          margin: EdgeInsets.zero,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: _busy
                ? null
                : () => unawaited(
                    _handleEvidenceAction(
                      capture,
                      'preview',
                      gallery: attached,
                    ),
                  ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  child: ColoredBox(
                    color: context.kivilo.surfaceRaised,
                    child: capture.kind == 'PHOTO'
                        ? MarkedNetworkPhoto(
                            url: capture.posterUrl ?? capture.url,
                            annotations: capture.annotations,
                          )
                        : VideoPoster(
                            posterUrl: capture.posterUrl,
                            iconSize: 24,
                          ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 6,
                  ),
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _itemTag(String label, {Color? background}) {
    final kivilo = context.kivilo;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: background ?? kivilo.surfaceRaised,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: kivilo.inkSecondary,
        ),
      ),
    );
  }
}

class _BulkNoteDrawer extends StatefulWidget {
  const _BulkNoteDrawer({required this.count, this.existingNoteCount = 0});
  final int count;
  final int existingNoteCount;

  @override
  State<_BulkNoteDrawer> createState() => _BulkNoteDrawerState();
}

class _BulkNoteDrawerState extends State<_BulkNoteDrawer> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final replacing = widget.existingNoteCount > 0;
    return KiviloDrawer(
      title: Text(
        replacing
            ? 'Replace notes on ${widget.count} ${widget.count == 1 ? t.line : t.lines}?'
            : 'Add note to ${widget.count} ${widget.count == 1 ? t.line : t.lines}',
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (replacing) ...[
            KiviloNotice(
              tone: KiviloTone.warning,
              child: Text(
                widget.existingNoteCount == 1
                    ? '1 selected item already has a note that will be replaced.'
                    : '${widget.existingNoteCount} selected items already have notes that will be replaced.',
              ),
            ),
            const SizedBox(height: 12),
          ],
          TextField(
            controller: _controller,
            autofocus: true,
            minLines: 2,
            maxLines: 4,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText: t.note,
              hintText: 'e.g. Clean and working at check-in',
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(t.cancel),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, _controller.text.trim()),
          child: Text(replacing ? 'Replace notes' : t.save),
        ),
      ],
    );
  }
}

class _EvidenceNoteDrawer extends StatefulWidget {
  const _EvidenceNoteDrawer({this.initial});
  final String? initial;

  @override
  State<_EvidenceNoteDrawer> createState() => _EvidenceNoteDrawerState();
}

class _EvidenceNoteResult {
  const _EvidenceNoteResult.save(this.note) : returnToActions = false;
  const _EvidenceNoteResult.back() : note = null, returnToActions = true;

  final String? note;
  final bool returnToActions;
}

class _EvidenceNoteDrawerState extends State<_EvidenceNoteDrawer> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.initial,
  );

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => KiviloDrawer(
    title: Row(
      children: [
        IconButton(
          onPressed: () =>
              Navigator.pop(context, const _EvidenceNoteResult.back()),
          icon: const Icon(Icons.arrow_back),
          tooltip: t.backToMediaActions,
        ),
        Text(t.note),
      ],
    ),
    content: TextField(
      controller: _controller,
      autofocus: true,
      minLines: 3,
      maxLines: 6,
      decoration: InputDecoration(labelText: t.note, hintText: t.noteHint),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: Text(t.cancel),
      ),
      FilledButton(
        onPressed: () =>
            Navigator.pop(context, _EvidenceNoteResult.save(_controller.text)),
        child: Text(t.saveNote),
      ),
    ],
  );
}

class ItemEditor extends StatefulWidget {
  const ItemEditor({
    super.key,
    required this.item,
    required this.captures,
    required this.onSave,
    this.canLinkExistingMedia = true,
  });
  final InventoryItem item;
  final List<EvidenceCapture> captures;
  final Future<void> Function(Map<String, dynamic>) onSave;
  final bool canLinkExistingMedia;

  @override
  State<ItemEditor> createState() => _ItemEditorState();
}

class _ItemEditorState extends State<ItemEditor> {
  bool get _isDefaultNewItem =>
      widget.item.name.trim().toLowerCase() == 'new item';

  late final _name = TextEditingController(
    text: _isDefaultNewItem ? '' : widget.item.name,
  );
  late final _quantity = TextEditingController(text: '${widget.item.quantity}');
  late final _notes = TextEditingController(text: widget.item.notes);
  late final _identifier = TextEditingController(text: widget.item.identifier);
  late final _meterReading = TextEditingController(
    text: widget.item.meterReading,
  );
  late String _category = widget.item.category;
  late String _condition = widget.item.condition;
  late final Set<String> _evidenceCaptureIds = {
    ...widget.item.evidenceCaptureIds,
  };
  bool _showExistingMedia = false;
  bool _evidenceChanged = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    for (final controller in [
      _name,
      _quantity,
      _notes,
      _identifier,
      _meterReading,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving) return;
    final count = int.tryParse(_quantity.text.trim());
    if (_name.text.trim().isEmpty || count == null || count < 1) {
      setState(() => _error = t.itemNameRequired);
      return;
    }
    final data = <String, dynamic>{
      'name': _name.text.trim(),
      'quantity': count,
      'category': _category,
      'condition': _condition,
      'notes': _notes.text.trim().isEmpty ? null : _notes.text.trim(),
      'identifier': _identifier.text.trim().isEmpty
          ? null
          : _identifier.text.trim(),
      'meterReading': _meterReading.text.trim().isEmpty
          ? null
          : _meterReading.text.trim(),
      if (_evidenceChanged) 'evidenceCaptureIds': _evidenceCaptureIds.toList(),
    };
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.onSave(data);
      if (!mounted) return;
      setState(() => _saving = false);
      Navigator.pop(context, true);
    } catch (error) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = plainError(error);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return PopScope(
    canPop: !_saving,
    child: AbsorbPointer(
      absorbing: _saving,
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          12,
          20,
          MediaQuery.viewInsetsOf(context).bottom + 24,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                _isDefaultNewItem ? 'Add item' : 'Edit item',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 4),
              Text(
                t.editItemDetail,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _name,
                autofocus: _isDefaultNewItem,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  labelText: t.assetName,
                  hintText: t.newItemHint,
                ),
              ),
              const SizedBox(height: 12),
              KiviloSelectField<String>(
                label: t.assetCategory,
                value: _category,
                options: [
                  KiviloSelectOption(value: 'FIXTURE', label: t.assetFixture),
                  KiviloSelectOption(
                    value: 'APPLIANCE',
                    label: t.assetAppliance,
                  ),
                  KiviloSelectOption(
                    value: 'FURNITURE',
                    label: t.assetFurniture,
                  ),
                  KiviloSelectOption(value: 'SURFACE', label: t.assetSurface),
                  KiviloSelectOption(value: 'METER', label: t.categoryMeter),
                  KiviloSelectOption(value: 'OTHER', label: t.moveOutOther),
                ],
                onChanged: (value) => setState(() => _category = value),
              ),
              const SizedBox(height: 12),
              KiviloSelectField<String>(
                label: t.condition,
                value: _condition,
                options: [
                  KiviloSelectOption(value: 'NEW', label: t.conditionNew),
                  KiviloSelectOption(value: 'GOOD', label: t.conditionGood),
                  KiviloSelectOption(value: 'FAIR', label: t.conditionFair),
                  KiviloSelectOption(value: 'POOR', label: t.conditionPoor),
                  KiviloSelectOption(
                    value: 'DAMAGED',
                    label: t.conditionDamaged,
                  ),
                  KiviloSelectOption(value: 'MISSING', label: t.moveOutMissing),
                  KiviloSelectOption(value: 'WORN', label: t.moveOutWorn),
                ],
                onChanged: (value) => setState(() => _condition = value),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _quantity,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: t.quantity),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _identifier,
                decoration: InputDecoration(labelText: t.makeModelSerial),
              ),
              const SizedBox(height: 12),
              if (_category == 'METER') ...[
                TextField(
                  controller: _meterReading,
                  decoration: InputDecoration(labelText: t.meterReading),
                ),
                const SizedBox(height: 12),
              ],
              TextField(
                controller: _notes,
                minLines: 2,
                maxLines: 4,
                decoration: InputDecoration(labelText: t.notes),
              ),
              if (widget.captures.isNotEmpty) ...[
                const SizedBox(height: 12),
                if (widget.canLinkExistingMedia)
                  TextButton.icon(
                    onPressed: () => setState(
                      () => _showExistingMedia = !_showExistingMedia,
                    ),
                    icon: const Icon(Icons.link_outlined),
                    label: Text(
                      _showExistingMedia ? t.hideRoomMedia : t.linkRoomMedia,
                    ),
                  )
                else
                  Text(t.finishUploadingBeforeLink),
              ],
              AnimatedSize(
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: _showExistingMedia
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const SizedBox(height: 4),
                          Text(
                            t.linkRoomMediaDetail,
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                          const SizedBox(height: 10),
                          if (widget.captures.isEmpty)
                            Text(t.noRoomMedia)
                          else
                            ...widget.captures.indexed.map((entry) {
                              final (index, capture) = entry;
                              final selected = _evidenceCaptureIds.contains(
                                capture.id,
                              );
                              final detail = [
                                if (capture.note?.trim().isNotEmpty ?? false)
                                  capture.note!.trim(),
                                if (capture.annotations != null)
                                  t.hasPhotoMarks,
                              ].join(', ');
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Material(
                                  color: selected
                                      ? kivilo.roseBlush
                                      : (dark
                                            ? kivilo.surfaceRaised
                                            : kivilo.surface),
                                  borderRadius: BorderRadius.circular(14),
                                  child: InkWell(
                                    borderRadius: BorderRadius.circular(14),
                                    onTap: () {
                                      HapticFeedback.selectionClick();
                                      setState(() {
                                        _evidenceChanged = true;
                                        if (selected) {
                                          _evidenceCaptureIds.remove(
                                            capture.id,
                                          );
                                        } else {
                                          _evidenceCaptureIds.add(capture.id);
                                        }
                                      });
                                    },
                                    child: Padding(
                                      padding: const EdgeInsets.all(10),
                                      child: Row(
                                        children: [
                                          ClipRRect(
                                            borderRadius: BorderRadius.circular(
                                              8,
                                            ),
                                            child: SizedBox(
                                              width: 54,
                                              height: 54,
                                              child: ColoredBox(
                                                color: kivilo.canvas,
                                                child: capture.kind == 'PHOTO'
                                                    ? MarkedNetworkPhoto(
                                                        url:
                                                            capture.posterUrl ??
                                                            capture.url,
                                                        annotations:
                                                            capture.annotations,
                                                        cacheWidth:
                                                            (54 *
                                                                    MediaQuery.devicePixelRatioOf(
                                                                      context,
                                                                    ))
                                                                .round()
                                                                .clamp(
                                                                  96,
                                                                  220,
                                                                ),
                                                      )
                                                    : VideoPoster(
                                                        posterUrl:
                                                            capture.posterUrl,
                                                        iconSize: 24,
                                                      ),
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  capture.kind == 'PHOTO'
                                                      ? t.photoNumber(index + 1)
                                                      : t.videoNumber(
                                                          index + 1,
                                                        ),
                                                  style: Theme.of(
                                                    context,
                                                  ).textTheme.labelLarge,
                                                ),
                                                if (detail.isNotEmpty) ...[
                                                  const SizedBox(height: 2),
                                                  Text(
                                                    detail,
                                                    maxLines: 2,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: Theme.of(
                                                      context,
                                                    ).textTheme.bodySmall,
                                                  ),
                                                ],
                                              ],
                                            ),
                                          ),
                                          Icon(
                                            selected
                                                ? Icons.check_circle
                                                : Icons.circle_outlined,
                                            color: selected
                                                ? kivilo.accent
                                                : kivilo.inkSubtle,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              );
                            }),
                        ],
                      )
                    : const SizedBox.shrink(),
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(_error!, style: TextStyle(color: kivilo.red)),
              ],
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _saving ? null : _save,
                child: Text(_saving ? t.saving : t.saveChanges),
              ),
            ],
          ),
        ),
      ),
    ),
  );
  }
}
