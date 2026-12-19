import 'dart:async';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// A file shared into Kivilo from OneDrive, WhatsApp, Mail, Google Drive,
/// or the phone Files app via the native iOS/Android share bridge.
@immutable
class SharedIntakeFile {
  const SharedIntakeFile({
    required this.path,
    required this.name,
    required this.mimeType,
    required this.sizeBytes,
  });

  final String path;
  final String name;
  final String mimeType;
  final int sizeBytes;

  bool get isPdf =>
      mimeType.toLowerCase() == 'application/pdf' ||
      name.toLowerCase().endsWith('.pdf');

  bool get isImage => mimeType.toLowerCase().startsWith('image/');

  XFile toXFile() => XFile(path, name: name, mimeType: mimeType);

  static SharedIntakeFile? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final path = (raw['path'] as String?)?.trim() ?? '';
    final name = (raw['name'] as String?)?.trim() ?? '';
    final mimeType = (raw['mimeType'] as String?)?.trim() ?? '';
    final rawSize = raw['sizeBytes'];
    final sizeBytes = rawSize is int ? rawSize : (rawSize is num ? rawSize.toInt() : 0);
    if (path.isEmpty || name.isEmpty || sizeBytes <= 0) return null;
    return SharedIntakeFile(
      path: path,
      name: name,
      mimeType: mimeType.isEmpty ? 'application/octet-stream' : mimeType,
      sizeBytes: sizeBytes,
    );
  }
}

/// Manages incoming files shared into Kivilo from external apps.
/// Buffers files until an authenticated HomeScreen consumes them, and discards
/// pending files on sign-out so a different account never inherits them.
class ShareIntakeService extends ChangeNotifier {
  ShareIntakeService({MethodChannel? channel})
    : _channel = channel ?? const MethodChannel(_channelName);

  static const _channelName = 'one.kivilo.kivilo/share_intake';
  static final instance = ShareIntakeService();

  final MethodChannel _channel;
  bool _installed = false;
  List<SharedIntakeFile> _pending = const [];

  List<SharedIntakeFile> get pending => _pending;
  bool get hasPending => _pending.isNotEmpty;

  void install() {
    if (_installed) return;
    _installed = true;
    _channel.setMethodCallHandler(_handleMethodCall);
    unawaited(refreshFromNative());
  }

  Future<void> _handleMethodCall(MethodCall call) async {
    if (call.method == 'onSharedFilesAvailable') {
      await refreshFromNative();
    }
  }

  Future<void> refreshFromNative() async {
    try {
      final raw = await _channel.invokeMethod<List<Object?>>(
        'consumePendingFiles',
      );
      if (raw == null || raw.isEmpty) return;
      final parsed = raw
          .map(SharedIntakeFile.fromMap)
          .whereType<SharedIntakeFile>()
          .toList(growable: false);
      if (parsed.isEmpty) return;
      _pending = parsed;
      notifyListeners();
    } on MissingPluginException {
      // Widget tests or unsupported platforms without the native bridge.
    } catch (error) {
      debugPrint('share intake refresh error: $error');
    }
  }

  /// Takes and clears any queued shared files atomically.
  List<SharedIntakeFile> takePending() {
    if (_pending.isEmpty) return const [];
    final batch = _pending;
    _pending = const [];
    return batch;
  }

  /// Drops queued files (for example, on sign-out).
  void clearPending() {
    if (_pending.isEmpty) return;
    _pending = const [];
    notifyListeners();
  }

  /// Test helper to enqueue synthetic shared files directly.
  @visibleForTesting
  void enqueueForTest(List<SharedIntakeFile> files) {
    _pending = List.unmodifiable(files);
    notifyListeners();
  }

  /// Formats a human-readable file size (e.g. `1.4 MB` or `420 KB`).
  static String formatSize(int bytes) {
    if (bytes >= 1024 * 1024) {
      return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
    }
    if (bytes >= 1024) {
      return '${(bytes / 1024).round()} KB';
    }
    return '$bytes B';
  }
}
