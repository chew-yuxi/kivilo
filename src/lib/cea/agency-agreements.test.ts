import { randomBytes } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { pdfPageTexts } from '@/lib/report-pdf/pdf-text'
import {
  assertValidSignatureImage,
  decryptAgreementIdNumber,
  extractInitials,
  matchingClientSlotsForStakeholder,
  serializeAgencyAgreement,
  validateAndPrepareAgreement,
  type AgreementDraftInput,
} from './agency-agreements'
import {
  decryptAgreementIdsForPdf,
  needsPinkOverflowSheet,
  renderAgreementPdfBuffer,
} from './agency-agreement-pdf'
import { sanitizeIpAddress, stripLeadingPer, stripTrailingRent } from './statutory-text'
import type { CeaAgencyAgreement } from '@/generated/prisma'

// Minimal valid 1x1 transparent PNG data URL for signature rendering tests.
const SAMPLE_PNG_SIG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

beforeAll(() => {
  if (!process.env.CDD_ID_KEYS) {
    process.env.CDD_ID_KEYS = `v1:${randomBytes(32).toString('base64')}`
  }
})

function baseForm3Input(overrides: Partial<AgreementDraftInput> = {}): AgreementDraftInput {
  return {
    formCode: 'FORM_3',
    isRenewalAgreement: false,
    renewalOrdinal: null,
    agreementDate: '2026-03-15',
    commencementOnAgreementDate: true,
    commencementDate: null,
    expiryDate: null,
    clients: [
      {
        slot: 1,
        name: 'Tan Wei Ming',
        idNumber: 'S8812345D',
        address: '10 Marina Boulevard #28-05, Singapore 018983',
        email: 'weiming@example.com',
        hasInterpreter: false,
        interpreterName: null,
        interpreterIdNumber: null,
      },
    ],
    estateAgent: {
      name: 'Kivilo Realty Pte Ltd',
      licenceNo: 'L3009999A',
      address: '1 Raffles Place #12-01, Singapore 048616',
    },
    propertyDescription: '#28-05, 10 Marina Boulevard, Singapore 018983',
    expectedRental: null,
    commission: {
      leasePeriod: '24 months',
      mode: 'RENT_EQUIVALENT',
      fixedAmount: null,
      rentEquivalent: '1 month',
      gstPayable: true,
      gstTreatment: 'EXCLUSIVE',
      leaseRecord: null,
      renewalPayable: true,
      renewalOrdinal: '1st',
      renewalMode: 'RENT_EQUIVALENT',
      renewalFixedAmount: null,
      renewalRentEquivalent: '0.5 month',
      renewalLeasePeriod: '12 months',
    },
    disclosure: {
      hasConflict: false,
      conflictDetails: null,
    },
    coBroking: {
      allowed: true,
    },
    landlordWarranty: 'OWNER',
    additionalTerms: 'Standard diplomatic clause applies after 12 months.',
    additionalTermsDate: '2026-03-15',
    salesperson: {
      capacity: 'SALESPERSON',
      name: 'Lim Mei Ling',
      idNumber: 'S9011223E',
      address: '1 Raffles Place #12-01, Singapore 048616',
      registrationNo: 'R012345Z',
      telephone: '+65 9123 4567',
    },
    ...overrides,
  }
}

