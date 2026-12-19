import 'dart:io';

import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/l10n/l10n.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/agreement_extract.dart';
import 'package:kivilo/models/home_tasks.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/new_property_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/share_intake.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _ShareTestApi extends Api {
  _ShareTestApi() : super(attachAuth: false);

  int extractCalls = 0;
  List<String> lastExtractedNames = const [];

  @override
  Future<UserProfile> me() async => const UserProfile(
    id: 'agent-1',
    name: 'Rachel Tan',
    roles: ['AGENT'],
    contexts: UserContexts(work: true, landlord: false, tenant: false),
    country: 'SG',
    email: 'rachel@example.com',
  );

  @override
  Future<AgencyIndex> agencies() async =>
      const AgencyIndex(agencies: [], invitations: []);

  @override
  Future<String?> workspacePreference() async => null;

  @override
  Future<HomeTasks> homeTasks({
    required String context,
    String? agencyId,
    bool personal = false,
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const HomeTasks(tasks: [], dueDiligence: true);
  }

  @override
  Future<List<PropertyWorkItem>> propertyWork({
    String? agencyId,
    String? assigneeId,
    bool personal = false,
    String state = 'active',
  }) async {
    if (readingSavedCopy) throw StateError('nothing saved');
    return const [];
  }

  @override
  Future<AgreementExtractResult> extractTenancyAgreement({
    required List<XFile> files,
    String? country,
    CancelToken? cancelToken,
  }) async {
    extractCalls++;
    lastExtractedNames = files.map((f) => f.name).toList();
    return const AgreementExtractResult(
      extracted: AgreementExtractedData(
        addressLine1: '88 Orchard Road',
        unit: '#12-03',
        postalCode: '238841',
        propertyType: 'PRIVATE_NON_LANDED',
        country: 'SG',
        currency: 'SGD',
        monthlyRent: 4800,
        landlordName: 'Tan Wei Ming',
        landlordEmail: 'weiming@example.com',
      ),
      flags: [],
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('ShareIntakeService', () {
    test('consumes native pending files, notifies listeners, and clears on sign-out', () async {
      const channel = MethodChannel('one.kivilo.kivilo/share_intake_test');
      var nativeQueue = <Map<String, Object>>[
        {
          'path': '/tmp/shared_inbox/ta.pdf',
          'name': 'Renewal_TA.pdf',
          'mimeType': 'application/pdf',
          'sizeBytes': 1572864,
        },
      ];
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            if (call.method == 'consumePendingFiles') {
              final copy = List<Map<String, Object>>.from(nativeQueue);
              nativeQueue = [];
              return copy;
            }
            return null;
          });
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null);
      });

      final service = ShareIntakeService(channel: channel);
      var notifications = 0;
      service.addListener(() => notifications++);

      await service.refreshFromNative();
      expect(notifications, 1);
      expect(service.hasPending, isTrue);
      expect(service.pending.single.name, 'Renewal_TA.pdf');
      expect(service.pending.single.isPdf, isTrue);
      expect(ShareIntakeService.formatSize(service.pending.single.sizeBytes), '1.5 MB');

      final taken = service.takePending();
      expect(taken, hasLength(1));
      expect(service.hasPending, isFalse);

      service.enqueueForTest(taken);
      expect(service.hasPending, isTrue);
      service.clearPending();
      expect(service.hasPending, isFalse);
    });
  });

  group('Shared with Kivilo UI flow', () {
    testWidgets(
      'opens Shared with Kivilo drawer and auto-scans file on Renew a tenancy (320x640, 1.5x text scale)',
      (tester) async {
        final tempDir = await tester.runAsync(
          () => Directory.systemTemp.createTemp('kivilo_share_test_'),
        );
        final pdfFile = File('${tempDir!.path}/Renewal_TA_Orchard.pdf');
        await tester.runAsync(
          () => pdfFile.writeAsBytes(
            const [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34],
          ),
        );
        addTearDown(() async {
          if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
        });

        final api = _ShareTestApi();
        final intake = ShareIntakeService(
          channel: const MethodChannel('one.kivilo.kivilo/share_intake_widget_test'),
        );
        intake.enqueueForTest([
          SharedIntakeFile(
            path: pdfFile.path,
            name: 'Renewal_TA_Orchard.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 1450000,
          ),
        ]);

        tester.view.physicalSize = const Size(320, 640);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(() {
          tester.view.resetPhysicalSize();
          tester.view.resetDevicePixelRatio();
        });

        await tester.pumpWidget(
          MaterialApp(
            theme: buildKiviloTheme(),
            darkTheme: buildKiviloDarkTheme(),
            themeMode: ThemeMode.dark,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: MediaQuery(
              data: const MediaQueryData(
                size: Size(320, 640),
                textScaler: TextScaler.linear(1.5),
              ),
              child: HomeScreen(
                api: api,
                autoShowWelcome: false,
                shareIntake: intake,
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));

        expect(find.text('Shared with Kivilo'), findsOneWidget);
        expect(find.text('Renewal_TA_Orchard.pdf'), findsOneWidget);
        expect(find.text('Renew a tenancy'), findsOneWidget);
        expect(tester.takeException(), isNull);

        await tester.tap(find.text('Renew a tenancy'));
        await tester.pump();
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await tester.pump(const Duration(milliseconds: 400));
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await tester.pump(const Duration(milliseconds: 400));

        expect(find.byType(NewPropertyScreen), findsOneWidget);
        expect(api.extractCalls, 1);
        expect(api.lastExtractedNames, ['Renewal_TA_Orchard.pdf']);
        expect(find.text('Continue to review & edit'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  });
}
