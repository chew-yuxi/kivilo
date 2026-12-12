import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../services/api_failure.dart';
import '../services/photo_cache.dart';
import '../ui/save_photo_copy.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_layout.dart';
import '../ui/kivilo_theme.dart';

/// A photo-level action shown beside Save, such as a note or retake.
class PhotoMarkAction {
  const PhotoMarkAction({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  final IconData icon;
  final String label;

  /// Runs after pending marks are written. Returns true to close the editor.
  final Future<bool> Function() onPressed;
}

class PhotoMarksResult {
  const PhotoMarksResult(this.annotations);
  final Map<String, dynamic>? annotations;
}

const quickSizeChips = <String>['< 1 cm', '1-5 cm', '5-15 cm', '> 15 cm'];

enum CaliperReference {
  creditCard(8.56),
  sgDollarCoin(2.47);

  const CaliperReference(this.lengthCm);
  final double lengthCm;
}

/// Computes the real-world length (in cm) of a scratch/mark segment from a
/// calibrated reference object segment in normalized 0..1 image coordinates.
double calculateCaliperLengthCm({
  required Offset refStart,
  required Offset refEnd,
  required Offset targetStart,
  required Offset targetEnd,
  required double imageWidth,
  required double imageHeight,
  required double referenceCm,
}) {
  final refPx = math.sqrt(
    math.pow((refEnd.dx - refStart.dx) * imageWidth, 2) +
        math.pow((refEnd.dy - refStart.dy) * imageHeight, 2),
  );
  if (refPx <= 0 || referenceCm <= 0) return 0;
  final targetPx = math.sqrt(
    math.pow((targetEnd.dx - targetStart.dx) * imageWidth, 2) +
        math.pow((targetEnd.dy - targetStart.dy) * imageHeight, 2),
  );
  return (targetPx / refPx) * referenceCm;
}

/// Formats a caliper measurement cleanly as mm (< 1 cm) or cm (>= 1 cm).
String formatCaliperLength(double lengthCm) {
  if (lengthCm < 1.0) {
    final mm = math.max(1, (lengthCm * 10).round());
    return '$mm mm';
  }
  return '${lengthCm.toStringAsFixed(1)} cm';
}

/// Applies or replaces a quick-size prefix on a mark note.
String applyQuickSizeToNote(String existingNote, String sizeChip) {
  var body = existingNote.trim();
  for (final chip in quickSizeChips) {
    if (body == chip) {
      body = '';
      break;
    }
    if (body.startsWith('$chip: ')) {
      body = body.substring(chip.length + 2).trim();
      break;
    }
    if (body.startsWith('$chip · ')) {
      body = body.substring(chip.length + 3).trim();
      break;
    }
    if (body.startsWith('$chip ')) {
      body = body.substring(chip.length + 1).trim();
      break;
    }
  }
  return body.isEmpty ? sizeChip : '$sizeChip: $body';
}

enum _MarkEditAction { done, redraw, delete }

typedef _MarkEditResult = ({_MarkEditAction action, String note});

/// Marks are normalized beside the original photo. They are never painted into its
/// bytes; the same geometry renders in the shared report.
class PhotoMarkScreen extends StatefulWidget {
  const PhotoMarkScreen({
    super.key,
    required this.image,
    this.placeholder,
    this.annotations,
    this.onChanged,
    this.saveLabel,
    this.actions = const [],
  });

  final ImageProvider image;

  /// The photo's small copy, shown while a full-size [image] downloads. Marking waits
  /// for the full photo, since marks are measured against it.
  final ImageProvider? placeholder;
  final Map<String, dynamic>? annotations;

  /// New captures persist each completed mark locally before upload is released.
  final Future<void> Function(Map<String, dynamic>?)? onChanged;
  final String? saveLabel;
  final List<PhotoMarkAction> actions;

  @override
  State<PhotoMarkScreen> createState() => _PhotoMarkScreenState();
}

class _PhotoMarkScreenState extends State<PhotoMarkScreen> {
  Future<ui.Image>? _imageFuture;
  late final List<Map<String, dynamic>> _marks = [
    for (final mark
        in (widget.annotations?['marks'] as List<dynamic>? ?? const []))
      Map<String, dynamic>.from(mark as Map),
  ];
  String _shape = 'ring';
  CaliperReference _caliperRef = CaliperReference.creditCard;
  Offset? _caliperRefStart;
  Offset? _caliperRefEnd;
  String? _pendingQuickSize;
  bool _dirty = false;
  int? _selectedIndex;
  int? _redrawIndex;
  int? _dragIndex;
  Offset? _panDownPoint;
  Offset? _dragStartPoint;
  Map<String, dynamic>? _dragStartMark;
  List<Map<String, dynamic>>? _dragBeforeMarks;
  bool _dragMoved = false;
  final List<Offset> _gesture = [];
  final List<List<Map<String, dynamic>>> _undoHistory = [];
  final List<List<Map<String, dynamic>>> _redoHistory = [];
  Future<void> _writes = Future.value();
  bool _saving = false;
  bool _acting = false;
  bool _canClose = false;
  bool _imageFailed = false;
  String? _saveError;

  Map<String, dynamic>? _annotations(ui.Image photo) => !_dirty
      ? widget.annotations
      : _marks.isEmpty
      ? null
      : {'w': photo.width, 'h': photo.height, 'marks': _snapshotMarks()};

  void _persistDraft() {
    final persist = widget.onChanged;
    if (persist == null) return;
    // Snapshot before another gesture or note changes the same maps.
    final marks = _snapshotMarks();
    _writes = _writes.then((_) async {
      try {
        final photo = await _imageFuture!;
        await persist(
          marks.isEmpty
              ? null
              : {'w': photo.width, 'h': photo.height, 'marks': marks},
        );
        if (mounted) setState(() => _saveError = null);
      } catch (error) {
        if (mounted) setState(() => _saveError = plainError(error));
      }
    });
  }

  Future<Uint8List> _photoBytes() async {
    final source = widget.image;
    if (source is MemoryImage) return source.bytes;
    if (source is StoredNetworkImage) return PhotoCache.bytes(source.url);
    if (source is FileImage) {
      try {
        return await source.file.readAsBytes();
      } on FileSystemException {
        // An upload can clear its file while the full photo is still open.
      }
    }
    final fullImage = await _imageFuture!;
    final png = await fullImage.toByteData(format: ui.ImageByteFormat.png);
    if (png == null) throw StateError('Unable to copy photo');
    return png.buffer.asUint8List(png.offsetInBytes, png.lengthInBytes);
  }

  Future<void> _saveAndClose() async {
    if (_saving) return;
    setState(() => _saving = true);
    try {
      final photo = await _imageFuture!;
      await _writes;
      final annotations = _annotations(photo);
      await widget.onChanged?.call(annotations);
      if (!mounted) return;
      setState(() => _canClose = true);
      // PopScope must rebuild before Android's back action can complete.
      await WidgetsBinding.instance.endOfFrame;
      if (mounted) Navigator.pop(context, PhotoMarksResult(annotations));
    } catch (error) {
      if (mounted) setState(() => _saveError = plainError(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Map<String, dynamic> _cloneMark(Map<String, dynamic> mark) {
    final copy = Map<String, dynamic>.from(mark);
    if (copy['points'] is List) {
      copy['points'] = [
        for (final point in copy['points'] as List)
          Map<String, dynamic>.from(point as Map),
      ];
    }
    return copy;
  }

  List<Map<String, dynamic>> _snapshotMarks() => [
    for (final mark in _marks) _cloneMark(mark),
  ];

  void _recordChange() {
    _undoHistory.add(_snapshotMarks());
    _redoHistory.clear();
  }

  void _restoreMarks(List<Map<String, dynamic>> marks) {
    _marks
      ..clear()
      ..addAll([for (final mark in marks) _cloneMark(mark)]);
    _gesture.clear();
    _selectedIndex = null;
    _redrawIndex = null;
    _dragIndex = null;
    _dragStartPoint = null;
    _dragStartMark = null;
    _dragBeforeMarks = null;
    _dragMoved = false;
    _dirty = true;
  }

  void _undo() {
    if (_undoHistory.isEmpty) return;
    setState(() {
      _redoHistory.add(_snapshotMarks());
      _restoreMarks(_undoHistory.removeLast());
    });
    _persistDraft();
  }

  void _redo() {
    if (_redoHistory.isEmpty) return;
    setState(() {
      _undoHistory.add(_snapshotMarks());
      _restoreMarks(_redoHistory.removeLast());
    });
    _persistDraft();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _imageFuture ??= _resolveImage();
  }

  Future<ui.Image> _resolveImage() {
    final result = Completer<ui.Image>();
    final stream = widget.image.resolve(createLocalImageConfiguration(context));
    late ImageStreamListener listener;
    listener = ImageStreamListener(
      (info, _) {
        stream.removeListener(listener);
        if (!result.isCompleted) result.complete(info.image);
      },
      onError: (Object error, StackTrace? stack) {
        stream.removeListener(listener);
        if (mounted) setState(() => _imageFailed = true);
        if (!result.isCompleted) result.completeError(error, stack);
      },
    );
    stream.addListener(listener);
    return result.future;
  }

  double _unit(double value, double extent) =>
      (value / extent).clamp(0.0, 1.0).toDouble();

  Map<String, dynamic> _translateMark(
    Map<String, dynamic> source,
    double dx,
    double dy,
  ) {
    final copy = _cloneMark(source);
    double n(String key) => (copy[key] as num).toDouble();
    final shape = copy['shape'] as String?;
    if (shape == 'ring') {
      final rx = n('rx').clamp(0.0, 0.5).toDouble();
      final ry = n('ry').clamp(0.0, 0.5).toDouble();
      copy['cx'] = (n('cx') + dx).clamp(rx, 1.0 - rx).toDouble();
      copy['cy'] = (n('cy') + dy).clamp(ry, 1.0 - ry).toDouble();
      return copy;
    }
    if (shape == 'arrow') {
      final tx = n('tx');
      final ty = n('ty');
      final hx = n('hx');
      final hy = n('hy');
      final clampedDx = dx
          .clamp(-math.min(tx, hx), 1.0 - math.max(tx, hx))
          .toDouble();
      final clampedDy = dy
          .clamp(-math.min(ty, hy), 1.0 - math.max(ty, hy))
          .toDouble();
      copy['tx'] = tx + clampedDx;
      copy['ty'] = ty + clampedDy;
      copy['hx'] = hx + clampedDx;
      copy['hy'] = hy + clampedDy;
      return copy;
    }
    final rawPoints = copy['points'] as List<dynamic>? ?? const [];
    if (rawPoints.isEmpty) return copy;
    var minX = 1.0;
    var maxX = 0.0;
    var minY = 1.0;
    var maxY = 0.0;
    for (final raw in rawPoints) {
      final p = raw as Map<String, dynamic>;
      final x = (p['x'] as num).toDouble();
      final y = (p['y'] as num).toDouble();
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    final clampedDx = dx.clamp(-minX, 1.0 - maxX).toDouble();
    final clampedDy = dy.clamp(-minY, 1.0 - maxY).toDouble();
    copy['points'] = [
      for (final raw in rawPoints)
        {
          'x': ((raw as Map<String, dynamic>)['x'] as num).toDouble() + clampedDx,
          'y': (raw['y'] as num).toDouble() + clampedDy,
        },
    ];
    return copy;
  }

  void _startGesture(Offset point, Size size) {
    final origin = _panDownPoint ?? point;
    _panDownPoint = null;
    if (_redrawIndex == null && _shape != 'measure') {
      final hit = _hitTest(origin, size);
      if (hit != null) {
        final startMark = _cloneMark(_marks[hit]);
        final beforeMarks = _snapshotMarks();
        final delta = point - origin;
        final moved = delta.distance >= 3;
        setState(() {
          _dragIndex = hit;
          _dragStartPoint = origin;
          _dragStartMark = startMark;
          _dragBeforeMarks = beforeMarks;
          _dragMoved = moved;
          _selectedIndex = hit;
          _gesture.clear();
          if (moved) {
            _marks[hit] = _translateMark(
              startMark,
              delta.dx / size.width,
              delta.dy / size.height,
            );
            _dirty = true;
          }
        });
        return;
      }
    }
    if (_marks.length >= 12 && _redrawIndex == null) return;
    setState(() {
      _selectedIndex = null;
      _gesture
        ..clear()
        ..add(origin);
      if (point != origin) _gesture.add(point);
    });
  }

  void _updateGesture(Offset point, Size size) {
    if (_dragIndex != null &&
        _dragStartPoint != null &&
        _dragStartMark != null) {
      final delta = point - _dragStartPoint!;
      if (!_dragMoved && delta.distance < 3) return;
      setState(() {
        _dragMoved = true;
        _marks[_dragIndex!] = _translateMark(
          _dragStartMark!,
          delta.dx / size.width,
          delta.dy / size.height,
        );
        _dirty = true;
      });
      return;
    }
    if (_gesture.isEmpty) return;
    setState(() => _gesture.add(point));
  }

  Future<void> _finishGesture(Size size, ui.Image photo) async {
    if (_dragIndex != null) {
      final moved = _dragMoved;
      final before = _dragBeforeMarks;
      setState(() {
        if (moved && before != null) {
          _undoHistory.add(before);
          _redoHistory.clear();
        }
        _dragIndex = null;
        _dragStartPoint = null;
        _dragStartMark = null;
        _dragBeforeMarks = null;
        _dragMoved = false;
      });
      if (moved) _persistDraft();
      return;
    }
    final bounds = _gesture.isEmpty
        ? Rect.zero
        : _gesture
              .skip(1)
              .fold(
                Rect.fromCircle(center: _gesture.first, radius: 0),
                (rect, point) => rect.expandToInclude(
                  Rect.fromCircle(center: point, radius: 0),
                ),
              );
    final tooSmall = _shape == 'ring'
        ? math.max(bounds.width, bounds.height) < 10
        : _gesture.length < 2 || (_gesture.last - _gesture.first).distance < 10;
    if (_gesture.length < 2 || tooSmall) {
      setState(() => _gesture.clear());
      return;
    }

    if (_shape == 'measure' && _redrawIndex == null) {
      final start = Offset(
        _unit(_gesture.first.dx, size.width),
        _unit(_gesture.first.dy, size.height),
      );
      final end = Offset(
        _unit(_gesture.last.dx, size.width),
        _unit(_gesture.last.dy, size.height),
      );
      if (_caliperRefStart == null || _caliperRefEnd == null) {
        setState(() {
          _caliperRefStart = start;
          _caliperRefEnd = end;
          _gesture.clear();
        });
        return;
      }
      final cm = calculateCaliperLengthCm(
        refStart: _caliperRefStart!,
        refEnd: _caliperRefEnd!,
        targetStart: start,
        targetEnd: end,
        imageWidth: photo.width.toDouble(),
        imageHeight: photo.height.toDouble(),
        referenceCm: _caliperRef.lengthCm,
      );
      final label = formatCaliperLength(cm);
      final mark = <String, dynamic>{
        'shape': 'freehand',
        'points': [
          {'x': start.dx, 'y': start.dy},
          {'x': end.dx, 'y': end.dy},
        ],
        'measureLabel': label,
        'note': label,
      };
      final index = _marks.length;
      setState(() {
        _recordChange();
        _marks.add(mark);
        _gesture.clear();
        _selectedIndex = index;
        _dirty = true;
      });
      _persistDraft();
      await _editMark(index, newMark: true);
      return;
    }

    final wasRedraw = _redrawIndex != null;
    final existingNote = !wasRedraw
        ? _pendingQuickSize
        : _marks[_redrawIndex!]['note'] as String?;
    final mark = switch (_shape) {
      'ring' => _ringFromGesture(size, note: existingNote),
      'arrow' => _arrowFromGesture(size, note: existingNote),
      _ => _freehandFromGesture(size, note: existingNote),
    };
    final index = _redrawIndex ?? _marks.length;
    setState(() {
      _recordChange();
      if (!wasRedraw) {
        _marks.add(mark);
        _pendingQuickSize = null;
      } else {
        _marks[_redrawIndex!] = mark;
      }
      _gesture.clear();
      _redrawIndex = null;
      _selectedIndex = index;
      _dirty = true;
    });
    _persistDraft();
    await _editMark(index, newMark: !wasRedraw);
  }

  void _applyQuickSizeChip(String chip) {
    if (_marks.isEmpty) {
      setState(() {
        _pendingQuickSize = _pendingQuickSize == chip ? null : chip;
      });
      return;
    }
    final targetIndex = _selectedIndex ?? (_marks.length - 1);
    final current = _marks[targetIndex]['note'] as String? ?? '';
    final updated = applyQuickSizeToNote(current, chip);
    if (updated == current) return;
    setState(() {
      _recordChange();
      _marks[targetIndex]['note'] = updated;
      _selectedIndex = targetIndex;
      _dirty = true;
    });
    _persistDraft();
  }

  Map<String, dynamic> _ringFromGesture(Size size, {String? note}) {
    var left = _gesture.first.dx;
    var right = left;
    var top = _gesture.first.dy;
    var bottom = top;
    for (final point in _gesture.skip(1)) {
      left = math.min(left, point.dx);
      right = math.max(right, point.dx);
      top = math.min(top, point.dy);
      bottom = math.max(bottom, point.dy);
    }
    final width = math.max(right - left, 18.0);
    final height = math.max(bottom - top, 18.0);
    return <String, dynamic>{
      'shape': 'ring',
      'cx': _unit((left + right) / 2, size.width),
      'cy': _unit((top + bottom) / 2, size.height),
      'rx': _unit(width / 2, size.width),
      'ry': _unit(height / 2, size.height),
      if (note != null && note.isNotEmpty) 'note': note,
    };
  }

  Map<String, dynamic> _arrowFromGesture(Size size, {String? note}) =>
      <String, dynamic>{
        'shape': 'arrow',
        'tx': _unit(_gesture.first.dx, size.width),
        'ty': _unit(_gesture.first.dy, size.height),
        'hx': _unit(_gesture.last.dx, size.width),
        'hy': _unit(_gesture.last.dy, size.height),
        if (note != null && note.isNotEmpty) 'note': note,
      };

  Map<String, dynamic> _freehandFromGesture(Size size, {String? note}) {
    final spaced = <Offset>[_gesture.first];
    for (final point in _gesture.skip(1)) {
      if ((point - spaced.last).distance >= 2) spaced.add(point);
    }
    if (spaced.last != _gesture.last) spaced.add(_gesture.last);
    final points = spaced.length <= 256
        ? spaced
        : [
            for (var index = 0; index < 256; index++)
              spaced[(index * (spaced.length - 1) / 255).round()],
          ];
    return <String, dynamic>{
      'shape': 'freehand',
      'points': [
        for (final point in points)
          {'x': _unit(point.dx, size.width), 'y': _unit(point.dy, size.height)},
      ],
      if (note != null && note.isNotEmpty) 'note': note,
    };
  }

  void _selectMark(Offset point, Size size) {
    final index = _hitTest(point, size);
    setState(() => _selectedIndex = index);
    if (index != null) unawaited(_editMark(index));
  }

  int? _hitTest(Offset point, Size size) {
    for (var index = _marks.length - 1; index >= 0; index--) {
      final mark = _marks[index];
      double n(String key) => (mark[key] as num).toDouble();
      if (mark['shape'] == 'ring') {
        final center = Offset(n('cx') * size.width, n('cy') * size.height);
        final rx = math.max(n('rx') * size.width, 1);
        final ry = math.max(n('ry') * size.height, 1);
        final normalized = math.sqrt(
          math.pow((point.dx - center.dx) / rx, 2) +
              math.pow((point.dy - center.dy) / ry, 2),
        );
        final tolerance = 24 / math.max(rx, ry);
        final allowInterior = _shape == 'ring';
        if ((normalized - 1).abs() <= tolerance ||
            (allowInterior && normalized < 1)) {
          return index;
        }
      } else if (mark['shape'] == 'arrow') {
        final tail = Offset(n('tx') * size.width, n('ty') * size.height);
        final head = Offset(n('hx') * size.width, n('hy') * size.height);
        if (_distanceToSegment(point, tail, head) <= 28) return index;
      } else {
        final points = (mark['points'] as List<dynamic>)
            .map((value) => value as Map<dynamic, dynamic>)
            .map(
              (value) => Offset(
                (value['x'] as num).toDouble() * size.width,
                (value['y'] as num).toDouble() * size.height,
              ),
            )
            .toList();
        for (var pointIndex = 1; pointIndex < points.length; pointIndex++) {
          if (_distanceToSegment(
                point,
                points[pointIndex - 1],
                points[pointIndex],
              ) <=
              28) {
            return index;
          }
        }
      }
    }
    return null;
  }

  double _distanceToSegment(Offset point, Offset a, Offset b) {
    final segment = b - a;
    final lengthSquared = segment.dx * segment.dx + segment.dy * segment.dy;
    if (lengthSquared == 0) return (point - a).distance;
    final t =
        (((point - a).dx * segment.dx + (point - a).dy * segment.dy) /
                lengthSquared)
            .clamp(0.0, 1.0);
    return (point - (a + segment * t)).distance;
  }

  Future<void> _editMark(int index, {bool newMark = false}) async {
    if (!mounted || index >= _marks.length) return;
    final result = await showKiviloDrawer<_MarkEditResult>(
      context: context,
      builder: (context) => _MarkEditorDrawer(
        index: index,
        newMark: newMark,
        initialNote: _marks[index]['note'] as String? ?? '',
      ),
    );
    if (!mounted || index >= _marks.length) return;
    if (result?.action == _MarkEditAction.delete) {
      setState(() {
        _recordChange();
        _marks.removeAt(index);
        _selectedIndex = null;
        _dirty = true;
      });
      _persistDraft();
      return;
    }
    if (result?.action == _MarkEditAction.redraw) {
      setState(() {
        _shape = _marks[index]['shape'] as String;
        _selectedIndex = index;
        _redrawIndex = index;
      });
      return;
    }
    if (result?.action == _MarkEditAction.done) {
      final note = result!.note.trim();
      final previousNote = _marks[index]['note'] as String? ?? '';
      if (note == previousNote) return;
      setState(() {
        if (!newMark) _recordChange();
        if (note.isEmpty) {
          _marks[index].remove('note');
        } else {
          _marks[index]['note'] = note;
        }
        _selectedIndex = index;
        _dirty = true;
      });
      _persistDraft();
    }
  }

  Future<void> _runAction(PhotoMarkAction action) async {
    if (_saving || _acting) return;
    _acting = true;
    final bool close;
    try {
      await _writes;
      close = await action.onPressed();
    } finally {
      _acting = false;
    }
    if (!close || !mounted) return;
    setState(() => _canClose = true);
    await WidgetsBinding.instance.endOfFrame;
    if (mounted) Navigator.pop(context);
  }

  String get _hint {
    if (_dragIndex != null) return 'Move mark ${_dragIndex! + 1}';
    if (_redrawIndex != null) return 'Redraw mark ${_redrawIndex! + 1}';
    if (_marks.length >= 12) return 'This photo has the most marks it can hold, 12';
    if (_shape == 'measure') {
      if (_caliperRefStart == null || _caliperRefEnd == null) {
        return _caliperRef == CaliperReference.creditCard
            ? t.markCaliperHintCard
            : t.markCaliperHintCoin;
      }
      return t.markCaliperHintMeasure;
    }
    if (_pendingQuickSize != null) {
      return t.markCaliperQuickSizeHint(_pendingQuickSize!);
    }
    if (_marks.isNotEmpty) return 'Drag a mark to move it, or tap to edit';
    return switch (_shape) {
      'ring' => 'Draw around the issue',
      'arrow' => 'Draw from open space toward the issue',
      _ => 'Draw over the detail',
    };
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return PopScope(
      canPop:
          _canClose || (!_saving && (widget.onChanged == null || _imageFailed)),
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) unawaited(_saveAndClose());
      },
      child: AbsorbPointer(
        absorbing: _saving,
        child: Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            foregroundColor: Colors.white,
            surfaceTintColor: Colors.transparent,
            systemOverlayStyle: SystemUiOverlayStyle.light,
            titleTextStyle: theme.appBarTheme.titleTextStyle?.copyWith(
              color: Colors.white,
            ),
            centerTitle: widget.actions.isEmpty,
            titleSpacing: widget.actions.isEmpty ? null : 0,
            // Labelled photo actions scroll horizontally when narrow so Save never overflows.
            title: widget.actions.isEmpty
                ? Text(
                    t.markPhoto,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  )
                : SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (final action in widget.actions)
                          SizedBox(
                            width: 60,
                            child: _Tool(
                              icon: action.icon,
                              label: action.label,
                              onPressed: _saving
                                  ? null
                                  : () => _runAction(action),
                            ),
                          ),
                      ],
                    ),
                  ),
            toolbarHeight: widget.actions.isEmpty
                ? null
                : math.max(
                    64,
                    50 + 20 * (MediaQuery.textScalerOf(context).scale(14) / 14),
                  ),
            actions: [
              Padding(
                padding: const EdgeInsets.only(left: 4, right: 12),
                child: FutureBuilder<ui.Image>(
                  future: _imageFuture,
                  builder: (context, snapshot) {
                    final photo = snapshot.data;
                    return FilledButton(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(0, 40),
                      ),
                      onPressed: photo == null || _saving
                          ? null
                          : _saveAndClose,
                      child: Text(
                        _saving ? t.saving : widget.saveLabel ?? t.save,
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
          body: FutureBuilder<ui.Image>(
            future: _imageFuture,
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return Center(
                  child: Padding(
                    padding: kiviloScreenPadding,
                    child: Text(
                      t.photoOpenFailed(plainError(snapshot.error!)),
                      style: const TextStyle(color: Colors.white),
                    ),
                  ),
                );
              }
              if (!snapshot.hasData) {
                return Stack(
                  alignment: Alignment.center,
                  children: [
                    if (widget.placeholder != null)
                      Positioned.fill(
                        child: Image(
                          image: widget.placeholder!,
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) => const SizedBox.shrink(),
                        ),
                      ),
                    const CircularProgressIndicator(color: Colors.white),
                  ],
                );
              }
              final photo = snapshot.data!;
              return SafeArea(
                top: false,
                child: Column(
                  children: [
                    if (_saveError != null)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                        child: Text(
                          'Could not save marks. $_saveError',
                          style: const TextStyle(color: KiviloColors.redBorder),
                        ),
                      ),
                    Expanded(
                      child: Center(
                        child: LayoutBuilder(
                          builder: (context, limits) {
                            final aspect = photo.width / photo.height;
                            final width = math.min(
                              limits.maxWidth,
                              limits.maxHeight * aspect,
                            );
                            final height = width / aspect;
                            final size = Size(width, height);
                            return SizedBox(
                              width: width,
                              height: height,
                              child: GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTapUp: (details) =>
                                    _selectMark(details.localPosition, size),
                                onPanDown: (details) =>
                                    _panDownPoint = details.localPosition,
                                onPanCancel: () => _panDownPoint = null,
                                onPanStart: (details) =>
                                    _startGesture(details.localPosition, size),
                                onPanUpdate: (details) =>
                                    _updateGesture(details.localPosition, size),
                                onPanEnd: (_) =>
                                    unawaited(_finishGesture(size, photo)),
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    Image(
                                      image: widget.image,
                                      fit: BoxFit.fill,
                                    ),
                                    CustomPaint(
                                      painter: MarkPainter(
                                        _marks,
                                        selectedIndex: _selectedIndex,
                                        previewShape: _shape,
                                        previewPoints: _gesture,
                                        fontFamily:
                                            theme.textTheme.bodyMedium?.fontFamily,
                                        caliperRefStart: _shape == 'measure'
                                            ? _caliperRefStart
                                            : null,
                                        caliperRefEnd: _shape == 'measure'
                                            ? _caliperRefEnd
                                            : null,
                                        caliperRefLabel: _shape == 'measure'
                                            ? '${_caliperRef.lengthCm.toStringAsFixed(2)} cm'
                                            : null,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    SavePhotoCopy(bytes: _photoBytes, onDark: true),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                      child: Text(
                        _hint,
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: Colors.white70),
                      ),
                    ),
                    if (_marks.isNotEmpty)
                      SizedBox(
                        height: 56,
                        child: ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                          scrollDirection: Axis.horizontal,
                          itemCount: _marks.length,
                          separatorBuilder: (_, _) => const SizedBox(width: 8),
                          itemBuilder: (context, index) {
                            final note = _marks[index]['note'] as String?;
                            final selected = _selectedIndex == index;
                            return Material(
                              color: selected
                                  ? KiviloColors.pink
                                  : Colors.white12,
                              borderRadius: BorderRadius.circular(12),
                              child: InkWell(
                                onTap: () => unawaited(_editMark(index)),
                                borderRadius: BorderRadius.circular(12),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                  ),
                                  child: Row(
                                    children: [
                                      Icon(
                                        _marks[index]['measureLabel'] != null
                                            ? Icons.compare_arrows_outlined
                                            : switch (_marks[index]['shape']) {
                                                'ring' => Icons.circle_outlined,
                                                'arrow' => Icons.arrow_outward,
                                                _ => Icons.gesture,
                                              },
                                        size: 18,
                                        color: Colors.white,
                                      ),
                                      const SizedBox(width: 8),
                                      ConstrainedBox(
                                        constraints: const BoxConstraints(
                                          maxWidth: 240,
                                        ),
                                        child: Text(
                                          note == null || note.isEmpty
                                              ? 'Mark ${index + 1}'
                                              : '${index + 1}. $note',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontWeight: FontWeight.w600,
                                          ),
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
                    if (_shape == 'measure' && _redrawIndex == null)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
                        child: Column(
                          children: [
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(
                                children: [
                                  for (final chip in quickSizeChips) ...[
                                    _DarkChoiceChip(
                                      label: chip,
                                      selected: _pendingQuickSize == chip,
                                      onTap: () => _applyQuickSizeChip(chip),
                                    ),
                                    const SizedBox(width: 8),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(height: 8),
                            SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(
                                children: [
                                  _DarkChoiceChip(
                                    label: t.markCaliperCard,
                                    selected:
                                        _caliperRef ==
                                        CaliperReference.creditCard,
                                    onTap: () => setState(() {
                                      _caliperRef = CaliperReference.creditCard;
                                      _caliperRefStart = null;
                                      _caliperRefEnd = null;
                                    }),
                                  ),
                                  const SizedBox(width: 8),
                                  _DarkChoiceChip(
                                    label: t.markCaliperCoin,
                                    selected:
                                        _caliperRef ==
                                        CaliperReference.sgDollarCoin,
                                    onTap: () => setState(() {
                                      _caliperRef =
                                          CaliperReference.sgDollarCoin;
                                      _caliperRefStart = null;
                                      _caliperRefEnd = null;
                                    }),
                                  ),
                                  if (_caliperRefStart != null) ...[
                                    const SizedBox(width: 8),
                                    _DarkChoiceChip(
                                      label: t.markCaliperResetRef,
                                      selected: false,
                                      onTap: () => setState(() {
                                        _caliperRefStart = null;
                                        _caliperRefEnd = null;
                                      }),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
                      child: LayoutBuilder(
                        builder: (context, constraints) {
                          final scale =
                              MediaQuery.textScalerOf(context).scale(14) / 14;
                          final toolWidth = math.max(58.0, 56.0 * scale);
                          final scrollable =
                              constraints.maxWidth < toolWidth * 6 + 16;
                          Widget wrapTool(Widget child) => scrollable
                              ? SizedBox(width: toolWidth, child: child)
                              : Expanded(child: child);
                          final row = Row(
                            mainAxisSize: scrollable
                                ? MainAxisSize.min
                                : MainAxisSize.max,
                            children: [
                              for (final (shape, icon, label) in [
                                ('ring', Icons.circle_outlined, t.markCircle),
                                ('arrow', Icons.arrow_outward, t.markArrow),
                                ('freehand', Icons.gesture, t.markFreehand),
                                (
                                  'measure',
                                  Icons.compare_arrows_outlined,
                                  t.markMeasure,
                                ),
                              ])
                                wrapTool(
                                  _Tool(
                                    icon: icon,
                                    label: label,
                                    selected: _shape == shape,
                                    onPressed: _redrawIndex == null
                                        ? () => setState(() => _shape = shape)
                                        : null,
                                  ),
                                ),
                              const SizedBox(
                                height: 32,
                                child: VerticalDivider(color: Colors.white24),
                              ),
                              wrapTool(
                                _Tool(
                                  icon: Icons.undo,
                                  label: t.undo,
                                  onPressed: _undoHistory.isEmpty
                                      ? null
                                      : _undo,
                                ),
                              ),
                              wrapTool(
                                _Tool(
                                  icon: Icons.redo,
                                  label: t.redo,
                                  onPressed: _redoHistory.isEmpty
                                      ? null
                                      : _redo,
                                ),
                              ),
                            ],
                          );
                          if (!scrollable) return row;
                          return SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: row,
                          );
                        },
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

/// A white icon and label for the black photo screens, where the pink-filled
/// buttons of the rest of the app would read as a form instead of a tool.
class _Tool extends StatelessWidget {
  const _Tool({
    required this.icon,
    required this.label,
    required this.onPressed,
    this.selected = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final color = onPressed == null
        ? Colors.white38
        : selected
        ? KiviloColors.pink
        : Colors.white;
    return Semantics(
      button: true,
      selected: selected,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(12),
          child: Ink(
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(
              color: selected ? Colors.white12 : null,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, color: color, size: 24),
                const SizedBox(height: 4),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: color,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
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

class _MarkEditorDrawer extends StatefulWidget {
  const _MarkEditorDrawer({
    required this.index,
    required this.newMark,
    required this.initialNote,
  });

  final int index;
  final bool newMark;
  final String initialNote;

  @override
  State<_MarkEditorDrawer> createState() => _MarkEditorDrawerState();
}

class _MarkEditorDrawerState extends State<_MarkEditorDrawer> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.initialNote,
  );

  void _close(_MarkEditAction action) {
    Navigator.pop(context, (action: action, note: _controller.text));
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return KiviloDrawer(
      title: Text(
        widget.newMark
            ? t.addNoteToMark(widget.index + 1)
            : t.editMark(widget.index + 1),
      ),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(widget.newMark ? t.markNoteNew : t.markNoteEdit),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final chip in quickSizeChips)
                ChoiceChip(
                  selected: _controller.text.trim().startsWith(chip),
                  label: Text(chip),
                  onSelected: (_) {
                    setState(() {
                      _controller.text = applyQuickSizeToNote(
                        _controller.text,
                        chip,
                      );
                    });
                  },
                ),
            ],
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _controller,
            autofocus: widget.newMark,
            minLines: 3,
            maxLines: 6,
            maxLength: 500,
            decoration: InputDecoration(
              labelText: t.note,
              hintText: t.markNoteHint,
              alignLabelWithHint: true,
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () => _close(_MarkEditAction.done),
            child: Text(t.saveMark),
          ),
          const SizedBox(height: 6),
          KiviloButtonRow(
            spacing: 10,
            children: [
              OutlinedButton.icon(
                onPressed: () => _close(_MarkEditAction.redraw),
                icon: const Icon(Icons.gesture, size: 18),
                label: Text(
                  t.redraw,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              OutlinedButton.icon(
                style: kiviloDangerOutlinedStyle(context),
                onPressed: () => _close(_MarkEditAction.delete),
                icon: const Icon(Icons.delete_outline, size: 18),
                label: Text(
                  t.delete,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DarkChoiceChip extends StatelessWidget {
  const _DarkChoiceChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? KiviloColors.actionPink : const Color(0xFF27272A),
      borderRadius: BorderRadius.circular(99),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(99),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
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
    );
  }
}

/// Draws marks over a photo laid out at exactly the image's box. Shared by the editor
/// and the signed report, so a ring looks the same wherever it is read.
class MarkPainter extends CustomPainter {
  const MarkPainter(
    this.marks, {
    this.selectedIndex,
    this.previewShape = 'ring',
    this.previewPoints = const [],
    this.fontFamily,
    this.caliperRefStart,
    this.caliperRefEnd,
    this.caliperRefLabel,
  });

  final List<Map<String, dynamic>> marks;
  final int? selectedIndex;
  final String previewShape;
  final List<Offset> previewPoints;
  final String? fontFamily;
  final Offset? caliperRefStart;
  final Offset? caliperRefEnd;
  final String? caliperRefLabel;

  @override
  void paint(Canvas canvas, Size size) {
    if (caliperRefStart != null && caliperRefEnd != null) {
      _paintCaliperRef(
        canvas,
        size,
        Offset(
          caliperRefStart!.dx * size.width,
          caliperRefStart!.dy * size.height,
        ),
        Offset(
          caliperRefEnd!.dx * size.width,
          caliperRefEnd!.dy * size.height,
        ),
        caliperRefLabel ?? 'Ref',
      );
    }
    for (var index = 0; index < marks.length; index++) {
      _paintMark(
        canvas,
        size,
        marks[index],
        number: index + 1,
        selected: selectedIndex == index,
      );
    }
    if (previewPoints.length > 1) {
      final path = Path()
        ..moveTo(previewPoints.first.dx, previewPoints.first.dy);
      if (previewShape == 'ring' || previewShape == 'freehand') {
        for (final point in previewPoints.skip(1)) {
          path.lineTo(point.dx, point.dy);
        }
      } else if (previewShape == 'measure') {
        path.addPath(
          _caliperSegment(previewPoints.first, previewPoints.last),
          Offset.zero,
        );
      } else {
        path.addPath(
          _arrow(previewPoints.first, previewPoints.last, size),
          Offset.zero,
        );
      }
      _paintRim(canvas, path, size, selected: false);
    }
  }

  Path _caliperSegment(Offset a, Offset b) {
    final angle = math.atan2(b.dy - a.dy, b.dx - a.dx);
    final perp = angle + math.pi / 2;
    const tick = 8.0;
    final dx = tick * math.cos(perp);
    final dy = tick * math.sin(perp);
    return Path()
      ..moveTo(a.dx, a.dy)
      ..lineTo(b.dx, b.dy)
      ..moveTo(a.dx - dx, a.dy - dy)
      ..lineTo(a.dx + dx, a.dy + dy)
      ..moveTo(b.dx - dx, b.dy - dy)
      ..lineTo(b.dx + dx, b.dy + dy);
  }

  void _paintCaliperRef(
    Canvas canvas,
    Size size,
    Offset start,
    Offset end,
    String label,
  ) {
    final path = _caliperSegment(start, end);
    final width = math.max(2.0, math.min(size.width, size.height) / 110);
    canvas.drawPath(
      path,
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = width * 2.1
        ..strokeCap = StrokeCap.round,
    );
    canvas.drawPath(
      path,
      Paint()
        ..color = const Color(0xFFF59E0B)
        ..style = PaintingStyle.stroke
        ..strokeWidth = width
        ..strokeCap = StrokeCap.round,
    );
    _paintPillLabel(
      canvas,
      Offset((start.dx + end.dx) / 2, (start.dy + end.dy) / 2 - 18),
      'Ref: $label',
      background: const Color(0xFFB45309),
    );
  }

  void _paintPillLabel(
    Canvas canvas,
    Offset center,
    String text, {
    Color background = const Color(0xFF111827),
  }) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(
          color: Colors.white,
          fontFamily: fontFamily,
          fontSize: 11,
          fontWeight: FontWeight.w700,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    final rect = RRect.fromRectAndRadius(
      Rect.fromCenter(
        center: center,
        width: painter.width + 14,
        height: painter.height + 8,
      ),
      const Radius.circular(99),
    );
    canvas.drawRRect(rect, Paint()..color = background.withValues(alpha: 0.92));
    painter.paint(
      canvas,
      center - Offset(painter.width / 2, painter.height / 2),
    );
  }

  void _paintMark(
    Canvas canvas,
    Size size,
    Map<String, dynamic> mark, {
    required int number,
    required bool selected,
  }) {
    double n(String key) => (mark[key] as num).toDouble();
    late final Path path;
    late final Offset selectionDot;
    Offset? measurePillCenter;
    final measureLabel = mark['measureLabel'] as String?;
    if (mark['shape'] == 'ring') {
      final center = Offset(n('cx') * size.width, n('cy') * size.height);
      final radiusX = n('rx') * size.width;
      final radiusY = n('ry') * size.height;
      path = Path()
        ..addOval(
          Rect.fromCenter(
            center: center,
            width: radiusX * 2,
            height: radiusY * 2,
          ),
        );
      selectionDot = Offset(center.dx - radiusX, center.dy - radiusY);
    } else if (mark['shape'] == 'arrow') {
      final tail = Offset(n('tx') * size.width, n('ty') * size.height);
      final head = Offset(n('hx') * size.width, n('hy') * size.height);
      path = _arrow(tail, head, size);
      selectionDot = tail;
    } else {
      final points = (mark['points'] as List<dynamic>)
          .map((value) => value as Map<dynamic, dynamic>)
          .map(
            (value) => Offset(
              (value['x'] as num).toDouble() * size.width,
              (value['y'] as num).toDouble() * size.height,
            ),
          )
          .toList();
      if (measureLabel != null && points.length == 2) {
        path = _caliperSegment(points.first, points.last);
        measurePillCenter = Offset(
          (points.first.dx + points.last.dx) / 2,
          (points.first.dy + points.last.dy) / 2 - 18,
        );
      } else {
        path = Path()..moveTo(points.first.dx, points.first.dy);
        for (final point in points.skip(1)) {
          path.lineTo(point.dx, point.dy);
        }
      }
      selectionDot = points.first;
    }
    _paintRim(canvas, path, size, selected: selected);
    if (measureLabel != null && measurePillCenter != null) {
      _paintPillLabel(canvas, measurePillCenter, measureLabel);
    }
    final badgeColor = selected ? const Color(0xFF2563EB) : Colors.red;
    canvas.drawCircle(selectionDot, 11, Paint()..color = Colors.white);
    canvas.drawCircle(selectionDot, 9, Paint()..color = badgeColor);
    final label = TextPainter(
      text: TextSpan(
        text: '$number',
        style: TextStyle(
          color: Colors.white,
          fontFamily: fontFamily,
          fontSize: 11,
          fontWeight: FontWeight.w700,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    label.paint(
      canvas,
      selectionDot - Offset(label.width / 2, label.height / 2),
    );
  }

  Path _arrow(Offset tail, Offset head, Size size) {
    final angle = math.atan2(head.dy - tail.dy, head.dx - tail.dx);
    final length = math.max(14.0, math.min(size.width, size.height) / 20);
    return Path()
      ..moveTo(tail.dx, tail.dy)
      ..lineTo(head.dx, head.dy)
      ..moveTo(
        head.dx - length * math.cos(angle - 0.45),
        head.dy - length * math.sin(angle - 0.45),
      )
      ..lineTo(head.dx, head.dy)
      ..lineTo(
        head.dx - length * math.cos(angle + 0.45),
        head.dy - length * math.sin(angle + 0.45),
      );
  }

  void _paintRim(
    Canvas canvas,
    Path path,
    Size size, {
    required bool selected,
  }) {
    final width = math.max(2.0, math.min(size.width, size.height) / 100);
    canvas.drawPath(
      path,
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = width * 2.2
        ..strokeJoin = StrokeJoin.round
        ..strokeCap = StrokeCap.round,
    );
    canvas.drawPath(
      path,
      Paint()
        ..color = selected ? const Color(0xFF2563EB) : Colors.red
        ..style = PaintingStyle.stroke
        ..strokeWidth = width
        ..strokeJoin = StrokeJoin.round
        ..strokeCap = StrokeCap.round,
    );
  }

  @override
  bool shouldRepaint(covariant MarkPainter oldDelegate) => true;
}
