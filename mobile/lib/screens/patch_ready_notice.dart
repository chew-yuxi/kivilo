import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../services/patch_update.dart';
import '../ui/kivilo_components.dart';

/// Stages patches wherever the agent is working. Only Home renders the result.
class PatchDownloads extends StatefulWidget {
  const PatchDownloads({
    super.key,
    required this.updater,
    this.visible = true,
    required this.child,
  });

  final PatchUpdate updater;
  final bool visible;
  final Widget child;

  @override
  State<PatchDownloads> createState() => _PatchDownloadsState();
}

class _PatchDownloadsState extends State<PatchDownloads>
    with WidgetsBindingObserver {
  bool _checking = false;
  bool _ready = false;
  bool _dismissed = false;
  bool _foreground = true;
  Timer? _cooldown;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final state = WidgetsBinding.instance.lifecycleState;
    _foreground = state == null || state == AppLifecycleState.resumed;
    _check();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final foreground = state == AppLifecycleState.resumed;
    if (foreground == _foreground) return;
    setState(() => _foreground = foreground);
    if (foreground) _check();
  }

  Future<void> _check() async {
    if (!_foreground || _checking || _cooldown != null) return;
    _checking = true;
    try {
      final ready = await widget.updater.prepare();
      if (!mounted) return;
      // Home can be revisited many times during one inspection.
      _cooldown = Timer(const Duration(minutes: 30), () => _cooldown = null);
      if (ready != _ready) {
        setState(() {
          _ready = ready;
          _dismissed = false;
        });
      }
    } catch (error) {
      // Offline work continues. A return to Home or the foreground can retry.
      debugPrint('Shorebird patch check: ${error.runtimeType}');
    } finally {
      _checking = false;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _cooldown?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _PatchScope(
    check: _check,
    updater: widget.updater,
    dismiss: _ready && !_dismissed && _foreground && widget.visible
        ? _dismiss
        : null,
    child: widget.child,
  );

  void _dismiss() => setState(() => _dismissed = true);
}

class _PatchScope extends InheritedWidget {
  const _PatchScope({
    required this.check,
    required this.updater,
    required this.dismiss,
    required super.child,
  });

  final PatchUpdate updater;
  final VoidCallback check;
  final VoidCallback? dismiss;

  @override
  bool updateShouldNotify(_PatchScope oldWidget) =>
      oldWidget.dismiss != dismiss;
}

/// Mounted only on the active Home tab. Routes such as the camera or an open
/// sheet suppress the notice, even if the download completes behind them.
class HomePatchNotice extends StatefulWidget {
  const HomePatchNotice({super.key});

  @override
  State<HomePatchNotice> createState() => _HomePatchNoticeState();
}

class _HomePatchNoticeState extends State<HomePatchNotice> {
  bool _current = false;
  bool _closing = false;
  bool _manual = false;

  bool _canClose() =>
      mounted &&
      ModalRoute.of(context)?.isCurrent == true &&
      WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
      context.getInheritedWidgetOfExactType<_PatchScope>()?.dismiss != null;

  Future<void> _close(PatchUpdate updater) async {
    if (_closing || !_canClose()) return;
    setState(() => _closing = true);
    var closed = false;
    try {
      closed = await updater.closeWithNotification(_canClose);
    } catch (error) {
      debugPrint('Reopen notification: ${error.runtimeType}');
    } finally {
      if (mounted) {
        setState(() {
          _closing = false;
          _manual = !closed;
        });
      }
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final current = ModalRoute.isCurrentOf(context) == true;
    if (current && !_current) {
      context.getInheritedWidgetOfExactType<_PatchScope>()?.check();
    }
    _current = current;
  }

  @override
  Widget build(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<_PatchScope>();
    final dismiss = scope?.dismiss;
    if (!_current || dismiss == null) return const SizedBox.shrink();

    final android = defaultTargetPlatform == TargetPlatform.android;
    final offerClose = android && !_manual;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Semantics(
        liveRegion: true,
        child: KiviloNotice(
          tone: KiviloTone.info,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      offerClose ? 'Update ready. Close Kivilo, then tap the notification to reopen it.' : 'Update ready. Open your recent apps, swipe Kivilo away, then tap its icon to reopen.',
                    ),
                  ),
                  IconButton(
                    tooltip: MaterialLocalizations.of(
                      context,
                    ).closeButtonTooltip,
                    onPressed: dismiss,
                    icon: const Icon(Icons.close, size: 20),
                  ),
                ],
              ),
              if (offerClose)
                TextButton(
                  onPressed: _closing ? null : () => _close(scope!.updater),
                  child: const Text('Close and update'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
