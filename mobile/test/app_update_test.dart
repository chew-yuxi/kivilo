import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/screens/update_gate.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/app_update.dart';
import 'package:kivilo/services/patch_update.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';

const _appStore = 'https://apps.apple.com/app/id6821514302';
const _play = 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo';

Map<String, dynamic> _config({
  int ios = 0,
  int android = 0,
  int latestIos = 0,
  int latestAndroid = 0,
}) => {
  'ios': {'minBuild': ios, 'latestBuild': latestIos, 'storeUrl': _appStore},
  'android': {
    'minBuild': android,
    'latestBuild': latestAndroid,
    'storeUrl': _play,
  },
};

class _FakeApi extends Api {
  _FakeApi(this._respond) : super(attachAuth: false, cache: ReadCache());
  final Future<Map<String, dynamic>> Function() _respond;

  @override
  Future<Map<String, dynamic>> appConfig() => _respond();
}

class _FakePatchUpdate implements PatchUpdate {
  _FakePatchUpdate([this.respond]);

  final Future<PatchAvailability> Function()? respond;
  int checks = 0;
  int installs = 0;
  Future<void> Function()? onInstall;
  Future<bool> Function(bool Function())? onClose;

  @override
  Future<PatchAvailability> check() async {
    checks++;
    return await respond?.call() ?? PatchAvailability.none;
  }

  @override
  Future<void> install() async {
    installs++;
    if (onInstall != null) await onInstall!();
  }

