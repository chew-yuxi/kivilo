import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clipText,
  editTelegramMessage,
  escapeTelegramHtml,
  formatSupportAiLogText,
  formatSupportTelegramText,
  isSupportAiLogEnabled,
  sendTelegramMessage,
  supportCaseButtons,
  supportTelegramTarget,
} from '@/lib/support-alerts'

const ORIG = { ...process.env }

describe('support owner alerts', () => {
  afterEach(() => {
    process.env = { ...ORIG }
    vi.restoreAllMocks()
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

  it('formats HTML escalation excerpt with escaped tags, Case ID, and zero forbidden punctuation', () => {
    process.env.KIVILO_APP_URL = 'https://my.kivilo.app'
    const formatted = formatSupportTelegramText({
      heading: 'Support: needs you (billing)',
      caseId: 'case_abc123',
      agentName: 'Yuxi <Admin>',
      agentEmail: 'yuxi@example.com',
      excerpt: '<script>alert(1)</script> & ' + 'x'.repeat(900),
      reason: 'billing',
      urgent: true,
    })
    expect(formatted.url).toBe('https://my.kivilo.app/admin/support?case=case_abc123')
    expect(formatted.text).toContain('<b>URGENT Support: needs you (billing)</b>')
    expect(formatted.text).toContain('Case: <code>case_abc123</code>')
    expect(formatted.text).toContain('Yuxi &lt;Admin&gt; (yuxi@example.com)')
    expect(formatted.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp;')
    expect(formatted.text).toContain('<blockquote>')
    expect(formatted.text).not.toContain('\u2014')
    expect(formatted.text).not.toContain('\u2013')
    expect(formatted.text).not.toContain('\u00B7')
    expect(formatted.text.length).toBeLessThanOrEqual(4000)
  })

  it('formats AI-handled HTML log cleanly and honors TELEGRAM_SUPPORT_LOG_AI', () => {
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
    expect(formatted.text).toContain('<b>Support: AI handled</b>')
    expect(formatted.text).toContain('Case: <code>case_ai_001</code>')
    expect(formatted.text).toContain('Nimin (nimin@example.com)')
    expect(formatted.text).toContain('<b>Kivilo AI (gpt-5.4-mini)</b>')
    expect(formatted.text).not.toContain('\u2014')
    expect(formatted.text).not.toContain('\u00B7')

    const buttons = supportCaseButtons('case_ai_001')
    expect(buttons[0]).toEqual([
      { text: 'View thread', callback_data: 'case:case_ai_001' },
      { text: 'Mark resolved', callback_data: 'resolve:case_ai_001' },
    ])
    expect(buttons[1]).toEqual([
      { text: 'Open in Admin', url: 'https://my.kivilo.app/admin/support?case=case_ai_001' },
    ])
  })

  it('falls back to plain text on HTML entity parse errors and treats unchanged edits as ok', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, description: "Bad Request: can't parse entities: Unclosed start tag" },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ ok: true, result: { message_id: 77 } }))
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, description: 'Bad Request: message is not modified' },
          { status: 400 },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)

    const target = { token: 't', chatId: '1' }
    const sent = await sendTelegramMessage(target, '<b>Hello &amp; world</b>', {
      parseMode: 'HTML',
    })
    expect(sent).toEqual({ ok: true, status: 200, messageId: 77 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const fallbackBody = JSON.parse(fetchMock.mock.calls[1][1].body as string)
    expect(fallbackBody.parse_mode).toBeUndefined()
    expect(fallbackBody.text).toBe('Hello & world')

    const edited = await editTelegramMessage(target, 77, '<b>Same</b>', { parseMode: 'HTML' })
    expect(edited).toEqual({ ok: true, status: 400, unchanged: true })

    expect(escapeTelegramHtml('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d')
    expect(clipText('  hello world  ', 8)).toBe('hello...')
  })
})
