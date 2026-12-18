import { actsAsAgent } from '@/lib/auth'
import { dueDiligenceApplies } from '@/lib/country'
import { db } from '@/lib/db'
import { propertyLabel } from '@/lib/format'
import { reportBranding } from '@/lib/report-agent'
import { createDownloadUrl } from '@/lib/storage'
import { recordedAmount } from '@/lib/tenancy-amounts'
import { serializeAgencyAgreement } from './agency-agreements'
import { serializeRentalChecklist, type SerializedRentalChecklist } from './rental-checklist'
import { formatUtcIsoDate } from './statutory-text'

/// Unified read-only overview of the Singapore CEA Compliance Pack for one tenancy:
/// - Pack 1: Prescribed Estate Agency Agreements (Forms 3, 4, 7, 8)
/// - Pack 2: Annex A Checklist for Lease of Residential Properties (Women's Charter 1961 & Immigration Act 1959)
/// - Pack 3: AML/CFT Customer Due Diligence (read-only summary from `db.cddCase`)
///
/// Strictly read-only: never creates rows on read.
export async function tenancyCeaPack(tenancyId: string, actorId: string) {
  const [tenancy, actor] = await Promise.all([
    db.tenancy.findFirst({
      where: { id: tenancyId, ...actsAsAgent(actorId) },
      include: {
        property: {
          select: {
            id: true,
            line1: true,
            unit: true,
            postalCode: true,
            type: true,
            country: true,
          },
        },
        landlord: { select: { id: true, name: true, email: true, phone: true } },
        tenant: { select: { id: true, name: true, email: true, phone: true } },
        agent: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            branding: true,
          },
        },
        agency: {
          select: {
            id: true,
            name: true,
            updatedAt: true,
            branding: true,
          },
        },
        ceaAgencyAgreements: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        },
        ceaRentalChecklist: true,
        cddCases: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            clientId: true,
            clientRole: true,
            partyRelation: true,
            status: true,
            riskLevel: true,
            completedAt: true,
            createdAt: true,
            updatedAt: true,
            client: { select: { name: true, email: true } },
            riskAssessment: { select: { approvedAt: true } },
          },
        },
      },
    }),
    db.stakeholder.findUnique({
      where: { id: actorId },
      select: { id: true, name: true, phone: true, branding: true },
    }),
  ])

  if (!tenancy) throw new Error('Tenancy not found')

  const applicable = dueDiligenceApplies(tenancy.property.country)
  const isHdb = tenancy.property.type === 'HDB'
  const branding = reportBranding({
    reportAgentFrozen: false,
    reportAgent: null,
    reportAgency: null,
    tenancy: {
      agent: tenancy.agent ?? (actor ? { branding: actor.branding } : null),
      agency: tenancy.agency,
    },
  })

  const agreements = tenancy.ceaAgencyAgreements.map(serializeAgencyAgreement)
  const rawChecklist = tenancy.ceaRentalChecklist ? serializeRentalChecklist(tenancy.ceaRentalChecklist) : null
  const checklist: SerializedRentalChecklist | null = rawChecklist
    ? {
        ...rawChecklist,
        evidenceFiles: await Promise.all(
          rawChecklist.evidenceFiles.map(async (file) => {
            const downloadUrl = await createDownloadUrl(
              file.storagePath,
              10 * 60,
              file.fileName,
              file.mimeType,
            ).catch(() => undefined)
            return downloadUrl ? { ...file, downloadUrl } : file
          }),
        ),
      }
    : null

  const cddCases = tenancy.cddCases.map((c) => ({
    id: c.id,
    clientId: c.clientId,
    clientName: c.client.name,
    clientEmail: c.client.email,
    clientRole: c.clientRole,
    partyRelation: c.partyRelation,
    status: c.status,
    riskLevel: c.riskLevel,
    approvedAt: c.riskAssessment?.approvedAt?.toISOString() ?? null,
    completedAt: c.completedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }))

  const activeAgreements = agreements.filter((a) => a.status !== 'VOIDED')
  const agreementsCompleted = activeAgreements.filter((a) => a.status === 'COMPLETED').length
  const cddCompleted = cddCases.filter((c) => c.status === 'COMPLETE').length
  const hasPendingOrEscalatedCdd = cddCases.some((c) => c.status !== 'COMPLETE')
  const pack3Ready = isHdb ? !hasPendingOrEscalatedCdd : (cddCompleted > 0 && !hasPendingOrEscalatedCdd)

  return {
    tenancyId: tenancy.id,
    propertyId: tenancy.property.id,
    applicable,
    isHdb,
    propertyType: tenancy.property.type,
    country: tenancy.property.country,
    defaults: {
      propertyAddress: propertyLabel(tenancy.property),
      rentalStartDate: formatUtcIsoDate(tenancy.startDate),
      rentalEndDate: formatUtcIsoDate(tenancy.endDate),
      monthlyRent: recordedAmount(tenancy.monthlyRent, tenancy.monthlyRentEntered) ?? '',
      landlord: {
        id: tenancy.landlord.id,
        name: tenancy.landlord.name,
        email: tenancy.landlord.email,
        phone: tenancy.landlord.phone,
      },
      tenant: {
        id: tenancy.tenant.id,
        name: tenancy.tenant.name,
        email: tenancy.tenant.email,
        phone: tenancy.tenant.phone,
      },
      estateAgent: {
        name: branding?.agencyName ?? '',
        licenceNo: branding?.agencyLicence ?? '',
        address: '',
      },
      salesperson: {
        name: tenancy.agent?.name ?? actor?.name ?? '',
        registrationNo: branding?.ceaRegistration ?? '',
        telephone: branding?.phone ?? tenancy.agent?.phone ?? actor?.phone ?? '',
      },
    },
    agreements,
    checklist,
    cddCases,
    summary: {
      agreementsTotal: activeAgreements.length,
      agreementsCompleted,
      agreementsAwaitingSignature: activeAgreements.filter((a) => a.status === 'AWAITING_SIGNATURE').length,
      checklistStatus: checklist ? checklist.status : ('NOT_STARTED' as const),
      checklistOccupierCount: checklist ? checklist.occupiers.length : 0,
      checklistEvidenceCount: checklist ? checklist.evidenceFiles.length : 0,
      cddTotal: cddCases.length,
      cddCompleted,
      overallReady:
        applicable &&
        agreementsCompleted > 0 &&
        checklist?.status === 'COMPLETED' &&
        pack3Ready,
    },
  }
}

export type TenancyCeaPack = Awaited<ReturnType<typeof tenancyCeaPack>>