  @override
  Future<bool> closeWithNotification(bool Function() stillForeground) async =>
      await onClose?.call(stillForeground) ?? false;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'Google Play eligibility includes beta offers with the same version name',
    () async {
      const channel = MethodChannel('one.kivilo.kivilo/store_update');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      var available = false;
      messenger.setMockMethodCallHandler(channel, (call) async {
        expect(call.method, 'available');
        return available;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      expect(await availableStoreUpdate(), isNull);
      available = true;
      expect(await availableStoreUpdate(), _play);
      messenger.setMockMethodCallHandler(
        channel,
        (call) async => throw PlatformException(code: 'unavailable'),
      );
      expect(await availableStoreUpdate(), isNull);
    },
  );

  test('Apple offers only a newer compatible public Kivilo version', () {
    const listing = {
      'bundleId': 'one.kivilo.kivilo',
      'trackId': 6821514302,
      'version': '1.0.10',
      'minimumOsVersion': '15.0',
    };
    bool offered(
      String version,
      String? os, [
      Map<String, dynamic> app = listing,
    ]) => appStoreOffersUpdate(app, installed: version, system: os);
    expect(offered('1.0.9', '15'), isTrue);
    expect(offered('1.0.10', '26.0.1'), isFalse);
    expect(offered('1.1', '26.0.1'), isFalse);
    expect(offered('1.0.9', '14.9'), isFalse);
    expect(offered('1.0.9', null), isFalse);
    expect(
      offered('1.0.9', '26', {...listing, 'bundleId': 'another.app'}),
      isFalse,
    );
  });

  group('updateUrlFor', () {
    test('sends a build below its platform floor to its own store', () {
      expect(
        updateUrlFor(_config(ios: 22), platform: TargetPlatform.iOS, build: 21),
        _appStore,
      );
      expect(
        updateUrlFor(
          _config(android: 22),
          platform: TargetPlatform.android,
          build: 21,
        ),
        _play,
      );
    });

    test('lets the floor build itself and anything newer run', () {
      final config = _config(ios: 22);
      expect(
        updateUrlFor(config, platform: TargetPlatform.iOS, build: 22),
        isNull,
      );
      expect(
        updateUrlFor(config, platform: TargetPlatform.iOS, build: 30),
        isNull,
      );
    });

    /// Apple review lags Play, so the floors move separately.
    test('reads only its own platform floor', () {
      expect(
        updateUrlFor(
          _config(ios: 30),
          platform: TargetPlatform.android,
          build: 21,
        ),
        isNull,
      );
    });
  });

  group('requiredUpdateUrl', () {
    setUp(() {
      PackageInfo.setMockInitialValues(
        appName: 'Kivilo',
        packageName: 'one.kivilo.kivilo',
        version: '1.0.0',
        buildNumber: '21',
        buildSignature: '',
      );
    });

    test('compares the installed build with the server floor', () async {
      expect(
        await requiredUpdateUrl(_FakeApi(() async => _config(android: 22))),
        _play,
      );
      expect(
        await requiredUpdateUrl(_FakeApi(() async => _config(android: 21))),
        isNull,
      );
    });

    /// An inspector is offline by default; no answer must never lock them out.
    test('fails open when the server cannot be reached', () async {
      expect(
        await requiredUpdateUrl(
          _FakeApi(() async => throw const ApiFailure('offline', null)),
        ),
        isNull,
      );
    });

    test('fails open on a response this build does not understand', () async {
      expect(
        await requiredUpdateUrl(_FakeApi(() async => {'android': 'later'})),
        isNull,
      );
    });
  });

  group('newerStoreBuildUrl', () {
    setUp(() {
      PackageInfo.setMockInitialValues(
        appName: 'Kivilo',
        packageName: 'one.kivilo.kivilo',
        version: '1.0.1',
        buildNumber: '31',
        buildSignature: '',
      );
    });

    test('offers the store to a build older than the latest one', () async {
      expect(
        await newerStoreBuildUrl(
          _FakeApi(() async => _config(latestAndroid: 35)),
        ),
        _play,
      );
      expect(
        await newerStoreBuildUrl(
          _FakeApi(() async => _config(latestAndroid: 31)),
        ),
        isNull,
      );
      expect(
        await newerStoreBuildUrl(_FakeApi(() async => _config(latestIos: 35))),
        isNull,
      );
    });

    /// The offer only adds to the floor: a retired build still meets the wall instead.
    test('reads the latest build, not the floor', () async {
      expect(
        await newerStoreBuildUrl(_FakeApi(() async => _config(android: 35))),
        isNull,
      );
    });

    test('fails open offline or on a server from before latestBuild', () async {
      expect(
        await newerStoreBuildUrl(
          _FakeApi(() async => throw const ApiFailure('offline', null)),
        ),
        isNull,
      );
      expect(
        await newerStoreBuildUrl(
          _FakeApi(
            () async => {
              'android': {'minBuild': 0, 'storeUrl': _play},
            },
          ),
        ),
        isNull,
      );
    });
  });

  group('UpdateGate', () {
    Widget app(
      Future<String?> Function() check, {
      PatchUpdate? patchUpdate,
      Future<String?> Function()? store,
      bool Function()? canOffer,
    }) => MaterialApp(
      theme: buildKiviloTheme(),
      builder: (context, child) => UpdateGate(
        check: check,
        checkStore: store,
        canOfferStoreUpdate: canOffer,
        patchUpdate: patchUpdate ?? _FakePatchUpdate(),
        child: child!,
      ),
      home: const _Counter(),
    );

    testWidgets('shows the app when the build is current', (tester) async {
      await tester.pumpWidget(app(() async => null));
      await tester.pumpAndSettle();
      expect(find.text('count 0'), findsOneWidget);
      expect(find.text('Update Kivilo'), findsNothing);
    });

    testWidgets('a store offer on resume can be deferred without losing work', (
      tester,
    ) async {
      var eligible = false;
      await tester.pumpWidget(
        app(() async => null, store: () async => eligible ? _play : null),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('count 0'));
      eligible = true;
      Future<void> resume() async {
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pumpAndSettle();
      }

      await resume();
      expect(find.text('Open Google Play'), findsOneWidget);
      await tester.tap(find.text('Not now'));
      await resume();
      expect(find.text('count 1'), findsOneWidget);
      expect(find.text('Open Google Play'), findsNothing);
    });

    testWidgets('an optional offer stays out of an open inspection', (
      tester,
    ) async {
      await tester.pumpWidget(
        app(() async => null, store: () async => _play, canOffer: () => false),
      );
      await tester.pumpAndSettle();
      expect(find.text('count 0'), findsOneWidget);
    });

    testWidgets(
      'a required store release wins over both optional store and patch gates',
      (tester) async {
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        );
        await tester.pumpWidget(
          app(() async => _play, store: () async => _play, patchUpdate: patch),
        );
        await tester.pumpAndSettle();
        expect(find.text('Open Google Play'), findsOneWidget);
        expect(find.text('Not now'), findsNothing);
        expect(find.text('Update'), findsNothing);
      },
    );

    /// The root's capture retry lives in the app underneath; replacing the app would stop
    /// it and leave captures waiting until after the update.
    testWidgets('covers the app without unmounting it', (tester) async {
      final check = Completer<String?>();
      await tester.pumpWidget(app(() => check.future));
      await tester.tap(find.text('count 0'));
      await tester.pump();

      check.complete(_play);
      await tester.pumpAndSettle();

      expect(find.text('Update Kivilo'), findsOneWidget);
      expect(find.text('Open Google Play'), findsOneWidget);
      expect(find.text('count 1'), findsNothing);
      expect(find.text('count 1', skipOffstage: false), findsOneWidget);
    });

    testWidgets(
      'hard-blocks for an available Android patch, downloads and auto-closes to notify',
      (tester) async {
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );

        var closed = false;
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        )..onClose = (stillForeground) async {
            if (!stillForeground()) return false;
            closed = true;
            return true;
          };

        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();

        expect(find.text('Update Kivilo'), findsOneWidget);
        expect(find.text('Update'), findsOneWidget);
        expect(find.text('Not now'), findsNothing);
        expect(find.text('count 0'), findsNothing);
        expect(find.text('count 0', skipOffstage: false), findsOneWidget);

        await tester.tap(find.text('Update'));
        await tester.pumpAndSettle();

        expect(patch.installs, 1);
        expect(closed, isTrue);
      },
      variant: TargetPlatformVariant.only(TargetPlatform.android),
    );

