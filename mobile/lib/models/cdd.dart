import 'countries.dart';

/// CEA customer due diligence for one client of one deal (plans/compliance-pack.md).
class CddCaseSummary {
  const CddCaseSummary({
    required this.id,
    required this.status,
    required this.clientRole,
    required this.clientName,
    required this.property,
    required this.openMatches,
    required this.screened,
    this.particularsIn = false,
    this.idSighted = false,
    this.riskAssessed = false,
    this.needsCorrection = false,
    this.partyRelation = 'CLIENT',
    this.approvedAt,
    this.renewedFromCaseId,
    this.isHdbExemptHint = false,
  });

  final String id;
  final String status;
  final String clientRole;
  final String clientName;
  final String? property;
  final int openMatches;
  final bool screened;
  final bool particularsIn;
  final bool idSighted;
  final bool riskAssessed;

  /// The stored particulars fail a rule and must be sent again.
  final bool needsCorrection;
  final String partyRelation;
  final DateTime? approvedAt;
  final String? renewedFromCaseId;
  final bool isHdbExemptHint;

  /// The five review steps done, the same rule the case screen draws.
  int get stepsDone => needsCorrection
      ? 0
      : [
          particularsIn,
          idSighted,
          screened && openMatches == 0 && status != 'ESCALATED',
          riskAssessed,
          status == 'COMPLETE',
        ].where((done) => done).length;

  factory CddCaseSummary.fromJson(Map<String, dynamic> json) => CddCaseSummary(
    id: json['id'] as String,
    status: json['status'] as String,
    clientRole: json['clientRole'] as String,
    clientName: json['clientName'] as String,
    property: json['property'] as String?,
    openMatches: (json['openMatches'] as num?)?.toInt() ?? 0,
    screened: json['screened'] as bool? ?? false,
    particularsIn: json['particularsIn'] as bool? ?? false,
    idSighted: json['idSighted'] as bool? ?? false,
    riskAssessed: json['riskAssessed'] as bool? ?? false,
    needsCorrection: json['needsCorrection'] as bool? ?? false,
    partyRelation: json['partyRelation'] as String? ?? 'CLIENT',
    approvedAt: DateTime.tryParse(json['approvedAt'] as String? ?? ''),
    renewedFromCaseId: json['renewedFromCaseId'] as String?,
    isHdbExemptHint: json['isHdbExemptHint'] as bool? ?? false,
  );
}

class CddBeneficialOwner {
  const CddBeneficialOwner({
    required this.id,
    required this.legalName,
    required this.idType,
    required this.idNumber,
    required this.nationality,
    this.dateOfBirth,
    this.address,
    this.occupation,
    this.ownershipPercent,
    this.pepDeclared = false,
  });

  final String id;
  final String legalName;
  final String idType;

  /// Always masked by the server: only the last four characters are ever sent.
  final String idNumber;
  final String nationality;
  final String? dateOfBirth;
  final String? address;
  final String? occupation;
  final double? ownershipPercent;
  final bool pepDeclared;

  factory CddBeneficialOwner.fromJson(Map<String, dynamic> json) =>
      CddBeneficialOwner(
        id: json['id'] as String,
        legalName: json['legalName'] as String,
        idType: json['idType'] as String,
        idNumber: json['idNumber'] as String,
        nationality: json['nationality'] as String,
        dateOfBirth: json['dateOfBirth'] as String?,
        address: json['address'] as String?,
        occupation: json['occupation'] as String?,
        ownershipPercent: (json['ownershipPercent'] as num?)?.toDouble(),
        pepDeclared: json['pepDeclared'] as bool? ?? false,
      );
}

/// The primary client or beneficial owner a screening run or match belongs to.
typedef CddScreeningSubject = ({
  String label,
  String name,
  String? dateOfBirth,
  String? nationality,
  String? idLabel,
  bool isBeneficialOwner,
});

class CddParticulars {
  const CddParticulars({
    required this.legalName,
    required this.idType,
    required this.idNumber,
    required this.nationality,
    required this.dateOfBirth,
    required this.address,
    required this.pepDeclared,
    required this.pepDetails,
    required this.submittedInPerson,
    required this.idSighted,
    this.kind = 'INDIVIDUAL',
    this.entityDetails,
    this.submittedAt,
    this.idSightedAt,
    this.occupation,
    this.actingCapacity = 'SELF',
    this.onBehalfOfDetails,
  });

