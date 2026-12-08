import { NextResponse } from 'next/server'
import { z } from 'zod'
import { AuthError, setAuthCookies, signInWithPassword } from '@/lib/auth-sessions'

const schema = z.object({
  email: z.string().trim().min(1).max(320),
  password: z.string().min(1).max(256),
  entryPoint: z.enum(['WEB', 'NATIVE']).optional(),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())
    const entryPoint = body.entryPoint ?? (request.headers.get('x-kivilo-client') === 'native' ? 'NATIVE' : 'WEB')
    const session = await signInWithPassword(body.email, body.password, entryPoint)
    const response = NextResponse.json(session)
    setAuthCookies(response, session)
    return response
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid email or password.', code: 'invalid_credentials' }, { status: 401 })
    }
    return NextResponse.json(
      { error: 'Could not sign in right now. Please try again.' },
      { status: 500 },
    )
  }
}
