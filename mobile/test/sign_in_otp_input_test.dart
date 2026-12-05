import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/screens/sign_in_screen.dart';
import 'package:kivilo/services/kivilo_auth.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

const _renderOtpProof = String.fromEnvironment('RENDER_OTP_PROOF');

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);
}

ResponseBody _jsonResponse(int status, Object body) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

Widget _testApp(
  Widget child, {
  ThemeMode mode = ThemeMode.dark,
  GlobalKey? boundaryKey,
  bool useRoboto = false,
}) {
  Widget body = child;
  final light = useRoboto
      ? buildKiviloTheme().copyWith(
          textTheme: buildKiviloTheme().textTheme.apply(fontFamily: 'Roboto'),
        )
      : buildKiviloTheme();
  final dark = useRoboto
      ? buildKiviloDarkTheme().copyWith(
          textTheme: buildKiviloDarkTheme().textTheme.apply(
            fontFamily: 'Roboto',
          ),
        )
      : buildKiviloDarkTheme();
  final app = MaterialApp(
    debugShowCheckedModeBanner: false,
    theme: light,
    darkTheme: dark,
    themeMode: mode,
    locale: AppLanguage.locale,
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    home: body,
  );
  return boundaryKey == null ? app : RepaintBoundary(key: boundaryKey, child: app);
}

Future<void> _goToOtpStage(
  WidgetTester tester, {
  String email = 'agent@kivilo.test',
}) async {
  await tester.enterText(find.byType(TextField).first, email);
  await tester.pump();
  await tester.tap(find.widgetWithText(FilledButton, t.signInEmailCode));
  await tester.pumpAndSettle();
}

Future<void> _loadProofFonts() async {
  final fontDir = Directory(
    '/Users/liguro/flutter/bin/cache/artifacts/material_fonts',
  );
  if (!fontDir.existsSync()) return;

  for (final family in [
    'Roboto',
    'Ahem',
    'FlutterTest',
    'CupertinoSystemText',
    'CupertinoSystemDisplay',
    '.SF Pro Text',
    '.SF Pro Display',
  ]) {
    final roboto = FontLoader(family);
    for (final name in [
      'Roboto-Regular.ttf',
      'Roboto-Medium.ttf',
      'Roboto-Bold.ttf',
      'Roboto-Light.ttf',
    ]) {
      final file = File('${fontDir.path}/$name');
      if (file.existsSync()) {
        final bytes = await file.readAsBytes();
        roboto.addFont(Future.value(ByteData.sublistView(bytes)));
      }
    }
    await roboto.load();
  }
}

