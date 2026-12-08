import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/services/kivilo_auth.dart';

class _AuthAdapter implements HttpClientAdapter {
  _AuthAdapter(this.handler);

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

ResponseBody _json(int status, Object body) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

void main() {
  tearDown(() async {
    await KiviloAuth.instance.resetForTest();
  });

  test('verifies OTP, signs in with password, refreshes single-flight, and signs out', () async {
    var refreshCalls = 0;
    var logoutCalls = 0;

    final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
      ..httpClientAdapter = _AuthAdapter((options) async {
        if (options.path == '/api/auth/otp/request') {
          return _json(200, {'ok': true});
        }
        if (options.path == '/api/auth/otp/verify') {
          return _json(200, {
            'accessToken': 'jwt-1',
            'refreshToken': 'ref-1',
            'expiresAt': 2000000000,
            'user': {'id': 'uuid-1', 'email': 'agent@kivilo.test'},
          });
        }
        if (options.path == '/api/auth/password') {
          return _json(200, {
            'accessToken': 'jwt-pass',
            'refreshToken': 'ref-pass',
            'expiresAt': 2000000000,
            'user': {'id': 'uuid-2', 'email': 'review@kivilo.test'},
          });
        }
        if (options.path == '/api/auth/refresh') {
          refreshCalls += 1;
          await Future<void>.delayed(const Duration(milliseconds: 20));
          return _json(200, {
            'accessToken': 'jwt-refreshed',
            'refreshToken': 'ref-refreshed',
            'expiresAt': 2000003600,
            'user': {'id': 'uuid-2', 'email': 'review@kivilo.test'},
          });
        }
        if (options.path == '/api/auth/logout') {
          logoutCalls += 1;
          return _json(200, {'ok': true});
        }
        return _json(404, {'error': 'Not found'});
      });

    await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);
    await KiviloAuth.instance.requestOtp('agent@kivilo.test');
    final otpSession = await KiviloAuth.instance.verifyOtp(
      email: 'agent@kivilo.test',
      code: '123456',
    );
    expect(otpSession.user.id, 'uuid-1');
    expect(KiviloAuth.instance.currentSession?.accessToken, 'jwt-1');

    final passSession = await KiviloAuth.instance.signInWithPassword(
      email: 'review@kivilo.test',
      password: 'password-1234',
    );
    expect(passSession.user.id, 'uuid-2');

    // Concurrent refresh calls coalesce onto a single /api/auth/refresh request.
    final results = await Future.wait([
      KiviloAuth.instance.refreshSession(),
      KiviloAuth.instance.refreshSession(),
    ]);
    expect(refreshCalls, 1);
    expect(results[0]?.accessToken, 'jwt-refreshed');
    expect(results[1]?.accessToken, 'jwt-refreshed');

    await KiviloAuth.instance.signOut();
    expect(logoutCalls, 1);
    expect(KiviloAuth.instance.currentSession, isNull);
  });

  test('initialize deletes legacy Supabase kivilo.session without signing in', () async {
    final store = <String, String>{
      'kivilo.session': jsonEncode({
        'currentSession': {
          'access_token': 'old-supabase-jwt',
          'refresh_token': 'old-supabase-refresh',
        },
      }),
    };
    FlutterSecureStorage.setMockInitialValues(store);

    await KiviloAuth.instance.initialize(useSecureStorage: true);
    expect(KiviloAuth.instance.currentSession, isNull);
    expect(store.containsKey('kivilo.session'), isFalse);
  });

  test('session epoch ignores stale refresh completions after signOut or switch', () async {
    final dio = Dio(BaseOptions(baseUrl: 'https://kivilo.test'))
      ..httpClientAdapter = _AuthAdapter((options) async {
        if (options.path == '/api/auth/password') {
          return _json(200, {
            'accessToken': 'jwt-a',
            'refreshToken': 'ref-a',
            'expiresAt': 2000000000,
            'user': {'id': 'user-a', 'email': 'a@kivilo.test'},
          });
        }
        if (options.path == '/api/auth/refresh') {
          await Future<void>.delayed(const Duration(milliseconds: 40));
          return _json(200, {
            'accessToken': 'jwt-a-stale',
            'refreshToken': 'ref-a-stale',
            'expiresAt': 2000003600,
            'user': {'id': 'user-a', 'email': 'a@kivilo.test'},
          });
        }
        if (options.path == '/api/auth/logout') {
          return _json(200, {'ok': true});
        }
        return _json(404, {'error': 'Not found'});
      });

    await KiviloAuth.instance.initialize(dio: dio, useSecureStorage: false);
    await KiviloAuth.instance.signInWithPassword(
      email: 'a@kivilo.test',
      password: 'password-1234',
    );
    final refreshFuture = KiviloAuth.instance.refreshSession();
    await Future<void>.delayed(const Duration(milliseconds: 5));
    await KiviloAuth.instance.signOut();
    final resolved = await refreshFuture;
    expect(resolved, isNull);
    expect(KiviloAuth.instance.currentSession, isNull);
  });
}
