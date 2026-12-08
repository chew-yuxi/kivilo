import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockDb = vi.hoisted(() => ({
  supportCase: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
  },
  supportMessage: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
  stakeholder: {
    findFirst: vi.fn(),
  },
  notification: {
    create: vi.fn(),
  },
  errorEvent: {
    groupBy: vi.fn(),
  },
  adminAiDigest: {
    findFirst: vi.fn(),
  },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}))

const mockCollectMetrics = vi.hoisted(() => vi.fn())
const mockRunAdminAiReview = vi.hoisted(() => vi.fn())
const mockStagingUsage = vi.hoisted(() => vi.fn())
const mockPostTelegramMessage = vi.hoisted(() => vi.fn())
const mockSendTelegramMessage = vi.hoisted(() => vi.fn())
const mockEditTelegramMessage = vi.hoisted(() => vi.fn())
const mockAnswerTelegramCallback = vi.hoisted(() => vi.fn())
const mockScheduleNotifications = vi.hoisted(() => vi.fn())
const mockGetTelegramBotHealth = vi.hoisted(() => vi.fn())
const mockSyncTelegramBotWebhook = vi.hoisted(() => vi.fn())
const mockListSlaWatchlist = vi.hoisted(() => vi.fn())
const mockCheckSupportSlaAndAlert = vi.hoisted(() => vi.fn())

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/lib/admin-analytics', () => ({
  collectAnonymizedMetricsForReview: mockCollectMetrics,
}))
vi.mock('@/lib/admin-ai-review', () => ({
  runAdminAiReview: mockRunAdminAiReview,
}))
vi.mock('@/lib/marketing-media', () => ({
  stagingUsageForActor: mockStagingUsage,
}))
vi.mock('@/lib/notification-outbox', () => ({
  scheduleNotificationDelivery: mockScheduleNotifications,
}))
vi.mock('@/lib/support-sla', () => ({
  listSlaWatchlist: mockListSlaWatchlist,
  checkSupportSlaAndAlert: mockCheckSupportSlaAndAlert,
}))
vi.mock('@/lib/telegram-bot-admin', () => ({
  getTelegramBotHealth: mockGetTelegramBotHealth,
  syncTelegramBotWebhook: mockSyncTelegramBotWebhook,
}))
vi.mock('@/lib/support-alerts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/support-alerts')>('@/lib/support-alerts')
  return {
    ...actual,
    postTelegramMessage: mockPostTelegramMessage,
    sendTelegramMessage: mockSendTelegramMessage,
    editTelegramMessage: mockEditTelegramMessage,
    answerTelegramCallback: mockAnswerTelegramCallback,
  }
})

import {
  buildHelpPayload,
  extractCaseIdFromText,
  handleTelegramSupportUpdate,
  isAuthorizedTelegramActor,
  parseTelegramCommand,
  verifyTelegramWebhookSecret,
} from '@/lib/telegram-support-bot'

const ORIG = { ...process.env }

