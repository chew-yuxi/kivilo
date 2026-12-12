import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const findUnique = vi.fn()
const findFirst = vi.fn()

vi.mock('@/lib/db', () => ({
  db: {
    issuedReportFile: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      findFirst: (...args: unknown[]) => findFirst(...args),
    },
  },
}))

import {
  matchSampleReport,
  SAMPLE_REPORT_SHA256,
} from '@/lib/report-verify'
import { verifyReportFile } from '@/lib/report-verification'

describe('report verification', () => {
  it('pins SAMPLE_REPORT_SHA256 to the exact bytes of marketing/public/reports/property-condition-report.pdf', () => {
    const pdfPath = resolve(process.cwd(), 'marketing/public/reports/property-condition-report.pdf')
    const bytes = readFileSync(pdfPath)
    const digest = createHash('sha256').update(bytes).digest('hex')
    expect(digest).toBe(SAMPLE_REPORT_SHA256)
  })

  it('recognizes the Kivilo sample PDF digest via matchSampleReport', () => {
    const match = matchSampleReport(SAMPLE_REPORT_SHA256)
    expect(match).not.toBeNull()
    expect(match).toMatchObject({
      isSample: true,
      property: 'Apartment 08-12, Linden Court, Singapore',
      kind: 'Check-in condition report (Sample)',
      sha256: SAMPLE_REPORT_SHA256,
      newerCopyIssuedAt: null,
    })
    expect(match?.signatures).toHaveLength(2)
    expect(match?.signatures[0]).toMatchObject({
      role: 'Landlord',
      name: 'Alex Lim',
      fingerprint: '1725 27DA ECF4 A4F5',
    })
    expect(match?.signatures[1]).toMatchObject({
      role: 'Tenant',
      name: 'Jim Tan',
      fingerprint: '1725 27DA ECF4 A4F5',
    })
  })

  it('accepts uppercase hex for the sample PDF digest and rejects altered hashes', () => {
    expect(matchSampleReport(SAMPLE_REPORT_SHA256.toUpperCase())).not.toBeNull()
    expect(matchSampleReport('0'.repeat(64))).toBeNull()
    expect(matchSampleReport(`${SAMPLE_REPORT_SHA256.slice(0, 63)}3`)).toBeNull()
  })

  it('returns the sample verification from verifyReportFile when no production row matches', async () => {
    findUnique.mockResolvedValueOnce(null)
    const verified = await verifyReportFile(SAMPLE_REPORT_SHA256)
    expect(verified).toMatchObject({
      isSample: true,
      property: 'Apartment 08-12, Linden Court, Singapore',
      kind: 'Check-in condition report (Sample)',
      sha256: SAMPLE_REPORT_SHA256,
    })
  })

  it('returns null from verifyReportFile for an unknown hash', async () => {
    findUnique.mockResolvedValueOnce(null)
    const verified = await verifyReportFile('a'.repeat(64))
    expect(verified).toBeNull()
  })

  it('prefers a live production IssuedReportFile row over the sample fallback', async () => {
    const liveHash = 'b'.repeat(64)
    findUnique.mockResolvedValueOnce({
      sha256: liveHash,
      issuedAt: new Date('2026-11-15T04:00:00Z'),
      inspection: {
        id: 'insp_1',
        kind: 'CHECK_IN',
        tenancy: {
          landlordId: 'st_landlord',
          tenantId: 'st_tenant',
          property: { line1: '10 Orchard Turn', unit: '#12-04', postalCode: '238801', country: 'SG' },
        },
        signatures: [
          {
            stakeholderId: 'st_landlord',
            stakeholder: { name: 'Grace Tan' },
            signedAt: new Date('2026-11-15T03:55:00Z'),
            contentHash: 'ab'.repeat(32),
          },
        ],
      },
    })
    findFirst.mockResolvedValueOnce(null)

    const verified = await verifyReportFile(liveHash)
    expect(verified).toMatchObject({
      isSample: false,
      kind: 'Check-in report',
      property: expect.stringContaining('10 Orchard Turn'),
      sha256: liveHash,
      newerCopyIssuedAt: null,
    })
  })
})
