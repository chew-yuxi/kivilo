import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/screens/photo_mark_screen.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _TestPhoto extends ImageProvider<_TestPhoto> {
  final _frame = Completer<ImageInfo>();

  @override
  Future<_TestPhoto> obtainKey(ImageConfiguration configuration) async => this;

  @override
  ImageStreamCompleter loadImage(
    _TestPhoto key,
    ImageDecoderCallback decode,
  ) => OneFrameImageStreamCompleter(_frame.future);

  void complete(ui.Image image) => _frame.complete(ImageInfo(image: image));
}

void main() {
  test('calculateCaliperLengthCm accounts for non-square aspect ratio', () {
    // Image is 800x400 (2:1).
    // Reference horizontal span 0.1..0.3 = 0.2 * 800 = 160 px = 8.56 cm.
    // Target vertical span 0.2..0.6 = 0.4 * 400 = 160 px => exact 8.56 cm.
    final sameLength = calculateCaliperLengthCm(
      refStart: const Offset(0.1, 0.5),
      refEnd: const Offset(0.3, 0.5),
      targetStart: const Offset(0.5, 0.2),
      targetEnd: const Offset(0.5, 0.6),
      imageWidth: 800,
      imageHeight: 400,
      referenceCm: CaliperReference.creditCard.lengthCm,
    );
    expect(sameLength, closeTo(8.56, 0.01));

    // SG $1 coin (2.47 cm): target half the pixel length => 1.235 cm.
    final halfCoin = calculateCaliperLengthCm(
      refStart: const Offset(0.1, 0.5),
      refEnd: const Offset(0.2, 0.5),
      targetStart: const Offset(0.5, 0.5),
      targetEnd: const Offset(0.55, 0.5),
      imageWidth: 1000,
      imageHeight: 1000,
      referenceCm: CaliperReference.sgDollarCoin.lengthCm,
    );
    expect(halfCoin, closeTo(1.235, 0.01));
  });

  test('formatCaliperLength formats mm below 1 cm and cm from 1 cm upward', () {
    expect(formatCaliperLength(0.42), '4 mm');
    expect(formatCaliperLength(0.05), '1 mm');
    expect(formatCaliperLength(1.0), '1.0 cm');
    expect(formatCaliperLength(4.24), '4.2 cm');
  });

  test('applyQuickSizeToNote stamps and replaces quick size prefixes cleanly', () {
    expect(applyQuickSizeToNote('', '1-5 cm'), '1-5 cm');
    expect(
      applyQuickSizeToNote('Scratch on door', '1-5 cm'),
      '1-5 cm: Scratch on door',
    );
    expect(
      applyQuickSizeToNote('1-5 cm: Scratch on door', '5-15 cm'),
      '5-15 cm: Scratch on door',
    );
    // Legacy middle-dot notes are still recognized when replacing a size prefix.
    expect(
      applyQuickSizeToNote('1-5 cm · Scratch on door', '5-15 cm'),
      '5-15 cm: Scratch on door',
    );
  });

  testWidgets(
    'Measure caliper mode calibrates reference object and saves labelled freehand mark',
    (tester) async {
      final image = _TestPhoto();
      PhotoMarksResult? saved;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () async {
                  saved = await Navigator.push<PhotoMarksResult>(
                    context,
                    MaterialPageRoute(
                      builder: (_) => PhotoMarkScreen(image: image),
                    ),
                  );
                },
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pump();
      final recorder = ui.PictureRecorder();
      ui.Canvas(recorder);
      image.complete(await recorder.endRecording().toImage(600, 600));
      await tester.pumpAndSettle();

      // Switch to Measure tool
      await tester.tap(find.text('Measure'));
      await tester.pumpAndSettle();
      expect(find.text('Card, 8.56 cm'), findsOneWidget);
      expect(find.text('SG \$1 coin, 2.47 cm'), findsOneWidget);
      expect(find.text('< 1 cm'), findsOneWidget);
      expect(find.text('1-5 cm'), findsOneWidget);

      final canvas = find.byWidgetPredicate(
        (widget) => widget is GestureDetector && widget.onPanStart != null,
      );
      final rect = tester.getRect(canvas);

      // Step 1: Drag reference across 100 px (representing 8.56 cm card)
      await tester.dragFrom(
        rect.center + const Offset(-120, 0),
        const Offset(100, 0),
      );
      await tester.pumpAndSettle();

      expect(find.text('Reset ref'), findsOneWidget);

      // Step 2: Drag across a 50 px scratch => ~4.3 cm
      await tester.dragFrom(
        rect.center + const Offset(20, 0),
        const Offset(50, 0),
      );
      await tester.pumpAndSettle();

      // Mark drawer opens with calculated length prefilled
      expect(find.text('Add a note to mark 1'), findsOneWidget);
      await tester.tap(find.text('Save mark'));
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();

      final mark = (saved!.annotations!['marks'] as List).single as Map;
      expect(mark['shape'], 'freehand');
      expect((mark['points'] as List).length, 2);
      expect(mark['measureLabel'], matches(RegExp(r'^\d+(\.\d)? (cm|mm)$')));
      expect(mark['note'], mark['measureLabel']);
    },
  );
}
