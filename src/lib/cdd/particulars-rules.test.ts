import { describe, expect, it } from 'vitest'
import { particularsProblem, type IndividualParticulars } from './particulars-rules'

const today = new Date('2026-10-31T00:00:00Z')
const good: IndividualParticulars = {
  legalName: 'Tan Wei Ling', idType: 'NRIC', idNumber: 'S1234567D', nationality: 'Singapore',
  dateOfBirth: '1985-04-12', address: 'Blk 231 Bishan Street 23, #10-120, Singapore 570231', pepDeclared: false,
}
const check = (change: Partial<IndividualParticulars>) => particularsProblem({ ...good, ...change }, today)

describe('particularsProblem', () => {
  it('accepts real particulars, including names with the punctuation they carry', () => {
    expect(check({})).toBeNull()
    for (const legalName of ['Siti Nurhaliza binte Ahmad', 'Rajesh s/o Kumar', 'Tan Ah Kow @ Tan Kow', "Mary-Anne O'Brien", '陈伟玲', 'Lim (Lin) Mei Hua']) {
      expect(check({ legalName }), legalName).toBeNull()
    }
    expect(check({ idType: 'NRIC', idNumber: 'T0712345G', dateOfBirth: '2007-03-19' })).toBeNull()
    expect(check({ idType: 'FIN', idNumber: 'G1234567X', nationality: 'Malaysia' })).toBeNull()
    expect(check({ idType: 'PASSPORT', idNumber: 'E1234567X', nationality: 'India', address: '12 MG Road, Bengaluru 560001' })).toBeNull()
  })

  it('refuses a name that cannot be one', () => {
    for (const legalName of ['', 'T', 'Tan 123', 'Tan Wei Ling 🙂', '- -']) {
      expect(check({ legalName })?.field, legalName).toBe('legalName')
    }
  })

  it('refuses a date of birth that is malformed, in the future, under 18 or implausible', () => {
    expect(check({ dateOfBirth: '1985-02-30' })).toEqual({ field: 'dateOfBirth', message: 'Enter the date of birth as it appears on the ID' })
    expect(check({ dateOfBirth: null })?.field).toBe('dateOfBirth')
    expect(check({ dateOfBirth: '2027-01-01' })?.message).toBe('The date of birth cannot be in the future')
    expect(check({ dateOfBirth: '2008-11-01', idNumber: 'T0812345J' })?.message).toBe('A party to a tenancy must be at least 18')
    expect(check({ dateOfBirth: '2008-10-31', idNumber: 'T0812345J' })).toBeNull()
    expect(check({ dateOfBirth: '1890-01-01' })?.message).toBe('Check the year of birth')
  })

  it('takes the nationality only from the list', () => {
    for (const nationality of ['Singaporean', 'sg', 'singapore', '']) {
      expect(check({ nationality }), nationality).toEqual({ field: 'nationality', message: 'Choose the nationality from the list' })
    }
  })

  it('refuses an address too short or without a number to be a full one', () => {
    for (const address of ['x', 'Bishan', 'Somewhere in Bishan']) expect(check({ address })?.field, address).toBe('address')
  })

  it('refuses an NRIC whose century does not match the date of birth', () => {
    expect(check({ idNumber: 'S1234567D', dateOfBirth: '2003-05-01' })?.message).toMatch(/^An NRIC starting with S is for someone born before 2000/)
    expect(check({ idNumber: 'T0712345G', dateOfBirth: '1999-12-31' })?.message).toMatch(/^An NRIC starting with T is for someone born in 2000 or later/)
  })

  it('refuses a FIN for a Singapore citizen, and a wrong check letter', () => {
    expect(check({ idType: 'FIN', idNumber: 'G1234567X' })?.message).toBe('A FIN is issued to foreigners. A Singapore citizen uses their NRIC')
    expect(check({ idNumber: 'S1234567A' })).toEqual({ field: 'idNumber', message: 'This NRIC number is not valid. Check it against the card' })
  })

  it('needs the public position described when one is declared', () => {
    expect(check({ pepDeclared: true, pepDetails: ' ' })?.field).toBe('pepDetails')
    expect(check({ pepDeclared: true, pepDetails: 'My uncle is a Member of Parliament' })).toBeNull()
  })

  it('accepts 2025 CEA occupation, actingCapacity, and valid PNG signature data URLs', () => {
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    expect(check({ occupation: 'Software Engineer', actingCapacity: 'SELF', clientSignatureDataUrl: validPng })).toBeNull()
    expect(check({ occupation: 'x'.repeat(121) })?.field).toBe('occupation')
    expect(check({ clientSignatureDataUrl: 'data:image/jpeg;base64,AAAA' })?.field).toBe('clientSignatureDataUrl')
    // Non-PNG bytes masquerading as image/png (e.g. SVG or arbitrary bytes) must fail 8-byte PNG header check.
    expect(check({ clientSignatureDataUrl: 'data:image/png;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=' })?.field).toBe('clientSignatureDataUrl')
    expect(check({ clientSignatureDataUrl: 'data:image/png;base64,AAAAAAAAAAAAAAAA' })?.field).toBe('clientSignatureDataUrl')
    // Invalid base64 length (not a multiple of 4).
    expect(check({ clientSignatureDataUrl: 'data:image/png;base64,iVBORw0KGgo' })?.field).toBe('clientSignatureDataUrl')
    // Valid PNG magic header exceeding 2 MB limit.
    expect(check({ clientSignatureDataUrl: `data:image/png;base64,iVBORw0KGgoA${'A'.repeat(3_000_000)}` })?.field).toBe('clientSignatureDataUrl')
  })
})

