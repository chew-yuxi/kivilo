import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../services/patch_update.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';
import 'patch_ready_notice.dart';

/// Store offers cover the app while its capture queue continues draining.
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

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkStore();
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
    final url = await widget.check();
    if (mounted) setState(() => _storeUrl = url);
  }

  @override
  Widget build(BuildContext context) {
    final storeUrl = _storeUrl;
    final optionalUrl = _optionalUrl;
    final blocked = storeUrl != null || optionalUrl != null;
    return Stack(
      fit: StackFit.expand,
      children: [
        Offstage(
          offstage: blocked,
          child: PatchDownloads(
            updater: widget.patchUpdate,
            visible: !blocked,
            child: widget.child,
          ),
        ),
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
      ],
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
