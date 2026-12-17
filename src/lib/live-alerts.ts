import { db } from '@/lib/db'
import {
  appOrigin,
  clipText,
  escapeTelegramHtml,
  isProdAlertsEnabled,
  sendTelegramMessage,
  supportTelegramTarget,
} from '@/lib/support-alerts'

/// The owner's Telegram ping at the moment something goes wrong for a person: an
/// error, a photo that could not be staged, or a limit that stopped them. It uses the
/// support bot and chat already configured, so it costs nothing to run. A burst of
/// one error is one message; the 15-minute error email and /admin keep the full record.

const BURST_MS = 10 * 60_000

type Person = { name: string; email: string | null } | null

const SOURCE_LABEL = { SERVER: 'server', WEB: 'web app', IOS: 'iPhone app', ANDROID: 'Android app' } as const

async function person(stakeholderId: string | null): Promise<Person> {
  if (!stakeholderId) return null
  return db.stakeholder.findUnique({ where: { id: stakeholderId }, select: { name: true, email: true } })
}

function who(p: Person) {
  if (!p) return 'Who: <i>not signed in</i>'
  const name = escapeTelegramHtml(p.name.trim() || 'Unnamed')
  return p.email ? `Who: <b>${name}</b> (${escapeTelegramHtml(p.email)})` : `Who: <b>${name}</b>`
}

async function send(text: string) {
  const target = supportTelegramTarget()
  if (!target) return
  const result = await sendTelegramMessage(target, text, {
    parseMode: 'HTML',
    buttons: [[{ text: 'Open admin', url: `${appOrigin()}/admin` }]],
  })
  if (!result.ok) console.error('Live alert not delivered:', result.description)
}

export function formatErrorAlert(input: {
  source: keyof typeof SOURCE_LABEL
  context: string
  name: string
  message: string
  path: string | null
  release: string | null
  person: Person
  seen24h: number
  firstEver: boolean
}) {
  return [
    `<b>Error in the ${SOURCE_LABEL[input.source]}</b>${input.firstEver ? ' (new)' : ''}`,
    who(input.person),
    `Where: <code>${escapeTelegramHtml(input.path ?? input.context)}</code>`,
    `What: ${escapeTelegramHtml(clipText(`${input.name}: ${input.message}`, 500))}`,
    `Seen ${input.seen24h} ${input.seen24h === 1 ? 'time' : 'times'} in 24h${input.release ? `, build ${escapeTelegramHtml(input.release)}` : ''}`,
  ].join('\n')
}

/// Pings for each error just recorded whose kind was quiet for the last ten minutes.
/// `ids` are the rows this request wrote, so they never count as the earlier burst.
export async function alertErrors(ids: string[]) {
  if (!ids.length || !isProdAlertsEnabled()) return
  const now = Date.now()
  const events = await db.errorEvent.findMany({
    where: { id: { in: ids }, context: { not: 'stripe_billing' } },
    orderBy: { occurredAt: 'desc' },
    distinct: ['fingerprint'],
  })
  for (const event of events) {
    const [recent, seen24h, earlier] = await Promise.all([
      db.errorEvent.count({
        where: { fingerprint: event.fingerprint, id: { notIn: ids }, createdAt: { gte: new Date(now - BURST_MS) } },
      }),
      db.errorEvent.count({
        where: { fingerprint: event.fingerprint, createdAt: { gte: new Date(now - 86_400_000) } },
      }),
      db.errorEvent.count({ where: { fingerprint: event.fingerprint, id: { notIn: ids } } }),
    ])
    if (recent > 0) continue
    await send(formatErrorAlert({
      source: event.source,
      context: event.context,
      name: event.name,
      message: event.message,
      path: event.path,
      release: event.release,
      person: await person(event.stakeholderId),
      seen24h,
      firstEver: earlier === 0,
    }))
  }
}

export function formatStagingFailedAlert(input: { person: Person; address: string; reason: string }) {
  return [
    '<b>Staging failed</b>',
    who(input.person),
    `Property: ${escapeTelegramHtml(input.address)}`,
    `Why: ${escapeTelegramHtml(clipText(input.reason, 300))}`,
    'Their credit was refunded.',
  ].join('\n')
}

/// A photo the person asked to stage did not come back.
export async function alertStagingFailed(input: { actorId: string; propertyId: string; reason: string }) {
  if (!isProdAlertsEnabled()) return
  const [p, property] = await Promise.all([
    person(input.actorId),
    db.property.findUnique({ where: { id: input.propertyId }, select: { line1: true, unit: true } }),
  ])
  const address = property ? [property.unit, property.line1].filter(Boolean).join(' ') : 'unknown property'
  await send(formatStagingFailedAlert({ person: p, address, reason: input.reason }))
}

const LIMIT_LABEL: Record<string, string> = {
  properties: 'active properties',
  staging: 'staging credits',
  storage: 'photo storage',
  video: 'room videos',
  seats: 'team seats',
}

export function formatLimitAlert(input: { person: Person; limit: string | undefined }) {
  const limit = input.limit ? LIMIT_LABEL[input.limit] ?? input.limit : 'a plan limit'
  return ['<b>Stopped by the plan limit</b>', who(input.person), `Limit: ${escapeTelegramHtml(limit)}`].join('\n')
}

/// The app or web showed a person their free limit. Once an hour per person and limit,
/// since a screen can show it again on every visit.
export async function alertLimitHits(
  stakeholderId: string,
  events: { id: string; name: string; properties: unknown }[],
) {
  if (!isProdAlertsEnabled()) return
  const hits = events.filter((event) => event.name === 'free_limit_hit')
  const seen = new Set<string>()
  for (const hit of hits) {
    const limit = (hit.properties as { limit?: string }).limit
    if (seen.has(limit ?? '')) continue
    seen.add(limit ?? '')
    const recent = await db.productEvent.count({
      where: {
        stakeholderId,
        name: 'free_limit_hit',
        id: { notIn: hits.map((h) => h.id) },
        createdAt: { gte: new Date(Date.now() - 60 * 60_000) },
        ...(limit ? { properties: { path: ['limit'], equals: limit } } : {}),
      },
    })
    if (recent > 0) continue
    await send(formatLimitAlert({ person: await person(stakeholderId), limit }))
  }
}