  final String kind;
  final Map<String, dynamic>? entityDetails;
  final String legalName;
  final String idType;

  /// Always masked by the server: only the last four characters are ever sent.
  final String idNumber;
  final String nationality;
  final String? dateOfBirth;
  final String address;
  final bool pepDeclared;
  final String? pepDetails;
  final bool submittedInPerson;
  final bool idSighted;
  final DateTime? submittedAt;
  final DateTime? idSightedAt;
  final String? occupation;
  final String actingCapacity;
  final Map<String, dynamic>? onBehalfOfDetails;

  bool get isEntity => kind == 'ENTITY' || kind == 'COMPANY';

  factory CddParticulars.fromJson(Map<String, dynamic> json) => CddParticulars(
    kind: json['kind'] as String? ?? 'INDIVIDUAL',
    entityDetails: (json['entityDetails'] as Map?)?.cast<String, dynamic>(),
    legalName: json['legalName'] as String,
    idType: json['idType'] as String,
    idNumber: json['idNumber'] as String,
    nationality: json['nationality'] as String,
    dateOfBirth: json['dateOfBirth'] as String?,
    address: json['address'] as String,
    pepDeclared: json['pepDeclared'] as bool? ?? false,
    pepDetails: json['pepDetails'] as String?,
    submittedInPerson: json['submittedInPerson'] as bool? ?? false,
    idSighted: json['idSighted'] as bool? ?? false,
    submittedAt: DateTime.tryParse(json['submittedAt'] as String? ?? ''),
    idSightedAt: DateTime.tryParse(json['idSightedAt'] as String? ?? ''),
    occupation: json['occupation'] as String?,
    actingCapacity: json['actingCapacity'] as String? ?? 'SELF',
    onBehalfOfDetails: (json['onBehalfOfDetails'] as Map?)
        ?.cast<String, dynamic>(),
  );
}

/// A listed person or entity close enough to the client for the agent to decide on.
class CddMatch {
  const CddMatch({
    required this.id,
    required this.source,
    required this.reference,
    required this.matchedName,
    required this.score,
    required this.listedNames,
    required this.birthYears,
    required this.nationalities,
    required this.decision,
    required this.reason,
    this.positions = const [],
  });

  /// For a politically exposed person: the positions they hold or held.
  final List<String> positions;

  bool get pep => source == 'PEP';

  final String id;
  final String source;
  final String reference;
  final String matchedName;
  final double score;
  final List<String> listedNames;
  final List<int> birthYears;
  final List<String> nationalities;
  final String? decision;
  final String? reason;

  factory CddMatch.fromJson(Map<String, dynamic> json) {
    final details = (json['details'] as Map?)?.cast<String, dynamic>() ?? const {};
    return CddMatch(
      id: json['id'] as String,
      source: json['source'] as String,
      reference: json['reference'] as String,
      matchedName: json['matchedName'] as String,
      score: (json['score'] as num).toDouble(),
      listedNames: [for (final name in details['names'] as List? ?? const []) name as String],
      birthYears: [for (final year in details['birthYears'] as List? ?? const []) (year as num).toInt()],
      nationalities: [for (final country in details['nationalities'] as List? ?? const []) country as String],
      decision: json['decision'] as String?,
      reason: json['reason'] as String?,
      positions: [for (final position in details['positions'] as List? ?? const []) position as String],
    );
  }
}

class CddScreeningRun {
  const CddScreeningRun({
    required this.ranAt,
    required this.lists,
    required this.matches,
    this.beneficialOwnerId,
    this.subjectName,
  });

  final DateTime ranAt;

  /// The source and publication date of every list checked, e.g. "UN 2026-10-28".
  final List<String> lists;
  final List<CddMatch> matches;
  final String? beneficialOwnerId;
  final String? subjectName;

  factory CddScreeningRun.fromJson(Map<String, dynamic> json) => CddScreeningRun(
    ranAt: DateTime.parse(json['ranAt'] as String),
    beneficialOwnerId: json['beneficialOwnerId'] as String?,
    subjectName: json['subjectName'] as String?,
    lists: [
      for (final version in json['listVersions'] as List? ?? const [])
        if ((version as Map)['source'] == 'PEP')
          'PEP check'
        else
          [
            version['source'],
            if (version['publishedAt'] != null) (version['publishedAt'] as String).substring(0, 10),
          ].join(' '),
    ],
    matches: [
      for (final match in json['candidates'] as List? ?? const [])
        CddMatch.fromJson((match as Map).cast<String, dynamic>()),
    ],
  );
}

