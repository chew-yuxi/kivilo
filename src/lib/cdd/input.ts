import { z } from 'zod'
import { ENTITY_TYPES } from './cea-forms'

const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value),
  z.string().email().max(320).nullable().optional(),
)

const onBehalfOfDetailsSchema = z.object({
  authorised: z.boolean().optional(),
  name: z.string().max(200).nullable().optional(),
  idType: z.enum(['NRIC', 'FIN', 'PASSPORT', 'COMPANY_REGISTRATION']).nullable().optional(),
  idNumber: z.string().max(40).nullable().optional(),
  idNumberLast4: z.string().max(10).nullable().optional(),
  nationality: z.string().max(100).nullable().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  occupation: z.string().max(120).nullable().optional(),
  entityName: z.string().max(200).nullable().optional(),
  registrationNumber: z.string().max(40).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
})

/// Particulars as on an individual's ID, from the client's form or the agent in person.
/// Preserves 100% compatibility with older Flutter payloads that omit the 2025 CEA fields.
export const individualParticulars = z.object({
  kind: z.enum(['INDIVIDUAL']).optional(),
  legalName: z.string().max(200),
  idType: z.enum(['NRIC', 'FIN', 'PASSPORT']),
  idNumber: z.string().max(40),
  nationality: z.string().max(100),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter the date of birth'),
  address: z.string().max(500),
  occupation: z.string().max(120).nullable().optional(),
  actingCapacity: z.enum(['SELF', 'ON_BEHALF_OF_INDIVIDUAL', 'ON_BEHALF_OF_ENTITY']).optional(),
  onBehalfOfDetails: onBehalfOfDetailsSchema.nullable().optional(),
  clientSignatureDataUrl: z.string().max(3_000_000).nullable().optional(),
  pepDeclared: z.boolean(),
  pepDetails: z.string().max(1000).nullable().optional(),
})

const seniorManagementSchema = z.object({
  designation: z.string().max(120),
  fullName: z.string().max(200),
  idType: z.enum(['NRIC', 'FIN', 'PASSPORT']).nullable().optional(),
  idNumber: z.string().max(40).nullable().optional(),
  idNumberLast4: z.string().max(10).nullable().optional(),
  nationality: z.string().max(100),
})

const entityDetailsSchema = z.object({
  entityName: z.string().max(200),
  registrationNumber: z.string().max(40),
  registeredAddress: z.string().max(500),
  principalBusinessAddress: z.string().max(500).nullable().optional(),
  telephone: z.string().max(40).nullable().optional(),
  email: optionalEmail,
  incorporationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter the date of incorporation'),
  countryOfIncorporation: z.string().max(100),
  businessActivity: z.string().max(200),
  entityType: z.enum(ENTITY_TYPES),
  entityTypeOther: z.string().max(120).nullable().optional(),
  representativeAuthorised: z.boolean(),
  representativeName: z.string().max(200).nullable().optional(),
  seniorManagementAreBeneficialOwners: z.boolean().optional(),
  seniorManagement: z.array(seniorManagementSchema).max(20).default([]),
})

const beneficialOwnerSchema = z.object({
  legalName: z.string().max(200),
  idType: z.enum(['NRIC', 'FIN', 'PASSPORT']),
  idNumber: z.string().max(40),
  nationality: z.string().max(100),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter the beneficial owner date of birth'),
  address: z.string().max(500).nullable().optional(),
  occupation: z.string().max(120).nullable().optional(),
  ownershipPercent: z
    .number()
    .min(0.01, 'Ownership percentage must be between 0.01 and 100')
    .max(100, 'Ownership percentage must be between 0.01 and 100')
    .refine(
      (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-9,
      'Ownership percentage can have at most 2 decimal places',
    )
    .nullable()
    .optional(),
  pepDeclared: z.boolean().default(false),
})

/// Form A2 / U2 corporate/entity particulars with beneficial owners.
export const entityParticulars = z.object({
  kind: z.enum(['COMPANY', 'ENTITY']),
  entityDetails: entityDetailsSchema,
  beneficialOwners: z.array(beneficialOwnerSchema).min(1, 'Add at least one beneficial owner').max(20),
  actingCapacity: z.enum(['SELF', 'ON_BEHALF_OF_INDIVIDUAL', 'ON_BEHALF_OF_ENTITY']).optional(),
  onBehalfOfDetails: onBehalfOfDetailsSchema.nullable().optional(),
  clientSignatureDataUrl: z.string().max(3_000_000).nullable().optional(),
  pepDeclared: z.boolean().optional().default(false),
  pepDetails: z.string().max(1000).nullable().optional(),
})

/// Accepts either Form A1/U1 (individual, with optional kind) or Form A2/U2 (company/entity).
export const particularsInput = z.union([entityParticulars, individualParticulars])

export const startDealInput = z.object({
  clientName: z.string().max(200),
  clientEmail: optionalEmail,
  clientRole: z.enum(['LANDLORD', 'TENANT']),
  partyRelation: z.enum(['CLIENT', 'UNREPRESENTED_COUNTERPARTY']).optional().default('CLIENT'),
  renewedFromCaseId: z.string().min(1).nullable().optional(),
  propertyId: z.string().min(1).nullable().optional(),
  tenancyId: z.string().min(1).nullable().optional(),
  agencyId: z.string().min(1).nullable().optional(),
  personal: z.boolean().optional(),
}).strict()

export const decisionInput = z.object({
  decision: z.enum(['NOT_A_MATCH', 'CONFIRMED_MATCH']),
  reason: z.string().max(2000),
}).strict()

export const approveRiskInput = z.object({
  approved: z.boolean().optional().default(true),
  designation: z.string().trim().min(1).max(120).nullable().optional(),
  alignsWithResRecommendation: z.boolean().optional(),
  reason: z.string().trim().max(2000).nullable().optional(),
  approverSignatureDataUrl: z.string().max(3_000_000).nullable().optional(),
  expectedAssessmentRevision: z.number().int().positive().optional(),
  expectedSubmissionSeq: z.number().int().positive().optional(),
}).strict()
