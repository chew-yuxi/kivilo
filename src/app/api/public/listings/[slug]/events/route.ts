import { NextResponse } from 'next/server'
import { recordListingEvent } from '@/lib/listings'
import { ZodError } from 'zod'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const body = await request.json()
    const forwarded = request.headers.get('x-forwarded-for')
    const ip = forwarded ? forwarded.split(',')[0]?.trim() : request.headers.get('x-real-ip')
    const result = await recordListingEvent(slug, body, {
      ip,
      userAgent: request.headers.get('user-agent'),
      referer: request.headers.get('referer'),
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof ZodError || error instanceof SyntaxError) {
      return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
}