class CddCase {
  const CddCase({
    required this.id,
    required this.status,
    required this.clientRole,
    required this.clientName,
    required this.clientEmail,
    required this.particulars,
    required this.runs,
    this.beneficialOwners = const [],
    this.canApproveHighRisk = false,
    this.isSoleProprietor = false,
    this.reference = '',
    this.riskLevel,
    this.riskAssessedAt,
    this.riskAnswers = const {},
    this.riskRedFlags,
    this.riskEnhancedDetails,
    this.riskOngoingReview,
    this.riskQuestions = const [],
    this.completedAt,
    this.contentHash,
    this.requestedAt,
    this.particularsProblem,
    this.partyRelation = 'CLIENT',
    this.approvedAt,
    this.approvedBy,
    this.renewedFromCaseId,
    this.isHdbExemptHint = false,
    this.assessmentRevision,
    this.submissionSeq,
  });

  /// What is wrong with the stored particulars under today's rules, if anything.
  final ParticularsProblem? particularsProblem;

  /// When the form was last emailed to the client.
  final DateTime? requestedAt;

  final String id;
  final String reference;

  /// STANDARD or HIGHER once the risk checklist is answered.
  final String? riskLevel;
  final DateTime? riskAssessedAt;
  final Map<String, Object?> riskAnswers;
  final Map<String, dynamic>? riskRedFlags;
  final Map<String, dynamic>? riskEnhancedDetails;
  final Map<String, dynamic>? riskOngoingReview;

  /// The checklist the server asks today, in order.
  final List<CddRiskQuestion> riskQuestions;
  final DateTime? completedAt;

  /// SHA-256 of the locked record, set at completion.
  final String? contentHash;
  final String status;
  final String clientRole;
  final String clientName;
  final String? clientEmail;
  final CddParticulars? particulars;
  final List<CddBeneficialOwner> beneficialOwners;
  final bool canApproveHighRisk;
  final bool isSoleProprietor;

  /// Newest first.
  final List<CddScreeningRun> runs;
  final String partyRelation;
  final DateTime? approvedAt;
  final String? approvedBy;
  final String? renewedFromCaseId;
  final bool isHdbExemptHint;
  final int? assessmentRevision;
  final int? submissionSeq;

  /// Newest screening run per subject (`__PRIMARY__` or beneficial owner id),
  /// preserving order. Mirrors backend `countOpenMatchesAcrossSubjects`.
  List<CddScreeningRun> get latestRunsBySubject {
    final seen = <String>{};
    final latest = <CddScreeningRun>[];
    for (final run in runs) {
      final key = run.beneficialOwnerId ?? '__PRIMARY__';
      if (seen.add(key)) {
        latest.add(run);
      }
    }
    return latest;
  }

  /// True when the primary subject and every active beneficial owner each have
  /// a screening run in [latestRunsBySubject].
  bool get allSubjectsScreened {
    final covered = <String>{
      for (final run in latestRunsBySubject)
        run.beneficialOwnerId ?? '__PRIMARY__',
    };
    if (!covered.contains('__PRIMARY__')) return false;
    for (final bo in beneficialOwners) {
      if (!covered.contains(bo.id)) return false;
    }
    return true;
  }

  String? get resRecommendation =>
      riskEnhancedDetails?['resRecommendation'] as String?;

  Map<String, dynamic>? get riskApproval =>
      (riskEnhancedDetails?['approval'] as Map?)?.cast<String, dynamic>();

  List<CddMatch> get openMatches => [
    for (final run in latestRunsBySubject)
      for (final match in run.matches)
        if (match.decision == null) match,
  ];

  List<CddMatch> get ruledOut => [
    for (final run in latestRunsBySubject)
      for (final match in run.matches)
        if (match.decision == 'NOT_A_MATCH') match,
  ];

  bool get hasConfirmedPep => latestRunsBySubject.any(
    (run) => run.matches.any(
      (match) => match.pep && match.decision == 'CONFIRMED_MATCH',
    ),
  );

