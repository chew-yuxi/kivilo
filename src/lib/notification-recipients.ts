import type { Prisma } from '@/generated/prisma'
import { notificationScope } from '@/lib/auth'
import { marketingPropertyScope } from '@/lib/marketing-media'

/// Recheck a queued notification at delivery time. A removed collaborator or expired
/// agent assignment must not receive private details saved while access still existed.
export async function notificationCanBeDelivered(
  client: Pick<Prisma.TransactionClient, 'notification'> & Partial<Pick<Prisma.TransactionClient, 'property'>>,
  notification: { id: string; recipientId: string; kind?: string; href?: string | null },
) {
  const scope = notificationScope(notification.recipientId)
  const visible = await client.notification.findFirst({
    where: { id: notification.id, AND: [scope] },
    select: { id: true, kind: true, href: true },
  })
  if (!visible) {
    // Guard deletion too: access could have been restored since the read above.
    await client.notification.deleteMany({ where: { id: notification.id, NOT: scope } })
    return false
  }
  const kind = notification.kind ?? visible.kind
  const href = notification.href ?? visible.href
  if ((kind === 'LISTING_ENQUIRY' || kind === 'STAGING_COMPLETE') && href && client.property) {
    const match = /^\/properties\/([^/]+)\/marketing/.exec(href)
    if (match) {
      const stillAuthorized = await client.property.findFirst({
        where: { id: match[1], ...marketingPropertyScope(notification.recipientId) },
        select: { id: true },
      })
      if (!stillAuthorized) {
        await client.notification.deleteMany({ where: { id: notification.id } })
        return false
      }
    }
  }
  return true
}

/// Account deletion removes the sign-in identity before the shared tenancy record.
/// Do not rebuild a private notification inbox for that retained stakeholder.
export async function activeNotificationRecipients(
  client: Pick<Prisma.TransactionClient, 'accountDeletionRequest'>,
  ids: string[],
) {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return []
  const deleting = await client.accountDeletionRequest.findMany({
    where: {
      stakeholderId: { in: unique },
      status: { in: ['PROCESSING', 'COMPLETED'] },
    },
    select: { stakeholderId: true },
  })
  const excluded = new Set(deleting.map((request) => request.stakeholderId))
  return unique.filter((id) => !excluded.has(id))
}
