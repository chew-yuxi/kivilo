import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/property_work.dart';
import 'package:kivilo/screens/property_card.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

Map<String, dynamic> _json(Map<String, dynamic> extra) => {
  'id': 'p1',
  'address': '12 Marina Boulevard #23-01, 018982',
  'state': 'ACTIVE',
  'tenant': 'Tan Wei Ling',
  'stage': 'RUNNING',
  'stageLabel': 'Tenancy running',
  'reports': 1,
  ...extra,
};

Future<void> _show(WidgetTester tester, PropertyWorkItem property) =>
    tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: PropertyCard(
            property: property,
            onTap: () {},
            now: DateTime(2026, 10, 29),
          ),
        ),
      ),
    );

void main() {
  testWidgets('shows the lease, the next step and what is waiting', (
    tester,
  ) async {
    await _show(
      tester,
      PropertyWorkItem.fromJson(
        _json({
          'stage': 'CHECK_IN_AWAITING',
          'stageLabel': 'Check-in awaiting signatures',
          'startDate': '2026-01-01T00:00:00Z',
          'endDate': '2027-03-01T00:00:00Z',
          'nextStep': 'Waiting on Lee and Tan to sign',
          'attention': {
            'openRepairs': 2,
            'pendingUpdates': 1,
            'depositAnswersMissing': 1,
          },
        }),
      ),
    );
    expect(find.text('Check-in'), findsOneWidget);
    expect(find.text('Waiting on Lee and Tan to sign'), findsOneWidget);
    expect(find.text('Check-in awaiting signatures'), findsNothing);
    expect(find.text('4 mo left'), findsOneWidget);
    expect(find.text('2 open repairs'), findsOneWidget);
    expect(find.text('1 update to acknowledge'), findsOneWidget);
    expect(find.text('Deposit: 1 answer pending'), findsOneWidget);
    expect(find.text('MB'), findsOneWidget);
    expect(find.byIcon(Icons.home_outlined), findsNothing);
  });

  testWidgets('reads a copy saved before the card had these details', (
    tester,
  ) async {
    await _show(tester, PropertyWorkItem.fromJson(_json({})));
    expect(find.text('Running'), findsOneWidget);
    expect(find.text('Tan Wei Ling'), findsOneWidget);
    expect(find.byType(LinearProgressIndicator), findsNothing);
    expect(find.textContaining('open repair'), findsNothing);
  });

  testWidgets(
    'an early check-out promotes a single open repair inline beside Ended without a countdown',
    (tester) async {
      await _show(
        tester,
        PropertyWorkItem.fromJson(
          _json({
            'stage': 'ENDED',
            'stageLabel': 'Ended',
            'startDate': '2026-01-01',
            'endDate': '2028-01-01',
            'attention': {'openRepairs': 1},
          }),
        ),
      );
      double top(String label) => tester.getTopLeft(find.text(label)).dy;
      expect(find.text('Tan Wei Ling, No team (Personal)'), findsNothing);
      expect(
        top('Ended'),
        greaterThan(top('12 Marina Boulevard #23-01, 018982')),
      );
      expect(
        top('1 open repair'),
        greaterThan(top('12 Marina Boulevard #23-01, 018982')),
      );
      expect(find.byType(LinearProgressIndicator), findsNothing);
    },
  );

  testWidgets(
    'published listing renders inline views and enquiries with Live badge and no duplicate line',
    (tester) async {
      await _show(
        tester,
        PropertyWorkItem.fromJson(
          _json({
            'tenant': '',
            'stage': 'PRE_LEASE',
            'stageLabel': 'Ready to lease',
            'nextStep': 'Listing live · 24 views',
            'marketingPhotoCount': 6,
            'listingPublished': true,
            'listingViews': 24,
            'listingEnquiries': 2,
          }),
        ),
      );
      expect(find.text('Live'), findsOneWidget);
      expect(find.text('24 views, 2 enquiries'), findsOneWidget);
      expect(find.text('Listing live · 24 views'), findsNothing);
      expect(find.text('Ready to lease'), findsNothing);
    },
  );

  testWidgets('attention labels wrap cleanly on a narrow phone with large text', (
    tester,
  ) async {
    final property = PropertyWorkItem.fromJson(
      _json({
        'nextStep': 'Waiting for the landlord and tenant to sign',
        'attention': {
          'openRepairs': 2,
          'pendingUpdates': 1,
          'depositAnswersMissing': 1,
        },
      }),
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: buildKiviloTheme(),
        home: Scaffold(
          body: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(2)),
            child: SingleChildScrollView(
              child: SizedBox(
                width: 320,
                child: PropertyCard(property: property, onTap: () {}),
              ),
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.text('Tan Wei Ling, No team (Personal)'), findsNothing);
    final stepBottom = tester
        .getBottomLeft(find.text('Waiting for the landlord and tenant to sign'))
        .dy;
    for (final label in [
      '2 open repairs',
      '1 update to acknowledge',
      'Deposit: 1 answer pending',
    ]) {
      expect(
        tester.getTopLeft(find.text(label)).dy,
        greaterThanOrEqualTo(stepBottom),
      );
    }
  });

  testWidgets('words the lease by where today falls in it', (tester) async {
    Future<void> lease(String start, String end) => _show(
      tester,
      PropertyWorkItem.fromJson(_json({'startDate': start, 'endDate': end})),
    );
    await lease('2026-11-01T00:00:00Z', '2028-10-31T00:00:00Z');
    expect(find.text('Starts 1 Nov 2026'), findsOneWidget);
    await lease('2025-11-01T00:00:00Z', '2027-03-01T00:00:00Z');
    expect(find.text('4 mo left'), findsOneWidget);
    await lease('2024-11-15T00:00:00Z', '2026-11-14T00:00:00Z');
    expect(find.text('16 days left'), findsOneWidget);
    await lease('2024-10-01T00:00:00Z', '2026-09-30T00:00:00Z');
    expect(find.textContaining('Ended 30 Sep 2026'), findsOneWidget);
  });

  test('propertyDisplayAddress strips redundant country and postcode suffixes', () {
    expect(
      propertyDisplayAddress('141B Mcnair Road, Singapore 322141'),
      '141B Mcnair Road',
    );
    expect(
      propertyDisplayAddress('05-04, 8 Farrer Road, Singapore 268820'),
      '05-04, 8 Farrer Road',
    );
    expect(
      propertyDisplayAddress('yu, Singapore 12358'),
      'yu, Singapore 12358',
    );
    expect(
      propertyDisplayAddress('12 Marina Boulevard #23-01, 018982'),
      '12 Marina Boulevard #23-01, 018982',
    );
  });

  test('propertyMonogram builds crisp 2-letter building codes from addresses', () {
    expect(propertyMonogram('Martin Modern #09-01'), 'MM');
    expect(propertyMonogram('The Sail #28-02'), 'TS');
    expect(propertyMonogram('8 Farrer Road, Singapore 268820'), 'FR');
    expect(propertyMonogram('38 Cairnhill #12-04'), 'CA');
    expect(propertyMonogram('#08-06, 42 Cairnhill Rise'), 'CR');
    expect(propertyMonogram('12 Marina Boulevard #23-01, 018982'), 'MB');
    expect(propertyMonogram('Waterford'), 'WA');
  });
}
