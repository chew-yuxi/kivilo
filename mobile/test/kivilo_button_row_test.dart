import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

void main() {
  Widget wrap(
    Widget child, {
    double width = 360,
    double textScale = 1.0,
    ThemeData? theme,
  }) => MaterialApp(
    theme: theme ?? buildKiviloTheme(),
    home: MediaQuery(
      data: MediaQueryData(
        size: Size(width, 800),
        textScaler: TextScaler.linear(textScale),
      ),
      child: Scaffold(
        body: Center(
          child: SizedBox(width: width, child: child),
        ),
      ),
    ),
  );

  testWidgets(
    'KiviloButtonRow gives sibling buttons equal width and equal height at 360px when labels fit',
    (tester) async {
      await tester.pumpWidget(
        wrap(
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: KiviloButtonRow(
              spacing: 12,
              children: [
                OutlinedButton(
                  onPressed: () {},
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: () {},
                  child: const Text('Delete'),
                ),
              ],
            ),
          ),
        ),
      );

      final cancelRect = tester.getRect(find.byType(OutlinedButton));
      final deleteRect = tester.getRect(find.byType(FilledButton));

      expect(cancelRect.width, closeTo(deleteRect.width, 0.5));
      expect(cancelRect.height, closeTo(deleteRect.height, 0.5));
      expect(cancelRect.top, closeTo(deleteRect.top, 0.5));
      expect(deleteRect.left - cancelRect.right, closeTo(12, 0.5));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'KiviloDrawer renders short 2-action pairs side by side and auto-stacks long dynamic credit CTAs full-width primary-first',
    (tester) async {
      await tester.pumpWidget(
        wrap(
          KiviloDrawer(
            title: const Text('Discard draft?'),
            content: const Text('Unsaved photos and notes will be removed.'),
            actions: [
              TextButton(
                onPressed: () {},
                child: const Text('Cancel'),
              ),
              FilledButton(
                style: kiviloDangerFilled,
                onPressed: () {},
                child: const Text('Discard'),
              ),
            ],
          ),
          width: 360,
        ),
      );

      var cancelRect = tester.getRect(find.byType(TextButton));
      var primaryRect = tester.getRect(find.byType(FilledButton));

      expect(cancelRect.width, closeTo(primaryRect.width, 0.5));
      expect(cancelRect.height, closeTo(primaryRect.height, 0.5));
      expect(cancelRect.top, closeTo(primaryRect.top, 0.5));
      expect(primaryRect.left - cancelRect.right, closeTo(10, 0.5));
      expect(tester.takeException(), isNull);

      await tester.pumpWidget(
        wrap(
          KiviloDrawer(
            title: const Text('Stage room'),
            content: const Text('Choose style and quality.'),
            actions: [
              TextButton(
                onPressed: () {},
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () {},
                child: const Text('Regenerate (+1 credit)'),
              ),
            ],
          ),
          width: 360,
        ),
      );

      cancelRect = tester.getRect(find.byType(TextButton));
      primaryRect = tester.getRect(find.byType(FilledButton));

      expect(primaryRect.width, closeTo(320, 0.5));
      expect(cancelRect.width, closeTo(320, 0.5));
      expect(cancelRect.top - primaryRect.bottom, closeTo(10, 0.5));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'KiviloDrawer renders 1 action full-width and 3 actions with equal-width 2-up trailing row at 360px',
    (tester) async {
      await tester.pumpWidget(
        wrap(
          KiviloDrawer(
            title: const Text('Locked action'),
            content: const Text('Only owners can do this.'),
            actions: [
              FilledButton(onPressed: () {}, child: const Text('OK')),
            ],
          ),
          width: 360,
        ),
      );

      final okRect = tester.getRect(find.byType(FilledButton));
      expect(okRect.width, closeTo(320, 0.5));

      await tester.pumpWidget(
        wrap(
          KiviloDrawer(
            title: const Text('Choose action'),
            content: const Text('Pick what to do next.'),
            actions: [
              TextButton(onPressed: () {}, child: const Text('Cancel')),
              OutlinedButton(
                onPressed: () {},
                child: const Text('Draft'),
              ),
              FilledButton(
                onPressed: () {},
                child: const Text('Send'),
              ),
            ],
          ),
          width: 360,
        ),
      );

      final cancelRect = tester.getRect(find.byType(TextButton));
      final saveRect = tester.getRect(find.byType(OutlinedButton));
      final sendRect = tester.getRect(find.byType(FilledButton));

      expect(saveRect.width, closeTo(sendRect.width, 0.5));
      expect(saveRect.height, closeTo(sendRect.height, 0.5));
      expect(saveRect.top, closeTo(sendRect.top, 0.5));
      expect(cancelRect.width, closeTo(320, 0.5));
      expect(cancelRect.top, greaterThan(saveRect.bottom));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'KiviloButtonRow stacks full-width below stackBelowWidth or above text scale',
    (tester) async {
      await tester.pumpWidget(
        wrap(
          KiviloButtonRow(
            spacing: 10,
            stackBelowWidth: 320,
            children: [
              OutlinedButton(onPressed: () {}, child: const Text('Left')),
              FilledButton(onPressed: () {}, child: const Text('Right')),
            ],
          ),
          width: 300,
        ),
      );

      var leftRect = tester.getRect(find.byType(OutlinedButton));
      var rightRect = tester.getRect(find.byType(FilledButton));
      expect(leftRect.width, closeTo(300, 0.5));
      expect(rightRect.width, closeTo(300, 0.5));
      expect(rightRect.top - leftRect.bottom, closeTo(10, 0.5));

      await tester.pumpWidget(
        wrap(
          KiviloButtonRow(
            spacing: 10,
            children: [
              OutlinedButton(onPressed: () {}, child: const Text('Left')),
              FilledButton(onPressed: () {}, child: const Text('Right')),
            ],
          ),
          width: 360,
          textScale: 1.5,
        ),
      );

      leftRect = tester.getRect(find.byType(OutlinedButton));
      rightRect = tester.getRect(find.byType(FilledButton));
      expect(leftRect.width, closeTo(360, 0.5));
      expect(rightRect.width, closeTo(360, 0.5));
      expect(rightRect.top - leftRect.bottom, closeTo(10, 0.5));
    },
  );
}
