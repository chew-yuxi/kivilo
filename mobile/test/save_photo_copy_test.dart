import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/ui/save_photo_copy.dart';

void main() {
  testWidgets(
    'copy runs on request, can retry denial, and sends the original bytes once',
    (tester) async {
      const channel = MethodChannel('gal');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      final writes = <Uint8List>[];
      var allowed = false;
      messenger.setMockMethodCallHandler(channel, (call) async {
        if (call.method == 'hasPermission' ||
            call.method == 'requestPermission') {
          return allowed;
        }
        if (call.method == 'putImageBytes') {
          if (!allowed) throw PlatformException(code: 'PERMISSION_DENIED');
          writes.add(call.arguments['bytes'] as Uint8List);
        }
        return null;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      final data = Uint8List.fromList([1, 2, 3]);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(body: SavePhotoCopy(bytes: () async => data)),
        ),
      );
      expect(writes, isEmpty);
      await tester.tap(find.text('Save to gallery'));
      await tester.pumpAndSettle();
      expect(writes, isEmpty);
      expect(find.textContaining('Allow Kivilo'), findsOneWidget);
      allowed = true;
      await tester.tap(find.text('Save to gallery'));
      await tester.pumpAndSettle();
      expect(writes.single, orderedEquals(data));
      expect(
        tester.widget<TextButton>(find.byType(TextButton)).onPressed,
        isNull,
      );
    },
  );
}
