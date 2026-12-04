import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../services/api_failure.dart';
import '../services/patch_update.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';

/// Covers every route when the store requires a release or Shorebird has a patch.
/// The app stays mounted offstage rather than being replaced, so the durable upload
/// queue in the root continues draining behind the wall.
class UpdateGate extends StatefulWidget {
  const UpdateGate({
    super.key,
    required this.check,
    required this.patchUpdate,
    this.checkStore,
    this.canOfferStoreUpdate,
    required this.child,
  });

  final Future<String?> Function() check;
  final PatchUpdate patchUpdate;
  final Future<String?> Function()? checkStore;
  final bool Function()? canOfferStoreUpdate;
  final Widget child;

  @override
  State<UpdateGate> createState() => _UpdateGateState();
}

class _UpdateGateState extends State<UpdateGate> with WidgetsBindingObserver {
  String? _storeUrl;
  String? _optionalUrl;
  PatchAvailability _patch = PatchAvailability.none;
  bool _checkingStore = false;
  bool _checkingPatch = false;
  bool _deferred = false;
  bool _patchDeferred = false;
  bool _wasPaused = false;
  Timer? _patchCooldown;
  late final Future<void> _initialStoreCheck;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initialStoreCheck = _checkStore();
    _check();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _patchCooldown?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) _wasPaused = true;
    if (state == AppLifecycleState.resumed && _wasPaused) {
      _wasPaused = false;
      _checkStore();
      _recheckPatch();
    }
  }

  Future<void> _checkStore() async {
    final check = widget.checkStore;
    if (check == null || _checkingStore || _deferred) return;
    _checkingStore = true;
    try {
      final url = await check().timeout(const Duration(seconds: 10));
      if (!mounted ||
          _deferred ||
          _wasPaused ||
          _storeUrl != null ||
          _patch != PatchAvailability.none ||
          widget.canOfferStoreUpdate?.call() == false) {
        return;
      }
      setState(() => _optionalUrl = url);
    } catch (error) {
      debugPrint('Optional store update check: $error');
    } finally {
      _checkingStore = false;
    }
  }

  Future<void> _check() async {
    final results = await Future.wait<Object?>([
      widget.check(),
      _safePatchCheck(),
    ]);
    final storeUrl = results[0] as String?;
    final patch = results[1] as PatchAvailability;
    final canOfferPatch =
        !_patchDeferred && widget.canOfferStoreUpdate?.call() != false;
    if (storeUrl == null &&
        (patch == PatchAvailability.none || !canOfferPatch)) {
      await _initialStoreCheck;
    }
    if (!mounted) return;
    if (patch != PatchAvailability.none && canOfferPatch) {
      _startPatchCooldown();
    }
    setState(() {
      _storeUrl = storeUrl;
      _patch = canOfferPatch ? patch : PatchAvailability.none;
      if (_patch != PatchAvailability.none) {
        _optionalUrl = null;
      }
    });
  }

  Future<void> _recheckPatch() async {
    if (_checkingPatch ||
        _patchCooldown != null ||
        _patchDeferred ||
        _storeUrl != null ||
        _patch != PatchAvailability.none ||
        widget.canOfferStoreUpdate?.call() == false) {
      return;
    }
    _checkingPatch = true;
    try {
      final patch = await _safePatchCheck();
      if (!mounted ||
          _wasPaused ||
          _storeUrl != null ||
          patch == PatchAvailability.none) {
        return;
      }
      _startPatchCooldown();
      setState(() {
        _patch = patch;
        _optionalUrl = null;
      });
    } finally {
      _checkingPatch = false;
    }
  }

  Future<PatchAvailability> _safePatchCheck() async {
    try {
      return await widget.patchUpdate.check();
    } catch (error) {
      debugPrint('Shorebird check failed: $error');
      return PatchAvailability.none;
    }
  }

  void _startPatchCooldown() {
    _patchCooldown?.cancel();
    _patchCooldown = Timer(const Duration(minutes: 5), () {
      _patchCooldown = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final storeUrl = _storeUrl;
    final patchGate = storeUrl == null && _patch != PatchAvailability.none;
    final optionalUrl = storeUrl == null && !patchGate ? _optionalUrl : null;
    final blocked = storeUrl != null || patchGate || optionalUrl != null;
    return Stack(
      fit: StackFit.expand,
      children: [
        Offstage(offstage: blocked, child: widget.child),
        if (storeUrl != null || optionalUrl != null)
          _UpdateRequired(
            storeUrl: storeUrl ?? optionalUrl!,
            onLater: storeUrl != null
                ? null
                : () => setState(() {
                    _deferred = true;
                    _optionalUrl = null;
                  }),
          )
        else if (patchGate)
          _PatchUpdateGate(
            patchUpdate: widget.patchUpdate,
            initial: _patch,
            onContinueOffline: () => setState(() {
              _patchDeferred = true;
              _patch = PatchAvailability.none;
            }),
          ),
      ],
    );
  }
}

class _PatchUpdateGate extends StatefulWidget {
  const _PatchUpdateGate({
    required this.patchUpdate,
    required this.initial,
    this.onContinueOffline,
  });

  final PatchUpdate patchUpdate;
  final PatchAvailability initial;
  final VoidCallback? onContinueOffline;

  @override
  State<_PatchUpdateGate> createState() => _PatchUpdateGateState();
}

class _PatchUpdateGateState extends State<_PatchUpdateGate> {
  late PatchAvailability _state = widget.initial;
  bool _busy = false;
  bool _manual = false;
  bool _installFailed = false;
  String? _error;

  bool _canAutoClose() {
    if (!mounted) return false;
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    return lifecycle == null || lifecycle == AppLifecycleState.resumed;
  }

  Future<void> _downloadAndRestart() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _installFailed = false;
    });
    try {
      await widget.patchUpdate.install();
      if (!mounted) return;
      final closed = await widget.patchUpdate.closeWithNotification(
        _canAutoClose,
      );
      if (!mounted) return;
      setState(() {
        _state = PatchAvailability.restartRequired;
        _manual = !closed;
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = plainError(error);
          _installFailed = true;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _closeAndRestart() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final closed = await widget.patchUpdate.closeWithNotification(
        _canAutoClose,
      );
      if (!mounted) return;
      if (!closed) {
        setState(() => _manual = true);
      }
    } catch (error) {
      debugPrint('Reopen notification error: $error');
      if (mounted) setState(() => _manual = true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final android = defaultTargetPlatform == TargetPlatform.android;
    final isRestart = _state == PatchAvailability.restartRequired;
    final manualRestart = isRestart && (!android || _manual);

    String manualRestartBody() {
      if (!android) {
        return 'Open the App Switcher, swipe Kivilo away, then tap its icon to reopen.';
      }
      var raw = t.patchManualRestart;
      for (final prefix in ['${t.updateReady} ', '${t.updateReady}. ']) {
        if (raw.startsWith(prefix)) {
          raw = raw.substring(prefix.length);
          break;
        }
      }
      return raw;
    }

    final title = isRestart ? t.updateReady : t.updateKivilo;
    final body = manualRestart
        ? manualRestartBody()
        : isRestart
        ? t.updateRestartBody
        : android
        ? t.updateDownloadBody
        : 'A Kivilo update is available. Tap Update to download the latest fixes.';
    final buttonLabel = isRestart ? t.updateCloseAndUpdate : t.update;
    final action = isRestart ? _closeAndRestart : _downloadAndRestart;

    final kivilo = context.kivilo;
    return PopScope(
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Center(child: KiviloMark(size: 68)),
                    const SizedBox(height: 48),
                    Text(
                      title,
                      style: Theme.of(context).textTheme.headlineLarge,
                    ),
                    const SizedBox(height: 8),
                    Text(body, style: Theme.of(context).textTheme.bodyLarge),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      KiviloNotice(
                        tone: KiviloTone.error,
                        child: Text(
                          _error!,
                          style: TextStyle(color: kivilo.red),
                        ),
                      ),
                    ],
                    if (!manualRestart) ...[
                      const SizedBox(height: 24),
                      FilledButton(
                        onPressed: _busy ? null : action,
                        child: _busy
                            ? Row(
                                mainAxisSize: MainAxisSize.min,
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  SizedBox.square(
                                    dimension: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color:
                                          Theme.of(context).brightness ==
                                              Brightness.dark
                                          ? kivilo.accent
                                          : KiviloColors.pinkDark,
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Text(
                                    'Updating...',
                                    style: TextStyle(
                                      color:
                                          Theme.of(context).brightness ==
                                              Brightness.dark
                                          ? kivilo.accent
                                          : KiviloColors.pinkDark,
                                    ),
                                  ),
                                ],
                              )
                            : Text(buttonLabel),
                      ),
                      if (!isRestart &&
                          _installFailed &&
                          widget.onContinueOffline != null) ...[
                        const SizedBox(height: 12),
                        OutlinedButton(
                          onPressed: _busy ? null : widget.onContinueOffline,
                          child: Text(t.notNow),
                        ),
                      ],
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _UpdateRequired extends StatefulWidget {
  const _UpdateRequired({required this.storeUrl, this.onLater});

  final String storeUrl;
  final VoidCallback? onLater;

  @override
  State<_UpdateRequired> createState() => _UpdateRequiredState();
}

class _UpdateRequiredState extends State<_UpdateRequired> {
  String? _error;

  Future<void> _openStore() async {
    final uri = Uri.parse(widget.storeUrl);
    try {
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        throw StateError('Could not open $uri');
      }
    } catch (error) {
      debugPrint('store link error: $error');
      if (mounted) {
        setState(() => _error = t.updateStoreFailed);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final openStore = defaultTargetPlatform == TargetPlatform.iOS
        ? t.updateOpenAppStore
        : t.updateOpenGooglePlay;
    return PopScope(
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Center(child: KiviloMark(size: 68)),
                    const SizedBox(height: 48),
                    Text(
                      t.updateKivilo,
                      style: Theme.of(context).textTheme.headlineLarge,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      widget.onLater == null
                          ? t.updateRequiredBody
                          : t.aKiviloUpdateIsAvailableDownloadIt,
                      style: Theme.of(context).textTheme.bodyLarge,
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      KiviloNotice(
                        tone: KiviloTone.error,
                        child: Text(
                          _error!,
                          style: TextStyle(color: context.kivilo.red),
                        ),
                      ),
                    ],
                    const SizedBox(height: 24),
                    FilledButton(onPressed: _openStore, child: Text(openStore)),
                    if (widget.onLater != null) ...[
                      const SizedBox(height: 12),
                      OutlinedButton(
                        onPressed: widget.onLater,
                        child: Text(t.notNow),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
