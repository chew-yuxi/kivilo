import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../l10n/l10n.dart';
import 'error_reporter.dart';

/// The server explains a team refusal in an English sentence and no code, so the
/// sentence is the key. One the app does not know yet is shown as the server wrote it.
Map<String, String> get _agencyMessages => {
  'A landlord or tenant cannot be assigned as an agent on their own tenancy.': t.agencyErrPartyAsAgent,
  'A tenancy already assigned to a team cannot be moved to another team.': t.agencyErrAlreadyInTeam,
  'An invitation is already pending. Use Resend invitation if needed.': t.agencyErrInvitationPending,
  'Choose a responsible lead agent.': t.agencyErrChooseLead,
  'Choose a team before assigning team members.': t.agencyErrChooseTeam,
  'Choose active members of this team.': t.agencyErrChooseActive,
  'Choose an active team member to take over this person’s properties.': t.agencyErrChooseSuccessor,
  'Make another active member an owner before removing the last owner.': t.agencyErrLastOwner,
  'Make another member an owner of each team you own before requesting account deletion.': t.agencyErrOwnerDeletion,
  'Only a team owner can change ownership.': t.agencyErrOwnerOnly,
  'The new lead cannot be a landlord or tenant on one of these tenancies.': t.agencyErrLeadIsParty,
  'This invitation has expired. Ask a team manager to send it again.': t.agencyErrInvitationExpired,
  'This person has already joined the team.': t.agencyErrAlreadyJoined,
  'This person has team-wide access as an owner or manager. Change their team role to remove that access.': t.agencyErrTeamWideAccess,
  'This person is already a team member.': t.agencyErrAlreadyMember,
  'This team member must accept an invitation before being assigned work.': t.agencyErrMustAccept,
  'This tenancy’s team changed. Refresh and try again.': t.agencyErrTeamChanged,
  'Use Remove member to remove an active team member.': t.agencyErrUseRemove,
  'Wait for the invitation to be accepted before changing this role.': t.agencyErrWaitAccept,
  'This team needs another paid seat. Ask its billing manager to add a seat before accepting.': t.agencyErrSeatLimit,
  'This member manages the team’s paid subscription. Cancel it and wait until it ends before removing their billing access.': t.agencyErrBillingManager,
};

final _storeRestrictedCopy = RegExp(
  r'upgrade|buy|purchase|subscribe|website|my\.kivilo\.app|credit pack|\bpro\b|S\$',
  caseSensitive: false,
);

String? _safeServerMessage(String? message) =>
    message != null && !_storeRestrictedCopy.hasMatch(message) ? message : null;

class ApiFailure implements Exception {
  const ApiFailure(this.message, this.statusCode, {this.code});

  static ApiFailure get noConnection => ApiFailure(t.errorNoConnection, null);

