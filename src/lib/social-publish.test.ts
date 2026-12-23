import { randomBytes } from 'node:crypto'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockPropertyFindFirst,
  mockPropertyFindUnique,
  mockPropertyListingFindUnique,
  mockTenancyFindMany,
  mockAccountDeletionFindFirst,
  mockCeaAgreementFindMany,
  mockSocialChannelFindMany,
  mockSocialChannelFindFirst,
  mockSocialChannelUpsert,
  mockSocialChannelDeleteMany,
  mockPlacementUpsert,
  mockPlacementUpdate,
  mockPlacementFindUnique,
  mockPlacementFindFirst,
  mockPlacementFindUniqueOrThrow,
  mockTransaction,
  mockQueryRaw,
  mockRecordEvent,
  mockLoadFlyerData,
} = vi.hoisted(() => ({
  mockPropertyFindFirst: vi.fn(),
  mockPropertyFindUnique: vi.fn(),
  mockPropertyListingFindUnique: vi.fn(),
  mockTenancyFindMany: vi.fn(),
  mockAccountDeletionFindFirst: vi.fn(),
  mockCeaAgreementFindMany: vi.fn(),
  mockSocialChannelFindMany: vi.fn(),
  mockSocialChannelFindFirst: vi.fn(),
  mockSocialChannelUpsert: vi.fn(),
  mockSocialChannelDeleteMany: vi.fn(),
  mockPlacementUpsert: vi.fn(),
  mockPlacementUpdate: vi.fn(),
  mockPlacementFindUnique: vi.fn(),
  mockPlacementFindFirst: vi.fn(),
  mockPlacementFindUniqueOrThrow: vi.fn(),
  mockTransaction: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockLoadFlyerData: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    property: { findFirst: mockPropertyFindFirst, findUnique: mockPropertyFindUnique },
    propertyListing: { findUnique: mockPropertyListingFindUnique },
    tenancy: { findMany: mockTenancyFindMany },
    accountDeletionRequest: { findFirst: mockAccountDeletionFindFirst },
    ceaAgencyAgreement: { findMany: mockCeaAgreementFindMany },
    agentSocialChannel: {
      findMany: mockSocialChannelFindMany,
      findFirst: mockSocialChannelFindFirst,
      upsert: mockSocialChannelUpsert,
      deleteMany: mockSocialChannelDeleteMany,
    },
    listingPlacement: {
      upsert: mockPlacementUpsert,
      update: mockPlacementUpdate,
      findUnique: mockPlacementFindUnique,
      findFirst: mockPlacementFindFirst,
      findUniqueOrThrow: mockPlacementFindUniqueOrThrow,
    },
    $transaction: mockTransaction,
  },
}))

vi.mock('@/lib/property-history', () => ({
  recordEvent: mockRecordEvent,
}))

vi.mock('@/lib/listing-flyer-pdf', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/listing-flyer-pdf')>()
  return {
    ...actual,
    loadListingFlyerData: mockLoadFlyerData,
  }
})

import {
  buildSocialCaption,
  ConflictError,
  decryptSocialToken,
  deleteAgentSocialChannel,
  deleteFromFacebookPage,
  deleteFromTelegramChannel,
  encodeSocialPlacementNote,
  encryptSocialToken,
  listAgentSocialChannels,
  missingStatutoryIdentityFields,
  parseSocialPlacementChannelKey,
  parseSocialPlacementNote,
  postToFacebookPage,
  postToInstagramPro,
  postToTelegramChannel,
  publishListingToSocialChannel,
  sanitizeProviderErrorMessage,
  socialPlacementChannelKey,
  SocialPublishError,
  upsertAgentSocialChannel,
  validateExternalTargetId,
  withdrawSocialPlacement,
} from '@/lib/social-publish'
import type { ListingFlyerData } from '@/lib/listing-flyer-pdf'

const originalSocialKeys = process.env.SOCIAL_CHANNEL_KEYS
const originalCddKeys = process.env.CDD_ID_KEYS

function genKey(): string {
  return randomBytes(32).toString('base64')
}

async function tinyJpeg(): Promise<Buffer> {
  return sharp({ create: { width: 120, height: 90, channels: 3, background: { r: 30, g: 80, b: 140 } } })
    .jpeg({ quality: 80 })
    .toBuffer()
}

function sampleFlyer(overrides: Partial<ListingFlyerData> = {}): ListingFlyerData {
  return {
    propertyId: 'prop_1',
    listingId: 'list_1',
    slug: 'marina-one-9999',
    title: 'High-Floor 2-Bedroom at Marina One',
    country: 'SG',
    listingType: 'RENT',
    askingPrice: 5800,
    line1: '21 Marina Way',
    unit: '#22-08',
    postalCode: '018978',
    floorLevel: 'HIGH_FLOOR',
    hideUnitNumber: true,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1055,
    furnishing: 'FULLY_FURNISHED',
    availableFrom: '2027-01-10',
    description: 'Bright living room overlooking garden courtyard.',
    agentName: 'Rachel Tan',
    agentCea: 'R012345A',
    whatsappNumber: '+65 9123 4567',
    agencyName: 'Harbour Realty Pte Ltd',
    agencyLicence: 'L3009999Z',
    agencyPhone: '+65 6123 4567',
    publicUrl: 'https://my.kivilo.app/l/marina-one-9999',
    cobrokeUrl: 'https://my.kivilo.app/l/cb/token-123',
    photos: [],
    floorPlan: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.SOCIAL_CHANNEL_KEYS = `v1:${genKey()}`
  delete process.env.CDD_ID_KEYS
  mockAccountDeletionFindFirst.mockResolvedValue(null)
  mockCeaAgreementFindMany.mockResolvedValue([])
  mockPropertyFindUnique.mockResolvedValue({ agencyId: null })
  mockPropertyListingFindUnique.mockResolvedValue({ propertyId: 'prop_1' })
  mockTenancyFindMany.mockResolvedValue([])
  mockPlacementFindUnique.mockResolvedValue(null)
  mockQueryRaw.mockResolvedValue([])
  mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      $queryRaw: mockQueryRaw,
      property: { findFirst: mockPropertyFindFirst, findUnique: mockPropertyFindUnique },
      propertyListing: { findUnique: mockPropertyListingFindUnique },
      tenancy: { findMany: mockTenancyFindMany },
      accountDeletionRequest: { findFirst: mockAccountDeletionFindFirst },
      listingPlacement: {
        upsert: mockPlacementUpsert,
        update: mockPlacementUpdate,
        findUnique: mockPlacementFindUnique,
        findFirst: mockPlacementFindFirst,
      },
    }),
  )
})

