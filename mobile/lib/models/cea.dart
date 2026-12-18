// Immutable Dart models for the Singapore CEA Compliance Pack:
// Pack 1 (Prescribed Estate Agency Agreements: Forms 3, 4, 7, 8),
// Pack 2 (Annex A Checklist for Lease of Residential Properties),
// and Pack 3 (AML/CFT Customer Due Diligence summary).

/// Computes the exact statutory maximum expiry date for CEA Exclusive Forms 7 & 8:
/// 3 calendar months after [commencement] in UTC, clamped to the last day of the
/// target month (for example, 31 Jan -> 30 Apr, 30 Nov -> 28 Feb or 29 Feb on leap years).
DateTime maxExclusiveExpiryDate(DateTime commencement) {
  final startUtc = DateTime.utc(
    commencement.year,
    commencement.month,
    commencement.day,
  );
  final rawMonthIndex = (startUtc.month - 1) + 3;
  final targetYear = startUtc.year + (rawMonthIndex ~/ 12);
  final targetMonth = (rawMonthIndex % 12) + 1;
  final daysInTargetMonth = DateTime.utc(targetYear, targetMonth + 1, 0).day;
  final clampedDay = startUtc.day < daysInTargetMonth
      ? startUtc.day
      : daysInTargetMonth;
  return DateTime.utc(targetYear, targetMonth, clampedDay);
}

/// Formats a calendar date as `YYYY-MM-DD`.
String formatCeaIsoDate(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-'
    '${date.month.toString().padLeft(2, '0')}-'
    '${date.day.toString().padLeft(2, '0')}';

/// Parses an ISO `YYYY-MM-DD` date string into a UTC midnight DateTime, or null.
DateTime? parseCeaIsoDate(String? raw) {
  if (raw == null) return null;
  final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})').firstMatch(raw.trim());
  if (match == null) return null;
  final year = int.tryParse(match.group(1)!);
  final month = int.tryParse(match.group(2)!);
  final day = int.tryParse(match.group(3)!);
  if (year == null || month == null || day == null) return null;
  final parsed = DateTime.utc(year, month, day);
  if (parsed.year != year || parsed.month != month || parsed.day != day) {
    return null;
  }
  return parsed;
}

/// Formats a date string or DateTime in official Singapore `dd/mm/yyyy` format.
String formatCeaDisplayDate(DateTime date) =>
    '${date.day.toString().padLeft(2, '0')}/'
    '${date.month.toString().padLeft(2, '0')}/'
    '${date.year.toString().padLeft(4, '0')}';

/// Formats an ISO `YYYY-MM-DD` string in official Singapore `dd/mm/yyyy` format,
/// falling back to the raw string if it cannot be parsed.
String formatCeaIsoDisplayDate(String? raw) {
  if (raw == null || raw.trim().isEmpty) return '';
  final parsed = parseCeaIsoDate(raw);
  return parsed == null ? raw.trim() : formatCeaDisplayDate(parsed);
}

class CeaPartyDefault {
  const CeaPartyDefault({
    required this.id,
    required this.name,
    this.email,
    this.phone,
  });

  final String id;
  final String name;
  final String? email;
  final String? phone;

  factory CeaPartyDefault.fromJson(Map<String, dynamic> json) =>
      CeaPartyDefault(
        id: json['id'] as String? ?? '',
        name: json['name'] as String? ?? '',
        email: json['email'] as String?,
        phone: json['phone'] as String?,
      );
}

class CeaEstateAgentDefault {
  const CeaEstateAgentDefault({
    required this.name,
    required this.licenceNo,
    required this.address,
  });

  final String name;
  final String licenceNo;
  final String address;

  factory CeaEstateAgentDefault.fromJson(Map<String, dynamic> json) =>
      CeaEstateAgentDefault(
        name: json['name'] as String? ?? '',
        licenceNo: json['licenceNo'] as String? ?? '',
        address: json['address'] as String? ?? '',
      );
}

class CeaSalespersonDefault {
  const CeaSalespersonDefault({
    required this.name,
    required this.registrationNo,
    required this.telephone,
  });

  final String name;
  final String registrationNo;
  final String telephone;

  factory CeaSalespersonDefault.fromJson(Map<String, dynamic> json) =>
      CeaSalespersonDefault(
        name: json['name'] as String? ?? '',
        registrationNo: json['registrationNo'] as String? ?? '',
        telephone: json['telephone'] as String? ?? '',
      );
}

