import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../ui/kivilo_icons.dart';
import '../ui/kivilo_theme.dart';

/// First-launch Dark / Light chooser with live interactive theme preview cards.
class AppearanceOnboardingScreen extends StatefulWidget {
  const AppearanceOnboardingScreen({super.key, this.onContinue});

  final Future<void> Function(ThemeMode mode)? onContinue;

  @override
  State<AppearanceOnboardingScreen> createState() =>
      _AppearanceOnboardingScreenState();
}

class _AppearanceOnboardingScreenState
    extends State<AppearanceOnboardingScreen> {
  ThemeMode _selected = AppAppearance.choice.value == ThemeMode.light
      ? ThemeMode.light
      : ThemeMode.dark;
  bool _saving = false;

  void _pick(ThemeMode mode) {
    if (_selected == mode) return;
    HapticFeedback.selectionClick();
    setState(() => _selected = mode);
    AppAppearance.preview(mode);
  }

  Future<void> _submit() async {
    if (_saving) return;
    HapticFeedback.lightImpact();
    setState(() => _saving = true);
    try {
      await (widget.onContinue ?? AppAppearance.select)(_selected);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final kivilo = context.kivilo;
    final text = Theme.of(context).textTheme;
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return Scaffold(
      backgroundColor: kivilo.canvas,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: (constraints.maxHeight - 44).clamp(
                  0,
                  double.infinity,
                ),
              ),
              child: IntrinsicHeight(
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 460),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Spacer(),
                        const Center(child: KiviloOpenDoorMark(size: 54)),
                        const SizedBox(height: 22),
                        Text(
                          'Choose your look',
                          textAlign: TextAlign.center,
                          style: text.headlineLarge?.copyWith(
                            color: kivilo.ink,
                            fontSize: 28,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.6,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'You can switch anytime in Settings.',
                          textAlign: TextAlign.center,
                          style: text.bodyMedium?.copyWith(
                            color: kivilo.inkSecondary,
                            fontSize: 15.5,
                          ),
                        ),
                        const SizedBox(height: 28),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: _ModePreviewCard(
                                label: 'Dark',
                                palette: KiviloPalette.dark,
                                selected: _selected == ThemeMode.dark,
                                reduceMotion: reduceMotion,
                                onTap: () => _pick(ThemeMode.dark),
                              ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: _ModePreviewCard(
                                label: 'Light',
                                palette: KiviloPalette.light,
                                selected: _selected == ThemeMode.light,
                                reduceMotion: reduceMotion,
                                onTap: () => _pick(ThemeMode.light),
                              ),
                            ),
                          ],
                        ),
                        const Spacer(flex: 2),
                        const SizedBox(height: 28),
                        FilledButton(
                          onPressed: _saving ? null : _submit,
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(56),
                            textStyle: (text.labelLarge ?? const TextStyle())
                                .copyWith(
                                  fontSize: 16.5,
                                  fontWeight: FontWeight.w600,
                                  letterSpacing: -0.1,
                                ),
                          ),
                          child: const Text('Continue'),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _ModePreviewCard extends StatelessWidget {
  const _ModePreviewCard({
    required this.label,
    required this.palette,
    required this.selected,
    required this.reduceMotion,
    required this.onTap,
  });

  final String label;
  final KiviloPalette palette;
  final bool selected;
  final bool reduceMotion;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final host = context.kivilo;
    final duration = reduceMotion
        ? Duration.zero
        : const Duration(milliseconds: 180);
    return Semantics(
      button: true,
      selected: selected,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        behavior: HitTestBehavior.opaque,
        child: AnimatedScale(
          scale: selected ? 1.0 : 0.97,
          duration: duration,
          curve: Curves.easeOutCubic,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedContainer(
                duration: duration,
                curve: Curves.easeOutCubic,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: palette.canvas,
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(
                    color: selected ? host.accent : host.hairline,
                    width: selected ? 2.5 : 1,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 16,
                          height: 16,
                          decoration: BoxDecoration(
                            color: palette.surfaceRaised,
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 5),
                        Container(
                          width: 38,
                          height: 15,
                          decoration: BoxDecoration(
                            color: palette.pillActiveBg,
                            borderRadius: BorderRadius.circular(999),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Container(
                          width: 28,
                          height: 15,
                          decoration: BoxDecoration(
                            color: palette.pillIdleBg,
                            borderRadius: BorderRadius.circular(999),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    _MiniPropertyRow(palette: palette, wide: true),
                    const SizedBox(height: 8),
                    _MiniPropertyRow(palette: palette, wide: false),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Expanded(
                          child: Container(
                            height: 22,
                            decoration: BoxDecoration(
                              color: palette.surface,
                              borderRadius: BorderRadius.circular(999),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Container(
                          width: 22,
                          height: 22,
                          decoration: BoxDecoration(
                            color: palette.ctaBg,
                            shape: BoxShape.circle,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  AnimatedContainer(
                    duration: duration,
                    width: 18,
                    height: 18,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: selected ? host.accent : host.inkSubtle,
                        width: 2,
                      ),
                    ),
                    alignment: Alignment.center,
                    child: AnimatedContainer(
                      duration: duration,
                      width: selected ? 9 : 0,
                      height: selected ? 9 : 0,
                      decoration: BoxDecoration(
                        color: host.accent,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    label,
                    style: TextStyle(
                      color: selected ? host.ink : host.inkSecondary,
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                      letterSpacing: -0.2,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MiniPropertyRow extends StatelessWidget {
  const _MiniPropertyRow({required this.palette, required this.wide});

  final KiviloPalette palette;
  final bool wide;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(8),
    decoration: BoxDecoration(
      color: palette.surface,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Row(
      children: [
        Container(
          width: 22,
          height: 22,
          decoration: BoxDecoration(
            color: palette.surfaceRaised,
            borderRadius: BorderRadius.circular(7),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              FractionallySizedBox(
                widthFactor: wide ? 0.85 : 0.65,
                child: Container(
                  height: 7,
                  decoration: BoxDecoration(
                    color: palette.ink.withValues(alpha: 0.85),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 4),
              FractionallySizedBox(
                widthFactor: wide ? 0.52 : 0.44,
                child: Container(
                  height: 6,
                  decoration: BoxDecoration(
                    color: palette.accent.withValues(alpha: 0.85),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
