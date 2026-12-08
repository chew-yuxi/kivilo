import { after } from 'next/server'
import { deliverableNotificationKinds } from '@/lib/cdd/availability'
import { db } from '@/lib/db'
import { sendCddRequest, sendListingEnquiryNotification, sendMaintenanceNotification, sendReportUpdateNotification, sendRenewalReminder, sendPropertySharedNotification, sendAgencyInvitationNotification, sendSupportingDocumentNotification, sendSupportReplyNotification } from '@/lib/email'
import { queueRenewalReminders } from '@/lib/renewals'
import { deliverPushOutbox } from '@/lib/push'
import { activeNotificationRecipients, notificationCanBeDelivered } from '@/lib/notification-recipients'
import { particularsStillWanted } from '@/lib/cdd/cases'
import { inRecipientLanguage, messages, type Messages } from '@/lib/i18n'

/// Creates reminders and delivers the durable email and push outboxes. In-app
/// notifications are already committed with the domain change; transports retry alone.
export async function deliverNotificationOutbox(limit = 25) {
  await queueRenewalReminders()
  const overdue = await db.maintenanceCase.findMany({
    where: {
      status: 'REPORTED',
      createdAt: { lte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      tenancy: { property: { trashedAt: null } },
    },
    orderBy: { createdAt: 'desc' },
    include: { tenancy: { include: { collaborators: { select: { stakeholderId: true } } } } },
    take: 100,
  })
  const activeRecipients = new Set(await activeNotificationRecipients(
    db,
    overdue.flatMap((item) => [item.tenancy.landlordId, item.tenancy.agentId, ...item.tenancy.collaborators.map((person) => person.stakeholderId)].filter(
      (id): id is string => Boolean(id),
    )),
  ))
  for (const item of overdue) {
    const recipients = [item.tenancy.landlordId]
    if (item.tenancy.endDate >= new Date()) {
      if (item.tenancy.agentId) recipients.push(item.tenancy.agentId)
      recipients.push(...item.tenancy.collaborators.map((person) => person.stakeholderId))
    }
    const active = recipients.filter((id) => activeRecipients.has(id))
    if (active.length) await db.notification.createMany({
      data: await inRecipientLanguage(db, active.map((recipientId) => ({
        recipientId,
        tenancyId: item.tenancyId,
        kind: 'MAINTENANCE_STATUS' as const,
        words: (m: Messages) => ({ title: m.notification.overdueTitle, body: item.title }),
        href: `/maintenance/${item.id}`,
        dedupeKey: `maintenance-overdue:${item.id}:${recipientId}`,
      }))),
      skipDuplicates: true,
    })
  }

  const pending = await db.notification.findMany({
    where: {
      ...deliverableNotificationKinds(),
      emailSentAt: null,
      emailAttempts: { lt: 8 },
      recipient: {
        email: { not: null },
        deletionRequests: { none: { status: { in: ['PROCESSING', 'COMPLETED'] } } },
      },
    },
    include: { recipient: { select: { email: true, locale: true } } },
    orderBy: { createdAt: 'asc' },
    take: limit,
  })
  let sent = 0
  const failures: string[] = []
  for (const notification of pending) {
    try {
      if (!await notificationCanBeDelivered(db, notification)) continue
      const m = messages(notification.recipient.locale)
      if (notification.kind === 'CDD_REQUEST') {
        // Sent their particulars already, perhaps through the WhatsApp link: nothing to ask.
        if (!await particularsStillWanted(notification.href!.split('/')[2])) {
          await db.notification.deleteMany({ where: { id: notification.id } })
          continue
        }
        await sendCddRequest(notification.recipient.email!, { ...notification, href: notification.href! })
      } else if (notification.kind === 'SUPPORTING_DOCUMENT_REQUESTED' || notification.kind === 'SUPPORTING_DOCUMENT_UPLOADED') {
        await sendSupportingDocumentNotification(notification.recipient.email!, { ...notification, href: notification.href! }, m)
      } else if (notification.kind === 'AGENCY_INVITATION') {
        await sendAgencyInvitationNotification(notification.recipient.email!, { ...notification, href: notification.href! }, m)
      } else if (notification.kind === 'PROPERTY_SHARED') {
        await sendPropertySharedNotification(notification.recipient.email!, { ...notification, href: notification.href! }, m)
      } else if (notification.kind === 'REPORT_UPDATED') {
        await sendReportUpdateNotification(notification.recipient.email!, { ...notification, href: notification.href! }, m)
      } else if (notification.kind === 'RENEWAL_DUE') {
        await sendRenewalReminder(notification.recipient.email!, notification, m)
      } else if (notification.kind === 'SUPPORT_REPLY') {
        await sendSupportReplyNotification(notification.recipient.email!, notification)
      } else if (notification.kind === 'LISTING_ENQUIRY') {
        await sendListingEnquiryNotification(notification.recipient.email!, {
          ...notification,
          href: notification.href ?? '/inspections',
        })
      } else if (notification.kind === 'STAGING_COMPLETE') {
        await db.notification.updateMany({
          where: { id: notification.id },
          data: { emailSentAt: new Date(), emailError: null },
        })
        continue
      } else {
        await sendMaintenanceNotification(notification.recipient.email!, notification, m)
      }
      const updated = await db.notification.updateMany({
        where: { id: notification.id },
        data: {
          emailTo: notification.recipient.email,
          emailSentAt: new Date(),
          emailAttempts: { increment: 1 },
          emailError: null,
        },
      })
      if (updated.count > 0) sent += 1
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await db.notification.updateMany({
        where: { id: notification.id },
        data: {
          emailTo: notification.recipient.email,
          emailAttempts: { increment: 1 },
          emailError: message.slice(0, 1000),
        },
      })
      failures.push(notification.id)
    }
  }
  const push = await deliverPushOutbox(limit)
  return { email: { attempted: pending.length, sent, failed: failures }, push }
}

/// Schedules immediate best-effort push and email delivery after the current Next.js
/// response finishes, so urgent updates arrive right away instead of waiting for the
/// 15-minute cron. Safely no-ops outside a Next.js request scope (e.g. Vitest or CLI).
export function scheduleNotificationDelivery(limit = 10) {
  try {
    after(async () => {
      try {
        await deliverNotificationOutbox(limit)
      } catch (error) {
        console.error('Background notification delivery failed:', error)
      }
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/outside a request scope/i.test(message)) throw error
  }
}
