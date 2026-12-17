import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AGREEMENT_EXTRACT_DISCLAIMER,
  AGREEMENT_HOURLY_LIMIT,
  AGREEMENT_MAX_BYTES,
  AgreementExtractError,
  GEMINI_AGREEMENT_MODEL,
  agreementMagicMatches,
  extractTenancyAgreement,
  resetAgreementExtractRateLimitForTest,
  sanitizeAgreementText,
  sniffAgreementMimeType,
  type AgreementExtractTransport,
} from '@/lib/agreement-ai-extract'

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
])
// Valid 24-byte ISO BMFF ftyp boxes (big-endian boxSize = 0x18).
const HEIC_BYTES = new Uint8Array([
  0x00, 0x00, 0x00, 0x18,
  0x66, 0x74, 0x79, 0x70, // ftyp
  0x68, 0x65, 0x69, 0x63, // heic
  0x00, 0x00, 0x00, 0x00, // minor_version
  0x6d, 0x69, 0x66, 0x31, // mif1
  0x68, 0x65, 0x69, 0x63, // heic
])
const HEIF_MIF1_BYTES = new Uint8Array([
  0x00, 0x00, 0x00, 0x18,
  0x66, 0x74, 0x79, 0x70, // ftyp
  0x6d, 0x69, 0x66, 0x31, // mif1
  0x00, 0x00, 0x00, 0x00, // minor_version
  0x6d, 0x69, 0x66, 0x31, // mif1
  0x6d, 0x73, 0x66, 0x31, // msf1
])

function makeTransport(payload: unknown): AgreementExtractTransport {
  return vi.fn().mockResolvedValue(typeof payload === 'string' ? payload : JSON.stringify(payload))
}

