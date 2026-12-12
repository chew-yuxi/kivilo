import { NextResponse } from 'next/server'
import { getAirwallexGateway } from '@/lib/airwallex'
import { processAirwallexWebhook } from '@/lib/airwallex-billing'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const gateway = getAirwallexGateway()
  if (!gateway) {
    return NextResponse.json({ error: 'airwallex_unconfigured' }, { status: 503 })
  }

  const timestamp = request.headers.get('x-timestamp') ?? ''
  const signature = request.headers.get('x-signature') ?? ''
  const rawBody = await request.text()

  let event
  try {
    event = gateway.verifyWebhook(rawBody, timestamp, signature)
  } catch (error) {
    console.warn(
      '[airwallex-webhook] verification rejected:',
      error instanceof Error ? error.message : 'invalid_signature',
    )
    return NextResponse.json({ error: 'invalid_signature' }, { status: 400 })
  }

  try {
    const result = await processAirwallexWebhook(event, gateway)
    if (result.status === 'IN_FLIGHT') {
      return NextResponse.json({ error: 'in_flight' }, { status: 503 })
    }
    return NextResponse.json({ received: true, status: result.status })
  } catch (error) {
    console.error('[airwallex-webhook]', error)
    return NextResponse.json({ error: 'processing_failed' }, { status: 500 })
  }
}
