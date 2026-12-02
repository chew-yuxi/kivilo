import { describe, expect, it, vi, beforeEach } from 'vitest'

const { afterMock, deliverPushOutbox, queueRenewalReminders, findManyCases, findManyNotifications } = vi.hoisted(() => ({
  afterMock: vi.fn(),
  deliverPushOutbox: vi.fn(async () => ({ attempted: 0, sent: 0, failed: [] })),
  queueRenewalReminders: vi.fn(async () => {}),
  findManyCases: vi.fn(async () => []),
  findManyNotifications: vi.fn(async () => []),
}))

vi.mock('next/server', () => ({ after: afterMock }))
vi.mock('@/lib/push', () => ({ deliverPushOutbox }))
vi.mock('@/lib/renewals', () => ({ queueRenewalReminders }))
vi.mock('@/lib/db', () => ({
  db: {
    maintenanceCase: { findMany: findManyCases },
    notification: { findMany: findManyNotifications },
  },
}))
vi.mock('@/lib/notification-recipients', () => ({
  activeNotificationRecipients: vi.fn(async () => []),
  notificationCanBeDelivered: vi.fn(async () => true),
}))

import { scheduleNotificationDelivery } from './notification-outbox'

describe('scheduleNotificationDelivery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('schedules immediate outbox delivery inside a Next request scope', async () => {
    const callbacks: (() => Promise<void> | void)[] = []
    afterMock.mockImplementation((fn: () => Promise<void> | void) => {
      callbacks.push(fn)
    })

    scheduleNotificationDelivery(10)
    expect(afterMock).toHaveBeenCalledTimes(1)
    expect(deliverPushOutbox).not.toHaveBeenCalled()

    await callbacks[0]()
    expect(queueRenewalReminders).toHaveBeenCalledTimes(1)
    expect(findManyNotifications).toHaveBeenCalledWith(expect.objectContaining({ take: 10 }))
    expect(deliverPushOutbox).toHaveBeenCalledWith(10)
  })

  it('no-ops cleanly outside a Next request scope (Vitest / scripts)', () => {
    afterMock.mockImplementationOnce(() => {
      throw new Error('`after` was called outside a request scope.')
    })

    expect(() => scheduleNotificationDelivery(10)).not.toThrow()
  })
})
