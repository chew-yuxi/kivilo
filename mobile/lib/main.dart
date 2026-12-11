import 'dart:async';

import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';

import 'config.dart';
import 'l10n/l10n.dart';
import 'screens/home_screen.dart';
import 'screens/update_gate.dart';
import 'services/api.dart';
import 'services/app_update.dart';
import 'services/error_reporter.dart';
import 'services/kivilo_auth.dart';
import 'services/capture_sync.dart';
import 'services/foreground_capture_retry.dart';
import 'services/push_notifications.dart';
import 'services/patch_update.dart';
import 'services/product_events.dart';
import 'services/walkthrough_prefs.dart';
import 'services/play_billing.dart';
import 'services/apple_billing.dart';
import 'screens/appearance_onboarding_screen.dart';
import 'screens/sign_in_screen.dart';
import 'ui/kivilo_theme.dart';
import 'services/photo_cache.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppLanguage.load();
  await AppAppearance.load();
  await AppWalkthrough.load();

  if (Config.isPushComplete) {
    await Firebase.initializeApp(
      options: FirebaseOptions(
        apiKey: Config.firebaseApiKey,
        appId: Config.firebaseAppId,
        messagingSenderId: Config.firebaseMessagingSenderId,
        projectId: Config.firebaseProjectId,
      ),
    );
  }

  if (Config.isComplete) {
    await KiviloAuth.instance.initialize();
    PlayBilling.install(Api());
    AppleBilling.install(Api());
    KiviloAuth.instance.onAuthStateChange.listen(
      (state) {
        if (state.event == KiviloAuthEvent.signedOut) {
          unawaited(PhotoCache.clear());
        }
        _resumeUserServices();
      },
      onError: (Object error) => debugPrint('auth state error: $error'),
    );
    // Not awaited: reporting errors must never be what stops the app starting.
    unawaited(
      ErrorReporter.install(Api().dio).catchError(
        (Object error) => debugPrint('error reporting setup error: $error'),
      ),
    );
    unawaited(
      ProductEvents.install(Api().dio).catchError(
        (Object error) =>
            debugPrint('usage event setup error: ${error.runtimeType}'),
      ),
    );
    _resumeUserServices();
  }

  runApp(const KiviloApp());
}

class KiviloApp extends StatefulWidget {
  const KiviloApp({super.key});

  @override
  State<KiviloApp> createState() => _KiviloAppState();
}

class _KiviloAppState extends State<KiviloApp> with WidgetsBindingObserver {
  static final PatchUpdate _patchUpdate = DevicePatchUpdate();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppLanguage.choice.addListener(_relocalize);
    AppAppearance.choice.addListener(_retheme);
  }

  @override
  void dispose() {
    AppAppearance.choice.removeListener(_retheme);
    AppLanguage.choice.removeListener(_relocalize);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _retheme() {
    if (mounted) setState(() {});
  }

  @override
  void didChangeLocales(List<Locale>? locales) => _relocalize();

  /// Text is read through [t] rather than from the widget tree, so nothing below
  /// depends on the locale. Every element is rebuilt instead, keeping its state, so a
  /// change of language never loses a draft or the screen someone was on.
  void _relocalize() {
    AppLanguage.resolve(WidgetsBinding.instance.platformDispatcher.locales);
    void rebuild(Element element) {
      element.markNeedsBuild();
      element.visitChildren(rebuild);
    }

    (context as Element).visitChildren(rebuild);
    setState(() {});
    if (Config.isComplete) _reportLanguage();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Kivilo',
      navigatorKey: navigatorKey,
      navigatorObservers: [productRouteObserver],
      debugShowCheckedModeBanner: false,
      theme: buildKiviloTheme(),
      darkTheme: buildKiviloDarkTheme(),
      themeMode: AppAppearance.choice.value,
      themeAnimationDuration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 220),
      themeAnimationCurve: Curves.easeOutCubic,
      locale: AppLanguage.locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      // Above the navigator, so a retired build cannot reach any route, signed in or not.
      builder: (context, child) => UpdateGate(
        check: () => requiredUpdateUrl(Api()),
        checkStore: () async =>
            await newerStoreBuildUrl(Api()) ?? await availableStoreUpdate(),
        canOfferStoreUpdate: () => navigatorKey.currentState?.canPop() == false,
        patchUpdate: _patchUpdate,
        child: child!,
      ),
      home: const _Root(),
    );
  }
}

Future<void> _resumeCaptures() async {
  if (KiviloAuth.instance.currentSession == null) return;
  try {
    await resumePendingCaptures();
  } catch (error) {
    debugPrint('capture resume error: $error');
  }
}

void _reportLanguage() {
  final user = KiviloAuth.instance.currentUser;
  if (user == null) return;
  unawaited(
    AppLanguage.report(Api().saveLanguage, user.id).catchError(
      (Object error) => debugPrint('language report error: $error'),
    ),
  );
}

void _resumeUserServices() {
  unawaited(_resumeCaptures());
  final billing = PlayBilling.current;
  if (billing != null) unawaited(billing.resume());
  final appleBilling = AppleBilling.current;
  if (appleBilling != null) unawaited(appleBilling.resume());
  _reportLanguage();
  // Reports wait for a session as well as for signal, so a sign-in is a moment to send.
  final reporter = ErrorReporter.current;
  if (reporter != null) unawaited(reporter.flush());
  final events = ProductEvents.current;
  if (events != null) {
    unawaited(
      events.resume().catchError(
        (Object error) =>
            debugPrint('usage event resume error: ${error.runtimeType}'),
      ),
    );
  }
  if (!Config.isPushComplete) return;
  if (KiviloAuth.instance.currentSession == null) {
    unawaited(
      PushNotifications.instance.discardSignedOutInitialMessage().catchError(
        (Object error) => debugPrint('push cleanup error: $error'),
      ),
    );
    return;
  }
  unawaited(
    PushNotifications.instance.initialize().catchError(
      (Object error) => debugPrint('push setup error: $error'),
    ),
  );
}

class _Root extends StatefulWidget {
  const _Root();

  @override
  State<_Root> createState() => _RootState();
}

class _RootState extends State<_Root> with WidgetsBindingObserver {
  late final _captureRetry = ForegroundCaptureRetry(drain: _resumeCaptures);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (Config.isComplete) _captureRetry.start();
  }

  @override
  void dispose() {
    _captureRetry.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && Config.isComplete) {
      _captureRetry.start();
      _resumeUserServices();
    } else if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      _captureRetry.stop();
      PlayBilling.current?.suspend();
      AppleBilling.current?.suspend();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!Config.isComplete) {
      return const _Misconfigured();
    }

    return ValueListenableBuilder<bool>(
      valueListenable: AppAppearance.needsOnboarding,
      builder: (context, needsChoice, _) => needsChoice
          ? const AppearanceOnboardingScreen()
          : StreamBuilder<KiviloAuthState>(
              stream: KiviloAuth.instance.onAuthStateChange,
              builder: (context, snapshot) {
                final session =
                    snapshot.data?.session ?? KiviloAuth.instance.currentSession;
                return session == null
                    ? const SignInScreen()
                    : HomeScreen(key: ValueKey(session.user.id));
              },
            ),
    );
  }
}

/// Config arrives through --dart-define, so a build with none is a real possibility and
/// should say so rather than failing at the first request.
class _Misconfigured extends StatelessWidget {
  const _Misconfigured();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Padding(
          padding: EdgeInsets.all(32),
          child: Text(
            'Built without API_BASE.\n\n'
            'Run with --dart-define-from-file=env.json',
            textAlign: TextAlign.center,
          ),
        ),
      ),
    );
  }
}
