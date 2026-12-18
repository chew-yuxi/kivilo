import { moveOutVisit } from '@/lib/move-out'
import { optionalTenancyAmount } from '@/lib/tenancy-amounts'
import { clientChecksEnabled } from '@/lib/cdd/availability'
import { z } from 'zod'
import { db } from '@/lib/db'
import { inspectionWorkScope } from '@/lib/inspection-work'
import { propertyState } from '@/lib/property-management'
import { propertyLabel } from '@/lib/format'
import { createInspection } from '@/lib/actions'
import { authed } from '@/lib/api/route'
import { clientChecksLeft } from '@/lib/plan'
import { verifyTenancyParties } from '@/lib/cdd/cases'
import { dueDiligenceApplies, validPostcode } from '@/lib/country'

export const dynamic = 'force-dynamic'

/// Same query and same scope as the web list at src/app/(app)/inspections/page.tsx.
export const GET = authed(async (agent, _params, request) => {
  const query = new URL(request.url).searchParams
  const filters = z.object({
    agencyId: z.string().min(1).optional(),
    personal: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
    assigneeId: z.string().min(1).optional(),
    mine: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
    state: z.enum(['active', 'archived']).optional(),
    status: z.enum(['DRAFT', 'CAPTURING', 'PROCESSING', 'REVIEW', 'AWAITING_SIGNATURE', 'COMPLETED', 'FAILED']).optional(),
  }).parse(Object.fromEntries(query))
  const inspections = await db.inspection.findMany({
    where: inspectionWorkScope(agent.id, filters),
    orderBy: { createdAt: 'desc' },
    include: {
      tenancy: { include: {
        property: true, tenant: true,
        agency: { select: { id: true, name: true } },
        agent: { select: { id: true, name: true } },
        collaborators: { where: { stakeholderId: agent.id }, select: { id: true } },
      } },
      _count: { select: { rooms: true } },
    },
  })

  return inspections.map((inspection) => ({
    id: inspection.id,
    tenancyId: inspection.tenancyId,
    propertyId: inspection.tenancy.propertyId,
    propertyState: propertyState(inspection.tenancy.property),
    agency: inspection.tenancy.agency,
    agencyId: inspection.tenancy.agencyId,
    agencyName: inspection.tenancy.agency?.name ?? null,
    leadAgent: inspection.tenancy.agent,
    leadAgentId: inspection.tenancy.agentId,
    leadAgentName: inspection.tenancy.agent?.name ?? null,
    assignedToMe: inspection.tenancy.agentId === agent.id || inspection.tenancy.collaborators.length > 0,
    kind: inspection.kind,
    status: inspection.status,
    isAsIs: inspection.isAsIs,
    asIsFromInspectionId: inspection.asIsFromInspectionId,
    property: propertyLabel(inspection.tenancy.property),
    country: inspection.tenancy.property.country,
    tenant: inspection.tenancy.tenant.name,
    rooms: inspection._count.rooms,
    conductedAt: inspection.conductedAt?.toISOString() ?? null,
  }))
})

const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value),
  z.email().nullable(),
)

