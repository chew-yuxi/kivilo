import { describe, expect, it } from 'vitest'
import { relevantSupportEntries, KIVILO_GUIDES } from '@/lib/guides-catalog'
import { deriveSupportSubject } from '@/lib/support'
import { endsLikeASentence, repeatsEarlierReply } from '@/lib/support-ai'
import { stripEmDashes } from '@/lib/ai-provider'

describe('guides catalog and Teasa-ported support engine', () => {
  it('provides 10 non-empty guides with zero em dashes', () => {
    expect(KIVILO_GUIDES).toHaveLength(10)
    for (const guide of KIVILO_GUIDES) {
      expect(guide.steps.length).toBeGreaterThanOrEqual(3)
      const combined = [guide.title, guide.summary, ...guide.steps, ...guide.tips].join(' ')
      expect(combined).not.toContain('\u2014')
    }
  })

  it('retrieves virtual staging guides despite typos via edit-distance matching', () => {
    const matches = relevantSupportEntries('virtul stagin credts for hdb')
    expect(matches.length).toBeGreaterThan(0)
    expect(matches.some((m) => m.slug === 'marketing-virtual-staging' || m.slug === 'staging-credits-billing')).toBe(true)
  })

  it('retrieves handover guides for check-out baseline questions', () => {
    const matches = relevantSupportEntries('check-out baseline frozen after send')
    expect(matches.some((m) => m.slug === 'handover-check-in-out')).toBe(true)
  })

  it('derives clean 80-char subjects and checks repeat/sentence guards', () => {
    expect(deriveSupportSubject('Line one   here\nLine two')).toBe('Line one here')
    expect(deriveSupportSubject('a'.repeat(95)).length).toBe(80)
    expect(endsLikeASentence('Done!')).toBe(true)
    expect(endsLikeASentence('Hmm, looks like')).toBe(false)

    const repeated =
      'Open the Marketing tab, select your property, upload photos with Auto room enabled, choose Modern Condo quality, and tap Stage now.'
    expect(
      repeatsEarlierReply(repeated, [{ author: 'ASSISTANT', body: repeated }]),
    ).toBe(true)
    expect(
      repeatsEarlierReply('Open Support in Settings to chat.', [{ author: 'ASSISTANT', body: repeated }]),
    ).toBe(false)
  })

  it('strips em dashes cleanly across nested AI JSON outputs', () => {
    const cleaned = stripEmDashes({
      reply: 'Hello \u2014 try opening Settings',
      items: ['Step 1 \u2014 done'],
    }) as { reply: string; items: string[] }
    expect(cleaned.reply).not.toContain('\u2014')
    expect(cleaned.items[0]).not.toContain('\u2014')
  })
})
