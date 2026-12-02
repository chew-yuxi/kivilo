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
  @override
  bool get isAvailable => true;
  @override
  Future<UpdateStatus> checkForUpdate({UpdateTrack? track}) async => status;
  @override
  Future<void> update({UpdateTrack? track}) async {
    downloads++;
    if (fails) throw StateError('No connection');
    if (stages) status = UpdateStatus.restartRequired;
  }

  @override
  Future<Patch?> readCurrentPatch() async => null;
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
    bool enabled = true, posted = true, home = true, closed = false;
    VoidCallback? afterPost;

    setUp(() {
      enabled = posted = home = true;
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
        expect(await device.closeWithNotification(() => home), isTrue);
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
        expect(await device.closeWithNotification(() => home), isFalse);
        enabled = true;
        updater.status = UpdateStatus.upToDate;
        expect(await device.closeWithNotification(() => home), isFalse);
        expect(calls, isNot(contains('show')));
        expect(closed, isFalse);
      },
    );
    test(
      'an undelivered notification or leaving Home cancels the restart',
      () async {
        posted = false;
        expect(await device.closeWithNotification(() => home), isFalse);
        expect(calls.last, 'cancel');
        posted = true;
        afterPost = () => home = false;
        expect(await device.closeWithNotification(() => home), isFalse);
        expect(calls.last, 'cancel');
        expect(closed, isFalse);
      },
    );
    test('iPhone never posts a reopen notification or exits', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      expect(await device.closeWithNotification(() => home), isFalse);
      expect(calls, isEmpty);
      expect(closed, isFalse);
    });
  });
  test(
    'downloads in the background and confirms readiness with Shorebird',
    () async {
      final updater = Updater();
      expect(await DevicePatchUpdate(updater: updater).prepare(), isTrue);
      expect(updater.downloads, 1);
    },
  );

  test('a download that is not staged does not announce readiness', () async {
    final updater = Updater()..stages = false;
    expect(await DevicePatchUpdate(updater: updater).prepare(), isFalse);
  });

  test('keeps a failed download retryable', () async {
    final updater = Updater()..fails = true;
    final service = DevicePatchUpdate(updater: updater);
    await expectLater(service.prepare(), throwsStateError);
    updater.fails = false;
    expect(await service.prepare(), isTrue);
  });

  test('an already staged patch does not download again', () async {
    final updater = Updater()..status = UpdateStatus.restartRequired;
    expect(await DevicePatchUpdate(updater: updater).prepare(), isTrue);
    expect(updater.downloads, 0);
  });

  test('a current or unavailable release stays quiet', () async {
    for (final status in [UpdateStatus.upToDate, UpdateStatus.unavailable]) {
      final updater = Updater()..status = status;
      expect(await DevicePatchUpdate(updater: updater).prepare(), isFalse);
      expect(updater.downloads, 0);
    }
  });
}
