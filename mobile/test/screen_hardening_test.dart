import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/listing.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/models/support.dart';
import 'package:kivilo/screens/maintenance_hub_screen.dart';
import 'package:kivilo/screens/property_picker_screen.dart';
import 'package:kivilo/screens/studio_screen.dart';
import 'package:kivilo/screens/support_chat_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/photo_cache.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/workspace.dart';
import 'package:kivilo/ui/kivilo_search_sheet.dart';
import 'package:kivilo/ui/kivilo_theme.dart';
import 'package:kivilo/ui/photo_gallery_viewer.dart';
import 'package:kivilo/ui/save_photo_copy.dart';
import 'package:kivilo/widgets/campaign_copy_kickoff_drawer.dart';

class _HardeningApi extends Api {
  _HardeningApi() : super(attachAuth: false, cache: ReadCache());

  List<StartableProperty> startable = const [];
  AgencyIndex agencyIndex = const AgencyIndex(agencies: [], invitations: []);
  String? workspacePref = 'personal';
  UserProfile profile = const UserProfile(
    id: 'agent-1',
    name: 'Agent One',
    roles: ['AGENT'],
  );
  List<TenancySummary> workTenancies = const [];
  final List<String?> studioOverviewAgencyIds = [];
  final List<String?> tenancyWorkAgencyIds = [];
  Future<SupportOverview> Function()? onSupportOverview;
  Future<SupportOverview> Function({
    required String body,
    String? caseId,
    required String clientId,
    String? source,
    String? locale,
  })?
  onSendSupport;

  @override
  Future<List<StartableProperty>> startableProperties() async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return startable;
  }

  @override
  Future<AgencyIndex> agencies() async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return agencyIndex;
  }

  @override
  Future<UserProfile> me() async {
    if (readingSavedCopy) throw StateError('no saved copy');
    return profile;
  }

  @override
  Future<String?> workspacePreference() async => workspacePref;

  @override
  Future<StudioOverview> studioOverview({
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    studioOverviewAgencyIds.add(agencyId);
    return const StudioOverview(
      stagingEnabled: true,
      stagingUsage: StagingUsage(used: 0, limit: 1, remaining: 1, plan: 'FREE'),
      origin: 'https://my.kivilo.app',
      properties: [],
    );
  }

  @override
  Future<List<TenancySummary>> tenancyWork({
    String? agencyId,
    bool personal = false,
    String? party,
  }) async {
    if (readingSavedCopy) throw StateError('no saved copy');
    tenancyWorkAgencyIds.add(agencyId);
    return workTenancies;
  }

  @override
  Future<SupportOverview> supportOverview() async {
    if (readingSavedCopy) throw StateError('no saved copy');
    if (onSupportOverview != null) return onSupportOverview!();
    return const SupportOverview(
      assistantEnabled: true,
      assistantName: 'Kivilo AI',
      activeCase: null,
      cases: [],
    );
  }

  @override
  Future<SupportOverview> sendSupportMessage({
    required String body,
    String? caseId,
    required String clientId,
    String? source,
    String? locale,
  }) async {
    if (onSendSupport != null) {
      return onSendSupport!(
        body: body,
        caseId: caseId,
        clientId: clientId,
        source: source,
        locale: locale,
      );
    }
    throw const ApiFailure('Could not send message.', 503);
  }
}

Future<Uint8List> _png(Color color) async {
  final recorder = ui.PictureRecorder();
  Canvas(recorder).drawRect(
    const Rect.fromLTWH(0, 0, 8, 8),
    Paint()..color = color,
  );
  final image = await recorder.endRecording().toImage(8, 8);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  return data!.buffer.asUint8List();
}