  List<String> get latestLists {
    final seen = <String>{};
    final result = <String>[];
    for (final run in latestRunsBySubject) {
      for (final list in run.lists) {
        if (seen.add(list)) {
          result.add(list);
        }
      }
    }
    return result;
  }

  CddScreeningSubject subjectForRun(CddScreeningRun run) {
    final boId = run.beneficialOwnerId;
    if (boId != null) {
      for (final bo in beneficialOwners) {
        if (bo.id == boId) {
          return (
            label: 'Beneficial owner',
            name: bo.legalName,
            dateOfBirth: bo.dateOfBirth,
            nationality: bo.nationality,
            idLabel: '${bo.idType} ${bo.idNumber}',
            isBeneficialOwner: true,
          );
        }
      }
      return (
        label: 'Beneficial owner',
        name: run.subjectName ?? clientName,
        dateOfBirth: null,
        nationality: null,
        idLabel: null,
        isBeneficialOwner: true,
      );
    }
    final p = particulars;
    final isEntity = p?.isEntity ?? false;
    return (
      label: isEntity ? 'Entity' : 'Your client',
      name: p?.legalName ?? run.subjectName ?? clientName,
      dateOfBirth: p?.dateOfBirth,
      nationality: p?.nationality,
      idLabel: p == null ? null : '${p.idType} ${p.idNumber}',
      isBeneficialOwner: false,
    );
  }

  CddScreeningSubject subjectForMatch(CddMatch match) {
    for (final run in latestRunsBySubject) {
      if (run.matches.any((candidate) => candidate.id == match.id)) {
        return subjectForRun(run);
      }
    }
    for (final run in runs) {
      if (run.matches.any((candidate) => candidate.id == match.id)) {
        return subjectForRun(run);
      }
    }
    final p = particulars;
    final isEntity = p?.isEntity ?? false;
    return (
      label: isEntity ? 'Entity' : 'Your client',
      name: p?.legalName ?? clientName,
      dateOfBirth: p?.dateOfBirth,
      nationality: p?.nationality,
      idLabel: p == null ? null : '${p.idType} ${p.idNumber}',
      isBeneficialOwner: false,
    );
  }

  factory CddCase.fromJson(Map<String, dynamic> json) {
    final client = (json['client'] as Map).cast<String, dynamic>();
    final particulars = json['particulars'] as Map?;
    final risk = (json['riskAssessment'] as Map?)?.cast<String, dynamic>();
    return CddCase(
      reference: json['reference'] as String? ?? '',
      riskLevel: risk?['level'] as String?,
      riskAssessedAt: DateTime.tryParse(risk?['assessedAt'] as String? ?? ''),
      riskAnswers: (risk?['answers'] as Map?)?.cast<String, Object?>() ?? const {},
      riskRedFlags: (risk?['redFlags'] as Map?)?.cast<String, dynamic>(),
      riskEnhancedDetails: (risk?['enhancedDetails'] as Map?)
          ?.cast<String, dynamic>(),
      riskOngoingReview: (risk?['ongoingReview'] as Map?)
          ?.cast<String, dynamic>(),
      riskQuestions: [
        for (final question in json['riskQuestions'] as List? ?? const [])
          CddRiskQuestion.fromJson((question as Map).cast<String, dynamic>()),
      ],
      completedAt: DateTime.tryParse(json['completedAt'] as String? ?? ''),
      contentHash: json['contentHash'] as String?,
      requestedAt: DateTime.tryParse(json['requestedAt'] as String? ?? ''),
      particularsProblem: switch (json['particularsProblem']) {
        {'field': final String field, 'message': final String message} => (field: field, message: message),
        _ => null,
      },
      partyRelation: json['partyRelation'] as String? ?? 'CLIENT',
      approvedAt: DateTime.tryParse(
        (risk?['approvedAt'] ?? json['approvedAt']) as String? ?? '',
      ),
      approvedBy: risk?['approvedBy'] as String?,
      renewedFromCaseId: json['renewedFromCaseId'] as String?,
      isHdbExemptHint: json['isHdbExemptHint'] as bool? ?? false,
      assessmentRevision:
          ((risk?['assessmentRevision'] ?? json['assessmentRevision']) as num?)
              ?.toInt(),
      submissionSeq: (json['submissionSeq'] as num?)?.toInt(),
      canApproveHighRisk: json['canApproveHighRisk'] as bool? ?? false,
      isSoleProprietor: json['isSoleProprietor'] as bool? ?? false,
      id: json['id'] as String,
      status: json['status'] as String,
      clientRole: json['clientRole'] as String,
      clientName: particulars?['legalName'] as String? ?? client['name'] as String,
      clientEmail: client['email'] as String?,
      particulars: particulars == null ? null : CddParticulars.fromJson(particulars.cast<String, dynamic>()),
      beneficialOwners: [
        for (final bo in json['beneficialOwners'] as List? ?? const [])
          CddBeneficialOwner.fromJson((bo as Map).cast<String, dynamic>()),
      ],
      runs: [
        for (final run in json['screeningRuns'] as List? ?? const [])
          CddScreeningRun.fromJson((run as Map).cast<String, dynamic>()),
      ],
    );
  }
}