  factory ApiFailure.fromDio(DioException error) {
    if (error.error case final ApiFailure failure) {
      return failure;
    }
    final status = error.response?.statusCode;
    final data = error.response?.data;
    final code = data is Map ? data['error'] : null;
    final rawMessage = data is Map ? data['message'] : null;
    final serverMessage = rawMessage is String && rawMessage.trim().isNotEmpty
        ? rawMessage.trim()
        : null;
    final message = switch (code) {
      'unauthorized' => t.errorSignedOut,
      'not_found' => serverMessage ?? t.errorNotFound,
      'referral_not_found' => t.errorReferralNotFound,
      'referral_invalid_code' || 'invalid_code' => t.errorReferralInvalidCode,
      'referral_self' || 'self_referral' => t.errorReferralSelf,
      'referral_already_claimed' ||
          'already_claimed' => t.errorReferralAlreadyClaimed,
      'referral_ineligible' ||
          'account_ineligible' => t.errorReferralIneligible,
      'report_frozen' => t.errorReportFrozen,
      'invalid_request' => serverMessage ?? t.errorInvalidRequest,
      'review_incomplete' => serverMessage ?? t.errorReviewIncomplete,
      'assessment_review_incomplete' =>
        serverMessage ?? t.errorAssessmentReviewIncomplete,
      'deposit_required' =>
        serverMessage ?? t.errorDepositRequired,
      'deposit_changed' =>
        serverMessage ?? t.errorDepositChanged,
      'no_damage_unconfirmed' => t.errorNoDamageUnconfirmed,
      'invalid_input' || 'review_required' =>
        serverMessage ?? t.errorInvalidRequest,
      'invalid_state' => serverMessage ?? t.errorInvalidState,
      'signing_changed' =>
        serverMessage ?? t.errorSigningChanged,
      'statement_changed' =>
        serverMessage ?? t.errorStatementChanged,
      'rate_limited' =>
        serverMessage != null &&
                (serverMessage.startsWith('Daily limit reached') ||
                    serverMessage.startsWith('Too many listing descriptions'))
            ? t.errorListingCopyLimit
            : _safeServerMessage(serverMessage) ?? t.errorRateLimited,
      'listing_copy_limit' => t.errorListingCopyLimit,
      'marketing_photo_limit' =>
        _safeServerMessage(serverMessage) ?? t.errorMarketingPhotoLimit,
      'storage_quota_exceeded' =>
        _safeServerMessage(serverMessage) ?? t.errorStorageQuota,
      'capture_conflict' => serverMessage ?? t.errorCaptureConflict,
      'capture_missing' => t.errorCaptureMissing,
      'evidence_missing' => t.errorEvidenceMissing,
      'finding_photos_pending' =>
        serverMessage ?? t.errorFindingPhotosPending,
      'document_missing' =>
        serverMessage ?? t.errorDocumentMissing,
      'document_conflict' =>
        serverMessage ?? t.errorDocumentConflict,
      'invalid_document' =>
        serverMessage ?? t.errorInvalidDocument,
      'invalid_floor_plan' =>
        serverMessage ?? t.errorInvalidFloorPlan,
      'floor_plan_missing' || 'floor_plan_conflict' =>
        serverMessage ?? t.errorFloorPlanConflict,
      'staging_limit_reached' =>
        _safeServerMessage(serverMessage) ?? t.errorStagingLimit,
      'staging_unavailable' ||
          'staging_rate_limited' ||
          'staging_failed' ||
          'invalid_marketing_media' ||
          'marketing_media_missing' =>
        _safeServerMessage(serverMessage) ?? t.errorStagingFailed,
      // Says what happened and nothing about buying: store rules forbid pointing an
      // app user at a purchase made outside the store.
      'plan_limit' => t.errorPlanLimit,
      // Like plan_limit: what happened, and nothing about buying.
      'check_limit' => t.errorCheckLimit,
      'maintenance_conflict' => serverMessage ?? t.errorMaintenanceConflict,
      'move_in_defect_stale_target' => t.errorMoveInDefectStale,
      'agency_conflict' =>
        serverMessage != null
            ? (_agencyMessages[serverMessage] ?? serverMessage)
            : t.errorAgencyConflict,
      'billing_conflict' || 'billing_unavailable' || 'invalid_purchase' =>
        serverMessage ?? t.errorBillingConflict,
      'purchase_not_found' => t.errorPurchaseNotFound,
      'property_history' => t.errorPropertyHistory,
      'property_restore_expired' => t.errorPropertyRestoreExpired,
      'property_trashed' =>
        serverMessage ?? t.errorPropertyTrashed,
      'restore_room_first' =>
        serverMessage ?? t.errorRestoreRoomFirst,
      'finding_save_conflict' => serverMessage ?? t.errorFindingSaveConflict,
      _ =>
        serverMessage ??
            (status == null
                ? noConnection.message
                : t.errorServer(status)),
    };
    return ApiFailure(message, status, code: code is String ? code : null);
  }

  final String message;
  final int? statusCode;
  final String? code;

  @override
  String toString() => message;
}

bool isPlanLimitError(Object error) {
  final failure = error is ApiFailure
      ? error
      : error is DioException
      ? ApiFailure.fromDio(error)
      : null;
  if (failure == null) return false;
  return failure.code == 'plan_limit' || failure.message == t.errorPlanLimit;
}

bool isQuotaUpgradeError(Object error) {
  final failure = error is ApiFailure
      ? error
      : error is DioException
      ? ApiFailure.fromDio(error)
      : null;
  if (failure == null) return false;
  return const {
        'listing_copy_limit',
        'storage_quota_exceeded',
        'marketing_photo_limit',
      }.contains(failure.code) ||
      failure.message == t.errorListingCopyLimit ||
      failure.message == t.errorStorageQuota ||
      failure.message == t.errorMarketingPhotoLimit;
}

/// The sentence to show when [error] stops something a person asked for. A failure
/// from the server, or one this app raised for a person to read, already carries one.
/// Anything else is a programmer's message, such as a file the phone could not read or
/// a plugin that failed, which means nothing to an agent: it is reported to us and a
/// plain sentence is shown instead.
String plainError(Object error) {
  if (error is ApiFailure) return error.message;
  if (error is DioException) return ApiFailure.fromDio(error).message;
  debugPrint('$error');
  // Where it was thrown when the error carries that, otherwise where it was shown.
  ErrorReporter.report(
    error,
    (error is Error ? error.stackTrace : null) ?? StackTrace.current,
    'caught',
  );
  return t.errorUnexpected;
}