afterEach(() => {
  if (originalSocialKeys === undefined) delete process.env.SOCIAL_CHANNEL_KEYS
  else process.env.SOCIAL_CHANNEL_KEYS = originalSocialKeys
  if (originalCddKeys === undefined) delete process.env.CDD_ID_KEYS
  else process.env.CDD_ID_KEYS = originalCddKeys
})

describe('AES-256-GCM social token encryption', () => {
  it('encrypts and decrypts tokens cleanly and supports key rotation', () => {
    const key1 = genKey()
    const key2 = genKey()
    process.env.SOCIAL_CHANNEL_KEYS = `v1:${key1}`

    const token = '123456789:AAH_super_secret_telegram_bot_token'
    const sealed = encryptSocialToken(token)
    expect(sealed.startsWith('v1.')).toBe(true)
    expect(sealed).not.toContain('AAH_super_secret')
    expect(decryptSocialToken(sealed)).toBe(token)

    // Rotate key: append v2, old v1 still decrypts, new encryptions use v2.
    process.env.SOCIAL_CHANNEL_KEYS = `v1:${key1},v2:${key2}`
    expect(decryptSocialToken(sealed)).toBe(token)
    const sealedV2 = encryptSocialToken(token)
    expect(sealedV2.startsWith('v2.')).toBe(true)
    expect(decryptSocialToken(sealedV2)).toBe(token)

    // Tampering fails authentication tag verification.
    const parts = sealedV2.split('.')
    parts[3] = `${parts[3].slice(0, -2)}AA`
    expect(() => decryptSocialToken(parts.join('.'))).toThrow()
  })
})

