import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { clearAuthCookies, revokeSession } from '@/lib/auth-sessions'
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/auth-token'

export async function POST(request: Request) {
  let bodyRefreshToken: string | undefined
  try {
    const json = (await request.json()) as { refreshToken?: unknown }
    if (typeof json?.refreshToken === 'string') bodyRefreshToken = json.refreshToken
  } catch {
    // Empty body is valid for browser sign-out.
  }

  const cookieStore = await cookies()
  const bearer = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1] ?? null
  const accessToken = bearer ?? cookieStore.get(ACCESS_COOKIE)?.value ?? null
  const refreshToken = bodyRefreshToken ?? cookieStore.get(REFRESH_COOKIE)?.value ?? null

  await revokeSession({ accessToken, refreshToken })

  const response = NextResponse.json({ ok: true })
  clearAuthCookies(response)
  return response
}
