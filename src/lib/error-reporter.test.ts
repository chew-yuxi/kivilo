import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockEmailSend = vi.hoisted(() => vi.fn())

vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = { send: mockEmailSend }
  },
}))

import { flushErrorReports, reportError, setErrorReporterOwner } from './error-reporter'
import { sendErrorAlert } from './email'

describe('error-reporter browser queue', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('window', {})
    vi.stubGlobal('location', { pathname: '/properties/p1' })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
    })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    setErrorReporterOwner(null)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('recovers from corrupt or throwing localStorage without crashing the UI boundary', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => '{bad json',
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })
    expect(() => reportError(new Error('Boom'), 'boundary')).not.toThrow()
  })

  it('isolates queued error reports per owner and redacts emails, JWTs, and query tokens', async () => {
    setErrorReporterOwner('owner-a')
    reportError(
      new Error('Failed https://x.supabase.co/obj?token=secret123 for a@b.com eyJhbGci.eyJzdWIifQ.sig'),
      'window',
    )
    const raw = store.get('kivilo:error-reports:owner-a') ?? ''
    expect(raw).not.toContain('secret123')
    expect(raw).not.toContain('a@b.com')
    expect(raw).not.toContain('eyJhbGci')

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    setErrorReporterOwner('owner-b')
    await flushErrorReports()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('sendErrorAlert subject sanitization', () => {
  const originalKey = process.env.RESEND_API_KEY
  const originalFrom = process.env.RESEND_FROM_EMAIL

  afterEach(() => {
    if (originalKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalKey
    if (originalFrom === undefined) delete process.env.RESEND_FROM_EMAIL
    else process.env.RESEND_FROM_EMAIL = originalFrom
    mockEmailSend.mockReset()
  })

  it('strips CR/LF from client error names before building the Resend subject', async () => {
    process.env.RESEND_API_KEY = 're_test'
    process.env.RESEND_FROM_EMAIL = 'noreply@kivilo.app'
    mockEmailSend.mockResolvedValue({ data: { id: '1' }, error: null })

    await sendErrorAlert('ops@kivilo.app', [
      {
        count: 1,
        latest: {
          id: 'err-1',
          source: 'WEB',
          context: 'window',
          name: 'Injected\r\nBcc: evil@example.com',
          message: 'Oops',
          stack: null,
          digest: null,
          path: '/properties',
          release: null,
          userAgent: null,
          fingerprint: 'abc',
          stakeholderId: null,
          occurredAt: new Date('2026-12-07T00:00:00Z'),
          createdAt: new Date('2026-12-07T00:00:00Z'),
          notifiedAt: null,
        },
      },
    ])

    expect(mockEmailSend).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'New Kivilo error: Injected Bcc: evil@example.com',
      }),
    )
  })
})