describe('Pack 1: CEA Estate Agency Agreements validation & encryption', () => {
  it('encrypts client, interpreter, and salesperson IDs with AES-256-GCM and masks them in serialized output', () => {
    const prepared = validateAndPrepareAgreement(
      baseForm3Input({
        clients: [
          {
            slot: 1,
            name: 'Tan Ah Kow',
            idNumber: 'S7712345F',
            address: 'Blk 123 Ang Mo Kio Ave 3, Singapore 560123',
            email: 'ahkow@example.com',
            hasInterpreter: true,
            interpreterName: 'Tan Bee Hoon',
            interpreterIdNumber: 'S8522334G',
          },
        ],
      }),
    )

    const client = prepared.payload.clients[0]
    expect(client.idNumberEncrypted).not.toContain('S7712345F')
    expect(client.idNumberLast4).toBe('345F')
    expect(decryptAgreementIdNumber(client.idNumberEncrypted)).toBe('S7712345F')
    expect(client.interpreterIdNumberEncrypted).toBeTruthy()
    expect(decryptAgreementIdNumber(client.interpreterIdNumberEncrypted!)).toBe('S8522334G')
    expect(decryptAgreementIdNumber(prepared.payload.salesperson.idNumberEncrypted!)).toBe('S9011223E')

    // Preserves encrypted IDs on draft update when omitted
    const updated = validateAndPrepareAgreement(
      baseForm3Input({
        clients: [
          {
            slot: 1,
            name: 'Tan Ah Kow',
            address: 'Blk 123 Ang Mo Kio Ave 3, Singapore 560123',
            email: 'ahkow@example.com',
            hasInterpreter: true,
            interpreterName: 'Tan Bee Hoon',
          },
        ],
        salesperson: {
          capacity: 'SALESPERSON',
          name: 'Lim Mei Ling',
          address: '1 Raffles Place #12-01, Singapore 048616',
          registrationNo: 'R012345Z',
          telephone: '+65 9123 4567',
        },
      }),
      prepared.payload,
    )
    expect(updated.payload.clients[0].idNumberEncrypted).toBe(client.idNumberEncrypted)
    expect(updated.payload.clients[0].interpreterIdNumberEncrypted).toBe(client.interpreterIdNumberEncrypted)
    expect(updated.payload.salesperson.idNumberEncrypted).toBe(prepared.payload.salesperson.idNumberEncrypted)

    // Serialized output must never contain encrypted ciphertexts or plaintext IDs
    const fakeRow: CeaAgencyAgreement = {
      id: 'cea_test_1',
      tenancyId: 'ten_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      agencyId: null,
      formCode: prepared.formCode,
      status: 'DRAFT',
      isRenewalAgreement: prepared.isRenewalAgreement,
      renewalOrdinal: prepared.renewalOrdinal,
      agreementDate: prepared.agreementDate,
      commencementDate: prepared.commencementDate,
      expiryDate: prepared.expiryDate,
      payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
      salespersonSignature: null,
      clientSignatures: [],
      signingRound: 1,
      contentHash: null,
      pdfPath: null,
      sentAt: null,
      completedAt: null,
      createdAt: new Date('2026-03-15T00:00:00Z'),
      updatedAt: new Date('2026-03-15T00:00:00Z'),
    }

    const serialized = serializeAgencyAgreement(fakeRow)
    const json = JSON.stringify(serialized)
    expect(json).not.toContain('S7712345F')
    expect(json).not.toContain('S8522334G')
    expect(json).not.toContain('S9011223E')
    expect(json).not.toContain('idNumberEncrypted')
    expect(serialized.payload.clients[0].idNumberMasked).toBe('*****345F')
    expect(serialized.payload.clients[0].interpreterIdNumberMasked).toBe('*****334G')
    expect(serialized.payload.salesperson.idNumberMasked).toBe('*****223E')
  })

  it('enforces strict UTC 3-calendar-month exclusivity cap on Forms 7 and 8', () => {
    const validForm7 = validateAndPrepareAgreement(
      baseForm3Input({
        formCode: 'FORM_7',
        agreementDate: '2026-01-31',
        commencementOnAgreementDate: true,
        expiryDate: '2026-04-30',
        expectedRental: {
          amountWords: 'Four Thousand Five Hundred Only',
          amountNumeric: '4,500.00',
          period: 'month',
        },
      }),
    )
    expect(validForm7.expiryDate?.toISOString().slice(0, 10)).toBe('2026-04-30')

    // 1 day over 3 calendar months must be rejected
    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          formCode: 'FORM_7',
          agreementDate: '2026-01-31',
          commencementOnAgreementDate: true,
          expiryDate: '2026-05-01',
          expectedRental: {
            amountWords: 'Four Thousand Five Hundred Only',
            amountNumeric: '4,500.00',
            period: 'month',
          },
        }),
      ),
    ).toThrow(/3 calendar months/)

    // Form 8 also enforces 3 calendar months and requires no landlordWarranty or expectedRental
    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          formCode: 'FORM_8',
          agreementDate: '2025-11-30',
          commencementOnAgreementDate: true,
          expiryDate: '2026-03-01',
          landlordWarranty: null,
        }),
      ),
    ).toThrow(/3 calendar months/)

    const validForm8 = validateAndPrepareAgreement(
      baseForm3Input({
        formCode: 'FORM_8',
        agreementDate: '2025-11-30',
        commencementOnAgreementDate: true,
        expiryDate: '2026-02-28',
        landlordWarranty: null,
      }),
    )
    expect(validForm8.formCode).toBe('FORM_8')
    expect(validForm8.payload.landlordWarranty).toBeNull()
  })

  it('requires expectedRental on Form 7 and conflict details when conflict is declared', () => {
    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          formCode: 'FORM_7',
          agreementDate: '2026-03-01',
          expiryDate: '2026-06-01',
          expectedRental: null,
        }),
      ),
    ).toThrow(/Expected rental/)

    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          disclosure: { hasConflict: true, conflictDetails: '' },
        }),
      ),
    ).toThrow(/conflict/)
  })

  it('computes clean initials for PDF margin marks', () => {
    expect(extractInitials('Tan Wei Ming')).toBe('TWM')
    expect(extractInitials('Aisha')).toBe('AI')
  })

  it('validates real 8-byte PNG signature headers and rejects spoofed or malformed base64', () => {
    expect(() => assertValidSignatureImage(SAMPLE_PNG_SIG)).not.toThrow()
    // Spoofed SVG disguised as PNG data URL
    const svgAsPng = `data:image/png;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64')}`
    expect(() => assertValidSignatureImage(svgAsPng)).toThrow(/Invalid signature image/)
    // Non-multiple-of-4 base64 length
    expect(() => assertValidSignatureImage('data:image/png;base64,iVBORw0KGgo')).toThrow(/Invalid signature image/)
    // Too short / wrong magic bytes
    expect(() => assertValidSignatureImage('data:image/png;base64,AAAAAAAAAAAAAAAA')).toThrow(/Invalid signature image/)
  })

  it('blocks cross-client impersonation in matchingClientSlotsForStakeholder', () => {
    const preparedWithEmail = validateAndPrepareAgreement(
      baseForm3Input({
        clients: [
          {
            slot: 1,
            name: 'Alice Tan',
            idNumber: 'S8812345D',
            address: '10 Marina Blvd',
            email: 'alice@example.com',
            hasInterpreter: false,
            interpreterName: null,
            interpreterIdNumber: null,
          },
          {
            slot: 2,
            name: 'Bob Lim',
            idNumber: 'S8812346E',
            address: '10 Marina Blvd',
            email: 'bob@example.com',
            hasInterpreter: false,
            interpreterName: null,
            interpreterIdNumber: null,
          },
        ],
      }),
    )

    // Tenancy landlord whose email differs from slot 1's explicit email MUST NOT match slot 1
    const imposterAttempt = matchingClientSlotsForStakeholder(
      {
        formCode: 'FORM_3',
        payload: preparedWithEmail.payload as unknown as CeaAgencyAgreement['payload'],
        tenancy: { landlordId: 'll_other', tenantId: 'tn_1' },
      },
      { id: 'll_other', email: 'someone-else@example.com' },
    )
    expect(imposterAttempt).toEqual([])

    // Fallback works ONLY when slot 1 has slot === 1 AND no email
    const preparedNoEmail = validateAndPrepareAgreement(
      baseForm3Input({
        clients: [
          {
            slot: 1,
            name: 'Alice Tan',
            idNumber: 'S8812345D',
            address: '10 Marina Blvd',
            email: null,
            hasInterpreter: false,
            interpreterName: null,
            interpreterIdNumber: null,
          },
        ],
      }),
    )
    const fallbackMatch = matchingClientSlotsForStakeholder(
      {
        formCode: 'FORM_3',
        payload: preparedNoEmail.payload as unknown as CeaAgencyAgreement['payload'],
        tenancy: { landlordId: 'll_1', tenantId: 'tn_1' },
      },
      { id: 'll_1', email: 'alice-personal@example.com' },
    )
    expect(fallbackMatch).toHaveLength(1)
    expect(fallbackMatch[0].slot).toBe(1)

    // Fallback refuses when first client is slot 2 (not slot 1)
    const slot2Only = validateAndPrepareAgreement(
      baseForm3Input({
        clients: [
          {
            slot: 2,
            name: 'Bob Lim',
            idNumber: 'S8812346E',
            address: '10 Marina Blvd',
            email: null,
            hasInterpreter: false,
            interpreterName: null,
            interpreterIdNumber: null,
          },
        ],
      }),
    )
    const slot2Fallback = matchingClientSlotsForStakeholder(
      {
        formCode: 'FORM_3',
        payload: slot2Only.payload as unknown as CeaAgencyAgreement['payload'],
        tenancy: { landlordId: 'll_1', tenantId: 'tn_1' },
      },
      { id: 'll_1', email: 'bob@example.com' },
    )
    expect(slot2Fallback).toEqual([])
  })

  it('prevents slot NRIC contamination when client name or form role changes on PATCH', () => {
    const existingForm3 = validateAndPrepareAgreement(baseForm3Input())

    // Changing client name on slot 1 without supplying a new ID must throw
    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          clients: [
            {
              slot: 1,
              name: 'Different Person',
              address: '10 Marina Blvd',
              email: 'other@example.com',
              hasInterpreter: false,
              interpreterName: null,
              interpreterIdNumber: null,
            },
          ],
        }),
        existingForm3.payload,
        'FORM_3',
      ),
    ).toThrow(/NRIC\/FIN\/Passport or UEN is required/)

    // Switching role (FORM_3 LANDLORD -> FORM_4 TENANT) without new ID must throw even with same name
    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          formCode: 'FORM_4',
          landlordWarranty: null,
          clients: [
            {
              slot: 1,
              name: 'Tan Wei Ming',
              address: '10 Marina Blvd',
              email: 'weiming@example.com',
              hasInterpreter: false,
              interpreterName: null,
              interpreterIdNumber: null,
            },
          ],
        }),
        existingForm3.payload,
        'FORM_3',
      ),
    ).toThrow(/NRIC\/FIN\/Passport or UEN is required/)
  })

  it('requires explicit commencementDate when commencementOnAgreementDate is false on exclusive forms', () => {
    expect(() =>
      validateAndPrepareAgreement(
        baseForm3Input({
          formCode: 'FORM_7',
          agreementDate: '2026-03-01',
          commencementOnAgreementDate: false,
          commencementDate: null,
          expiryDate: '2026-06-01',
          expectedRental: {
            amountWords: 'Four Thousand Only',
            amountNumeric: '4,000.00',
            period: 'month',
          },
        }),
      ),
    ).toThrow(/Commencement date is required/)
  })

  it('defensively strips duplicate rent/per suffixes and sanitizes x-forwarded-for IPs', () => {
    expect(stripTrailingRent('1 month rent')).toBe('1 month')
    expect(stripTrailingRent('0.5 month RENT')).toBe('0.5 month')
    expect(stripTrailingRent('1 month rent rent')).toBe('1 month')
    expect(stripTrailingRent('1 month')).toBe('1 month')

    expect(stripLeadingPer('per month')).toBe('month')
    expect(stripLeadingPer('Per Per Month')).toBe('Month')
    expect(stripLeadingPer('month')).toBe('month')

    expect(sanitizeIpAddress('203.0.113.10, 10.0.0.1')).toBe('203.0.113.10')
    expect(sanitizeIpAddress(`  ${'a'.repeat(100)}  `)).toHaveLength(64)
    expect(sanitizeIpAddress('   ')).toBeNull()
    expect(sanitizeIpAddress(null)).toBeNull()
  })

  it('triggers Pink Sheet when Additional Terms exceed 4 lines so inline Date + Initials never overflow', () => {
    expect(needsPinkOverflowSheet('Line 1\nLine 2\nLine 3\nLine 4')).toBe(false)
    expect(needsPinkOverflowSheet('Line 1\nLine 2\nLine 3\nLine 4\nLine 5')).toBe(true)
  })
})

