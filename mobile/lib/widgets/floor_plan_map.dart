import 'dart:async';
import 'dart:io';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../l10n/l10n.dart';
import '../models/floor_plan.dart';
import '../models/inspection.dart';
import '../services/api.dart';
import '../services/capture_queue.dart';
import '../services/document_file.dart';
import '../services/lidar_scanner.dart';
import '../services/photo_cache.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';
import '../ui/kivilo_view_tabs.dart';

enum FloorPlanPinState { notStarted, inProgress, reviewed, changesFlagged }

class FloorPlanMapWidget extends StatefulWidget {
  const FloorPlanMapWidget({
    super.key,
    required this.propertyId,
    required this.floorPlans,
    required this.canEdit,
    this.api,
    this.rooms = const [],
    this.flaggedRoomKeys = const {},
    this.onOpenRoom,
    this.onFloorPlansChanged,
    this.lidarScanner,
    this.openUrl,
    this.compactEmpty = false,
  });

  final String propertyId;
  final List<PropertyFloorPlan> floorPlans;
  final bool canEdit;
  final Api? api;
  final List<RoomSummary> rooms;
  final Set<String> flaggedRoomKeys;
  final void Function(RoomSummary room)? onOpenRoom;
  final Future<void> Function(List<PropertyFloorPlan> plans)?
  onFloorPlansChanged;
  final LidarScanner? lidarScanner;
  final Future<void> Function(Uri uri)? openUrl;
  final bool compactEmpty;

  @override
  State<FloorPlanMapWidget> createState() => _FloorPlanMapWidgetState();
}

