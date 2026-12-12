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

/// Plain-English Singapore agent copy for sharing a public tracked listing.
String whatsappListingMessage({
  required String address,
  required String listingLink,
  String? headline,
}) {
  final trimmedHeadline = headline?.trim() ?? '';
  if (trimmedHeadline.isNotEmpty) {
    return '$trimmedHeadline\n$address\nView verified photos and unit details: $listingLink';
  }
  return 'View verified photos and unit details for $address on Kivilo:\n$listingLink';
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
