import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shorebird_code_push/shorebird_code_push.dart';

import '../l10n/l10n.dart';

enum PatchAvailability { none, downloadRequired, restartRequired }

abstract interface class PatchUpdate {
  Future<PatchAvailability> check();

  Future<void> install();

  /// The caller must still be in the foreground when posting the reopen notice.
  Future<bool> closeWithNotification(bool Function() stillForeground);
}

class DevicePatchUpdate implements PatchUpdate {
  DevicePatchUpdate({ShorebirdUpdater? updater, VoidCallback? closeProcess})
    : _updater = updater ?? ShorebirdUpdater(),
      _closeProcess = closeProcess ?? (() => exit(0));

  final ShorebirdUpdater _updater;
  final VoidCallback _closeProcess;

  @override
  Future<PatchAvailability> check() async {
    if (!_updater.isAvailable) return PatchAvailability.none;
    try {
      return _availability(await _updater.checkForUpdate());
    } catch (error) {
      // Offline work continues; return/resume retries the patch check safely.
      debugPrint('Shorebird update check error: $error');
      return PatchAvailability.none;
    }
  }

  @override
  Future<void> install() async {
    final status = await _updater.checkForUpdate();
    if (status == UpdateStatus.outdated) {
      await _updater.update();
    }
    final (current, next) = await (
      _updater.readCurrentPatch(),
      _updater.readNextPatch(),
    ).wait;
    if (next == null || next.number == current?.number) {
      throw StateError('Shorebird did not stage the downloaded patch');
    }
  }

  @override
  Future<bool> closeWithNotification(bool Function() stillForeground) async {
    if (defaultTargetPlatform != TargetPlatform.android ||
        !stillForeground()) {
      return false;
    }
    const id = 41022;
    final notifications = AndroidFlutterLocalNotificationsPlugin();
    if (await notifications.areNotificationsEnabled() != true) return false;
    // The download was confirmed earlier. Recheck the code on disk even offline.
    final (current, next) = await (
      _updater.readCurrentPatch(),
      _updater.readNextPatch(),
    ).wait;
    if (current?.number == next?.number) return false;
    if (!stillForeground()) return false;
    await notifications.show(
      id: id,
      title: t.updateReady,
      body: t.updateDoneBody,
      notificationDetails: AndroidNotificationDetails(
        'app_updates',
        t.updateChannelName,
        icon: 'ic_notification',
        importance: Importance.high,
        priority: Priority.high,
      ),
    );
    // Android may have muted this particular channel. Only close once there
    // is a visible notification the agent can actually use to return.
    final active = await notifications.getActiveNotifications();
    if (!active.any((notice) => notice.id == id) || !stillForeground()) {
      await notifications.cancel(id: id);
      return false;
    }
    _closeProcess();
    return true;
  }

  static PatchAvailability _availability(UpdateStatus status) => switch (status) {
    UpdateStatus.outdated => PatchAvailability.downloadRequired,
    UpdateStatus.restartRequired => PatchAvailability.restartRequired,
    UpdateStatus.upToDate || UpdateStatus.unavailable => PatchAvailability.none,
  };
}
