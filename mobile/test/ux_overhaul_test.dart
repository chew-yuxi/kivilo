import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/maintenance.dart';
import 'package:kivilo/screens/guides_screen.dart';
import 'package:kivilo/screens/home_screen.dart';
import 'package:kivilo/screens/tenancy_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_guides.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

class _MemoryReadCache extends ReadCache {
  @override
  String? get ownerId => 'agent-1';
}

class _TenancyFakeApi extends Api {
  _TenancyFakeApi() : super(attachAuth: false, cache: _MemoryReadCache());

  int maintenanceReads = 0;
  Object? nextError;

  @override
  Future<List<MaintenanceCaseSummary>> maintenanceCases(
    String tenancyId,
  ) async {
    maintenanceReads++;
    if (nextError case final error?) throw error;
    return const [];
  }

  @override
  Future<List<PropertyAssetSummary>> propertyAssets(String propertyId) async =>
      const [];

  @override
  Future<TenancyDetail> tenancy(String tenancyId) async => const TenancyDetail(
    id: 't1',
    role: 'AGENT',
    agentMayAgreeCosts: false,
    canEditMinorRepairCap: false,
    canEditAgentAuthority: false,
  );
}

const _tenancy = TenancySummary(
  id: 't1',
  role: 'AGENT',
  propertyId: 'p1',
  property: '8 Orchard Lane, #04-12',
  postalCode: '238801',
  landlord: 'Lena Tan',
  tenant: 'Sam Lee',
  maintenanceCases: 0,
  inspections: 0,
);

