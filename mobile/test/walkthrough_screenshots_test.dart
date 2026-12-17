import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/screens/room_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

const _stage = String.fromEnvironment('RENDER_STAGE');

ThemeData _screenshotTheme() {
  final base = buildKiviloTheme();
  return base.copyWith(
    textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
    primaryTextTheme: base.primaryTextTheme.apply(fontFamily: 'Roboto'),
    appBarTheme: base.appBarTheme.copyWith(
      titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(fontFamily: 'Roboto'),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: base.filledButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          (base.filledButtonTheme.style?.textStyle?.resolve({}) ?? const TextStyle()).copyWith(fontFamily: 'Roboto'),
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: base.outlinedButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          (base.outlinedButtonTheme.style?.textStyle?.resolve({}) ?? const TextStyle()).copyWith(fontFamily: 'Roboto'),
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: base.textButtonTheme.style?.copyWith(
        textStyle: WidgetStatePropertyAll(
          (base.textButtonTheme.style?.textStyle?.resolve({}) ?? const TextStyle()).copyWith(fontFamily: 'Roboto'),
        ),
      ),
    ),
    chipTheme: base.chipTheme.copyWith(
      labelStyle: (base.chipTheme.labelStyle ?? const TextStyle()).copyWith(fontFamily: 'Roboto'),
    ),
  );
}

Future<void> _loadFonts() async {
  final fontDir = Directory('/Users/liguro/flutter/bin/cache/artifacts/material_fonts');
  if (!fontDir.existsSync()) return;

  final roboto = FontLoader('Roboto');
  for (final name in [
    'Roboto-Regular.ttf',
    'Roboto-Medium.ttf',
    'Roboto-Bold.ttf',
    'Roboto-Light.ttf',
  ]) {
    final file = File('${fontDir.path}/$name');
    if (file.existsSync()) {
      final bytes = await file.readAsBytes();
      roboto.addFont(Future.value(ByteData.sublistView(bytes)));
    }
  }
  await roboto.load();

  final iconsFile = File('${fontDir.path}/MaterialIcons-Regular.otf');
  if (iconsFile.existsSync()) {
    final icons = FontLoader('MaterialIcons');
    final bytes = await iconsFile.readAsBytes();
    icons.addFont(Future.value(ByteData.sublistView(bytes)));
    await icons.load();
  }
}

class _ScreenshotApi extends Api {
  _ScreenshotApi({required this.detail}) : super(attachAuth: false, cache: ReadCache());

  final RoomDetail detail;

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async {
    if (readingSavedCopy) throw StateError('empty cache');
    return detail;
  }

  @override
  Future<List<AddressMatch>> searchAddresses(
    String query, {
    String country = 'SG',
  }) async => const [
    AddressMatch(
      line1: '18 Nassim Road',
      postalCode: '258394',
      building: null,
      suggestedPropertyType: 'LANDED',
      suggestedSubType: 'GCB',
      suggestionReason: 'Good Class Bungalow area (Nassim Road)',
    ),
  ];
}

class _MemoryCache extends ReadCache {
  @override
  Future<Object?> read(String key) async => null;
  @override
  Future<bool> write(String key, Object? value) async => true;
}

Future<void> _capture(
  WidgetTester tester,
  GlobalKey boundaryKey,
  String filename,
) async {
  await tester.runAsync(() async {
    final boundary =
        boundaryKey.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 2);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    final outDir = Directory('../build/walkthrough-screens');
    outDir.createSync(recursive: true);
    final file = File('${outDir.path}/$filename');
    await file.writeAsBytes(data!.buffer.asUint8List());
  });
}