class CddRiskQuestion {
  const CddRiskQuestion({required this.key, required this.text, this.help});

  final String key;
  final String text;
  final String? help;

  factory CddRiskQuestion.fromJson(Map<String, dynamic> json) => CddRiskQuestion(
    key: json['key'] as String,
    text: json['text'] as String,
    help: json['help'] as String?,
  );
}

const _idWeights = [2, 7, 6, 5, 4, 3, 2];
const _idOffsets = {'S': 0, 'T': 4, 'F': 0, 'G': 4, 'M': 3};
const _idLetters = {
  'S': 'JZIHGFEDCBA',
  'T': 'JZIHGFEDCBA',
  'F': 'XWUTRQPNMLK',
  'G': 'XWUTRQPNMLK',
  'M': 'XWUTRQPNJLK',
};

/// As printed on the document: upper case, no spaces or dashes.
String normalizeIdNumber(String idNumber) => idNumber.toUpperCase().replaceAll(RegExp(r'[\s-]'), '');

/// Why this ID number cannot be right for its type, or null when it can be. The same rule
/// as the server's `idNumberProblem` (src/lib/cdd/id-number.ts), which stays the authority:
/// NRIC and FIN numbers end in a check letter computed from the rest.
String? idNumberProblem(String idType, String idNumber) {
  final id = normalizeIdNumber(idNumber);
  if (idType == 'PASSPORT') {
    return RegExp(r'^[A-Z0-9]{5,20}$').hasMatch(id) ? null : 'Check the passport number: letters and digits only';
  }
  final parts = RegExp(r'^([STFGM])(\d{7})([A-Z])$').firstMatch(id);
  if (parts == null) {
    return 'An $idType is a letter, seven digits and a letter, like ${idType == 'NRIC' ? 'S1234567D' : 'G1234567X'}';
  }
  final prefix = parts.group(1)!;
  final digits = parts.group(2)!;
  final nric = prefix == 'S' || prefix == 'T';
  if (idType == 'NRIC' && !nric) return 'This is a FIN number. Choose FIN as the ID type';
  if (idType == 'FIN' && nric) return 'This is an NRIC number. Choose NRIC as the ID type';
  var sum = _idOffsets[prefix]!;
  for (var i = 0; i < 7; i++) {
    sum += int.parse(digits[i]) * _idWeights[i];
  }
  if (_idLetters[prefix]![sum % 11] != parts.group(3)) return 'This $idType number is not valid. Check it against the card';
  return null;
}

/// Which field a particulars problem belongs to, and what to fix.
typedef ParticularsProblem = ({String field, String message});

final _nameShape = RegExp(r"^[\p{L}\p{M}][\p{L}\p{M} .,'’@/()-]*$", unicode: true);
final _letter = RegExp(r'\p{L}', unicode: true);