class CeaPackDefaults {
  const CeaPackDefaults({
    required this.propertyAddress,
    required this.rentalStartDate,
    required this.rentalEndDate,
    required this.monthlyRent,
    required this.landlord,
    required this.tenant,
    required this.estateAgent,
    required this.salesperson,
  });

  final String propertyAddress;
  final String rentalStartDate;
  final String rentalEndDate;
  final String monthlyRent;
  final CeaPartyDefault landlord;
  final CeaPartyDefault tenant;
  final CeaEstateAgentDefault estateAgent;
  final CeaSalespersonDefault salesperson;

  factory CeaPackDefaults.fromJson(Map<String, dynamic> json) =>
      CeaPackDefaults(
        propertyAddress: json['propertyAddress'] as String? ?? '',
        rentalStartDate: json['rentalStartDate'] as String? ?? '',
        rentalEndDate: json['rentalEndDate'] as String? ?? '',
        monthlyRent: json['monthlyRent']?.toString() ?? '',
        landlord: CeaPartyDefault.fromJson(
          (json['landlord'] as Map?)?.cast<String, dynamic>() ?? const {},
        ),
        tenant: CeaPartyDefault.fromJson(
          (json['tenant'] as Map?)?.cast<String, dynamic>() ?? const {},
        ),
        estateAgent: CeaEstateAgentDefault.fromJson(
          (json['estateAgent'] as Map?)?.cast<String, dynamic>() ?? const {},
        ),
        salesperson: CeaSalespersonDefault.fromJson(
          (json['salesperson'] as Map?)?.cast<String, dynamic>() ?? const {},
        ),
      );
}

class CeaAgreementClient {
  const CeaAgreementClient({
    required this.slot,
    required this.name,
    required this.idNumberLast4,
    required this.idNumberMasked,
    required this.address,
    this.email,
    this.hasInterpreter = false,
    this.interpreterName,
    this.interpreterIdNumberLast4,
    this.interpreterIdNumberMasked,
  });

  final int slot;
  final String name;
  final String idNumberLast4;
  final String idNumberMasked;
  final String address;
  final String? email;
  final bool hasInterpreter;
  final String? interpreterName;
  final String? interpreterIdNumberLast4;
  final String? interpreterIdNumberMasked;

  factory CeaAgreementClient.fromJson(Map<String, dynamic> json) =>
      CeaAgreementClient(
        slot: (json['slot'] as num?)?.toInt() ?? 1,
        name: json['name'] as String? ?? '',
        idNumberLast4: json['idNumberLast4'] as String? ?? '',
        idNumberMasked: json['idNumberMasked'] as String? ?? '',
        address: json['address'] as String? ?? '',
        email: json['email'] as String?,
        hasInterpreter: json['hasInterpreter'] as bool? ?? false,
        interpreterName: json['interpreterName'] as String?,
        interpreterIdNumberLast4: json['interpreterIdNumberLast4'] as String?,
        interpreterIdNumberMasked: json['interpreterIdNumberMasked'] as String?,
      );
}

class CeaExpectedRental {
  const CeaExpectedRental({
    required this.amountWords,
    required this.amountNumeric,
    required this.period,
  });

  final String amountWords;
  final String amountNumeric;
  final String period;

  factory CeaExpectedRental.fromJson(Map<String, dynamic> json) =>
      CeaExpectedRental(
        amountWords: json['amountWords'] as String? ?? '',
        amountNumeric: json['amountNumeric'] as String? ?? '',
        period: json['period'] as String? ?? '',
      );
}

class CeaAgreementCommission {
  const CeaAgreementCommission({
    required this.leasePeriod,
    required this.mode,
    this.fixedAmount,
    this.rentEquivalent,
    required this.gstPayable,
    this.gstTreatment,
    this.leaseRecord,
    this.renewalPayable = false,
    this.renewalOrdinal,
    this.renewalMode,
    this.renewalFixedAmount,
    this.renewalRentEquivalent,
    this.renewalLeasePeriod,
  });

  final String leasePeriod;
  final String mode;
  final String? fixedAmount;
  final String? rentEquivalent;
  final bool gstPayable;
  final String? gstTreatment;
  final String? leaseRecord;
  final bool renewalPayable;
  final String? renewalOrdinal;
  final String? renewalMode;
  final String? renewalFixedAmount;
  final String? renewalRentEquivalent;
  final String? renewalLeasePeriod;

