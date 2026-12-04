import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mockGetUser = vi.hoisted(() => vi.fn())

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}))

import { config, proxy } from '@/proxy'

describe('proxy auth redirect', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:56321'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    vi.clearAllMocks()
  })

  it('matches /admin/:path* and preserves ?case= across login redirect on /admin/support', async () => {
    expect(config.matcher).toContain('/admin/:path*')
    mockGetUser.mockResolvedValue({ data: { user: null } })

    const req = new NextRequest('https://my.kivilo.app/admin/support?case=case_abc123&extra=drop')
    const res = await proxy(req)
    expect(res.status).toBe(307)
    const location = new URL(res.headers.get('location')!)
    expect(location.pathname).toBe('/login')
    expect(location.searchParams.get('next')).toBe('/admin/support?case=case_abc123')
  })
})
