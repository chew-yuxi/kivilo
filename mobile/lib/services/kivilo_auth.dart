import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../config.dart';

class KiviloAuthUser {
  const KiviloAuthUser({required this.id, required this.email});

  final String id;
  final String email;

  Map<String, dynamic> toJson() => {'id': id, 'email': email};

  factory KiviloAuthUser.fromJson(Map<String, dynamic> json) => KiviloAuthUser(
    id: json['id'] as String,
    email: (json['email'] as String?) ?? '',
  );
}

class KiviloAuthSession {
  const KiviloAuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.expiresAt,
    required this.user,
  });

  final String accessToken;
  final String refreshToken;
  final int expiresAt;
  final KiviloAuthUser user;

  bool get isExpiringSoon =>
      DateTime.now().millisecondsSinceEpoch ~/ 1000 >= expiresAt - 60;

  Map<String, dynamic> toJson() => {
    'accessToken': accessToken,
    'refreshToken': refreshToken,
    'expiresAt': expiresAt,
    'user': user.toJson(),
  };

  factory KiviloAuthSession.fromJson(Map<String, dynamic> json) {
    final rawExpiresAt = json['expiresAt'] ?? json['expires_at'];
    final expiresAt = rawExpiresAt is num
        ? rawExpiresAt.toInt()
        : DateTime.now().millisecondsSinceEpoch ~/ 1000 + 3600;
    return KiviloAuthSession(
      accessToken: (json['accessToken'] ?? json['access_token']) as String,
      refreshToken: (json['refreshToken'] ?? json['refresh_token']) as String,
      expiresAt: expiresAt,
      user: KiviloAuthUser.fromJson(json['user'] as Map<String, dynamic>),
    );
  }
}

enum KiviloAuthEvent { initialSession, signedIn, tokenRefreshed, signedOut }

class KiviloAuthState {
  const KiviloAuthState({required this.event, this.session});

  final KiviloAuthEvent event;
  final KiviloAuthSession? session;
}

class KiviloAuthException implements Exception {
  const KiviloAuthException(this.message, {this.code, this.statusCode});

  final String message;
  final String? code;
  final int? statusCode;

  @override
  String toString() => message;
}

/// Self-hosted session and authentication client backed by Kivilo's own
/// `/api/auth/*` endpoints and secure Keychain / EncryptedSharedPreferences storage.
class KiviloAuth {
  KiviloAuth._();

