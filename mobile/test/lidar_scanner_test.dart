import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/services/lidar_scanner.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('app.kivilo/room_plan');

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test('returns false cleanly on non-iOS platforms without calling channel', () async {
    var called = false;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          called = true;
          return true;
        });

    const scanner = LidarScanner(platformIsIos: false);
    expect(await scanner.isSupported(), isFalse);
    expect(await scanner.scanRoom(), isNull);
    expect(called, isFalse);
  });

  test('returns false cleanly when iOS plugin is missing or throws PlatformException', () async {
    const scanner = LidarScanner(platformIsIos: true);
    expect(await scanner.isSupported(), isFalse);

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          throw PlatformException(code: 'unavailable');
        });
    expect(await scanner.isSupported(), isFalse);
  });

  test('reports support and parses RoomPlan scan payload on LiDAR iPhones', () async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          if (call.method == 'isSupported') return true;
          if (call.method == 'scanRoom') {
            return {
              'imagePath': '/tmp/lidar-room.png',
              'width': 1400,
              'height': 1050,
              'areaSqm': 28.4,
              'label': 'Living room',
              'pins': [
                {'label': 'Living room', 'x': 0.5, 'y': 0.5},
              ],
            };
          }
          return null;
        });

    const scanner = LidarScanner(platformIsIos: true);
    expect(await scanner.isSupported(), isTrue);
    final result = await scanner.scanRoom();
    expect(result, isNotNull);
    expect(result!.imagePath, '/tmp/lidar-room.png');
    expect(result.width, 1400);
    expect(result.height, 1050);
    expect(result.areaSqm, 28.4);
    expect(result.label, 'Living room');
    expect(result.pins.single.label, 'Living room');
    expect(result.pins.single.x, 0.5);
  });
}