void main() {
  if (_stage.isEmpty) {
    test('screenshot render helper skips unless RENDER_STAGE is set', () {
      expect(_stage, isEmpty);
    });
    return;
  }

  setUpAll(() async {
    await _loadFonts();
  });

  testWidgets('render New check-in screen ($_stage)', (tester) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688); // 390 x 844 logical
    addTearDown(tester.view.reset);

    final key = GlobalKey();
    final api = _ScreenshotApi(
      detail: const RoomDetail(
        id: 'room-1',
        name: 'Living room',
        status: 'PENDING',
        items: [],
        captures: [],
      ),
    );
    await tester.pumpWidget(
      RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _screenshotTheme(),
          home: NewInspectionScreen(api: api, cache: _MemoryCache()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Scroll to show address lookup + property type cleanly
    await tester.scrollUntilVisible(
      find.text('Find the address (optional)'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    await _capture(tester, key, 'new-check-in-property-$_stage.png');

    // Scroll to Rooms section
    await tester.scrollUntilVisible(
      find.text('Rooms'),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.drag(find.byType(Scrollable).first, const Offset(0, -180));
    await tester.pumpAndSettle();
    await _capture(tester, key, 'new-check-in-rooms-$_stage.png');

    if (_stage == 'after') {
      final search = find.widgetWithText(
        TextField,
        'Find the address (optional)',
      );
      await tester.scrollUntilVisible(
        search,
        -250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(search, '18 nassim');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
      await tester.tap(find.text('18 Nassim Road'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.text('Property type (required)'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await _capture(tester, key, 'new-check-in-gcb-after.png');

      await tester.scrollUntilVisible(
        find.text('Levels'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await _capture(tester, key, 'new-check-in-gcb-rooms-after.png');
    }
  });

  testWidgets('render Room check-in screen ($_stage)', (tester) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688); // 390 x 844 logical
    addTearDown(tester.view.reset);

    final key = GlobalKey();
    final api = _ScreenshotApi(
      detail: const RoomDetail(
        id: 'room-living',
        name: 'Living room',
        status: 'CAPTURING',
        items: [
          InventoryItem(
            id: 'i1',
            name: 'Walls',
            category: 'SURFACE',
            condition: 'GOOD',
            quantity: 1,
          ),
          InventoryItem(
            id: 'i2',
            name: 'Floor',
            category: 'SURFACE',
            condition: 'GOOD',
            quantity: 1,
          ),
          InventoryItem(
            id: 'i3',
            name: 'Lights and switches',
            category: 'FIXTURE',
            condition: 'GOOD',
            quantity: 1,
          ),
          InventoryItem(
            id: 'i4',
            name: 'Sofa',
            category: 'FURNITURE',
            condition: 'GOOD',
            quantity: 1,
          ),
        ],
        captures: [],
      ),
    );
    await tester.pumpWidget(
      RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _screenshotTheme(),
          home: RoomScreen(
            inspectionId: 'insp-1',
            roomId: 'room-living',
            editable: true,
            property: '18 Nassim Road',
            inspectionKind: 'CHECK_IN',
            api: api,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(tester, key, 'room-check-in-$_stage.png');
  });

  testWidgets('render Room check-out screen ($_stage)', (tester) async {
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(780, 1688); // 390 x 844 logical
    addTearDown(tester.view.reset);

    final key = GlobalKey();
    final api = _ScreenshotApi(
      detail: const RoomDetail(
        id: 'room-kitchen',
        name: 'Kitchen',
        status: 'REVIEW',
        items: [
          InventoryItem(
            id: 'i1',
            name: 'Fridge',
            category: 'APPLIANCE',
            condition: 'FAIR',
            quantity: 1,
            identifier: 'LG-GR-B257',
            notes: 'Small dent on lower door',
            baselineKey: 'item:fridge-in',
          ),
          InventoryItem(
            id: 'i2',
            name: 'Hob',
            category: 'APPLIANCE',
            condition: 'GOOD',
            quantity: 1,
            baselineKey: 'item:hob-in',
          ),
          InventoryItem(
            id: 'i3',
            name: 'Sink and tap',
            category: 'FIXTURE',
            condition: 'GOOD',
            quantity: 1,
            baselineKey: 'item:sink-in',
          ),
        ],
        captures: [],
        checkIn: CheckInReference(
          baselineId: 'check-in-1',
          conductedAt: '2025-11-10T03:00:00.000Z',
          lines: [
            CheckInLine(
              key: 'item:fridge-in',
              name: 'Fridge',
              condition: 'GOOD',
              quantity: 1,
              identifier: 'LG-GR-B257',
            ),
            CheckInLine(
              key: 'item:hob-in',
              name: 'Hob',
              condition: 'GOOD',
              quantity: 1,
            ),
            CheckInLine(
              key: 'item:sink-in',
              name: 'Sink and tap',
              condition: 'GOOD',
              quantity: 1,
            ),
          ],
          photos: [],
        ),
      ),
    );
    await tester.pumpWidget(
      RepaintBoundary(
        key: key,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: _screenshotTheme(),
          home: RoomScreen(
            inspectionId: 'insp-2',
            roomId: 'room-kitchen',
            editable: true,
            property: '23 Marina Way #18-02',
            inspectionKind: 'CHECK_OUT',
            api: api,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await _capture(tester, key, 'room-check-out-$_stage.png');
    if (_stage == 'after') {
      await tester.tap(find.text('Skip to items'));
      await tester.pumpAndSettle();
      await _capture(tester, key, 'room-check-out-step3-after.png');
    }
  });
}
