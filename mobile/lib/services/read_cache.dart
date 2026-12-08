import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import 'kivilo_auth.dart';

/// Keeps previously viewed inspection metadata available on the same account's phone.
/// Captured media uses the separate durable capture journal.
class ReadCache {
  static final _keyLocks = <(String, String), Future<void>>{};
  static int _writeSeq = 0;

  static Future<T> _synchronized<T>(
    String owner,
    String key,
    Future<T> Function() operation,
  ) async {
    final lockKey = (owner, key);
    final previous = _keyLocks[lockKey] ?? Future<void>.value();
    final gate = Completer<void>();
    final current = gate.future;
    _keyLocks[lockKey] = current;
    try {
      await previous;
      return await operation();
    } finally {
      if (identical(_keyLocks[lockKey], current)) {
        _keyLocks.remove(lockKey);
      }
      if (!gate.isCompleted) gate.complete();
    }
  }

  String? get ownerId => KiviloAuth.instance.currentUser?.id;

  Future<File> _file(String owner, String key) async {
    final root = await getApplicationSupportDirectory();
    final account = base64Url.encode(utf8.encode(owner));
    final name = base64Url.encode(utf8.encode(key));
    return File('${root.path}/inspection-views/$account/$name.json');
  }

  Future<Object?> read(String key) async {
    final owner = ownerId;
    return owner == null ? null : readForOwner(owner, key);
  }

  Future<Object?> readForOwner(String owner, String key) async {
    final file = await _file(owner, key);
    if (!await file.exists()) return null;
    try {
      return jsonDecode(await file.readAsString());
    } on FormatException catch (error) {
      debugPrint('Ignoring corrupt inspection cache $key: $error');
      return null;
    } on FileSystemException catch (error) {
      debugPrint('Could not read inspection cache $key: $error');
      return null;
    }
  }

  /// Returns whether the value reached the app-support file. Callers that
  /// promise an offline draft to the user must check this result.
  Future<bool> write(String key, Object? value) async {
    final owner = ownerId;
    return owner == null ? false : writeForOwner(owner, key, value);
  }

  /// Forgets a saved copy, e.g. once the server says this account can no longer see it.
  Future<void> deleteForOwner(String owner, String key) =>
      _synchronized(owner, key, () async {
        final file = await _file(owner, key);
        try {
          if (await file.exists()) await file.delete();
        } on FileSystemException catch (error) {
          debugPrint('Could not delete inspection cache $key: $error');
        }
      });

  Future<bool> writeForOwner(String owner, String key, Object? value) =>
      _synchronized(owner, key, () async {
        final file = await _file(owner, key);
        File? temp;
        try {
          await file.parent.create(recursive: true);
          temp = File(
            '${file.path}.${DateTime.now().microsecondsSinceEpoch}.${_writeSeq++}.tmp',
          );
          await temp.writeAsString(jsonEncode(value), flush: true);
          await temp.rename(file.path);
          temp = null;
          return true;
        } on FileSystemException catch (error) {
          debugPrint('Could not save inspection cache $key: $error');
          return false;
        } finally {
          if (temp != null) {
            try {
              if (await temp.exists()) await temp.delete();
            } on FileSystemException catch (_) {}
          }
        }
      });

  Future<void> remove(String key) async {
    final owner = ownerId;
    if (owner == null) return;
    await deleteForOwner(owner, key);
  }
}
