import 'dart:io';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/screens/room_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/capture_queue.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/walkthrough_rooms.dart';

class _NoDraft extends ReadCache {
  @override
  Future<Object?> read(String key) async => null;
  @override
  Future<bool> write(String key, Object? value) async => true;
}

class _AddressApi extends Api {
  _AddressApi(this.results) : super(attachAuth: false);
  final List<AddressMatch> results;

  @override
  Future<List<AddressMatch>> searchAddresses(
    String query, {
    String country = 'SG',
  }) async => results;
}

class _WalkthroughRoomApi extends Api {
  _WalkthroughRoomApi(this.roomsById)
    : super(attachAuth: false, cache: ReadCache());

  final Map<String, RoomDetail> roomsById;
  final reviewed = <String>[];

  @override
  Future<RoomDetail> room(String inspectionId, String roomId) async {
    if (readingSavedCopy) throw StateError('empty cache');
    return roomsById[roomId]!;
  }

  @override
  Future<void> finishRoom(String inspectionId, String roomId) async {}

  @override
  Future<void> markRoomReviewed(
    String inspectionId,
    String roomId, {
    bool nothingToRecord = false,
  }) async {
    reviewed.add(roomId);
    final current = roomsById[roomId]!;
    roomsById[roomId] = RoomDetail(
      id: current.id,
      name: current.name,
      status: 'REVIEWED',
      items: current.items,
      captures: current.captures,
      checkIn: current.checkIn,
    );
  }
}

