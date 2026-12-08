import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import type { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import type { VerifiedAuthUser } from '@/lib/acquisition'
import { sendSignInCode } from '@/lib/email'
import { messages } from '@/lib/i18n'
import { verifyPassword } from '@/lib/auth-password'
import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  REFRESH_COOKIE,
  REFRESH_TTL_SECONDS,
  signAccessToken,
  verifyAccessToken,
} from '@/lib/auth-token'

const OTP_EXPIRY_MS = 15 * 60_000
const OTP_HOURLY_LIMIT = 8
const OTP_MAX_ATTEMPTS = 5
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Constant valid scrypt hash used to equalize password-verify timing on missing/OTP accounts.
const DUMMY_PASSWORD_HASH =
  'scrypt$00000000000000000000000000000000$' + '0'.repeat(128)

export class AuthError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'AuthError'
    this.code = code
    this.status = status
  }
}

export type SessionResult = {
  accessToken: string
  refreshToken: string
  expiresAt: number
  user: {
    id: string
    email: string
    emailConfirmedAt: string | null
    reviewerTrack: string | null
  }
}

function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase()
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new AuthError('invalid_email', 'Enter a valid email address.', 400)
  }
  return email
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function otpCooldownMs(): number {
  const override = Number(process.env.AUTH_OTP_COOLDOWN_MS)
  if (Number.isFinite(override) && override >= 0) return override
  return 60_000
}

function toVerifiedUser(user: {
  id: string
  email: string
  emailConfirmedAt: Date | null
  reviewerTrack: string | null
}): VerifiedAuthUser {
  return {
    id: user.id,
    email: user.email,
    email_confirmed_at: user.emailConfirmedAt?.toISOString() ?? null,
    app_metadata: user.reviewerTrack ? { kiviloReviewerTrack: user.reviewerTrack } : {},
  }
}

async function assertEmailNotDeleting(
  tx: {
    stakeholder: { findUnique: typeof db.stakeholder.findUnique }
    accountDeletionRequest?: { findFirst: typeof db.accountDeletionRequest.findFirst }
  },
  email: string,
): Promise<{ locale: string | null } | null> {
  const person = await tx.stakeholder.findUnique({
    where: { email },
    select: { id: true, locale: true },
  })
  if (person && tx.accountDeletionRequest) {
    const blocked = await tx.accountDeletionRequest.findFirst({
      where: {
        stakeholderId: person.id,
        status: { in: ['PROCESSING', 'COMPLETED'] },
      },
      select: { id: true },
    })
    if (blocked) {
      throw new AuthError(
        'account_deleted',
        'This account is scheduled for deletion and cannot sign in.',
        403,
      )
    }
  }
  return person ? { locale: person.locale } : null
}

