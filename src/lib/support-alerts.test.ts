import { afterEach, describe, expect, it } from 'vitest'
import { formatSupportTelegramText, supportTelegramTarget } from '@/lib/support-alerts'

const ORIG = { ...process.env }

describe('support owner alerts', () => {
  afterEach(() => {
    process.env = { ...ORIG }
  })

  it('prefers dedicated support Telegram bot when configured', () => {
    process.env.TELEGRAM_BOT_TOKEN = 'ops-token'
    process.env.TELEGRAM_ADMIN_CHAT_ID = '-1001'
    process.env.TELEGRAM_SUPPORT_BOT_TOKEN = 'support-token'
    process.env.TELEGRAM_SUPPORT_CHAT_ID = '-1002'
    expect(supportTelegramTarget()).toEqual({ token: 'support-token', chatId: '-1002' })
  })

  it('falls back to ops Telegram group when support bot env vars are absent', () => {
    delete process.env.TELEGRAM_SUPPORT_BOT_TOKEN
    delete process.env.TELEGRAM_SUPPORT_CHAT_ID
    process.env.TELEGRAM_BOT_TOKEN = 'ops-token'
    process.env.TELEGRAM_ADMIN_CHAT_ID = '-1001'
    expect(supportTelegramTarget()).toEqual({ token: 'ops-token', chatId: '-1001' })
  })

  it('formats excerpt <= 600 chars with direct Admin support case link', () => {
    process.env.KIVILO_APP_URL = 'https://my.kivilo.app'
    const formatted = formatSupportTelegramText({
      heading: 'Support: needs you (billing)',
      caseId: 'case_abc123',
      agentName: 'Yuxi',
      agentEmail: 'yuxi@example.com',
      excerpt: 'x'.repeat(900),
      reason: 'billing',
      urgent: true,
    })
    expect(formatted.url).toBe('https://my.kivilo.app/admin/support?case=case_abc123')
    expect(formatted.text).toContain('URGENT Support: needs you (billing)')
    expect(formatted.text).toContain('From: Yuxi (yuxi@example.com)')
    expect(formatted.text.length).toBeLessThanOrEqual(4000)
  })
})
