import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shorebird_code_push/shorebird_code_push.dart';

import '../l10n/l10n.dart';

abstract interface class PatchUpdate {
  /// Returns true only when the next launch will use different code.
  Future<bool> prepare();

  /// The caller must still be on Home when the reopen notification is posted.
  Future<bool> closeWithNotification(bool Function() stillOnHome);
}

class DevicePatchUpdate implements PatchUpdate {
  DevicePatchUpdate({ShorebirdUpdater? updater, VoidCallback? closeProcess})
    : _updater = updater ?? ShorebirdUpdater(),
      _closeProcess = closeProcess ?? (() => exit(0));

  final ShorebirdUpdater _updater;
  final VoidCallback _closeProcess;

  @override
  Future<bool> prepare() async {
    if (!_updater.isAvailable) return false;
    final status = await _updater.checkForUpdate();
    if (status != UpdateStatus.outdated) {
      return status == UpdateStatus.restartRequired;
    }
    await _updater.update();
    return await _updater.checkForUpdate() == UpdateStatus.restartRequired;
  }

  @override
  Future<bool> closeWithNotification(bool Function() stillOnHome) async {
    if (defaultTargetPlatform != TargetPlatform.android || !stillOnHome()) {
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
    if (!stillOnHome()) return false;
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
    if (!active.any((notice) => notice.id == id) || !stillOnHome()) {
      await notifications.cancel(id: id);
      return false;
    }
    _closeProcess();
    return true;
  }
}