export async function requestEmailOtp(
  rawEmail: string,
  options?: { sendMail?: typeof sendSignInCode; now?: Date },
): Promise<{ ok: true }> {
  const email = normalizeEmail(rawEmail)
  const now = options?.now ?? new Date()
  const cooldownMs = otpCooldownMs()
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
  const codeHash = sha256Hex(`${email}:${code}`)

  const { otpId, locale } = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`auth-otp:${email}`}))`
    const person = await assertEmailNotDeleting(tx, email)

    const recent = await tx.authOtpCode.findMany({
      where: {
        email,
        createdAt: { gte: new Date(now.getTime() - 3_600_000) },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    })

    if (recent[0] && now.getTime() - recent[0].createdAt.getTime() < cooldownMs) {
      throw new AuthError('rate_limited', 'Please wait a moment before requesting another code.', 429)
    }
    if (recent.length >= OTP_HOURLY_LIMIT) {
      throw new AuthError('rate_limited', 'Too many code requests. Try again in an hour.', 429)
    }

    // Consume any older unconsumed codes for this email so OTP lockouts cannot fall back.
    await tx.authOtpCode.updateMany({
      where: { email, consumedAt: null },
      data: { consumedAt: now },
    })

    const created = await tx.authOtpCode.create({
      data: {
        email,
        codeHash,
        attempts: 0,
        createdAt: now,
        expiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
      },
    })
    return { otpId: created.id, locale: person?.locale ?? null }
  })

  const sendMail = options?.sendMail ?? sendSignInCode
  try {
    await sendMail(email, code, messages(locale))
  } catch (error) {
    // Do not strand a 60s cooldown row if outbound mail transport failed.
    await db.authOtpCode.delete({ where: { id: otpId } }).catch(() => {})
    throw error
  }
  return { ok: true }
}

export async function issueSessionForUser(
  authUser: {
    id: string
    email: string
    emailConfirmedAt: Date | null
    reviewerTrack: string | null
  },
  entryPoint: 'WEB' | 'NATIVE' = 'WEB',
  now = new Date(),
): Promise<SessionResult> {
  const refreshToken = randomBytes(32).toString('base64url')
  const session = await db.authSession.create({
    data: {
      authUserId: authUser.id,
      refreshTokenHash: sha256Hex(refreshToken),
      entryPoint,
      expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
      lastUsedAt: now,
    },
  })

  const { token: accessToken, expiresAt } = await signAccessToken(
    { sub: authUser.id, sid: session.id, email: authUser.email },
    ACCESS_TTL_SECONDS,
    Math.floor(now.getTime() / 1000),
  )

  return {
    accessToken,
    refreshToken,
    expiresAt,
    user: {
      id: authUser.id,
      email: authUser.email,
      emailConfirmedAt: authUser.emailConfirmedAt?.toISOString() ?? null,
      reviewerTrack: authUser.reviewerTrack,
    },
  }
}

export async function verifyEmailOtp(
  rawEmail: string,
  rawCode: string,
  entryPoint: 'WEB' | 'NATIVE' = 'WEB',
  now = new Date(),
): Promise<SessionResult> {
  const email = normalizeEmail(rawEmail)
  const code = rawCode.trim()
  if (!/^\d{6}$/.test(code)) {
    throw new AuthError('invalid_code', 'Invalid or expired sign-in code.', 400)
  }

  const candidateHash = Buffer.from(sha256Hex(`${email}:${code}`), 'hex')

  const authUser = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`auth-otp:${email}`}))`
    await assertEmailNotDeleting(tx, email)

    const latest = await tx.authOtpCode.findFirst({
      where: { email, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    })

    if (!latest || latest.attempts >= OTP_MAX_ATTEMPTS) {
      throw new AuthError('invalid_code', 'Invalid or expired sign-in code.', 400)
    }

    const storedHash = Buffer.from(latest.codeHash, 'hex')
    const matches =
      storedHash.length === candidateHash.length &&
      timingSafeEqual(storedHash, candidateHash)

    if (!matches) {
      const nextAttempts = latest.attempts + 1
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        await tx.authOtpCode.update({
          where: { id: latest.id },
          data: { attempts: nextAttempts, consumedAt: now },
        })
        await tx.authOtpCode.updateMany({
          where: { email, consumedAt: null },
          data: { consumedAt: now },
        })
      } else {
        await tx.authOtpCode.update({
          where: { id: latest.id },
          data: { attempts: nextAttempts },
        })
      }
      throw new AuthError('invalid_code', 'Invalid or expired sign-in code.', 400)
    }

    await tx.authOtpCode.updateMany({
      where: { email, consumedAt: null },
      data: { consumedAt: now },
    })

    const existing = await tx.authUser.findUnique({ where: { email } })
    if (existing) {
      if (existing.emailConfirmedAt) return existing
      return tx.authUser.update({
        where: { id: existing.id },
        data: { emailConfirmedAt: now },
      })
    }

    // Preserve pre-existing Stakeholder.authUserId UUID so local Flutter capture queues
    // and product telemetry remain bound to the same ownerId across cutover.
    const priorStakeholder = await tx.stakeholder.findUnique({
      where: { email },
      select: { authUserId: true },
    })

    return tx.authUser.create({
      data: {
        id: priorStakeholder?.authUserId ?? randomUUID(),
        email,
        emailConfirmedAt: now,
      },
    })
  })

  return issueSessionForUser(authUser, entryPoint, now)
}

export async function signInWithPassword(
  rawEmail: string,
  password: string,
  entryPoint: 'WEB' | 'NATIVE' = 'NATIVE',
  now = new Date(),
): Promise<SessionResult> {
  const email = normalizeEmail(rawEmail)
  const user = await db.authUser.findUnique({ where: { email } })
  const passwordValid = user?.passwordHash
    ? verifyPassword(password, user.passwordHash)
    : (verifyPassword(password, DUMMY_PASSWORD_HASH), false)
  if (!user || !user.passwordHash || !passwordValid) {
    throw new AuthError('invalid_credentials', 'Invalid email or password.', 401)
  }
  await assertEmailNotDeleting(db, email)
  const confirmed = user.emailConfirmedAt
    ? user
    : await db.authUser.update({
        where: { id: user.id },
        data: { emailConfirmedAt: now },
      })
  return issueSessionForUser(confirmed, entryPoint, now)
}

