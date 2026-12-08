import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  otpCodes: [] as Array<{
    id: string
    email: string
    codeHash: string
    attempts: number
    expiresAt: Date
    consumedAt: Date | null
    createdAt: Date
  }>,
  authUsers: [] as Array<{
    id: string
    email: string
    emailConfirmedAt: Date | null
    passwordHash: string | null
    reviewerTrack: string | null
    createdAt: Date
    updatedAt: Date
  }>,
  sessions: [] as Array<{
    id: string
    authUserId: string
    refreshTokenHash: string
    entryPoint: string
    expiresAt: Date
    revokedAt: Date | null
    lastUsedAt: Date
    createdAt: Date
  }>,
  stakeholders: [] as Array<{
    id: string
    email: string | null
    authUserId: string | null
    locale: string | null
  }>,
  deletionRequests: [] as Array<{
    id: string
    stakeholderId: string
    status: string
  }>,
}))

vi.mock('@/lib/db', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockDb: any = {
    $executeRaw: vi.fn(async () => 0),
    $transaction: async <T>(fn: (tx: typeof mockDb) => Promise<T>) => fn(mockDb),
    stakeholder: {
      findUnique: vi.fn(async ({ where }: { where: { email?: string; authUserId?: string } }) => {
        return state.stakeholders.find((s) =>
          (where.email !== undefined && s.email === where.email) ||
          (where.authUserId !== undefined && s.authUserId === where.authUserId),
        ) ?? null
      }),
    },
    accountDeletionRequest: {
      findFirst: vi.fn(async ({ where }: { where: { stakeholderId: string; status?: { in: string[] } } }) => {
        return state.deletionRequests.find((r) =>
          r.stakeholderId === where.stakeholderId &&
          (!where.status || where.status.in.includes(r.status)),
        ) ?? null
      }),
    },
    authOtpCode: {
      findMany: vi.fn(async ({ where }: { where: { email: string; createdAt?: { gte: Date } } }) => {
        return state.otpCodes
          .filter((row) => row.email === where.email && (!where.createdAt || row.createdAt >= where.createdAt.gte))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      }),
      findFirst: vi.fn(async ({ where }: { where: { email: string; consumedAt: null; expiresAt: { gt: Date } } }) => {
        return state.otpCodes
          .filter((row) => row.email === where.email && row.consumedAt === null && row.expiresAt > where.expiresAt.gt)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
      }),
      create: vi.fn(async ({ data }: { data: { email: string; codeHash: string; attempts: number; expiresAt: Date } }) => {
        const row = {
          id: `otp_${state.otpCodes.length + 1}`,
          consumedAt: null,
          createdAt: new Date(),
          ...data,
        }
        state.otpCodes.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.otpCodes.find((r) => r.id === where.id)!
        Object.assign(row, data)
        return row
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const idx = state.otpCodes.findIndex((r) => r.id === where.id)
        if (idx >= 0) state.otpCodes.splice(idx, 1)
        return null
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { email: string; consumedAt: null }; data: Record<string, unknown> }) => {
        let count = 0
        for (const row of state.otpCodes) {
          if (row.email === where.email && row.consumedAt === null) {
            Object.assign(row, data)
            count += 1
          }
        }
        return { count }
      }),
    },
    authUser: {
      findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        return state.authUsers.find((u) =>
          (where.email !== undefined && u.email === where.email) ||
          (where.id !== undefined && u.id === where.id),
        ) ?? null
      }),
      create: vi.fn(async ({ data }: { data: { id: string; email: string; emailConfirmedAt?: Date | null; passwordHash?: string | null; reviewerTrack?: string | null } }) => {
        const row = {
          emailConfirmedAt: null,
          passwordHash: null,
          reviewerTrack: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        }
        state.authUsers.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = state.authUsers.find((u) => u.id === where.id)!
        Object.assign(row, data)
        return row
      }),
    },
    authSession: {
      create: vi.fn(async ({ data }: { data: { authUserId: string; refreshTokenHash: string; entryPoint: string; expiresAt: Date; lastUsedAt: Date } }) => {
        const row = {
          id: `sess_${state.sessions.length + 1}`,
          revokedAt: null,
          createdAt: new Date(),
          ...data,
        }
        state.sessions.push(row)
        return row
      }),
      findUnique: vi.fn(async ({ where }: { where: { refreshTokenHash: string } }) => {
        const row = state.sessions.find((s) => s.refreshTokenHash === where.refreshTokenHash)
        if (!row) return null
        const user = state.authUsers.find((u) => u.id === row.authUserId)!
        return { ...row, user }
      }),
      findFirst: vi.fn(async ({ where }: { where: { id?: string; authUserId?: string; refreshTokenHash?: string; revokedAt: null; expiresAt: { gt: Date } } }) => {
        const row = state.sessions.find((s) =>
          (where.id === undefined || s.id === where.id) &&
          (where.authUserId === undefined || s.authUserId === where.authUserId) &&
          (where.refreshTokenHash === undefined || s.refreshTokenHash === where.refreshTokenHash) &&
          s.revokedAt === null &&
          s.expiresAt > where.expiresAt.gt,
        )
        if (!row) return null
        const user = state.authUsers.find((u) => u.id === row.authUserId)!
        return { ...row, user }
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id?: string; refreshTokenHash?: string; revokedAt?: null }; data: Record<string, unknown> }) => {
        let count = 0
        for (const s of state.sessions) {
          if (
            (where.id === undefined || s.id === where.id) &&
            (where.refreshTokenHash === undefined || s.refreshTokenHash === where.refreshTokenHash) &&
            (where.revokedAt !== null || s.revokedAt === null)
          ) {
            Object.assign(s, data)
            count += 1
          }
        }
        return { count }
      }),
    },
  }
  return { db: mockDb }
})

