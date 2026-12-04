import { authed } from '@/lib/api/route'
import { accountProfile, updateAccountProfile } from '@/lib/account-profile'

export const dynamic = 'force-dynamic'

/// The native client calls this once after sign-in to confirm the token resolves to a
/// Stakeholder, which is also what creates one on a first-ever sign-in.
export const GET = authed(accountProfile)

export const PATCH = authed(async (stakeholder, _params, request) =>
  updateAccountProfile(stakeholder.id, await request.json()),
)
