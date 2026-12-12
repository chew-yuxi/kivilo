import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

void main() {
  test('handovers use legible brand pink actions in every enabled state', () {
    final style = buildKiviloTheme().filledButtonTheme.style!;
    expect(style.backgroundColor!.resolve({}), KiviloColors.actionPink);
    for (final states in <Set<WidgetState>>[
      {},
      {WidgetState.hovered},
      {WidgetState.focused},
      {WidgetState.pressed},
    ]) {
      final fill = Color.alphaBlend(
        style.overlayColor!.resolve(states) ?? Colors.transparent,
        style.backgroundColor!.resolve(states)!,
      );
      final ink = style.foregroundColor!.resolve(states)!;
      expect(ink, Colors.white);
      expect(
        (ink.computeLuminance() + 0.05) / (fill.computeLuminance() + 0.05),
        greaterThanOrEqualTo(4.5),
        reason: states.toString(),
      );
    }
    expect(style.minimumSize!.resolve({})!.height, greaterThanOrEqualTo(50));
    expect(
      style.backgroundColor!.resolve({WidgetState.disabled}),
      KiviloColors.disabled,
    );
  });

  test('light palette accent achieves >= 4.5:1 WCAG contrast on light surfaces', () {
    const light = KiviloPalette.light;
    double contrast(Color fg, Color bg) {
      final f = fg.computeLuminance();
      final b = bg.computeLuminance();
      final hi = f > b ? f : b;
      final lo = f > b ? b : f;
      return (hi + 0.05) / (lo + 0.05);
    }

    expect(contrast(light.accent, light.canvas), greaterThanOrEqualTo(4.5));
    expect(contrast(light.accent, light.surface), greaterThanOrEqualTo(4.5));
    expect(contrast(light.accent, light.roseBlush), greaterThanOrEqualTo(4.5));
    expect(
      contrast(light.inkSecondary, const Color(0xFFEFEFF3)),
      greaterThanOrEqualTo(4.5),
    );
    expect(
      contrast(light.inkSecondary, light.roseBlush),
      greaterThanOrEqualTo(4.5),
    );
  });
}
