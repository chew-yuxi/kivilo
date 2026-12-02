import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/l10n/app_localizations.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/screens/maintenance_case_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _DeleteMaintenanceApi extends Api {
  _DeleteMaintenanceApi({required this.detail});

  final MaintenanceCaseDetail detail;
  String? deletedId;

  @override
  Future<MaintenanceCaseDetail> maintenanceCase(String caseId) async => detail;

  @override
  Future<void> deleteMaintenanceCase(String caseId) async {
    deletedId = caseId;
  }
}

MaintenanceCaseDetail _caseDetail({required bool canDelete}) =>
    MaintenanceCaseDetail(
      id: 'case-1',
      title: 'fridge',
      description: 'fridge not cold',
      status: 'REPORTED',
      priority: 'URGENT',
      category: 'APPLIANCE',
      property: '8 Scotts Road #16-06',
      reportedBy: 'jacq',
      createdAt: '2026-12-02T03:14:17.277Z',
      role: 'AGENT',
      canManage: true,
      canDelete: canDelete,
      canLogVisit: false,
      canVerify: false,
      responsibility: const Responsibility(
        arrangedBy: 'LANDLORD',
        canPropose: true,
        canAnswer: false,
        canWithdraw: false,
        history: [],
      ),
      visits: const [],
      evidence: const [],
      events: const [],
    );

void main() {
  testWidgets('agent can confirm and delete a maintenance report', (
    tester,
  ) async {
    final api = _DeleteMaintenanceApi(detail: _caseDetail(canDelete: true));
    var poppedResult = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: FilledButton(
                onPressed: () async {
                  final res = await Navigator.of(context).push<bool>(
                    MaterialPageRoute(
                      builder: (_) => MaintenanceCaseScreen(
                        caseId: 'case-1',
                        api: api,
                      ),
                    ),
                  );
                  poppedResult = res == true;
                },
                child: const Text('Open case'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Open case'));
    await tester.pumpAndSettle();

    final deleteButton = find.widgetWithText(OutlinedButton, 'Delete report');
    await tester.scrollUntilVisible(deleteButton, 300);
    await tester.tap(deleteButton);
    await tester.pumpAndSettle();

    expect(find.textContaining('"fridge"'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Delete report'));
    await tester.pumpAndSettle();

    expect(api.deletedId, 'case-1');
    expect(poppedResult, isTrue);
  });

  testWidgets('hides Delete report when server sets canDelete false', (
    tester,
  ) async {
    final api = _DeleteMaintenanceApi(detail: _caseDetail(canDelete: false));
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: MaintenanceCaseScreen(caseId: 'case-1', api: api),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Delete report'), findsNothing);
  });
}
