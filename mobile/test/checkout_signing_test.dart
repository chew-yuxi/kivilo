import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/inspection.dart';
import 'package:kivilo/screens/inspection_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _CheckoutApi extends Api {
  _CheckoutApi(this.status, {this.signatures = const [], this.round = 2})
    : super(attachAuth: false, cache: ReadCache());

  String status;
  final int? round;
  final List<InspectionSignature> signatures;
  ({String id, String action, int round})? request;

  @override
  Future<InspectionDetail> inspection(String id) async => InspectionDetail(
    id: id,
    kind: 'CHECK_OUT',
    status: status,
    signingRound: round,
    signingClosedByAgent: status == 'COMPLETED',
    property: '42 Cairnhill Rise',
    landlord: 'Jane',
    landlordId: 'landlord',
    tenant: 'Alex',
    tenantId: 'tenant',
    summary: null,
    rooms: const [
      RoomSummary(
        id: 'room',
        name: 'Kitchen',
        status: 'REVIEWED',
        items: 1,
        photos: 0,
        videos: 0,
        previews: [],
      ),
    ],
    signatures: signatures,
    findings: const [],
    baselineId: null,
    checkOutId: null,
    shareToken: null,
    shareUrl: null,
    latestAssessment: null,
    assessmentDraftChanged: false,
    maintenanceHistory: const [],
    checkOutItems: const [],
    checkInItems: const [],
  );

  @override
  Future<void> changeCheckOutSigning(
    String id,
    String action,
    int round,
  ) async {
    request = (id: id, action: action, round: round);
    status = 'REVIEW';
  }
}

void main() {
  Future<void> open(WidgetTester tester, _CheckoutApi api) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: InspectionScreen(id: 'visit', api: api),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('a reviewed check-out offers completion and optional signing', (
    tester,
  ) async {
    await open(tester, _CheckoutApi('REVIEW'));
    expect(
      find.widgetWithText(FilledButton, 'Finish check-out'),
      findsOneWidget,
    );
    expect(
      find.widgetWithText(OutlinedButton, 'Send for signature'),
      findsOneWidget,
    );
  });

  testWidgets('recall confirms the current request and reopens the visit', (
    tester,
  ) async {
    final api = _CheckoutApi('AWAITING_SIGNATURE');
    await open(tester, api);
    await tester.tap(find.text('Recall and edit'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Recall and edit'));
    await tester.pumpAndSettle();
    expect(api.request, (id: 'visit', action: 'recall', round: 2));
    expect(
      find.widgetWithText(FilledButton, 'Finish check-out'),
      findsOneWidget,
    );
  });

  testWidgets('a collected signature can be kept when finishing', (
    tester,
  ) async {
    await open(
      tester,
      _CheckoutApi(
        'AWAITING_SIGNATURE',
        signatures: const [
          InspectionSignature(
            stakeholderId: 'tenant',
            signedAt: '2026-12-01T08:00:00Z',
          ),
        ],
      ),
    );
    expect(find.text('Recall and edit'), findsNothing);
    expect(find.text('Finish check-out'), findsOneWidget);
  });

  testWidgets(
    'a finished check-out puts additions beside the completion message',
    (tester) async {
      await open(tester, _CheckoutApi('COMPLETED'));
      expect(find.text('Check-out complete'), findsWidgets);
      expect(find.text('Write an update').hitTestable(), findsOneWidget);
    },
  );

  testWidgets('an older API keeps the existing signing path available', (
    tester,
  ) async {
    await open(tester, _CheckoutApi('REVIEW', round: null));
    expect(find.text('Finish check-out'), findsNothing);
    expect(
      find.widgetWithText(FilledButton, 'Send for signature'),
      findsOneWidget,
    );
  });
}
