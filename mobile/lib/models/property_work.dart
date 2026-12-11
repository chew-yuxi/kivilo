import '../ui/kivilo_format.dart';
import 'cdd.dart';
import 'floor_plan.dart';
import 'listing.dart';
import 'maintenance.dart';

/// One property in the Properties tab, at the stage of its newest term.
class PropertyWorkItem {
  const PropertyWorkItem({
    required this.id,
    required this.address,
    required this.state,
    this.landlord = '',
    required this.tenant,
    required this.stage,
    required this.stageLabel,
    required this.reports,
    this.agencyName,
    this.leadAgentName,
    this.nextInspectionId,
    this.nextInspectionKind,
    this.startDate,
    this.endDate,
    this.coverUrl,
    this.nextStep,
    this.attention = const PropertyAttention(),
    this.marketingPhotoCount = 0,
    this.listingSlug,
    this.listingPublished = false,
    this.listingViews = 0,
    this.listingEnquiries = 0,
  });
  final String id;
  final String address;
  final String state;
  final String landlord;
  final String tenant;
  final String stage;
  final String stageLabel;
  final int reports;
  final String? agencyName;
  final String? leadAgentName;
  final String? nextInspectionId;
  final String? nextInspectionKind;

  /// The current term's lease, for the card's timeline. Absent in a copy saved before
  /// the server sent them.
  final String? startDate;
  final String? endDate;

  /// A photo from the newest check-in, its small copy where there is one.
  final String? coverUrl;

  /// What is next and who it waits on, where the stage label alone would be vague.
  final String? nextStep;
  final PropertyAttention attention;
  final int marketingPhotoCount;
  final String? listingSlug;
  final bool listingPublished;
  final int listingViews;
  final int listingEnquiries;

  factory PropertyWorkItem.fromJson(Map<String, dynamic> json) =>
      PropertyWorkItem(
        id: json['id'] as String,
        address: json['address'] as String,
        state: json['state'] as String,
        landlord: json['landlord'] as String? ?? '',
        tenant: json['tenant'] as String? ?? '',
        stage: json['stage'] as String,
        stageLabel: json['stageLabel'] as String,
        reports: (json['reports'] as num?)?.toInt() ?? 0,
        agencyName: json['agencyName'] as String?,
        leadAgentName: json['leadAgentName'] as String?,
        nextInspectionId: json['nextInspectionId'] as String?,
        nextInspectionKind: json['nextInspectionKind'] as String?,
        startDate: json['startDate'] as String?,
        endDate: json['endDate'] as String?,
        coverUrl: json['coverUrl'] as String?,
        nextStep: json['nextStep'] as String?,
        attention: json['attention'] == null
            ? const PropertyAttention()
            : PropertyAttention.fromJson(
                json['attention'] as Map<String, dynamic>,
              ),
        marketingPhotoCount: (json['marketingPhotoCount'] as num?)?.toInt() ?? 0,
        listingSlug: json['listingSlug'] as String?,
        listingPublished: json['listingPublished'] == true,
        listingViews: (json['listingViews'] as num?)?.toInt() ?? 0,
        listingEnquiries: (json['listingEnquiries'] as num?)?.toInt() ?? 0,
      );
}

/// What is waiting on someone at a property, as counts for the card.
class PropertyAttention {
  const PropertyAttention({
    this.openRepairs = 0,
    this.pendingUpdates = 0,
    this.depositAnswersMissing = 0,
  });
  final int openRepairs;
  final int pendingUpdates;
  final int depositAnswersMissing;

  factory PropertyAttention.fromJson(Map<String, dynamic> json) =>
      PropertyAttention(
        openRepairs: json['openRepairs'] as int? ?? 0,
        pendingUpdates: json['pendingUpdates'] as int? ?? 0,
        depositAnswersMissing: json['depositAnswersMissing'] as int? ?? 0,
      );
}

class PropertyReport {
  const PropertyReport({
    required this.id,
    required this.kind,
    required this.status,
    required this.createdAt,
  });
  final String id;
  final String kind;
  final String status;
  final String createdAt;

