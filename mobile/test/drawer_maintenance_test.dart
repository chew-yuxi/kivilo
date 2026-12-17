import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/workspace.dart';
import 'package:kivilo/ui/kivilo_drawer.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

void main() {
  testWidgets('Maintenance opens to Repairs and Urgent services', (
    tester,
  ) async {
    final opened = <String>[];
    final workspace = Workspace(Api(attachAuth: false, cache: ReadCache()))
      ..profile = const UserProfile(id: 'a', name: 'Agent', roles: ['AGENT']);
    final scaffold = GlobalKey<ScaffoldState>();
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          key: scaffold,
          drawer: KiviloAccountDrawer(
            profile: workspace.profile,
            workspace: workspace,
            dueDiligence: false,
            verifyNeedsYou: 0,
            onWorkspaceChanged: (_) {},
            onSettings: () {},
            onTeams: () {},
            onClientChecks: () {},
            onNotifications: () {},
            onRepairs: () => opened.add('repairs'),
            onServices: () => opened.add('services'),
            onHelp: () {},
          ),
          body: const SizedBox.expand(),
        ),
      ),
    );

    Future<void> openMaintenance() async {
      scaffold.currentState!.openDrawer();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Maintenance'));
      await tester.pumpAndSettle();
    }

    scaffold.currentState!.openDrawer();
    await tester.pumpAndSettle();
    expect(find.text('Maintenance'), findsOneWidget);
    expect(find.text('Repairs'), findsNothing);
    expect(find.text('Urgent services'), findsNothing);

    await tester.tap(find.text('Maintenance'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Repairs'));
    await tester.pumpAndSettle();
    expect(opened, ['repairs']);
    expect(scaffold.currentState!.isDrawerOpen, isFalse);

    await openMaintenance();
    await tester.tap(find.text('Urgent services'));
    await tester.pumpAndSettle();
    expect(opened, ['repairs', 'services']);
  });
}