const newInspection = z.object({
  clientId: z.uuid().optional(),
  agencyId: z.string().min(1).optional(),
  /// An existing property: its own address and type are kept, so these may be empty.
  propertyId: z.string().min(1).optional(),
  sameLandlord: z.boolean().optional(),
  line1: z.string().trim().default(''),
  unit: z.string().trim().nullable().default(null),
  postalCode: z.string().trim().default(''),
  propertyType: z.enum(['HDB', 'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL']).default('PRIVATE_NON_LANDED'),
  /// A new property's country. Installed builds omit it and make Singapore properties.
  country: z.enum(['SG', 'MY']).default('SG'),
  // Older app builds send only this Boolean. The action maps it onto the new enum.
  fullyFurnished: z.boolean().default(true),
  furnishingLevel: z.enum(['FULLY_FURNISHED', 'PARTIALLY_FURNISHED', 'UNFURNISHED']).optional(),
  landlordName: z.string().trim().default(''),
  landlordEmail: optionalEmail.default(null),
  tenantName: z.string().trim().min(1),
  tenantEmail: optionalEmail.default(null),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  monthlyRent: optionalTenancyAmount.default(''),
  deposit: optionalTenancyAmount.default(''),
  preservesBlankAmounts: z.boolean().optional(),
  moveOut: moveOutVisit.optional(),
  rooms: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  /// Start CEA due diligence on the represented party (and optionally an unrepresented
  /// counterparty) as the check-in is made. Singapore only.
  verifyParties: z.boolean().optional(),
  representedRole: z.enum(['LANDLORD', 'TENANT']).optional(),
  counterpartyUnrepresented: z.boolean().optional(),
  memberIds: z.array(z.string().min(1)).max(100).optional(),
  /// Copy rooms, items and reviewed photos from the property's latest completed check-out.
  asIs: z.boolean().optional(),
  asIsFromInspectionId: z.string().min(1).optional(),
}).refine((input) => input.propertyId || (input.line1 && input.postalCode), {
  message: 'Address and postal code are required',
}).refine((input) => input.sameLandlord || input.landlordName, {
  message: 'Landlord name is required',
}).refine((input) => input.propertyId || validPostcode(input.country, input.postalCode), {
  message: 'A Malaysian postcode has 5 digits',
}).refine((input) => (!input.asIs && !input.asIsFromInspectionId) || (Boolean(input.propertyId) && !input.moveOut), {
  message: 'As-is check-in requires an existing property',
})

/// Creates the property, both stakeholders, the tenancy and the check-in in one call,
/// exactly as the web form does. The signed-in agent is put on the tenancy, which is
/// what makes the result visible to them and to nobody else.
export const POST = authed(async (agent, _params, request) => {
  const { verifyParties, representedRole, counterpartyUnrepresented, ...input } =
    newInspection.parse(await request.json())
  const id = await createInspection(input)
  // The app offers this only while free checks remain (or on Pro). A check-in made
  // when the allowance ran out meanwhile is still made; its parties can be verified later.
  if (input.moveOut || !verifyParties || !clientChecksEnabled()) return { id }
  // CEA due diligence is Singapore law, so a Malaysian property's parties are never
  // checked; the new app does not offer it there.
  const { tenancyId, tenancy } = await db.inspection.findUniqueOrThrow({ where: { id }, select: { tenancyId: true, tenancy: { select: { agencyId: true, property: { select: { country: true } } } } } })
  if (!dueDiligenceApplies(tenancy.property.country)) return { id }
  // Under CEA dual-representation rules, never mark both landlord and tenant as CLIENT.
  // Create a CLIENT case for the represented side, and an UNREPRESENTED_COUNTERPARTY
  // case for the other side unless counterpartyUnrepresented is explicitly false.
  const represented = representedRole ?? 'LANDLORD'
  const counterparty: 'LANDLORD' | 'TENANT' = represented === 'LANDLORD' ? 'TENANT' : 'LANDLORD'
  const includeCounterparty = counterpartyUnrepresented !== false
  const roles: Array<'LANDLORD' | 'TENANT'> = includeCounterparty
    ? [represented, counterparty]
    : [represented]
  const partyRelations: Partial<Record<'LANDLORD' | 'TENANT', 'CLIENT' | 'UNREPRESENTED_COUNTERPARTY'>> =
    includeCounterparty
      ? { [represented]: 'CLIENT', [counterparty]: 'UNREPRESENTED_COUNTERPARTY' }
      : { [represented]: 'CLIENT' }
  const left = await clientChecksLeft(agent, tenancy.agencyId)
  if (left === null || left >= roles.length) {
    await verifyTenancyParties(agent.id, tenancyId, roles, { partyRelations })
  }
  return { id }
}, { pinOwner: true })
