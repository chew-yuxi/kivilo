import { afterEach, describe, expect, it } from 'vitest'
import { isAuthorizedCronRequest } from './cron-auth'

describe('isAuthorizedCronRequest', () => {
  const original = process.env.CRON_SECRET

  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = original
  })

  it('fails closed when CRON_SECRET is missing or blank', () => {
    delete process.env.CRON_SECRET
    expect(
      isAuthorizedCronRequest(new Request('https://example.com', { headers: { authorization: 'Bearer test' } })),
    ).toBe(false)

    process.env.CRON_SECRET = '   '
    expect(
      isAuthorizedCronRequest(new Request('https://example.com', { headers: { authorization: 'Bearer ' } })),
    ).toBe(false)
  })

  it('verifies matching trimmed secret with constant-time comparison', () => {
    process.env.CRON_SECRET = '  super-secret-token  '
    expect(
      isAuthorizedCronRequest(
        new Request('https://example.com', { headers: { authorization: 'Bearer super-secret-token' } }),
      ),
    ).toBe(true)
    expect(
      isAuthorizedCronRequest(
        new Request('https://example.com', { headers: { authorization: 'Bearer wrong-token' } }),
      ),
    ).toBe(false)
  })
})