  static final KiviloAuth instance = KiviloAuth._();
  static const _storageKey = 'kivilo.session.v2';
  static const _legacyStorageKey = 'kivilo.session';
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  );

  final _controller = StreamController<KiviloAuthState>.broadcast();
  KiviloAuthSession? _session;
  Future<KiviloAuthSession?>? _refreshing;
  int _sessionEpoch = 0;
  Dio? _dio;
  bool _useSecureStorage = true;

  KiviloAuthSession? get currentSession => _session;
  KiviloAuthUser? get currentUser => _session?.user;
  Stream<KiviloAuthState> get onAuthStateChange => _controller.stream;

  Dio _client() => _dio ??= Dio(
    BaseOptions(
      baseUrl: Config.apiBase,
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 15),
      sendTimeout: const Duration(seconds: 15),
    ),
  );

  Future<void> _persistSession(KiviloAuthSession session) async {
    _session = session;
    if (!_useSecureStorage) return;
    await _storage.write(key: _storageKey, value: jsonEncode(session.toJson()));
  }

  Future<void> _clearLocalSession() async {
    _session = null;
    if (!_useSecureStorage) return;
    await _storage.delete(key: _storageKey);
  }

  KiviloAuthException _mapDioError(DioException error) {
    final status = error.response?.statusCode;
    final data = error.response?.data;
    String? message;
    String? code;
    if (data is Map) {
      final rawMessage = data['error'] ?? data['message'];
      final rawCode = data['code'];
      if (rawMessage is String && rawMessage.isNotEmpty) message = rawMessage;
      if (rawCode is String && rawCode.isNotEmpty) code = rawCode;
    }
    if (error.type == DioExceptionType.connectionError ||
        error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.sendTimeout ||
        error.type == DioExceptionType.receiveTimeout) {
      return KiviloAuthException(
        message ?? 'Could not reach the sign-in service.',
        code: code ?? 'network',
        statusCode: status,
      );
    }
    return KiviloAuthException(
      message ?? 'Authentication request failed.',
      code: code,
      statusCode: status,
    );
  }

  Future<void> initialize({Dio? dio, bool useSecureStorage = true}) async {
    if (dio != null) _dio = dio;
    _useSecureStorage = useSecureStorage;
    if (_useSecureStorage) {
      try {
        final raw = await _storage.read(key: _storageKey);
        if (raw != null && raw.isNotEmpty) {
          final decoded = jsonDecode(raw);
          if (decoded is Map<String, dynamic>) {
            _session = KiviloAuthSession.fromJson(decoded);
          }
        }
      } catch (error) {
        debugPrint('Ignoring unreadable saved auth session: $error');
        await _clearLocalSession();
      }
      // Drop pre-cutover Supabase session blobs so upgraded phones never misread
      // an old token format or trigger unnecessary refresh storms before OTP login.
      try {
        await _storage.delete(key: _legacyStorageKey);
      } catch (_) {}
    }
    _controller.add(
      KiviloAuthState(event: KiviloAuthEvent.initialSession, session: _session),
    );
  }

  Future<void> requestOtp(String email) async {
    try {
      await _client().post<Map<String, dynamic>>(
        '/api/auth/otp/request',
        data: {'email': email.trim()},
      );
    } on DioException catch (error) {
      throw _mapDioError(error);
    }
  }

  Future<KiviloAuthSession> verifyOtp({
    required String email,
    required String code,
  }) async {
    try {
      final response = await _client().post<Map<String, dynamic>>(
        '/api/auth/otp/verify',
        data: {
          'email': email.trim(),
          'code': code.trim(),
          'entryPoint': 'NATIVE',
        },
      );
      final session = KiviloAuthSession.fromJson(response.data!);
      _sessionEpoch++;
      _refreshing = null;
      await _persistSession(session);
      _controller.add(
        KiviloAuthState(event: KiviloAuthEvent.signedIn, session: session),
      );
      return session;
    } on DioException catch (error) {
      throw _mapDioError(error);
    }
  }

  Future<KiviloAuthSession> signInWithPassword({
    required String email,
    required String password,
  }) async {
    try {
      final response = await _client().post<Map<String, dynamic>>(
        '/api/auth/password',
        data: {
          'email': email.trim(),
          'password': password,
          'entryPoint': 'NATIVE',
        },
      );
      final session = KiviloAuthSession.fromJson(response.data!);
      _sessionEpoch++;
      _refreshing = null;
      await _persistSession(session);
      _controller.add(
        KiviloAuthState(event: KiviloAuthEvent.signedIn, session: session),
      );
      return session;
    } on DioException catch (error) {
      throw _mapDioError(error);
    }
  }

  /// Rotates the refresh token using a single-flight lock so concurrent 401
  /// responses do not invalidate each other.
  Future<KiviloAuthSession?> refreshSession() {
    final active = _refreshing;
    if (active != null) return active;
    final epoch = _sessionEpoch;
    late final Future<KiviloAuthSession?> run;
    run = _doRefreshSession(epoch).whenComplete(() {
      if (identical(_refreshing, run)) _refreshing = null;
    });
    _refreshing = run;
    return run;
  }

  Future<KiviloAuthSession?> _doRefreshSession(int epoch) async {
    final current = _session;
    if (current == null) return null;
    try {
      final response = await _client().post<Map<String, dynamic>>(
        '/api/auth/refresh',
        data: {'refreshToken': current.refreshToken},
      );
      if (epoch != _sessionEpoch ||
          _session?.refreshToken != current.refreshToken) {
        return null;
      }
      final next = KiviloAuthSession.fromJson(response.data!);
      await _persistSession(next);
      if (epoch != _sessionEpoch ||
          _session?.refreshToken != next.refreshToken) {
        return null;
      }
      _controller.add(
        KiviloAuthState(event: KiviloAuthEvent.tokenRefreshed, session: next),
      );
      return next;
    } on DioException catch (error) {
      if (epoch != _sessionEpoch ||
          _session?.refreshToken != current.refreshToken) {
        return null;
      }
      final status = error.response?.statusCode;
      if (status == 401) {
        await _clearLocalSession();
        _controller.add(
          const KiviloAuthState(event: KiviloAuthEvent.signedOut),
        );
      }
      throw _mapDioError(error);
    }
  }

  Future<void> signOut({bool notifyServer = true}) async {
    final snapshot = _session;
    _sessionEpoch++;
    _refreshing = null;
    await _clearLocalSession();
    _controller.add(const KiviloAuthState(event: KiviloAuthEvent.signedOut));
    if (!notifyServer || snapshot == null) return;
    try {
      await _client().post<Map<String, dynamic>>(
        '/api/auth/logout',
        data: {'refreshToken': snapshot.refreshToken},
        options: Options(
          headers: {'Authorization': 'Bearer ${snapshot.accessToken}'},
        ),
      );
    } on DioException catch (error) {
      debugPrint('Remote sign-out could not be confirmed: ${error.message}');
    }
  }

  @visibleForTesting
  void seedSessionForTest(
    KiviloAuthSession? session, {
    Dio? dio,
    bool useSecureStorage = false,
  }) {
    if (dio != null) _dio = dio;
    _useSecureStorage = useSecureStorage;
    _sessionEpoch++;
    _refreshing = null;
    _session = session;
    _controller.add(
      KiviloAuthState(
        event: session == null
            ? KiviloAuthEvent.signedOut
            : KiviloAuthEvent.initialSession,
        session: session,
      ),
    );
  }

  @visibleForTesting
  Future<void> resetForTest({Dio? dio, bool useSecureStorage = false}) async {
    _sessionEpoch++;
    _refreshing = null;
    _dio = dio;
    _useSecureStorage = useSecureStorage;
    _session = null;
  }
}
