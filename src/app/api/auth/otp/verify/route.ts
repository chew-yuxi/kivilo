import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { resolveStakeholderForVerifiedUser } from '@/lib/auth'
import { AuthError, setAuthCookies, verifyEmailOtp } from '@/lib/auth-sessions'
import {
  claimReferralCode,
  normalizeReferralCode,
  REFERRAL_COOKIE,
  ReferralError,
} from '@/lib/referrals'

const schema = z.object({
  email: z.string().trim().min(1),
  code: z.string().trim().min(1),
  entryPoint: z.enum(['WEB', 'NATIVE']).optional(),
  referralCode: z.string().trim().max(32).optional(),
  next: z.string().trim().max(512).optional(),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const entryPoint = body.entryPoint ?? (request.headers.get('x-kivilo-client') === 'native' ? 'NATIVE' : 'WEB')
    const session = await verifyEmailOtp(body.email, body.code, entryPoint)

    const cookieStore = await cookies()
    const cookieRef = cookieStore.get(REFERRAL_COOKIE)?.value
    const normalizedCookieRef = normalizeReferralCode(cookieRef)
    const normalizedRef = normalizeReferralCode(body.referralCode) ?? normalizedCookieRef

    const nextPath = body.next ?? ''
    const isNonAgentFlow = nextPath.startsWith('/sign/') || nextPath.startsWith('/cdd/')

    // Clear malformed cookies immediately, and clear valid cookies only after a
    // successful claim or a terminal ReferralError (never on transient DB errors).
    let shouldClearReferralCookie = Boolean(cookieRef && !normalizedCookieRef)

    if (normalizedRef && !isNonAgentFlow) {
      try {
        const stakeholder = await resolveStakeholderForVerifiedUser(
          {
            id: session.user.id,
            email: session.user.email,
            email_confirmed_at: session.user.emailConfirmedAt,
            app_metadata: session.user.reviewerTrack
              ? { kiviloReviewerTrack: session.user.reviewerTrack }
              : {},
          },
          entryPoint,
        )
        await claimReferralCode(stakeholder.id, normalizedRef, new Date(), {
          verifiedAt: session.user.emailConfirmedAt ? new Date(session.user.emailConfirmedAt) : null,
          reviewerTrack: session.user.reviewerTrack,
        })
        if (cookieRef) shouldClearReferralCookie = true
      } catch (error) {
        if (error instanceof ReferralError) {
          if (cookieRef) shouldClearReferralCookie = true
        } else {
          console.error('Auto-claim referral on sign-in failed:', error)
        }
      }
    }

    const response = NextResponse.json(session)
    setAuthCookies(response, session)
    if (shouldClearReferralCookie) {
      response.cookies.set(REFERRAL_COOKIE, '', {
        httpOnly: false,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
      })
    }
    return response
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid or expired sign-in code.', code: 'invalid_code' }, { status: 400 })
    }
    return NextResponse.json(
      { error: 'Could not verify that code right now. Please try again.' },
      { status: 500 },
    )
  }
}
