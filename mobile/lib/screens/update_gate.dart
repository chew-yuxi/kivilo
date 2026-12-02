import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/patch_update.dart';
import '../ui/kivilo_components.dart';
import '../ui/kivilo_theme.dart';
import 'patch_ready_notice.dart';

/// The capture queue stays mounted behind a required store update.
class UpdateGate extends StatefulWidget {
  const UpdateGate({
    super.key,
    required this.check,
    required this.patchUpdate,
    required this.child,
  });

  final Future<String?> Function() check;
  final PatchUpdate patchUpdate;
  final Widget child;

  @override
  State<UpdateGate> createState() => _UpdateGateState();
}

class _UpdateGateState extends State<UpdateGate> {
  String? _storeUrl;

  @override
  void initState() {
    super.initState();
    _check();
  }

  Future<void> _check() async {
    final url = await widget.check();
    if (mounted) setState(() => _storeUrl = url);
  }

  @override
  Widget build(BuildContext context) {
    final storeUrl = _storeUrl;
    return Stack(
      fit: StackFit.expand,
      children: [
        Offstage(
          offstage: storeUrl != null,
          child: PatchDownloads(
            updater: widget.patchUpdate,
            visible: storeUrl == null,
            child: widget.child,
          ),
        ),
        if (storeUrl != null) _UpdateRequired(storeUrl: storeUrl),
      ],
    );
  }
}

class _UpdateRequired extends StatefulWidget {
  const _UpdateRequired({required this.storeUrl});

  final String storeUrl;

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
        setState(
          () => _error =
              'Could not open the store. Search for Kivilo in it instead.',
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = defaultTargetPlatform == TargetPlatform.iOS
        ? 'the App Store'
        : 'Google Play';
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
                    'Update Kivilo',
                    style: Theme.of(context).textTheme.headlineLarge,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'This version is no longer supported. Photos and videos already on '
                    'this phone are kept and finish uploading after the update.',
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
                    onPressed: _openStore,
                    child: Text('Open $store'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
