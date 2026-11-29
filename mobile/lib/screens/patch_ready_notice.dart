import 'dart:async';

import 'package:flutter/material.dart';

import '../services/patch_update.dart';
import '../ui/kivilo_components.dart';

/// Stages patches wherever the agent is working. Only Home renders the result.
class PatchDownloads extends StatefulWidget {
  const PatchDownloads({super.key, required this.updater, required this.child});

  final PatchUpdate updater;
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
    dismiss: _ready && !_dismissed && _foreground ? _dismiss : null,
    child: widget.child,
  );

  void _dismiss() => setState(() => _dismissed = true);
}

class _PatchScope extends InheritedWidget {
  const _PatchScope({
    required this.check,
    required this.dismiss,
    required super.child,
  });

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
    final dismiss = context
        .dependOnInheritedWidgetOfExactType<_PatchScope>()
        ?.dismiss;
    if (!_current || dismiss == null) return const SizedBox.shrink();

    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Semantics(
        liveRegion: true,
        child: KiviloNotice(
          tone: KiviloTone.info,
          child: Row(
            children: [
              Expanded(child: const Text('Update ready. It will apply next time you open Kivilo.')),
              IconButton(
                tooltip: MaterialLocalizations.of(context).closeButtonTooltip,
                onPressed: dismiss,
                icon: const Icon(Icons.close, size: 20),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
