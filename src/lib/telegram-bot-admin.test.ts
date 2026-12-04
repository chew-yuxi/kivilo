import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  areCommandsSynced,
  ensureTelegramSupportWebhook,
  getTelegramBotHealth,
  TELEGRAM_BOT_COMMANDS,
} from '@/lib/telegram-bot-admin'

const ORIG = { ...process.env }

describe('telegram bot admin & self-heal', () => {
  beforeEach(() => {
    process.env = {
      ...ORIG,
      TELEGRAM_SUPPORT_BOT_TOKEN: '12345:secret-token',
      TELEGRAM_SUPPORT_CHAT_ID: '147730361',
      TELEGRAM_SUPPORT_WEBHOOK_SECRET: 'whsec_test',
      TELEGRAM_SUPPORT_ALLOWED_USER_IDS: '147730361',
      KIVILO_APP_URL: 'https://my.kivilo.app',
    }
    vi.restoreAllMocks()
  })

  afterEach(() => {
    process.env = { ...ORIG }
  })

  it('reports healthy when webhook URL, secret, and all 9 commands match', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/getMe')) {
        return Response.json({ ok: true, result: { id: 8539196829, username: 'kivilo_bot' } })
      }
      if (url.endsWith('/getWebhookInfo')) {
        return Response.json({
          ok: true,
          result: {
            url: 'https://my.kivilo.app/api/telegram/support-webhook',
            pending_update_count: 0,
            max_connections: 40,
            ip_address: '216.150.1.65',
          },
        })
      }
      if (url.endsWith('/getMyCommands')) {
        return Response.json({ ok: true, result: [...TELEGRAM_BOT_COMMANDS] })
      }
      return Response.json({ ok: true, result: true })
    })
    vi.stubGlobal('fetch', fetchMock)

    const health = await getTelegramBotHealth(new Date('2026-12-04T07:00:00Z'))
    expect(health.status).toBe('healthy')
    expect(health.webhookMatches).toBe(true)
    expect(health.commandsSynced).toBe(true)
    expect(health.commandsCount).toBe(9)
    expect(health.botUsername).toBe('kivilo_bot')
    // Never leaks secrets
    const serialized = JSON.stringify(health)
    expect(serialized).not.toContain('secret-token')
    expect(serialized).not.toContain('whsec_test')
  })

  it('auto-repairs webhook and commands during hourly self-heal when drifted', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/getMe')) {
        return Response.json({ ok: true, result: { id: 8539196829, username: 'kivilo_bot' } })
      }
      if (url.endsWith('/getWebhookInfo')) {
        return Response.json({
          ok: true,
          result: { url: '', pending_update_count: 2 },
        })
      }
      if (url.endsWith('/getMyCommands')) {
        return Response.json({ ok: true, result: [] })
      }
      if (url.endsWith('/setWebhook') || url.endsWith('/setMyCommands')) {
        return Response.json({ ok: true, result: true })
      }
      return Response.json({ ok: false })
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await ensureTelegramSupportWebhook()
    expect(result).toMatchObject({
      healthy: true,
      repaired: true,
      reason: 'webhook_mismatch',
      webhookUrl: 'https://my.kivilo.app/api/telegram/support-webhook',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.telegram.org/bot12345:secret-token/setWebhook',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.telegram.org/bot12345:secret-token/setMyCommands',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('detects command sync mismatches accurately', () => {
    expect(areCommandsSynced([...TELEGRAM_BOT_COMMANDS])).toBe(true)
    expect(areCommandsSynced([{ command: 'inbox', description: 'Show escalated cases needing staff reply' }])).toBe(
      false,
    )
    expect(areCommandsSynced(undefined)).toBe(false)
  })

  it('contains zero em dashes, en dashes, or middle dots across support and Telegram admin files', () => {
    const files = [
      'src/lib/support-alerts.ts',
      'src/lib/support-sla.ts',
      'src/lib/telegram-bot-admin.ts',
      'src/lib/telegram-support-bot.ts',
      'src/components/admin-telegram-panel.tsx',
      'src/components/admin-support-desk.tsx',
      'src/components/admin-ai-review-panel.tsx',
      'src/app/(app)/admin/page.tsx',
      'src/app/(app)/admin/support/page.tsx',
    ]
    for (const rel of files) {
      const content = readFileSync(join(process.cwd(), rel), 'utf8')
      expect(content, `${rel} contains U+2014 em dash`).not.toContain('\u2014')
      expect(content, `${rel} contains U+2013 en dash`).not.toContain('\u2013')
      expect(content, `${rel} contains U+00B7 middle dot`).not.toContain('\u00B7')
    }
  })
})
