import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:path_provider/path_provider.dart';

import 'api_failure.dart';

/// Photos downloaded once and kept on this phone, so a property opened before shows its
/// pictures at once, after a restart and offline.
///
/// The server signs a new link for every photo on every response, so a link is never
/// the same twice and Flutter's own cache, keyed by it, never hits. A stored object
/// never changes after upload, so a photo is named here by its address without the
/// signed token. The account's API response (or its saved offline copy) supplies that
/// link. Sign-out clears these private bytes and invalidates unfinished loads. Public
/// help, guide, and tour artwork stays cached across sign-outs in [publicDirectory].
/// Branding logos can be replaced at the same address and do not come through here.
class PhotoCache {
  PhotoCache._();

  /// The oldest downloads go first once the folder passes this. The phone may also
  /// clear the app's cache folder itself when space runs low.
  static int maxBytes = 200 * 1024 * 1024;

  /// Replaced by tests.
  static Future<Directory> Function() directory = () async =>
      Directory('${(await getApplicationCacheDirectory()).path}/photos');

  /// Public tour, guide, and demo artwork retained across sign-outs.
  static Future<Directory> Function() publicDirectory = () async =>
      Directory('${(await directory()).parent.path}/public-media');

  static final _http = HttpClient()
    ..maxConnectionsPerHost = 6
    ..connectionTimeout = const Duration(seconds: 10);
  static final _inFlight = <(int, String), Future<Uint8List>>{};
  static int _generation = 0;
  static int? _cachedBytes;
  @visibleForTesting
  static int? get debugCachedBytes => _cachedBytes;
  static int _lastMaxBytes = maxBytes;
  static int _writeSeq = 0;
  static Future<void> _clearGate = Future.value();
  static Future<void> _pruneGate = Future.value();
  static int _activeWrites = 0;
  static Completer<void>? _writesDrained;

  static String key(String url) => url.split('?').first;

  static bool isPublicStaticAsset(String url) {
    final path = Uri.tryParse(url)?.path ?? '';
    return path.startsWith('/onboarding/') ||
        path.startsWith('/guides/') ||
        path.startsWith('/marketing-demo/');
  }

  static Future<Uint8List> bytes(String url) {
    final isPublic = isPublicStaticAsset(url);
    return _load(url, isPublic ? 0 : _generation, isPublic: isPublic);
  }

  /// Warms [urls] onto disk in parallel without failing callers when offline.
  static Future<void> prefetch(
    Iterable<String> urls, {
    int maxConcurrent = 4,
  }) async {
    final unique = <String, String>{};
    for (final url in urls) {
      if (url.isEmpty) continue;
      unique.putIfAbsent(key(url), () => url);
    }
    if (unique.isEmpty) return;
    final queue = List<String>.of(unique.values);
    final workers = maxConcurrent < 1
        ? 1
        : (maxConcurrent > queue.length ? queue.length : maxConcurrent);
    var cursor = 0;
    Future<void> runWorker() async {
      while (cursor < queue.length) {
        final url = queue[cursor++];
        try {
          await bytes(url);
        } catch (_) {
          // Best-effort warmup; actual viewer retries if offline.
        }
      }
    }

    await Future.wait([for (var i = 0; i < workers; i++) runWorker()]);
  }

  static Future<Uint8List> _load(
    String url,
    int generation, {
    required bool isPublic,
  }) {
    final name = sha256.convert(utf8.encode(key(url))).toString();
    final effectiveGen = isPublic ? 0 : generation;
    final request = (isPublic ? -1 : effectiveGen, name);
    return _inFlight.putIfAbsent(
      request,
      // A block body: `remove` returns this very future, which `whenComplete`
      // would otherwise wait on forever.
      () => _bytes(url, name, effectiveGen, isPublic: isPublic).whenComplete(
        () {
          _inFlight.remove(request);
        },
      ),
    );
  }

  static Future<Uint8List> _bytes(
    String url,
    String name,
    int generation, {
    required bool isPublic,
  }) async {
    if (!isPublic) {
      await _clearGate;
      _checkGeneration(generation);
    }
    final readFolder = await (isPublic ? publicDirectory() : directory());
    final file = File('${readFolder.path}/$name');
    try {
      if (await file.exists()) {
        final saved = await file.readAsBytes();
        if (!isPublic) _checkGeneration(generation);
        return saved;
      }
    } on FileSystemException {
      // A concurrent clear or eviction removed the file; fall back to download.
    }

    final downloaded = await _download(url);
    if (!isPublic) {
      await _clearGate;
      _checkGeneration(generation);
    }

    if (isPublic) {
      final writeFolder = await publicDirectory();
      await writeFolder.create(recursive: true);
      final target = File('${writeFolder.path}/$name');
      final partial = File('${target.path}.$generation.${_writeSeq++}.part');
      try {
        await partial.writeAsBytes(downloaded);
        await partial.rename(target.path);
      } finally {
        try {
          if (await partial.exists()) await partial.delete();
        } on FileSystemException catch (_) {}
      }
      return downloaded;
    }

    var persisted = false;
    _activeWrites++;
    try {
      _checkGeneration(generation);
      final writeFolder = await directory();
      await writeFolder.create(recursive: true);
      final target = File('${writeFolder.path}/$name');
      // Atomic temp-file rename keeps readers off partial files without flush stalls.
      final partial = File('${target.path}.$generation.${_writeSeq++}.part');
      try {
        await partial.writeAsBytes(downloaded);
        _checkGeneration(generation);
        await partial.rename(target.path);
        persisted = true;
      } on FileSystemException {
        await _clearGate;
        _checkGeneration(generation);
      } finally {
        try {
          if (await partial.exists()) await partial.delete();
        } on FileSystemException catch (_) {}
      }
    } finally {
      _activeWrites--;
      if (_activeWrites == 0) {
        _writesDrained?.complete();
        _writesDrained = null;
      }
    }

    if (persisted) {
      await _serializePrune(() async {
        if (generation != _generation) return;
        final folder = await directory();
        if (_cachedBytes == null || _lastMaxBytes != maxBytes) {
          _lastMaxBytes = maxBytes;
          await _prune(folder);
        } else {
          _cachedBytes = _cachedBytes! + downloaded.length;
          if (_cachedBytes! > maxBytes) {
            await _prune(folder);
          }
        }
      });
    }
    _checkGeneration(generation);
    return downloaded;
  }