import { hashPassword, verifyPassword } from '@/lib/auth-password'
import {
  refreshAuthSession,
  refreshWebAccessToken,
  requestEmailOtp,
  revokeSession,
  signInWithPassword,
  verifyActiveSession,
  verifyEmailOtp,
} from '@/lib/auth-sessions'
import { signAccessToken, verifyAccessToken } from '@/lib/auth-token'

describe('self-hosted auth tokens, passwords and sessions', () => {
  beforeEach(() => {
    state.otpCodes = []
    state.authUsers = []
    state.sessions = []
    state.stakeholders = []
    state.deletionRequests = []
  })

  it('signs and verifies HS256 JWTs and rejects tampering or expiry', async () => {
    const now = 1_700_000_000
    const { token } = await signAccessToken(
      { sub: 'user-1', sid: 'sess-1', email: 'agent@kivilo.test' },
      3600,
      now,
    )
    expect(await verifyAccessToken(token, now + 100)).toMatchObject({
      sub: 'user-1',
      sid: 'sess-1',
      email: 'agent@kivilo.test',
    })
    expect(await verifyAccessToken(token, now + 3601)).toBeNull()
    expect(await verifyAccessToken(`${token}tampered`, now + 10)).toBeNull()
  })

  it('hashes passwords with scrypt and verifies with timing-safe equality', () => {
    const hashed = hashPassword('ReviewPass-2026!')
    expect(hashed.startsWith('scrypt$')).toBe(true)
    expect(verifyPassword('ReviewPass-2026!', hashed)).toBe(true)
    expect(verifyPassword('wrong-password', hashed)).toBe(false)
    // Malformed non-hex / short digests must never collapse to 0-byte timingSafeEqual.
    expect(verifyPassword('anything', 'scrypt$somesalt$zzzz')).toBe(false)
    expect(verifyPassword('anything', 'scrypt$somesalt$abcd')).toBe(false)
  })

  it('invalidates older unconsumed OTPs on resend and blocks accounts in deletion', async () => {
    state.stakeholders.push({
      id: 'st_otp',
      email: 'otp@kivilo.test',
      authUserId: null,
      locale: 'en',
    })
    const codes: string[] = []
    const sendMail = vi.fn(async (_to: string, code: string) => {
      codes.push(code)
    })

    const t0 = new Date('2026-12-01T00:00:00Z')
    await requestEmailOtp('otp@kivilo.test', { sendMail, now: t0 })
    const t1 = new Date('2026-12-01T00:02:00Z')
    await requestEmailOtp('otp@kivilo.test', { sendMail, now: t1 })

    const wrong = codes[1] === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) {
      await expect(verifyEmailOtp('otp@kivilo.test', wrong, 'WEB', t1)).rejects.toMatchObject({
        code: 'invalid_code',
      })
    }
    // 6th attempt using first OTP must still fail (cannot fall back).
    await expect(verifyEmailOtp('otp@kivilo.test', codes[0], 'WEB', t1)).rejects.toMatchObject({
      code: 'invalid_code',
    })

    // Deleting account refuses new OTP requests and logins.
    state.deletionRequests.push({ id: 'del_1', stakeholderId: 'st_otp', status: 'PROCESSING' })
    await expect(
      requestEmailOtp('otp@kivilo.test', { sendMail, now: new Date('2026-12-01T01:00:00Z') }),
    ).rejects.toMatchObject({ code: 'account_deleted', status: 403 })
  })

  it('sends 6-digit OTP, enforces cooldown & 5-attempt lockout, and preserves Stakeholder.authUserId', async () => {
    const legacyUuid = '11111111-2222-4333-8444-555555555555'
    state.stakeholders.push({
      id: 'st_legacy',
      email: 'legacy@kivilo.test',
      authUserId: legacyUuid,
      locale: 'en',
    })

    let sentCode = ''
    const sendMail = vi.fn(async (_to: string, code: string) => {
      sentCode = code
    })

    await requestEmailOtp('LEGACY@kivilo.test', { sendMail })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sentCode).toMatch(/^\d{6}$/)

    await expect(requestEmailOtp('legacy@kivilo.test', { sendMail })).rejects.toMatchObject({
      status: 429,
      code: 'rate_limited',
    })

    // Wrong attempts lock out on the 5th failure.
    const wrongCode = sentCode === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) {
      await expect(verifyEmailOtp('legacy@kivilo.test', wrongCode)).rejects.toMatchObject({
        code: 'invalid_code',
      })
    }
    await expect(verifyEmailOtp('legacy@kivilo.test', wrongCode)).rejects.toMatchObject({
      code: 'invalid_code',
    })
    await expect(verifyEmailOtp('legacy@kivilo.test', sentCode)).rejects.toMatchObject({
      code: 'invalid_code',
    })

    // Fresh OTP verifies and reuses legacyUuid!
    await requestEmailOtp('legacy@kivilo.test', {
      sendMail,
      now: new Date(Date.now() + 120_000),
    })
    const session = await verifyEmailOtp('legacy@kivilo.test', sentCode, 'NATIVE')
    expect(session.user.id).toBe(legacyUuid)
    expect(session.accessToken.length).toBeGreaterThan(20)
    expect(session.refreshToken.length).toBeGreaterThan(20)

    const verified = await verifyActiveSession(session.accessToken)
    expect(verified?.id).toBe(legacyUuid)
  })

  it('signs in reviewer with password, rotates refresh tokens, and revokes on logout', async () => {
    const reviewerId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    state.authUsers.push({
      id: reviewerId,
      email: 'apple-review@kivilo.test',
      emailConfirmedAt: new Date('2026-10-01T00:00:00Z'),
      passwordHash: hashPassword('StrongReviewerSecret123!'),
      reviewerTrack: 'apple',
      createdAt: new Date('2026-10-01T00:00:00Z'),
      updatedAt: new Date('2026-10-01T00:00:00Z'),
    })

    await expect(
      signInWithPassword('apple-review@kivilo.test', 'bad-secret'),
    ).rejects.toMatchObject({ status: 401 })

    const s1 = await signInWithPassword('apple-review@kivilo.test', 'StrongReviewerSecret123!')
    expect(s1.user.reviewerTrack).toBe('apple')
    const verified = await verifyActiveSession(s1.accessToken)
    expect(verified?.app_metadata).toEqual({ kiviloReviewerTrack: 'apple' })

    const s2 = await refreshAuthSession(s1.refreshToken)
    expect(s2.refreshToken).not.toBe(s1.refreshToken)
    await expect(refreshAuthSession(s1.refreshToken)).rejects.toMatchObject({ status: 401 })

    // Concurrent browser proxy refreshes keep the active refresh token valid.
    const [webA, webB] = await Promise.all([
      refreshWebAccessToken(s2.refreshToken),
      refreshWebAccessToken(s2.refreshToken),
    ])
    expect(webA.refreshToken).toBe(s2.refreshToken)
    expect(webB.refreshToken).toBe(s2.refreshToken)
    expect(await verifyActiveSession(webA.accessToken)).toMatchObject({ id: reviewerId })
    expect(await verifyActiveSession(webB.accessToken)).toMatchObject({ id: reviewerId })

    await revokeSession({ accessToken: s2.accessToken, refreshToken: s2.refreshToken })
    expect(await verifyActiveSession(s2.accessToken)).toBeNull()
    await expect(refreshAuthSession(s2.refreshToken)).rejects.toMatchObject({ status: 401 })
    await expect(refreshWebAccessToken(s2.refreshToken)).rejects.toMatchObject({ status: 401 })
  })
})