void main() {
  testWidgets(
    'PropertyPickerScreen renders standalone pre-lease property without FormatException',
    (tester) async {
      final api = _HardeningApi()
        ..startable = const [
          StartableProperty(
            id: 'prop-standalone',
            address: '15 Cairnhill Road #08-02',
            propertyType: 'PRIVATE_NON_LANDED',
            lastTenant: '',
            lastEndDate: '',
          ),
        ];

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PropertyPickerScreen(api: api),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.text('15 Cairnhill Road #08-02'), findsOneWidget);
      expect(find.textContaining('No prior tenancy'), findsOneWidget);
    },
  );

  testWidgets(
    'SupportChatScreen handles immediate pop and rolls back optimistic state on send error',
    (tester) async {
      final api = _HardeningApi();
      // Immediate unmount should not throw setState after dispose.
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: SupportChatScreen(api: api, enablePolling: false),
        ),
      );
      await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      final sendCases = <String?>[];
      var failSend = true;
      api.onSendSupport =
          ({
            required String body,
            String? caseId,
            required String clientId,
            String? source,
            String? locale,
          }) async {
            sendCases.add(caseId);
            if (failSend) {
              throw const ApiFailure('Temporary network error.', 503);
            }
            return SupportOverview(
              assistantEnabled: true,
              assistantName: 'Kivilo AI',
              activeCase: SupportCaseDetail(
                id: 'case-real',
                subject: body,
                status: 'OPEN',
                handedOff: false,
                createdAt: DateTime.utc(2026, 12, 7),
                updatedAt: DateTime.utc(2026, 12, 7),
                messages: [
                  SupportChatMessage(
                    id: 'msg-1',
                    author: 'CUSTOMER',
                    body: body,
                    createdAt: DateTime.utc(2026, 12, 7),
                  ),
                ],
              ),
              cases: const [],
            );
          };

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: SupportChatScreen(api: api, enablePolling: false),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'Help with check-in');
      await tester.tap(find.bySemanticsLabel('Send message'));
      await tester.pumpAndSettle();

      // Composer is restored and optimistic message was rolled back.
      expect(find.text('Temporary network error.'), findsOneWidget);
      final field = tester.widget<TextField>(find.byType(TextField));
      expect(field.controller?.text, 'Help with check-in');

      failSend = false;
      ScaffoldMessenger.of(
        tester.element(find.byType(SupportChatScreen)),
      ).clearSnackBars();
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Send message'));
      await tester.pumpAndSettle();

      // Retry did not send synthetic 'pending' caseId.
      expect(sendCases, [null, null]);
    },
  );

  testWidgets(
    'KiviloSearchSheet empty state does not overflow above a 336px keyboard',
    (tester) async {
      tester.view.physicalSize = const Size(375, 667);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final api = _HardeningApi();
      final workspace = Workspace(api);
      addTearDown(workspace.dispose);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MediaQuery(
            data: const MediaQueryData(
              size: Size(375, 667),
              viewInsets: EdgeInsets.only(bottom: 336),
            ),
            child: Scaffold(
              body: FractionallySizedBox(
                heightFactor: 0.92,
                child: KiviloSearchSheet(
                  api: api,
                  workspace: workspace,
                  properties: const [],
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'NoMatchUnit');
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      final clearButton = find.text('Clear search');
      expect(clearButton, findsOneWidget);
      await tester.ensureVisible(clearButton);
      await tester.pumpAndSettle();
      await tester.tap(clearButton);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'PhotoGalleryViewer resets SavePhotoCopy state per slide when swiping',
    (tester) async {
      final previousDir = PhotoCache.directory;
      final dir = Directory.systemTemp.createTempSync('kivilo-gallery-test-');
      final cacheDir = Directory('${dir.path}/photos')..createSync(recursive: true);
      PhotoCache.directory = () async => cacheDir;

      final png1 = (await tester.runAsync(() => _png(Colors.red)))!;
      final png2 = (await tester.runAsync(() => _png(Colors.blue)))!;
      const url1 = 'https://kivilo.test/photos/1.png';
      const url2 = 'https://kivilo.test/photos/2.png';
      File(
        '${cacheDir.path}/${sha256.convert(utf8.encode(PhotoCache.key(url1)))}',
      ).writeAsBytesSync(png1);
      File(
        '${cacheDir.path}/${sha256.convert(utf8.encode(PhotoCache.key(url2)))}',
      ).writeAsBytesSync(png2);

      const galChannel = MethodChannel('gal');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      final savedWrites = <Uint8List>[];
      messenger.setMockMethodCallHandler(galChannel, (call) async {
        if (call.method == 'hasPermission' ||
            call.method == 'requestPermission') {
          return true;
        }
        if (call.method == 'putImageBytes') {
          savedWrites.add(call.arguments['bytes'] as Uint8List);
        }
        return null;
      });

      addTearDown(() {
        messenger.setMockMethodCallHandler(galChannel, null);
        PhotoCache.directory = previousDir;
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: PhotoGalleryViewer(
            allowSaveCopy: true,
            photos: const [
              GalleryPhoto(url: url1, title: 'First'),
              GalleryPhoto(url: url2, title: 'Second'),
            ],
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Save to gallery'));
      for (var i = 0; i < 40 && savedWrites.isEmpty; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)),
        );
        await tester.pump();
      }
      await tester.pumpAndSettle();
      expect(savedWrites.length, 1);
      expect(savedWrites.single, orderedEquals(png1));
      expect(
        tester.widget<SavePhotoCopy>(find.byType(SavePhotoCopy)).key,
        const ValueKey((0, url1)),
      );

      await tester.drag(find.byType(PageView), const Offset(-400, 0));
      await tester.pumpAndSettle();

      expect(
        tester.widget<SavePhotoCopy>(find.byType(SavePhotoCopy)).key,
        const ValueKey((1, url2)),
      );
      expect(find.text('Save to gallery'), findsOneWidget);
      await tester.tap(find.text('Save to gallery'));
      for (var i = 0; i < 40 && savedWrites.length < 2; i++) {
        await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 20)),
        );
        await tester.pump();
      }
      await tester.pumpAndSettle();
      expect(savedWrites.length, 2);
      expect(savedWrites.last, orderedEquals(png2));
    },
  );

  testWidgets(
    'StudioScreen and MaintenanceHubScreen fetch once on cold team workspace hydration',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      final team = const AgencySummary(
        id: 'ag-1',
        name: 'Harbour Team',
        role: 'OWNER',
        memberCount: 2,
      );

      final studioApi = _HardeningApi()
        ..workspacePref = 'ag-1'
        ..agencyIndex = AgencyIndex(agencies: [team], invitations: const []);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: StudioScreen(api: studioApi, autoShowWalkthrough: false),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      expect(studioApi.studioOverviewAgencyIds, ['ag-1']);

      final maintenanceApi = _HardeningApi()
        ..workspacePref = 'ag-1'
        ..agencyIndex = AgencyIndex(agencies: [team], invitations: const [])
        ..workTenancies = const [
          TenancySummary(
            id: 'ten-1',
            role: 'AGENT',
            propertyId: 'prop-1',
            property: '12 Marina Way',
            postalCode: '018978',
            landlord: 'David Lim',
            tenant: 'Maya Tan',
            maintenanceCases: 1,
            inspections: 1,
          ),
        ];
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: MaintenanceHubScreen(api: maintenanceApi),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      });
      await tester.pumpAndSettle();
      expect(maintenanceApi.tenancyWorkAgencyIds, ['ag-1']);
      expect(find.text('12 Marina Way'), findsOneWidget);
    },
  );

  testWidgets(
    'CampaignCopyKickoffSheet clamps highlights input to 4000 characters',
    (tester) async {
      final api = _HardeningApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: CampaignCopyKickoffSheet(
                propertyId: 'prop-1',
                propertyAddress: '12 Marina Way',
                country: 'SG',
                api: api,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final overLimit = List.filled(4005, 'x').join();
      final fieldFinder = find.widgetWithText(
        TextField,
        'Key highlights (optional)',
      );
      await tester.enterText(fieldFinder, overLimit);
      await tester.pump();

      final field = tester.widget<TextField>(fieldFinder);
      expect(field.maxLength, 4000);
      expect(field.controller?.text.length, 4000);
    },
  );
}
