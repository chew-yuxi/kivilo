import { describe, expect, it, vi } from 'vitest'
import { acceptedLocale, messages, parseLocale } from '@/lib/i18n'
import { en } from '@/lib/i18n/en'
import { th } from '@/lib/i18n/th'
import { zh } from '@/lib/i18n/zh'
import { refusalText } from '@/lib/i18n/refusals'
import { signatureRequestEmail, signedCopyEmail } from '@/lib/email'

describe('choosing a language', () => {
  it('serves English for stored preferences and browser languages while the pilot is closed', () => {
    vi.stubEnv('NEXT_PUBLIC_KIVILO_LANGUAGE_PILOT', 'false')
    try {
      expect(parseLocale('zh')).toBeNull()
      expect(acceptedLocale('th-TH,en;q=0.8')).toBe('en')
      expect(messages('th').party.LANDLORD).toBe('Landlord')
    } finally {
      vi.unstubAllEnvs()
    }
  })
  it('reads the first language Kivilo speaks from Accept-Language', () => {
    expect(acceptedLocale('ja-JP,zh-Hans-SG;q=0.9,en;q=0.8')).toBe('zh')
    expect(acceptedLocale('th-TH')).toBe('th')
    expect(acceptedLocale('fr-FR,de')).toBeNull()
    expect(acceptedLocale(null)).toBeNull()
  })

  it('treats a stored language it does not know, or none, as English', () => {
    expect(parseLocale('ms')).toBeNull()
    expect(messages(null).party.LANDLORD).toBe('Landlord')
    expect(messages('ms').party.LANDLORD).toBe('Landlord')
    expect(messages('zh').party.LANDLORD).toBe('房东')
  })
})

describe('emails in the reader’s language', () => {
  it('asks a Chinese reader to sign in Chinese, keeping the link', () => {
    const { subject, text, html } = signatureRequestEmail({
      id: 'row', recipientName: 'Tan Wei Ming', role: 'landlord', reportKind: 'CHECK_IN',
      address: '2 Marina Boulevard', from: { agent: 'Alaric Yeo', agency: 'Harbourline Realty' },
      link: 'https://kivilo.test/sign/abc?email=tan%40example.com',
    }, messages('zh'))
    expect(subject).toBe('请查看并签署2 Marina Boulevard 的入住检查报告')
    expect(text).toContain('Harbourline Realty 的 Alaric Yeo')
    expect(text).toContain('https://kivilo.test/sign/abc?email=tan%40example.com')
    expect(html).toContain('查看并签署')
  })

  it('dates a Thai signed copy in the Gregorian year, Singapore time', () => {
    const { text } = signedCopyEmail({
      id: 'row', recipientName: 'Priya', reportKind: 'CHECK_OUT', address: '2 Marina Boulevard',
      signatures: [{ name: 'Priya', role: 'TENANT', signedAt: new Date('2026-10-16T02:00:00Z') }],
    }, { filename: 'Report.pdf', content: Buffer.from('%PDF') }, messages('th'))
    expect(text).toContain('ผู้เช่า: Priya ลงนามเมื่อ')
    expect(text).toContain('2026')
    expect(text).not.toContain('2569')
  })
})

function collectStringsAndFormatters(node: unknown, path: string, out: Array<[string, string]>) {
  if (typeof node === 'string') {
    out.push([path, node])
    return
  }
  if (typeof node === 'function') {
    out.push([path, node.toString()])
    return
  }
  if (Array.isArray(node)) {
    node.forEach((item, index) => collectStringsAndFormatters(item, `${path}[${index}]`, out))
    return
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      collectStringsAndFormatters(value, `${path}.${key}`, out)
    }
  }
}

describe('catalog punctuation and team refusals', () => {
  it('omits em dashes, en dashes, and middots from every catalog entry', () => {
    const banned = /[\u2014\u2013\u00b7]/
    for (const [name, catalog] of Object.entries({ en, zh, th })) {
      const entries: Array<[string, string]> = []
      collectStringsAndFormatters(catalog, name, entries)
      const hits = entries.filter(([, text]) => banned.test(text)).map(([path]) => path)
      expect(hits).toEqual([])
    }
  })

  it('translates every known agency refusal in zh and th', () => {
    const knownMessages = [
      'A landlord or tenant cannot be assigned as an agent on their own tenancy.',
      'A tenancy already assigned to a team cannot be moved to another team.',
      'An invitation is already pending. Use Resend invitation if needed.',
      'Choose a responsible lead agent.',
      'Choose a team before assigning team members.',
      'Choose active members of this team.',
      'Choose an active team member to take over this person’s properties.',
      'Make another active member an owner before removing the last owner.',
      'Make another member an owner of each team you own before requesting account deletion.',
      'Only a team owner can change ownership.',
      'The new lead cannot be a landlord or tenant on one of these tenancies.',
      'This invitation has expired. Ask a team manager to send it again.',
      'This person has already joined the team.',
      'This person has team-wide access as an owner or manager. Change their team role to remove that access.',
      'This person is already a team member.',
      'This team member must accept an invitation before being assigned work.',
      'This tenancy’s team changed. Refresh and try again.',
      'Use Remove member to remove an active team member.',
      'Wait for the invitation to be accepted before changing this role.',
      'This team needs another paid seat. Ask its billing manager to add a seat before accepting.',
      'This member manages the team’s paid subscription. Cancel it and wait until it ends before removing their billing access.',
    ]
    for (const message of knownMessages) {
      const translatedZh = refusalText(message, zh)
      const translatedTh = refusalText(message, th)
      expect(translatedZh).not.toBe(message)
      expect(translatedTh).not.toBe(message)
      expect(translatedZh).not.toBe(translatedTh)
    }
  })
})