describe('telegram support bot', () => {
  beforeEach(() => {
    process.env = {
      ...ORIG,
      TELEGRAM_SUPPORT_BOT_TOKEN: '12345:bot-token',
      TELEGRAM_SUPPORT_CHAT_ID: '147730361',
      TELEGRAM_SUPPORT_ALLOWED_USER_IDS: '147730361',
      KIVILO_APP_URL: 'https://my.kivilo.app',
      ADMIN_EMAILS: 'owner@kivilo.app',
    }
    vi.clearAllMocks()
    mockPostTelegramMessage.mockResolvedValue(true)
    mockSendTelegramMessage.mockResolvedValue({ ok: true, messageId: 100 })
    mockEditTelegramMessage.mockResolvedValue({ ok: true, messageId: 100 })
    mockAnswerTelegramCallback.mockResolvedValue(true)
  })

  afterEach(() => {
    process.env = { ...ORIG }
  })

  it('verifies webhook secret in constant time and fails closed when missing', () => {
    expect(verifyTelegramWebhookSecret('abc123', 'abc123')).toBe(true)
    expect(verifyTelegramWebhookSecret('abc124', 'abc123')).toBe(false)
    expect(verifyTelegramWebhookSecret(null, 'abc123')).toBe(false)
    expect(verifyTelegramWebhookSecret('abc123', undefined)).toBe(false)
    expect(verifyTelegramWebhookSecret('', '')).toBe(false)
  })

  it('authorizes strictly against chat ID and optional allowed user IDs', () => {
    expect(isAuthorizedTelegramActor(147730361, 147730361)).toBe(true)
    expect(isAuthorizedTelegramActor(999999999, 147730361)).toBe(false)
    expect(isAuthorizedTelegramActor(147730361, 999999999)).toBe(false)
    expect(isAuthorizedTelegramActor(undefined, 147730361)).toBe(false)

    delete process.env.TELEGRAM_SUPPORT_ALLOWED_USER_IDS
    expect(isAuthorizedTelegramActor(147730361, 999999999)).toBe(true)

    delete process.env.TELEGRAM_SUPPORT_CHAT_ID
    expect(isAuthorizedTelegramActor(147730361, 147730361)).toBe(false)
  })

  it('extracts Case ID from Case: lines and Admin URLs, and parses slash commands', () => {
    expect(
      extractCaseIdFromText('Support: needs you (bug)\n\nCase: cmx1234567890abcdef\n\nFrom: Jane'),
    ).toBe('cmx1234567890abcdef')
    expect(
      extractCaseIdFromText('Check https://my.kivilo.app/admin/support?case=case_xyz789 now'),
    ).toBe('case_xyz789')
    expect(extractCaseIdFromText('No case id here')).toBeNull()

    expect(parseTelegramCommand('/inbox')).toEqual({ command: 'inbox', args: '' })
    expect(parseTelegramCommand('/health@kivilo_bot')).toEqual({ command: 'health', args: '' })
    expect(parseTelegramCommand('/reply@kivilo_bot cmx123 Hello there\nLine 2')).toEqual({
      command: 'reply',
      args: 'cmx123 Hello there\nLine 2',
    })
    expect(parseTelegramCommand('Hello agent')).toBeNull()
  })

  it('ignores unauthorized messages without calling DB or sending replies', async () => {
    const result = await handleTelegramSupportUpdate({
      message: {
        message_id: 1,
        chat: { id: 999999999, type: 'private' },
        from: { id: 999999999, is_bot: false },
        text: '/inbox',
      },
    })
    expect(result).toEqual({ handled: false, reason: 'unauthorized' })
    expect(mockDb.supportCase.findMany).not.toHaveBeenCalled()
    expect(mockPostTelegramMessage).not.toHaveBeenCalled()
  })

  it('sends a STAFF reply and triggers notification delivery when replying to a bot alert', async () => {
    const caseId = 'cmxabcdef1234567890123456'
    mockDb.supportCase.findUnique.mockResolvedValue({
      id: caseId,
      stakeholderId: 'agent_1',
      subject: 'Cannot export PDF',
      status: 'OPEN',
      assistantHandedOffAt: new Date('2026-12-04T04:00:00Z'),
      stakeholder: { id: 'agent_1', name: 'Rachel Tan', email: 'rachel@era.sg', country: 'SG' },
    })
    mockDb.stakeholder.findFirst.mockResolvedValue({ id: 'admin_1' })
    mockDb.$transaction.mockImplementation(async (fn: (tx: typeof mockDb) => Promise<unknown>) => {
      mockDb.supportMessage.create.mockResolvedValue({
        id: 'msg_staff_1',
        caseId,
        author: 'STAFF',
        body: 'Fixed! Please try again.',
        createdAt: new Date('2026-12-04T06:00:00Z'),
      })
      mockDb.supportCase.update.mockResolvedValue({ id: caseId, status: 'PENDING' })
      mockDb.notification.create.mockResolvedValue({ id: 'notif_1' })
      return fn(mockDb)
    })

    const res = await handleTelegramSupportUpdate({
      message: {
        message_id: 42,
        chat: { id: 147730361, type: 'private' },
        from: { id: 147730361, is_bot: false },
        text: 'Fixed! Please try again.',
        reply_to_message: {
          message_id: 41,
          from: { id: 8539196829, is_bot: true },
          text: `Support: needs you (bug)\nCase: ${caseId}\nFrom: Rachel Tan`,
        },
      },
    })

    expect(res).toEqual({ handled: true, action: 'reply_inline' })
    expect(mockDb.supportMessage.create).toHaveBeenCalledWith({
      data: {
        caseId,
        author: 'STAFF',
        authorId: 'admin_1',
        body: 'Fixed! Please try again.',
      },
    })
    expect(mockScheduleNotifications).toHaveBeenCalledTimes(1)
    const sentText = mockPostTelegramMessage.mock.calls[0][1] as string
    expect(sentText).toContain(`Sent staff reply to <b>Rachel Tan</b> (Case: <code>${caseId}</code>)`)
    expect(sentText).not.toContain('\u2014')
    expect(sentText).not.toContain('\u00B7')
  })

  it('supports /errors, /brief, /sla, /health, and in-place callback edits without em dashes or middle dots', async () => {
    mockDb.errorEvent.groupBy.mockResolvedValue([
      {
        source: 'IOS',
        name: 'StorageUploadException',
        fingerprint: 'fp_1',
        _count: { _all: 4 },
        _max: { occurredAt: new Date() },
      },
    ])
    mockDb.adminAiDigest.findFirst.mockResolvedValue({
      id: 'dig_1',
      model: 'gpt-5.4-mini',
      summary: 'Support self-serve held at 85% and check-in completion rose.',
      highlights: {
        healthStatus: 'healthy',
        topWins: ['Zero failed uploads'],
        risksAndDropoffs: ['2 slow PDF exports'],
        recommendedActions: ['Check bedroom mark rendering'],
      },
      createdAt: new Date('2026-12-04T01:00:00Z'),
    })
    mockListSlaWatchlist.mockResolvedValue([
      {
        caseId: 'cmx1234567890abcdef',
        subject: 'Duplicate charge',
        agentName: 'Rachel Tan',
        agentEmail: 'rachel@era.sg',
        handoffReason: 'billing',
        urgent: true,
        waitMinutes: 1560,
        waitHours: 26,
        tier: '24h',
        alertDue: '24h',
      },
    ])
    mockGetTelegramBotHealth.mockResolvedValue({
      status: 'healthy',
      configured: true,
      botUsername: 'kivilo_bot',
      botId: 8539196829,
      chatId: '147730361',
      allowedUserIdsCount: 1,
      aiLogEnabled: true,
      webhookSecretSet: true,
      expectedWebhookUrl: 'https://my.kivilo.app/api/telegram/support-webhook',
      actualWebhookUrl: 'https://my.kivilo.app/api/telegram/support-webhook',
      webhookMatches: true,
      pendingUpdateCount: 0,
      maxConnections: 40,
      ipAddress: '216.150.1.65',
      lastErrorDate: null,
      lastErrorMessage: null,
      commandsCount: 9,
      commandsSynced: true,
      cronSchedule: 'Hourly at :37 UTC',
      dailyBriefSchedule: 'Daily 09:00 SGT',
      checkedAt: '2026-12-04T07:00:00.000Z',
    })

    for (const [cmd, expectedAction] of [
      ['/errors', 'errors'],
      ['/brief', 'brief'],
      ['/sla', 'sla'],
      ['/health', 'health'],
    ] as const) {
      const res = await handleTelegramSupportUpdate({
        message: {
          message_id: 60,
          chat: { id: 147730361, type: 'private' },
          from: { id: 147730361, is_bot: false },
          text: cmd,
        },
      })
      expect(res).toEqual({ handled: true, action: expectedAction })
    }

    for (const call of mockPostTelegramMessage.mock.calls) {
      const text = call[1] as string
      expect(text).not.toContain('\u2014')
      expect(text).not.toContain('\u2013')
      expect(text).not.toContain('\u00B7')
      expect(call[2]).toMatchObject({ parseMode: 'HTML' })
    }

    // In-place callback edit for inbox filtering
    mockDb.supportCase.count.mockResolvedValueOnce(1).mockResolvedValueOnce(1)
    mockDb.supportCase.findMany.mockResolvedValue([])
    const cbRes = await handleTelegramSupportUpdate({
      callback_query: {
        id: 'cb_inbox',
        from: { id: 147730361, is_bot: false },
        message: { message_id: 77, chat: { id: 147730361, type: 'private' }, text: 'Support Inbox' },
        data: 'inbox:open:0',
      },
    })
    expect(cbRes).toEqual({ handled: true, action: 'inbox' })
    expect(mockEditTelegramMessage).toHaveBeenCalledWith(
      { token: '12345:bot-token', chatId: '147730361' },
      77,
      expect.stringContaining('<b>Support Inbox (Open)</b>'),
      expect.objectContaining({ parseMode: 'HTML' }),
    )

    const help = buildHelpPayload()
    expect(help.text).not.toContain('\u2014')
    expect(help.text).not.toContain('\u00B7')
  })
})