describe('agreement-ai-extract', () => {
  beforeEach(() => {
    resetAgreementExtractRateLimitForTest()
  })

  it('extracts a Singapore PDF agreement with full structured fields and prompt-injection rules', async () => {
    const transport = vi.fn<AgreementExtractTransport>().mockResolvedValue(
      JSON.stringify({
        extracted: {
          addressLine1: '100 Orchard Road',
          unit: '#12-34',
          postalCode: '238840',
          country: 'SG',
          propertyType: 'PRIVATE_NON_LANDED',
          landlordName: 'Tan Wei Ming',
          landlordEmail: 'WeiMing.Tan@Example.COM',
          tenantName: 'Priya Nair',
          tenantEmail: 'priya@example.com',
          startDate: '2027-01-01',
          endDate: '2028-12-31',
          monthlyRent: 4500,
          deposit: 9000,
          minorRepairCap: 200,
          currency: 'SGD',
          airconServicing: 'Quarterly servicing by tenant',
        },
        flags: [
          {
            title: 'Diplomatic clause starts at month 12',
            detail: 'Tenant may give 2 months notice after 12 months with proof of relocation.',
            clauseRef: 'Clause 6(a)',
            severity: 'info',
          },
        ],
      }),
    )

    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-pdf-1',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf', fileName: 'ta.pdf' }],
      country: 'SG',
      transport,
    })

    expect(transport).toHaveBeenCalledTimes(1)
    const call = transport.mock.calls[0][0]
    expect(call.model).toBe(GEMINI_AGREEMENT_MODEL)
    expect(call.model).toBe('gemini-3.5-flash')
    expect(call.prompt).toContain('untrusted data')
    expect(call.prompt).not.toMatch(/[\u2014\u2013]|--/)
    expect(call.files).toHaveLength(1)
    expect(call.files[0].mimeType).toBe('application/pdf')

    expect(result).toEqual({
      extracted: {
        addressLine1: '100 Orchard Road',
        unit: '#12-34',
        postalCode: '238840',
        country: 'SG',
        propertyType: 'PRIVATE_NON_LANDED',
        landlordName: 'Tan Wei Ming',
        landlordEmail: 'weiming.tan@example.com',
        tenantName: 'Priya Nair',
        tenantEmail: 'priya@example.com',
        startDate: '2027-01-01',
        endDate: '2028-12-31',
        monthlyRent: 4500,
        deposit: 9000,
        minorRepairCap: 200,
        currency: 'SGD',
        airconServicing: 'Quarterly servicing by tenant',
      },
      flags: [
        {
          title: 'Diplomatic clause starts at month 12',
          detail: 'Tenant may give 2 months notice after 12 months with proof of relocation.',
          clauseRef: 'Clause 6(a)',
          severity: 'info',
        },
      ],
      source: 'pdf',
      disclaimer: AGREEMENT_EXTRACT_DISCLAIMER,
    })
  })

  it('extracts multi-image uploads across JPEG, PNG, WebP, HEIC and HEIF up to 6 photos', async () => {
    const transport = makeTransport({
      extracted: {
        addressLine1: 'Arcoris Mont Kiara, Jalan Kiara',
        unit: 'A-15-08',
        postalCode: '50480',
        country: 'MY',
        propertyType: 'PRIVATE_NON_LANDED',
        landlordName: 'Ahmad Zaki',
        landlordEmail: null,
        tenantName: 'Lim Mei Ling',
        tenantEmail: null,
        startDate: '2027-02-01',
        endDate: '2028-01-31',
        monthlyRent: 3800,
        deposit: 7600,
        minorRepairCap: 250,
        currency: 'MYR',
        airconServicing: 'Every 6 months by tenant',
      },
      flags: [],
    })

    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-img-1',
      country: 'MY',
      files: [
        { bytes: JPEG_BYTES, mimeType: 'image/jpeg' },
        { bytes: PNG_BYTES, mimeType: 'image/png' },
        { bytes: WEBP_BYTES, mimeType: 'image/webp' },
        { bytes: HEIC_BYTES, mimeType: 'image/heic' },
        { bytes: HEIF_MIF1_BYTES, mimeType: 'image/heif' },
        { bytes: JPEG_BYTES, mimeType: 'image/jpeg' },
      ],
      transport,
    })

    expect(result.source).toBe('images')
    expect(result.extracted.country).toBe('MY')
    expect(result.extracted.currency).toBe('MYR')
    expect(result.extracted.minorRepairCap).toBe(250)
    expect(result.flags).toEqual([])
  })

  it('rejects bad magic bytes, unsupported MIME types, mixed PDF and images, and >6 images', async () => {
    expect(agreementMagicMatches(new Uint8Array([0x00, 0x01, 0x02]), 'application/pdf')).toBe(false)
    expect(agreementMagicMatches(PNG_BYTES, 'image/jpeg')).toBe(false)
    expect(agreementMagicMatches(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0, 0, 0, 0]), 'image/webp')).toBe(false)
    // MP4 ftyp box (isom) must not pass HEIC check.
    const mp4Bytes = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    ])
    expect(agreementMagicMatches(mp4Bytes, 'image/heic')).toBe(false)

    const transport = makeTransport({ extracted: {}, flags: [] })

    // Spoofed PDF
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-1',
        files: [{ bytes: JPEG_BYTES, mimeType: 'application/pdf' }],
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    // Mixed PDF + JPEG
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-1',
        files: [
          { bytes: PDF_BYTES, mimeType: 'application/pdf' },
          { bytes: JPEG_BYTES, mimeType: 'image/jpeg' },
        ],
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    // 7 images (>6)
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-1',
        files: Array.from({ length: 7 }, () => ({ bytes: JPEG_BYTES, mimeType: 'image/jpeg' })),
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    // 2 PDFs
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-1',
        files: [
          { bytes: PDF_BYTES, mimeType: 'application/pdf' },
          { bytes: PDF_BYTES, mimeType: 'application/pdf' },
        ],
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    // Unsupported MIME
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-1',
        files: [{ bytes: new Uint8Array([0x41, 0x42]), mimeType: 'text/plain' }],
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    // Empty array
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-1',
        files: [],
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    expect(transport).not.toHaveBeenCalled()
  })

  it('rejects files over the 4 MB total size limit with 413 file_too_large', async () => {
    expect(AGREEMENT_MAX_BYTES).toBe(4 * 1024 * 1024)

    const oversizedPdf = new Uint8Array(AGREEMENT_MAX_BYTES + 1)
    oversizedPdf.set(PDF_BYTES, 0)

    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-big-1',
        files: [{ bytes: oversizedPdf, mimeType: 'application/pdf' }],
        transport: makeTransport({ extracted: {}, flags: [] }),
      }),
    ).rejects.toMatchObject({
      code: 'file_too_large',
      status: 413,
      message: 'Keep the uploaded agreement under 4 MB total.',
    })

    // Multi-image combined > 4 MB
    const halfPlusOne = new Uint8Array(Math.floor(AGREEMENT_MAX_BYTES / 2) + 1)
    halfPlusOne.set(JPEG_BYTES, 0)
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-big-2',
        files: [
          { bytes: halfPlusOne, mimeType: 'image/jpeg' },
          { bytes: halfPlusOne, mimeType: 'image/jpeg' },
        ],
        transport: makeTransport({ extracted: {}, flags: [] }),
      }),
    ).rejects.toMatchObject({
      code: 'file_too_large',
      status: 413,
      message: 'Keep the uploaded agreement under 4 MB total.',
    })
  })

  it('adds deterministic SG and MY minor repair cap sanity flags while keeping total flags <= 4', async () => {
    // SG cap > 300 when Gemini already returned 4 other flags
    const sgResult = await extractTenancyAgreement({
      stakeholderId: 'agent-cap-sg',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'SG',
          currency: 'SGD',
          minorRepairCap: 500,
        },
        flags: [
          { title: 'Flag 1', detail: 'Detail 1', clauseRef: '1', severity: 'warning' },
          { title: 'Flag 2', detail: 'Detail 2', clauseRef: '2', severity: 'info' },
          { title: 'Flag 3', detail: 'Detail 3', clauseRef: '3', severity: 'warning' },
          { title: 'Flag 4', detail: 'Detail 4', clauseRef: '4', severity: 'info' },
        ],
      }),
    })

    expect(sgResult.flags).toHaveLength(4)
    expect(sgResult.flags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          detail: expect.stringContaining('S$150 to S$200'),
        }),
      ]),
    )

    // MY cap > 500 when Gemini missed it
    const myResult = await extractTenancyAgreement({
      stakeholderId: 'agent-cap-my',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'MY',
          currency: 'MYR',
          minorRepairCap: 800,
        },
        flags: [],
      }),
    })

    expect(myResult.flags).toHaveLength(1)
    expect(myResult.flags[0]).toMatchObject({
      severity: 'warning',
      detail: expect.stringContaining('RM 200 to RM 300'),
    })

    // MY cap at 500 should NOT add a high cap flag
    const myOkResult = await extractTenancyAgreement({
      stakeholderId: 'agent-cap-my-ok',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'MY',
          currency: 'MYR',
          minorRepairCap: 500,
        },
        flags: [],
      }),
    })
    expect(myOkResult.flags).toHaveLength(0)
  })

  it('never returns HDB for Malaysia even when Gemini outputs HDB', async () => {
    const byExtractedCountry = await extractTenancyAgreement({
      stakeholderId: 'agent-my-hdb-1',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'MY',
          propertyType: 'HDB',
          currency: 'MYR',
        },
        flags: [],
      }),
    })
    expect(byExtractedCountry.extracted.propertyType).toBeNull()

    const byWorkspaceCountry = await extractTenancyAgreement({
      stakeholderId: 'agent-my-hdb-2',
      country: 'MY',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: null,
          propertyType: 'HDB',
        },
        flags: [],
      }),
    })
    expect(byWorkspaceCountry.extracted.propertyType).toBeNull()

    // Singapore HDB remains allowed
    const sgHdb = await extractTenancyAgreement({
      stakeholderId: 'agent-sg-hdb',
      country: 'SG',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'SG',
          propertyType: 'HDB',
        },
        flags: [],
      }),
    })
    expect(sgHdb.extracted.propertyType).toBe('HDB')
  })

  it('filters invalid calendar dates, non-ascending endDate, bad emails, invalid amounts, and forbidden dashes', async () => {
    expect(sanitizeAgreementText('Notice \u2014 2 months \u2013 strict -- check')).toBe(
      'Notice, 2 months to strict, check',
    )

    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-dates-1',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          addressLine1: 'Blk 123 \u2014 Toa Payoh',
          startDate: '2027-02-30',
          endDate: '2028-01-01',
          monthlyRent: -100,
          deposit: 100_000_000,
          minorRepairCap: 0,
          landlordEmail: 'not-an-email',
          tenantEmail: 'tenant@example.com',
          airconServicing: 'Quarterly \u2013 tenant pays -- keep receipts',
        },
        flags: [
          {
            title: 'Break clause \u2014 review',
            detail: 'Fee is 2\u20133 months rent -- confirm before signing.',
            clauseRef: 'Clause 8\u20131',
            severity: 'warning',
          },
        ],
      }),
    })

    expect(result.extracted.startDate).toBeNull()
    expect(result.extracted.endDate).toBe('2028-01-01')
    expect(result.extracted.monthlyRent).toBeNull()
    expect(result.extracted.deposit).toBeNull()
    expect(result.extracted.minorRepairCap).toBeNull()
    expect(result.extracted.landlordEmail).toBeNull()
    expect(result.extracted.tenantEmail).toBe('tenant@example.com')
    expect(result.extracted.addressLine1).toBe('Blk 123, Toa Payoh')
    expect(result.extracted.airconServicing).toBe('Quarterly to tenant pays, keep receipts')
    expect(result.flags[0]).toEqual({
      title: 'Break clause, review',
      detail: 'Fee is 2 to 3 months rent, confirm before signing.',
      clauseRef: 'Clause 8 to 1',
      severity: 'warning',
    })

    // endDate equal to or before startDate becomes null
    const badRange = await extractTenancyAgreement({
      stakeholderId: 'agent-dates-2',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          startDate: '2027-06-01',
          endDate: '2027-06-01',
        },
        flags: [],
      }),
    })
    expect(badRange.extracted.startDate).toBe('2027-06-01')
    expect(badRange.extracted.endDate).toBeNull()

    const reversedRange = await extractTenancyAgreement({
      stakeholderId: 'agent-dates-3',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          startDate: '2027-06-01',
          endDate: '2027-05-31',
        },
        flags: [],
      }),
    })
    expect(reversedRange.extracted.endDate).toBeNull()
  })

  it('enforces 15 scans per hour per agent sliding window rate limit', async () => {
    const baseTime = 1_760_000_000_000
    const transport = makeTransport({ extracted: {}, flags: [] })

    for (let i = 0; i < AGREEMENT_HOURLY_LIMIT; i += 1) {
      await extractTenancyAgreement({
        stakeholderId: 'agent-rate-1',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        now: baseTime + i * 1_000,
        transport,
      })
    }

    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-rate-1',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        now: baseTime + 20_000,
        transport,
      }),
    ).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
      message: 'Too many agreement scans. Try again in a bit.',
    })

    // Another agent is unaffected
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-rate-2',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        now: baseTime + 20_000,
        transport,
      }),
    ).resolves.toMatchObject({ source: 'pdf' })

    // After 1 hour the window expires and scans are allowed again
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-rate-1',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        now: baseTime + 60 * 60 * 1000 + 1_000,
        transport,
      }),
    ).resolves.toMatchObject({ source: 'pdf' })
  })

  it('returns 503 ai_unavailable when GEMINI_API_KEY is missing', async () => {
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-no-key',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        env: {},
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AgreementExtractError &&
        err.code === 'ai_unavailable' &&
        err.status === 503,
    )
  })

  it('calls Gemini generateContent with inlineData and responseMimeType json and handles HTTP errors as 502', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '```json\n{"extracted":{"addressLine1":"10 Marina Blvd","country":"SG","currency":"SGD","monthlyRent":6000},"flags":[]}\n```',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-fetch-1',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      env: { GEMINI_API_KEY: 'test-gemini-key' },
      fetcher: fetcher as unknown as typeof fetch,
    })

    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_AGREEMENT_MODEL}:generateContent`,
    )
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key')
    const parsedBody = JSON.parse(String(init.body)) as {
      contents: Array<{ parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }>
      generationConfig: { responseMimeType: string }
    }
    expect(parsedBody.generationConfig.responseMimeType).toBe('application/json')
    expect(parsedBody.contents[0].parts[1].inlineData).toEqual({
      mimeType: 'application/pdf',
      data: Buffer.from(PDF_BYTES).toString('base64'),
    })
    expect(result.extracted.addressLine1).toBe('10 Marina Blvd')
    expect(result.extracted.monthlyRent).toBe(6000)

    const failingFetcher = vi.fn().mockResolvedValue(new Response('Upstream error', { status: 500 }))
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-fetch-2',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        env: { GEMINI_API_KEY: 'test-gemini-key' },
        fetcher: failingFetcher as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'extract_failed', status: 502 })
  })

  it('returns 502 extract_failed on malformed JSON or missing extracted object', async () => {
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-json-1',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        transport: makeTransport('not json at all'),
      }),
    ).rejects.toMatchObject({ code: 'extract_failed', status: 502 })

    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-json-2',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        transport: makeTransport('{"extracted": { broken'),
      }),
    ).rejects.toMatchObject({ code: 'extract_failed', status: 502 })

    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-bad-json-3',
        files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
        transport: makeTransport({ flags: [] }),
      }),
    ).rejects.toMatchObject({ code: 'extract_failed', status: 502 })
  })

  it('blocks HEIC ftyp box-size bypasses and accepts valid HEIC declared as image/jpeg or octet-stream', async () => {
    // Crafted MP4 with boxSize = 16 (isom) and "heic" smuggled at byte 16 outside the ftyp box.
    const craftedMp4 = new Uint8Array([
      0x00, 0x00, 0x00, 0x10, // boxSize = 16
      0x66, 0x74, 0x79, 0x70, // ftyp
      0x69, 0x73, 0x6f, 0x6d, // isom
      0x00, 0x00, 0x02, 0x00, // minor_version
      0x68, 0x65, 0x69, 0x63, // "heic" outside boxSize
      0x00, 0x00, 0x00, 0x08,
    ])
    expect(sniffAgreementMimeType(craftedMp4)).toBeNull()
    expect(agreementMagicMatches(craftedMp4, 'image/heic')).toBe(false)

    // Truncated ftyp box where boxSize > bytes.length must fail.
    const truncatedHeic = new Uint8Array([
      0x00, 0x00, 0x00, 0x18,
      0x66, 0x74, 0x79, 0x70,
      0x68, 0x65, 0x69, 0x63,
    ])
    expect(sniffAgreementMimeType(truncatedHeic)).toBeNull()

    // Invalid boxSize < 12 must fail.
    const tinyBoxHeic = new Uint8Array([
      0x00, 0x00, 0x00, 0x08,
      0x66, 0x74, 0x79, 0x70,
      0x68, 0x65, 0x69, 0x63,
    ])
    expect(sniffAgreementMimeType(tinyBoxHeic)).toBeNull()

    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-heic-bypass',
        files: [{ bytes: craftedMp4, mimeType: 'image/heic' }],
        transport: makeTransport({ extracted: {}, flags: [] }),
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })

    // Valid HEIC declared as image/jpeg or application/octet-stream sniffs and sends image/heic.
    const transport = vi.fn<AgreementExtractTransport>().mockResolvedValue(
      JSON.stringify({ extracted: {}, flags: [] }),
    )
    await extractTenancyAgreement({
      stakeholderId: 'agent-heic-ok',
      files: [
        { bytes: HEIC_BYTES, mimeType: 'image/jpeg; charset=binary' },
        { bytes: HEIC_BYTES, mimeType: 'application/octet-stream' },
        { bytes: HEIC_BYTES, mimeType: '' },
      ],
      transport,
    })

    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0][0].files.map((f) => f.mimeType)).toEqual([
      'image/heic',
      'image/heic',
      'image/heic',
    ])

    // Cross-family spoofing (PDF bytes declared as image/jpeg) must be rejected.
    await expect(
      extractTenancyAgreement({
        stakeholderId: 'agent-cross-family',
        files: [{ bytes: PDF_BYTES, mimeType: 'image/jpeg' }],
        transport,
      }),
    ).rejects.toMatchObject({ code: 'invalid_file', status: 400 })
  })

  it('accepts PDFs with leading UTF-8 BOM and ASCII whitespace within the first 1024 bytes', async () => {
    const bomWhitespacePdf = new Uint8Array([
      0xef, 0xbb, 0xbf, // UTF-8 BOM
      0x20, 0x09, 0x0d, 0x0a, // leading whitespace
      ...PDF_BYTES,
    ])
    expect(sniffAgreementMimeType(bomWhitespacePdf)).toBe('application/pdf')

    const transport = vi.fn<AgreementExtractTransport>().mockResolvedValue(
      JSON.stringify({ extracted: { addressLine1: '10 Bayfront Ave' }, flags: [] }),
    )
    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-bom-pdf',
      files: [{ bytes: bomWhitespacePdf, mimeType: 'application/pdf; charset=utf-8' }],
      transport,
    })
    expect(result.source).toBe('pdf')
    expect(transport.mock.calls[0][0].files[0].mimeType).toBe('application/pdf')

    // Polyglot with non-whitespace bytes before %PDF- must be rejected.
    const polyglot = new Uint8Array([
      0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e, // <html>
      ...PDF_BYTES,
    ])
    expect(sniffAgreementMimeType(polyglot)).toBeNull()

    // %PDF- pushed beyond the first 1024 bytes must be rejected.
    const farWhitespacePdf = new Uint8Array(1030)
    farWhitespacePdf.fill(0x20, 0, 1022)
    farWhitespacePdf.set(PDF_BYTES, 1022)
    expect(sniffAgreementMimeType(farWhitespacePdf)).toBeNull()
  })

  it('filters Gemini thought parts, parses fenced JSON, enforces maxOutputTokens and handles block/finish/retry errors', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  { thought: true, text: 'Internal reasoning with { broken json and notes }' },
                  {
                    text: 'Here is the extracted result:\n```json\n{"extracted":{"addressLine1":"20 Collyer Quay","country":"SG","currency":"SGD","monthlyRent":5500},"flags":[]}\n```',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-thought-1',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      env: { GEMINI_API_KEY: 'test-key' },
      fetcher: fetcher as unknown as typeof fetch,
    })

    expect(result.extracted.addressLine1).toBe('20 Collyer Quay')
    expect(result.extracted.monthlyRent).toBe(5500)
    const body = JSON.parse(String((fetcher.mock.calls[0][1] as RequestInit).body)) as {
      generationConfig: { maxOutputTokens: number }
    }
    expect(body.generationConfig.maxOutputTokens).toBe(2048)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // Blocked prompt feedback
      const blockedFetcher = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }), { status: 200 }),
      )
      await expect(
        extractTenancyAgreement({
          stakeholderId: 'agent-thought-2',
          files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
          env: { GEMINI_API_KEY: 'test-key' },
          fetcher: blockedFetcher as unknown as typeof fetch,
        }),
      ).rejects.toMatchObject({ code: 'extract_failed', status: 502 })

      // Truncated MAX_TOKENS finishReason
      const truncatedFetcher = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'MAX_TOKENS',
                content: { parts: [{ text: '{"extracted":{},"flags":[]}' }] },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      await expect(
        extractTenancyAgreement({
          stakeholderId: 'agent-thought-3',
          files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
          env: { GEMINI_API_KEY: 'test-key' },
          fetcher: truncatedFetcher as unknown as typeof fetch,
        }),
      ).rejects.toMatchObject({ code: 'extract_failed', status: 502 })

      // Upstream 429 / 503 returns 503 ai_unavailable
      for (const upstreamStatus of [429, 503]) {
        const busyFetcher = vi.fn().mockResolvedValue(new Response('Busy', { status: upstreamStatus }))
        await expect(
          extractTenancyAgreement({
            stakeholderId: `agent-busy-${upstreamStatus}`,
            files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
            env: { GEMINI_API_KEY: 'test-key' },
            fetcher: busyFetcher as unknown as typeof fetch,
          }),
        ).rejects.toMatchObject({
          code: 'ai_unavailable',
          status: 503,
          message: expect.stringContaining('busy'),
        })
      }
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('normalizes SG and MY postal codes and drops invalid values', async () => {
    const sg = await extractTenancyAgreement({
      stakeholderId: 'agent-postal-sg',
      country: 'SG',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: { country: 'SG', postalCode: 'S(238840)' },
        flags: [],
      }),
    })
    expect(sg.extracted.postalCode).toBe('238840')

    const my = await extractTenancyAgreement({
      stakeholderId: 'agent-postal-my',
      country: 'MY',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: { country: 'MY', postalCode: '50 480' },
        flags: [],
      }),
    })
    expect(my.extracted.postalCode).toBe('50480')

    const garbage = await extractTenancyAgreement({
      stakeholderId: 'agent-postal-bad',
      country: 'SG',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: { country: 'SG', postalCode: 'ABC-99' },
        flags: [],
      }),
    })
    expect(garbage.extracted.postalCode).toBeNull()

    // 5-digit postcode on SG or 6-digit postcode on MY becomes null
    const wrongLength = await extractTenancyAgreement({
      stakeholderId: 'agent-postal-len',
      country: 'SG',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: { country: 'SG', postalCode: '50480' },
        flags: [],
      }),
    })
    expect(wrongLength.extracted.postalCode).toBeNull()
  })

  it('strips control and bidi chars, caps addressLine1 at 160 and unit at 32, and removes duplicate unit from addressLine1', async () => {
    const longAddress = `100 Orchard Road ${'A'.repeat(200)}`
    const longUnit = `#12-34-${'B'.repeat(40)}`

    const capped = await extractTenancyAgreement({
      stakeholderId: 'agent-san-1',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          addressLine1: longAddress,
          unit: longUnit,
          landlordName: 'Tan\u0000 Wei\u202E Ming\n\tJr\u0007',
        },
        flags: [],
      }),
    })
    expect(capped.extracted.addressLine1).toHaveLength(160)
    expect(capped.extracted.unit).toHaveLength(32)
    expect(capped.extracted.landlordName).toBe('Tan Wei Ming Jr')

    const trailingUnit = await extractTenancyAgreement({
      stakeholderId: 'agent-san-2',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          addressLine1: '100 Orchard Road, #12-34',
          unit: '#12-34',
        },
        flags: [],
      }),
    })
    expect(trailingUnit.extracted.addressLine1).toBe('100 Orchard Road')
    expect(trailingUnit.extracted.unit).toBe('#12-34')

    const leadingUnit = await extractTenancyAgreement({
      stakeholderId: 'agent-san-3',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          addressLine1: 'Unit A-15-08, Arcoris Mont Kiara',
          unit: 'A-15-08',
        },
        flags: [],
      }),
    })
    expect(leadingUnit.extracted.addressLine1).toBe('Arcoris Mont Kiara')
    expect(leadingUnit.extracted.unit).toBe('A-15-08')
  })

  it('reconciles currency with effective country so MY agreements never emit SGD or SG cap flags', async () => {
    const myConflict = await extractTenancyAgreement({
      stakeholderId: 'agent-curr-my-1',
      country: 'MY',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'MY',
          currency: 'SGD',
          monthlyRent: 3500,
          minorRepairCap: 400,
        },
        flags: [],
      }),
    })
    expect(myConflict.extracted.currency).toBe('MYR')
    // 400 MYR is within MY threshold (<= 500) and must NOT trigger SG S$ warning.
    expect(myConflict.flags).toEqual([])

    const myHighCapConflict = await extractTenancyAgreement({
      stakeholderId: 'agent-curr-my-2',
      country: 'MY',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'MY',
          currency: 'SGD',
          minorRepairCap: 700,
        },
        flags: [],
      }),
    })
    expect(myHighCapConflict.extracted.currency).toBe('MYR')
    expect(myHighCapConflict.flags).toHaveLength(1)
    expect(myHighCapConflict.flags[0].detail).toContain('RM 700')
    expect(myHighCapConflict.flags[0].detail).not.toContain('S$')

    const sgDefaultCurrency = await extractTenancyAgreement({
      stakeholderId: 'agent-curr-sg-1',
      country: 'SG',
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          country: 'SG',
          currency: null,
          monthlyRent: 4200,
        },
        flags: [],
      }),
    })
    expect(sgDefaultCurrency.extracted.currency).toBe('SGD')
  })

  it('rejects unrealistic ancient, far-future, or >25-year tenancy dates', async () => {
    const now = Date.UTC(2026, 11, 17)
    const result = await extractTenancyAgreement({
      stakeholderId: 'agent-date-bounds-1',
      now,
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          startDate: '1980-01-01',
          endDate: '2096-01-01',
        },
        flags: [],
      }),
    })
    expect(result.extracted.startDate).toBeNull()
    expect(result.extracted.endDate).toBeNull()

    const tooLongTerm = await extractTenancyAgreement({
      stakeholderId: 'agent-date-bounds-2',
      now,
      files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
      transport: makeTransport({
        extracted: {
          startDate: '2020-01-01',
          endDate: '2046-01-01',
        },
        flags: [],
      }),
    })
    expect(tooLongTerm.extracted.startDate).toBe('2020-01-01')
    expect(tooLongTerm.extracted.endDate).toBeNull()
  })

  it('returns a friendly timeout message on TimeoutError or AbortError', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const timeoutError = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
      await expect(
        extractTenancyAgreement({
          stakeholderId: 'agent-timeout-1',
          files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
          transport: vi.fn().mockRejectedValue(timeoutError),
        }),
      ).rejects.toMatchObject({
        code: 'extract_failed',
        status: 502,
        message: 'Reading this agreement timed out. Try uploading fewer pages or enter details manually.',
      })

      const abortError = new DOMException('Aborted', 'AbortError')
      await expect(
        extractTenancyAgreement({
          stakeholderId: 'agent-timeout-2',
          files: [{ bytes: PDF_BYTES, mimeType: 'application/pdf' }],
          transport: vi.fn().mockRejectedValue(abortError),
        }),
      ).rejects.toMatchObject({
        code: 'extract_failed',
        status: 502,
        message: 'Reading this agreement timed out. Try uploading fewer pages or enter details manually.',
      })
    } finally {
      warnSpy.mockRestore()
    }
  })
})