describe('validation and caption builder', () => {
  it('validates externalTargetId strictly per provider', () => {
    expect(validateExternalTargetId('TELEGRAM_CHANNEL', '@sg_luxury_rentals')).toBe('@sg_luxury_rentals')
    expect(validateExternalTargetId('TELEGRAM_CHANNEL', '-1001987654321')).toBe('-1001987654321')
    expect(() => validateExternalTargetId('TELEGRAM_CHANNEL', 'not-valid')).toThrow(SocialPublishError)

    expect(validateExternalTargetId('FACEBOOK_PAGE', '10492837465')).toBe('10492837465')
    expect(() => validateExternalTargetId('FACEBOOK_PAGE', '@my_page')).toThrow(SocialPublishError)

    expect(validateExternalTargetId('INSTAGRAM_PRO', '17841405822304914')).toBe('17841405822304914')
    expect(() => validateExternalTargetId('INSTAGRAM_PRO', 'ig_handle')).toThrow(SocialPublishError)
  })

  it('caps Telegram captions cleanly at 1024 chars while preserving statutory attribution', () => {
    const longDesc = 'Spacious waterfront residence with direct MRT access. '.repeat(35)
    const caption = buildSocialCaption(sampleFlyer({ description: longDesc }), {
      maxLength: 1024,
      includeStagingNote: true,
    })
    expect(caption.length).toBeLessThanOrEqual(1024)
    expect(caption).toContain('CEA R012345A')
    expect(caption).toContain('Virtually staged. Furniture shown is illustrative.')
  })

  it('masks private unit numbers in default and custom captions and only skips statutory footer when ALL mandatory identifiers are already present', () => {
    const maskedDefault = buildSocialCaption(
      sampleFlyer({
        title: 'Bright Unit #22-08 at Marina One',
        line1: '21 Marina Way #22-08',
        unit: '#22-08',
        description: 'Visit 22-08 or B-28-05 with views.',
        hideUnitNumber: true,
      }),
    )
    expect(maskedDefault).not.toContain('22-08')
    expect(maskedDefault).not.toContain('B-28-05')

    // Partial registration string (REN12345 alone) MUST NOT suppress the remaining statutory particulars.
    const partialMyFixture = sampleFlyer({
      country: 'MY',
      unit: 'A-12-3',
      agentName: 'Aina Yusof',
      agentCea: 'REN12345',
      whatsappNumber: '+60 12 345 6789',
      agencyName: 'Kuala Lumpur Realty Sdn Bhd',
      agencyLicence: 'E(1)1234',
      agencyPhone: '+60 3 2111 8888',
      hideUnitNumber: true,
    })
    const customPartialOnly = buildSocialCaption(partialMyFixture, {
      customCaption: 'Viewing at #A-12-3 this weekend. Contact Aina (REN12345) for details.',
      includeStagingNote: true,
    })
    expect(customPartialOnly).not.toContain('A-12-3')
    expect(customPartialOnly).toContain('REN12345')
    expect(customPartialOnly).toContain('+60 12 345 6789')
    expect(customPartialOnly).toContain('Firm E(1)1234')
    expect(customPartialOnly).toContain('Office +60 3 2111 8888')
    expect(customPartialOnly).toContain('Virtually staged. Furniture shown is illustrative.')

    // Only when ALL mandatory identifiers (agentCea, agencyLicence, whatsappNumber, and MY agencyPhone)
    // are ALREADY present in body should the statutory footer be skipped.
    const customCompleteMy = buildSocialCaption(partialMyFixture, {
      customCaption:
        'Ampang Condo ready now. Aina Yusof (REN 12345), +60123456789, Kuala Lumpur Realty Sdn Bhd, E(1)1234, office +60321118888.',
      includeStagingNote: false,
    })
    expect(customCompleteMy).not.toContain('Firm E(1)1234')
    expect(customCompleteMy).not.toContain('Office +60 3 2111 8888')

    // SG caption with CEA + Licence but missing mobile phone still appends statutory footer.
    const customSgMissingPhone = buildSocialCaption(sampleFlyer(), {
      customCaption: 'Marina One 2BR! Rachel Tan (R012345A), Harbour Realty L3009999Z.',
    })
    expect(customSgMissingPhone).toContain('+65 9123 4567')

    // Max-length custom captions (1,024 Telegram / 2,200 Meta) that already end with statutory
    // particulars must NEVER lose those particulars when staging disclosure triggers truncation.
    const longSgWithParticulars = `${'Spacious bright high floor unit. '.repeat(35)}Rachel Tan, CEA R012345A, +65 9123 4567, Harbour Realty Pte Ltd, Licence L3009999Z.`
    const truncatedSg = buildSocialCaption(sampleFlyer(), {
      customCaption: longSgWithParticulars,
      maxLength: 1024,
      includeStagingNote: true,
    })
    expect(truncatedSg.length).toBeLessThanOrEqual(1024)
    expect(truncatedSg).toContain('Virtually staged. Furniture shown is illustrative.')
    expect(truncatedSg).toContain('Rachel Tan')
    expect(truncatedSg).toContain('R012345A')
    expect(truncatedSg).toContain('+65 9123 4567')
    expect(truncatedSg).toContain('L3009999Z')

    const longMyWithParticulars = `${'Spacious Mont Kiara condo near schools. '.repeat(60)}Aina Yusof, REN 12345, +60 12 345 6789, Kuala Lumpur Realty Sdn Bhd, E(1)1234, +60 3 2111 8888.`
    const truncatedMy = buildSocialCaption(partialMyFixture, {
      customCaption: longMyWithParticulars,
      maxLength: 2200,
      includeStagingNote: true,
    })
    expect(truncatedMy.length).toBeLessThanOrEqual(2200)
    expect(truncatedMy).toContain('Virtually staged. Furniture shown is illustrative.')
    expect(truncatedMy).toContain('Aina Yusof')
    expect(truncatedMy).toContain('REN12345')
    expect(truncatedMy).toContain('+60 12 345 6789')
    expect(truncatedMy).toContain('E(1)1234')
    expect(truncatedMy).toContain('+60 3 2111 8888')
  })

  it('sanitizes Telegram bot tokens and Meta access tokens on network fetch failures', async () => {
    const secretTg = '123456789:AAH_super_secret_telegram_token_999'
    const secretMeta = 'EAA_super_secret_meta_access_token_xyz'
    const photo = await tinyJpeg()

    const failingTgFetch: typeof fetch = async () => {
      throw new Error(`request to https://api.telegram.org/bot${secretTg}/sendPhoto failed, reason: ETIMEDOUT`)
    }
    await expect(
      postToTelegramChannel({
        token: secretTg,
        chatId: '@sg_deals',
        photoBuffer: photo,
        caption: 'Hello',
        fetchFn: failingTgFetch,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(SocialPublishError)
      expect((err as Error).message).not.toContain(secretTg)
      expect((err as Error).message).toContain('/bot[REDACTED]')
      return true
    })

    const failingMetaFetch: typeof fetch = async () => {
      throw new Error(`fetch failed: https://graph.facebook.com/v21.0/123?access_token=${secretMeta}`)
    }
    await expect(
      postToFacebookPage({
        token: secretMeta,
        pageId: '10492837465',
        photoBuffer: photo,
        caption: 'Hello',
        fetchFn: failingMetaFetch,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(SocialPublishError)
      expect((err as Error).message).not.toContain(secretMeta)
      expect((err as Error).message).toContain('access_token=[REDACTED]')
      return true
    })

    expect(
      sanitizeProviderErrorMessage(`Bearer ${secretMeta} and /bot${secretTg}/deleteMessage`),
    ).not.toContain(secretMeta)
  })

  it('checks 5 SG CEA fields and 6 MY BOVAEP fields', () => {
    expect(missingStatutoryIdentityFields(sampleFlyer())).toEqual([])
    expect(
      missingStatutoryIdentityFields(sampleFlyer({ agentCea: null, agencyLicence: '' })),
    ).toEqual(['agentCea', 'agencyLicence'])
    expect(
      missingStatutoryIdentityFields(sampleFlyer({ country: 'MY', agencyPhone: null })),
    ).toEqual(['agencyPhone'])
  })

  it('roundtrips social placement channel keys cleanly', () => {
    const key = socialPlacementChannelKey('TELEGRAM_CHANNEL', 'ch_123')
    expect(key).toBe('social:telegram:ch_123')
    expect(parseSocialPlacementChannelKey(key)).toEqual({
      provider: 'TELEGRAM_CHANNEL',
      socialChannelId: 'ch_123',
    })
    expect(parseSocialPlacementChannelKey('facebook')).toEqual({
      provider: 'FACEBOOK_PAGE',
      socialChannelId: null,
    })
  })
})

describe('AgentSocialChannel CRUD', () => {
  it('encrypts token on upsert and never returns ciphertext or plaintext in list/upsert responses', async () => {
    const now = new Date('2026-12-23T04:00:00Z')
    mockSocialChannelUpsert.mockResolvedValue({
      id: 'ch_1',
      provider: 'TELEGRAM_CHANNEL',
      displayName: 'SG Co-Broke Channel',
      externalTargetId: '@sg_cobroke_deals',
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })

    const created = await upsertAgentSocialChannel('agent_1', {
      provider: 'TELEGRAM_CHANNEL',
      displayName: 'SG Co-Broke Channel',
      externalTargetId: '@sg_cobroke_deals',
      token: '999999:AAH_secret_bot_token_12345',
    })

    expect(created).not.toHaveProperty('encryptedToken')
    expect(created).not.toHaveProperty('token')
    expect(created.externalTargetId).toBe('@sg_cobroke_deals')

    // Confirm encryptedToken stored in DB is AES-256-GCM ciphertext, not plaintext.
    const upsertArg = mockSocialChannelUpsert.mock.calls[0][0]
    expect(upsertArg.create.stakeholderId).toBe('agent_1')
    expect(upsertArg.create.encryptedToken).toMatch(/^v1\./)
    expect(decryptSocialToken(upsertArg.create.encryptedToken)).toBe('999999:AAH_secret_bot_token_12345')

    mockSocialChannelFindMany.mockResolvedValue([
      {
        id: 'ch_1',
        provider: 'TELEGRAM_CHANNEL',
        displayName: 'SG Co-Broke Channel',
        externalTargetId: '@sg_cobroke_deals',
        enabled: true,
        createdAt: now,
        updatedAt: now,
      },
    ])
    const list = await listAgentSocialChannels('agent_1')
    expect(list).toHaveLength(1)
    expect(list[0]).not.toHaveProperty('encryptedToken')

    mockSocialChannelDeleteMany.mockResolvedValue({ count: 0 })
    await expect(deleteAgentSocialChannel('agent_other', 'ch_1')).rejects.toThrow('Social channel not found')

    mockSocialChannelDeleteMany.mockResolvedValue({ count: 1 })
    await expect(deleteAgentSocialChannel('agent_1', 'ch_1')).resolves.toEqual({ ok: true })
  })

  it('rejects upserting social channels when actor has an active account deletion request', async () => {
    mockAccountDeletionFindFirst.mockResolvedValue({ id: 'del_1' })
    await expect(
      upsertAgentSocialChannel('agent_1', {
        provider: 'TELEGRAM_CHANNEL',
        displayName: 'SG Co-Broke Channel',
        externalTargetId: '@sg_cobroke_deals',
        token: '999999:AAH_secret_bot_token_12345',
      }),
    ).rejects.toMatchObject({ code: 'account_deleting', status: 409 })
    expect(mockSocialChannelUpsert).not.toHaveBeenCalled()
  })
})

describe('Official API Publishers & Withdrawers (injected fetchFn)', () => {
  it('posts photo + capped caption to Telegram and deletes via deleteMessage', async () => {
    const photo = await tinyJpeg()
    let capturedUrl = ''
    let capturedCaption = ''
    let capturedChatId = ''

    const fetchFn: typeof fetch = async (input, init) => {
      capturedUrl = String(input)
      const form = init?.body as FormData
      capturedChatId = String(form.get('chat_id'))
      capturedCaption = String(form.get('caption'))
      expect(form.get('photo')).toBeTruthy()
      return new Response(JSON.stringify({ ok: true, result: { message_id: 778 } }), { status: 200 })
    }

    const res = await postToTelegramChannel({
      token: 'bot-token-123456',
      chatId: '@sg_condo_deals',
      photoBuffer: photo,
      caption: 'A'.repeat(1200),
      fetchFn,
    })

    expect(capturedUrl).toContain('https://api.telegram.org/bot')
    expect(capturedUrl).toContain('/sendPhoto')
    expect(capturedChatId).toBe('@sg_condo_deals')
    expect(capturedCaption.length).toBeLessThanOrEqual(1024)
    expect(res).toEqual({
      externalId: '778',
      externalUrl: 'https://t.me/sg_condo_deals/778',
    })

    // Numeric chat ID returns externalUrl: null
    const numericRes = await postToTelegramChannel({
      token: 'bot-token-123456',
      chatId: '-1001234567890',
      photoBuffer: photo,
      caption: 'Numeric channel test',
      fetchFn,
    })
    expect(numericRes.externalUrl).toBeNull()

    // Withdrawal calls deleteMessage
    let deletedPayload: Record<string, unknown> | null = null
    const deleteFetch: typeof fetch = async (input, init) => {
      expect(String(input)).toContain('/deleteMessage')
      deletedPayload = JSON.parse(String(init?.body))
      return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 })
    }
    await deleteFromTelegramChannel({
      token: 'bot-token-123456',
      chatId: '@sg_condo_deals',
      messageId: '778',
      fetchFn: deleteFetch,
    })
    expect(deletedPayload).toEqual({ chat_id: '@sg_condo_deals', message_id: 778 })
  })

  it('posts photo to Facebook Page and deletes via DELETE /{post_id}', async () => {
    const photo = await tinyJpeg()
    const postFetch: typeof fetch = async (input, init) => {
      expect(String(input)).toBe('https://graph.facebook.com/v21.0/10492837465/photos')
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer fb-page-token-xyz')
      const form = init?.body as FormData
      expect(form.get('message')).toBe('Marina One 2BR For Rent')
      expect(form.get('source')).toBeTruthy()
      return new Response(JSON.stringify({ id: '111', post_id: '10492837465_999' }), { status: 200 })
    }

    const published = await postToFacebookPage({
      token: 'fb-page-token-xyz',
      pageId: '10492837465',
      photoBuffer: photo,
      caption: 'Marina One 2BR For Rent',
      fetchFn: postFetch,
    })
    expect(published).toEqual({
      externalId: '10492837465_999',
      externalUrl: 'https://www.facebook.com/10492837465_999',
    })

    const deleteFetch: typeof fetch = async (input, init) => {
      expect(String(input)).toBe('https://graph.facebook.com/v21.0/10492837465_999')
      expect(init?.method).toBe('DELETE')
      return new Response(JSON.stringify({ success: true }), { status: 200 })
    }
    await expect(
      deleteFromFacebookPage({ token: 'fb-page-token-xyz', postId: '10492837465_999', fetchFn: deleteFetch }),
    ).resolves.toEqual({ ok: true })
  })

  it('publishes to Instagram Pro using two-step media + media_publish API and captures permalink', async () => {
    const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = []
    const igFetch: typeof fetch = async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : null
      calls.push({ url, method, body })
      if (url.endsWith('/media')) {
        return new Response(JSON.stringify({ id: 'creation_555' }), { status: 200 })
      }
      if (url.endsWith('/media_publish')) {
        return new Response(JSON.stringify({ id: 'ig_media_888' }), { status: 200 })
      }
      if (url.includes('/ig_media_888?fields=permalink')) {
        return new Response(
          JSON.stringify({ permalink: 'https://www.instagram.com/p/C9xyz123/' }),
          { status: 200 },
        )
      }
      return new Response('Not found', { status: 404 })
    }

    const res = await postToInstagramPro({
      token: 'ig-token-secret-123',
      igUserId: '17841405822304914',
      imageUrl: 'https://r2.example.com/signed-card.jpg',
      caption: 'Luxury Marina Residence',
      fetchFn: igFetch,
    })

    expect(calls).toHaveLength(3)
    expect(calls[0].url).toBe('https://graph.facebook.com/v21.0/17841405822304914/media')
    expect(calls[0].body?.image_url).toBe('https://r2.example.com/signed-card.jpg')
    expect(calls[1].url).toBe('https://graph.facebook.com/v21.0/17841405822304914/media_publish')
    expect(calls[1].body?.creation_id).toBe('creation_555')
    expect(calls[2].url).toBe('https://graph.facebook.com/v21.0/ig_media_888?fields=permalink')
    expect(calls[2].method).toBe('GET')
    expect(res).toEqual({
      externalId: 'ig_media_888',
      externalUrl: 'https://www.instagram.com/p/C9xyz123/',
    })
  })
})

