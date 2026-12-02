import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/screens/update_gate.dart';
import 'package:kivilo/screens/patch_ready_notice.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/app_update.dart';
import 'package:kivilo/services/patch_update.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:package_info_plus/package_info_plus.dart';

const _appStore = 'https://apps.apple.com/app/id6821514302';
const _play = 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo';

Map<String, dynamic> _config({int ios = 0, int android = 0}) => {
  'ios': {'minBuild': ios, 'storeUrl': _appStore},
  'android': {'minBuild': android, 'storeUrl': _play},
};

class _FakeApi extends Api {
  _FakeApi(this._respond) : super(attachAuth: false, cache: ReadCache());
  final Future<Map<String, dynamic>> Function() _respond;

  @override
  Future<Map<String, dynamic>> appConfig() => _respond();
}

const _ready =
    'Update ready. Close Kivilo, then tap the notification to reopen it.';

class _FakePatchUpdate implements PatchUpdate {
  _FakePatchUpdate([this.respond]);
  final Future<bool> Function()? respond;
  int checks = 0;
  Future<bool> Function(bool Function())? onClose;
  @override
  Future<bool> closeWithNotification(bool Function() stillOnHome) async =>
      await onClose?.call(stillOnHome) ?? false;
  @override
  Future<bool> prepare() async {
    checks++;
    return await respond?.call() ?? false;
  }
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

    testWidgets('a downloadable patch does not hide a pending store offer', (
      tester,
    ) async {
      final store = Completer<String?>();
      await tester.pumpWidget(
        app(
          () async => null,
          store: () => store.future,
          patchUpdate: _FakePatchUpdate(() async => true),
        ),
      );
      await tester.pump();
      store.complete(_play);
      await tester.pumpAndSettle();
      expect(find.text('Open Google Play'), findsOneWidget);
      await tester.tap(find.text('Not now'));
      await tester.pumpAndSettle();
      expect(find.text('count 0'), findsOneWidget);
    });

    testWidgets(
      'a required update still wins when a store update is optional',
      (tester) async {
        await tester.pumpWidget(
          app(() async => _play, store: () async => _play),
        );
        await tester.pumpAndSettle();
        expect(find.text('Open Google Play'), findsOneWidget);
        expect(find.text('Not now'), findsNothing);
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
      'keeps Home usable during download and shows a dismissible ready notice',
      (tester) async {
        final downloaded = Completer<bool>();
        final patch = _FakePatchUpdate(() => downloaded.future);
        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        await tester.tap(find.text('count 0'));
        await tester.pump();
        expect(find.text(_ready), findsNothing);
        expect(find.text('Update Kivilo'), findsNothing);
        expect(patch.checks, 1);
        downloaded.complete(true);
        await tester.pumpAndSettle();
        expect(find.text(_ready), findsOneWidget);
        expect(find.text('count 1'), findsOneWidget);
        await tester.tap(find.byTooltip('Close'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Open inspection'));
        await tester.pumpAndSettle();
        await tester.pageBack();
        await tester.pumpAndSettle();
        expect(find.text(_ready), findsNothing);
        expect(find.text('count 1'), findsOneWidget);
      },
    );

    testWidgets(
      'offers a manual restart when Android cannot post the notification',
      (tester) async {
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        final patch = _FakePatchUpdate(() async => true);
        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Close and update'));
        await tester.pumpAndSettle();
        expect(find.textContaining('swipe Kivilo away'), findsOneWidget);
        expect(find.text('Close and update'), findsNothing);
        expect(find.text('count 0'), findsOneWidget);
      },
    );

    testWidgets(
      'opening an inspection while posting prevents the app from closing',
      (tester) async {
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        final gate = Completer<void>();
        bool? closeAllowed;
        final patch = _FakePatchUpdate(() async => true)
          ..onClose = (stillOnHome) async {
            await gate.future;
            closeAllowed = stillOnHome();
            return false;
          };
        await tester.pumpWidget(app(() async => null, patchUpdate: patch));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Close and update'));
        await tester.pump();
        await tester.tap(find.text('Open inspection'));
        await tester.pumpAndSettle();
        gate.complete();
        await tester.pumpAndSettle();
        expect(closeAllowed, isFalse);
        expect(find.text('Inspection'), findsOneWidget);
      },
    );

    testWidgets('iPhone explains how to reopen a staged patch', (tester) async {
      final patch = _FakePatchUpdate(() async => true);
      await tester.pumpWidget(app(() async => null, patchUpdate: patch));
      await tester.pumpAndSettle();
      expect(find.textContaining('swipe Kivilo away'), findsOneWidget);
      expect(find.text('Close and update'), findsNothing);
    }, variant: TargetPlatformVariant.only(TargetPlatform.iOS));

    testWidgets('a patch finishing during an inspection waits for Home', (
      tester,
    ) async {
      final downloaded = Completer<bool>();
      await tester.pumpWidget(
        app(
          () async => null,
          patchUpdate: _FakePatchUpdate(() => downloaded.future),
        ),
      );
      await tester.tap(find.text('Open inspection'));
      await tester.pumpAndSettle();
      downloaded.complete(true);
      await tester.pumpAndSettle();
      expect(find.text(_ready, skipOffstage: false), findsNothing);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text(_ready), findsOneWidget);
    });

    testWidgets('an offline failure is silent and retries on resume', (
      tester,
    ) async {
      var online = false;
      final patch = _FakePatchUpdate(() async {
        if (!online) throw StateError('offline');
        return true;
      });
      await tester.pumpWidget(app(() async => null, patchUpdate: patch));
      await tester.pumpAndSettle();
      expect(find.text(_ready), findsNothing);
      online = true;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.text(_ready), findsOneWidget);
      expect(patch.checks, 2);
    });

    testWidgets('a long inspection triggers a fresh check on return', (
      tester,
    ) async {
      var ready = false;
      final patch = _FakePatchUpdate(() async => ready);
      await tester.pumpWidget(app(() async => null, patchUpdate: patch));
      await tester.pumpAndSettle();
      expect(find.text(_ready), findsNothing);
      await tester.tap(find.text('Open inspection'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(minutes: 31));
      ready = true;
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text(_ready), findsOneWidget);
      expect(patch.checks, 2);
    });

    testWidgets('a required store release takes precedence over a patch', (
      tester,
    ) async {
      final patch = _FakePatchUpdate(() async => true);
      await tester.pumpWidget(app(() async => _play, patchUpdate: patch));
      await tester.pumpAndSettle();

      expect(find.text('Open Google Play'), findsOneWidget);
      expect(find.text('Update', findRichText: true), findsNothing);
    });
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
        const HomePatchNotice(),
        TextButton(
          onPressed: () => setState(() => _count++),
          child: Text('count $_count'),
        ),
        TextButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) =>
                  Scaffold(appBar: AppBar(title: const Text('Inspection'))),
            ),
          ),
          child: const Text('Open inspection'),
        ),
      ],
    ),
  );
}
