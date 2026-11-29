import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../services/api_failure.dart';
import '../services/patch_update.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';

/// Covers every route when the store requires a release or Shorebird has a patch. The
/// app stays mounted offstage rather than being replaced, so the capture retry in the
/// root keeps draining the queue behind the wall: an update must never strand a capture.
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
  bool _checkingStore = false;
  bool _deferred = false;
  bool _wasPaused = false;
  late final Future<void> _initialStoreCheck;
  PatchAvailability _patch = PatchAvailability.none;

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
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) _wasPaused = true;
    if (state == AppLifecycleState.resumed && _wasPaused) {
      _wasPaused = false;
      _checkStore();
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
      widget.patchUpdate.check(),
    ]);
    final storeUrl = results[0] as String?;
    final patch = results[1] as PatchAvailability;
    if (storeUrl == null && patch != PatchAvailability.none) {
      await _initialStoreCheck;
    }
    if (!mounted) return;
    setState(() {
      _storeUrl = storeUrl;
      _patch = storeUrl == null && _optionalUrl == null && !_deferred
          ? patch
          : PatchAvailability.none;
    });
  }

  @override
  Widget build(BuildContext context) {
    final storeUrl = _storeUrl;
    final patch = _patch;
    final optionalUrl = _optionalUrl;
    final blocked =
        storeUrl != null ||
        optionalUrl != null ||
        patch != PatchAvailability.none;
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
          ),
        if (storeUrl == null &&
            optionalUrl == null &&
            patch != PatchAvailability.none)
          _PatchUpdateRequired(
            patchUpdate: widget.patchUpdate,
            restartOnly: patch == PatchAvailability.restartRequired,
            onContinue: () => setState(() => _patch = PatchAvailability.none),
          ),
      ],
    );
  }
}

class _PatchUpdateRequired extends StatefulWidget {
  const _PatchUpdateRequired({
    required this.patchUpdate,
    required this.restartOnly,
    required this.onContinue,
  });

  final PatchUpdate patchUpdate;
  final bool restartOnly;
  final VoidCallback onContinue;

  @override
  State<_PatchUpdateRequired> createState() => _PatchUpdateRequiredState();
}

class _PatchUpdateRequiredState extends State<_PatchUpdateRequired> {
  bool _installing = false;
  late bool _ready = widget.restartOnly;
  String? _error;

  Future<void> _install() async {
    setState(() {
      _installing = true;
      _error = null;
    });
    try {
      await widget.patchUpdate.install();
      if (mounted) {
        setState(() {
          _installing = false;
          _ready = true;
        });
      }
    } catch (error) {
      debugPrint('Shorebird update install error: $error');
      if (mounted) {
        setState(() {
          _installing = false;
          _error = plainError(error);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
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
                    _ready ? t.updateReady : t.updateKivilo,
                    style: Theme.of(context).textTheme.headlineLarge,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _ready
                        ? t.theUpdateIsDownloadedAndWillTake
                        : t.aKiviloUpdateIsAvailableDownloadIt,
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 16),
                    KiviloNotice(
                      tone: KiviloTone.error,
                      child: Text(
                        _error!,
                        style: const TextStyle(color: KiviloColors.red),
                      ),
                    ),
                  ],
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: _installing
                        ? null
                        : _ready
                        ? widget.onContinue
                        : _install,
                    child: _installing
                        ? const SizedBox.square(
                            dimension: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text(_ready ? t.labelContinue : t.update),
                  ),
                  if (!_ready) ...[
                    const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: _installing ? null : widget.onContinue,
                      child: Text(t.notNow),
                    ),
                  ],
                ],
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
    return Scaffold(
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
                        style: const TextStyle(color: KiviloColors.red),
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
    );
  }
}