void main() {
  tearDown(() async {
    await KiviloAuth.instance.resetForTest();
  });

  testWidgets(
    'renders 6 underline slots without lock icon or filled box in dark and light modes',
    (tester) async {
      final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StubAdapter((options) async {
          if (options.path == '/api/auth/otp/request') {
            return _jsonResponse(200, {'ok': true});
          }
          return _jsonResponse(404, {'error': 'Not found'});
        });
      await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);

      for (final mode in [ThemeMode.dark, ThemeMode.light]) {
        await tester.pumpWidget(
          _testApp(SignInScreen(key: ValueKey(mode)), mode: mode),
        );
        await tester.pumpAndSettle();
        await _goToOtpStage(tester);

        expect(find.byIcon(Icons.lock_outline), findsNothing);
        expect(find.text('000000'), findsNothing);
        expect(
          find.byWidgetPredicate(
            (w) =>
                w is Semantics &&
                w.properties.label == t.signInCodeLabel &&
                w.properties.textField == true,
          ),
          findsOneWidget,
        );

        final textField = tester.widget<TextField>(find.byType(TextField));
        expect(textField.decoration?.filled, isFalse);
        expect(textField.decoration?.border, InputBorder.none);
        expect(textField.decoration?.enabledBorder, InputBorder.none);
        expect(textField.decoration?.focusedBorder, InputBorder.none);
        expect(textField.autofillHints, contains(AutofillHints.oneTimeCode));
      }
    },
  );

  testWidgets(
    'filters non-digits, accepts spaced paste, and handles backspace',
    (tester) async {
      var verifyCalls = 0;
      String? submittedCode;

      final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StubAdapter((options) async {
          if (options.path == '/api/auth/otp/request') {
            return _jsonResponse(200, {'ok': true});
          }
          if (options.path == '/api/auth/otp/verify') {
            verifyCalls += 1;
            submittedCode = (options.data as Map<String, dynamic>)['code']
                as String?;
            return _jsonResponse(400, {
              'error': 'Invalid or expired sign-in code.',
              'code': 'invalid_code',
            });
          }
          return _jsonResponse(404, {'error': 'Not found'});
        });
      await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);

      await tester.pumpWidget(_testApp(const SignInScreen()));
      await tester.pumpAndSettle();
      await _goToOtpStage(tester);

      final codeField = find.byType(TextField);
      await tester.enterText(codeField, '4a8-2');
      await tester.pump();
      expect(find.text('4'), findsOneWidget);
      expect(find.text('8'), findsOneWidget);
      expect(find.text('2'), findsOneWidget);
      expect(verifyCalls, 0);

      await tester.enterText(codeField, '48');
      await tester.pump();
      expect(find.text('4'), findsOneWidget);
      expect(find.text('8'), findsOneWidget);
      expect(find.text('2'), findsNothing);

      // Pasting spaced 6-digit code must preserve all 6 digits.
      await tester.enterText(codeField, 'Code: 123 456');
      await tester.pumpAndSettle();
      expect(verifyCalls, 1);
      expect(submittedCode, '123456');
    },
  );

  testWidgets(
    'auto-verifies once on 6th digit, shows error without looping, and clears error on edit',
    (tester) async {
      var verifyCalls = 0;

      final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StubAdapter((options) async {
          if (options.path == '/api/auth/otp/request') {
            return _jsonResponse(200, {'ok': true});
          }
          if (options.path == '/api/auth/otp/verify') {
            verifyCalls += 1;
            if (verifyCalls == 1) {
              return _jsonResponse(400, {
                'error': 'Invalid or expired sign-in code.',
                'code': 'invalid_code',
              });
            }
            return _jsonResponse(200, {
              'accessToken': 'jwt-ok',
              'refreshToken': 'ref-ok',
              'expiresAt': 2000000000,
              'user': {'id': 'uuid-1', 'email': 'agent@kivilo.test'},
            });
          }
          return _jsonResponse(404, {'error': 'Not found'});
        });
      await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);

      await tester.pumpWidget(_testApp(const SignInScreen()));
      await tester.pumpAndSettle();
      await _goToOtpStage(tester);

      final codeField = find.byType(TextField);
      await tester.enterText(codeField, '111111');
      await tester.pumpAndSettle();

      expect(verifyCalls, 1);
      expect(find.text(t.signInCodeInvalid), findsOneWidget);

      // Editing down to 5 digits clears the error and allows retry on 6th digit.
      await tester.enterText(codeField, '11111');
      await tester.pump();
      expect(find.text(t.signInCodeInvalid), findsNothing);
      expect(verifyCalls, 1);

      await tester.enterText(codeField, '111112');
      await tester.pumpAndSettle();
      expect(verifyCalls, 2);
      expect(KiviloAuth.instance.currentSession?.accessToken, 'jwt-ok');
    },
  );

  testWidgets(
    'resend clears entered code and keeps focus, with no overflow at 320px and 390px',
    (tester) async {
      var requestCalls = 0;
      final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StubAdapter((options) async {
          if (options.path == '/api/auth/otp/request') {
            requestCalls += 1;
            return _jsonResponse(200, {'ok': true});
          }
          return _jsonResponse(404, {'error': 'Not found'});
        });
      await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);

      for (final size in [const Size(320, 640), const Size(390, 844)]) {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(_testApp(SignInScreen(key: ValueKey(size))));
        await tester.pumpAndSettle();
        await _goToOtpStage(tester);
        expect(tester.takeException(), isNull);

        await tester.enterText(find.byType(TextField), '987');
        await tester.pump();
        expect(find.text('9'), findsOneWidget);

        // Elapse 60s cooldown so Resend becomes enabled and verify code clears + focus stays.
        await tester.pump(const Duration(seconds: 61));
        await tester.tap(find.widgetWithText(TextButton, t.signInResend));
        await tester.pumpAndSettle();

        expect(requestCalls, greaterThanOrEqualTo(2));
        expect(find.text('9'), findsNothing);
        final fieldState = tester.widget<TextField>(find.byType(TextField));
        expect(fieldState.focusNode?.hasFocus, isTrue);
        expect(tester.takeException(), isNull);
      }
    },
  );

  if (_renderOtpProof.isNotEmpty) {
    testWidgets('renders 4-panel visual proof for 6-line OTP states', (
      tester,
    ) async {
      await tester.runAsync(_loadProofFonts);
      final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
        ..httpClientAdapter = _StubAdapter((options) async {
          if (options.path == '/api/auth/otp/request') {
            return _jsonResponse(200, {'ok': true});
          }
          if (options.path == '/api/auth/otp/verify') {
            return _jsonResponse(400, {
              'error': 'Invalid or expired sign-in code.',
              'code': 'invalid_code',
            });
          }
          return _jsonResponse(404, {'error': 'Not found'});
        });
      await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);

      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final outDir = Directory(_renderOtpProof)..createSync(recursive: true);
      var panelIndex = 0;

      Future<void> snap(
        ThemeMode mode,
        String tag,
        Future<void> Function() arrange,
      ) async {
        final key = GlobalKey();
        await tester.pumpWidget(
          _testApp(
            SignInScreen(key: ValueKey('$mode-$tag-$panelIndex')),
            mode: mode,
            boundaryKey: key,
            useRoboto: true,
          ),
        );
        await tester.pumpAndSettle();
        await _goToOtpStage(tester, email: 'ixuyixuy@gmail.com');
        await arrange();
        await tester.pumpAndSettle();
        await tester.runAsync(() async {
          final boundary =
              key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
          final rendered = await boundary.toImage(pixelRatio: 2.0);
          final data = await rendered.toByteData(format: ui.ImageByteFormat.png);
          File('${outDir.path}/panel-$panelIndex.png')
              .writeAsBytesSync(data!.buffer.asUint8List());
        });
        panelIndex += 1;
      }

      await snap(ThemeMode.dark, 'empty', () async {});
      await snap(ThemeMode.dark, 'partial', () async {
        await tester.enterText(find.byType(TextField), '482');
      });
      await snap(ThemeMode.dark, 'error', () async {
        await tester.enterText(find.byType(TextField), '111111');
      });
      await snap(ThemeMode.light, 'light-partial', () async {
        await tester.enterText(find.byType(TextField), '482');
      });
    });
  }
}
