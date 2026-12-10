import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/screens/settings_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/error_reporter.dart';
import 'package:kivilo/services/external_url.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

class _EmptyCache extends ReadCache {
  @override
  Future<Object?> readForOwner(String owner, String key) async => null;

  @override
  Future<bool> writeForOwner(String owner, String key, Object? value) async =>
      true;
}

class _SettingsApi extends Api {
  _SettingsApi() : super(attachAuth: false, cache: _EmptyCache());

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'agent-1',
    name: 'Test Agent',
    roles: ['AGENT'],
    email: 'agent@example.com',
  );

  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);

  @override
  Future<AgentBranding?> branding() async => null;

  @override
  Future<WorkspacePlan> plan() async =>
      const WorkspacePlan(pro: false, activeProperties: 0, limit: 5, seats: 1);

  @override
  Future<Map<String, dynamic>> deletionRequest() async => {'request': null};
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    FlutterSecureStorage.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Kivilo',
      packageName: 'one.kivilo.kivilo',
      version: '1.0.3',
      buildNumber: '36',
      buildSignature: '',
    );
    await KiviloAuth.instance.initialize();
  });

  group('kiviloWebUri', () {
    test('uses trimmed explicit base when provided', () {
      expect(
        kiviloWebUri(
          '/privacy',
          base: '  https://kivilo.nottoosweetlabs.com  ',
        ),
        Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
      );
    });

    test('falls back to https://my.kivilo.app when base is blank', () {
      expect(
        kiviloWebUri('/privacy', base: ''),
        Uri.parse('https://my.kivilo.app/privacy'),
      );
      expect(
        kiviloWebUri('/terms', base: '   '),
        Uri.parse('https://my.kivilo.app/terms'),
      );
      expect(
        kiviloWebUri('/privacy'),
        Uri.parse('https://my.kivilo.app/privacy'),
      );
    });
  });

  group('openWebUrl', () {
    test(
      'returns cleanly when externalApplication succeeds without fallback',
      () async {
        final calls = <(Uri, LaunchMode)>[];
        await openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            calls.add((uri, mode));
            return true;
          },
        );

        expect(calls, [
          (
            Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
            LaunchMode.externalApplication,
          ),
        ]);
      },
    );

    test(
      'falls back to inAppBrowserView when externalApplication returns false',
      () async {
        final calls = <LaunchMode>[];
        await openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            calls.add(mode);
            return mode == LaunchMode.inAppBrowserView;
          },
        );

        expect(calls, [
          LaunchMode.externalApplication,
          LaunchMode.inAppBrowserView,
        ]);
      },
    );

    test(
      'falls back to inAppBrowserView when externalApplication throws PlatformException',
      () async {
        final calls = <LaunchMode>[];
        await openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            calls.add(mode);
            if (mode == LaunchMode.externalApplication) {
              throw PlatformException(code: 'ACTIVITY_NOT_FOUND');
            }
            return true;
          },
        );

        expect(calls, [
          LaunchMode.externalApplication,
          LaunchMode.inAppBrowserView,
        ]);
      },
    );

    test(
      'throws ApiFailure instead of a bug error when both modes return false',
      () async {
        await expectLater(
          openWebUrl(
            Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
            failureMessage: t.couldNotOpenLink,
            launcher: (uri, {mode = LaunchMode.platformDefault}) async => false,
          ),
          throwsA(
            isA<ApiFailure>()
                .having((e) => e.message, 'message', t.couldNotOpenLink)
                .having((e) => ErrorReporter.isBug(e), 'isBug', false)
                .having((e) => plainError(e), 'plainError', t.couldNotOpenLink),
          ),
        );
      },
    );

    test(
      'throws ApiFailure when both modes throw PlatformException',
      () async {
        await expectLater(
          openWebUrl(
            Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
            failureMessage: t.couldNotOpenLink,
            launcher: (uri, {mode = LaunchMode.platformDefault}) async {
              throw PlatformException(code: 'LAUNCH_FAILED');
            },
          ),
          throwsA(
            isA<ApiFailure>()
                .having((e) => e.message, 'message', t.couldNotOpenLink)
                .having((e) => ErrorReporter.isBug(e), 'isBug', false)
                .having((e) => plainError(e), 'plainError', t.couldNotOpenLink),
          ),
        );
      },
    );

    test('skips inAppBrowserView when allowInAppFallback is false', () async {
      final calls = <LaunchMode>[];
      await expectLater(
        openWebUrl(
          Uri.parse('https://apps.apple.com/account/subscriptions'),
          failureMessage: 'Store unavailable',
          allowInAppFallback: false,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            calls.add(mode);
            return false;
          },
        ),
        throwsA(
          isA<ApiFailure>().having(
            (e) => e.message,
            'message',
            'Store unavailable',
          ),
        ),
      );
      expect(calls, [LaunchMode.externalApplication]);
    });

    test('skips inAppBrowserView for non-http(s) URIs', () async {
      for (final uri in [
        Uri.parse('mailto:support@kivilo.app'),
        Uri.parse('tel:999'),
      ]) {
        final calls = <LaunchMode>[];
        await expectLater(
          openWebUrl(
            uri,
            failureMessage: t.couldNotOpenLink,
            launcher: (u, {mode = LaunchMode.platformDefault}) async {
              calls.add(mode);
              return false;
            },
          ),
          throwsA(isA<ApiFailure>()),
        );
        expect(calls, [LaunchMode.externalApplication]);
      }
    });

    test(
      'ignores overlapping concurrent calls and unlocks after success or ApiFailure',
      () async {
        final firstGate = Completer<bool>();
        var invocations = 0;

        final first = openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) {
            invocations++;
            return firstGate.future;
          },
        );
        final overlapping = openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/terms'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            invocations++;
            return true;
          },
        );

        await overlapping;
        expect(invocations, 1);

        firstGate.complete(true);
        await first;

        // Unlocks after success.
        await openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/terms'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            invocations++;
            return true;
          },
        );
        expect(invocations, 2);

        // Unlocks after thrown ApiFailure.
        await expectLater(
          openWebUrl(
            Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
            failureMessage: t.couldNotOpenLink,
            allowInAppFallback: false,
            launcher: (uri, {mode = LaunchMode.platformDefault}) async {
              invocations++;
              return false;
            },
          ),
          throwsA(isA<ApiFailure>()),
        );
        await openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            invocations++;
            return true;
          },
        );
        expect(invocations, 4);
      },
    );

    test('does not swallow non-PlatformException errors', () async {
      await expectLater(
        openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            throw MissingPluginException('missing');
          },
        ),
        throwsA(isA<MissingPluginException>()),
      );

      await expectLater(
        openWebUrl(
          Uri.parse('https://kivilo.nottoosweetlabs.com/privacy'),
          failureMessage: t.couldNotOpenLink,
          launcher: (uri, {mode = LaunchMode.platformDefault}) async {
            throw ArgumentError('bad url');
          },
        ),
        throwsA(isA<ArgumentError>()),
      );
    });
  });

  group('SettingsScreen Privacy Policy', () {
    testWidgets(
      'falls back to inAppBrowserView for /privacy when external launch refuses',
      (tester) async {
        final calls = <(Uri, LaunchMode)>[];
        debugUrlLauncherOverride =
            (uri, {mode = LaunchMode.platformDefault}) async {
              calls.add((uri, mode));
              return mode == LaunchMode.inAppBrowserView;
            };
        addTearDown(() => debugUrlLauncherOverride = null);

        await tester.pumpWidget(
          MaterialApp(
            home: SettingsScreen(api: _SettingsApi(), trackView: false),
          ),
        );
        await tester.pumpAndSettle();

        await tester.dragUntilVisible(
          find.text(t.settingsPrivacyPolicy),
          find.byType(Scrollable).first,
          const Offset(0, -250),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text(t.settingsPrivacyPolicy));
        await tester.pumpAndSettle();

        final expectedUri = Uri.parse('https://my.kivilo.app/privacy');
        expect(calls, [
          (expectedUri, LaunchMode.externalApplication),
          (expectedUri, LaunchMode.inAppBrowserView),
        ]);
        expect(find.text(t.couldNotOpenLink), findsNothing);
        expect(find.text(t.errorUnexpected), findsNothing);
      },
    );

    testWidgets(
      'shows localized couldNotOpenLink instead of generic unexpected error when both modes fail',
      (tester) async {
        debugUrlLauncherOverride =
            (uri, {mode = LaunchMode.platformDefault}) async => false;
        addTearDown(() => debugUrlLauncherOverride = null);

        await tester.pumpWidget(
          MaterialApp(
            home: SettingsScreen(api: _SettingsApi(), trackView: false),
          ),
        );
        await tester.pumpAndSettle();

        await tester.dragUntilVisible(
          find.text(t.settingsPrivacyPolicy),
          find.byType(Scrollable).first,
          const Offset(0, -250),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text(t.settingsPrivacyPolicy));
        await tester.pumpAndSettle();

        await tester.dragUntilVisible(
          find.text(t.couldNotOpenLink),
          find.byType(Scrollable).first,
          const Offset(0, -250),
        );
        await tester.pumpAndSettle();

        expect(find.text(t.couldNotOpenLink), findsOneWidget);
        expect(find.text(t.errorUnexpected), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  });
}
