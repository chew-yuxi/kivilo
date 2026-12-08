import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../screens/notifications_screen.dart';
import 'api.dart';
import 'kivilo_auth.dart';
import 'notification_route.dart';

final navigatorKey = GlobalKey<NavigatorState>();

class PushNotifications {
  PushNotifications._();

  static final instance = PushNotifications._();

  StreamSubscription<String>? _tokenSubscription;
  StreamSubscription<RemoteMessage>? _messageSubscription;
  StreamSubscription<RemoteMessage>? _openedSubscription;
  final Set<Future<void>> _pendingRegistrations = {};
  String? _currentToken;
  String? _initializedOwnerId;
  bool _initialMessageHandled = false;
  int _initializationId = 0;

  /// Consumes any cold-launch notification payload while signed out so a later
  /// sign-in on another account cannot inherit an older session's push link.
  Future<void> discardSignedOutInitialMessage() async {
    if (_initialMessageHandled || KiviloAuth.instance.currentSession != null) {
      return;
    }
    _initialMessageHandled = true;
    try {
      await FirebaseMessaging.instance.getInitialMessage();
    } catch (error) {
      debugPrint('push initial message cleanup error: $error');
    }
  }

  Future<void> initialize() async {
    final ownerId = KiviloAuth.instance.currentUser?.id;
    if (ownerId == null) {
      await discardSignedOutInitialMessage();
      return;
    }
    if (_initializedOwnerId == ownerId &&
        _tokenSubscription != null &&
        _currentToken != null) {
      return;
    }
    final initializationId = ++_initializationId;
    await _tokenSubscription?.cancel();
    await _messageSubscription?.cancel();
    await _openedSubscription?.cancel();
    if (initializationId != _initializationId ||
        KiviloAuth.instance.currentUser?.id != ownerId) {
      return;
    }

    final messaging = FirebaseMessaging.instance;
    final permission = await messaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
    );
    if (initializationId != _initializationId ||
        KiviloAuth.instance.currentUser?.id != ownerId ||
        permission.authorizationStatus == AuthorizationStatus.denied) {
      return;
    }

    await messaging.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: true,
      sound: true,
    );
    if (initializationId != _initializationId ||
        KiviloAuth.instance.currentUser?.id != ownerId) {
      return;
    }
    _initializedOwnerId = ownerId;
    _tokenSubscription = messaging.onTokenRefresh.listen(
      (token) {
        if (initializationId != _initializationId) return;
        unawaited(
          _register(token).catchError(
            (Object error) =>
                debugPrint('push token registration error: $error'),
          ),
        );
      },
      onError: (Object error) => debugPrint('push token refresh error: $error'),
    );
    _messageSubscription = FirebaseMessaging.onMessage.listen(_showForeground);
    _openedSubscription = FirebaseMessaging.onMessageOpenedApp.listen(
      _openMessage,
    );
    if (!_initialMessageHandled) {
      _initialMessageHandled = true;
      final initial = await messaging.getInitialMessage();
      if (initializationId != _initializationId ||
          KiviloAuth.instance.currentUser?.id != ownerId) {
        return;
      }
      if (initial != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (initializationId == _initializationId &&
              KiviloAuth.instance.currentUser?.id == ownerId) {
            _openMessage(initial);
          }
        });
      }
    }

    try {
      if (defaultTargetPlatform == TargetPlatform.iOS) {
        // APNs registration can finish after permission is granted. Asking for an
        // FCM token before then can fail without a later token-refresh event.
        var apnsReady = false;
        for (var attempt = 0; attempt < 15; attempt++) {
          if (initializationId != _initializationId) return;
          if (await messaging.getAPNSToken() != null) {
            apnsReady = true;
            break;
          }
          await Future<void>.delayed(const Duration(seconds: 1));
        }
        if (!apnsReady) {
          // App resume retries initialization after APNs becomes available.
          debugPrint('APNs token is not ready; push registration will retry');
          return;
        }
      }
      if (initializationId != _initializationId) return;
      final token = await messaging.getToken();
      if (token != null && initializationId == _initializationId) {
        await _register(token);
      }
    } catch (error) {
      debugPrint('initial push token is not ready: $error');
    }
  }

  Future<void> disableBeforeSignOut() async {
    ++_initializationId;
    _initializedOwnerId = null;
    await _tokenSubscription?.cancel();
    _tokenSubscription = null;
    await _messageSubscription?.cancel();
    _messageSubscription = null;
    await _openedSubscription?.cancel();
    _openedSubscription = null;
    try {
      await Future.wait(_pendingRegistrations.toList());
    } catch (error) {
      debugPrint('pending push registration error during sign-out: $error');
    }
    // An unregistered token has no server record to disable. In particular, do
    // not ask FCM for a token while iOS is still waiting for its APNs token.
    final token = _currentToken;
    try {
      if (token != null) await Api().disablePushDevice(token);
    } finally {
      _currentToken = null;
    }
  }

  Future<void> _register(String token) async {
    final registration = Api().registerPushDevice(
      token,
      defaultTargetPlatform == TargetPlatform.iOS ? 'IOS' : 'ANDROID',
    );
    _pendingRegistrations.add(registration);
    try {
      await registration;
      _currentToken = token;
    } finally {
      _pendingRegistrations.remove(registration);
    }
  }

  void _showForeground(RemoteMessage message) {
    final context = navigatorKey.currentContext;
    if (context == null) return;
    final notification = message.notification;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(notification?.title ?? t.pushNewNotification),
        action: SnackBarAction(
          label: t.open,
          onPressed: () => _openMessage(message),
        ),
      ),
    );
  }

  void _openMessage(RemoteMessage message) {
    // A notification can arrive after this account has signed out. The next
    // account must never be taken into the previous account's private case.
    final ownerId = KiviloAuth.instance.currentUser?.id;
    if (KiviloAuth.instance.currentSession == null || ownerId == null) return;
    final notificationId = message.data['notificationId'];
    if (notificationId is String && notificationId.isNotEmpty) {
      unawaited(
        Api().markNotificationRead(notificationId).catchError(
          (Object error) => debugPrint('notification read error: $error'),
        ),
      );
    }
    final href = message.data['href'];
    unawaited(_openHref(href is String ? href : null, ownerId));
  }

  /// Straight to what the push is about, such as the report an update belongs to, and
  /// to the notifications list when the app has no screen for it or cannot reach it.
  Future<void> _openHref(String? href, String ownerId) async {
    Widget? screen;
    try {
      screen = await notificationScreen(href, Api());
    } catch (error) {
      debugPrint('notification route error: $error');
    }
    // The lookup took a round trip; the account may have signed out or switched meanwhile.
    if (KiviloAuth.instance.currentSession == null ||
        KiviloAuth.instance.currentUser?.id != ownerId) {
      return;
    }
    final destination = screen ?? const NotificationsScreen();
    navigatorKey.currentState?.push(
      MaterialPageRoute<void>(builder: (_) => destination),
    );
  }
}
