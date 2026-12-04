import { authed } from '@/lib/api/route'
import { isAdmin } from '@/lib/admin'
import {
  getTelegramBotHealth,
  runTelegramSlaNow,
  sendTelegramBriefNow,
  sendTelegramTestPing,
  supportWebhookBotTargetForAdmin,
  syncTelegramBotWebhook,
} from '@/lib/telegram-bot-admin'
import { pushInboxToTelegram } from '@/lib/telegram-support-bot'
import { z } from 'zod'

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('test_ping') }),
  z.object({ action: z.literal('sync_webhook'), dropPending: z.boolean().optional() }),
  z.object({ action: z.literal('run_sla') }),
  z.object({ action: z.literal('push_inbox') }),
  z.object({ action: z.literal('send_brief') }),
])

export const GET = authed(async (agent) => {
  if (!isAdmin(agent.email)) throw new Error('Route not found')
  return getTelegramBotHealth()
})

export const POST = authed(async (agent, _params, request) => {
  if (!isAdmin(agent.email)) throw new Error('Route not found')
  const parsed = actionSchema.parse(await request.json())

  switch (parsed.action) {
    case 'test_ping': {
      const res = await sendTelegramTestPing()
      const health = await getTelegramBotHealth()
      return {
        ok: res.ok,
        action: 'test_ping',
        summary: res.ok
          ? `Sent diagnostic ping to Telegram (message ${res.messageId ?? 'ok'}).`
          : `Test ping failed: ${res.error ?? 'unknown error'}.`,
        details: res,
        health,
      }
    }
    case 'sync_webhook': {
      const res = await syncTelegramBotWebhook({ dropPending: parsed.dropPending })
      const health = await getTelegramBotHealth()
      return {
        ok: res.ok,
        action: 'sync_webhook',
        summary: res.ok
          ? `Synced webhook URL and all ${res.commandCount} bot commands.`
          : `Webhook sync failed: ${res.error ?? 'unknown error'}.`,
        details: res,
        health,
      }
    }
    case 'run_sla': {
      const res = await runTelegramSlaNow()
      const health = await getTelegramBotHealth()
      const summary =
        res.alerted4h + res.alerted24h > 0
          ? `Checked ${res.checked} open escalated cases: sent ${res.alerted4h} 4h and ${res.alerted24h} 24h SLA reminders.`
          : `Checked ${res.checked} open escalated cases: 0 new SLA reminders due.`
      return {
        ok: true,
        action: 'run_sla',
        summary,
        details: res,
        health,
      }
    }
    case 'push_inbox': {
      const target = supportWebhookBotTargetForAdmin()
      if (!target) {
        return {
          ok: false,
          action: 'push_inbox',
          summary: 'Telegram support bot is not configured.',
          health: await getTelegramBotHealth(),
        }
      }
      const res = await pushInboxToTelegram(target, 'needs', 0)
      const health = await getTelegramBotHealth()
      return {
        ok: res.ok,
        action: 'push_inbox',
        summary: res.ok
          ? 'Pushed live Support Inbox summary to Telegram.'
          : 'Could not push Support Inbox summary to Telegram.',
        details: res,
        health,
      }
    }
    case 'send_brief': {
      const res = await sendTelegramBriefNow(agent.id)
      const health = await getTelegramBotHealth()
      return {
        ok: true,
        action: 'send_brief',
        summary: `Generated fresh 7-day AI brief (${res.model}) and sent to Telegram.`,
        details: res,
        health,
      }
    }
  }
})