  static void _checkGeneration(int generation) {
    if (generation != _generation) {
      throw const ApiFailure('Photo load cancelled after sign-out.', 401);
    }
  }

  static Future<T> _serializePrune<T>(Future<T> Function() operation) async {
    final previous = _pruneGate;
    final done = Completer<void>();
    _pruneGate = done.future;
    await previous;
    try {
      return await operation();
    } finally {
      done.complete();
    }
  }

  static Future<Uint8List> _download(String url) async {
    final uri = Uri.parse(url);
    final response = await (await _http.getUrl(uri)).close();
    if (response.statusCode != HttpStatus.ok) {
      await response.drain<void>();
      throw NetworkImageLoadException(statusCode: response.statusCode, uri: uri);
    }
    return consolidateHttpClientResponseBytes(response);
  }

  /// After each download, including long sessions without an app restart.
  static Future<void> _prune(Directory folder) async {
    if (!await folder.exists()) {
      _cachedBytes = 0;
      return;
    }
    final files = <({File file, FileStat stat})>[];
    for (final entry in await folder.list().toList()) {
      if (entry is File && !entry.path.endsWith('.part')) {
        final stat = await entry.stat();
        if (stat.type != FileSystemEntityType.notFound && stat.size >= 0) {
          files.add((file: entry, stat: stat));
        }
      }
    }
    files.sort((a, b) => a.stat.modified.compareTo(b.stat.modified));
    var total = files.fold<int>(0, (sum, each) => sum + each.stat.size);
    for (final each in files) {
      if (total <= maxBytes) break;
      try {
        await each.file.delete();
      } on FileSystemException {
        // OS evicted the file concurrently; still subtract its scanned size.
      }
      total -= each.stat.size;
    }
    _cachedBytes = total;
  }

  /// On sign-out, so the next account on this phone starts with none of its
  /// private captures while retaining public tour and guide artwork.
  static Future<void> clear() {
    _generation++;
    _cachedBytes = null;
    PaintingBinding.instance.imageCache.clear();
    PaintingBinding.instance.imageCache.clearLiveImages();
    final previousClear = _clearGate;
    final done = Completer<void>();
    _clearGate = done.future;
    return () async {
      try {
        await previousClear;
        if (_activeWrites > 0) {
          await (_writesDrained ??= Completer<void>()).future;
        }
        await _serializePrune(() async {
          final folder = await directory();
          if (await folder.exists()) await folder.delete(recursive: true);
        });
      } finally {
        done.complete();
      }
    }();
  }
}

/// [NetworkImage] for a stored photo, through [PhotoCache]. Two links to the same photo
/// are the same image, so a refreshed response reuses what is already drawn.
@immutable
class StoredNetworkImage extends ImageProvider<StoredNetworkImage> {
  StoredNetworkImage(this.url)
    : _generation = PhotoCache.isPublicStaticAsset(url)
          ? 0
          : PhotoCache._generation;

  final String url;
  final int _generation;

  @override
  Future<StoredNetworkImage> obtainKey(ImageConfiguration configuration) =>
      SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(
    StoredNetworkImage key,
    ImageDecoderCallback decode,
  ) => MultiFrameImageStreamCompleter(
    codec: _load(key, decode),
    scale: 1,
    debugLabel: PhotoCache.key(url),
  );

  Future<ui.Codec> _load(
    StoredNetworkImage key,
    ImageDecoderCallback decode,
  ) async {
    try {
      final isPublic = PhotoCache.isPublicStaticAsset(url);
      final bytes = await PhotoCache._load(url, _generation, isPublic: isPublic);
      return await decode(await ui.ImmutableBuffer.fromUint8List(bytes));
    } catch (_) {
      // As NetworkImage does: a failure is not cached, so the next build retries.
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(key));
      rethrow;
    }
  }

  @override
  bool operator ==(Object other) =>
      other is StoredNetworkImage &&
      other._generation == _generation &&
      PhotoCache.key(other.url) == PhotoCache.key(url);

  @override
  int get hashCode => Object.hash(_generation, PhotoCache.key(url));

  @override
  String toString() => 'StoredNetworkImage("${PhotoCache.key(url)}")';
}