void main() {
  test(
    'Loading.latest seeds retained views synchronously and clears on 401/403/404 refusals',
    () async {
      for (final status in [401, 403, 404]) {
        final api = Api(attachAuth: false, cache: _MemoryReadCache());
        final first = api.load(
          () async => 'cached-payload',
          savedFirst: false,
          retainKey: 'screen-key',
        );
        expect(await first.fresh, 'cached-payload');
        expect(api.retainedView<String>('screen-key'), 'cached-payload');

        final gate = Completer<String>();
        final second = api.load(
          () => gate.future,
          savedFirst: false,
          retainKey: 'screen-key',
        );
        expect(second.latest, 'cached-payload');

        gate.completeError(ApiFailure('Refused ($status)', status));
        await expectLater(second.fresh, throwsA(isA<ApiFailure>()));
        await pumpEventQueue();

        expect(second.latest, isNull);
        expect(api.retainedView<String>('screen-key'), isNull);
      }
    },
  );

  testWidgets(
    'kiviloTertiaryStyle and kiviloDangerOutlinedStyle adapt colors to Light and Dark palettes',
    (tester) async {
      late ButtonStyle lightTertiary;
      late ButtonStyle lightDanger;
      late ButtonStyle darkTertiary;
      late ButtonStyle darkDanger;

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Builder(
            builder: (context) {
              lightTertiary = kiviloTertiaryStyle(context);
              lightDanger = kiviloDangerOutlinedStyle(context);
              return const SizedBox.shrink();
            },
          ),
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          key: const ValueKey('dark'),
          theme: buildKiviloDarkTheme(),
          darkTheme: buildKiviloDarkTheme(),
          themeMode: ThemeMode.dark,
          home: Builder(
            builder: (context) {
              darkTertiary = kiviloTertiaryStyle(context);
              darkDanger = kiviloDangerOutlinedStyle(context);
              return const SizedBox.shrink();
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        lightTertiary.foregroundColor?.resolve({}),
        KiviloPalette.light.accent,
      );
      expect(
        darkTertiary.foregroundColor?.resolve({}),
        KiviloPalette.dark.accent,
      );
      expect(
        lightDanger.foregroundColor?.resolve({}),
        KiviloPalette.light.red,
      );
      expect(
        darkDanger.foregroundColor?.resolve({}),
        KiviloPalette.dark.red,
      );
      expect(lightDanger.side?.resolve({})?.color, KiviloPalette.light.red);
      expect(darkDanger.side?.resolve({})?.color, KiviloPalette.dark.red);
      expect(
        lightTertiary.foregroundColor?.resolve({}),
        isNot(darkTertiary.foregroundColor?.resolve({})),
      );
      expect(
        lightDanger.foregroundColor?.resolve({}),
        isNot(darkDanger.foregroundColor?.resolve({})),
      );
    },
  );

  testWidgets(
    'KiviloFilterPills keeps visible pills stationary and scrolls off-screen pills into view',
    (tester) async {
      final selected = ValueNotifier<int>(0);
      addTearDown(selected.dispose);
      const labels = [
        'All',
        'Active',
        'Awaiting signatures',
        'Check-out due',
        'Archived',
        'Recently deleted',
      ];

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: Center(
              child: SizedBox(
                width: 240,
                child: ValueListenableBuilder<int>(
                  valueListenable: selected,
                  builder: (context, idx, _) => KiviloFilterPills(
                    labels: labels,
                    selected: idx,
                    onChanged: (next) => selected.value = next,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      ScrollableState scrollableState() =>
          tester.state<ScrollableState>(find.byType(Scrollable));
      expect(scrollableState().position.pixels, 0.0);

      // Selecting an already-visible pill should not scroll the strip.
      await tester.tap(find.text('Active'));
      await tester.pumpAndSettle();
      expect(selected.value, 1);
      expect(scrollableState().position.pixels, 0.0);

      // Updating selection programmatically to an off-screen pill scrolls it in.
      selected.value = 5;
      await tester.pumpAndSettle();

      expect(scrollableState().position.pixels, greaterThan(0.0));
      expect(find.text('Recently deleted').hitTestable(), findsOneWidget);
    },
  );

  testWidgets(
    'GuidesScreen shows Icons.close clear button and Clear search empty CTA',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(theme: buildKiviloTheme(), home: const GuidesScreen()),
      );
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.close), findsNothing);
      await tester.enterText(find.byType(TextField), 'zzznomatch');
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.close), findsOneWidget);
      expect(find.text('No guides match "zzznomatch"'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'Clear search'), findsOneWidget);

      await tester.tap(find.widgetWithText(OutlinedButton, 'Clear search'));
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.close), findsNothing);
      expect(find.text('Check-in and Check-out Handovers'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'basement');
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.close), findsOneWidget);
      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.close), findsNothing);
      expect(find.text('Check-in and Check-out Handovers'), findsOneWidget);
    },
  );

  testWidgets(
    'Embedded TenancyScreen renders non-scrollable error KiviloMessage inside ListView and reloads on refreshTrigger',
    (tester) async {
      final api = _TenancyFakeApi()..nextError = ApiFailure.noConnection;
      final trigger = ValueNotifier<int>(0);
      addTearDown(trigger.dispose);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: Scaffold(
            body: ListView(
              children: [
                TenancyScreen(
                  tenancy: _tenancy,
                  embedded: true,
                  api: api,
                  refreshTrigger: trigger,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      final readsBefore = api.maintenanceReads;
      final message = tester.widget<KiviloMessage>(find.byType(KiviloMessage));
      expect(message.scrollable, isFalse);

      api.nextError = null;
      trigger.value += 1;
      await tester.pumpAndSettle();

      expect(api.maintenanceReads, greaterThan(readsBefore));
      expect(find.byType(KiviloMessage), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Unselected Home top pills and KiviloFilterPills use subtle Phantom-style borders',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          darkTheme: buildKiviloDarkTheme(),
          themeMode: ThemeMode.dark,
          home: Scaffold(
            body: Column(
              children: [
                Expanded(child: HomeScreen(api: _TenancyFakeApi())),
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: KiviloFilterPills(
                    labels: const ['All', 'Open', 'Done'],
                    selected: 0,
                    onChanged: (_) {},
                  ),
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Properties'), findsOneWidget);
      expect(find.text('Repairs'), findsOneWidget);
      expect(find.text('Marketing'), findsOneWidget);

      final repairsPill = tester.widget<AnimatedContainer>(
        find
            .ancestor(
              of: find.text('Repairs'),
              matching: find.byType(AnimatedContainer),
            )
            .first,
      );
      final topIdleBorder = (repairsPill.decoration! as BoxDecoration).border!
          as Border;
      expect(topIdleBorder.top.color.a, closeTo(0.03, 0.01));

      final openFilterPill = tester.widget<AnimatedContainer>(
        find
            .ancestor(
              of: find.text('Open'),
              matching: find.byType(AnimatedContainer),
            )
            .first,
      );
      final filterIdleBorder =
          (openFilterPill.decoration! as BoxDecoration).border! as Border;
      expect(filterIdleBorder.top.color.a, closeTo(0.03, 0.01));
    },
  );

  test('Light and Dark themes expose identical integer typography scales and listTileTheme', () {
    for (final theme in [buildKiviloTheme(), buildKiviloDarkTheme()]) {
      final text = theme.textTheme;
      expect(text.headlineLarge?.fontSize, 30);
      expect(text.headlineMedium?.fontSize, 24);
      expect(text.headlineSmall?.fontSize, 22);
      expect(text.titleLarge?.fontSize, 20);
      expect(text.titleMedium?.fontSize, 16);
      expect(text.titleSmall?.fontSize, 15);
      expect(text.bodyLarge?.fontSize, 16);
      expect(text.bodyMedium?.fontSize, 14);
      expect(text.bodySmall?.fontSize, 12);
      expect(text.labelLarge?.fontSize, 14);
      expect(text.labelMedium?.fontSize, 12);
      expect(text.labelSmall?.fontSize, 11);
      expect(theme.listTileTheme.titleTextStyle?.fontSize, 16);
      expect(theme.listTileTheme.subtitleTextStyle?.fontSize, 12);
    }
  });

  testWidgets(
    'GuidesScreen switches between Guides and FAQs, shows visual previews, zoom dialog, and navigates to guide detail',
    (tester) async {
      final tinyPng = base64Decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      );
      ImageProvider memImage(String _) => MemoryImage(Uint8List.fromList(tinyPng));

      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: GuidesScreen(demoImageBuilder: memImage),
        ),
      );
      await tester.pumpAndSettle();

      // Switch between Guides and FAQs.
      expect(find.text('Guides'), findsOneWidget);
      expect(find.text('FAQs'), findsOneWidget);
      expect(kiviloFaqsCatalog.length, 6);

      await tester.tap(find.text('FAQs'));
      await tester.pumpAndSettle();

      expect(
        find.text('I did not receive my 6-digit sign-in code or cannot sign in'),
        findsOneWidget,
      );

      // Search filters FAQs and expands inline preview + Read full guide button.
      await tester.enterText(find.byType(TextField), 'signature');
      await tester.pumpAndSettle();
      const faqTitle = 'Can I edit an inspection after sending it for signature?';
      expect(find.text(faqTitle), findsOneWidget);

      await tester.tap(find.text(faqTitle));
      await tester.pumpAndSettle();
      expect(find.text('Read full guide'), findsOneWidget);

      await tester.ensureVisible(find.text('Read full guide'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Read full guide'));
      await tester.pumpAndSettle();

      // Now on _GuideDetailScreen with Step by step and tappable zoomed preview.
      expect(find.text('Step by step'), findsOneWidget);
      final previewFinder = find.byType(AspectRatio).first;
      await tester.tap(previewFinder);
      await tester.pumpAndSettle();
      expect(find.byType(InteractiveViewer), findsOneWidget);
      await tester.tap(find.byTooltip('Close preview'));
      await tester.pumpAndSettle();
      expect(find.byType(InteractiveViewer), findsNothing);
    },
  );
}
