import { NextResponse } from 'next/server'
import { z } from 'zod'
import { AuthError, setAuthCookies, verifyEmailOtp } from '@/lib/auth-sessions'

const schema = z.object({
  email: z.string().trim().min(1),
  code: z.string().trim().min(1),
  entryPoint: z.enum(['WEB', 'NATIVE']).optional(),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const entryPoint = body.entryPoint ?? (request.headers.get('x-kivilo-client') === 'native' ? 'NATIVE' : 'WEB')
    const session = await verifyEmailOtp(body.email, body.code, entryPoint)
    const response = NextResponse.json(session)
    setAuthCookies(response, session)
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