  String get kindLabel => kind == 'CHECK_OUT' ? 'Check-out' : 'Check-in';

  factory PropertyReport.fromJson(Map<String, dynamic> json) => PropertyReport(
    id: json['id'] as String,
    kind: json['kind'] as String,
    status: json['status'] as String,
    createdAt: json['createdAt'] as String,
  );
}

/// One tenancy at the property. [tenancy] is set when its repairs and assets screen
/// can be opened, which needs a running term.
class PropertyTerm {
  const PropertyTerm({
    required this.tenancyId,
    required this.startDate,
    required this.endDate,
    required this.tenant,
    required this.landlord,
    required this.reports,
    this.landlordEmail,
    this.tenantEmail,
    this.monthlyRent,
    this.deposit,
    this.canEditDetails = false,
    this.startCheckOutFrom,
    this.detailsLockedReason,
    this.canStartCheckIn = false,
    this.canStartCheckOut = false,
    this.canRenew = false,
    this.agencyName,
    this.leadAgentName,
    this.tenancy,
    this.canOpenDocuments = false,
    this.priorConditionReportCount = 0,
    this.verification,
  });

  /// CEA due diligence on each party, in the operators' preview; null otherwise.
  final TenancyVerification? verification;
  final String tenancyId;
  final String startDate;
  final String endDate;
  final String tenant;
  final String landlord;
  final String? landlordEmail;
  final String? tenantEmail;
  final String? monthlyRent;
  final String? deposit;
  final bool canEditDetails;
  final String? startCheckOutFrom;
  final String? detailsLockedReason;
  final bool canStartCheckIn;
  final bool canStartCheckOut;

  /// The running term this viewer may renew (its lead or an agency manager).
  final bool canRenew;
  final List<PropertyReport> reports;
  final String? agencyName;
  final String? leadAgentName;
  final TenancySummary? tenancy;
  final bool canOpenDocuments;
  final int priorConditionReportCount;

  factory PropertyTerm.fromJson(Map<String, dynamic> json) => PropertyTerm(
    tenancyId: json['tenancyId'] as String,
    startCheckOutFrom: json['startCheckOutFrom'] as String?,
    canOpenDocuments: json['canOpenDocuments'] as bool? ?? false,
    priorConditionReportCount:
        (json['priorConditionReportCount'] as num?)?.toInt() ?? 0,
    verification: switch (json['verification']) {
      {'enabled': true} && final Map checks => TenancyVerification.fromJson(checks.cast<String, dynamic>()),
      _ => null,
    },
    startDate: json['startDate'] as String,
    endDate: json['endDate'] as String,
    tenant: json['tenant'] as String,
    landlord: json['landlord'] as String,
    landlordEmail: json['landlordEmail'] as String?,
    tenantEmail: json['tenantEmail'] as String?,
    monthlyRent: json['monthlyRent'] as String?,
    deposit: json['deposit'] as String?,
    canEditDetails: json['canEditDetails'] as bool? ?? false,
    detailsLockedReason: json['detailsLockedReason'] as String?,
    canStartCheckIn: json['canStartCheckIn'] as bool? ?? false,
    canStartCheckOut: json['canStartCheckOut'] as bool? ?? false,
    canRenew: json['canRenew'] as bool? ?? false,
    agencyName: json['agencyName'] as String?,
    leadAgentName: json['leadAgentName'] as String?,
    tenancy: json['tenancy'] == null
        ? null
        : TenancySummary.fromJson(json['tenancy'] as Map<String, dynamic>),
    reports: (json['reports'] as List<dynamic>)
        .map((value) => PropertyReport.fromJson(value as Map<String, dynamic>))
        .toList(),
  );
}

