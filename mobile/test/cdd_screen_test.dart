import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kivilo/models/agency.dart';
import 'package:kivilo/models/cdd.dart';
import 'package:kivilo/screens/cdd_screen.dart';
import 'package:kivilo/screens/new_inspection_screen.dart';
import 'package:kivilo/services/api.dart';
import 'package:kivilo/services/read_cache.dart';
import 'package:kivilo/services/report_pdf_file.dart';
import 'package:kivilo/ui/kivilo_components.dart';
import 'package:kivilo/ui/kivilo_theme.dart';

const _questions = [
  {'key': 'pep', 'text': 'Is the client a politically exposed person?', 'help': null},
  {'key': 'cash', 'text': 'Will any deposit or rent be paid in cash?', 'help': null},
];

Map<String, dynamic> _case({
  String status = 'WAITING_FOR_CLIENT',
  bool submitted = false,
  String? decision,
  bool idSighted = false,
  String? risk,
  Map<String, String>? problem,
}) => {
  'particularsProblem': problem,
  'id': 'case-1',
  'reference': 'DD-1A2B3C4D',
  'riskQuestions': _questions,
  'riskAssessment': risk == null ? null : {'level': risk, 'answers': {'pep': false, 'cash': false}, 'assessedAt': '2026-10-31T03:00:00.000Z'},
  'completedAt': status == 'COMPLETE' ? '2026-10-31T03:05:00.000Z' : null,
  'contentHash': status == 'COMPLETE' ? 'ab12cd34ef56${'0' * 48}9f9f' : null,
  'status': status,
  'clientRole': 'TENANT',
  'client': {'id': 'client-1', 'name': 'Wei Ling', 'email': 'wei@example.com'},
  'particulars': submitted
      ? {
          'kind': 'INDIVIDUAL',
          'legalName': 'Tan Wei Ling',
          'idType': 'NRIC',
          'idNumber': '*****567A',
          'nationality': 'Singaporean',
          'dateOfBirth': '1990-04-02',
          'address': '8 Jalan Kayu #04-11',
          'pepDeclared': false,
          'pepDetails': null,
          'submittedInPerson': false,
          'submittedAt': '2026-10-30T06:14:00.000Z',
          'idSighted': idSighted,
        }
      : null,
  'screeningRuns': submitted
      ? [
          {
            'ranAt': '2026-10-29T02:00:00.000Z',
            'listVersions': [
              {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
              {'source': 'SG', 'publishedAt': '2026-08-26'},
            ],
            'candidates': [
              {
                'id': 'match-1',
                'source': 'UN',
                'reference': 'QDi.001',
                'matchedName': 'TAN WEI LING',
                'score': 0.93,
                'details': {
                  'names': ['TAN WEI LING', 'WEI LING TAN'],
                  'birthYears': [1961],
                  'nationalities': ['Indonesia'],
                },
                'decision': decision,
                'reason': decision == null ? null : 'Born 1961, different nationality',
              },
            ],
          },
        ]
      : [],
};

class _Api extends Api {
  _Api(this.json) : super(attachAuth: false);

  Map<String, dynamic> json;
  final started = <Map<String, Object?>>[];
  final decisions = <({String id, bool confirmed, String reason})>[];
  final inPerson = <Map<String, dynamic>>[];

  int? freeChecksLeft;
  String? workspacePref;
  List<AgencySummary> activeAgencies = const [];

  @override
  Future<String?> workspacePreference() async => workspacePref;

  @override
  Future<AgencyIndex> agencies() async =>
      AgencyIndex(agencies: activeAgencies, invitations: const []);

  @override
  Future<CddCaseList> cddCases() async => CddCaseList(freeChecksLeft: freeChecksLeft, cases: [
    CddCaseSummary.fromJson({
      'id': 'case-1',
      'status': json['status'],
      'clientRole': 'TENANT',
      'clientName': 'Wei Ling',
      'property': '8 Jalan Kayu #04-11',
      'openMatches': 0,
      'screened': false,
    }),
  ]);

  @override
  Future<CddCase> cddCase(String id) async => CddCase.fromJson(json);

  @override
  Future<String> startDeal({
    required String clientName,
    String? clientEmail,
    required String clientRole,
    String? partyRelation,
    String? tenancyId,
    String? agencyId,
    String? renewedFromCaseId,
    bool personal = false,
  }) async {
    started.add({
      'name': clientName,
      'email': clientEmail,
      'role': clientRole,
      'agencyId': ?agencyId,
      if (personal && agencyId == null && tenancyId == null) 'personal': true,
    });
    return 'case-1';
  }

  @override
  Future<void> decideMatch(String matchId, {required bool confirmed, required String reason}) async {
    decisions.add((id: matchId, confirmed: confirmed, reason: reason));
    json = _case(status: confirmed ? 'ESCALATED' : 'NEEDS_REVIEW', submitted: true, decision: confirmed ? 'CONFIRMED_MATCH' : 'NOT_A_MATCH');
  }

  final risks = <Map<String, bool>>[];
  final fullRiskPayloads = <Map<String, Object?>>[];
  int records = 0;

  @override
  Future<String> cddRecord(String id) async {
    records++;
    return 'https://storage.example/record.pdf';
  }

  final corrections = <String?>[];
  int emailed = 0;

  @override
  Future<void> requestCorrection(String id, {String? reason}) async {
    corrections.add(reason);
    json = _case();
  }

  @override
  Future<({String url, bool emailed})> requestParticulars(String id) async {
    emailed++;
    return (url: 'https://my.kivilo.app/cdd/case-1', emailed: true);
  }

  int completions = 0;

  @override
  Future<void> confirmIdSighted(String id) async {
    json = _case(status: 'NEEDS_REVIEW', submitted: true, decision: 'NOT_A_MATCH', idSighted: true);
  }

  @override
  Future<void> assessRisk(
    String id,
    Map<String, bool> answers, {
    String? sourceOfFunds,
    Map<String, dynamic>? redFlags,
    Map<String, dynamic>? enhancedDetails,
    Map<String, dynamic>? ongoingReview,
    String? resSignatureDataUrl,
  }) async {
    risks.add(answers);
    fullRiskPayloads.add({
      'answers': answers,
      'sourceOfFunds': sourceOfFunds,
      'redFlags': redFlags,
      'enhancedDetails': enhancedDetails,
      'ongoingReview': ongoingReview,
      'resSignatureDataUrl': resSignatureDataUrl,
    });
    json = _case(status: 'NEEDS_REVIEW', submitted: true, decision: 'NOT_A_MATCH', idSighted: true, risk: 'STANDARD');
  }

  @override
  Future<void> completeCase(String id) async {
    completions++;
    json = _case(status: 'COMPLETE', submitted: true, decision: 'NOT_A_MATCH', idSighted: true, risk: 'STANDARD');
  }

  final approvals =
      <
        ({
          String id,
          bool approved,
          bool alignsWithResRecommendation,
          String? designation,
          String? reason,
          int? expectedAssessmentRevision,
          int? expectedSubmissionSeq,
        })
      >[];

  @override
  Future<Map<String, dynamic>> approveCddCase(
    String id, {
    bool approved = true,
    String? designation,
    bool alignsWithResRecommendation = true,
    String? reason,
    int? expectedAssessmentRevision,
    int? expectedSubmissionSeq,
  }) async {
    approvals.add((
      id: id,
      approved: approved,
      alignsWithResRecommendation: alignsWithResRecommendation,
      designation: designation,
      reason: reason,
      expectedAssessmentRevision: expectedAssessmentRevision,
      expectedSubmissionSeq: expectedSubmissionSeq,
    ));
    final risk = (json['riskAssessment'] as Map?)?.cast<String, dynamic>();
    if (risk != null) {
      if (approved) {
        risk['approvedAt'] = '2026-10-31T04:00:00.000Z';
        risk['approvedBy'] = 'Agency Owner';
      } else {
        risk['approvedAt'] = null;
        risk['approvedBy'] = null;
      }
      final enhanced = Map<String, dynamic>.from(
        (risk['enhancedDetails'] as Map?)?.cast<String, dynamic>() ?? const {},
      );
      enhanced['approval'] = {
        'approved': approved,
        'alignsWithResRecommendation': alignsWithResRecommendation,
        'designation': designation,
        'reason': reason,
      };
      risk['enhancedDetails'] = enhanced;
    }
    return {'approved': approved};
  }

  @override
  Future<void> submitParticularsInPerson(String id, Map<String, dynamic> particulars) async {
    inPerson.add(particulars);
    json = _case(status: 'NEEDS_REVIEW', submitted: true);
  }
}

Future<void> _show(WidgetTester tester, Widget screen) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(400, 900);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(theme: buildKiviloTheme(), home: screen));
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('starting a deal records the client and opens their case', (tester) async {
    final api = _Api(_case());
    await _show(tester, CddListScreen(api: api));
    expect(find.text('Waiting for client'), findsOneWidget);

    await _tap(tester, find.text('Start a deal'));
    await tester.tap(find.text('Tenant').last);
    await tester.enterText(find.widgetWithText(TextField, 'Client’s name'), ' Wei Ling ');
    await tester.enterText(find.widgetWithText(TextField, 'Client’s email'), 'wei@example.com');
    await _tap(tester, find.widgetWithText(FilledButton, 'Start'));

    expect(api.started.single, {
      'name': 'Wei Ling',
      'email': 'wei@example.com',
      'role': 'TENANT',
      'personal': true,
    });
    expect(find.byType(CddCaseScreen), findsOneWidget);
    expect(find.text('Email the form'), findsOneWidget);
    expect(find.text('Share the link'), findsOneWidget);
    expect(find.text('Fill in together'), findsOneWidget);
  });

  testWidgets('a match needs a decision and a reason, and a confirmed one escalates', (tester) async {
    final api = _Api(_case(status: 'NEEDS_REVIEW', submitted: true));
    await _show(tester, CddCaseScreen(id: 'case-1', api: api));
    expect(find.text('1 possible match to decide'), findsOneWidget);
    expect(find.text('Born 1961, Indonesia'), findsOneWidget);

    await _tap(tester, find.widgetWithText(FilledButton, 'Decide'));
    final record = find.widgetWithText(FilledButton, 'Record');
    expect(tester.widget<FilledButton>(record).onPressed, isNull);
    expect(find.text('Your client'), findsOneWidget);
    expect(find.text('Born 2 Apr 1990'), findsOneWidget);
    expect(find.text('UN list'), findsOneWidget);
    await tester.tap(find.text('Yes'));
    await tester.pump();
    expect(find.textContaining('This stops the deal'), findsOneWidget);
    expect(tester.widget<FilledButton>(record).onPressed, isNull, reason: 'a reason is required');
    await tester.enterText(find.widgetWithText(TextField, 'Reason'), 'Same name and passport photo');
    await _tap(tester, record);

    expect(api.decisions.single, (id: 'match-1', confirmed: true, reason: 'Same name and passport photo'));
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 2000));
    await tester.pumpAndSettle();
    expect(find.textContaining('do not tell them'), findsOneWidget);
    expect(find.text('Confirmed match'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Decide'), findsNothing);
    expect(find.text('CONFIRMED MATCH'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('*****567A'), 200, scrollable: find.byType(Scrollable).first);
  });

  testWidgets('particulars taken in person are sent with the date of birth', (tester) async {
    final api = _Api(_case());
    await _show(tester, CddCaseScreen(id: 'case-1', api: api));
    await _tap(tester, find.text('Fill in together'));

    expect(find.widgetWithText(TextField, 'Full name, as on the ID'), findsOneWidget);
    final save = find.widgetWithText(FilledButton, 'Save particulars');
    await tester.scrollUntilVisible(save, 200, scrollable: find.byType(Scrollable).first);
    expect(tester.widget<FilledButton>(save).onPressed, isNull, reason: 'the original ID must be in front of the agent');
    await _tap(tester, find.textContaining('original ID is in front of me'));
    await _tap(tester, save);
    expect(find.text('Enter the date of birth as it appears on the ID'), findsWidgets);
    await tester.enterText(find.widgetWithText(TextField, 'ID number'), 's1234567a');
    await tester.pump();
    expect(find.text('This NRIC number is not valid. Check it against the card'), findsOneWidget);
    expect(api.inPerson, isEmpty);

    await tester.enterText(find.widgetWithText(TextField, 'Full name, as on the ID'), 'Tan Wei Ling');
    await tester.enterText(find.widgetWithText(TextField, 'ID number'), 's1234567d');
    await tester.pump();
    expect(find.byIcon(Icons.check_rounded), findsOneWidget);
    await _tap(tester, find.widgetWithText(TextField, 'Date of birth'));
    await tester.tap(find.byIcon(Icons.edit_outlined));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, '04/02/1990');
    await _tap(tester, find.text('OK'));
    await _tap(tester, find.widgetWithText(TextField, 'Nationality'));
    await tester.enterText(find.widgetWithText(TextField, 'Search countries'), 'singa');
    await tester.pumpAndSettle();
    await _tap(tester, find.text('Singapore'));
    await tester.enterText(find.widgetWithText(TextField, 'Residential address'), 'Jalan Kayu');
    await _tap(tester, find.text('Save particulars'));
    expect(find.textContaining('Enter the full residential address'), findsWidgets);
    expect(api.inPerson, isEmpty);
    await tester.enterText(find.widgetWithText(TextField, 'Residential address'), '8 Jalan Kayu #04-11');
    await _tap(tester, find.text('Save particulars'));

    expect(api.inPerson.single, {
      'legalName': 'Tan Wei Ling',
      'idType': 'NRIC',
      'idNumber': 'S1234567D',
      'nationality': 'Singapore',
      'dateOfBirth': '1990-04-02',
      'address': '8 Jalan Kayu #04-11',
      'pepDeclared': false,
      'pepDetails': null,
    });
    expect(find.byType(CddCaseScreen), findsOneWidget);
    expect(find.text('Sent by the client, 30 Oct 2026, 2:14 pm'), findsOneWidget);
  });

  testWidgets('the agent checks the ID, assesses the risk and completes a locked record', (tester) async {
    final api = _Api(_case(status: 'NEEDS_REVIEW', submitted: true, decision: 'NOT_A_MATCH'));
    await _show(tester, CddCaseScreen(id: 'case-1', api: api));
    expect(find.text('2 of 5 steps done'), findsOneWidget);
    expect(find.text('1 possible match ruled out, UN 2026-10-28, SG 2026-08-26'), findsOneWidget);
    expect(find.text('Assess risk'), findsNothing, reason: 'the ID check comes first');

    await _tap(tester, find.text('I’ve seen the original ID'));
    expect(find.text('ends 567A'), findsOneWidget);
    await _tap(tester, find.text('It matches'));
    await _tap(tester, find.text('Assess risk'));
    expect(find.byType(CddRiskScreen), findsOneWidget);
    final save = find.widgetWithText(FilledButton, 'Save assessment');
    expect(tester.widget<FilledButton>(save).onPressed, isNull, reason: 'every question needs an answer');
    for (final no in find.text('No').evaluate().toList()) {
      await tester.tap(find.byWidget(no.widget));
    }
    await tester.pumpAndSettle();
    expect(find.text('Standard risk'), findsOneWidget);
    await _tap(tester, save);
    expect(api.risks.single, {'pep': false, 'cash': false});

    expect(find.text('Standard risk'), findsOneWidget);
    await _tap(tester, find.text('Complete due diligence'));
    await _tap(tester, find.widgetWithText(FilledButton, 'Complete'));
    expect(api.completions, 1);
    expect(find.text('Client verified'), findsOneWidget);
    expect(find.text('ab12cd34…9f9f'), findsOneWidget);
    expect(find.text('DD-1A2B3C4D'), findsOneWidget);

    await _tap(tester, find.text('Done'));
    expect(find.text('View record'), findsOneWidget);
    await tester.drag(find.byType(Scrollable).first, const Offset(0, 2000));
    await tester.pumpAndSettle();
    expect(find.text('All 5 steps done'), findsOneWidget);
    expect(find.text('Complete due diligence'), findsNothing);
  });

  testWidgets('particulars that fail a newer rule are sent back to the client to correct', (tester) async {
    final api = _Api(_case(status: 'NEEDS_REVIEW', submitted: true, decision: 'NOT_A_MATCH', problem: {
      'field': 'nationality',
      'message': 'Choose the nationality from the list',
    }));
    await _show(tester, CddCaseScreen(id: 'case-1', api: api));
    expect(find.text('Needs correcting: Choose the nationality from the list'), findsOneWidget);
    expect(find.text('I’ve seen the original ID'), findsNothing, reason: 'nothing after the particulars can be relied on');
    expect(find.text('0 of 5 steps done'), findsOneWidget);

    await _tap(tester, find.text('Ask for corrected details'));
    await _tap(tester, find.text('Ask again'));
    expect(api.corrections, [null], reason: 'the rule is the reason');
    expect(api.emailed, 1);
    expect(find.textContaining('Waiting for Wei Ling'), findsOneWidget);
  });

  testWidgets('an agent sends back particulars that do not match the original ID, with a reason', (tester) async {
    final api = _Api(_case(status: 'NEEDS_REVIEW', submitted: true, decision: 'NOT_A_MATCH'));
    await _show(tester, CddCaseScreen(id: 'case-1', api: api));
    await _tap(tester, find.text('I’ve seen the original ID'));
    await _tap(tester, find.text('It doesn’t match the ID'));
    await tester.enterText(find.widgetWithText(TextField, 'Reason'), 'Date of birth on the card is 1991');
    await _tap(tester, find.widgetWithText(FilledButton, 'Continue'));
    await _tap(tester, find.text('Ask again'));
    expect(api.corrections, ['Date of birth on the card is 1991']);
    expect(api.emailed, 1);
  });

  testWidgets('a politically exposed person is shown as one, and confirming them raises the risk', (tester) async {
    final json = _case(status: 'NEEDS_REVIEW', submitted: true, idSighted: true);
    final run = (json['screeningRuns'] as List).first as Map<String, dynamic>;
    run['candidates'] = [
      {
        'id': 'pep-1',
        'source': 'PEP',
        'reference': 'Dilisense abc',
        'matchedName': 'Tan Wei Ling',
        'score': 0.98,
        'details': {'names': ['Tan Wei Ling'], 'birthYears': [1990], 'nationalities': ['SG'], 'positions': ['Member of Parliament']},
        'decision': null,
        'reason': null,
      },
    ];
    final api = _Api(json);
    await _show(tester, CddCaseScreen(id: 'case-1', api: api));
    expect(find.text('Sanctions and PEP screening'), findsOneWidget);
    expect(find.text('POSSIBLE PEP, 98%'), findsOneWidget);
    expect(find.text('Member of Parliament'), findsOneWidget);
    await _tap(tester, find.widgetWithText(FilledButton, 'Decide'));
    expect(find.text('PEP record'), findsOneWidget);
    await tester.tap(find.text('Yes'));
    await tester.pump();
    expect(find.textContaining('The client is then higher risk'), findsOneWidget);
    expect(find.textContaining('This stops the deal'), findsNothing);

    (run['candidates'] as List).first['decision'] = 'CONFIRMED_MATCH';
    await tester.pumpWidget(MaterialApp(theme: buildKiviloTheme(), home: CddRiskScreen(item: CddCase.fromJson(json), api: api)));
    await tester.pumpAndSettle();
    final pepAnswer = tester.widgetList<KiviloSegmentedControl<bool>>(find.byType(KiviloSegmentedControl<bool>)).first;
    expect(pepAnswer.value, isTrue, reason: 'a confirmed PEP answers the PEP question');
  });

  testWidgets('a completed case downloads its record for CEA', (tester) async {
    final api = _Api(_case(status: 'COMPLETE', submitted: true, decision: 'NOT_A_MATCH', idSighted: true, risk: 'STANDARD'));
    final pdf = _PdfFile(File('${Directory.systemTemp.path}/record.pdf'));
    await _show(tester, CddCompletedScreen(item: CddCase.fromJson(api.json), api: api, pdf: pdf));
    await _tap(tester, find.text('Download record for CEA'));
    expect(api.records, 1);
    expect(pdf.requested, ('https://storage.example/record.pdf', 'Kivilo due diligence DD-1A2B3C4D'));
  });

  testWidgets('the Free plan’s client checks left show on the list, and none left stops a new one', (tester) async {
    final api = _Api(_case())..freeChecksLeft = 2;
    await _show(tester, CddListScreen(api: api));
    expect(find.text('Free plan: 2 of 3 client checks left.'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Start a deal')).onPressed, isNotNull);

    await tester.pumpWidget(const SizedBox());
    await _show(tester, CddListScreen(api: _Api(_case())..freeChecksLeft = 0));
    expect(find.text('The Free plan includes 3 client checks per agent, and all 3 are used.'), findsOneWidget);
    expect(tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Start a deal')).onPressed, isNull);

    await tester.pumpWidget(const SizedBox());
    await _show(tester, CddListScreen(api: _Api(_case())));
    expect(find.textContaining('client checks left'), findsNothing, reason: 'Pro has no limit');
  });

  testWidgets(
    'corporate ENTITY case shows BO1 open match across latestRunsBySubject, compares against BO1, and displays entity particulars',
    (tester) async {
      final entityJson = <String, dynamic>{
        'id': 'case-entity-1',
        'reference': 'DD-CORP0001',
        'status': 'NEEDS_REVIEW',
        'clientRole': 'TENANT',
        'riskQuestions': _questions,
        'riskAssessment': null,
        'completedAt': null,
        'contentHash': null,
        'canApproveHighRisk': false,
        'isSoleProprietor': false,
        'client': {'id': 'client-e1', 'name': 'Acme Pte Ltd', 'email': 'ops@acme.sg'},
        'particulars': {
          'kind': 'ENTITY',
          'legalName': 'Acme Pte Ltd',
          'idType': 'COMPANY_REGISTRATION',
          'idNumber': '*****234X',
          'nationality': 'Singapore',
          'dateOfBirth': null,
          'address': '10 Marina Blvd #39-01, Singapore 018983',
          'occupation': 'Real estate investment',
          'pepDeclared': false,
          'pepDetails': null,
          'submittedInPerson': false,
          'submittedAt': '2026-10-30T06:14:00.000Z',
          'idSighted': false,
          'entityDetails': {
            'entityName': 'Acme Pte Ltd',
            'registrationNumberMasked': '*****234X',
            'registeredAddress': '10 Marina Blvd #39-01, Singapore 018983',
            'incorporationDate': '2018-05-15',
            'countryOfIncorporation': 'Singapore',
            'businessActivity': 'Real estate investment',
            'entityType': 'COMPANY',
            'representativeAuthorised': true,
            'representativeName': 'Lim Jia Hui',
            'seniorManagement': [
              {
                'designation': 'Director',
                'fullName': 'Lim Jia Hui',
                'idNumberMasked': '*****888K',
                'nationality': 'Singapore',
              },
            ],
          },
        },
        'beneficialOwners': [
          {
            'id': 'bo-1',
            'legalName': 'Tan Wei Ming',
            'idType': 'NRIC',
            'idNumber': '*****111A',
            'nationality': 'Singapore',
            'dateOfBirth': '1982-07-14',
            'ownershipPercent': 60,
            'pepDeclared': false,
          },
          {
            'id': 'bo-2',
            'legalName': 'Lee Mei Ling',
            'idType': 'PASSPORT',
            'idNumber': '*****222B',
            'nationality': 'Malaysia',
            'dateOfBirth': '1986-03-20',
            'ownershipPercent': 40,
            'pepDeclared': false,
          },
        ],
        // Newest run is BO2 (clear), followed by BO1 (has an open PEP match),
        // followed by primary entity run (clear), plus an older superseded BO1 run.
        'screeningRuns': [
          {
            'ranAt': '2026-10-30T06:16:00.000Z',
            'beneficialOwnerId': 'bo-2',
            'subjectName': 'Lee Mei Ling',
            'listVersions': [
              {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
              {'source': 'PEP', 'publishedAt': null},
            ],
            'candidates': [],
          },
          {
            'ranAt': '2026-10-30T06:15:30.000Z',
            'beneficialOwnerId': 'bo-1',
            'subjectName': 'Tan Wei Ming',
            'listVersions': [
              {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
              {'source': 'PEP', 'publishedAt': null},
            ],
            'candidates': [
              {
                'id': 'match-bo1',
                'source': 'PEP',
                'reference': 'PEP-991',
                'matchedName': 'TAN WEI MING',
                'score': 0.96,
                'details': {
                  'names': ['TAN WEI MING'],
                  'birthYears': [1982],
                  'nationalities': ['Singapore'],
                  'positions': ['Board Member'],
                },
                'decision': null,
                'reason': null,
              },
            ],
          },
          {
            'ranAt': '2026-10-30T06:15:00.000Z',
            'beneficialOwnerId': null,
            'subjectName': 'Acme Pte Ltd',
            'listVersions': [
              {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
              {'source': 'SG', 'publishedAt': '2026-08-26'},
            ],
            'candidates': [],
          },
          {
            'ranAt': '2026-10-29T06:15:00.000Z',
            'beneficialOwnerId': 'bo-1',
            'subjectName': 'Tan Wei Ming',
            'listVersions': [
              {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
            ],
            'candidates': [
              {
                'id': 'match-bo1-old',
                'source': 'UN',
                'reference': 'OLD.1',
                'matchedName': 'OLD MATCH',
                'score': 0.85,
                'details': {'names': ['OLD MATCH'], 'birthYears': [1970], 'nationalities': ['SG']},
                'decision': null,
                'reason': null,
              },
            ],
          },
        ],
      };

      final parsed = CddCase.fromJson(entityJson);
      expect(parsed.latestRunsBySubject.length, 3);
      expect(parsed.openMatches.map((m) => m.id).toList(), ['match-bo1']);
      final bo1Subject = parsed.subjectForMatch(parsed.openMatches.single);
      expect(bo1Subject.name, 'Tan Wei Ming');
      expect(bo1Subject.dateOfBirth, '1982-07-14');
      expect(bo1Subject.nationality, 'Singapore');
      expect(bo1Subject.isBeneficialOwner, isTrue);

      final api = _Api(entityJson);
      await _show(tester, CddCaseScreen(id: 'case-entity-1', api: api));

      expect(find.text('1 possible match to decide'), findsOneWidget);
      expect(find.text('Beneficial owner: Tan Wei Ming'), findsOneWidget);

      await _tap(tester, find.widgetWithText(FilledButton, 'Decide'));
      expect(find.text('Is this the beneficial owner?'), findsOneWidget);
      expect(find.text('Tan Wei Ming'), findsWidgets);
      expect(find.text('Born 14 Jul 1982'), findsOneWidget);
      await _tap(tester, find.text('Cancel'));

      await _tap(tester, find.text('I’ve seen the original ID'));
      expect(find.text('ends 234X'), findsOneWidget);
      expect(find.text('ends 111A'), findsOneWidget);
      expect(find.text('ends 222B'), findsOneWidget);
      await _tap(tester, find.text('Cancel'));

      await tester.scrollUntilVisible(
        find.text('Beneficial owners'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Entity name'), findsOneWidget);
      expect(find.text('UEN / Reg. No.'), findsOneWidget);
      expect(find.text('Company'), findsOneWidget);
      expect(find.text('Lim Jia Hui (authorised)'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('60%'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('60%'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Senior management'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Director'), findsOneWidget);

      // Confirming PEP on BO1 (not runs.first) locks CddRiskScreen PEP answer to Yes.
      final runs = entityJson['screeningRuns'] as List;
      ((runs[1] as Map)['candidates'] as List).first['decision'] = 'CONFIRMED_MATCH';
      final confirmedCase = CddCase.fromJson(entityJson);
      expect(confirmedCase.hasConfirmedPep, isTrue);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildKiviloTheme(),
          home: CddRiskScreen(item: confirmedCase, api: api),
        ),
      );
      await tester.pumpAndSettle();
      final pepAnswer = tester
          .widgetList<KiviloSegmentedControl<bool>>(
            find.byType(KiviloSegmentedControl<bool>),
          )
          .first;
      expect(pepAnswer.value, isTrue);
      expect(pepAnswer.onChanged, isNull);
    },
  );

  testWidgets(
    'HIGHER risk gates completion on approval, respects canApproveHighRisk and isSoleProprietor, and displays approval on completed screen',
    (tester) async {
      Map<String, dynamic> higherRiskCase({
        required bool canApproveHighRisk,
        required bool isSoleProprietor,
        String? approvedAt,
        String? approvedBy,
        String status = 'NEEDS_REVIEW',
      }) {
        final json = _case(
          status: status,
          submitted: true,
          decision: 'NOT_A_MATCH',
          idSighted: true,
          risk: 'HIGHER',
        );
        json['canApproveHighRisk'] = canApproveHighRisk;
        json['isSoleProprietor'] = isSoleProprietor;
        final risk = Map<String, dynamic>.from(json['riskAssessment'] as Map);
        risk['approvedAt'] = approvedAt;
        risk['approvedBy'] = approvedBy;
        json['riskAssessment'] = risk;
        return json;
      }

      // 1. Ordinary agent cannot approve: button hidden, calm notice shown, Complete hidden.
      final blockedApi = _Api(
        higherRiskCase(canApproveHighRisk: false, isSoleProprietor: false),
      );
      await _show(tester, CddCaseScreen(id: 'case-1', api: blockedApi));
      expect(find.text('3 of 5 steps done'), findsOneWidget);
      expect(
        find.text('Higher risk: prior approval required before completing'),
        findsOneWidget,
      );
      expect(
        find.text(
          'Ask your agency owner or manager to approve this higher-risk case before completing.',
        ),
        findsOneWidget,
      );
      expect(find.text('Approve higher-risk case'), findsNothing);
      expect(find.text('Complete due diligence'), findsNothing);

      // 2. Sole proprietor can approve: primary pink FilledButton pre-fills Sole Proprietor designation.
      final soleApi = _Api(
        higherRiskCase(canApproveHighRisk: true, isSoleProprietor: true),
      );
      await tester.pumpWidget(const SizedBox());
      await _show(tester, CddCaseScreen(id: 'case-1', api: soleApi));
      final approveBtn = find.widgetWithText(
        FilledButton,
        'Approve higher-risk case',
      );
      expect(approveBtn, findsOneWidget);
      expect(find.text('Complete due diligence'), findsNothing);

      await _tap(tester, approveBtn);
      final designationField = find.widgetWithText(
        TextField,
        'Approver designation',
      );
      expect(
        tester.widget<TextField>(designationField).controller!.text,
        'Sole Proprietor / Designated Officer',
      );
      await _tap(tester, find.widgetWithText(FilledButton, 'Approve'));
      expect(
        soleApi.approvals.single.designation,
        'Sole Proprietor / Designated Officer',
      );
      expect(find.text('Complete due diligence'), findsOneWidget);

      // 3. Agency owner/manager (not sole proprietor) pre-fills Key Executive Officer.
      final keoApi = _Api(
        higherRiskCase(canApproveHighRisk: true, isSoleProprietor: false),
      );
      await tester.pumpWidget(const SizedBox());
      await _show(tester, CddCaseScreen(id: 'case-1', api: keoApi));
      await _tap(
        tester,
        find.widgetWithText(FilledButton, 'Approve higher-risk case'),
      );
      expect(
        tester
            .widget<TextField>(
              find.widgetWithText(TextField, 'Approver designation'),
            )
            .controller!
            .text,
        'Key Executive Officer',
      );
      await _tap(tester, find.text('Cancel'));

      // 4. Completed HIGHER risk screen displays Approved by and Approved on.
      final completedJson = higherRiskCase(
        canApproveHighRisk: true,
        isSoleProprietor: false,
        approvedAt: '2026-10-31T04:00:00.000Z',
        approvedBy: 'Agency Owner',
        status: 'COMPLETE',
      );
      await tester.pumpWidget(const SizedBox());
      await _show(
        tester,
        CddCompletedScreen(item: CddCase.fromJson(completedJson), api: keoApi),
      );
      expect(find.text('Approved by'), findsOneWidget);
      expect(find.text('Agency Owner'), findsOneWidget);
      expect(find.text('Approved on'), findsOneWidget);
    },
  );

  testWidgets(
    'Start a deal sends active team agencyId by default and omits it when Personal is explicitly selected',
    (tester) async {
      final api = _Api(_case())
        ..workspacePref = 'agency-team-1'
        ..activeAgencies = const [
          AgencySummary(
            id: 'agency-team-1',
            name: 'Cairnhill Realty',
            role: 'AGENT',
            memberCount: 5,
          ),
        ];
      await _show(tester, CddListScreen(api: api));
      await _tap(tester, find.text('Start a deal'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Client’s name'),
        'Lim Mei',
      );
      await _tap(tester, find.widgetWithText(FilledButton, 'Start'));

      expect(api.started.single['agencyId'], 'agency-team-1');
      expect(api.started.single.containsKey('personal'), isFalse);

      // Explicit personal workspace sends personal: true (bool) and no agencyId.
      final personalApi = _Api(_case())
        ..workspacePref = 'agency-team-1'
        ..activeAgencies = const [
          AgencySummary(
            id: 'agency-team-1',
            name: 'Cairnhill Realty',
            role: 'AGENT',
            memberCount: 5,
          ),
        ];
      await tester.pumpWidget(const SizedBox());
      await _show(tester, CddListScreen(api: personalApi, personal: true));
      await _tap(tester, find.text('Start a deal'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Client’s name'),
        'Tan Ah Kow',
      );
      await _tap(tester, find.widgetWithText(FilledButton, 'Start'));

      expect(personalApi.started.single.containsKey('agencyId'), isFalse);
      expect(personalApi.started.single['personal'], isTrue);

      // Switching Team dropdown from a team to Personal also sends personal: true and no agencyId.
      final switchedApi = _Api(_case())
        ..workspacePref = 'agency-team-1'
        ..activeAgencies = const [
          AgencySummary(
            id: 'agency-team-1',
            name: 'Cairnhill Realty',
            role: 'AGENT',
            memberCount: 5,
          ),
        ];
      await tester.pumpWidget(const SizedBox());
      await _show(tester, CddListScreen(api: switchedApi));
      await _tap(tester, find.text('Start a deal'));
      await _tap(tester, find.text('Cairnhill Realty'));
      await _tap(tester, find.text('Personal'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Client’s name'),
        'Lee Siew Lan',
      );
      await _tap(tester, find.widgetWithText(FilledButton, 'Start'));

      expect(switchedApi.started.single.containsKey('agencyId'), isFalse);
      expect(switchedApi.started.single['personal'], isTrue);
    },
  );

  testWidgets(
    'CddRiskScreen supports 1-tap Mark all 29 No, red-flag Higher Risk + Form C/U6 ECDD + Form D ongoing review, and BO PEP lock',
    (tester) async {
      // 1. Mark all 29 indicators: No sends all 29 rf_1..rf_29 = false.
      final standardJson = _case(
        status: 'NEEDS_REVIEW',
        submitted: true,
        decision: 'NOT_A_MATCH',
        idSighted: true,
      );
      final api1 = _Api(standardJson);
      await _show(
        tester,
        CddRiskScreen(item: CddCase.fromJson(standardJson), api: api1),
      );
      for (final no in find.text('No').evaluate().toList()) {
        await tester.tap(find.byWidget(no.widget));
      }
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Mark all 29 indicators: No'));
      expect(find.text('All 29 indicators reviewed: none flagged.'), findsOneWidget);
      await _tap(tester, find.widgetWithText(FilledButton, 'Save assessment'));

      final rf1 = api1.fullRiskPayloads.single['redFlags'] as Map<String, dynamic>;
      final indicators1 = rf1['indicators'] as Map<String, bool>;
      expect(indicators1.length, 29);
      expect(indicators1.values.every((v) => v == false), isTrue);

      // 2. UCP renewal case with BO pepDeclared locks PEP to Yes, expands 29 UCP red flags,
      // toggles a red flag to Yes, fills Form U6 ECDD + Form D ongoing review, and submits.
      final ucpRenewalJson = _case(
        status: 'NEEDS_REVIEW',
        submitted: true,
        decision: 'NOT_A_MATCH',
        idSighted: true,
      );
      ucpRenewalJson['partyRelation'] = 'UNREPRESENTED_COUNTERPARTY';
      ucpRenewalJson['renewedFromCaseId'] = 'prior-case-1';
      ucpRenewalJson['beneficialOwners'] = [
        {
          'id': 'bo-pep',
          'legalName': 'Tan BO',
          'idType': 'NRIC',
          'idNumber': '*****111A',
          'nationality': 'Singapore',
          'pepDeclared': true,
        },
      ];
      final api2 = _Api(ucpRenewalJson);
      await tester.pumpWidget(const SizedBox());
      await _show(
        tester,
        CddRiskScreen(item: CddCase.fromJson(ucpRenewalJson), api: api2),
      );

      final pepControl = tester
          .widgetList<KiviloSegmentedControl<bool>>(
            find.byType(KiviloSegmentedControl<bool>),
          )
          .first;
      expect(pepControl.value, isTrue);
      expect(pepControl.onChanged, isNull);
      expect(
        find.text('Locked to Yes because a beneficial owner declared a PEP status.'),
        findsOneWidget,
      );

      // Answer second core question No (index 1, after locked PEP question).
      await _tap(tester, find.text('No').at(1));

      // Expand 29 indicators and verify UCP wording + trigger rf_1 = Yes.
      await _tap(tester, find.text('Review all 29 indicators'));
      expect(find.textContaining('Is the UCP linked to negative news'), findsOneWidget);
      final rfYesChip = find.widgetWithText(ChoiceChip, 'Yes').first;
      await _tap(tester, rfYesChip);
      // Collapse 29 indicators so STR toggle, Form U6, and Form D are immediately visible.
      await _tap(tester, find.text('Hide 29 indicators'));
      expect(find.text('STR considered'), findsOneWidget);
      expect(find.text('Reasons for risk conclusion'), findsOneWidget);
      await _tap(tester, find.text('STR considered'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Reasons for risk conclusion'),
        'Verified media report is unrelated namesake',
      );

      // Form U6 ECDD fields
      await tester.scrollUntilVisible(
        find.text('Form U6: Enhanced due diligence'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Form U6: Enhanced due diligence'), findsOneWidget);
      await _tap(tester, find.text('Investment'));
      await _tap(tester, find.widgetWithText(FilterChip, 'Personal Savings'));
      await _tap(tester, find.widgetWithText(FilterChip, 'Bank Statements'));
      await _tap(tester, find.widgetWithText(FilterChip, 'Business Ownership'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Estimated net worth (S\$)'),
        '2500000',
      );
      await _tap(
        tester,
        find.widgetWithText(FilterChip, 'Company Financial Statements'),
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Basis for higher-risk rating'),
        'BO declared PEP status',
      );
      await _tap(tester, find.text('Not recommended to proceed'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Reasons for recommendation'),
        'Pending additional wealth verification',
      );

      // Form D Ongoing Due Diligence fields
      await tester.scrollUntilVisible(
        find.text('Form D: Ongoing due diligence'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Form D: Ongoing due diligence'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'Nature of relationship'),
        '2-year lease renewal',
      );
      await _tap(tester, find.text('Updates required'));
      await tester.enterText(
        find.widgetWithText(TextField, 'Follow-up details'),
        'Collect renewed passport copy',
      );

      await _tap(tester, find.widgetWithText(FilledButton, 'Save assessment'));

      final payload = api2.fullRiskPayloads.single;
      final redFlags = payload['redFlags'] as Map<String, dynamic>;
      expect((redFlags['indicators'] as Map)['rf_1'], isTrue);
      expect(redFlags['strConsidered'], isTrue);
      expect(
        redFlags['riskConclusion'],
        'Verified media report is unrelated namesake',
      );
      final enhanced = payload['enhancedDetails'] as Map<String, dynamic>;
      expect(enhanced['transactionPurpose'], 'INVESTMENT');
      expect(enhanced['sourceOfFundsCategories'], ['Personal Savings']);
      expect(enhanced['sourceOfFundsDocuments'], ['Bank Statements']);
      expect(enhanced['sourceOfWealthCategories'], ['Business Ownership']);
      expect(enhanced['estimatedNetWorth'], '2500000');
      expect(enhanced['sourceOfWealthDocuments'], ['Company Financial Statements']);
      expect(enhanced['highRiskBasis'], 'BO declared PEP status');
      expect(enhanced['resRecommendation'], 'NOT_RECOMMENDED');
      expect(
        enhanced['resRecommendationReason'],
        'Pending additional wealth verification',
      );
      final ongoing = payload['ongoingReview'] as Map<String, dynamic>;
      expect(ongoing['natureOfRelationship'], '2-year lease renewal');
      expect(ongoing['resFollowUpAction'], 'UPDATES_REQUIRED');
      expect(ongoing['resFollowUpDetails'], 'Collect renewed passport copy');
    },
  );

  testWidgets(
    'Higher-risk approval drawer honors RES recommendation, allows declining, and requires reason on disagreement',
    (tester) async {
      final json = _case(
        status: 'NEEDS_REVIEW',
        submitted: true,
        decision: 'NOT_A_MATCH',
        idSighted: true,
        risk: 'HIGHER',
      );
      json['canApproveHighRisk'] = true;
      json['isSoleProprietor'] = false;
      final risk = Map<String, dynamic>.from(json['riskAssessment'] as Map);
      risk['enhancedDetails'] = {
        'resRecommendation': 'NOT_RECOMMENDED',
        'resRecommendationReason': 'Incomplete wealth documents',
      };
      json['riskAssessment'] = risk;

      final api = _Api(json);
      await _show(tester, CddCaseScreen(id: 'case-1', api: api));
      await _tap(
        tester,
        find.widgetWithText(FilledButton, 'Approve higher-risk case'),
      );

      expect(
        find.text('RES recommendation: Not recommended to proceed'),
        findsOneWidget,
      );
      expect(find.text('Incomplete wealth documents'), findsOneWidget);
      // Approving against NOT_RECOMMENDED disagrees with RES -> requires reason!
      expect(
        find.textContaining('differs from the RES recommendation'),
        findsOneWidget,
      );
      final approveBtn = find.widgetWithText(FilledButton, 'Approve');
      expect(tester.widget<FilledButton>(approveBtn).onPressed, isNull);

      // Switch to Do not approve -> still requires reason, alignsWithResRecommendation = true.
      await _tap(tester, find.text('Do not approve'));
      final declineBtn = find.widgetWithText(FilledButton, 'Do not approve');
      expect(tester.widget<FilledButton>(declineBtn).onPressed, isNull);
      await tester.enterText(
        find.widgetWithText(TextField, 'Reason (required)'),
        'Declined pending audited statements',
      );
      await tester.pumpAndSettle();
      await _tap(tester, declineBtn);

      expect(api.approvals.single.approved, isFalse);
      expect(api.approvals.single.alignsWithResRecommendation, isTrue);
      expect(
        api.approvals.single.reason,
        'Declined pending audited statements',
      );
      expect(
        find.text('Higher risk: not approved to proceed'),
        findsOneWidget,
      );
      expect(find.text('Complete due diligence'), findsNothing);
    },
  );

  testWidgets(
    'CddCase verifies all subjects screened, shows Confirmed PEP alongside ruled-out matches, and renders entity/BO/on-behalf particulars',
    (tester) async {
      final json = _case(
        status: 'NEEDS_REVIEW',
        submitted: true,
        decision: 'NOT_A_MATCH',
        idSighted: true,
      );
      final p = Map<String, dynamic>.from(json['particulars'] as Map);
      p['kind'] = 'ENTITY';
      p['actingCapacity'] = 'ON_BEHALF_OF_ENTITY';
      p['onBehalfOfDetails'] = {
        'entityName': 'Parent Holdings Pte Ltd',
        'authorised': true,
      };
      p['entityDetails'] = {
        'entityName': 'Acme Pte Ltd',
        'registeredAddress': '10 Marina Blvd',
        'countryOfIncorporation': 'Singapore',
        'entityType': 'COMPANY',
        'telephone': '+65 6123 4567',
        'email': 'corp@acme.sg',
        'beneficialOwnerExtras': [
          {
            'legalName': 'BO One',
            'address': '12 Orchard Rd #05-01',
            'occupation': 'Managing Director',
          },
        ],
      };
      json['particulars'] = p;
      json['beneficialOwners'] = [
        {
          'id': 'bo-1',
          'legalName': 'BO One',
          'idType': 'NRIC',
          'idNumber': '*****111A',
          'nationality': 'Singapore',
          'pepDeclared': false,
        },
        {
          'id': 'bo-2',
          'legalName': 'BO Two',
          'idType': 'NRIC',
          'idNumber': '*****222B',
          'nationality': 'Singapore',
          'pepDeclared': false,
        },
      ];
      // Only primary + bo-1 have runs; bo-2 is missing -> allSubjectsScreened must be false!
      json['screeningRuns'] = [
        {
          'ranAt': '2026-10-30T07:00:00.000Z',
          'beneficialOwnerId': null,
          'listVersions': [
            {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
          ],
          'candidates': [
            {
              'id': 'm-ruled',
              'source': 'UN',
              'reference': 'UN.1',
              'matchedName': 'OTHER',
              'score': 0.85,
              'details': const {},
              'decision': 'NOT_A_MATCH',
              'reason': 'Different DOB',
            },
          ],
        },
        {
          'ranAt': '2026-10-30T07:01:00.000Z',
          'beneficialOwnerId': 'bo-1',
          'listVersions': [
            {'source': 'PEP', 'publishedAt': null},
          ],
          'candidates': [
            {
              'id': 'm-pep',
              'source': 'PEP',
              'reference': 'PEP.1',
              'matchedName': 'BO ONE',
              'score': 0.99,
              'details': const {},
              'decision': 'CONFIRMED_MATCH',
              'reason': 'Confirmed MP',
            },
          ],
        },
      ];

      final incomplete = CddCase.fromJson(json);
      expect(incomplete.allSubjectsScreened, isFalse);

      final api = _Api(json);
      await _show(tester, CddCaseScreen(id: 'case-1', api: api));
      expect(
        find.text('Screening incomplete. Screen the remaining subjects now'),
        findsOneWidget,
      );
      expect(find.text('Screen now'), findsOneWidget);

      // Scroll to particulars and verify entity phone/email, on-behalf principal, and BO address/occupation.
      await tester.scrollUntilVisible(
        find.text('+65 6123 4567'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('+65 6123 4567'), findsOneWidget);
      expect(find.text('corp@acme.sg'), findsOneWidget);
      expect(find.text('Parent Holdings Pte Ltd'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('12 Orchard Rd #05-01'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('12 Orchard Rd #05-01'), findsOneWidget);
      expect(find.text('Managing Director'), findsOneWidget);

      // Add bo-2 run -> now allSubjectsScreened is true, and status shows BOTH Confirmed PEP and 1 ruled out!
      (json['screeningRuns'] as List).add({
        'ranAt': '2026-10-30T07:02:00.000Z',
        'beneficialOwnerId': 'bo-2',
        'listVersions': [
          {'source': 'UN', 'publishedAt': '2026-10-28T00:00:00.000Z'},
        ],
        'candidates': const [],
      });
      final completeScreen = CddCase.fromJson(json);
      expect(completeScreen.allSubjectsScreened, isTrue);
      await tester.pumpWidget(const SizedBox());
      await _show(tester, CddCaseScreen(id: 'case-1', api: _Api(json)));
      expect(
        find.text('Confirmed PEP, 1 possible match ruled out, UN 2026-10-28, PEP check'),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'Higher-risk approval passes expectedAssessmentRevision and expectedSubmissionSeq when present',
    (tester) async {
      final json = _case(
        status: 'NEEDS_REVIEW',
        submitted: true,
        decision: 'NOT_A_MATCH',
        idSighted: true,
        risk: 'HIGHER',
      );
      json['canApproveHighRisk'] = true;
      json['isSoleProprietor'] = false;
      json['submissionSeq'] = 2;
      final risk = Map<String, dynamic>.from(json['riskAssessment'] as Map);
      risk['assessmentRevision'] = 3;
      json['riskAssessment'] = risk;

      final parsed = CddCase.fromJson(json);
      expect(parsed.assessmentRevision, 3);
      expect(parsed.submissionSeq, 2);

      final api = _Api(json);
      await _show(tester, CddCaseScreen(id: 'case-1', api: api));
      await _tap(
        tester,
        find.widgetWithText(FilledButton, 'Approve higher-risk case'),
      );
      await _tap(tester, find.widgetWithText(FilledButton, 'Approve'));

      expect(api.approvals.single.expectedAssessmentRevision, 3);
      expect(api.approvals.single.expectedSubmissionSeq, 2);
    },
  );

  test('Api.startDeal and Api.approveCddCase serialize strict wire payloads', () async {
    final sent = <({String path, Map<String, dynamic> data})>[];
    final dio = Dio(BaseOptions(baseUrl: 'https://api.example'));
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          sent.add((
            path: options.path,
            data: Map<String, dynamic>.from(options.data as Map),
          ));
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              data: {'id': 'case-wire-1', 'approved': true},
            ),
          );
        },
      ),
    );
    final api = Api(dio: dio, attachAuth: false);

    // 1. Personal standalone deal sends boolean personal: true and no agencyId.
    await api.startDeal(
      clientName: 'Tan Wei Ming',
      clientRole: 'LANDLORD',
      personal: true,
    );
    expect(sent.last.path, '/api/v1/cdd');
    expect(sent.last.data['personal'], isTrue);
    expect(sent.last.data['personal'], isA<bool>());
    expect(sent.last.data.containsKey('agencyId'), isFalse);

    // 2. Tenancy-linked deal omits personal even if true is passed.
    await api.startDeal(
      clientName: 'Tan Wei Ming',
      clientRole: 'LANDLORD',
      tenancyId: 'tenancy-1',
      personal: true,
    );
    expect(sent.last.data.containsKey('personal'), isFalse);
    expect(sent.last.data['tenancyId'], 'tenancy-1');

    // 3. approveCddCase sends expectedAssessmentRevision and expectedSubmissionSeq when non-null.
    await api.approveCddCase(
      'case-wire-1',
      approved: true,
      expectedAssessmentRevision: 4,
      expectedSubmissionSeq: 2,
    );
    expect(sent.last.path, '/api/v1/cdd/case-wire-1/approve');
    expect(sent.last.data['expectedAssessmentRevision'], 4);
    expect(sent.last.data['expectedSubmissionSeq'], 2);

    // 4. approveCddCase omits them when null.
    await api.approveCddCase('case-wire-1', approved: true);
    expect(sent.last.data.containsKey('expectedAssessmentRevision'), isFalse);
    expect(sent.last.data.containsKey('expectedSubmissionSeq'), isFalse);
  });

  testWidgets(
    'NewInspectionScreen sends explicit representedRole and counterpartyUnrepresented when verifyParties is enabled',
    (tester) async {
      final api = _CheckInApi();
      await _show(
        tester,
        NewInspectionScreen(
          api: api,
          cache: _NoDraftCache(),
          offerVerification: true,
        ),
      );

      await tester.enterText(
        find.widgetWithText(TextFormField, 'Address (required)'),
        '10 Marina Blvd',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Postal code (required)'),
        '018983',
      );
      final furnished = find.text('Fully furnished');
      await tester.ensureVisible(furnished);
      await tester.pumpAndSettle();
      await tester.tap(furnished);
      await tester.pumpAndSettle();

      final landlord = find.widgetWithText(TextFormField, 'Landlord name (required)');
      await tester.ensureVisible(landlord);
      await tester.pumpAndSettle();
      await tester.enterText(landlord, 'Lim Landlord');

      final tenant = find.widgetWithText(TextFormField, 'Tenant name (required)');
      await tester.ensureVisible(tenant);
      await tester.pumpAndSettle();
      await tester.enterText(tenant, 'Tan Tenant');

      final repHeading = find.text('Who do you represent?');
      await tester.ensureVisible(repHeading);
      await tester.pumpAndSettle();
      expect(repHeading, findsOneWidget);
      expect(
        find.text('Tenant is unrepresented (verify them too)'),
        findsOneWidget,
      );

      // Switch representation to Tenant and uncheck unrepresented counterparty.
      await _tap(tester, find.text('Tenant'));
      expect(
        find.text('Landlord is unrepresented (verify them too)'),
        findsOneWidget,
      );
      await _tap(
        tester,
        find.text('Landlord is unrepresented (verify them too)'),
      );

      await _tap(tester, find.text('Create check-in'));

      expect(api.created.single['verifyParties'], isTrue);
      expect(api.created.single['representedRole'], 'TENANT');
      expect(api.created.single['counterpartyUnrepresented'], isFalse);
    },
  );
}

class _CheckInApi extends Api {
  _CheckInApi() : super(attachAuth: false);
  final created = <Map<String, dynamic>>[];

  @override
  Future<String> createInspection(Map<String, dynamic> body) async {
    created.add(body);
    return 'insp-1';
  }
}

class _NoDraftCache extends ReadCache {
  @override
  Future<Object?> read(String key) async => null;

  @override
  Future<bool> write(String key, Object? value) async => true;

  @override
  Future<void> remove(String key) async {}
}

class _PdfFile extends ReportPdfFile {
  _PdfFile(this.file);
  final File file;
  (String, String)? requested;

  @override
  Future<File> download(String url, String name) async {
    requested = (url, name);
    return file;
  }
}