import { afterEach, describe, expect, it } from 'vitest'
import {
  formatSupportAiLogText,
  formatSupportTelegramText,
  isSupportAiLogEnabled,
  supportCaseButtons,
  supportTelegramTarget,
} from '@/lib/support-alerts'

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

  it('formats escalation excerpt with Case ID, direct Admin link, and no em dashes', () => {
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
    expect(formatted.text).toContain('Case: case_abc123')
    expect(formatted.text).toContain('From: Yuxi (yuxi@example.com)')
    expect(formatted.text).not.toContain('\u2014')
    expect(formatted.text.length).toBeLessThanOrEqual(4000)
  })

  it('formats AI-handled quiet log cleanly and honors TELEGRAM_SUPPORT_LOG_AI', () => {
    process.env.KIVILO_APP_URL = 'https://my.kivilo.app'
    delete process.env.TELEGRAM_SUPPORT_LOG_AI
    expect(isSupportAiLogEnabled()).toBe(true)

    process.env.TELEGRAM_SUPPORT_LOG_AI = 'false'
    expect(isSupportAiLogEnabled()).toBe(false)

    process.env.TELEGRAM_SUPPORT_LOG_AI = '0'
    expect(isSupportAiLogEnabled()).toBe(false)

    process.env.TELEGRAM_SUPPORT_LOG_AI = 'true'
    expect(isSupportAiLogEnabled()).toBe(true)

    const formatted = formatSupportAiLogText({
      caseId: 'case_ai_001',
      agentName: 'Nimin',
      agentEmail: 'nimin@example.com',
      customerExcerpt: 'How do I export a signed handover PDF?',
      assistantReply: 'Open the property, tap Reports, then Export PDF.',
      model: 'gpt-5.4-mini',
    })
    expect(formatted.text).toContain('Support: AI handled')
    expect(formatted.text).toContain('Case: case_ai_001')
    expect(formatted.text).toContain('From: Nimin (nimin@example.com)')
    expect(formatted.text).toContain('Kivilo AI (gpt-5.4-mini):')
    expect(formatted.text).not.toContain('\u2014')

    const buttons = supportCaseButtons('case_ai_001')
    expect(buttons[0]).toEqual([
      { text: 'View thread', callback_data: 'case:case_ai_001' },
      { text: 'Mark resolved', callback_data: 'resolve:case_ai_001' },
    ])
    expect(buttons[1]).toEqual([
      { text: 'Open in Admin', url: 'https://my.kivilo.app/admin/support?case=case_ai_001' },
    ])
  })
})
