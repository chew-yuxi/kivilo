import { after } from 'next/server'
import { currentStakeholder } from '@/lib/auth'
import { recordServerError } from '@/lib/errors'
import type { Stakeholder } from '@/generated/prisma'
import { PlayBillingError } from '@/lib/play-billing-errors'
import { AppleBillingError } from '@/lib/apple-billing-errors'
import { ZodError } from 'zod'
import { MoveInDefectStaleTargetError } from '@/lib/move-in-defects'
import { AgencyActionError } from '@/lib/agency-errors'
import { PropertyLifecycleError } from '@/lib/property-errors'
import { SupportingDocumentError } from '@/lib/supporting-documents-errors'
import { FloorPlanError } from '@/lib/floor-plan-errors'
import { MarketingMediaError } from '@/lib/marketing-media-errors'
import { CddInputError, CddStateError } from '@/lib/cdd/errors'
import { ReferralError } from '@/lib/referrals'
import { StorageQuotaError } from '@/lib/storage-quota'

/// Transport for the native client. These handlers are deliberately thin: they resolve
/// the agent, call the same function the web app calls, and serialise the result. No
/// authorization logic lives here, because a second place to get it right is a second
/// place to get it wrong, which is exactly what the data-layer invariant forbids.
///
/// The proxy does not cover /api, so nothing redirects a request with no cookie; the
/// bearer check below is what refuses it.
export function authed<P>(
  handler: (agent: Stakeholder, params: P, request: Request) => Promise<unknown>,
  options: { pinOwner?: boolean } = {},
) {
  return async (request: Request, context: { params: Promise<P> }) => {
    // Resolves the same way the action inside will, and is memoized per request, so the
    // token is verified once however many times it is asked for.
    const stakeholder = await currentStakeholder()
    if (!stakeholder) {
      return Response.json({ error: 'unauthorized' }, { status: 401 })
    }
    if (options.pinOwner && request.headers.has('x-kivilo-owner') && request.headers.get('x-kivilo-owner') !== stakeholder.id) {
      return Response.json({ error: 'unauthorized' }, { status: 401 })
    }

    try {
      const result = await handler(stakeholder, await context.params, request)
      return result instanceof Response ? result : Response.json(result)
    } catch (error) {
      // A refusal and a missing row are the same 404 with the same body, so the API
      // cannot be used to discover which ids are real. Nothing else is echoed back: the
      // thrown message can carry a Prisma model name or a driver error.
      const message = error instanceof Error ? error.message : ''
      if (error instanceof PlayBillingError || error instanceof AppleBillingError) {
        const status = error.code === 'billing_unavailable' ? 503 : error.code === 'purchase_not_found' ? 404 : error.code === 'invalid_purchase' ? 400 : 409
        return Response.json({ error: error.code, message: error.message }, { status })
      }
      if (error instanceof SupportingDocumentError) {
        return Response.json({ error: error.code, message: error.message }, { status: error.code === 'invalid_document' ? 400 : 409 })
      }
      if (error instanceof FloorPlanError) {
        return Response.json({ error: error.code, message: error.message }, { status: error.code === 'invalid_floor_plan' ? 400 : 409 })
      }
      if (error instanceof StorageQuotaError) {
        return Response.json({ error: error.code, message: error.message }, { status: 403 })
      }
      if (error instanceof MarketingMediaError) {
        const status =
          error.code === 'invalid_marketing_media' ? 400
          : error.code === 'staging_limit_reached' || error.code === 'marketing_photo_limit' || error.code === 'storage_quota_exceeded' ? 403
          : error.code === 'staging_unavailable' ? 503
          : error.code === 'staging_rate_limited' ? 429
          : error.code === 'staging_failed' ? 502
          : 409
        return Response.json({ error: error.code, message: error.message }, { status })
      }
      if (error instanceof CddInputError) {
        return Response.json({ error: 'invalid_input', message: error.message }, { status: 400 })
      }
      if (error instanceof CddStateError) {
        return Response.json({ error: 'invalid_state', message: error.message }, { status: 409 })
      }
      if (error instanceof PropertyLifecycleError) {
        return Response.json({ error: error.code, message: error.message }, { status: 409 })
      }
      if (error instanceof ReferralError) {
        return Response.json({ error: error.code, message: error.message }, { status: error.status })
      }
      if (/not found/i.test(message)) {
        return Response.json({ error: 'not_found' }, { status: 404 })
      }
      if (error instanceof AgencyActionError) {
        return Response.json({ error: 'agency_conflict', message: error.message }, { status: 409 })
      }
      if (error instanceof ZodError || error instanceof SyntaxError ||
          /^(Invalid signature image|Invalid capture client id|Unsupported capture file type|Capture path|Capture type does not match|Walkthrough video must be|Photo must be under 15 MB|Photo path|Maintenance evidence path|Uploaded file exceeds the maximum allowed size\.|Uploaded file does not match its declared type\.|Unsupported logo|The landlord and tenant need different email addresses|The landlord and tenant must be different people|A landlord or tenant cannot also be an agent|This party name belongs to an existing account|That email belongs to a person with a different name|That property type is not offered|A Malaysian postcode has 5 digits|Enter a 5-digit postcode|Enter a 6-digit postal code|As-is check-in|Select the tenancy for this check-out|Same landlord needs an existing property|Address, postal code, landlord, and tenant are all required|Tenancy dates are not valid|The tenancy must end after it starts|A new tenancy keeps the same team|No previous landlord on file|Room name is required|Only photos can be marked up|Only a photo can be marked|Identity number is too short|Choose enough seats for every active team member|Add the landlord email before sending an invite|Add the tenant email before sending an invite)/.test(message)) {
        return Response.json({ error: 'invalid_request', ...(message && !(error instanceof ZodError) && !(error instanceof SyntaxError) ? { message } : {}) }, { status: 400 })
      }
      if (/^(A Pro plan is needed to add room videos|Each room can hold up to 2 walkthrough videos)/.test(message)) {
        return Response.json({ error: message.startsWith('A Pro plan') ? 'pro_required' : 'video_limit', message }, { status: 403 })
      }
      if (/^Listing copy generation is not configured yet/.test(message)) {
        return Response.json({ error: 'listing_copy_unavailable', message }, { status: 503 })
      }
      if (/^(Could not parse generated listing copy|Gemini returned )/.test(message)) {
        return Response.json({
          error: 'listing_copy_failed',
          message: 'Could not generate listing copy right now. Please try again in a moment.',
        }, { status: 502 })
      }
      if (/^Address lookup is not configured/.test(message)) {
        return Response.json({ error: 'address_lookup_unavailable', message }, { status: 503 })
      }
      if (/^OneMap (?:login|search) failed/.test(message)) {
        return Response.json({
          error: 'address_lookup_failed',
          message: 'Address lookup is temporarily unavailable. Enter the street and postal code manually.',
        }, { status: 502 })
      }
      if (/^(Too many address lookups|Daily limit reached|Too many listing descriptions generated today|An invite was just sent\.)/.test(message)) {
        return Response.json({ error: 'rate_limited', message }, { status: 429 })
      }
      if (/^Plan limit reached/.test(message)) {
        return Response.json({ error: 'plan_limit' }, { status: 403 })
      }
      if (/^Client check limit reached/.test(message)) {
        return Response.json({ error: 'check_limit' }, { status: 403 })
      }
      if (/^This signing request has changed|^Someone has signed|^Someone has already signed|^A signed check-out cannot be reopened|^This check-out already has a published update|^This report cannot be recalled|^The agent finished this check-out/.test(message)) {
        return Response.json({ error: 'signing_changed', message }, { status: 409 })
      }
      if (/no longer be changed/i.test(message)) {
        return Response.json({ error: 'report_frozen' }, { status: 409 })
      }
      if (/Capture has not reached storage|Photo has not reached storage/i.test(message)) {
        return Response.json({ error: 'capture_missing' }, { status: 409 })
      }
      if (/Maintenance evidence has not reached storage/i.test(message)) {
        return Response.json({ error: 'evidence_missing' }, { status: 409 })
      }
      if (/Finding photos are still uploading|finding photo draft is closed/i.test(message)) {
        return Response.json({ error: 'finding_photos_pending', message }, { status: 409 })
      }
      if (/Restore the room first/.test(message)) {
        return Response.json({ error: 'restore_room_first', message }, { status: 409 })
      }
      if (/^Finding save conflict/.test(message)) {
        return Response.json({ error: 'finding_save_conflict', message }, { status: 409 })
      }
      if (/rooms? still need review|Add and review at least one room|Review every room with new captures|Finish capturing this room|Add at least one item/i.test(message)) {
        return Response.json({ error: 'review_incomplete', message }, { status: 409 })
      }
      if (/^The tenancy now has|^Review liability and enter|^Walkthrough save conflict|^Walkthrough photos are still/.test(message)) {
        return Response.json({ error: 'review_required', message }, { status: 409 })
      }
      if (/Review every finding before publishing/i.test(message)) {
        return Response.json({ error: 'assessment_review_incomplete', message }, { status: 409 })
      }
      if (/A revised statement has been published|already been answered/i.test(message)) {
        return Response.json({ error: 'statement_changed', message }, { status: 409 })
      }
      if (/^Enter the tenancy deposit/.test(message)) {
        return Response.json({ error: 'deposit_required', message }, { status: 409 })
      }
      if (/^The recorded deposit changed/.test(message)) {
        return Response.json({ error: 'deposit_changed', message }, { status: 409 })
      }
      if (/Confirm that no damage was found/i.test(message)) {
        return Response.json({ error: 'no_damage_unconfirmed' }, { status: 409 })
      }
      if (/Capture client id already registered|Capture is already registered with different media|Capture was deleted/i.test(message)) {
        return Response.json({ error: 'capture_conflict', message }, { status: 409 })
      }
      if (/Maintenance .* conflict|already verified/i.test(message)) {
        return Response.json({ error: 'maintenance_conflict', message }, { status: 409 })
      }
      if (/Renewal dates must follow|This tenancy has already been renewed|Unarchive this property|Invalid maintenance status transition|Closing without action requires a reason|Only a completed visit can be verified|After evidence requires a completed visit|Maintenance evidence was deleted|Only a human-reviewed inspection item can be linked/i.test(message)) {
        return Response.json({ error: 'invalid_state', message }, { status: 409 })
      }
      if (/Only a completed report can be updated|Only a resolved repair|Give the update a title|Add at least one change|Each item can change only once|no longer in the report/i.test(message)) {
        return Response.json({ error: 'invalid_state', message }, { status: 409 })
      }
      if (error instanceof MoveInDefectStaleTargetError) {
        return Response.json({ error: 'move_in_defect_stale_target' }, { status: 409 })
      }
      if (/move-in (?:defect window|notice|notices|defect)|repair was not recorded as a move-in/i.test(message)) {
        return Response.json({ error: 'invalid_state', message }, { status: 409 })
      }
      if (/not awaiting signature|already countersigned|Report is not countersigned|already signed|no email on file|Only a completed check-in|Only a countersigned (?:report|check-in)|Complete the check-out inventory before publishing|Findings require a reviewed|Share link changed|Save your agency name|Tenancy details are fixed|Property details are fixed|Account is scheduled for deletion|Manage your existing (?:app store )?subscription|This plan is already on Pro|Only the member who manages billing can subscribe|Pro is not on sale yet|Workspace already pays through an app store/i.test(message)) {
        return Response.json({ error: 'invalid_state', message }, { status: 409 })
      }
      console.error('API route failed:', error)
      // Caught here, so Next never sees it and onRequestError never fires. Recorded after
      // the response, because the app reads this JSON body and a database too broken to
      // record the error must not also turn it into a different response.
      after(() => recordServerError(error, {
        context: 'api',
        path: new URL(request.url).pathname,
        userAgent: request.headers.get('user-agent'),
        stakeholderId: stakeholder.id,
      }))
      return Response.json({ error: 'server_error' }, { status: 500 })
    }
  }
}
