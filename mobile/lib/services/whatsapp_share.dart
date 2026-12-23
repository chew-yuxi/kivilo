import '../l10n/l10n.dart';
import 'external_url.dart';

/// Canonical public web origin for customer-facing links shared via WhatsApp.
/// Kept separate from [Config.apiBase] so production builds never leak an
/// internal API host into messages sent to landlords or tenants.
const String kiviloPublicWebOrigin = 'https://my.kivilo.app';

/// Canonical public Kivilo app download URL for party invites.
const String kiviloPublicAppUrl = 'https://kivilo.app';

/// Resolves [path] against [kiviloPublicWebOrigin], or [base] when provided.
Uri kiviloPublicWebUri(String path, {Uri? base}) =>
    (base ?? Uri.parse(kiviloPublicWebOrigin)).resolve(path);

/// Builds a safe `https://wa.me/?text=...` universal link for 1-tap WhatsApp
/// sharing without introducing native plugins or custom URL schemes.
Uri buildWhatsAppUri(String text) {
  final cleaned = text.trim();
  return Uri.parse(
    'https://wa.me/?text=${Uri.encodeComponent(cleaned)}',
  );
}

/// Builds the authenticated web signing URL for an inspection.
String kiviloSigningLink(
  String inspectionId, {
  String? email,
  int? round,
  Uri? base,
}) {
  final uri = kiviloPublicWebUri(
    '/sign/${Uri.encodeComponent(inspectionId)}',
    base: base,
  );
  final trimmed = email?.trim() ?? '';
  final params = <String, String>{
    if (trimmed.isNotEmpty) 'email': trimmed,
    if (round != null && round >= 0) 'round': '$round',
  };
  if (params.isEmpty) return uri.toString();
  return uri.replace(queryParameters: params).toString();
}

/// Plain-English Singapore agent copy for sharing a signing link on WhatsApp.
String whatsappSigningLinkMessage({
  required String address,
  required String reportKind,
  required String signingLink,
  String? recipientName,
}) {
  final greeting = recipientName != null && recipientName.trim().isNotEmpty
      ? 'Hi ${recipientName.trim()},'
      : 'Hi,';
  return '$greeting your $reportKind report for $address is ready to review and sign on Kivilo:\n$signingLink';
}

/// Plain-English Singapore agent copy for sharing a completed report on WhatsApp.
String whatsappCompletedReportMessage({
  required String address,
  required String reportKind,
  required String reportLink,
}) =>
    'Here is the completed $reportKind report for $address on Kivilo:\n$reportLink';

/// Plain-English Singapore agent copy for inviting a landlord or tenant to Kivilo.
String whatsappPartyInviteMessage({
  required String address,
  required bool isLandlord,
  String? inviteLink,
  String appUrl = kiviloPublicAppUrl,
  String? partyName,
  String? partyEmail,
}) {
  final greeting = partyName != null && partyName.trim().isNotEmpty
      ? 'Hi ${partyName.trim()},'
      : 'Hi,';
  final emailClause = partyEmail != null && partyEmail.trim().isNotEmpty
      ? ' with ${partyEmail.trim()}'
      : '';
  final loginUrl = (inviteLink != null && inviteLink.trim().isNotEmpty)
      ? inviteLink.trim()
      : kiviloPublicWebUri('/login').toString();
  if (isLandlord) {
    return '$greeting I added $address on Kivilo. Sign in$emailClause on the Kivilo app ($appUrl) or at $loginUrl to see it under Homes I own.';
  }
  return '$greeting I added your tenancy at $address on Kivilo. Sign in$emailClause on the Kivilo app ($appUrl) or at $loginUrl to see it under Homes I rent.';
}

