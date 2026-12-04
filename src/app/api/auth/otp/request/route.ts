import { NextResponse } from 'next/server'
import { z } from 'zod'
import { AuthError, requestEmailOtp } from '@/lib/auth-sessions'

const schema = z.object({
  email: z.string().trim().min(1),
})

export async function POST(request: Request) {
  try {
    const { email } = schema.parse(await request.json())
    await requestEmailOtp(email)
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Enter a valid email address.', code: 'invalid_email' }, { status: 400 })
    }
    return NextResponse.json(
      { error: 'Could not send a sign-in code right now. Please try again.' },
      { status: 500 },
    )
  }
}
