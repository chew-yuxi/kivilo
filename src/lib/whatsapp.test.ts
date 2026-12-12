import { describe, expect, it } from 'vitest'
import {
  buildSigningUrl,
  buildWhatsAppShareUrl,
  completedReportWhatsAppMessage,
  completedReportWhatsAppUrl,
  listingBlastWhatsAppMessage,
  listingBlastWhatsAppUrl,
  partyInviteWhatsAppMessage,
  partyInviteWhatsAppUrl,
  signingInviteWhatsAppMessage,
  signingInviteWhatsAppUrl,
} from '@/lib/whatsapp'

const FORBIDDEN_PUNCTUATION = /[\u2014\u2013\u00b7]|--/

describe('whatsapp share helpers', () => {
  it('encodes arbitrary text safely into a wa.me URL', () => {
    const href = buildWhatsAppShareUrl('  Hello & welcome #08-12?  ')
    expect(href.startsWith('https://wa.me/?text=')).toBe(true)
    const parsed = new URL(href)
    expect(parsed.origin).toBe('https://wa.me')
    expect(parsed.searchParams.get('text')).toBe('Hello & welcome #08-12?')
  })

  it('builds signing URLs with optional email and positive round', () => {
    expect(
      buildSigningUrl({
        origin: 'https://my.kivilo.app',
        inspectionId: 'insp_123',
        email: 'alex@example.com',
        round: 2,
      }),
    ).toBe('https://my.kivilo.app/sign/insp_123?email=alex%40example.com&round=2')

    expect(
      buildSigningUrl({
        origin: '',
        inspectionId: 'insp_123',
        email: null,
        round: 0,
      }),
    ).toBe('https://my.kivilo.app/sign/insp_123')

    expect(
      buildSigningUrl({
        origin: 'javascript:alert(1)',
        inspectionId: 'insp_123',
      }),
    ).toBe('https://my.kivilo.app/sign/insp_123')

    expect(
      buildSigningUrl({
        origin: 'ftp://evil.example',
        inspectionId: 'insp_123',
      }),
    ).toBe('https://my.kivilo.app/sign/insp_123')

    expect(
      buildSigningUrl({
        origin: 'http://not a url',
        inspectionId: 'insp_123',
      }),
    ).toBe('https://my.kivilo.app/sign/insp_123')
  })

  it('formats signing invite messages for check-in and check-out reports', () => {
    const checkInMsg = signingInviteWhatsAppMessage({
      recipientName: 'Alex Lim',
      role: 'LANDLORD',
      address: 'Apartment 08-12, Linden Court',
      reportKind: 'CHECK_IN',
      signingUrl: 'https://my.kivilo.app/sign/insp_1?email=alex%40example.com',
    })
    expect(checkInMsg).toContain('Hi Alex Lim, your check-in condition report for Apartment 08-12, Linden Court')
    expect(checkInMsg).toContain('https://my.kivilo.app/sign/insp_1?email=alex%40example.com')
    expect(checkInMsg).not.toMatch(FORBIDDEN_PUNCTUATION)

    const checkOutUrl = signingInviteWhatsAppUrl({
      address: '10 Orchard Turn #12-04',
      reportKind: 'CHECK_OUT',
      signingUrl: 'https://my.kivilo.app/sign/insp_2',
    })
    const decoded = new URL(checkOutUrl).searchParams.get('text') ?? ''
    expect(decoded).toContain('Hi, your check-out condition report for 10 Orchard Turn #12-04')
    expect(decoded).not.toMatch(FORBIDDEN_PUNCTUATION)
  })

  it('formats completed signed report share links', () => {
    const message = completedReportWhatsAppMessage({
      address: 'Apartment 08-12, Linden Court',
      reportKind: 'CHECK_IN',
      reportUrl: 'https://my.kivilo.app/reports/tok_abc',
    })
    expect(message).toBe(
      'Here is the signed check-in condition report for Apartment 08-12, Linden Court on Kivilo: https://my.kivilo.app/reports/tok_abc',
    )
    expect(message).not.toMatch(FORBIDDEN_PUNCTUATION)

    const fallbackUrl = completedReportWhatsAppUrl({
      reportUrl: 'https://my.kivilo.app/reports/tok_xyz',
    })
    expect(new URL(fallbackUrl).searchParams.get('text')).toBe(
      'Here is the signed condition report on Kivilo: https://my.kivilo.app/reports/tok_xyz',
    )
  })

  it('formats landlord and tenant app invites with kivilo.app/app and my.kivilo.app/login', () => {
    const landlordMessage = partyInviteWhatsAppMessage({
      role: 'LANDLORD',
      partyName: 'Alex Lim',
      partyEmail: 'alex@example.com',
      address: 'Apartment 08-12, Linden Court',
    })
    expect(landlordMessage).toContain('Homes I own')
    expect(landlordMessage).toContain('https://kivilo.app/app')
    expect(landlordMessage).toContain('https://my.kivilo.app/login')
    expect(landlordMessage).not.toMatch(FORBIDDEN_PUNCTUATION)

    const tenantUrl = partyInviteWhatsAppUrl({
      role: 'TENANT',
      partyName: 'Jim Tan',
      partyEmail: 'jim@example.com',
      address: 'Apartment 08-12, Linden Court',
    })
    const decoded = new URL(tenantUrl).searchParams.get('text') ?? ''
    expect(decoded).toContain('Homes I rent')
    expect(decoded).toContain('jim@example.com')
    expect(decoded).not.toMatch(FORBIDDEN_PUNCTUATION)
  })

  it('formats marketing listing blast shares without duplicating matching title and address', () => {
    const rentMessage = listingBlastWhatsAppMessage({
      address: 'Apartment 08-12, Linden Court',
      title: 'Bright 2-bedder near MRT',
      listingType: 'RENT',
      listingUrl: 'https://my.kivilo.app/l/linden-0812?src=whatsapp',
    })
    expect(rentMessage).toBe(
      'For rent: Bright 2-bedder near MRT (Apartment 08-12, Linden Court). View photos, floor plan and full details on Kivilo: https://my.kivilo.app/l/linden-0812?src=whatsapp',
    )
    expect(rentMessage).not.toMatch(FORBIDDEN_PUNCTUATION)

    const dedupedUrl = listingBlastWhatsAppUrl({
      address: 'Apartment 08-12, Linden Court',
      title: 'Apartment 08-12, Linden Court',
      listingType: 'SALE',
      listingUrl: 'https://my.kivilo.app/l/linden-0812',
    })
    const decoded = new URL(dedupedUrl).searchParams.get('text') ?? ''
    expect(decoded).toBe(
      'For sale: Apartment 08-12, Linden Court. View photos, floor plan and full details on Kivilo: https://my.kivilo.app/l/linden-0812',
    )
    expect(decoded).not.toMatch(FORBIDDEN_PUNCTUATION)
  })
})