class PropertyOverview {
  const PropertyOverview({
    required this.id,
    required this.address,
    required this.line1,
    required this.postalCode,
    required this.propertyType,
    required this.state,
    required this.stage,
    required this.stageLabel,
    required this.canOpenTimeline,
    required this.terms,
    this.canOpenMarketing = false,
    this.unit,
    this.canEditPropertyDetails = false,
    this.propertyDetailsLockedReason,
    this.nextInspectionId,
    this.nextInspectionKind,
    this.nextStep,
    this.attention = const PropertyAttention(),
    this.country = 'SG',
    this.currency = 'SGD',
    this.floorPlans = const [],
    this.canEditFloorPlans = false,
    this.bedrooms,
    this.bathrooms,
    this.areaSqft,
    this.agencyId,
    this.agencyName,
    this.landlordId,
    this.landlordName,
    this.landlordEmail,
    this.canInviteLandlord = false,
    this.landlordInvitedAt,
    this.canInviteTenant = false,
    this.tenantInvitedAt,
    this.marketingPhotoCount = 0,
    this.listing,
  });
  final String id;
  final String address;

  /// Never changes. Every term's rent and deposit are in [currency].
  final String country;
  final String currency;
  final List<PropertyFloorPlan> floorPlans;
  final bool canEditFloorPlans;
  final int? bedrooms;
  final int? bathrooms;
  final int? areaSqft;
  final String? agencyId;
  final String? agencyName;
  final String? landlordId;
  final String? landlordName;
  final String? landlordEmail;
  final bool canInviteLandlord;
  final String? landlordInvitedAt;
  final bool canInviteTenant;
  final String? tenantInvitedAt;
  final int marketingPhotoCount;
  final PropertyListingSummary? listing;
  final String line1;
  final String? unit;
  final String postalCode;
  final String propertyType;
  final String state;
  final String stage;
  final String stageLabel;
  final bool canOpenTimeline;
  final bool canOpenMarketing;
  final bool canEditPropertyDetails;
  final String? propertyDetailsLockedReason;
  final List<PropertyTerm> terms;
  final String? nextInspectionId;
  final String? nextInspectionKind;

  /// The same next step and waiting counts as the property's card.
  final String? nextStep;
  final PropertyAttention attention;

  factory PropertyOverview.fromJson(
    Map<String, dynamic> json,
  ) => PropertyOverview(
    id: json['id'] as String,
    address: json['address'] as String,
    country: countryOf(json),
    currency: currencyOf(json),
    floorPlans: PropertyFloorPlan.listFromJson(json['floorPlans']),
    canEditFloorPlans: json['canEditFloorPlans'] == true,
    bedrooms: (json['bedrooms'] as num?)?.toInt(),
    bathrooms: (json['bathrooms'] as num?)?.toInt(),
    areaSqft: (json['areaSqft'] as num?)?.toInt(),
    agencyId: json['agencyId'] as String?,
    agencyName: json['agencyName'] as String?,
    landlordId: json['landlordId'] as String?,
    landlordName: json['landlordName'] as String?,
    landlordEmail: json['landlordEmail'] as String?,
    canInviteLandlord: json['canInviteLandlord'] == true,
    landlordInvitedAt: json['landlordInvitedAt'] as String?,
    canInviteTenant: json['canInviteTenant'] == true,
    tenantInvitedAt: json['tenantInvitedAt'] as String?,
    marketingPhotoCount: (json['marketingPhotoCount'] as num?)?.toInt() ?? 0,
    listing: json['listing'] == null
        ? null
        : PropertyListingSummary.fromJson(
            json['listing'] as Map<String, dynamic>,
          ),
    line1: json['line1'] as String? ?? json['address'] as String,
    unit: json['unit'] as String?,
    postalCode: json['postalCode'] as String? ?? '',
    propertyType: json['propertyType'] as String? ?? 'PRIVATE_NON_LANDED',
    state: json['state'] as String,
    stage: json['stage'] as String,
    stageLabel: json['stageLabel'] as String,
    canOpenTimeline: json['canOpenTimeline'] as bool,
    canOpenMarketing: json['canOpenMarketing'] as bool? ?? false,
    canEditPropertyDetails: json['canEditPropertyDetails'] as bool? ?? false,
    propertyDetailsLockedReason: json['propertyDetailsLockedReason'] as String?,
    nextInspectionId: json['nextInspectionId'] as String?,
    nextInspectionKind: json['nextInspectionKind'] as String?,
    nextStep: json['nextStep'] as String?,
    attention: json['attention'] == null
        ? const PropertyAttention()
        : PropertyAttention.fromJson(json['attention'] as Map<String, dynamic>),
    terms: (json['terms'] as List<dynamic>)
        .map((value) => PropertyTerm.fromJson(value as Map<String, dynamic>))
        .toList(),
  );
}