void main() {
  group('buildWalkthroughRooms', () {
    test('builds GCB rooms in walking order with level prefixes', () {
      final defaults = defaultsForProfile(WalkthroughProfile.gcb);
      final rooms = buildWalkthroughRooms(
        profile: WalkthroughProfile.gcb,
        bedrooms: defaults.bedrooms,
        bathrooms: defaults.bathrooms,
        levels: defaults.levels,
        spaces: defaults.spaces,
        custom: const ['Wine cellar'],
      );
      expect(rooms.first, 'Outside: Gate & car porch');
      expect(rooms, contains('Outside: Garden / patio'));
      expect(rooms, contains('Outside: Pool'));
      expect(rooms, contains('L1: Living room'));
      expect(rooms, contains('L1: Dry kitchen'));
      expect(rooms, contains('L1: Wet kitchen'));
      expect(rooms, contains('L1: Powder room'));
      expect(rooms, contains('L2: Master bedroom'));
      expect(rooms, contains('Attic: Roof terrace'));
      expect(rooms, contains('Keys, remotes & meters'));
      expect(rooms.last, 'Wine cellar');
    });

    test('builds HDB rooms with prefilled bedrooms and bathrooms', () {
      final defaults = defaultsForProfile(
        WalkthroughProfile.hdb,
        suggestedBedrooms: 3,
        suggestedBathrooms: 2,
      );
      final rooms = buildWalkthroughRooms(
        profile: WalkthroughProfile.hdb,
        bedrooms: defaults.bedrooms,
        bathrooms: defaults.bathrooms,
        levels: defaults.levels,
        spaces: defaults.spaces,
        custom: const [],
      );
      expect(rooms, [
        'Main door & gate',
        'Living & dining',
        'Kitchen',
        'Service yard',
        'Storeroom / bomb shelter',
        'Master bedroom',
        'Bedroom 2',
        'Bedroom 3',
        'Master bathroom',
        'Common bathroom',
        'Keys & meters',
      ]);
    });

    test('builds Commercial rooms without bedrooms or bathrooms', () {
      final defaults = defaultsForProfile(WalkthroughProfile.commercial);
      final rooms = buildWalkthroughRooms(
        profile: WalkthroughProfile.commercial,
        bedrooms: defaults.bedrooms,
        bathrooms: defaults.bathrooms,
        levels: defaults.levels,
        spaces: defaults.spaces,
        custom: const [],
      );
      expect(rooms, [
        'Main area / Reception',
        'Meeting room',
        'Pantry',
        'Washroom',
        'Keys & access',
      ]);
    });
  });

  group('NewInspectionScreen SG address auto-detection', () {
    testWidgets(
      'selecting a GCB address auto-selects GCB, shows hint, and allows 1-tap override',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(400, 900);
        addTearDown(tester.view.reset);

        final api = _AddressApi(const [
          AddressMatch(
            line1: '18 Nassim Road',
            postalCode: '258394',
            suggestedPropertyType: 'LANDED',
            suggestedSubType: 'GCB',
            suggestionReason: 'Good Class Bungalow area (Nassim Road)',
          ),
        ]);
        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: NewInspectionScreen(api: api, cache: _NoDraft()),
          ),
        );
        await tester.pumpAndSettle();

        final search = find.widgetWithText(
          TextField,
          'Find the address (optional)',
        );
        await tester.scrollUntilVisible(
          search,
          200,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.enterText(search, '18 nassim');
        await tester.pump(const Duration(milliseconds: 400));
        await tester.pumpAndSettle();

        await tester.tap(find.text('18 Nassim Road'));
        await tester.pumpAndSettle();

        expect(find.text('Good Class Bungalow (GCB)'), findsOneWidget);
        expect(
          find.text(
            'Guessed from address (Good Class Bungalow area (Nassim Road)), tap to change',
          ),
          findsOneWidget,
        );
        expect(find.text('Landed house'), findsOneWidget);

        // Scroll to Rooms section and confirm Levels chips + landed spaces appear.
        await tester.scrollUntilVisible(
          find.text('Levels'),
          250,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        expect(find.text('Basement'), findsOneWidget);
        expect(find.text('L1'), findsOneWidget);
        expect(find.text('L2'), findsOneWidget);
        expect(find.text('L3'), findsOneWidget);
        expect(find.text('Attic'), findsOneWidget);

        await tester.scrollUntilVisible(
          find.text('Outside: Gate & car porch'),
          250,
          scrollable: find.byType(Scrollable).first,
        );
        expect(find.text('Outside: Gate & car porch'), findsOneWidget);

        // 1-tap override back to Landed house clears the guessed hint.
        await tester.scrollUntilVisible(
          find.text('Landed house'),
          -250,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.tap(find.text('Landed house'));
        await tester.pumpAndSettle();
        expect(
          find.textContaining('Guessed from address'),
          findsNothing,
        );
      },
    );

    testWidgets('selecting an HDB address pre-fills rooms from flat-type hint', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(400, 900);
      addTearDown(tester.view.reset);

      final api = _AddressApi(const [
        AddressMatch(
          line1: '1 Saint George\'s Road',
          postalCode: '320001',
          suggestedPropertyType: 'HDB',
          suggestedSubType: 'HDB',
          suggestedBedrooms: 3,
          suggestedBathrooms: 2,
          suggestionReason: 'HDB block (4-room)',
        ),
      ]);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: NewInspectionScreen(api: api, cache: _NoDraft()),
        ),
      );
      await tester.pumpAndSettle();

      final search = find.widgetWithText(
        TextField,
        'Find the address (optional)',
      );
      await tester.scrollUntilVisible(
        search,
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.enterText(search, '320001');
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();

      await tester.tap(find.text("1 Saint George's Road"));
      await tester.pumpAndSettle();

      expect(
        find.text('Guessed from address (HDB block (4-room)), tap to change'),
        findsOneWidget,
      );
      await tester.scrollUntilVisible(
        find.text('Rooms pre-filled from HDB block details'),
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(
        find.text('Rooms pre-filled from HDB block details'),
        findsOneWidget,
      );
      await tester.scrollUntilVisible(
        find.text('Storeroom / bomb shelter').first,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Storeroom / bomb shelter'), findsWidgets);
    });
  });

  group('RoomScreen 4-step walkthrough guide', () {
    testWidgets(
      'walks through steps 1 to 4 in inventory order, and jumps to next unreviewed room',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(400, 1000);
        addTearDown(tester.view.reset);

        final queue = CaptureQueue(NativeDatabase.memory());
        final root = Directory.systemTemp.createTempSync('kivilo-walkthrough-');
        addTearDown(() async {
          await queue.close();
          root.deleteSync(recursive: true);
        });

        final api = _WalkthroughRoomApi({
          'room-1': const RoomDetail(
            id: 'room-1',
            name: 'Living room',
            status: 'PENDING',
            items: [
              InventoryItem(
                id: 'sofa',
                name: 'Sofa',
                category: 'FURNITURE',
                condition: 'GOOD',
                quantity: 1,
              ),
              InventoryItem(
                id: 'walls',
                name: 'Walls',
                category: 'SURFACE',
                condition: 'GOOD',
                quantity: 1,
              ),
              InventoryItem(
                id: 'lights',
                name: 'Lights and switches',
                category: 'FIXTURE',
                condition: 'GOOD',
                quantity: 1,
              ),
            ],
            captures: [],
          ),
          'room-2': const RoomDetail(
            id: 'room-2',
            name: 'Kitchen',
            status: 'PENDING',
            items: [],
            captures: [],
          ),
        });

        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: RoomScreen(
              inspectionId: 'insp-1',
              roomId: 'room-1',
              editable: true,
              inspectionKind: 'CHECK_IN',
              walkthroughRooms: const [
                RoomSummary(
                  id: 'room-1',
                  name: 'Living room',
                  status: 'PENDING',
                  items: 3,
                  photos: 0,
                  videos: 0,
                ),
                RoomSummary(
                  id: 'room-2',
                  name: 'Kitchen',
                  status: 'PENDING',
                  items: 0,
                  photos: 0,
                  videos: 0,
                ),
              ],
              api: api,
              queue: queue,
              ownerId: 'owner-a',
              supportDirectory: () async => root,
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Step 1: Confirm room name
        expect(find.text('Step 1 of 4'), findsOneWidget);
        expect(find.text('Confirm room name'), findsOneWidget);
        await tester.tap(find.text('Confirm room'));
        await tester.pumpAndSettle();

        // Step 2: Wide shots + quiet Skip to items
        expect(find.text('Step 2 of 4'), findsOneWidget);
        expect(find.text('Take 2 to 4 wide shots'), findsOneWidget);
        await tester.tap(find.text('Skip to items'));
        await tester.pumpAndSettle();

        // Step 3: the Inventory list's own order, whatever the categories.
        expect(find.text('Step 3 of 4'), findsOneWidget);
        expect(find.text('0 of 3 checked'), findsOneWidget);
        expect(find.text('1. Sofa'), findsOneWidget);

        await tester.tap(find.text('Next item'));
        await tester.pumpAndSettle();
        expect(find.text('1 of 3 checked'), findsOneWidget);
        expect(find.text('2. Walls'), findsOneWidget);

        await tester.tap(find.text('Next item'));
        await tester.pumpAndSettle();
        expect(find.text('2 of 3 checked'), findsOneWidget);
        expect(find.text('3. Lights and switches'), findsOneWidget);

        // Checking last item advances straight to Step 4
        await tester.tap(find.text('Next item'));
        await tester.pumpAndSettle();
        expect(find.text('Step 4 of 4'), findsOneWidget);
        expect(find.text('Review and open Kitchen'), findsOneWidget);

        // Hide and reopen guide works cleanly
        await tester.tap(find.text('Hide guide'));
        await tester.pumpAndSettle();
        expect(find.text('Show walkthrough guide'), findsOneWidget);
        await tester.tap(find.text('Show walkthrough guide'));
        await tester.pumpAndSettle();
        expect(find.text('Review and open Kitchen'), findsOneWidget);

        // 1-tap review & jump opens Kitchen
        await tester.tap(find.text('Review and open Kitchen'));
        for (var attempt = 0; attempt < 50 && api.reviewed.isEmpty; attempt++) {
          await tester.runAsync(
            () => Future<void>.delayed(const Duration(milliseconds: 20)),
          );
          await tester.pump();
        }
        await tester.pumpAndSettle();
        expect(api.reviewed, ['room-1']);
        expect(find.text('Kitchen'), findsWidgets);
      },
    );

    testWidgets(
      'reopening a room keeps lines with their own close-up checked, in inventory order',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(400, 3000);
        addTearDown(tester.view.reset);

        InventoryItem line(String id, String name, String category, {
          bool closeUp = false,
        }) => InventoryItem(
          id: id,
          name: name,
          category: category,
          condition: 'GOOD',
          quantity: 1,
          evidenceCaptureIds: closeUp ? ['$id-close'] : const [],
        );
        RoomDetail room(String id, List<InventoryItem> items) => RoomDetail(
          id: id,
          name: 'Living room',
          status: 'REVIEW',
          items: items,
          captures: [
            for (final id in ['w1', 'w2'])
              EvidenceCapture(
                id: id,
                kind: 'PHOTO',
                url: 'https://example.invalid/$id.jpg',
              ),
            for (final item in items)
              for (final id in item.evidenceCaptureIds)
                EvidenceCapture(
                  id: id,
                  kind: 'PHOTO',
                  url: 'https://example.invalid/$id.jpg',
                ),
          ],
        );
        final api = _WalkthroughRoomApi({
          'started': room('started', [
            line('sofa', 'Sofa', 'FURNITURE', closeUp: true),
            line('walls', 'Walls', 'SURFACE'),
            line('lights', 'Lights and switches', 'FIXTURE'),
          ]),
          'done': room('done', [
            line('sofa', 'Sofa', 'FURNITURE', closeUp: true),
            line('walls', 'Walls', 'SURFACE', closeUp: true),
          ]),
        });
        Future<void> open(String roomId) async {
          await tester.pumpWidget(
            MaterialApp(
              theme: buildKiviloTheme(),
              home: RoomScreen(
                key: ValueKey(roomId),
                inspectionId: 'insp-1',
                roomId: roomId,
                editable: true,
                inspectionKind: 'CHECK_IN',
                api: api,
              ),
            ),
          );
          await tester.pumpAndSettle();
        }

        await open('started');
        expect(find.text('Step 3 of 4'), findsOneWidget);
        expect(find.text('1 of 3 checked'), findsOneWidget);
        expect(find.text('2. Walls'), findsOneWidget);
        // The guide's numbers are the order the Inventory list shows.
        final top = [
          for (final name in ['Sofa', 'Walls', 'Lights and switches'])
            tester.getTopLeft(find.text(name)).dy,
        ];
        expect(top[0] < top[1] && top[1] < top[2], isTrue, reason: '$top');

        await tester.tap(find.text('Next item'));
        await tester.pumpAndSettle();
        expect(find.text('2 of 3 checked'), findsOneWidget);
        expect(find.text('3. Lights and switches'), findsOneWidget);

        // Every line already has its own close-up: the guide opens at review.
        await open('done');
        expect(find.text('Step 4 of 4'), findsOneWidget);
      },
    );

    testWidgets(
      'check-out walkthrough offers Same as check-in and Record change + close-up',
      (tester) async {
        tester.view.devicePixelRatio = 1;
        tester.view.physicalSize = const Size(400, 1000);
        addTearDown(tester.view.reset);

        final api = _WalkthroughRoomApi({
          'room-co': const RoomDetail(
            id: 'room-co',
            name: 'Kitchen',
            status: 'REVIEW',
            items: [
              InventoryItem(
                id: 'fridge',
                name: 'Fridge',
                category: 'APPLIANCE',
                condition: 'GOOD',
                quantity: 1,
                baselineKey: 'item:fridge-in',
              ),
              InventoryItem(
                id: 'hob',
                name: 'Hob',
                category: 'APPLIANCE',
                condition: 'GOOD',
                quantity: 1,
                baselineKey: 'item:hob-in',
              ),
            ],
            captures: [],
            checkIn: CheckInReference(
              baselineId: 'ci-1',
              conductedAt: '2025-01-01T00:00:00.000Z',
              lines: [
                CheckInLine(
                  key: 'item:fridge-in',
                  name: 'Fridge',
                  condition: 'GOOD',
                  quantity: 1,
                ),
                CheckInLine(
                  key: 'item:hob-in',
                  name: 'Hob',
                  condition: 'GOOD',
                  quantity: 1,
                ),
              ],
              photos: [],
            ),
          ),
        });

        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            home: RoomScreen(
              inspectionId: 'insp-co',
              roomId: 'room-co',
              editable: true,
              inspectionKind: 'CHECK_OUT',
              api: api,
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Skip wide shots to Step 3
        await tester.tap(find.text('Skip to items'));
        await tester.pumpAndSettle();

        expect(find.text('0 of 2 checked'), findsOneWidget);
        expect(find.text('1. Fridge'), findsOneWidget);
        expect(find.text('Same as check-in'), findsOneWidget);
        expect(find.text('Record change + close-up'), findsOneWidget);

        await tester.tap(find.text('Same as check-in'));
        await tester.pumpAndSettle();
        expect(find.text('1 of 2 checked'), findsOneWidget);
        expect(find.text('2. Hob'), findsOneWidget);
      },
    );
  });
}
