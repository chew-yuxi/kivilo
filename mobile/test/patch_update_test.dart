import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/services/patch_update.dart';
import 'package:shorebird_code_push/shorebird_code_push.dart';

class Updater implements ShorebirdUpdater {
  UpdateStatus status = UpdateStatus.outdated;
  bool fails = false;
  bool stages = true;
  int downloads = 0;
  int? currentPatchNumber;

  @override
  bool get isAvailable => true;

  @override
  Future<UpdateStatus> checkForUpdate({UpdateTrack? track}) async {
    if (fails) throw StateError('No connection');
    return status;
  }

  @override
  Future<void> update({UpdateTrack? track}) async {
    downloads++;
    if (fails) throw StateError('No connection');
    if (stages) status = UpdateStatus.restartRequired;
  }

  @override
  Future<Patch?> readCurrentPatch() async =>
      currentPatchNumber == null ? null : Patch(number: currentPatchNumber!);

  @override
  Future<Patch?> readNextPatch() async =>
      status == UpdateStatus.restartRequired ? Patch(number: 2) : null;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Android close and notify', () {
    const channel = MethodChannel('dexterous.com/flutter/local_notifications');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    late Updater updater;
    late DevicePatchUpdate device;
    late List<String> calls;
    bool enabled = true, posted = true, foreground = true, closed = false;
    VoidCallback? afterPost;

    setUp(() {
      enabled = posted = foreground = true;
      closed = false;
      afterPost = null;
      calls = [];
      updater = Updater()..status = UpdateStatus.restartRequired;
      device = DevicePatchUpdate(
        updater: updater,
        closeProcess: () => closed = true,
      );
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      messenger.setMockMethodCallHandler(channel, (call) async {
        calls.add(call.method);
        switch (call.method) {
          case 'areNotificationsEnabled':
            return enabled;
          case 'show':
            expect(call.arguments['body'], 'Tap to reopen Kivilo.');
            afterPost?.call();
            return null;
          case 'getActiveNotifications':
            return [
              if (posted) {'id': 41022},
            ];
          case 'cancel':
            return null;
          default:
            throw UnimplementedError(call.method);
        }
      });
    });

    tearDown(() {
      debugDefaultTargetPlatformOverride = null;
      messenger.setMockMethodCallHandler(channel, null);
    });

    test(
      'a staged update closes only after Android confirms the notification',
      () async {
        expect(await device.closeWithNotification(() => foreground), isTrue);
        expect(calls, [
          'areNotificationsEnabled',
          'show',
          'getActiveNotifications',
        ]);
        expect(closed, isTrue);
      },
    );

    test(
      'denied notifications or no staged patch keep the app running',
      () async {
        enabled = false;
        expect(await device.closeWithNotification(() => foreground), isFalse);
        enabled = true;
        updater.status = UpdateStatus.upToDate;
        expect(await device.closeWithNotification(() => foreground), isFalse);
        expect(calls, isNot(contains('show')));
        expect(closed, isFalse);
      },
    );

    test(
      'an undelivered notification or backgrounding cancels the restart',
      () async {
        posted = false;
        expect(await device.closeWithNotification(() => foreground), isFalse);
        expect(calls.last, 'cancel');
        posted = true;
        afterPost = () => foreground = false;
        expect(await device.closeWithNotification(() => foreground), isFalse);
        expect(calls.last, 'cancel');
        expect(closed, isFalse);
      },
    );

    test('iPhone never posts a reopen notification or exits', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      expect(await device.closeWithNotification(() => foreground), isFalse);
      expect(calls, isEmpty);
      expect(closed, isFalse);
    });
  });

  test('check maps Shorebird statuses cleanly and fails open offline', () async {
    final updater = Updater()..status = UpdateStatus.outdated;
    final device = DevicePatchUpdate(updater: updater);
    expect(await device.check(), PatchAvailability.downloadRequired);

    updater.status = UpdateStatus.restartRequired;
    expect(await device.check(), PatchAvailability.restartRequired);

    updater.status = UpdateStatus.upToDate;
    expect(await device.check(), PatchAvailability.none);

    updater.fails = true;
    expect(await device.check(), PatchAvailability.none);
  });

  test('install downloads outdated patch and verifies restartRequired', () async {
    final updater = Updater();
    await DevicePatchUpdate(updater: updater).install();
    expect(updater.downloads, 1);

    final broken = Updater()..stages = false;
    await expectLater(
      DevicePatchUpdate(updater: broken).install(),
      throwsStateError,
    );

    final samePatch = Updater()
      ..status = UpdateStatus.restartRequired
      ..currentPatchNumber = 2;
    await expectLater(
      DevicePatchUpdate(updater: samePatch).install(),
      throwsStateError,
    );
  });
}
