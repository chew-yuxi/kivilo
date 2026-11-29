import 'package:shorebird_code_push/shorebird_code_push.dart';

abstract interface class PatchUpdate {
  /// Returns true only when the next launch will use different code.
  Future<bool> prepare();
}

class DevicePatchUpdate implements PatchUpdate {
  DevicePatchUpdate({ShorebirdUpdater? updater})
    : _updater = updater ?? ShorebirdUpdater();

  final ShorebirdUpdater _updater;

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
}