  factory CeaAgreementCommission.fromJson(Map<String, dynamic> json) =>
      CeaAgreementCommission(
        leasePeriod: json['leasePeriod'] as String? ?? '',
        mode: json['mode'] as String? ?? 'RENT_EQUIVALENT',
        fixedAmount: json['fixedAmount'] as String?,
        rentEquivalent: json['rentEquivalent'] as String?,
        gstPayable: json['gstPayable'] as bool? ?? false,
        gstTreatment: json['gstTreatment'] as String?,
        leaseRecord: json['leaseRecord'] as String?,
        renewalPayable: json['renewalPayable'] as bool? ?? false,
        renewalOrdinal: json['renewalOrdinal'] as String?,
        renewalMode: json['renewalMode'] as String?,
        renewalFixedAmount: json['renewalFixedAmount'] as String?,
        renewalRentEquivalent: json['renewalRentEquivalent'] as String?,
        renewalLeasePeriod: json['renewalLeasePeriod'] as String?,
      );
}

class CeaAgreementSalesperson {
  const CeaAgreementSalesperson({
    required this.capacity,
    required this.name,
    this.idNumberLast4,
    this.idNumberMasked,
    required this.address,
    required this.registrationNo,
    required this.telephone,
  });

  final String capacity;
  final String name;
  final String? idNumberLast4;
  final String? idNumberMasked;
  final String address;
  final String registrationNo;
  final String telephone;

  factory CeaAgreementSalesperson.fromJson(Map<String, dynamic> json) =>
      CeaAgreementSalesperson(
        capacity: json['capacity'] as String? ?? 'SALESPERSON',
        name: json['name'] as String? ?? '',
        idNumberLast4: json['idNumberLast4'] as String?,
        idNumberMasked: json['idNumberMasked'] as String?,
        address: json['address'] as String? ?? '',
        registrationNo: json['registrationNo'] as String? ?? '',
        telephone: json['telephone'] as String? ?? '',
      );
}

class CeaAgreementPayload {
  const CeaAgreementPayload({
    required this.clients,
    required this.estateAgent,
    required this.propertyDescription,
    required this.commencementOnAgreementDate,
    this.expectedRental,
    required this.commission,
    required this.hasConflict,
    this.conflictDetails,
    required this.coBrokingAllowed,
    this.landlordWarranty,
    this.additionalTerms,
    this.additionalTermsDate,
    required this.salesperson,
  });

  final List<CeaAgreementClient> clients;
  final CeaEstateAgentDefault estateAgent;
  final String propertyDescription;
  final bool commencementOnAgreementDate;
  final CeaExpectedRental? expectedRental;
  final CeaAgreementCommission commission;
  final bool hasConflict;
  final String? conflictDetails;
  final bool coBrokingAllowed;
  final String? landlordWarranty;
  final String? additionalTerms;
  final String? additionalTermsDate;
  final CeaAgreementSalesperson salesperson;