class _FloorPlanMapWidgetState extends State<FloorPlanMapWidget> {
  late final _api = widget.api ?? Api();
  late final _lidar = widget.lidarScanner ?? const LidarScanner();
  late List<PropertyFloorPlan> _plans = List.of(widget.floorPlans);
  int _selectedLevel = 0;
  bool _lidarSupported = false;
  bool _editingPins = false;
  List<FloorPlanPin> _draftPins = const [];
  String? _selectedRoomChip;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_checkLidar());
  }

  @override
  void didUpdateWidget(FloorPlanMapWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.floorPlans != oldWidget.floorPlans) {
      _plans = List.of(widget.floorPlans);
      if (_selectedLevel >= _plans.length) _selectedLevel = 0;
    }
  }

  Future<void> _checkLidar() async {
    final supported = await _lidar.isSupported();
    if (mounted && supported != _lidarSupported) {
      setState(() => _lidarSupported = supported);
    }
  }

  PropertyFloorPlan? get _activePlan {
    if (_plans.isEmpty) return null;
    final index = _selectedLevel.clamp(0, _plans.length - 1);
    return _plans[index];
  }

  List<String> get _roomChoices {
    final seen = <String>{};
    final result = <String>[];
    for (final room in widget.rooms) {
      final key = normalizeRoomKey(room.name);
      if (seen.add(key)) result.add(room.name);
    }
    if (result.isEmpty) {
      result.addAll(const [
        'Living room',
        'Master bedroom',
        'Bedroom 2',
        'Kitchen',
        'Master bathroom',
        'Common bathroom',
        'Balcony',
      ]);
    }
    return result;
  }

  RoomSummary? _matchRoom(FloorPlanPin pin) {
    final key = pin.roomKey.isNotEmpty
        ? pin.roomKey
        : normalizeRoomKey(pin.label);
    for (final room in widget.rooms) {
      if (normalizeRoomKey(room.name) == key) return room;
    }
    return null;
  }

  FloorPlanPinState _pinState(FloorPlanPin pin, RoomSummary? room) {
    final key = room != null ? normalizeRoomKey(room.name) : pin.roomKey;
    if (widget.flaggedRoomKeys.contains(key)) {
      return FloorPlanPinState.changesFlagged;
    }
    if (room == null) return FloorPlanPinState.notStarted;
    if (room.status == 'REVIEWED') return FloorPlanPinState.reviewed;
    if (room.status == 'PENDING') return FloorPlanPinState.notStarted;
    return FloorPlanPinState.inProgress;
  }

  void _enterEditMode() {
    final plan = _activePlan;
    if (plan == null || plan.isPdf) return;
    setState(() {
      _editingPins = true;
      _draftPins = List.of(plan.pins);
      _selectedRoomChip = _roomChoices.firstOrNull;
      _error = null;
    });
  }

  void _placePinAt(Offset localPosition, Size boxSize) {
    if (!_editingPins || _selectedRoomChip == null) return;
    if (boxSize.width <= 0 || boxSize.height <= 0) return;
    final x = (localPosition.dx / boxSize.width).clamp(0.04, 0.96).toDouble();
    final y = (localPosition.dy / boxSize.height).clamp(0.04, 0.96).toDouble();
    final label = _selectedRoomChip!;
    final key = normalizeRoomKey(label);
    setState(() {
      _draftPins = [
        for (final existing in _draftPins)
          if (existing.roomKey != key) existing,
        FloorPlanPin(
          id: 'draft-$key',
          x: x,
          y: y,
          label: label,
          roomKey: key,
        ),
      ];
    });
  }

  void _dragPin(String pinId, Offset delta, Size boxSize) {
    if (!_editingPins || boxSize.width <= 0 || boxSize.height <= 0) return;
    setState(() {
      _draftPins = [
        for (final pin in _draftPins)
          if (pin.id == pinId)
            pin.copyWith(
              x: (pin.x + delta.dx / boxSize.width).clamp(0.04, 0.96).toDouble(),
              y: (pin.y + delta.dy / boxSize.height).clamp(0.04, 0.96).toDouble(),
            )
          else
            pin,
      ];
    });
  }

  Future<void> _savePins() async {
    final plan = _activePlan;
    if (plan == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await _api.saveFloorPlanPins(
        widget.propertyId,
        plan.id,
        _draftPins,
      );
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _editingPins = false;
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _mimeForFileName(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    return 'image/jpeg';
  }

  Future<void> _uploadFromPicker() async {
    final labelController = TextEditingController(
      text: _plans.isEmpty
          ? t.floorPlanDefaultLabel
          : 'Level ${_plans.length + 1}',
    );
    final choice = await showKiviloDrawer<({String source, String label})>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: Text(t.uploadLayout),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: labelController,
              maxLength: 80,
              decoration: InputDecoration(labelText: t.levelNameLabel),
            ),
            const SizedBox(height: kiviloButtonGap),
            FilledButton.icon(
              onPressed: () => Navigator.pop(drawerContext, (
                source: 'file',
                label: labelController.text.trim(),
              )),
              icon: const Icon(Icons.description_outlined),
              label: Text(t.uploadPdfOrImage),
            ),
            const SizedBox(height: kiviloButtonGap),
            OutlinedButton.icon(
              onPressed: () => Navigator.pop(drawerContext, (
                source: 'gallery',
                label: labelController.text.trim(),
              )),
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: Text(t.choosePhoto),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(drawerContext),
            child: Text(t.cancel),
          ),
        ],
      ),
    );
    await Future<void>.delayed(const Duration(milliseconds: 300));
    labelController.dispose();
    if (choice == null || !mounted) return;

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      XFile? picked;
      if (choice.source == 'file') {
        picked = await openFile(
          acceptedTypeGroups: const [
            XTypeGroup(
              label: 'Floor plans',
              extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
              uniformTypeIdentifiers: [
                'com.adobe.pdf',
                'public.jpeg',
                'public.png',
                'org.webmproject.webp',
              ],
            ),
          ],
        );
      } else {
        picked = await ImagePicker().pickImage(
          source: ImageSource.gallery,
          imageQuality: 90,
        );
      }
      if (picked == null || !mounted) return;
      final bytes = await picked.readAsBytes();
      final mimeType = _mimeForFileName(picked.name);
      final label = choice.label.isEmpty ? t.floorPlanDefaultLabel : choice.label;
      final updated = await _api.uploadFloorPlanBytes(
        widget.propertyId,
        clientId: newCaptureId(),
        label: label,
        mimeType: mimeType,
        bytes: bytes,
      );
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _selectedLevel = (updated.length - 1).clamp(0, updated.length);
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _scanWithLidar() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result = await _lidar.scanRoom();
      if (result == null || !mounted) return;
      final bytes = await File(result.imagePath).readAsBytes();
      final updated = await _api.uploadFloorPlanBytes(
        widget.propertyId,
        clientId: newCaptureId(),
        label: result.label,
        mimeType: 'image/png',
        bytes: bytes,
        source: 'LIDAR',
        areaSqm: result.areaSqm,
        pins: result.pins.map((pin) => pin.toJson()).toList(),
      );
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _selectedLevel = (updated.length - 1).clamp(0, updated.length);
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deleteActivePlan() async {
    final plan = _activePlan;
    if (plan == null) return;
    final confirmed = await showKiviloDrawer<bool>(
      context: context,
      builder: (drawerContext) => KiviloDrawer(
        title: Text(t.deleteFloorPlan),
        content: Text(t.deleteFloorPlanConfirm),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(drawerContext, false),
            child: Text(t.cancel),
          ),
          FilledButton(
            style: kiviloDangerFilled,
            onPressed: () => Navigator.pop(drawerContext, true),
            child: Text(t.deleteFloorPlan),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await _api.deleteFloorPlan(widget.propertyId, plan.id);
      if (!mounted) return;
      setState(() {
        _plans = updated;
        _selectedLevel = 0;
        _editingPins = false;
      });
      await widget.onFloorPlansChanged?.call(updated);
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openPdf(PropertyFloorPlan plan) async {
    final uri = Uri.parse(plan.url);
    if (widget.openUrl != null) {
      await widget.openUrl!(uri);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await DocumentFile().open(
        context,
        url: plan.url,
        fileName: '${plan.label}.pdf',
        mimeType: 'application/pdf',
      );
    } catch (failure) {
      if (mounted) setState(() => _error = plainError(failure));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = _activePlan;
    if (plan == null) {
      if (!widget.canEdit) return const SizedBox.shrink();
      if (widget.compactEmpty) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 4,
              child: _busy ? const LinearProgressIndicator() : null,
            ),
            const SizedBox(height: kiviloButtonGap),
            if (_error != null) ...[
              KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
              const SizedBox(height: kiviloButtonGap),
            ],
            OutlinedButton.icon(
              onPressed: _busy ? null : _uploadFromPicker,
              icon: const Icon(Icons.home_outlined),
              label: Text(t.addFloorPlan),
            ),
            if (_lidarSupported) ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: _busy ? null : _scanWithLidar,
                icon: const Icon(Icons.camera_alt_outlined),
                label: Text(t.scanRoomWithLidar),
              ),
            ],
          ],
        );
      }
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                t.floorPlansTitle,
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 6),
              Text(
                t.noFloorPlanBody,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: kiviloButtonGap),
              SizedBox(
                height: 4,
                child: _busy ? const LinearProgressIndicator() : null,
              ),
              if (_error != null) ...[
                const SizedBox(height: kiviloButtonGap),
                KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
              ],
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: _busy ? null : _uploadFromPicker,
                icon: const Icon(Icons.add_photo_alternate_outlined),
                label: Text(t.uploadLayout),
              ),
              if (_lidarSupported) ...[
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _scanWithLidar,
                  icon: const Icon(Icons.camera_alt_outlined),
                  label: Text(t.scanRoomWithLidar),
                ),
              ],
            ],
          ),
        ),
      );
    }

    final displayedPins = _editingPins ? _draftPins : plan.pins;

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(16),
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
                        plan.areaSqm != null
                            ? '${plan.label}, ${plan.areaSqm!.round()} sqm'
                            : plan.label,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      if (plan.isLidar)
                        Text(
                          t.lidarScanLabel,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                    ],
                  ),
                ),
                if (widget.canEdit && !_editingPins && !plan.isPdf)
                  TextButton.icon(
                    onPressed: _busy ? null : _enterEditMode,
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: Text(t.editPins),
                  ),
              ],
            ),
            if (widget.canEdit && plan.isPdf) ...[
              const SizedBox(height: 4),
              Text(
                t.floorPlanPdfPinsUnavailable,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
            const SizedBox(height: 8),
            SizedBox(
              height: 4,
              child: _busy ? const LinearProgressIndicator() : null,
            ),
            if (_plans.length > 1) ...[
              const SizedBox(height: 8),
              KiviloViewTabs(
                labels: [for (final item in _plans) item.label],
                selected: _selectedLevel.clamp(0, _plans.length - 1),
                onChanged: (index) => setState(() {
                  _selectedLevel = index;
                  _editingPins = false;
                }),
              ),
            ],
            if (_editingPins) ...[
              const SizedBox(height: 12),
              Text(
                _selectedRoomChip != null
                    ? t.tapLayoutToPlacePin(_selectedRoomChip!)
                    : t.selectRoomChipToPin,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (final roomName in _roomChoices) ...[
                      ChoiceChip(
                        label: Text(roomName),
                        selected: _selectedRoomChip == roomName,
                        onSelected: (_) =>
                            setState(() => _selectedRoomChip = roomName),
                      ),
                      const SizedBox(width: 8),
                    ],
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Container(
                decoration: BoxDecoration(
                  color: context.kivilo.surfaceRaised,
                  border: Border.all(color: context.kivilo.hairline),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: AspectRatio(
                  aspectRatio: plan.aspectRatio.clamp(0.65, 1.8),
                  child: InteractiveViewer(
                    panEnabled: !_editingPins,
                    minScale: 1.0,
                    maxScale: 4.0,
                    child: LayoutBuilder(
                      builder: (context, constraints) {
                        final boxSize = Size(
                          constraints.maxWidth,
                          constraints.maxHeight,
                        );
                        return GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTapUp: _editingPins
                              ? (details) =>
                                    _placePinAt(details.localPosition, boxSize)
                              : null,
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              _buildPlanSurface(plan),
                              for (final pin in displayedPins)
                                _buildPin(pin, boxSize),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: kiviloButtonGap),
              KiviloNotice(tone: KiviloTone.error, child: Text(_error!)),
            ],
            if (_editingPins) ...[
              const SizedBox(height: kiviloButtonGap),
              FilledButton(
                onPressed: _busy ? null : _savePins,
                child: Text(_busy ? t.saving : t.savePins),
              ),
              const SizedBox(height: kiviloButtonGap),
              TextButton(
                onPressed: _busy
                    ? null
                    : () => setState(() => _editingPins = false),
                child: Text(t.cancel),
              ),
            ] else if (widget.canEdit) ...[
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                onPressed: _busy ? null : _uploadFromPicker,
                icon: const Icon(Icons.add_photo_alternate_outlined),
                label: Text(t.uploadLayout),
              ),
              if (_lidarSupported) ...[
                const SizedBox(height: kiviloButtonGap),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _scanWithLidar,
                  icon: const Icon(Icons.camera_alt_outlined),
                  label: Text(t.scanRoomWithLidar),
                ),
              ],
              const SizedBox(height: kiviloButtonGap),
              OutlinedButton.icon(
                style: kiviloDangerOutlinedStyle(context),
                onPressed: _busy ? null : _deleteActivePlan,
                icon: const Icon(Icons.delete_outline),
                label: Text(t.deleteFloorPlan),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildPlanSurface(PropertyFloorPlan plan) {
    final kivilo = context.kivilo;
    Widget brokenPlaceholder() => Center(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.broken_image_outlined,
              size: 36,
              color: kivilo.inkSubtle,
            ),
            const SizedBox(height: 8),
            Text(
              t.floorPlanImageFailed,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
    if (plan.memoryBytes != null) {
      return Image.memory(
        plan.memoryBytes!,
        fit: BoxFit.contain,
        errorBuilder: (_, _, _) => brokenPlaceholder(),
      );
    }
    if (plan.isPdf) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.description_outlined,
                size: 36,
                color: kivilo.inkSubtle,
              ),
              const SizedBox(height: 8),
              Text(
                plan.label,
                style: Theme.of(context).textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              TextButton.icon(
                style: kiviloTertiaryStyle(context),
                onPressed: () => _openPdf(plan),
                icon: const Icon(Icons.open_in_new, size: 18),
                label: Text(t.openFloorPlanPdf),
              ),
            ],
          ),
        ),
      );
    }
    return Image(
      image: StoredNetworkImage(plan.posterUrl ?? plan.url),
      fit: BoxFit.contain,
      errorBuilder: (_, _, _) => brokenPlaceholder(),
    );
  }

  Widget _buildPin(FloorPlanPin pin, Size boxSize) {
    final kivilo = context.kivilo;
    final room = _matchRoom(pin);
    final state = _pinState(pin, room);
    final (bg, border, fg, icon, trailingText) = switch (state) {
      FloorPlanPinState.changesFlagged => (
        Color.alphaBlend(kivilo.redSoft, kivilo.surfaceRaised),
        kivilo.red,
        kivilo.red,
        Icons.flag_outlined,
        null,
      ),
      FloorPlanPinState.reviewed => (
        Color.alphaBlend(kivilo.greenSoft, kivilo.surfaceRaised),
        kivilo.green,
        kivilo.green,
        Icons.check_rounded,
        null,
      ),
      FloorPlanPinState.inProgress => (
        Color.alphaBlend(kivilo.roseBlush, kivilo.surfaceRaised),
        kivilo.accent,
        kivilo.accent,
        Icons.camera_alt_outlined,
        room != null && room.photos > 0 ? '${room.photos}' : null,
      ),
      FloorPlanPinState.notStarted => (
        kivilo.surfaceRaised,
        kivilo.hairline,
        kivilo.ink,
        Icons.circle_outlined,
        null,
      ),
    };

    final pill = Material(
      color: bg,
      elevation: 2,
      shadowColor: KiviloColors.ink.withValues(alpha: 0.18),
      shape: StadiumBorder(side: BorderSide(color: border, width: 1.5)),
      child: InkWell(
        borderRadius: BorderRadius.circular(99),
        onTap: _editingPins
            ? null
            : room != null && widget.onOpenRoom != null
            ? () => widget.onOpenRoom!(room)
            : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 14, color: fg),
              const SizedBox(width: 5),
              Text(
                pin.label,
                style: TextStyle(
                  color: fg,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (trailingText != null) ...[
                const SizedBox(width: 5),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 5,
                    vertical: 1,
                  ),
                  decoration: BoxDecoration(
                    color: KiviloColors.actionPink,
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    trailingText,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
              if (_editingPins) ...[
                const SizedBox(width: 4),
                GestureDetector(
                  onTap: () => setState(
                    () => _draftPins = [
                      for (final item in _draftPins)
                        if (item.id != pin.id) item,
                    ],
                  ),
                  child: Icon(Icons.close_rounded, size: 15, color: fg),
                ),
              ],
            ],
          ),
        ),
      ),
    );

    return Positioned(
      left: pin.x * boxSize.width,
      top: pin.y * boxSize.height,
      child: FractionalTranslation(
        translation: const Offset(-0.5, -0.5),
        child: _editingPins
            ? GestureDetector(
                onPanUpdate: (details) =>
                    _dragPin(pin.id, details.delta, boxSize),
                child: pill,
              )
            : pill,
      ),
    );
  }
}
