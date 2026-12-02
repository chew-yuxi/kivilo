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
};

class ApiFailure implements Exception {
  const ApiFailure(this.message, this.statusCode);

  static ApiFailure get noConnection => ApiFailure(t.errorNoConnection, null);

  factory ApiFailure.fromDio(DioException error) {
    final status = error.response?.statusCode;
    final data = error.response?.data;
    final code = data is Map ? data['error'] : null;
    final rawMessage = data is Map ? data['message'] : null;
    final serverMessage = rawMessage is String && rawMessage.trim().isNotEmpty
        ? rawMessage.trim()
        : null;
    final message = switch (code) {
      'unauthorized' => t.errorSignedOut,
      'not_found' => t.errorNotFound,
      'report_frozen' => t.errorReportFrozen,
      'invalid_request' => serverMessage ?? t.errorInvalidRequest,
      'review_incomplete' => serverMessage ?? t.errorReviewIncomplete,
      'assessment_review_incomplete' =>
        serverMessage ?? t.errorAssessmentReviewIncomplete,
      'deposit_required' =>
        serverMessage ??
            'Enter the deposit, or 0 if none was paid, before publishing.',
      'deposit_changed' =>
        serverMessage ??
            'Refresh and review the deposit before publishing.',
      'no_damage_unconfirmed' => t.errorNoDamageUnconfirmed,
      'invalid_input' || 'review_required' =>
        serverMessage ?? t.errorInvalidRequest,
      'invalid_state' => serverMessage ?? t.errorInvalidState,
      'signing_changed' =>
        serverMessage ??
            'This signing request has changed. Refresh and check the latest status.',
      'statement_changed' =>
        serverMessage ??
            'This deposit statement has been updated. Refresh to view the latest version.',
      'rate_limited' =>
        serverMessage ?? 'Too many requests right now. Wait a moment and try again.',
      'capture_conflict' => serverMessage ?? t.errorCaptureConflict,
      'capture_missing' => t.errorCaptureMissing,
      'evidence_missing' => t.errorEvidenceMissing,
      'finding_photos_pending' =>
        serverMessage ??
            'Finding photos are still uploading. Wait a moment and try again.',
      'document_missing' =>
        serverMessage ??
            'The document upload did not finish. Your photo is still on this phone. Retry the upload.',
      'document_conflict' =>
        serverMessage ??
            'This document changed. Refresh and check the latest file.',
      'invalid_document' =>
        serverMessage ??
            'Choose a PDF, JPEG, PNG or WebP file smaller than 10 MB.',
      'invalid_floor_plan' =>
        serverMessage ??
            'Choose a valid PDF, JPEG, PNG or WebP floor plan.',
      'floor_plan_missing' || 'floor_plan_conflict' =>
        serverMessage ??
            'This floor plan changed or could not be saved. Refresh and try again.',
      'staging_limit_reached' ||
          'staging_unavailable' ||
          'staging_rate_limited' ||
          'staging_failed' ||
          'invalid_marketing_media' ||
          'marketing_media_missing' =>
        serverMessage ?? 'Virtual staging could not run right now. Please try again.',
      // Says what happened and nothing about buying: store rules forbid pointing an
      // app user at a purchase made outside the store.
      'plan_limit' => t.errorPlanLimit,
      // Like plan_limit: what happened, and nothing about buying.
      'check_limit' =>
        'The Free plan includes 3 client checks per agent, and all 3 are used.',
      'maintenance_conflict' => serverMessage ?? t.errorMaintenanceConflict,
      'move_in_defect_stale_target' => t.errorMoveInDefectStale,
      'agency_conflict' =>
        serverMessage != null
            ? (_agencyMessages[serverMessage] ?? serverMessage)
            : t.errorAgencyConflict,
      'billing_conflict' || 'billing_unavailable' || 'invalid_purchase' =>
        serverMessage ??
            'Your subscription could not be updated. Restore purchases and try again.',
      'purchase_not_found' =>
        'This purchase belongs to another Kivilo account. Sign in to the account that bought it to restore access.',
      'property_history' => t.errorPropertyHistory,
      'property_restore_expired' => t.errorPropertyRestoreExpired,
      'property_trashed' =>
        serverMessage ??
            'This property was deleted. Restore it from Properties -> Recently deleted before continuing.',
      'restore_room_first' =>
        serverMessage ??
            'Its room was deleted too. Restore the room first, then this.',
      'finding_save_conflict' => serverMessage ?? t.errorFindingSaveConflict,
      _ =>
        serverMessage ??
            (status == null
                ? noConnection.message
                : code is String && code.isNotEmpty
                ? '${t.errorServer(status)} [$code]'
                : t.errorServer(status)),
    };
    return ApiFailure(message, status);
  }

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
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