/// Plain-English Singapore/Malaysia agent copy for sharing a public tracked
/// listing, including mandatory CEA (SG) or BOVAEP (MY) advertiser particulars
/// when provided.
String whatsappListingMessage({
  required String address,
  required String listingLink,
  String? headline,
  String? askingPriceLabel,
  String? specsSummary,
  String? availableFromLabel,
  String? agentName,
  String? agentCea,
  String? agencyName,
  String? agencyLicence,
  String? contactPhone,
  String? agencyPhone,
  String country = 'SG',
  bool includeViewingNote = false,
  int? photoCount,
}) {
  final trimmedHeadline = headline?.trim() ?? '';
  final trimmedPrice = askingPriceLabel?.trim() ?? '';
  final trimmedSpecs = specsSummary?.trim() ?? '';
  final trimmedAvailable = availableFromLabel?.trim() ?? '';
  final hasPhotos = photoCount == null || photoCount > 0;
  final details = <String>[
    if (trimmedHeadline.isNotEmpty) trimmedHeadline,
    address,
    if (trimmedPrice.isNotEmpty) trimmedPrice,
    if (trimmedSpecs.isNotEmpty) trimmedSpecs,
    if (trimmedAvailable.isNotEmpty) 'Available $trimmedAvailable',
  ];
  final hasRichDetails =
      trimmedPrice.isNotEmpty ||
      trimmedSpecs.isNotEmpty ||
      trimmedAvailable.isNotEmpty;
  final linkPhrase = hasPhotos
      ? 'View verified photos and unit details'
      : 'View unit details';
  final richLinkLabel = hasPhotos ? 'Photos and details' : 'View unit details';
  final baseBody = hasRichDetails
      ? '${details.join('\n')}\n$richLinkLabel: $listingLink'
      : trimmedHeadline.isNotEmpty
      ? '$trimmedHeadline\n$address\n$linkPhrase: $listingLink'
      : '$linkPhrase for $address on Kivilo:\n$listingLink';
  final body = includeViewingNote
      ? '$baseBody\nReply here to arrange a viewing.'
      : baseBody;

  final isMy = country == 'MY';
  final name = agentName?.trim() ?? '';
  final rawReg = agentCea?.trim() ?? '';
  final formattedReg = rawReg.isEmpty
      ? ''
      : isMy
      ? (RegExp(
              r'^(?:REN|REA|PEA)(?=$|[\s\d\-/])',
              caseSensitive: false,
            ).hasMatch(rawReg)
            ? rawReg
            : 'REN $rawReg')
      : (RegExp(
              r'^CEA(?=$|[\s\d\-/])',
              caseSensitive: false,
            ).hasMatch(rawReg)
            ? rawReg
            : 'CEA $rawReg');
  final agency = agencyName?.trim() ?? '';
  final rawLicence = agencyLicence?.trim() ?? '';
  final formattedLicence = rawLicence.isEmpty
      ? ''
      : isMy
      ? rawLicence
      : (RegExp(r'^Licence\b', caseSensitive: false).hasMatch(rawLicence)
            ? rawLicence
            : 'Licence $rawLicence');
  final mobile = contactPhone?.trim() ?? '';
  final office = agencyPhone?.trim() ?? '';
  final distinctPhones =
      mobile.isNotEmpty &&
      office.isNotEmpty &&
      mobile.replaceAll(RegExp(r'\s+'), '') !=
          office.replaceAll(RegExp(r'\s+'), '');

  final agentLine = [
    if (name.isNotEmpty) name,
    if (formattedReg.isNotEmpty) formattedReg,
    if (distinctPhones) mobile,
  ].join(', ');
  final agencyLine = [
    if (agency.isNotEmpty) agency,
    if (formattedLicence.isNotEmpty) formattedLicence,
    if (distinctPhones)
      office
    else if (mobile.isNotEmpty)
      mobile
    else if (office.isNotEmpty)
      office,
  ].join(', ');
  final particulars = [
    if (agentLine.isNotEmpty) agentLine,
    if (agencyLine.isNotEmpty) agencyLine,
  ].join('\n');

  if (particulars.isEmpty) return body;
  return '$body\n\n$particulars';
}

/// Plain-English Singapore agent copy for sharing a referral link.
String whatsappReferralMessage({
  required String shareUrl,
  int welcomeCredits = 3,
  int rewardCredits = 5,
  String? customText,
}) {
  final custom = customText?.trim() ?? '';
  if (custom.isNotEmpty) return custom;
  final creditWord = welcomeCredits == 1 ? 'credit' : 'credits';
  return 'Try Kivilo with $welcomeCredits bonus virtual staging $creditWord '
      'for your next handover or listing:\n$shareUrl';
}

/// Launches WhatsApp with [text] via `https://wa.me/?text=...`.
Future<void> shareOnWhatsApp(
  String text, {
  String? failureMessage,
  UrlLauncherFn? launcher,
}) => openWebUrl(
  buildWhatsAppUri(text),
  failureMessage: failureMessage ?? t.whatsappOpenFailed,
  launcher: launcher,
);
