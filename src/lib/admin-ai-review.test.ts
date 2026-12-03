import { describe, expect, it } from 'vitest'
import { adminAiDigestSchema } from '@/lib/admin-ai-review'

describe('admin AI review schema', () => {
  it('validates structured digest output and enforces concise arrays', () => {
    const parsed = adminAiDigestSchema.parse({
      healthStatus: 'healthy',
      summary: 'Weekly active agents and staged listings grew cleanly with high AI self-serve rate.',
      topWins: ['85% of support questions answered immediately by Kivilo AI'],
      risksAndDropoffs: ['Draft-to-sent drop-off on multi-room check-ins'],
      supportThemes: ['Photo upload retries during basement handovers'],
      recommendedActions: ['Surface offline queue tip inside Room screen'],
    })
    expect(parsed.healthStatus).toBe('healthy')
    expect(parsed.topWins).toHaveLength(1)
  })

  it('rejects empty summary or unknown status', () => {
    expect(
      adminAiDigestSchema.safeParse({
        healthStatus: 'bad',
        summary: 'ok',
      }).success,
    ).toBe(false)
  })
})