describe('Pack 1: CEA Statutory PDF rendering & text verification', () => {
  it('renders a valid Form 7 PDF with verbatim clauses, Schedule 1 (14 notes), Schedule 2 (11 duties), and Pink Sheet overflow', async () => {
    const longTerms = [
      '1. Tenant shall maintain all air-conditioning units on a quarterly servicing contract.',
      '2. Landlord shall provide a 14-day warranty on all existing major electrical appliances.',
      '3. Minor repair cap is agreed at S$150 per item per incident.',
      '4. Diplomatic clause applies after twelve months with two months notice in writing.',
      '5. Curtain dry-cleaning to be completed prior to handover at end of lease.',
      '6. No subletting or short-term stays under three consecutive months are permitted.',
      '7. Stamp duty shall be borne by the Tenant within fourteen days of execution.',
    ].join('\n')

    expect(needsPinkOverflowSheet(longTerms)).toBe(true)

    const prepared = validateAndPrepareAgreement(
      baseForm3Input({
        formCode: 'FORM_7',
        isRenewalAgreement: true,
        renewalOrdinal: '1st',
        agreementDate: '2026-03-01',
        commencementOnAgreementDate: true,
        expiryDate: '2026-06-01',
        expectedRental: {
          amountWords: 'Five Thousand Only',
          amountNumeric: '5,000.00',
          period: 'month',
        },
        additionalTerms: longTerms,
      }),
    )

    const row: CeaAgencyAgreement = {
      id: 'cea_pdf_form7',
      tenancyId: 'ten_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      agencyId: null,
      formCode: 'FORM_7',
      status: 'COMPLETED',
      isRenewalAgreement: true,
      renewalOrdinal: '1st',
      agreementDate: prepared.agreementDate,
      commencementDate: prepared.commencementDate,
      expiryDate: prepared.expiryDate,
      payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
      salespersonSignature: {
        imageData: SAMPLE_PNG_SIG,
        initialsImageData: null,
        initialsText: 'LML',
        signedAt: '2026-03-01T08:00:00.000Z',
        signedById: 'agent_1',
        signerName: 'Lim Mei Ling',
        signingMethod: 'IN_PERSON',
        ipAddress: null,
      },
      clientSignatures: [
        {
          slot: 1,
          imageData: SAMPLE_PNG_SIG,
          initialsImageData: null,
          initialsText: 'TWM',
          signedAt: '2026-03-01T08:05:00.000Z',
          signedById: 'landlord_1',
          signerName: 'Tan Wei Ming',
          signingMethod: 'REMOTE_OTP',
          ipAddress: null,
          interpreterSignature: null,
        },
      ],
      signingRound: 1,
      contentHash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
      pdfPath: null,
      sentAt: new Date('2026-03-01T07:00:00Z'),
      completedAt: new Date('2026-03-01T08:05:00Z'),
      createdAt: new Date('2026-03-01T06:00:00Z'),
      updatedAt: new Date('2026-03-01T08:05:00Z'),
    }

    const serialized = serializeAgencyAgreement(row)
    // API serialization stays strictly masked
    expect(serialized.payload.clients[0].idNumberMasked).toBe('*****345D')
    expect(JSON.stringify(serialized)).not.toContain('S8812345D')
    expect(JSON.stringify(serialized)).not.toContain('S9011223E')

    // Official CEA Form PDF prints full NRIC/FIN/Passport/UEN per CEA regulations
    const buffer = await renderAgreementPdfBuffer(
      serialized,
      decryptAgreementIdsForPdf(prepared.payload),
    )

    // Verify valid %PDF- header bytes
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')

    const pages = await pdfPageTexts(buffer)
    const fullText = pages.join('\n')

    expect(fullText).toContain('Prescribed Estate Agency Agreement: Form 7')
    expect(fullText).toContain('EXCLUSIVE ESTATE AGENCY AGREEMENT FOR')
    expect(fullText).toContain('1st')
    expect(fullText).toContain('RENEWAL OF AGREEMENT')
    expect(fullText).toContain('5. Expected Rental and Collection of Money')
    expect(fullText).toContain('Five Thousand Only')
    expect(fullText).toContain('SCHEDULE 1')
    expect(fullText).toContain('(14)')
    expect(fullText).toContain('SCHEDULE 2')
    expect(fullText).toContain('( k )')
    expect(fullText).toContain('ADDITIONAL TERMS (ATTACHMENT TO PRESCRIBED FORM 7)')
    expect(fullText).toContain('Stamp duty shall be borne by the Tenant')
    expect(fullText).toContain('SHA-256 abcdef0123456789')
    expect(fullText).toContain('S8812345D')
    expect(fullText).toContain('S9011223E')
    expect(fullText).not.toContain('*****345D')

    // Fallback without decryptedIds remains masked
    const maskedFallbackText = (await pdfPageTexts(await renderAgreementPdfBuffer(serialized))).join('\n')
    expect(maskedFallbackText).toContain('*****345D')
    expect(maskedFallbackText).not.toContain('S8812345D')
  }, 20_000)

  it('renders a valid Form 4 PDF without Pink Sheet when Additional Terms fit in 5 lines', async () => {
    const prepared = validateAndPrepareAgreement(
      baseForm3Input({
        formCode: 'FORM_4',
        landlordWarranty: null,
        additionalTerms: 'Short note on viewing hours.',
      }),
    )
    expect(needsPinkOverflowSheet(prepared.payload.additionalTerms)).toBe(false)

    const row: CeaAgencyAgreement = {
      id: 'cea_pdf_form4',
      tenancyId: 'ten_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      agencyId: null,
      formCode: 'FORM_4',
      status: 'DRAFT',
      isRenewalAgreement: false,
      renewalOrdinal: null,
      agreementDate: prepared.agreementDate,
      commencementDate: null,
      expiryDate: null,
      payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
      salespersonSignature: null,
      clientSignatures: [],
      signingRound: 1,
      contentHash: null,
      pdfPath: null,
      sentAt: null,
      completedAt: null,
      createdAt: new Date('2026-03-15T00:00:00Z'),
      updatedAt: new Date('2026-03-15T00:00:00Z'),
    }

    const buffer = await renderAgreementPdfBuffer(serializeAgencyAgreement(row))
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    const fullText = (await pdfPageTexts(buffer)).join('\n')
    expect(fullText).toContain('Prescribed Estate Agency Agreement: Form 4')
    expect(fullText).toContain('BY A TENANT')
    expect(fullText).toContain('authorizes')
    expect(fullText).not.toContain('ADDITIONAL TERMS (ATTACHMENT TO PRESCRIBED FORM 4)')
  }, 20_000)

  it('renders valid Form 3 and Form 8 PDFs with exact statutory headers, schedules, and page numbers', async () => {
    for (const formCode of ['FORM_3', 'FORM_8'] as const) {
      const prepared = validateAndPrepareAgreement(
        baseForm3Input({
          formCode,
          agreementDate: '2026-04-01',
          expiryDate: formCode === 'FORM_8' ? '2026-07-01' : null,
          landlordWarranty: formCode === 'FORM_3' ? 'DULY_AUTHORISED' : null,
        }),
      )
      const row: CeaAgencyAgreement = {
        id: `cea_pdf_${formCode.toLowerCase()}`,
        tenancyId: 'ten_1',
        propertyId: 'prop_1',
        agentId: 'agent_1',
        agencyId: null,
        formCode,
        status: 'AWAITING_SIGNATURE',
        isRenewalAgreement: false,
        renewalOrdinal: null,
        agreementDate: prepared.agreementDate,
        commencementDate: prepared.commencementDate,
        expiryDate: prepared.expiryDate,
        payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
        salespersonSignature: null,
        clientSignatures: [],
        signingRound: 1,
        contentHash: null,
        pdfPath: null,
        sentAt: new Date('2026-04-01T00:00:00Z'),
        completedAt: null,
        createdAt: new Date('2026-04-01T00:00:00Z'),
        updatedAt: new Date('2026-04-01T00:00:00Z'),
      }
      const buffer = await renderAgreementPdfBuffer(serializeAgencyAgreement(row))
      expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
      const pages = await pdfPageTexts(buffer)
      const fullText = pages.join('\n')
      expect(fullText).toContain(
        `Prescribed Estate Agency Agreement: Form ${formCode === 'FORM_3' ? '3' : '8'}`,
      )
      expect(fullText).toContain('Page 1 of ')
      expect(fullText).toContain('SCHEDULE 1')
      expect(fullText).toContain('SCHEDULE 2')
      if (formCode === 'FORM_8') {
        expect(fullText).toContain('RENEWAL AGREEMENT')
        expect(fullText).toContain('( i )')
      } else {
        expect(fullText).toContain('duly authorised')
        expect(fullText).toContain('( h )')
      }
    }
  }, 20_000)

  it('strips duplicate rent/per strings, puts footnotes before rent, defaults inline date, and masks salesperson NRIC', async () => {
    const prepared = validateAndPrepareAgreement(
      baseForm3Input({
        formCode: 'FORM_7',
        agreementDate: '2026-03-01',
        commencementOnAgreementDate: true,
        expiryDate: '2026-06-01',
        expectedRental: {
          amountWords: 'Four Thousand Only',
          amountNumeric: '4,000.00',
          period: 'per month',
        },
        commission: {
          leasePeriod: '24 months',
          mode: 'RENT_EQUIVALENT',
          fixedAmount: null,
          rentEquivalent: '1 month rent',
          gstPayable: false,
          gstTreatment: null,
          leaseRecord: null,
          renewalPayable: true,
          renewalOrdinal: '1st',
          renewalMode: 'RENT_EQUIVALENT',
          renewalFixedAmount: null,
          renewalRentEquivalent: '0.5 month rent',
          renewalLeasePeriod: '12 months',
        },
        additionalTerms: 'Standard diplomatic clause applies.',
        additionalTermsDate: null,
        salesperson: {
          capacity: 'SALESPERSON',
          name: 'Lim Mei Ling',
          idNumber: 'S9011223E',
          address: '1 Raffles Place #12-01, Singapore 048616',
          registrationNo: 'R012345Z',
          telephone: '+65 9123 4567',
        },
      }),
    )

    const row: CeaAgencyAgreement = {
      id: 'cea_pdf_dedup',
      tenancyId: 'ten_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      agencyId: null,
      formCode: 'FORM_7',
      status: 'DRAFT',
      isRenewalAgreement: false,
      renewalOrdinal: null,
      agreementDate: prepared.agreementDate,
      commencementDate: prepared.commencementDate,
      expiryDate: prepared.expiryDate,
      payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
      salespersonSignature: null,
      clientSignatures: [],
      signingRound: 1,
      contentHash: null,
      pdfPath: null,
      sentAt: null,
      completedAt: null,
      createdAt: new Date('2026-03-01T00:00:00Z'),
      updatedAt: new Date('2026-03-01T00:00:00Z'),
    }

    const buffer = await renderAgreementPdfBuffer(serializeAgencyAgreement(row))
    const fullText = (await pdfPageTexts(buffer)).join('\n')

    expect(fullText).not.toMatch(/rent\s+rent/i)
    expect(fullText).not.toMatch(/per\s+per\s+month/i)
    expect(fullText).toMatch(/1 month\s*\(1\) \(11\) rent/)
    expect(fullText).toMatch(/0\.5 month\s*\(1\) rent/)
    expect(fullText).toMatch(/per month\s*\./)
    expect(fullText).toContain('Dated: 01/03/2026')
    expect(fullText).toContain('*****223E')
    expect(fullText).not.toContain('Not provided')
    expect(fullText).not.toContain('Not required / On file')
    expect(fullText).toContain('No.(1): R012345Z')
  }, 20_000)

  it('prints full client, interpreter, and salesperson NRICs on PDF when decryptedIds are provided while keeping API serialization masked', async () => {
    const prepared = validateAndPrepareAgreement(
      baseForm3Input({
        clients: [
          {
            slot: 1,
            name: 'Mdm Tan Ah Lian',
            idNumber: 'S5512345B',
            address: '10 Marina Blvd #10-01, Singapore 018983',
            email: 'tan@example.com',
            hasInterpreter: true,
            interpreterName: 'Tan Wei Ming',
            interpreterIdNumber: 'S8812345D',
          },
        ],
        salesperson: {
          capacity: 'SALESPERSON',
          name: 'Lim Mei Ling',
          idNumber: 'S9011223E',
          address: '1 Raffles Place #12-01, Singapore 048616',
          registrationNo: 'R012345Z',
          telephone: '+65 9123 4567',
        },
      }),
    )

    const row: CeaAgencyAgreement = {
      id: 'cea_pdf_interp',
      tenancyId: 'ten_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      agencyId: null,
      formCode: 'FORM_3',
      status: 'COMPLETED',
      isRenewalAgreement: false,
      renewalOrdinal: null,
      agreementDate: prepared.agreementDate,
      commencementDate: null,
      expiryDate: null,
      payload: prepared.payload as unknown as CeaAgencyAgreement['payload'],
      salespersonSignature: null,
      clientSignatures: [],
      signingRound: 1,
      contentHash: '1234567890abcdef1234567890abcdef',
      pdfPath: null,
      sentAt: new Date('2026-03-15T00:00:00Z'),
      completedAt: new Date('2026-03-15T01:00:00Z'),
      createdAt: new Date('2026-03-15T00:00:00Z'),
      updatedAt: new Date('2026-03-15T01:00:00Z'),
    }

    const serialized = serializeAgencyAgreement(row)
    const json = JSON.stringify(serialized)
    expect(json).not.toContain('S5512345B')
    expect(json).not.toContain('S8812345D')
    expect(json).not.toContain('S9011223E')

    const buffer = await renderAgreementPdfBuffer(
      serialized,
      decryptAgreementIdsForPdf(prepared.payload),
    )
    const fullText = (await pdfPageTexts(buffer)).join('\n')
    expect(fullText).toContain('S5512345B')
    expect(fullText).toContain('S8812345D')
    expect(fullText).toContain('S9011223E')
    expect(fullText).not.toContain('*****345B')
    expect(fullText).not.toContain('*****345D')
    expect(fullText).not.toContain('*****223E')
  }, 20_000)

  it('rejects malformed comma grouping in cleanPositiveMoneyAmount while accepting valid amounts', async () => {
    const { cleanPositiveMoneyAmount } = await import('./agency-agreements')
    expect(cleanPositiveMoneyAmount('S$2,500.50')).toBe('2,500.50')
    expect(cleanPositiveMoneyAmount('2500')).toBe('2,500')
    expect(cleanPositiveMoneyAmount('1,234,567.8')).toBe('1,234,567.8')
    for (const bad of ['2,500,00', '2,50', ',500', '2,,500', '2,500.', '2,500.123', '0', '-500']) {
      expect(() => cleanPositiveMoneyAmount(bad)).toThrow()
    }
  })
})