export async function refreshAuthSession(
  rawRefreshToken: string,
  now = new Date(),
): Promise<SessionResult> {
  const trimmed = rawRefreshToken.trim()
  if (!trimmed) {
    throw new AuthError('invalid_session', 'Session expired. Please sign in again.', 401)
  }

  const tokenHash = sha256Hex(trimmed)
  const rotated = await db.$transaction(async (tx) => {
    const existing = await tx.authSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    })
    if (!existing || existing.revokedAt !== null || existing.expiresAt <= now) {
      throw new AuthError('invalid_session', 'Session expired. Please sign in again.', 401)
    }

    const nextRefreshToken = randomBytes(32).toString('base64url')
    const updated = await tx.authSession.updateMany({
      where: { id: existing.id, refreshTokenHash: tokenHash, revokedAt: null },
      data: {
        refreshTokenHash: sha256Hex(nextRefreshToken),
        expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
        lastUsedAt: now,
      },
    })
    if (updated.count === 0) {
      throw new AuthError('invalid_session', 'Session expired. Please sign in again.', 401)
    }

    return { session: existing, nextRefreshToken }
  })

  const { token: accessToken, expiresAt } = await signAccessToken(
    {
      sub: rotated.session.user.id,
      sid: rotated.session.id,
      email: rotated.session.user.email,
    },
    ACCESS_TTL_SECONDS,
    Math.floor(now.getTime() / 1000),
  )

  return {
    accessToken,
    refreshToken: rotated.nextRefreshToken,
    expiresAt,
    user: {
      id: rotated.session.user.id,
      email: rotated.session.user.email,
      emailConfirmedAt: rotated.session.user.emailConfirmedAt?.toISOString() ?? null,
      reviewerTrack: rotated.session.user.reviewerTrack,
    },
  }
}

/// Refreshes a short-lived browser access cookie from a valid refresh cookie without
/// rotating `refreshTokenHash`, so parallel page/asset requests after 1h do not race
/// each other and log the user out.
export async function refreshWebAccessToken(
  rawRefreshToken: string,
  now = new Date(),
): Promise<SessionResult> {
  const trimmed = rawRefreshToken.trim()
  if (!trimmed) {
    throw new AuthError('invalid_session', 'Session expired. Please sign in again.', 401)
  }

  const tokenHash = sha256Hex(trimmed)
  const existing = await db.authSession.findUnique({
    where: { refreshTokenHash: tokenHash },
    include: { user: true },
  })
  if (!existing || existing.revokedAt !== null || existing.expiresAt <= now) {
    throw new AuthError('invalid_session', 'Session expired. Please sign in again.', 401)
  }

  const updated = await db.authSession.updateMany({
    where: {
      id: existing.id,
      refreshTokenHash: tokenHash,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
      lastUsedAt: now,
    },
  })
  if (updated.count === 0) {
    throw new AuthError('invalid_session', 'Session expired. Please sign in again.', 401)
  }

  const { token: accessToken, expiresAt } = await signAccessToken(
    {
      sub: existing.user.id,
      sid: existing.id,
      email: existing.user.email,
    },
    ACCESS_TTL_SECONDS,
    Math.floor(now.getTime() / 1000),
  )

  return {
    accessToken,
    refreshToken: trimmed,
    expiresAt,
    user: {
      id: existing.user.id,
      email: existing.user.email,
      emailConfirmedAt: existing.user.emailConfirmedAt?.toISOString() ?? null,
      reviewerTrack: existing.user.reviewerTrack,
    },
  }
}

export async function verifyActiveSession(
  accessToken: string,
  now = new Date(),
): Promise<VerifiedAuthUser | null> {
  const payload = await verifyAccessToken(accessToken, Math.floor(now.getTime() / 1000))
  if (!payload) return null

  const session = await db.authSession.findFirst({
    where: {
      id: payload.sid,
      authUserId: payload.sub,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    select: {
      user: {
        select: {
          id: true,
          email: true,
          emailConfirmedAt: true,
          reviewerTrack: true,
        },
      },
    },
  })
  if (!session) return null
  return toVerifiedUser(session.user)
}

export async function verifyRefreshSessionReadOnly(
  rawRefreshToken: string,
  now = new Date(),
): Promise<VerifiedAuthUser | null> {
  const trimmed = rawRefreshToken.trim()
  if (!trimmed) return null
  const session = await db.authSession.findFirst({
    where: {
      refreshTokenHash: sha256Hex(trimmed),
      revokedAt: null,
      expiresAt: { gt: now },
    },
    select: {
      user: {
        select: {
          id: true,
          email: true,
          emailConfirmedAt: true,
          reviewerTrack: true,
        },
      },
    },
  })
  if (!session) return null
  return toVerifiedUser(session.user)
}

export async function revokeSession(input: {
  accessToken?: string | null
  refreshToken?: string | null
}) {
  const now = new Date()
  if (input.accessToken) {
    const payload = await verifyAccessToken(input.accessToken)
    if (payload) {
      await db.authSession.updateMany({
        where: { id: payload.sid, revokedAt: null },
        data: { revokedAt: now },
      })
    }
  }
  if (input.refreshToken) {
    await db.authSession.updateMany({
      where: { refreshTokenHash: sha256Hex(input.refreshToken.trim()), revokedAt: null },
      data: { revokedAt: now },
    })
  }
}

export function setAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string },
) {
  const secure = process.env.NODE_ENV === 'production'
  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: ACCESS_TTL_SECONDS,
  })
  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: REFRESH_TTL_SECONDS,
  })
}

export function clearAuthCookies(response: NextResponse) {
  const secure = process.env.NODE_ENV === 'production'
  response.cookies.set(ACCESS_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  })
  response.cookies.set(REFRESH_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  })
}
