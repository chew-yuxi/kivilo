import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/// Refreshes the Supabase session cookie and bounces signed-out visitors to /login.
///
/// This is an optimistic check, not the security boundary. Next's own guidance is that
/// proxy should not be used as an authorization solution, so the real enforcement is in
/// `src/lib/auth.ts`, which every read and write goes through. Deleting this file would
/// cost session refresh and a redirect, not access control.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const { name, value } of toSet) request.cookies.set(name, value)
          response = NextResponse.next({ request })
          for (const { name, value, options } of toSet) {
            response.cookies.set(name, value, options)
          }
        },
      },
    },
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    const login = request.nextUrl.clone()
    login.pathname = '/login'
    // Keep workspace links intact without retaining sign-in-only email hints on
    // the destination report page.
    const destination = request.nextUrl.clone()
    destination.search = ''
    const workspace = request.nextUrl.searchParams.get('workspace')
    if (workspace && ['/inspections', '/inspections/new'].includes(destination.pathname)) {
      destination.searchParams.set('workspace', workspace)
    }
    const documentRequest = request.nextUrl.searchParams.get('requestId')
    if (documentRequest && /^\/tenancies\/[^/]+\/documents$/.test(destination.pathname)) {
      destination.searchParams.set('requestId', documentRequest)
    }
    const supportCase = request.nextUrl.searchParams.get('case')
    if (supportCase && destination.pathname === '/admin/support') {
      destination.searchParams.set('case', supportCase)
    }
    if (destination.pathname.startsWith('/sign/') && (request.nextUrl.searchParams.has('round') || request.nextUrl.searchParams.has('email'))) {
      destination.searchParams.set('round', request.nextUrl.searchParams.get('round') ?? '0')
    }
    login.searchParams.set('next', destination.pathname + destination.search)
    // A signing link names the address it was sent to; carry it so the form is filled.
    const email = request.nextUrl.searchParams.get('email')
    if (email) login.searchParams.set('email', email)
    return NextResponse.redirect(login)
  }

  return response
}

export const config = {
  /// The inspector-facing app, and the pages a landlord or tenant reaches from an email:
  /// signing a report, opening their handover and acknowledging an update to it. Those need the same session
  /// refresh and the same redirect when signed out. Shared reports are deliberately
  /// outside it: the token in the URL is the credential there.
  matcher: ['/inspections/:path*', '/renewals/:path*', '/team/:path*', '/properties/:path*', '/studio/:path*', '/tenancies/:path*', '/account', '/admin/:path*', '/sign/:path*', '/cdd/:path*', '/updates/:path*', '/handover/:path*'],
}
