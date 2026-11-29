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
  Future<Patch?> readNextPatch() async => null;
}

void main() {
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
