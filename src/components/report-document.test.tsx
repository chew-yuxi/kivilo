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

    // Updated lightbox hint, tabular-nums, and clickable viral/verification footer links.
    expect(html).toContain('Tap any photo to inspect full size.')
    expect(html).toContain('tabular-nums')
    expect(html).toContain('href="https://kivilo.app/?utm_source=report&amp;utm_medium=footer"')
    expect(html).toContain('Prepared with Kivilo')
    expect(html).toContain('href="/verify"')
    expect(html).toContain('Verify this PDF')
    // Single-room report omits the room jump bar.
    expect(html).not.toContain('aria-label="Jump to room"')
  })

  it('renders room jump navigation for multi-room reports and lightbox triggers preserving annotations', async () => {
    const inspection = {
      id: 'insp-2',
      kind: 'CHECK_IN',
      status: 'COMPLETED',
      standaloneMoveOut: false,
      isAsIs: false,
      signingClosedByAgent: false,
      conductedAt: new Date('2026-10-16T18:30:00.000Z'),
      reportAgentFrozen: true,
      reportAgent: { id: 'agent-1', name: 'Agent Tan', email: 'agent@example.com', branding: null },
      reportAgency: null,
      tenancy: {
        id: 'ten-2',
        startDate: new Date('2025-10-16T18:00:00.000Z'),
        endDate: new Date('2026-10-16T18:00:00.000Z'),
        deposit: '4000',
        landlordId: 'll-1',
        tenantId: 'tn-1',
        landlord: { name: 'Landlord Lim' },
        tenant: { name: 'Tenant Ng' },
        agent: null,
        agency: null,
        cddCases: [],
        property: { line1: '2 Marina Boulevard', unit: '#28-05', postalCode: '018987', country: 'SG' },
      },
      conductedBy: { name: 'Agent Tan' },
      rooms: [
        {
          id: 'room-1',
          name: 'Living room',
          captures: [
            {
              id: 'cap-1',
              storagePath: 'room-1/photo.jpg',
              posterPath: null,
              note: 'Scratch on wall',
              annotations: {
                v: 1,
                by: 'inspector',
                at: '2026-10-16T18:30:00.000Z',
                w: 1000,
                h: 750,
                marks: [{ shape: 'ring', cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.1, note: 'Wall mark' }],
              },
            },
          ],
          items: [
            {
              id: 'item-1',
              name: 'Dining chair',
              quantity: 4,
              identifier: null,
              condition: 'GOOD',
              meterReading: '10452',
              notes: null,
              evidence: [{ captureId: 'cap-1' }],
            },
          ],
        },
        {
          id: 'room-2',
          name: 'Kitchen',
          captures: [],
          items: [],
        },
      ],
      signatures: [],
      addenda: [],
      assessments: [],
    } as unknown as Parameters<typeof ReportDocument>[0]['inspection']

    const html = renderToStaticMarkup(await ReportDocument({ inspection, pdfHref: '/reports/tok/pdf' }))
    expect(html).toContain('aria-label="Jump to room"')
    expect(html).toContain('href="#room-room-1"')
    expect(html).toContain('href="#room-room-2"')
    expect(html).toContain('aria-label="Inspect photo 1.1 full size"')
    expect(html).toContain('data-marks="1"')
    expect(html).toContain('Reading: 10452')
  })
})