/// The first problem with these particulars, field by field in the order the form asks,
/// or null. The same rules as the server's `particularsProblem`
/// (src/lib/cdd/particulars-rules.ts), which stays the authority.
ParticularsProblem? particularsProblem({
  required String legalName,
  required String idType,
  required String idNumber,
  required String? nationality,
  required DateTime? dateOfBirth,
  required String address,
  required bool pepDeclared,
  String? pepDetails,
  DateTime? today,
}) {
  final now = today ?? DateTime.now();
  final name = legalName.trim();
  if (name.length < 2 || _letter.allMatches(name).length < 2) {
    return (field: 'legalName', message: 'Enter the full name as it appears on the ID');
  }
  if (!_nameShape.hasMatch(name) || name.length > 120) {
    return (field: 'legalName', message: 'The name can only have letters, spaces and . , \' - @ / ( )');
  }

  final born = dateOfBirth;
  if (born == null) return (field: 'dateOfBirth', message: 'Enter the date of birth as it appears on the ID');
  if (born.isAfter(now)) return (field: 'dateOfBirth', message: 'The date of birth cannot be in the future');
  var age = now.year - born.year;
  if (now.month < born.month || (now.month == born.month && now.day < born.day)) age--;
  if (age < 18) return (field: 'dateOfBirth', message: 'A party to a tenancy must be at least 18');
  if (age > 120) return (field: 'dateOfBirth', message: 'Check the year of birth');

  if (nationality == null || !countries.contains(nationality)) {
    return (field: 'nationality', message: 'Choose the nationality from the list');
  }

  final place = address.trim();
  if (place.length < 10 || !_letter.hasMatch(place) || !RegExp(r'\d').hasMatch(place)) {
    return (field: 'address', message: 'Enter the full residential address, with the block or house number and postal code');
  }

  if (idNumberProblem(idType, idNumber) case final problem?) return (field: 'idNumber', message: problem);
  final id = normalizeIdNumber(idNumber);
  // S and T record the century of birth, for citizens and permanent residents alike.
  if (idType == 'NRIC' && id.startsWith('S') && born.year >= 2000) {
    return (
      field: 'idNumber',
      message: 'An NRIC starting with S is for someone born before 2000. Check the NRIC and date of birth against the card',
    );
  }
  if (idType == 'NRIC' && id.startsWith('T') && born.year < 2000) {
    return (
      field: 'idNumber',
      message: 'An NRIC starting with T is for someone born in 2000 or later. Check the NRIC and date of birth against the card',
    );
  }
  if (idType == 'FIN' && nationality == 'Singapore') {
    return (field: 'idNumber', message: 'A FIN is issued to foreigners. A Singapore citizen uses their NRIC');
  }

  if (pepDeclared && (pepDetails?.trim().length ?? 0) < 5) {
    return (field: 'pepDetails', message: 'Say which public position is held, and by whom');
  }
  return null;
}

/// One party's CEA due diligence on a tenancy: the newest case for them.
class PartyCheck {
  const PartyCheck({
    required this.caseId,
    required this.status,
    this.needsCorrection = false,
    this.requestedAt,
    this.completedAt,
  });

  final String caseId;
  final String status;
  final bool needsCorrection;
  final DateTime? requestedAt;
  final DateTime? completedAt;

  bool get verified => status == 'COMPLETE';

  factory PartyCheck.fromJson(Map<String, dynamic> json) => PartyCheck(
    caseId: json['caseId'] as String,
    status: json['status'] as String,
    needsCorrection: json['needsCorrection'] as bool? ?? false,
    requestedAt: DateTime.tryParse(json['requestedAt'] as String? ?? ''),
    completedAt: DateTime.tryParse(json['completedAt'] as String? ?? ''),
  );
}

class TenancyVerification {
  const TenancyVerification({this.landlord, this.tenant});

  final PartyCheck? landlord;
  final PartyCheck? tenant;

  bool get bothVerified => (landlord?.verified ?? false) && (tenant?.verified ?? false);

  static PartyCheck? _party(Object? json) =>
      json == null ? null : PartyCheck.fromJson((json as Map).cast<String, dynamic>());

  factory TenancyVerification.fromJson(Map<String, dynamic> json) =>
      TenancyVerification(landlord: _party(json['landlord']), tenant: _party(json['tenant']));
}

/// The agent's cases, and the Free plan's client checks left (null on Pro).
class CddCaseList {
  const CddCaseList({required this.cases, this.freeChecksLeft});

  final List<CddCaseSummary> cases;
  final int? freeChecksLeft;
}

/// Official CEA PMLPFTF Annex A red flag indicator (Form B / Form U5).
class CddRedFlagIndicator {
  const CddRedFlagIndicator({
    required this.code,
    required this.no,
    required this.text,
    required this.ucpText,
  });

  final String code;
  final int no;
  final String text;
  final String ucpText;