    testWidgets(
      'falls back cleanly to manual restart when Android notifications are off',
      (tester) async {
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        )..onClose = (_) async => false;

        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Update'));
        await tester.pumpAndSettle();

        expect(patch.installs, 1);
        expect(find.text('Update ready'), findsOneWidget);
        expect(find.textContaining('swipe Kivilo away'), findsOneWidget);
        expect(find.text('Close and update'), findsNothing);
        expect(find.text('Not now'), findsNothing);
      },
      variant: TargetPlatformVariant.only(TargetPlatform.android),
    );

    testWidgets(
      'staged patch on Android offers Close and update button directly',
      (tester) async {
        var closed = false;
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.restartRequired,
        )..onClose = (_) async {
            closed = true;
            return true;
          };

        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();

        expect(find.text('Update ready'), findsOneWidget);
        expect(find.text('Close and update'), findsOneWidget);
        expect(find.text('Not now'), findsNothing);

        await tester.tap(find.text('Close and update'));
        await tester.pumpAndSettle();
        expect(closed, isTrue);
      },
      variant: TargetPlatformVariant.only(TargetPlatform.android),
    );

    testWidgets(
      'iPhone shows Update then manual swipe-restart instructions after staging',
      (tester) async {
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        );
        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();

        expect(find.text('Update Kivilo'), findsOneWidget);
        expect(find.text('Update'), findsOneWidget);
        expect(find.text('Not now'), findsNothing);

        await tester.tap(find.text('Update'));
        await tester.pumpAndSettle();

        expect(patch.installs, 1);
        expect(find.text('Update ready'), findsOneWidget);
        expect(find.textContaining('App Switcher'), findsOneWidget);
        expect(find.textContaining('swipe Kivilo away'), findsOneWidget);
        expect(find.textContaining('recent apps'), findsNothing);
        expect(find.textContaining('Update ready.'), findsNothing);
        expect(find.text('Close and update'), findsNothing);
      },
      variant: TargetPlatformVariant.only(TargetPlatform.iOS),
    );

    testWidgets(
      'keeps error visible and Update retryable when patch download fails, while offering Not now offline escape',
      (tester) async {
        var shouldFail = true;
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        )..onInstall = () async {
            if (shouldFail) throw StateError('No network');
          };

        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        // Normal online gate must stay hard-blocked with no Not now escape.
        expect(find.text('Not now'), findsNothing);
        await tester.tap(find.text('Update'));
        await tester.pumpAndSettle();

        expect(find.text('Update'), findsOneWidget);
        expect(find.text('Update ready'), findsNothing);
        // After install() fails (e.g. offline), Not now offers an escape.
        expect(find.text('Not now'), findsOneWidget);

        shouldFail = false;
        var closed = false;
        patch.onClose = (_) async {
          closed = true;
          return true;
        };
        await tester.tap(find.text('Update'));
        await tester.pumpAndSettle();
        expect(closed, isTrue);
      },
      variant: TargetPlatformVariant.only(TargetPlatform.android),
    );

    testWidgets(
      'offline Not now escape after failed patch install unblocks the app',
      (tester) async {
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        )..onInstall = () async => throw StateError('Offline');

        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        expect(find.text('Not now'), findsNothing);

        await tester.tap(find.text('Update'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Not now'));
        await tester.pumpAndSettle();

        expect(find.text('count 0'), findsOneWidget);
        expect(find.text('Update Kivilo'), findsNothing);
      },
    );

    testWidgets(
      'updating patch button shows pinkDark progress indicator and Updating... label',
      (tester) async {
        final install = Completer<void>();
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        )..onInstall = () => install.future;

        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Update'));
        await tester.pump();

        expect(find.text('Updating...'), findsOneWidget);
        final spinner = tester.widget<CircularProgressIndicator>(
          find.byType(CircularProgressIndicator),
        );
        expect(spinner.color, KiviloColors.pinkDark);
        final popScope = tester.widget<PopScope>(find.byType(PopScope).first);
        expect(popScope.canPop, isFalse);

        install.complete();
        await tester.pumpAndSettle();
      },
    );

    testWidgets(
      'startup patch check stays quiet when mid-room and gates once back on Home',
      (tester) async {
        var atHome = false;
        final check = Completer<String?>();
        final patch = _FakePatchUpdate(
          () async => PatchAvailability.downloadRequired,
        );

        await tester.pumpWidget(
          app(
            () => check.future,
            patchUpdate: patch,
            canOffer: () => atHome,
          ),
        );
        check.complete(null);
        await tester.pumpAndSettle();
        expect(find.text('count 0'), findsOneWidget);
        expect(find.text('Update Kivilo'), findsNothing);

        atHome = true;
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pumpAndSettle();
        expect(find.text('Update Kivilo'), findsOneWidget);
      },
    );

    testWidgets(
      'resume check stays quiet during an open inspection and gates once back on Home',
      (tester) async {
        var ready = PatchAvailability.none;
        var atHome = true;
        final patch = _FakePatchUpdate(() async => ready);

        await tester.pumpWidget(
          app(
            () async => null,
            patchUpdate: patch,
            canOffer: () => atHome,
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('count 0'), findsOneWidget);

        ready = PatchAvailability.downloadRequired;
        atHome = false;
        await tester.pump(const Duration(minutes: 6));
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pumpAndSettle();
        expect(find.text('Update Kivilo'), findsNothing);

        atHome = true;
        await tester.pump(const Duration(minutes: 6));
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pumpAndSettle();
        expect(find.text('Update Kivilo'), findsOneWidget);
      },
    );
  });
}

class _Counter extends StatefulWidget {
  const _Counter();

  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  int _count = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Column(
      children: [
        TextButton(
          onPressed: () => setState(() => _count++),
          child: Text('count $_count'),
        ),
      ],
    ),
  );
}