/// A property where this account may start a new tenancy, for New check-in's picker.
/// [rooms] are the last check-in's room names, offered to start with; names only.
class StartableProperty {
  const StartableProperty({
    required this.id,
    required this.address,
    required this.propertyType,
    required this.lastTenant,
    required this.lastEndDate,
    this.agencyId,
    this.agencyName,
    this.furnishingLevel,
    this.rooms = const [],
    this.lastLandlordName,
    this.lastLandlordEmail,
    this.country = 'SG',
    this.latestCompletedCheckOutId,
    this.latestCompletedCheckOutDate,
    this.latestCompletedCheckOutPhotoCount = 0,
  });
  final String id;
  final String address;
  final String propertyType;

  /// A new tenancy here is in this country and its currency.
  final String country;
  final String lastTenant;
  final String lastEndDate;
  final String? agencyId;
  final String? agencyName;
  final String? furnishingLevel;
  final List<String> rooms;

  /// The latest tenancy's landlord, offered as the new tenancy's.
  final String? lastLandlordName;
  final String? lastLandlordEmail;

  /// Latest completed check-out this account can read, offered for an as-is check-in.
  final String? latestCompletedCheckOutId;
  final String? latestCompletedCheckOutDate;
  final int latestCompletedCheckOutPhotoCount;

  bool get hasCompletedCheckOut => latestCompletedCheckOutId != null;

  factory StartableProperty.fromJson(Map<String, dynamic> json) =>
      StartableProperty(
        id: json['id'] as String,
        address: json['address'] as String,
        propertyType: json['propertyType'] as String,
        country: countryOf(json),
        lastTenant: json['lastTenant'] as String? ?? '',
        lastEndDate: json['lastEndDate'] as String? ?? '',
        agencyId: json['agencyId'] as String?,
        agencyName: json['agencyName'] as String?,
        furnishingLevel: json['furnishingLevel'] as String?,
        rooms: ((json['rooms'] as List<dynamic>?) ?? const []).cast<String>(),
        lastLandlordName:
            (json['lastLandlord'] as Map<String, dynamic>?)?['name'] as String?,
        lastLandlordEmail:
            (json['lastLandlord'] as Map<String, dynamic>?)?['email'] as String?,
        latestCompletedCheckOutId: json['latestCompletedCheckOutId'] as String?,
        latestCompletedCheckOutDate:
            json['latestCompletedCheckOutDate'] as String?,
        latestCompletedCheckOutPhotoCount:
            json['latestCompletedCheckOutPhotoCount'] as int? ?? 0,
      );

  Map<String, dynamic> toJson() => {
    'id': id,
    'address': address,
    'propertyType': propertyType,
    'country': country,
    'lastTenant': lastTenant,
    'lastEndDate': lastEndDate,
    'agencyId': agencyId,
    'agencyName': agencyName,
    'furnishingLevel': furnishingLevel,
    'rooms': rooms,
    'lastLandlord': lastLandlordName == null
        ? null
        : {'name': lastLandlordName, 'email': lastLandlordEmail},
    'latestCompletedCheckOutId': latestCompletedCheckOutId,
    'latestCompletedCheckOutDate': latestCompletedCheckOutDate,
    'latestCompletedCheckOutPhotoCount': latestCompletedCheckOutPhotoCount,
  };
}