  String labelFor(String partyRelation) =>
      partyRelation == 'UNREPRESENTED_COUNTERPARTY' ? ucpText : text;
}

const List<CddRedFlagIndicator> cddRedFlagIndicators = [
  CddRedFlagIndicator(
    code: 'rf_1',
    no: 1,
    text:
        'Is the client linked to negative news or crime (e.g. named in crime reports or UN Security Council Resolutions)?',
    ucpText:
        'Is the UCP linked to negative news or crime (e.g. named in crime reports or UN Security Council Resolutions)?',
  ),
  CddRedFlagIndicator(
    code: 'rf_2',
    no: 2,
    text:
        'Has the client provided multiple travel documents or documents from citizenship by investment (CBI) and residency by investment (RBI) programmes countries or FATF-flagged countries?',
    ucpText:
        'Has the UCP provided multiple travel documents or documents from citizenship by investment (CBI) and residency by investment (RBI) programmes countries or FATF-flagged countries?',
  ),
  CddRedFlagIndicator(
    code: 'rf_3',
    no: 3,
    text:
        'Does the client appear to be a shell company refusing to disclose the identity of its BO(s)?',
    ucpText:
        'Does the UCP appear to be a shell company refusing to disclose the identity of its BO(s)?',
  ),
  CddRedFlagIndicator(
    code: 'rf_4',
    no: 4,
    text:
        'Is the client overly concerned about AML/CPF/CFT requirements and due diligence checks?',
    ucpText:
        'Is the UCP overly concerned about AML/CFT requirements and due diligence checks?',
  ),
  CddRedFlagIndicator(
    code: 'rf_5',
    no: 5,
    text:
        'Is the client resistant to providing additional information about BO or source of funds?',
    ucpText:
        'Is the UCP resistant to providing additional information about BO or source of funds?',
  ),
  CddRedFlagIndicator(
    code: 'rf_6',
    no: 6,
    text:
        'Does the client appear hesitant to put their name on property transaction documents?',
    ucpText:
        'Does the UCP appear hesitant to put their name on property transaction documents?',
  ),
  CddRedFlagIndicator(
    code: 'rf_7',
    no: 7,
    text:
        'Is the client using different names on Option to Purchase, closing documents and deposit receipts?',
    ucpText:
        'Is the UCP using different names on Option to Purchase, closing documents and deposit receipts?',
  ),
  CddRedFlagIndicator(
    code: 'rf_8',
    no: 8,
    text:
        'Is the client purchasing property in the name of nominees (excluding spouse/child)?',
    ucpText:
        'Is the UCP purchasing property in the name of nominees (excluding spouse/child)?',
  ),
  CddRedFlagIndicator(
    code: 'rf_9',
    no: 9,
    text:
        'Is the client acting as a proxy and attempting to conceal the identity of a BO?',
    ucpText:
        'Is the UCP acting as a proxy and attempting to conceal the identity of a BO?',
  ),
  CddRedFlagIndicator(
    code: 'rf_10',
    no: 10,
    text:
        'Does the client appear to be structuring the transaction to hide the identity of a BO?',
    ucpText:
        'Does the UCP appear to be structuring the transaction to hide the identity of a BO?',
  ),
  CddRedFlagIndicator(
    code: 'rf_11',
    no: 11,
    text:
        'Has the client inadequately explained last-minute changes to a purchasing party?',
    ucpText:
        'Has the UCP inadequately explained last-minute changes to a purchasing party?',
  ),
  CddRedFlagIndicator(
    code: 'rf_12',
    no: 12,
    text:
        'Has the client used different identification documents/passports for purchases?',
    ucpText:
        'Has the UCP used different identification documents/passports for purchases?',
  ),
  CddRedFlagIndicator(
    code: 'rf_13',
    no: 13,
    text:
        'Has the client provided suspicious addresses (unknown/false/PO box)?',
    ucpText:
        'Has the UCP provided suspicious addresses (unknown/false/PO box)?',
  ),
  CddRedFlagIndicator(
    code: 'rf_14',
    no: 14,
    text:
        'Is the client taking on debt significantly higher than the property value?',
    ucpText:
        'Is the UCP taking on debt significantly higher than the property value?',
  ),
  CddRedFlagIndicator(
    code: 'rf_15',
    no: 15,
    text:
        'Is the client unconcerned about property value, location, or condition?',
    ucpText:
        'Is the UCP unconcerned about property value, location, or condition?',
  ),
  CddRedFlagIndicator(
    code: 'rf_16',
    no: 16,
    text:
        'Is the client purchasing property without inspection or reviewing materials?',
    ucpText:
        'Is the UCP purchasing property without inspection or reviewing materials?',
  ),
  CddRedFlagIndicator(
    code: 'rf_17',
    no: 17,
    text:
        'Is the client purchasing multiple properties quickly without due consideration?',
    ucpText:
        'Is the UCP purchasing multiple properties quickly without due consideration?',
  ),
  CddRedFlagIndicator(
    code: 'rf_18',
    no: 18,
    text:
        'Is the client a new legal entity with large transaction amounts?',
    ucpText:
        'Is the UCP a new legal entity with large transaction amounts?',
  ),
  CddRedFlagIndicator(
    code: 'rf_19',
    no: 19,
    text:
        'Does the client\'s business activity not appear to match the purpose of the transaction?',
    ucpText:
        'Does the UCP\'s business activity not match the transaction purpose?',
  ),
  CddRedFlagIndicator(
    code: 'rf_20',
    no: 20,
    text:
        'Is the client purchasing high-end property without professional assistance?',
    ucpText:
        'Is the UCP purchasing high-end property without professional assistance?',
  ),
  CddRedFlagIndicator(
    code: 'rf_21',
    no: 21,
    text: 'Are there cash transactions exceeding S\$20,000?',
    ucpText: 'Are there cash transactions exceeding S\$20,000?',
  ),
  CddRedFlagIndicator(
    code: 'rf_22',
    no: 22,
    text: 'Is there a substantial cash down payment (>S\$20,000)?',
    ucpText: 'Is there a substantial cash down payment (>S\$20,000)?',
  ),
  CddRedFlagIndicator(
    code: 'rf_23',
    no: 23,
    text: 'Is the rent paid far in advance (>3 months)?',
    ucpText: 'Is the rent paid far in advance (>3 months)?',
  ),
  CddRedFlagIndicator(
    code: 'rf_24',
    no: 24,
    text:
        'Are there unexplained third-party payments or unusual funding sources?',
    ucpText:
        'Are there unexplained third-party payments or unusual funding sources?',
  ),
  CddRedFlagIndicator(
    code: 'rf_25',
    no: 25,
    text:
        'Is the transaction value significantly different from the market value?',
    ucpText:
        'Is the transaction value significantly different from market value?',
  ),
  CddRedFlagIndicator(
    code: 'rf_26',
    no: 26,
    text:
        'Are there successive transactions with unusual price differences?',
    ucpText:
        'Are there successive transactions with unusual price differences?',
  ),
  CddRedFlagIndicator(
    code: 'rf_27',
    no: 27,
    text:
        'Does the transaction involve unnecessarily complex legal structures?',
    ucpText:
        'Does the transaction involve unnecessarily complex legal structures?',
  ),
  CddRedFlagIndicator(
    code: 'rf_28',
    no: 28,
    text: 'Is the property purchased without a loan?',
    ucpText: 'Is the property purchased without a loan?',
  ),
  CddRedFlagIndicator(
    code: 'rf_29',
    no: 29,
    text: 'Is there a transfer of property within an unusually short period?',
    ucpText: 'Is there a transfer of property within an unusually short period?',
  ),
];

const List<String> ecddSourceOfFundsOptions = [
  'Personal Savings',
  'Employment Income',
  'Business Income',
  'Sale of Property',
  'Investments',
  'Loan / Financing',
  'Inheritance / Gift',
  'Others',
];

const List<String> ecddSourceOfFundsDocs = [
  'Bank Statements',
  'Employment Letter/Pay Slips',
  'Tax Returns',
  'Audited Financial Statements',
  'Sale & Purchase Agreement',
  'Loan Offer Letter',
];

const List<String> ecddSourceOfWealthOptions = [
  'Business Ownership',
  'Employment Income',
  'Investments',
  'Property Portfolio',
  'Inheritance',
  'Others',
];

const List<String> ecddSourceOfWealthDocs = [
  'Company Financial Statements',
  'Employment Letter/Pay Slips',
  'Tax Returns',
  'Investment Certificates',
  'Property Ownership Documents',
  'Others',
];
