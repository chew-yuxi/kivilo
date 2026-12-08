import { authed } from '@/lib/api/route'
import { listOwnedProperties } from '@/lib/owned-properties'

export const dynamic = 'force-dynamic'

export const GET = authed((stakeholder) => listOwnedProperties(stakeholder.id))