/// A landlord or tenant on a tenancy this account works, offered to fill New
/// check-in's people fields. [roles] are LANDLORD and/or TENANT.
class Contact {
  const Contact({required this.name, this.email, this.roles = const []});
  final String name;
  final String? email;
  final List<String> roles;

  factory Contact.fromJson(Map<String, dynamic> json) => Contact(
    name: json['name'] as String,
    email: json['email'] as String?,
    roles: ((json['roles'] as List<dynamic>?) ?? const []).cast<String>(),
  );
}

/// A Singapore address from OneMap Search: the street address, postal code, and
/// optional best-guess property type from static official datasets. The unit and
/// everything else remain the agent's own entry, and every guess can be changed.
class AddressMatch {
  const AddressMatch({
    required this.line1,
    required this.postalCode,
    this.building,
    this.suggestedPropertyType,
    this.suggestedSubType,
    this.suggestedBedrooms,
    this.suggestedBathrooms,
    this.suggestionReason,
  });
  final String line1;
  final String postalCode;
  final String? building;
  final String? suggestedPropertyType;
  final String? suggestedSubType;
  final int? suggestedBedrooms;
  final int? suggestedBathrooms;
  final String? suggestionReason;

  factory AddressMatch.fromJson(Map<String, dynamic> json) => AddressMatch(
    line1: json['line1'] as String,
    postalCode: json['postalCode'] as String,
    building: json['building'] as String?,
    suggestedPropertyType: json['suggestedPropertyType'] as String?,
    suggestedSubType: json['suggestedSubType'] as String?,
    suggestedBedrooms: json['suggestedBedrooms'] as int?,
    suggestedBathrooms: json['suggestedBathrooms'] as int?,
    suggestionReason: json['suggestionReason'] as String?,
  );
}

/// Pre-lease property owned by the signed-in landlord before any tenancy exists.
class OwnedPropertySummary {
  const OwnedPropertySummary({
    required this.id,
    required this.address,
    this.country = 'SG',
    this.propertyType = 'PRIVATE_NON_LANDED',
    this.state = 'ACTIVE',
    this.bedrooms,
    this.bathrooms,
    this.areaSqft,
    this.agentName,
    this.agencyName,
    this.coverUrl,
    this.marketingPhotoCount = 0,
    this.floorPlanCount = 0,
    this.listingSlug,
    this.listingPublished = false,
    this.listingViews = 0,
    this.listingEnquiries = 0,
  });

  final String id;
  final String address;
  final String country;
  final String propertyType;
  final String state;
  final int? bedrooms;
  final int? bathrooms;
  final int? areaSqft;
  final String? agentName;
  final String? agencyName;
  final String? coverUrl;
  final int marketingPhotoCount;
  final int floorPlanCount;
  final String? listingSlug;
  final bool listingPublished;
  final int listingViews;
  final int listingEnquiries;

  factory OwnedPropertySummary.fromJson(Map<String, dynamic> json) =>
      OwnedPropertySummary(
        id: json['id'] as String,
        address: json['address'] as String,
        country: json['country'] as String? ?? 'SG',
        propertyType: json['propertyType'] as String? ?? 'PRIVATE_NON_LANDED',
        state: json['state'] as String? ?? 'ACTIVE',
        bedrooms: (json['bedrooms'] as num?)?.toInt(),
        bathrooms: (json['bathrooms'] as num?)?.toInt(),
        areaSqft: (json['areaSqft'] as num?)?.toInt(),
        agentName: json['agentName'] as String?,
        agencyName: json['agencyName'] as String?,
        coverUrl: json['coverUrl'] as String?,
        marketingPhotoCount: (json['marketingPhotoCount'] as num?)?.toInt() ?? 0,
        floorPlanCount: (json['floorPlanCount'] as num?)?.toInt() ?? 0,
        listingSlug: json['listingSlug'] as String?,
        listingPublished: json['listingPublished'] as bool? ?? false,
        listingViews: (json['listingViews'] as num?)?.toInt() ?? 0,
        listingEnquiries: (json['listingEnquiries'] as num?)?.toInt() ?? 0,
      );
}
