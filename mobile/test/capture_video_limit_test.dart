import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/screens/capture_screen.dart';

void main() {
  test('walkthrough video cap is 100 MB and 60 seconds', () {
    expect(maxWalkthroughVideoDuration, const Duration(seconds: 60));
    expect(maxWalkthroughVideoBytes, 100 * 1024 * 1024);
    expect(isWalkthroughVideoTooLarge(maxWalkthroughVideoBytes), isFalse);
    expect(isWalkthroughVideoTooLarge(maxWalkthroughVideoBytes + 1), isTrue);
  });
}
