import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { AuthError, clearAuthCookies, refreshAuthSession, setAuthCookies } from '@/lib/auth-sessions'
import { REFRESH_COOKIE } from '@/lib/auth-token'

export async function POST(request: Request) {
  try {
    let bodyToken: string | undefined
    try {
      const json = (await request.json()) as { refreshToken?: unknown }
      if (typeof json?.refreshToken === 'string') bodyToken = json.refreshToken
    } catch {
      // Cookie-based browser refresh may send an empty body.
    }

    const cookieStore = await cookies()
    const token = bodyToken || cookieStore.get(REFRESH_COOKIE)?.value
    if (!token) {
      const response = NextResponse.json(
        { error: 'Session expired. Please sign in again.', code: 'invalid_session' },
        { status: 401 },
      )
      clearAuthCookies(response)
      return response
    }

    const session = await refreshAuthSession(token)
    const response = NextResponse.json(session)
    setAuthCookies(response, session)
    return response
  } catch (error) {
    if (error instanceof AuthError) {
      const response = NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
      clearAuthCookies(response)
      return response
    }
    return NextResponse.json(
      { error: 'Could not refresh session.' },
      { status: 500 },
    )
  }
}
