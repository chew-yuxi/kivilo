import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/storage', () => ({
  createDownloadUrl: vi.fn(async (path: string) => `https://cdn.test/${path}`),
  createDownloadUrls: vi.fn(async (paths: string[]) => new Map(paths.map((p) => [p, `https://cdn.test/${p}`]))),
}))

vi.mock('@/lib/poster-urls', () => ({
  posterUrls: vi.fn(async () => new Map<string, string>()),
}))

import { ReportDocument } from '@/components/report-document'

describe('ReportDocument formatting and links', () => {
  it('formats dates in Asia/Singapore, formats condition human-readably, and opens evidence links in a new tab', async () => {
    const inspection = {
      id: 'insp-1',
      kind: 'CHECK_OUT',
      status: 'COMPLETED',
      standaloneMoveOut: false,
      isAsIs: false,
      signingClosedByAgent: false,
      conductedAt: new Date('2026-10-16T18:30:00.000Z'), // 17 Oct 2026 02:30 SGT
      reportAgentFrozen: true,
      reportAgent: {
        id: 'agent-1',
        name: 'Agent Tan',
        email: 'agent@example.com',
        branding: null,
      },
      reportAgency: null,
      tenancy: {
        id: 'ten-1',
        startDate: new Date('2025-10-16T18:00:00.000Z'), // 17 Oct 2025 SGT
        endDate: new Date('2026-10-16T18:00:00.000Z'), // 17 Oct 2026 SGT
        deposit: '4000',
        landlordId: 'll-1',
        tenantId: 'tn-1',
        landlord: { name: 'Landlord Lim' },
        tenant: { name: 'Tenant Ng' },
        agent: null,
        agency: null,
        cddCases: [],
        property: {
          line1: '2 Marina Boulevard',
          unit: '#28-05',
          postalCode: '018987',
          country: 'SG',
        },
      },
      conductedBy: { name: 'Agent Tan' },
      rooms: [
        {
          id: 'room-1',
          name: 'Living room',
          captures: [],
          items: [
            {
              id: 'item-1',
              name: 'Timber floor',
              quantity: 1,
              identifier: null,
              condition: 'GOOD',
              meterReading: null,
              notes: null,
              evidence: [],
            },
          ],
        },
      ],
      signatures: [
        {
          id: 'sig-1',
          imageData: 'data:image/png;base64,iVBORw0KGgo=',
          signedAt: new Date('2026-10-16T18:30:00.000Z'),
          contentHash: 'abc123def456',
          stakeholder: { name: 'Tenant Ng' },
        },
      ],
      addenda: [],
      assessments: [
        {
          version: 1,
          publishedAt: new Date('2026-10-16T18:30:00.000Z'),
          responses: [],
          snapshot: {
            schemaVersion: 1,
            summary: 'Check-out findings.',
            findings: [
              {
                id: 'f-1',
                itemLabel: 'Kitchen tap',
                changeType: 'DAMAGE',
                verdict: 'TENANT_LIABLE',
                rationale: 'Leaking valve replaced.',
                estimatedCost: '150',
                confidence: 1,
                editedByHuman: true,
                photos: [],
                maintenanceEvidence: {
                  caseId: 'case-1',
                  title: 'Plumbing invoice',
                  evidence: [
                    {
                      id: 'ev-1',
                      purpose: 'RECEIPT',
                      mimeType: 'application/pdf',
                      note: null,
                      annotations: null,
                      storagePath: 'maintenance/invoice.pdf',
                      createdAt: '2026-10-16T18:30:00.000Z',
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    } as unknown as Parameters<typeof ReportDocument>[0]['inspection']

    const html = renderToStaticMarkup(await ReportDocument({ inspection, pdfHref: null }))

    // All UTC 18:30Z timestamps shift to 17 October 2026 in Asia/Singapore.
    expect(html).toContain('17 October 2026')
    expect(html).toContain('17/10/2026')

    // Condition renders as "Good" without raw uppercase styling.
    expect(html).toContain('>Good</td>')
    expect(html).not.toContain('>GOOD</td>')

    // Non-image maintenance document link opens in a new tab with rel="noopener noreferrer".
    expect(html).toContain('href="https://cdn.test/maintenance/invoice.pdf"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
})
