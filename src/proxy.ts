import { NextResponse, type NextRequest } from 'next/server'
import { clearAuthCookies, refreshWebAccessToken, setAuthCookies } from '@/lib/auth-sessions'
import { ACCESS_COOKIE, REFRESH_COOKIE, verifyAccessToken } from '@/lib/auth-token'

/// Verifies the signed session cookie, refreshes expiring access tokens using the refresh
/// cookie, and bounces signed-out visitors to /login.
///
/// This is an optimistic check, not the security boundary. Next's own guidance is that
/// proxy should not be used as an authorization solution, so the real enforcement is in
/// `src/lib/auth.ts`, which every read and write goes through.
export async function proxy(request: NextRequest) {
  const accessCookie = request.cookies.get(ACCESS_COOKIE)?.value
  if (accessCookie) {
    const payload = await verifyAccessToken(accessCookie)
    if (payload) {
      return NextResponse.next({ request })
    }
  }

  const refreshCookie = request.cookies.get(REFRESH_COOKIE)?.value
  if (refreshCookie) {
    try {
      const refreshed = await refreshWebAccessToken(refreshCookie)
      request.cookies.set(ACCESS_COOKIE, refreshed.accessToken)
      request.cookies.set(REFRESH_COOKIE, refreshed.refreshToken)
      const response = NextResponse.next({ request })
      setAuthCookies(response, refreshed)
      return response
    } catch {
      // Fall through to login redirect and clear stale cookies unless prefetch.
    }
  }

  const isPrefetch =
    Boolean(request.headers.get('next-router-prefetch')) ||
    request.headers.get('purpose') === 'prefetch'

  const login = request.nextUrl.clone()
  login.pathname = '/login'
  // Keep workspace links intact without retaining sign-in-only email hints on
  // the destination report page.
  const destination = request.nextUrl.clone()
  destination.search = ''
  const workspace = request.nextUrl.searchParams.get('workspace')
  if (workspace && ['/inspections', '/inspections/new', '/repairs'].includes(destination.pathname)) {
    destination.searchParams.set('workspace', workspace)
  }
  if (destination.pathname === '/repairs') {
    for (const key of ['tenancy', 'filter']) {
      const value = request.nextUrl.searchParams.get(key)
      if (value) destination.searchParams.set(key, value)
    }
  }
  const documentRequest = request.nextUrl.searchParams.get('requestId')
  if (documentRequest && /^\/tenancies\/[^/]+\/documents$/.test(destination.pathname)) {
    destination.searchParams.set('requestId', documentRequest)
  }
  const supportCase = request.nextUrl.searchParams.get('case')
  if (supportCase && destination.pathname === '/admin/support') {
    destination.searchParams.set('case', supportCase)
  }
  if (destination.pathname === '/account') {
    for (const key of ['agencyId', 'billing', 'order', 'card_update']) {
      const value = request.nextUrl.searchParams.get(key)
      if (value) destination.searchParams.set(key, value)
    }
  }
  if (destination.pathname.startsWith('/sign/') && (request.nextUrl.searchParams.has('round') || request.nextUrl.searchParams.has('email'))) {
    destination.searchParams.set('round', request.nextUrl.searchParams.get('round') ?? '0')
  }
  login.searchParams.set('next', destination.pathname + destination.search)
  // A signing link names the address it was sent to; carry it so the form is filled.
  const email = request.nextUrl.searchParams.get('email')
  if (email) login.searchParams.set('email', email)
  const redirectResponse = NextResponse.redirect(login)
  if (!isPrefetch && (accessCookie || refreshCookie)) clearAuthCookies(redirectResponse)
  return redirectResponse
}

export const config = {
  /// The inspector-facing app, and the pages a landlord or tenant reaches from an email:
  /// signing a report, opening their handover and acknowledging an update to it. Those need the same session
  /// refresh and the same redirect when signed out. Shared reports are deliberately
  /// outside it: the token in the URL is the credential there.
  matcher: ['/inspections/:path*', '/renewals/:path*', '/team/:path*', '/properties/:path*', '/repairs/:path*', '/studio/:path*', '/tenancies/:path*', '/account/:path*', '/admin/:path*', '/sign/:path*', '/cdd/:path*', '/updates/:path*', '/handover/:path*'],
}
