import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({
  currentStakeholder: vi.fn().mockResolvedValue({ id: 'synthetic-agent' }),
}))

const { recordServerError, afterResponse } = vi.hoisted(() => ({
  recordServerError: vi.fn(async () => {}),
  afterResponse: [] as (() => unknown)[],
}))
vi.mock('@/lib/errors', () => ({ recordServerError }))
vi.mock('next/server', () => ({ after: (task: () => unknown) => afterResponse.push(task) }))

import { authed } from './route'

describe('API error mapping', () => {
  it('keeps an inaccessible inspection indistinguishable from a missing one', async () => {
    const route = authed(async () => { throw new Error('Inspection not found') })
    const response = await route(new Request('https://kivilo.example/api/v1/synthetic'), {
      params: Promise.resolve({}),
    })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
  })

  it('answers an unexpected failure with the JSON 500 and records it after the response', async () => {
    const failure = new TypeError('cannot read properties of undefined')
    const route = authed(async () => { throw failure })
    const response = await route(new Request('https://kivilo.example/api/v1/synthetic?x=1', {
      headers: { 'user-agent': 'Kivilo test' },
    }), { params: Promise.resolve({}) })

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'server_error' })
    expect(recordServerError).not.toHaveBeenCalled()

    await afterResponse.pop()!()
    expect(recordServerError).toHaveBeenCalledExactlyOnceWith(failure, {
      context: 'api',
      path: '/api/v1/synthetic',
      userAgent: 'Kivilo test',
      stakeholderId: 'synthetic-agent',
    })
  })

  it('includes curated human-readable messages on conflict and state refusals', async () => {
    const route = authed(async () => {
      throw new Error('Save your agency name before sending this report.')
    })
    const response = await route(new Request('https://kivilo.example/api/v1/synthetic'), {
      params: Promise.resolve({}),
    })

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({
      error: 'invalid_state',
      message: 'Save your agency name before sending this report.',
    })
  })

  it('answers the billing provider switch refusal as a 409, not a 500', async () => {
    const message = 'Manage your existing subscription before changing billing providers'
    const route = authed(async () => { throw new Error(message) })
    const response = await route(new Request('https://kivilo.example/api/v1/synthetic'), {
      params: Promise.resolve({}),
    })

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'invalid_state', message })
  })

  it('maps previously unmapped validation and AI copy errors to verbose 4xx/5xx responses instead of 500', async () => {
    const validation = authed(async () => {
      throw new Error('The tenancy must end after it starts')
    })
    const validationRes = await validation(new Request('https://kivilo.example/api/v1/synthetic'), {
      params: Promise.resolve({}),
    })
    expect(validationRes.status).toBe(400)
    expect(await validationRes.json()).toEqual({
      error: 'invalid_request',
      message: 'The tenancy must end after it starts',
    })

    const aiCopy = authed(async () => {
      throw new Error('Gemini returned HTTP 503')
    })
    const aiCopyRes = await aiCopy(new Request('https://kivilo.example/api/v1/synthetic'), {
      params: Promise.resolve({}),
    })
    expect(aiCopyRes.status).toBe(502)
    expect(await aiCopyRes.json()).toEqual({
      error: 'listing_copy_failed',
      message: 'Could not generate listing copy right now. Please try again in a moment.',
    })

    const copyLimitMsg =
      'Daily limit reached (3 free listing descriptions per day). Resets tomorrow, or upgrade to Pro for unlimited listing copy.'
    const copyLimited = authed(async () => {
      throw new Error(copyLimitMsg)
    })
    const copyLimitedRes = await copyLimited(new Request('https://kivilo.example/api/v1/synthetic'), {
      params: Promise.resolve({}),
    })
    expect(copyLimitedRes.status).toBe(429)
    expect(await copyLimitedRes.json()).toEqual({
      error: 'rate_limited',
      message: copyLimitMsg,
    })
  })
})
