import { NextResponse } from 'next/server'
import { submitListingEnquiry } from '@/lib/listings'
import { ZodError } from 'zod'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const body = await request.json()
    const result = await submitListingEnquiry(slug, body)
    return NextResponse.json(result)
  } catch (error) {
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
