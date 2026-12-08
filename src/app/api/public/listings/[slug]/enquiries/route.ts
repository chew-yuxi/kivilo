import { NextResponse } from 'next/server'
import { ListingRateLimitError, submitListingEnquiry } from '@/lib/listings'
import { ZodError } from 'zod'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const body = await request.json()
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip')
    const userAgent = request.headers.get('user-agent')
    const result = await submitListingEnquiry(slug, body, { ip, userAgent })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof ListingRateLimitError) {
      return NextResponse.json(
        { error: 'rate_limited', message: error.message },
        { status: 429 },
      )
    }
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message
      return NextResponse.json(
        { error: 'invalid_request', ...(detail ? { message: detail } : {}) },
        { status: 400 },
      )
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: 'invalid_request', message: 'Check your enquiry details and try again.' },
        { status: 400 },
      )
    }
    const message = error instanceof Error ? error.message : ''
    if (/not found/i.test(message)) {
      return NextResponse.json({ error: 'not_found', message: 'This listing is no longer available.' }, { status: 404 })
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
}
