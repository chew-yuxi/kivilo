import { existsSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  relevantSupportEntries,
  KIVILO_GUIDES,
  KIVILO_SUPPORT_PLAYBOOK,
} from '@/lib/guides-catalog'
import { deriveSupportSubject } from '@/lib/support'
import { endsLikeASentence, repeatsEarlierReply } from '@/lib/support-ai'
import { configuredAiRoutes, stripEmDashes } from '@/lib/ai-provider'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('guides catalog and Teasa-ported support engine', () => {
  it('provides 10 non-empty guides and 6 FAQs with real disk images and zero forbidden punctuation', () => {
    expect(KIVILO_GUIDES).toHaveLength(10)
    const guideSlugs = new Set(KIVILO_GUIDES.map((g) => g.slug))

    for (const guide of KIVILO_GUIDES) {
      expect(guide.steps.length).toBeGreaterThanOrEqual(3)
      expect(guide.thumb).toMatch(/^\/guides\/.+-thumb\.jpg$/)
      expect(existsSync(path.join(process.cwd(), 'public', guide.thumb.slice(1)))).toBe(true)
      expect(guide.image).toMatch(/^\/guides\/.+\.jpg$/)
      expect(existsSync(path.join(process.cwd(), 'public', guide.image.slice(1)))).toBe(true)
      expect(guide.imageCaption.trim().length).toBeGreaterThan(10)
      const combined = [
        guide.title,
        guide.summary,
        guide.imageCaption,
        ...guide.steps,
        ...guide.tips,
      ].join(' ')
      expect(combined).not.toContain('\u2014')
      expect(combined).not.toContain('\u2013')
      expect(combined).not.toContain('\u00b7')
    }

    expect(KIVILO_SUPPORT_PLAYBOOK).toHaveLength(6)
    for (const faq of KIVILO_SUPPORT_PLAYBOOK) {
      expect(guideSlugs.has(faq.guideSlug)).toBe(true)
      expect(faq.image).toMatch(/^\/guides\/.+\.jpg$/)
      expect(existsSync(path.join(process.cwd(), 'public', faq.image.slice(1)))).toBe(true)
      expect(faq.imageCaption.trim().length).toBeGreaterThan(10)
      const combined = [faq.question, faq.answer, faq.imageCaption].join(' ')
      expect(combined).not.toContain('\u2014')
      expect(combined).not.toContain('\u2013')
      expect(combined).not.toContain('\u00b7')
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

  it('routes support and admin review strictly through Gemini and ignores Based AI or Anthropic keys', () => {
    vi.stubEnv('BASED_AI_API_KEY', 'based-secret')
    vi.stubEnv('ANTHROPIC_API_KEY', 'anthropic-secret')
    vi.stubEnv('GEMINI_API_KEY', '')
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '')

    expect(configuredAiRoutes('support')).toEqual([])
    expect(configuredAiRoutes('admin_review')).toEqual([])

    vi.stubEnv('GEMINI_API_KEY', 'gemini-secret')
    expect(configuredAiRoutes('support')).toEqual([
      { kind: 'gemini', apiKey: 'gemini-secret', model: 'gemini-3.5-flash-lite' },
    ])
    expect(configuredAiRoutes('admin_review')).toEqual([
      { kind: 'gemini', apiKey: 'gemini-secret', model: 'gemini-3.5-flash-lite' },
    ])

    vi.stubEnv('GEMINI_SUPPORT_MODEL', 'gemini-3.5-flash')
    vi.stubEnv('GEMINI_ADMIN_REVIEW_MODEL', 'gemini-3.1-pro-preview')
    expect(configuredAiRoutes('support')).toEqual([
      { kind: 'gemini', apiKey: 'gemini-secret', model: 'gemini-3.5-flash' },
    ])
    expect(configuredAiRoutes('admin_review')).toEqual([
      { kind: 'gemini', apiKey: 'gemini-secret', model: 'gemini-3.1-pro-preview' },
    ])
  })
})