  factory CeaAgreementPayload.fromJson(Map<String, dynamic> json) {
    final disclosure =
        (json['disclosure'] as Map?)?.cast<String, dynamic>() ?? const {};
    final coBroking =
        (json['coBroking'] as Map?)?.cast<String, dynamic>() ?? const {};
    final expectedRaw = (json['expectedRental'] as Map?)
        ?.cast<String, dynamic>();
    return CeaAgreementPayload(
      clients: [
        for (final raw in (json['clients'] as List?) ?? const [])
          CeaAgreementClient.fromJson((raw as Map).cast<String, dynamic>()),
      ],
      estateAgent: CeaEstateAgentDefault.fromJson(
        (json['estateAgent'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
      propertyDescription: json['propertyDescription'] as String? ?? '',
      commencementOnAgreementDate:
          json['commencementOnAgreementDate'] as bool? ?? true,
      expectedRental: expectedRaw == null
          ? null
          : CeaExpectedRental.fromJson(expectedRaw),
      commission: CeaAgreementCommission.fromJson(
        (json['commission'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
      hasConflict: disclosure['hasConflict'] as bool? ?? false,
      conflictDetails: disclosure['conflictDetails'] as String?,
      coBrokingAllowed: coBroking['allowed'] as bool? ?? true,
      landlordWarranty: json['landlordWarranty'] as String?,
      additionalTerms: json['additionalTerms'] as String?,
      additionalTermsDate: json['additionalTermsDate'] as String?,
      salesperson: CeaAgreementSalesperson.fromJson(
        (json['salesperson'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
    );
  }
}

class CeaAgreementSignature {
  const CeaAgreementSignature({
    required this.signerName,
    required this.signingMethod,
    this.signedAt,
    this.slot,
    this.initialsText,
  });

  final String signerName;
  final String signingMethod;
  final DateTime? signedAt;
  final int? slot;
  final String? initialsText;

  factory CeaAgreementSignature.fromJson(Map<String, dynamic> json) =>
      CeaAgreementSignature(
        signerName: json['signerName'] as String? ?? '',
        signingMethod: json['signingMethod'] as String? ?? 'IN_PERSON',
        signedAt: DateTime.tryParse(json['signedAt'] as String? ?? ''),
        slot: (json['slot'] as num?)?.toInt(),
        initialsText: json['initialsText'] as String?,
      );
}

class CeaAgencyAgreement {
  const CeaAgencyAgreement({
    required this.id,
    this.tenancyId,
    required this.propertyId,
    required this.agentId,
    this.agencyId,
    required this.formCode,
    required this.formNumber,
    required this.exclusive,
    required this.clientRole,
    required this.status,
    required this.isRenewalAgreement,
    this.renewalOrdinal,
    required this.agreementDate,
    this.commencementDate,
    this.expiryDate,
    required this.signingRound,
    this.contentHash,
    required this.hasPdf,
    this.sentAt,
    this.completedAt,
    this.createdAt,
    this.updatedAt,
    required this.payload,
    this.salespersonSignature,
    this.clientSignatures = const [],
  });

  final String id;
  final String? tenancyId;
  final String propertyId;
  final String agentId;
  final String? agencyId;
  final String formCode;
  final String formNumber;
  final bool exclusive;
  final String clientRole;
  final String status;
  final bool isRenewalAgreement;
  final String? renewalOrdinal;
  final String agreementDate;
  final String? commencementDate;
  final String? expiryDate;
  final int signingRound;
  final String? contentHash;
  final bool hasPdf;
  final DateTime? sentAt;
  final DateTime? completedAt;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final CeaAgreementPayload payload;
  final CeaAgreementSignature? salespersonSignature;
  final List<CeaAgreementSignature> clientSignatures;

  String get shortTitle => 'Form $formNumber';

  String get fullLabel => switch (formCode) {
    'FORM_3' => 'Form 3: Non-Exclusive Landlord',
    'FORM_4' => 'Form 4: Non-Exclusive Tenant',
    'FORM_7' => 'Form 7: Exclusive Landlord',
    'FORM_8' => 'Form 8: Exclusive Tenant',
    _ => 'Form $formNumber',
  };

  bool hasClientSigned(int slot) =>
      clientSignatures.any((sig) => sig.slot == slot);

  factory CeaAgencyAgreement.fromJson(Map<String, dynamic> json) {
    final spSig = (json['salespersonSignature'] as Map?)
        ?.cast<String, dynamic>();
    return CeaAgencyAgreement(
      id: json['id'] as String,
      tenancyId: json['tenancyId'] as String?,
      propertyId: json['propertyId'] as String? ?? '',
      agentId: json['agentId'] as String? ?? '',
      agencyId: json['agencyId'] as String?,
      formCode: json['formCode'] as String? ?? 'FORM_3',
      formNumber: json['formNumber'] as String? ?? '3',
      exclusive: json['exclusive'] as bool? ?? false,
      clientRole: json['clientRole'] as String? ?? 'LANDLORD',
      status: json['status'] as String? ?? 'DRAFT',
      isRenewalAgreement: json['isRenewalAgreement'] as bool? ?? false,
      renewalOrdinal: json['renewalOrdinal'] as String?,
      agreementDate: json['agreementDate'] as String? ?? '',
      commencementDate: json['commencementDate'] as String?,
      expiryDate: json['expiryDate'] as String?,
      signingRound: (json['signingRound'] as num?)?.toInt() ?? 1,
      contentHash: json['contentHash'] as String?,
      hasPdf: json['hasPdf'] as bool? ?? false,
      sentAt: DateTime.tryParse(json['sentAt'] as String? ?? ''),
      completedAt: DateTime.tryParse(json['completedAt'] as String? ?? ''),
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? ''),
      payload: CeaAgreementPayload.fromJson(
        (json['payload'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
      salespersonSignature: spSig == null
          ? null
          : CeaAgreementSignature.fromJson(spSig),
      clientSignatures: [
        for (final raw in (json['clientSignatures'] as List?) ?? const [])
          CeaAgreementSignature.fromJson((raw as Map).cast<String, dynamic>()),
      ],
    );
  }
}

class CeaSigningLink {
  const CeaSigningLink({
    required this.name,
    required this.url,
    required this.emailed,
    this.email,
    this.slot,
    this.role,
  });

  final String name;
  final String url;
  final bool emailed;
  final String? email;
  final int? slot;
  final String? role;

  factory CeaSigningLink.fromJson(Map<String, dynamic> json) => CeaSigningLink(
    name: json['name'] as String? ?? '',
    url: json['url'] as String? ?? '',
    emailed: json['emailed'] as bool? ?? false,
    email: json['email'] as String?,
    slot: (json['slot'] as num?)?.toInt(),
    role: json['role'] as String?,
  );
}

class CeaCheckAnswer {
  const CeaCheckAnswer({required this.checked, this.remarks = ''});

  final String checked;
  final String remarks;

  CeaCheckAnswer copyWith({String? checked, String? remarks}) => CeaCheckAnswer(
    checked: checked ?? this.checked,
    remarks: remarks ?? this.remarks,
  );

  Map<String, dynamic> toJson() => {'checked': checked, 'remarks': remarks};

  factory CeaCheckAnswer.fromJson(Map<String, dynamic>? json) => CeaCheckAnswer(
    checked: json?['checked'] as String? ?? 'NA',
    remarks: json?['remarks'] as String? ?? '',
  );
}

class CeaChecklistOccupier {
  const CeaChecklistOccupier({
    required this.id,
    required this.fullName,
    required this.role,
    required this.residency,
    required this.idOrPassType,
    this.idNumberLast4,
    this.idNumberMasked,
    this.idNumberPlain,
    this.isDigitalLtp = false,
    this.passExpiryDate,
    this.passportExpiryDate,
    this.faceToFaceVerified = false,
    this.verifiedAt,
    this.verificationPortal,
    this.verificationRef,
    this.remarks,
  });

  final String id;
  final String fullName;
  final String role;
  final String residency;
  final String idOrPassType;
  final String? idNumberLast4;
  final String? idNumberMasked;

  /// Only populated in memory for newly entered IDs before saving to the server.
  final String? idNumberPlain;
  final bool isDigitalLtp;
  final String? passExpiryDate;
  final String? passportExpiryDate;
  final bool faceToFaceVerified;
  final String? verifiedAt;
  final String? verificationPortal;
  final String? verificationRef;
  final String? remarks;

  Map<String, dynamic> toSaveJson() => {
    if (id.isNotEmpty) 'id': id,
    'fullName': fullName.trim(),
    'role': role,
    'residency': residency,
    'idOrPassType': idOrPassType,
    if (idNumberPlain != null && idNumberPlain!.trim().length >= 4)
      'idNumber': idNumberPlain!.trim(),
    'isDigitalLtp': isDigitalLtp,
    if (passExpiryDate != null && passExpiryDate!.trim().isNotEmpty)
      'passExpiryDate': passExpiryDate!.trim(),
    if (passportExpiryDate != null && passportExpiryDate!.trim().isNotEmpty)
      'passportExpiryDate': passportExpiryDate!.trim(),
    'faceToFaceVerified': faceToFaceVerified,
    if (verifiedAt != null && verifiedAt!.trim().isNotEmpty)
      'verifiedAt': verifiedAt!.trim(),
    if (verificationPortal != null && verificationPortal!.isNotEmpty)
      'verificationPortal': verificationPortal,
    if (verificationRef != null && verificationRef!.trim().isNotEmpty)
      'verificationRef': verificationRef!.trim(),
    if (remarks != null && remarks!.trim().isNotEmpty)
      'remarks': remarks!.trim(),
  };

  factory CeaChecklistOccupier.fromJson(Map<String, dynamic> json) =>
      CeaChecklistOccupier(
        id: json['id'] as String? ?? '',
        fullName: json['fullName'] as String? ?? '',
        role: json['role'] as String? ?? 'OCCUPIER',
        residency: json['residency'] as String? ?? 'SC',
        idOrPassType: json['idOrPassType'] as String? ?? 'NRIC',
        idNumberLast4: json['idNumberLast4'] as String?,
        idNumberMasked: json['idNumberMasked'] as String?,
        isDigitalLtp: json['isDigitalLtp'] as bool? ?? false,
        passExpiryDate: json['passExpiryDate'] as String?,
        passportExpiryDate: json['passportExpiryDate'] as String?,
        faceToFaceVerified: json['faceToFaceVerified'] as bool? ?? false,
        verifiedAt: json['verifiedAt'] as String?,
        verificationPortal: json['verificationPortal'] as String?,
        verificationRef: json['verificationRef'] as String?,
        remarks: json['remarks'] as String?,
      );
}

class CeaChecklistEvidence {
  const CeaChecklistEvidence({
    required this.id,
    required this.clientId,
    required this.storagePath,
    required this.fileName,
    required this.mimeType,
    required this.byteSize,
    this.occupierId,
    this.label,
    required this.uploadedById,
    this.uploadedAt,
    this.downloadUrl,
  });

  final String id;
  final String clientId;
  final String storagePath;
  final String fileName;
  final String mimeType;
  final int byteSize;
  final String? occupierId;
  final String? label;
  final String uploadedById;
  final DateTime? uploadedAt;
  final String? downloadUrl;

  factory CeaChecklistEvidence.fromJson(Map<String, dynamic> json) =>
      CeaChecklistEvidence(
        id: json['id'] as String? ?? '',
        clientId: json['clientId'] as String? ?? '',
        storagePath: json['storagePath'] as String? ?? '',
        fileName: json['fileName'] as String? ?? '',
        mimeType: json['mimeType'] as String? ?? 'application/pdf',
        byteSize: (json['byteSize'] as num?)?.toInt() ?? 0,
        occupierId: json['occupierId'] as String?,
        label: json['label'] as String?,
        uploadedById: json['uploadedById'] as String? ?? '',
        uploadedAt: DateTime.tryParse(json['uploadedAt'] as String? ?? ''),
        downloadUrl: json['downloadUrl'] as String?,
      );
}

class CeaChecklistSignature {
  const CeaChecklistSignature({
    required this.name,
    this.signedAt,
    this.registrationNo,
    this.estateAgent,
    this.signingMethod,
  });

  final String name;
  final DateTime? signedAt;
  final String? registrationNo;
  final String? estateAgent;
  final String? signingMethod;

  factory CeaChecklistSignature.fromJson(Map<String, dynamic> json) =>
      CeaChecklistSignature(
        name: json['name'] as String? ?? '',
        signedAt: DateTime.tryParse(json['signedAt'] as String? ?? ''),
        registrationNo: json['registrationNo'] as String?,
        estateAgent: json['estateAgent'] as String?,
        signingMethod: json['signingMethod'] as String?,
      );
}

class CeaRentalChecklist {
  const CeaRentalChecklist({
    required this.id,
    required this.tenancyId,
    required this.propertyId,
    required this.agentId,
    this.agencyId,
    required this.status,
    required this.hasScSpr,
    required this.hasForeigner,
    required this.checks,
    required this.occupiers,
    required this.evidenceFiles,
    this.landlordResSignature,
    this.tenantResSignature,
    this.landlordAcknowledgement,
    this.tenantAcknowledgement,
    required this.signingRound,
    this.contentHash,
    required this.hasPdf,
    this.canRecall,
    this.completedAt,
    this.createdAt,
    this.updatedAt,
  });

  final String id;
  final String tenancyId;
  final String propertyId;
  final String agentId;
  final String? agencyId;
  final String status;
  final bool hasScSpr;
  final bool hasForeigner;
  final Map<String, CeaCheckAnswer> checks;
  final List<CeaChecklistOccupier> occupiers;
  final List<CeaChecklistEvidence> evidenceFiles;
  final CeaChecklistSignature? landlordResSignature;
  final CeaChecklistSignature? tenantResSignature;
  final CeaChecklistSignature? landlordAcknowledgement;
  final CeaChecklistSignature? tenantAcknowledgement;
  final int signingRound;
  final String? contentHash;
  final bool hasPdf;
  final bool? canRecall;
  final DateTime? completedAt;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  bool get hasAnyResSignature =>
      landlordResSignature != null || tenantResSignature != null;

  bool get hasAnyAcknowledgement =>
      landlordAcknowledgement != null || tenantAcknowledgement != null;

  bool get isDraft => status == 'DRAFT';

  static Map<String, CeaCheckAnswer> defaultChecks() => {
    'sc1': const CeaCheckAnswer(checked: 'NA'),
    'sc2': const CeaCheckAnswer(checked: 'NA'),
    'sc3': const CeaCheckAnswer(checked: 'NA'),
    'fg1': const CeaCheckAnswer(checked: 'NA'),
    'fg2': const CeaCheckAnswer(checked: 'NA'),
    'fg3': const CeaCheckAnswer(checked: 'NA'),
  };

  factory CeaRentalChecklist.fromJson(Map<String, dynamic> json) {
    final checksMap =
        (json['checks'] as Map?)?.cast<String, dynamic>() ?? const {};
    final parsedChecks = <String, CeaCheckAnswer>{
      for (final key in const ['sc1', 'sc2', 'sc3', 'fg1', 'fg2', 'fg3'])
        key: CeaCheckAnswer.fromJson(
          (checksMap[key] as Map?)?.cast<String, dynamic>(),
        ),
    };
    CeaChecklistSignature? parseSig(Object? raw) => raw is Map
        ? CeaChecklistSignature.fromJson(raw.cast<String, dynamic>())
        : null;

    return CeaRentalChecklist(
      id: json['id'] as String? ?? '',
      tenancyId: json['tenancyId'] as String? ?? '',
      propertyId: json['propertyId'] as String? ?? '',
      agentId: json['agentId'] as String? ?? '',
      agencyId: json['agencyId'] as String?,
      status: json['status'] as String? ?? 'DRAFT',
      hasScSpr: json['hasScSpr'] as bool? ?? false,
      hasForeigner: json['hasForeigner'] as bool? ?? false,
      checks: parsedChecks,
      occupiers: [
        for (final raw in (json['occupiers'] as List?) ?? const [])
          CeaChecklistOccupier.fromJson((raw as Map).cast<String, dynamic>()),
      ],
      evidenceFiles: [
        for (final raw in (json['evidenceFiles'] as List?) ?? const [])
          CeaChecklistEvidence.fromJson((raw as Map).cast<String, dynamic>()),
      ],
      landlordResSignature: parseSig(json['landlordResSignature']),
      tenantResSignature: parseSig(json['tenantResSignature']),
      landlordAcknowledgement: parseSig(json['landlordAcknowledgement']),
      tenantAcknowledgement: parseSig(json['tenantAcknowledgement']),
      signingRound: (json['signingRound'] as num?)?.toInt() ?? 1,
      contentHash: json['contentHash'] as String?,
      hasPdf: json['hasPdf'] as bool? ?? false,
      canRecall: json['canRecall'] as bool?,
      completedAt: DateTime.tryParse(json['completedAt'] as String? ?? ''),
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? ''),
    );
  }
}

class CeaPackCddItem {
  const CeaPackCddItem({
    required this.id,
    required this.clientId,
    required this.clientName,
    this.clientEmail,
    required this.clientRole,
    this.partyRelation = 'CLIENT',
    required this.status,
    this.riskLevel,
    this.approvedAt,
    this.completedAt,
    this.createdAt,
    this.updatedAt,
  });

  final String id;
  final String clientId;
  final String clientName;
  final String? clientEmail;
  final String clientRole;
  final String partyRelation;
  final String status;
  final String? riskLevel;
  final DateTime? approvedAt;
  final DateTime? completedAt;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  bool get isComplete => status == 'COMPLETE';

  factory CeaPackCddItem.fromJson(Map<String, dynamic> json) => CeaPackCddItem(
    id: json['id'] as String,
    clientId: json['clientId'] as String? ?? '',
    clientName: json['clientName'] as String? ?? '',
    clientEmail: json['clientEmail'] as String?,
    clientRole: json['clientRole'] as String? ?? 'LANDLORD',
    partyRelation: json['partyRelation'] as String? ?? 'CLIENT',
    status: json['status'] as String? ?? 'WAITING_FOR_CLIENT',
    riskLevel: json['riskLevel'] as String?,
    approvedAt: DateTime.tryParse(json['approvedAt'] as String? ?? ''),
    completedAt: DateTime.tryParse(json['completedAt'] as String? ?? ''),
    createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
    updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? ''),
  );
}

class CeaPackSummary {
  const CeaPackSummary({
    required this.agreementsTotal,
    required this.agreementsCompleted,
    required this.agreementsAwaitingSignature,
    required this.checklistStatus,
    required this.checklistOccupierCount,
    required this.checklistEvidenceCount,
    required this.cddTotal,
    required this.cddCompleted,
    required this.overallReady,
  });

  final int agreementsTotal;
  final int agreementsCompleted;
  final int agreementsAwaitingSignature;
  final String checklistStatus;
  final int checklistOccupierCount;
  final int checklistEvidenceCount;
  final int cddTotal;
  final int cddCompleted;
  final bool overallReady;

  factory CeaPackSummary.fromJson(Map<String, dynamic> json) => CeaPackSummary(
    agreementsTotal: (json['agreementsTotal'] as num?)?.toInt() ?? 0,
    agreementsCompleted: (json['agreementsCompleted'] as num?)?.toInt() ?? 0,
    agreementsAwaitingSignature:
        (json['agreementsAwaitingSignature'] as num?)?.toInt() ?? 0,
    checklistStatus: json['checklistStatus'] as String? ?? 'NOT_STARTED',
    checklistOccupierCount:
        (json['checklistOccupierCount'] as num?)?.toInt() ?? 0,
    checklistEvidenceCount:
        (json['checklistEvidenceCount'] as num?)?.toInt() ?? 0,
    cddTotal: (json['cddTotal'] as num?)?.toInt() ?? 0,
    cddCompleted: (json['cddCompleted'] as num?)?.toInt() ?? 0,
    overallReady: json['overallReady'] as bool? ?? false,
  );
}

class TenancyCeaPack {
  const TenancyCeaPack({
    required this.tenancyId,
    required this.propertyId,
    required this.applicable,
    required this.isHdb,
    required this.propertyType,
    required this.country,
    required this.defaults,
    required this.agreements,
    this.checklist,
    required this.cddCases,
    required this.summary,
  });

  final String tenancyId;
  final String propertyId;
  final bool applicable;
  final bool isHdb;
  final String propertyType;
  final String country;
  final CeaPackDefaults defaults;
  final List<CeaAgencyAgreement> agreements;
  final CeaRentalChecklist? checklist;
  final List<CeaPackCddItem> cddCases;
  final CeaPackSummary summary;

  int get completedPacksCount {
    var count = 0;
    if (summary.agreementsCompleted > 0) count++;
    if (summary.checklistStatus == 'COMPLETED') count++;
    if (isHdb || summary.cddCompleted > 0) count++;
    return count;
  }

  factory TenancyCeaPack.fromJson(Map<String, dynamic> json) {
    final checklistRaw = (json['checklist'] as Map?)?.cast<String, dynamic>();
    return TenancyCeaPack(
      tenancyId: json['tenancyId'] as String,
      propertyId: json['propertyId'] as String? ?? '',
      applicable: json['applicable'] as bool? ?? true,
      isHdb: json['isHdb'] as bool? ?? false,
      propertyType: json['propertyType'] as String? ?? 'PRIVATE_NON_LANDED',
      country: json['country'] as String? ?? 'SG',
      defaults: CeaPackDefaults.fromJson(
        (json['defaults'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
      agreements: [
        for (final raw in (json['agreements'] as List?) ?? const [])
          CeaAgencyAgreement.fromJson((raw as Map).cast<String, dynamic>()),
      ],
      checklist: checklistRaw == null
          ? null
          : CeaRentalChecklist.fromJson(checklistRaw),
      cddCases: [
        for (final raw in (json['cddCases'] as List?) ?? const [])
          CeaPackCddItem.fromJson((raw as Map).cast<String, dynamic>()),
      ],
      summary: CeaPackSummary.fromJson(
        (json['summary'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
    );
  }
}

class CeaPdfLink {
  const CeaPdfLink({
    required this.url,
    required this.storagePath,
    required this.filename,
  });

  final String url;
  final String storagePath;
  final String filename;

  factory CeaPdfLink.fromJson(Map<String, dynamic> json) => CeaPdfLink(
    url: json['url'] as String,
    storagePath: json['storagePath'] as String? ?? '',
    filename: json['filename'] as String? ?? 'CEA Document.pdf',
  );
}

class CeaChecklistEvidenceUploadTarget {
  const CeaChecklistEvidenceUploadTarget({
    required this.checklistId,
    required this.storagePath,
    required this.signedUrl,
    this.token,
  });

  final String checklistId;
  final String storagePath;
  final String signedUrl;
  final String? token;

  factory CeaChecklistEvidenceUploadTarget.fromJson(
    Map<String, dynamic> json,
  ) => CeaChecklistEvidenceUploadTarget(
    checklistId: json['checklistId'] as String? ?? '',
    storagePath: json['storagePath'] as String,
    signedUrl: json['signedUrl'] as String,
    token: json['token'] as String?,
  );
}

class RenewalCreateResult {
  const RenewalCreateResult({required this.tenancyId, this.inspectionId});

  final String tenancyId;
  final String? inspectionId;
}
