import { randomBytes } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import type { CeaRentalChecklist } from '@/generated/prisma'
import { encryptIdNumber } from '@/lib/cdd/crypto'
import { pdfPageTexts } from '@/lib/report-pdf/pdf-text'
import {
  assertChecklistDraft,
  defaultChecklistChecks,
  evidenceMagicMatches,
  isChecklistComplete,
  serializeRentalChecklist,
  validateChecklistForSigning,
} from './rental-checklist'
import { renderChecklistPdfBuffer } from './rental-checklist-pdf'
import { ANNEX_A_CHECKLIST } from './statutory-text'

const SAMPLE_PNG_SIG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

beforeAll(() => {
  if (!process.env.CDD_ID_KEYS) {
    process.env.CDD_ID_KEYS = `v1:${randomBytes(32).toString('base64')}`
  }
})

describe('Pack 2: CEA Annex A Rental Checklist validation & security', () => {
  it('validates magic bytes for PDF, JPEG, PNG, WebP and rejects spoofed HTML/SVG', () => {
    expect(evidenceMagicMatches(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), 'application/pdf')).toBe(true)
    expect(evidenceMagicMatches(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true)
    expect(
      evidenceMagicMatches(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        'image/png',
      ),
    ).toBe(true)
    expect(
      evidenceMagicMatches(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
        'image/webp',
      ),
    ).toBe(true)

    const htmlSpoof = new TextEncoder().encode('<html><script>alert(1)</script></html>')
    expect(evidenceMagicMatches(htmlSpoof, 'application/pdf')).toBe(false)
    expect(evidenceMagicMatches(htmlSpoof, 'image/png')).toBe(false)
    expect(evidenceMagicMatches(htmlSpoof, 'image/jpeg')).toBe(false)
    expect(evidenceMagicMatches(htmlSpoof, 'image/webp')).toBe(false)
  })

  it('requires all applicable Annex A checks to be Yes and occupiers to match before signing', () => {
    const checks = defaultChecklistChecks()
    const scOccupier = {
      fullName: 'Tan Jun Jie',
      residency: 'SC' as const,
      idOrPassType: 'NRIC' as const,
      isDigitalLtp: false,
      verificationPortal: 'ICA_NRIC' as const,
    }
    const fgOccupier = {
      fullName: 'Maria Santos',
      residency: 'FOREIGNER' as const,
      idOrPassType: 'EMPLOYMENT_PASS' as const,
      isDigitalLtp: false,
      verificationPortal: 'MOM_SGWORKPASS' as const,
    }

    expect(() =>
      validateChecklistForSigning({ hasScSpr: false, hasForeigner: false, checks, occupiers: [scOccupier] }),
    ).toThrow(/Select whether/)

    expect(() =>
      validateChecklistForSigning({ hasScSpr: true, hasForeigner: false, checks, occupiers: [] }),
    ).toThrow(/Add at least one tenant or occupier/)

    expect(() =>
      validateChecklistForSigning({ hasScSpr: true, hasForeigner: false, checks, occupiers: [scOccupier] }),
    ).toThrow(/SC\/SPR/)

    checks.sc1.checked = 'YES'
    checks.sc2.checked = 'YES'
    checks.sc3.checked = 'YES'
    expect(() =>
      validateChecklistForSigning({ hasScSpr: true, hasForeigner: false, checks, occupiers: [scOccupier] }),
    ).not.toThrow()

    expect(() =>
      validateChecklistForSigning({
        hasScSpr: true,
        hasForeigner: true,
        checks,
        occupiers: [scOccupier, fgOccupier],
      }),
    ).toThrow(/foreigner/)

    checks.fg1.checked = 'YES'
    checks.fg2.checked = 'YES'
    checks.fg3.checked = 'YES'
    expect(() =>
      validateChecklistForSigning({
        hasScSpr: true,
        hasForeigner: true,
        checks,
        occupiers: [scOccupier, fgOccupier],
      }),
    ).not.toThrow()
  })

  it('requires at least one RES declaration plus both Landlord and Main Tenant acknowledgements to complete', () => {
    expect(
      isChecklistComplete({
        landlordResSignature: { name: 'Agent' },
        tenantResSignature: null,
        landlordAcknowledgement: { name: 'Landlord' },
        tenantAcknowledgement: null,
      }),
    ).toBe(false)

    expect(
      isChecklistComplete({
        landlordResSignature: null,
        tenantResSignature: null,
        landlordAcknowledgement: { name: 'Landlord' },
        tenantAcknowledgement: { name: 'Tenant' },
      }),
    ).toBe(false)

    expect(
      isChecklistComplete({
        landlordResSignature: { name: 'Landlord RES' },
        tenantResSignature: null,
        landlordAcknowledgement: { name: 'Landlord' },
        tenantAcknowledgement: { name: 'Main Tenant' },
      }),
    ).toBe(true)
  })

  it('refuses editing or evidence changes unless checklist status is DRAFT', () => {
    expect(() => assertChecklistDraft('DRAFT', 'edit')).not.toThrow()
    expect(() => assertChecklistDraft('DRAFT', 'evidence')).not.toThrow()
    expect(() => assertChecklistDraft('AWAITING_SIGNATURE', 'edit')).toThrow(/Recall/)
    expect(() => assertChecklistDraft('AWAITING_SIGNATURE', 'evidence')).toThrow(/Recall/)
    expect(() => assertChecklistDraft('COMPLETED', 'edit')).toThrow(/five years/)
    expect(() => assertChecklistDraft('COMPLETED', 'evidence')).toThrow(/five years/)
    expect(() => assertChecklistDraft('VOIDED', 'edit')).toThrow(/voided/)
  })

  it('renders official CEA Annex A PDF verbatim with Occupier Roster, Footnote 2, Notes 1-4, HDB Acknowledgement, and verification portals', async () => {
    const sealedNric = encryptIdNumber('S9123456A')
    const sealedFin = encryptIdNumber('G1234567X')

    const row: CeaRentalChecklist = {
      id: 'chk_test_hdb_1',
      tenancyId: 'ten_1',
      propertyId: 'prop_1',
      agentId: 'agent_1',
      agencyId: null,
      status: 'COMPLETED',
      hasScSpr: true,
      hasForeigner: true,
      checks: {
        sc1: { checked: 'YES', remarks: 'Original NRIC inspected' },
        sc2: { checked: 'YES', remarks: 'Matched face-to-face' },
        sc3: { checked: 'YES', remarks: 'ICA screen capture saved' },
        fg1: { checked: 'YES', remarks: 'Digital LTVP checked on FileSG' },
        fg2: { checked: 'YES', remarks: 'Cross-checked against original passport' },
        fg3: { checked: 'YES', remarks: 'FileSG & MOM SGWorkPass verified' },
      },
      occupiers: [
        {
          id: 'occ_1',
          fullName: 'Tan Jun Jie',
          role: 'MAIN_TENANT',
          residency: 'SC',
          idOrPassType: 'NRIC',
          idNumberEncrypted: sealedNric.encrypted,
          idNumberLast4: sealedNric.last4,
          isDigitalLtp: false,
          passExpiryDate: null,
          passportExpiryDate: null,
          faceToFaceVerified: true,
          verifiedAt: '2026-03-15',
          verificationPortal: 'ICA_NRIC',
          verificationRef: 'ICA-20260315-01',
          remarks: null,
        },
        {
          id: 'occ_2',
          fullName: 'Maria Santos',
          role: 'OCCUPIER',
          residency: 'FOREIGNER',
          idOrPassType: 'EMPLOYMENT_PASS',
          idNumberEncrypted: sealedFin.encrypted,
          idNumberLast4: sealedFin.last4,
          isDigitalLtp: false,
          passExpiryDate: '2028-02-28',
          passportExpiryDate: '2030-06-15',
          faceToFaceVerified: true,
          verifiedAt: '2026-03-15',
          verificationPortal: 'MOM_SGWORKPASS',
          verificationRef: 'SGWP-8841',
          remarks: null,
        },
      ],
      evidenceFiles: [
        {
          id: 'ev_1',
          clientId: 'client_ev_001',
          storagePath: 'cea/checklists/chk_test_hdb_1/evidence/client_ev_001.png',
          fileName: 'ica-nric-check.png',
          mimeType: 'image/png',
          byteSize: 42000,
          occupierId: 'occ_1',
          label: 'ICA NRIC verification screenshot',
          uploadedById: 'agent_1',
          uploadedAt: '2026-03-15T06:00:00.000Z',
        },
      ],
      landlordResSignature: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Lim Mei Ling',
        registrationNo: 'R012345Z',
        estateAgent: 'Kivilo Realty Pte Ltd',
        signedAt: '2026-03-15T07:00:00.000Z',
        signedById: 'agent_1',
        ipAddress: null,
      },
      tenantResSignature: null,
      landlordAcknowledgement: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Wong Kok Seng',
        signedAt: '2026-03-15T07:10:00.000Z',
        signedById: 'landlord_1',
        signingMethod: 'REMOTE_OTP',
        ipAddress: null,
      },
      tenantAcknowledgement: {
        imageData: SAMPLE_PNG_SIG,
        name: 'Tan Jun Jie',
        signedAt: '2026-03-15T07:15:00.000Z',
        signedById: 'tenant_1',
        signingMethod: 'IN_PERSON',
        ipAddress: null,
      },
      frozenSnapshot: null,
      signingRound: 1,
      contentHash: '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff',
      pdfPath: null,
      completedAt: new Date('2026-03-15T07:15:00Z'),
      createdAt: new Date('2026-03-15T05:00:00Z'),
      updatedAt: new Date('2026-03-15T07:15:00Z'),
    }

    const serialized = serializeRentalChecklist(row)
    expect(JSON.stringify(serialized)).not.toContain('S9123456A')
    expect(JSON.stringify(serialized)).not.toContain('G1234567X')
    expect(JSON.stringify(serialized)).not.toContain('idNumberEncrypted')

    const buffer = await renderChecklistPdfBuffer({
      propertyAddress: '#08-12, Blk 123 Ang Mo Kio Ave 3, Singapore 560123',
      isHdb: true,
      rentalStartDate: '2026-04-01',
      rentalEndDate: '2028-03-31',
      landlordName: 'Wong Kok Seng',
      mainTenantName: 'Tan Jun Jie',
      checklist: serialized,
    })

    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    const fullText = (await pdfPageTexts(buffer)).join('\n')

    expect(fullText).toContain('ANNEX A')
    expect(fullText).toContain('CHECKLIST FOR LEASE OF RESIDENTIAL PROPERTIES')
    expect(fullText).toContain('Check original NRIC(s) of the tenants and occupiers for forgery and make copies.')
    expect(fullText).toContain('Only digital LTPs are issued by ICA from 27 February 2023.')
    expect(fullText).toContain('The EA must keep the submitted records for at least 5 years.')
    expect(fullText).toContain('Personal Data Protection Act 2012 (PDPA), including Section 24')
    expect(fullText).toContain(ANNEX_A_CHECKLIST.declarationText)
    expect(fullText).toContain(ANNEX_A_CHECKLIST.hdbComplianceSentence)
    expect(fullText).toContain('Maria Santos')
    expect(fullText).toContain('*****456A')
    expect(fullText).toContain('*****567X')
    expect(fullText).toContain('https://eservices.ica.gov.sg/ipienquiry/')
    expect(fullText).toContain('https://www.file.gov.sg/verify')
    expect(fullText).toContain('https://www.mom.gov.sg/eservices/sgworkpass')
    expect(fullText).toContain('SHA-256 1122334455667788')
    expect(fullText).not.toContain('S9123456A')
    expect(fullText).not.toContain('G1234567X')
  }, 20_000)
})
