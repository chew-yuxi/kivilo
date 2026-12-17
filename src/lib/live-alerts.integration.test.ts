import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const { sendTelegramMessage } = vi.hoisted(() => ({
  sendTelegramMessage: vi.fn<(target: unknown, text: string) => Promise<{ ok: boolean }>>(
    async () => ({ ok: true }),
  ),
}))
vi.mock('@/lib/support-alerts', async (original) => ({
  ...(await original<typeof import('@/lib/support-alerts')>()),
  isProdAlertsEnabled: () => true,
  supportTelegramTarget: () => ({ token: 'token', chatId: 'chat' }),
  sendTelegramMessage,
}))
vi.mock('@/lib/email', () => ({ sendErrorAlert: vi.fn() }))

import { db } from '@/lib/db'
import { recordClientErrors, recordServerError } from '@/lib/errors'
import { alertStagingFailed } from '@/lib/live-alerts'
import { recordProductEvents } from '@/lib/product-events'

const tag = randomUUID()
let agentId: string

function report(message: string) {
  return {
    id: randomUUID(),
    context: 'flutter',
    name: 'TypeError',
    message,
    stack: null,
    path: null,
    release: '1.4.0+31',
    occurredAt: new Date().toISOString(),
  }
}

function texts() {
  return sendTelegramMessage.mock.calls.map(([, text]) => text)
}

beforeEach(async () => {
  sendTelegramMessage.mockClear()
  agentId ??= (await db.stakeholder.create({
    data: { name: `Live ${tag}`, email: `live-${tag}@kivilo.test` },
  })).id
})

afterAll(async () => {
  await db.errorEvent.deleteMany({ where: { message: { contains: tag } } })
  await db.productEvent.deleteMany({ where: { stakeholderId: agentId } })
  await db.stakeholder.deleteMany({ where: { name: `Live ${tag}` } })
  await db.$disconnect()
})

describe('live Telegram alerts', () => {
  it('pings an app error at once, naming the person, and stays quiet for the rest of its burst', async () => {
    await recordClientErrors(agentId, { source: 'IOS', errors: [report(`photo ${tag}`), report(`photo ${tag}`)] }, null)
    expect(texts()).toHaveLength(1)
    expect(texts()[0]).toContain('Error in the iPhone app</b> (new)')
    expect(texts()[0]).toContain(`Live ${tag}`)
    expect(texts()[0]).toContain('Seen 2 times in 24h, build 1.4.0+31')

    await recordClientErrors(agentId, { source: 'IOS', errors: [report(`photo ${tag}`)] }, null)
    expect(texts()).toHaveLength(1)
  })

  it('pings a different error separately, and a resent batch never pings twice', async () => {
    const batch = { source: 'ANDROID', errors: [report(`upload ${tag}`)] }
    await recordClientErrors(agentId, batch, null)
    await recordClientErrors(agentId, batch, null)
    expect(texts()).toHaveLength(1)
    expect(texts()[0]).toContain('Android app')
  })

  it('pings a server error with its redacted path', async () => {
    await recordServerError(new Error(`render ${tag}`), {
      context: 'render',
      path: '/reports/secret-token?x=1',
      userAgent: null,
    })
    expect(texts()).toHaveLength(1)
    expect(texts()[0]).toContain('/reports/:token')
    expect(texts()[0]).toContain('not signed in')
    expect(texts()[0]).not.toContain('secret-token')
  })

  it('pings a staging failure with the property and reason', async () => {
    const property = await db.property.create({
      data: { line1: `1 Live Road ${tag}`, unit: '#02-03', postalCode: '123456', type: 'PRIVATE_NON_LANDED' },
    })
    await alertStagingFailed({ actorId: agentId, propertyId: property.id, reason: 'The staged photo changed a window.' })
    expect(texts()[0]).toContain('Staging failed')
    expect(texts()[0]).toContain(`#02-03 1 Live Road ${tag}`)
    expect(texts()[0]).toContain('changed a window')
    await db.property.delete({ where: { id: property.id } })
  })

  it('pings a free limit hit once an hour per limit', async () => {
    const hit = (limit: string) => ({
      id: randomUUID(),
      name: 'free_limit_hit',
      properties: { limit },
      release: null,
      occurredAt: new Date().toISOString(),
    })
    await recordProductEvents(agentId, { source: 'IOS', events: [hit('properties'), hit('properties')] })
    await recordProductEvents(agentId, { source: 'IOS', events: [hit('properties')] })
    await recordProductEvents(agentId, { source: 'IOS', events: [hit('staging')] })
    expect(texts()).toHaveLength(2)
    expect(texts()[0]).toContain('Limit: active properties')
    expect(texts()[1]).toContain('Limit: staging credits')
  })
})
