import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mockRefresh = vi.hoisted(() => vi.fn())

vi.mock('@/lib/auth-sessions', () => ({
  refreshWebAccessToken: mockRefresh,
  setAuthCookies: (
    response: { cookies: { set: (name: string, val: string) => void } },
    tokens: { accessToken: string; refreshToken: string },
  ) => {
    response.cookies.set('kivilo_access', tokens.accessToken)
    response.cookies.set('kivilo_refresh', tokens.refreshToken)
  },
  clearAuthCookies: (response: { cookies: { set: (name: string, val: string) => void } }) => {
    response.cookies.set('kivilo_access', '')
    response.cookies.set('kivilo_refresh', '')
  },
}))

import { config, proxy } from '@/proxy'
import { ACCESS_COOKIE, REFRESH_COOKIE, signAccessToken } from '@/lib/auth-token'

describe('proxy auth redirect', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('matches /admin/:path* and preserves ?case= across login redirect on /admin/support', async () => {
    expect(config.matcher).toContain('/admin/:path*')
    expect(config.matcher).toContain('/account/:path*')

    const req = new NextRequest('https://my.kivilo.app/admin/support?case=case_abc123&extra=drop')
    const res = await proxy(req)
    expect(res.status).toBe(307)
    const location = new URL(res.headers.get('location')!)
    expect(location.pathname).toBe('/login')
    expect(location.searchParams.get('next')).toBe('/admin/support?case=case_abc123')
  })

  it('matches /account/profile in config.matcher and redirects with next', async () => {
    const req = new NextRequest('https://my.kivilo.app/account/profile')
    const res = await proxy(req)
    expect(res.status).toBe(307)
    const location = new URL(res.headers.get('location')!)
    expect(location.pathname).toBe('/login')
    expect(location.searchParams.get('next')).toBe('/account/profile')
  })

  it('allows requests with a valid signed access cookie without touching the DB', async () => {
    const { token } = await signAccessToken({
      sub: 'user-1',
      sid: 'sess-1',
      email: 'agent@kivilo.test',
    })
    const req = new NextRequest('https://my.kivilo.app/properties', {
      headers: { cookie: `${ACCESS_COOKIE}=${token}` },
    })
    const res = await proxy(req)
    expect(res.status).toBe(200)
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('rotates cookies via refreshAuthSession when access cookie is missing or expired', async () => {
    mockRefresh.mockResolvedValue({
      accessToken: 'new-access-jwt',
      refreshToken: 'new-refresh-token',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'user-1', email: 'agent@kivilo.test', emailConfirmedAt: null, reviewerTrack: null },
    })
    const req = new NextRequest('https://my.kivilo.app/properties', {
      headers: { cookie: `${REFRESH_COOKIE}=old-refresh-token` },
    })
    const res = await proxy(req)
    expect(res.status).toBe(200)
    expect(mockRefresh).toHaveBeenCalledWith('old-refresh-token')
    expect(res.cookies.get(ACCESS_COOKIE)?.value).toBe('new-access-jwt')
    expect(res.cookies.get(REFRESH_COOKIE)?.value).toBe('new-refresh-token')
  })
})
