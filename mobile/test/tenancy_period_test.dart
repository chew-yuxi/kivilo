import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/ui/tenancy_period.dart';

void main() {
  test('year-long terms include the start day and handle leap years', () {
    expect(tenancyEndDate(DateTime(2026, 11, 19), 2), DateTime(2028, 11, 18));
    expect(tenancyEndDate(DateTime(2028, 2, 29), 1), DateTime(2029, 2, 28));
    expect(tenancyEndDate(DateTime(2027, 3, 1), 1), DateTime(2028, 2, 29));
    expect(
      matchingTenancyYears(DateTime(2026, 11, 19), DateTime(2028, 11, 18)),
      2,
    );
    expect(
      matchingTenancyYears(DateTime(2026, 11, 19), DateTime(2028, 11, 19)),
      0,
    );
  });

  testWidgets(
    'new check-in recalculates a selected term and keeps a custom end date',
    (tester) async {
      await tester.pumpWidget(const MaterialApp(home: NewInspectionScreen()));
      final start = find.text('Starts (required)');
      await tester.scrollUntilVisible(
        start,
        300,
        scrollable: find.byType(Scrollable).first,
      );

      Future<void> pick(Finder field, DateTime value) async {
        await tester.ensureVisible(field);
        await tester.tap(field);
        await tester.pumpAndSettle();
        final dialog = find.byType(DatePickerDialog);
        expect(dialog, findsOneWidget);
        Navigator.of(tester.element(dialog)).pop(value);
        await tester.pumpAndSettle();
      }

      await pick(start, DateTime(2026, 11, 19));
      expect(find.text('2028-11-18'), findsOneWidget);
      await tester.ensureVisible(find.text('2 years'));
      await tester.tap(find.text('2 years'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('1 year'));
      await tester.pumpAndSettle();
      expect(find.text('2027-11-18'), findsOneWidget);
      await pick(find.text('Ends (required)'), DateTime(2027, 5, 31));
      await pick(start, DateTime(2026, 12, 1));
      expect(find.text('2027-05-31'), findsOneWidget);
      expect(find.text('Custom dates'), findsOneWidget);
    },
  );
}