describe('entityParticularsProblem (Form A2 / U2)', () => {
  const validEntity = {
    entityDetails: {
      entityName: 'Kivilo Holdings Pte Ltd',
      registrationNumber: '202012345K',
      registeredAddress: '10 Marina Boulevard, #39-01, Singapore 018983',
      incorporationDate: '2020-05-01',
      countryOfIncorporation: 'Singapore',
      businessActivity: 'Real Estate Investment',
      entityType: 'COMPANY' as const,
      representativeAuthorised: true,
      representativeName: 'Tan Wei Ling',
      seniorManagement: [
        { designation: 'Director', fullName: 'Tan Wei Ling', nationality: 'Singapore' },
      ],
    },
    beneficialOwners: [
      {
        legalName: 'Tan Wei Ling',
        idType: 'NRIC' as const,
        idNumber: 'S1234567D',
        nationality: 'Singapore',
        dateOfBirth: '1985-04-12',
        ownershipPercent: 100,
        pepDeclared: false,
      },
    ],
  }

  it('accepts valid entity particulars with beneficial owners', async () => {
    const { entityParticularsProblem } = await import('./particulars-rules')
    expect(entityParticularsProblem(validEntity, today)).toBeNull()
  })

  it('requires at least one valid beneficial owner and valid UEN', async () => {
    const { entityParticularsProblem } = await import('./particulars-rules')
    expect(entityParticularsProblem({ ...validEntity, beneficialOwners: [] }, today)?.field).toBe('beneficialOwners')
    expect(entityParticularsProblem({
      ...validEntity,
      entityDetails: { ...validEntity.entityDetails, registrationNumber: '1234' },
    }, today)?.field).toBe('entityDetails')
    expect(entityParticularsProblem({
      ...validEntity,
      beneficialOwners: [{ ...validEntity.beneficialOwners[0], idNumber: 'S1234567A' }],
    }, today)?.field).toBe('beneficialOwners')
  })

  it('requires representative authorisation, representative name, and senior management unless BOs', async () => {
    const { entityParticularsProblem } = await import('./particulars-rules')
    expect(entityParticularsProblem({
      ...validEntity,
      entityDetails: { ...validEntity.entityDetails, representativeAuthorised: false },
    }, today)?.field).toBe('entityDetails')
    expect(entityParticularsProblem({
      ...validEntity,
      entityDetails: { ...validEntity.entityDetails, representativeName: ' ' },
    }, today)?.field).toBe('entityDetails')
    expect(entityParticularsProblem({
      ...validEntity,
      entityDetails: { ...validEntity.entityDetails, seniorManagement: [], seniorManagementAreBeneficialOwners: false },
    }, today)?.field).toBe('entityDetails')
    expect(entityParticularsProblem({
      ...validEntity,
      entityDetails: { ...validEntity.entityDetails, seniorManagement: [], seniorManagementAreBeneficialOwners: true },
    }, today)).toBeNull()
  })

  it('requires principal details and authorisation when acting on behalf of another party', async () => {
    expect(check({ actingCapacity: 'ON_BEHALF_OF_INDIVIDUAL', onBehalfOfDetails: null })?.field).toBe('actingCapacity')
    expect(check({
      actingCapacity: 'ON_BEHALF_OF_INDIVIDUAL',
      onBehalfOfDetails: { name: 'Lim Ah Seng', authorised: false },
    })?.field).toBe('actingCapacity')
    expect(check({
      actingCapacity: 'ON_BEHALF_OF_INDIVIDUAL',
      onBehalfOfDetails: { name: 'Lim Ah Seng', authorised: true },
    })).toBeNull()
    expect(check({
      actingCapacity: 'ON_BEHALF_OF_ENTITY',
      onBehalfOfDetails: { entityName: 'Acme Pte Ltd', authorised: true },
    })).toBeNull()
  })

  it('evaluates age and incorporation date using Singapore civil date rather than UTC', () => {
    // 2026-10-30T16:30:00Z is 2026-10-31 00:30 in Asia/Singapore.
    const sgMidnightPlus30m = new Date('2026-10-30T16:30:00Z')
    expect(
      particularsProblem({ ...good, idType: 'NRIC', idNumber: 'T0812345J', dateOfBirth: '2008-10-31' }, sgMidnightPlus30m),
    ).toBeNull()
  })

  it('accepts every canonical and selectable entity type across Zod input, rules, and labels, and enforces BO ownership precision', async () => {
    const { ENTITY_TYPES, ENTITY_TYPE_LABELS, SELECTABLE_ENTITY_TYPES } = await import('./cea-forms')
    const { entityParticulars, startDealInput } = await import('./input')
    const { entityParticularsProblem } = await import('./particulars-rules')

    expect(SELECTABLE_ENTITY_TYPES).toHaveLength(8)
    for (const type of ENTITY_TYPES) {
      expect(ENTITY_TYPE_LABELS[type]).toBeTruthy()
      const candidate = {
        kind: 'ENTITY' as const,
        ...validEntity,
        entityDetails: {
          ...validEntity.entityDetails,
          entityType: type,
          entityTypeOther: type === 'OTHERS' ? 'Co-operative' : null,
          email: '   ',
        },
      }
      const parsed = entityParticulars.parse(candidate)
      expect(parsed.entityDetails.email).toBeNull()
      expect(entityParticularsProblem(parsed, today)).toBeNull()
    }

    // Blank/whitespace emails preprocess to null on startDealInput.
    expect(startDealInput.parse({ clientName: 'Tan', clientEmail: '   ', clientRole: 'TENANT' }).clientEmail).toBeNull()
    expect(startDealInput.parse({ clientName: 'Tan', clientEmail: '', clientRole: 'TENANT' }).clientEmail).toBeNull()

    // Ownership percent precision: accepts valid 2-decimal values (including IEEE 754 edge cases like 1.14 / 18.15), rejects < 0.01 or > 2 decimals.
    for (const okPct of [0.01, 1.14, 18.15, 33.33, 100]) {
      const payload = {
        kind: 'ENTITY' as const,
        ...validEntity,
        beneficialOwners: [{ ...validEntity.beneficialOwners[0], ownershipPercent: okPct }],
      }
      expect(entityParticulars.safeParse(payload).success).toBe(true)
      expect(entityParticularsProblem(payload, today)).toBeNull()
    }
    for (const badPct of [0, 0.001, 0.009, 12.345, 50.001, 100.01]) {
      const payload = {
        kind: 'ENTITY' as const,
        ...validEntity,
        beneficialOwners: [{ ...validEntity.beneficialOwners[0], ownershipPercent: badPct }],
      }
      expect(entityParticulars.safeParse(payload).success).toBe(false)
      expect(entityParticularsProblem(payload, today)?.field).toBe('beneficialOwners')
    }
  })
})