describe('Orchestrated publishListingToSocialChannel & withdrawSocialPlacement', () => {
  const validChannel = () => ({
    id: 'ch_1',
    provider: 'TELEGRAM_CHANNEL',
    displayName: 'SG Rentals Channel',
    externalTargetId: '@sg_rentals',
    encryptedToken: encryptSocialToken('12345:AAH_valid_token'),
    enabled: true,
  })

  it('rejects account deletion, unpublished drafts, closed listings, missing authority, and preflight blockers before calling provider', async () => {
    const fetchFn = vi.fn()

    // Active account deletion request blocks immediately.
    mockAccountDeletionFindFirst.mockResolvedValueOnce({ id: 'del_1' })
    await expect(
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn }),
    ).rejects.toMatchObject({ code: 'account_deleting', status: 409 })

    // Closed listing rejected.
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: { id: 'list_1', published: false, closedReason: 'RENTED', listingType: 'RENT' },
    })
    mockSocialChannelFindFirst.mockResolvedValue(validChannel())

    await expect(
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn }),
    ).rejects.toMatchObject({ code: 'listing_closed', status: 409 })

    // Unpublished draft rejected.
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: { id: 'list_1', published: false, closedReason: null, listingType: 'RENT', authorityConfirmedAt: new Date() },
    })
    await expect(
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn }),
    ).rejects.toMatchObject({ code: 'listing_not_published', status: 409 })

    // Published listing missing statutory identity rejected.
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: { id: 'list_1', published: true, closedReason: null, listingType: 'RENT', authorityConfirmedAt: new Date() },
    })
    mockLoadFlyerData.mockResolvedValue(sampleFlyer({ agentCea: null, agencyLicence: null }))
    await expect(
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn }),
    ).rejects.toMatchObject({ code: 'statutory_identity_incomplete', status: 409 })

    // Published listing with expired Form 7 and no authorityConfirmedAt rejected.
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: { id: 'list_1', published: true, closedReason: null, listingType: 'RENT', authorityConfirmedAt: null },
    })
    mockLoadFlyerData.mockResolvedValue(sampleFlyer())
    mockCeaAgreementFindMany.mockResolvedValueOnce([
      {
        formCode: 'FORM_7',
        status: 'COMPLETED',
        commencementDate: new Date('2025-01-01T00:00:00Z'),
        expiryDate: new Date('2025-03-31T00:00:00Z'),
      },
    ])
    await expect(
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn }),
    ).rejects.toMatchObject({ code: 'compliance_blocked', status: 409 })

    // Published listing with prohibited copy rejected.
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: {
        id: 'list_1',
        published: true,
        closedReason: null,
        listingType: 'RENT',
        title: 'Marina One 2BR',
        description: 'No agents please, guaranteed returns!',
        authorityConfirmedAt: new Date(),
      },
    })
    mockLoadFlyerData.mockResolvedValue(sampleFlyer({ description: 'No agents please, guaranteed returns!' }))
    await expect(
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn }),
    ).rejects.toMatchObject({ code: 'compliance_blocked', status: 409 })

    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('publishes Bento card to Telegram with complete kind/label placement JSON and logs LISTING_SOCIAL_PUBLISHED', async () => {
    const sampleBuf = await tinyJpeg()
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: {
        id: 'list_1',
        published: true,
        closedReason: null,
        listingType: 'RENT',
        title: 'High-Floor 2-Bedroom at Marina One',
        description: 'Bright living room overlooking garden courtyard.',
        authorityConfirmedAt: new Date('2026-12-20T00:00:00Z'),
      },
    })
    mockSocialChannelFindFirst.mockResolvedValue(validChannel())
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        photos: [
          { id: 'p1', roomLabel: 'Living room', variant: 'STAGED', isVirtuallyStaged: true, buffer: sampleBuf },
        ],
      }),
    )

    const now = new Date('2026-12-23T04:15:00Z')
    mockPlacementUpsert.mockResolvedValue({
      id: 'pl_1',
      listingId: 'list_1',
      channelKey: 'social:telegram:ch_1',
      status: 'LIVE',
      externalId: '9001',
      externalUrl: 'https://t.me/sg_rentals/9001',
      blastedAt: now,
      lastRefreshedAt: now,
      removedAt: null,
      note: 'SG Rentals Channel',
    })

    const fetchFn: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 9001 } }), { status: 200 })

    const result = await publishListingToSocialChannel(
      'prop_1',
      'agent_1',
      { socialChannelId: 'ch_1', assetFormat: 'bento' },
      { fetchFn },
    )

    expect(result.ok).toBe(true)
    expect(result.externalId).toBe('9001')
    expect(result.externalUrl).toBe('https://t.me/sg_rentals/9001')
    expect(result.placement.status).toBe('LIVE')
    expect(result.placement.kind).toBe('social')
    expect(result.placement.label).toBe('SG Rentals Channel')
    expect(result.placement.channelKey).toBe('social:telegram:ch_1')
    expect(mockRecordEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        propertyId: 'prop_1',
        actorId: 'agent_1',
        kind: 'LISTING_SOCIAL_PUBLISHED',
      }),
    )
  })

  it('assetFormat originals strictly skips STAGED photos and rejects if only staged photos exist', async () => {
    const stagedBuf = await tinyJpeg()
    const originalBuf = await sharp({
      create: { width: 140, height: 100, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .jpeg({ quality: 80 })
      .toBuffer()

    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: {
        id: 'list_1',
        published: true,
        closedReason: null,
        listingType: 'RENT',
        title: 'Marina One 2BR',
        description: 'Bright apartment',
        authorityConfirmedAt: new Date(),
      },
    })
    mockSocialChannelFindFirst.mockResolvedValue(validChannel())

    // Only staged photo available -> must refuse, never send staged photo!
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        photos: [
          { id: 'p_staged', roomLabel: 'Living', variant: 'STAGED', isVirtuallyStaged: true, buffer: stagedBuf },
        ],
        originalPhotos: [],
      }),
    )
    const neverCalledFetch = vi.fn()
    await expect(
      publishListingToSocialChannel(
        'prop_1',
        'agent_1',
        { socialChannelId: 'ch_1', assetFormat: 'originals' },
        { fetchFn: neverCalledFetch },
      ),
    ).rejects.toMatchObject({ code: 'social_media_missing', status: 409 })
    expect(neverCalledFetch).not.toHaveBeenCalled()

    // Both staged and original present -> picks original, never includes virtual staging disclosure!
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        photos: [
          { id: 'p_staged', roomLabel: 'Living', variant: 'STAGED', isVirtuallyStaged: true, buffer: stagedBuf },
        ],
        originalPhotos: [
          { id: 'p_orig', roomLabel: 'Living', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: originalBuf },
        ],
      }),
    )
    const now = new Date()
    mockPlacementUpsert.mockResolvedValue({
      id: 'pl_1',
      listingId: 'list_1',
      channelKey: 'social:telegram:ch_1',
      status: 'LIVE',
      externalId: '9100',
      externalUrl: 'https://t.me/sg_rentals/9100',
      blastedAt: now,
      lastRefreshedAt: now,
      removedAt: null,
      note: 'SG Rentals Channel',
    })
    let sentCaption = ''
    let sentPhotoSize = 0
    const origFetch: typeof fetch = async (_input, init) => {
      const form = init?.body as FormData
      sentCaption = String(form.get('caption'))
      const file = form.get('photo') as Blob
      sentPhotoSize = file.size
      return new Response(JSON.stringify({ ok: true, result: { message_id: 9100 } }), { status: 200 })
    }

    const res = await publishListingToSocialChannel(
      'prop_1',
      'agent_1',
      { socialChannelId: 'ch_1', assetFormat: 'originals' },
      { fetchFn: origFetch },
    )
    expect(res.ok).toBe(true)
    expect(sentPhotoSize).toBe(originalBuf.byteLength)
    expect(sentCaption).not.toContain('Virtually staged')
  })

  it('tracks prior externalIds across repeated publishes and deletes ALL tracked posts on withdrawal', async () => {
    const sampleBuf = await tinyJpeg()
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: {
        id: 'list_1',
        published: true,
        closedReason: null,
        listingType: 'RENT',
        title: 'Marina One 2BR',
        description: 'Bright apartment',
        authorityConfirmedAt: new Date(),
      },
    })
    mockSocialChannelFindFirst.mockResolvedValue(validChannel())
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        photos: [{ id: 'p1', roomLabel: 'Living', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: sampleBuf }],
      }),
    )

    // Existing placement already has post 9001 live (and prior post 8999).
    mockPlacementFindUnique.mockResolvedValueOnce({
      externalId: '9001',
      status: 'LIVE',
      note: encodeSocialPlacementNote({ displayName: 'SG Rentals Channel', priorExternalIds: ['8999'] }),
    })

    const now = new Date('2026-12-23T05:00:00Z')
    mockPlacementUpsert.mockImplementation(async (args: { update: { note: string; externalId: string } }) => ({
      id: 'pl_1',
      listingId: 'list_1',
      channelKey: 'social:telegram:ch_1',
      status: 'LIVE',
      externalId: args.update.externalId,
      externalUrl: 'https://t.me/sg_rentals/9002',
      blastedAt: now,
      lastRefreshedAt: now,
      removedAt: null,
      note: args.update.note,
    }))

    const pubFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 9002 } }), { status: 200 })

    const published = await publishListingToSocialChannel(
      'prop_1',
      'agent_1',
      { socialChannelId: 'ch_1', assetFormat: 'bento' },
      { fetchFn: pubFetch },
    )
    const parsedMeta = parseSocialPlacementNote(published.placement.note)
    expect(parsedMeta.displayName).toBe('SG Rentals Channel')
    expect(parsedMeta.priorExternalIds).toEqual(['8999', '9001'])

    // Now withdraw without passing note (matching stopListingMarketing) -> fetches stored note and deletes ALL 3 IDs!
    mockPlacementFindUnique.mockResolvedValueOnce({
      id: 'pl_1',
      note: published.placement.note,
    })
    mockPlacementUpdate.mockResolvedValue({
      id: 'pl_1',
      listingId: 'list_1',
      channelKey: 'social:telegram:ch_1',
      status: 'REMOVED',
      externalId: '9002',
      externalUrl: 'https://t.me/sg_rentals/9002',
      blastedAt: now,
      lastRefreshedAt: now,
      removedAt: now,
      note: 'SG Rentals Channel',
      createdAt: now,
      updatedAt: now,
    })

    const deletedMessageIds: number[] = []
    const delFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { message_id: number }
      deletedMessageIds.push(body.message_id)
      return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 })
    }

    const withdrawn = await withdrawSocialPlacement(
      'agent_1',
      {
        id: 'pl_1',
        listingId: 'list_1',
        channelKey: 'social:telegram:ch_1',
        externalId: '9002',
      },
      { fetchFn: delFetch },
    )

    expect(deletedMessageIds).toEqual([9002, 8999, 9001])
    expect(withdrawn.withdrawn).toBe(true)
    expect(withdrawn.status).toBe('REMOVED')
    expect(withdrawn.kind).toBe('social')
    expect(withdrawn.label).toBe('SG Rentals Channel')
    expect(withdrawn.placement.kind).toBe('social')
    expect(withdrawn.placement.label).toBe('SG Rentals Channel')
  })

  it('rolls back external post and throws 409 ConflictError if listing closes while upload is in flight', async () => {
    const sampleBuf = await tinyJpeg()
    // Initial check sees open & published listing; post-network check inside transaction sees closed SOLD listing!
    mockPropertyFindFirst
      .mockResolvedValueOnce({
        id: 'prop_1',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        listing: {
          id: 'list_1',
          published: true,
          closedReason: null,
          listingType: 'SALE',
          title: 'Marina One 2BR',
          description: 'Bright apartment',
          authorityConfirmedAt: new Date(),
        },
      })
      .mockResolvedValueOnce({
        id: 'prop_1',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        listing: {
          id: 'list_1',
          published: false,
          closedReason: 'SOLD',
          listingType: 'SALE',
        },
      })

    mockSocialChannelFindFirst.mockResolvedValue(validChannel())
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        listingType: 'SALE',
        photos: [{ id: 'p1', roomLabel: 'Living', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: sampleBuf }],
      }),
    )

    const apiCalls: string[] = []
    const raceFetch: typeof fetch = async (input) => {
      const url = String(input)
      apiCalls.push(url)
      if (url.includes('/sendPhoto')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 9555 } }), { status: 200 })
      }
      if (url.includes('/deleteMessage')) {
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 })
      }
      return new Response('unexpected', { status: 500 })
    }

    await expect(
      publishListingToSocialChannel(
        'prop_1',
        'agent_1',
        { socialChannelId: 'ch_1', assetFormat: 'bento' },
        { fetchFn: raceFetch },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ConflictError)
      expect((err as ConflictError).status).toBe(409)
      return true
    })

    // Confirmed: never wrote LIVE placement, and best-effort deleted post 9555!
    expect(mockPlacementUpsert).not.toHaveBeenCalled()
    expect(apiCalls.some((u) => u.includes('/sendPhoto'))).toBe(true)
    expect(apiCalls.some((u) => u.includes('/deleteMessage'))).toBe(true)
  })

  it('withdraws Telegram via deleteMessage and marks Instagram as REMOVAL_REQUIRED with kind and label', async () => {
    mockSocialChannelFindFirst
      .mockResolvedValueOnce({
        id: 'ch_tg',
        provider: 'TELEGRAM_CHANNEL',
        displayName: 'SG Rentals Channel',
        externalTargetId: '@sg_rentals',
        encryptedToken: encryptSocialToken('12345:AAH_valid_token'),
      })
      .mockResolvedValueOnce({
        id: 'ch_ig',
        provider: 'INSTAGRAM_PRO',
        displayName: 'SG Luxury IG',
        externalTargetId: '17841405822304914',
        encryptedToken: encryptSocialToken('ig-token-123456'),
      })
    mockPlacementUpdate.mockResolvedValue({})

    const tgFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: true, result: true }), { status: 200 })

    const tgResult = await withdrawSocialPlacement(
      'agent_1',
      {
        id: 'pl_tg',
        listingId: 'list_1',
        channelKey: 'social:telegram:ch_tg',
        externalId: '9001',
      },
      { fetchFn: tgFetch },
    )
    expect(tgResult).toMatchObject({
      withdrawn: true,
      status: 'REMOVED',
      channelKey: 'social:telegram:ch_tg',
      kind: 'social',
      label: 'SG Rentals Channel',
      placement: {
        kind: 'social',
        label: 'SG Rentals Channel',
        status: 'REMOVED',
      },
    })
    expect(mockPlacementUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'pl_tg' },
        data: expect.objectContaining({ status: 'REMOVED' }),
      }),
    )

    const igResult = await withdrawSocialPlacement('agent_1', {
      id: 'pl_ig',
      listingId: 'list_1',
      channelKey: 'social:instagram:ch_ig',
      externalId: 'ig_media_888',
    })
    expect(igResult.withdrawn).toBe(false)
    expect(igResult.status).toBe('REMOVAL_REQUIRED')
    expect(igResult.kind).toBe('social')
    expect(igResult.label).toBe('SG Luxury IG')
    expect(igResult.placement.kind).toBe('social')
    expect(igResult.placement.label).toBe('SG Luxury IG')
    expect(igResult.reason).toContain('Instagram API')

    // Verify exclusive PropertyListing FOR UPDATE row lock was acquired during withdrawal.
    const lockSqlStrings = mockQueryRaw.mock.calls.map((call) =>
      Array.isArray(call[0]) ? call[0].join(' ') : String(call[0]),
    )
    expect(lockSqlStrings.some((s) => s.includes('"PropertyListing"') && s.includes('FOR UPDATE'))).toBe(true)
  })

  it('acquires exclusive PropertyListing FOR UPDATE lock and merges externalIds across dual concurrent publishes without losing either ID', async () => {
    const sampleBuf = await tinyJpeg()
    mockPropertyFindFirst.mockResolvedValue({
      id: 'prop_1',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      listing: {
        id: 'list_1',
        published: true,
        closedReason: null,
        listingType: 'RENT',
        title: 'Marina One 2BR',
        description: 'Bright apartment',
        authorityConfirmedAt: new Date(),
      },
    })
    mockSocialChannelFindFirst.mockResolvedValue(validChannel())
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        photos: [{ id: 'p1', roomLabel: 'Living', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: sampleBuf }],
      }),
    )

    // Simulate real Postgres exclusive PropertyListing FOR UPDATE lock serialization + shared table state.
    let currentRow: {
      id: string
      listingId: string
      channelKey: string
      status: string
      externalId: string | null
      externalUrl: string | null
      blastedAt: Date | null
      lastRefreshedAt: Date | null
      removedAt: Date | null
      note: string | null
    } | null = null
    let lockChain = Promise.resolve()
    const observedLocks: string[] = []

    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      let releaseLock!: () => void
      const prev = lockChain
      lockChain = new Promise<void>((resolve) => {
        releaseLock = resolve
      })
      await prev
      try {
        return await fn({
          $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
            observedLocks.push(strings.join(' '))
            return []
          }),
          property: { findFirst: mockPropertyFindFirst, findUnique: mockPropertyFindUnique },
          propertyListing: { findUnique: mockPropertyListingFindUnique },
          tenancy: { findMany: mockTenancyFindMany },
          accountDeletionRequest: { findFirst: mockAccountDeletionFindFirst },
          listingPlacement: {
            findUnique: vi.fn(async () => (currentRow ? { ...currentRow } : null)),
            upsert: vi.fn(async (args: {
              create: typeof currentRow
              update: Partial<NonNullable<typeof currentRow>>
            }) => {
              if (!currentRow) {
                currentRow = {
                  id: 'pl_1',
                  listingId: 'list_1',
                  channelKey: 'social:telegram:ch_1',
                  status: args.create!.status,
                  externalId: args.create!.externalId,
                  externalUrl: args.create!.externalUrl,
                  blastedAt: args.create!.blastedAt,
                  lastRefreshedAt: args.create!.lastRefreshedAt,
                  removedAt: args.create!.removedAt,
                  note: args.create!.note,
                }
              } else {
                currentRow = {
                  ...currentRow,
                  ...args.update,
                }
              }
              return { ...currentRow }
            }),
          },
        })
      } finally {
        releaseLock()
      }
    })

    let nextMsgId = 9100
    const concurrentFetch: typeof fetch = async () => {
      const id = ++nextMsgId
      await new Promise((r) => setTimeout(r, id === 9101 ? 25 : 5))
      return new Response(JSON.stringify({ ok: true, result: { message_id: id } }), { status: 200 })
    }

    const [resA, resB] = await Promise.all([
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn: concurrentFetch }),
      publishListingToSocialChannel('prop_1', 'agent_1', { socialChannelId: 'ch_1' }, { fetchFn: concurrentFetch }),
    ])

    expect(resA.ok).toBe(true)
    expect(resB.ok).toBe(true)
    expect(currentRow).not.toBeNull()

    const trackedIds = [
      currentRow!.externalId,
      ...(parseSocialPlacementNote(currentRow!.note).priorExternalIds ?? []),
    ].sort()
    expect(trackedIds).toEqual(['9101', '9102'])

    // Verify exclusive PropertyListing FOR UPDATE locks ran in both pre-flight and post-network transactions.
    const listingLocks = observedLocks.filter(
      (sql) => sql.includes('"PropertyListing"') && sql.includes('FOR UPDATE'),
    )
    expect(listingLocks.length).toBeGreaterThanOrEqual(4)
  })

  it('persists REMOVAL_REQUIRED with merged externalIds before throwing 409 ConflictError when Instagram publishes during concurrent closure', async () => {
    const sampleBuf = await tinyJpeg()
    mockPropertyFindFirst
      .mockResolvedValueOnce({
        id: 'prop_1',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        listing: {
          id: 'list_1',
          published: true,
          closedReason: null,
          listingType: 'SALE',
          title: 'Marina One 2BR',
          description: 'Bright apartment',
          authorityConfirmedAt: new Date(),
        },
      })
      .mockResolvedValueOnce({
        id: 'prop_1',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        listing: {
          id: 'list_1',
          published: false,
          closedReason: 'SOLD',
          listingType: 'SALE',
        },
      })

    mockSocialChannelFindFirst.mockResolvedValue({
      id: 'ch_ig',
      provider: 'INSTAGRAM_PRO',
      displayName: 'SG Luxury IG',
      externalTargetId: '17841405822304914',
      encryptedToken: encryptSocialToken('ig-secret-token-99999'),
      enabled: true,
    })
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        listingType: 'SALE',
        photos: [{ id: 'p1', roomLabel: 'Living', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: sampleBuf }],
      }),
    )
    mockPlacementFindUnique.mockResolvedValueOnce({
      externalId: 'ig_old_777',
      status: 'REMOVAL_REQUIRED',
      note: encodeSocialPlacementNote({ displayName: 'SG Luxury IG', priorExternalIds: ['ig_older_666'] }),
    })
    mockPlacementUpsert.mockImplementation(async (args: { update: Record<string, unknown> }) => ({
      id: 'pl_ig',
      listingId: 'list_1',
      channelKey: 'social:instagram:ch_ig',
      ...args.update,
    }))

    const igFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.endsWith('/media')) {
        return new Response(JSON.stringify({ id: 'creation_999' }), { status: 200 })
      }
      if (url.endsWith('/media_publish')) {
        return new Response(JSON.stringify({ id: 'ig_new_888' }), { status: 200 })
      }
      return new Response('unexpected', { status: 500 })
    }

    await expect(
      publishListingToSocialChannel(
        'prop_1',
        'agent_1',
        { socialChannelId: 'ch_ig', assetFormat: 'bento' },
        {
          fetchFn: igFetch,
          uploadCardForInstagram: async () => 'https://r2.example.com/signed-ig-card.jpg',
        },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ConflictError)
      expect((err as ConflictError).status).toBe(409)
      return true
    })

    // Instagram cannot auto-delete: newly created ig_new_888 MUST be persisted with REMOVAL_REQUIRED
    // and merged with prior IDs inside the locked transaction before throwing 409!
    expect(mockPlacementUpsert).toHaveBeenCalledTimes(1)
    const upsertCall = mockPlacementUpsert.mock.calls[0][0]
    expect(upsertCall.update.status).toBe('REMOVAL_REQUIRED')
    expect(upsertCall.update.externalId).toBe('ig_new_888')
    const meta = parseSocialPlacementNote(upsertCall.update.note)
    expect(meta.priorExternalIds).toEqual(['ig_older_666', 'ig_old_777'])
  })

  it('persists REMOVAL_REQUIRED with merged externalIds before throwing 409 ConflictError when Telegram rollback delete fails during concurrent closure', async () => {
    const sampleBuf = await tinyJpeg()
    mockPropertyFindFirst
      .mockResolvedValueOnce({
        id: 'prop_1',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        listing: {
          id: 'list_1',
          published: true,
          closedReason: null,
          listingType: 'RENT',
          title: 'Marina One 2BR',
          description: 'Bright apartment',
          authorityConfirmedAt: new Date(),
        },
      })
      .mockResolvedValueOnce({
        id: 'prop_1',
        country: 'SG',
        type: 'PRIVATE_NON_LANDED',
        listing: {
          id: 'list_1',
          published: false,
          closedReason: 'RENTED',
          listingType: 'RENT',
        },
      })

    mockSocialChannelFindFirst.mockResolvedValue(validChannel())
    mockLoadFlyerData.mockResolvedValue(
      sampleFlyer({
        photos: [{ id: 'p1', roomLabel: 'Living', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: sampleBuf }],
      }),
    )
    mockPlacementFindUnique.mockResolvedValueOnce({
      externalId: '9500',
      status: 'REMOVAL_REQUIRED',
      note: encodeSocialPlacementNote({ displayName: 'SG Rentals Channel', priorExternalIds: ['9400'] }),
    })
    mockPlacementUpsert.mockImplementation(async (args: { update: Record<string, unknown> }) => ({
      id: 'pl_tg',
      listingId: 'list_1',
      channelKey: 'social:telegram:ch_1',
      ...args.update,
    }))

    const failingRollbackFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/sendPhoto')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 9777 } }), { status: 200 })
      }
      if (url.includes('/deleteMessage')) {
        return new Response(JSON.stringify({ ok: false, description: 'Bad Gateway' }), { status: 502 })
      }
      return new Response('unexpected', { status: 500 })
    }

    await expect(
      publishListingToSocialChannel(
        'prop_1',
        'agent_1',
        { socialChannelId: 'ch_1', assetFormat: 'bento' },
        { fetchFn: failingRollbackFetch },
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ConflictError)
      expect((err as ConflictError).status).toBe(409)
      return true
    })

    // Rollback failed: newly created 9777 MUST be persisted as REMOVAL_REQUIRED with merged prior IDs.
    expect(mockPlacementUpsert).toHaveBeenCalledTimes(1)
    const upsertCall = mockPlacementUpsert.mock.calls[0][0]
    expect(upsertCall.update.status).toBe('REMOVAL_REQUIRED')
    expect(upsertCall.update.externalId).toBe('9777')
    const meta = parseSocialPlacementNote(upsertCall.update.note)
    expect(meta.priorExternalIds).toEqual(['9400', '9500'])
  })
})
