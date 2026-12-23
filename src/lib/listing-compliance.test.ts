import { describe, expect, it } from 'vitest'
import {
  cleanForbiddenPunctuation,
  containsPrivateUnitNumber,
  floorLevelLabel,
  formatAgencyLicenceTag,
  formatAgentRegistrationTag,
  maskUnitFromText,
  publicMarketingAddress,
  resolveAuthoritySource,
  runListingPreflight,
  sanitizePortalDescription,
  sanitizePortalHeadline,
} from '@/lib/listing-compliance'

const FORBIDDEN_PUNCTUATION = /[\u2014\u2013\u00b7]|--/

describe('listing compliance pre-flight linter', () => {
  const validSgBase = {
    country: 'SG',
    propertyType: 'PRIVATE_NON_LANDED',
    propertyUnit: '#28-05',
    hideUnitNumber: true,
    title: '2 Marina Boulevard High Floor 2-Bedder',
    description: 'Bright corner unit near Downtown MRT with unblocked bay views.',
    agentName: 'Jacq Tan',
    agentCea: 'R012345A',
    whatsappNumber: '+65 9123 4567',
    agencyName: 'Harbour Homes Realty Pte Ltd',
    agencyLicence: 'L3008022J',
    ceaAgreements: [{ formCode: 'FORM_7', status: 'COMPLETED' }],
    portalOriginalsCount: 6,
    stagedPhotosCount: 2,
    allowStagedOnPortals: false,
  }

  const validMyBase = {
    country: 'MY',
    propertyType: 'PRIVATE_NON_LANDED',
    propertyUnit: 'A-12-3',
    hideUnitNumber: true,
    title: 'Bangsar South High Floor 2BR',
    description: 'Move-in ready home near Kerinchi LRT.',
    agentName: 'Aina Rahman',
    agentCea: 'REN12345',
    whatsappNumber: '+60 12 345 6789',
    agencyName: 'Kivilo Realty Sdn Bhd',
    agencyLicence: 'E(1)1234',
    agencyPhone: '+60 3 2123 4567',
    authorityConfirmedAt: new Date('2026-12-01T00:00:00Z'),
    portalOriginalsCount: 5,
    stagedPhotosCount: 1,
    allowStagedOnPortals: false,
  }

  it('passes clean SG listings with all 5 CEA particulars and completed Form 7', () => {
    const result = runListingPreflight(validSgBase)
    expect(result.ready).toBe(true)
    expect(result.hasBlocker).toBe(false)
    expect(result.identityComplete).toBe(true)
    expect(result.missingIdentityFields).toEqual([])
    expect(result.authorityVerified).toBe(true)
    expect(result.authoritySource).toBe('FORM_7')
    expect(result.portalOriginalsCount).toBe(6)
    expect(result.stagedPhotosCount).toBe(2)
    expect(result.issues).toEqual([])
  })

  it('requires all 5 SG CEA particulars and warns on malformed CEA or licence format', () => {
    const missing = runListingPreflight({
      ...validSgBase,
      agentName: '',
      agentCea: '',
      whatsappNumber: '',
      agencyName: '',
      agencyLicence: '',
    })
    expect(missing.ready).toBe(false)
    expect(missing.hasBlocker).toBe(true)
    expect(missing.identityComplete).toBe(false)
    expect(missing.missingIdentityFields).toEqual([
      'agentName',
      'agentCea',
      'whatsappNumber',
      'agencyName',
      'agencyLicence',
    ])

    const malformed = runListingPreflight({
      ...validSgBase,
      agentCea: '12345',
      agencyLicence: 'ABC999',
    })
    expect(malformed.ready).toBe(true)
    expect(malformed.hasBlocker).toBe(false)
    expect(malformed.issues.map((i) => `${i.severity}:${i.id}`)).toEqual([
      'WARN:malformed_agent_cea',
      'WARN:malformed_agency_licence',
    ])
  })

  it('requires all 6 MY BOVAEP particulars including firm office phone and validates REN/E formats', () => {
    const ok = runListingPreflight(validMyBase)
    expect(ok.ready).toBe(true)
    expect(ok.identityComplete).toBe(true)
    expect(ok.issues).toEqual([])

    const missingOfficePhone = runListingPreflight({
      ...validMyBase,
      agencyPhone: null,
    })
    expect(missingOfficePhone.ready).toBe(false)
    expect(missingOfficePhone.identityComplete).toBe(false)
    expect(missingOfficePhone.missingIdentityFields).toEqual(['agencyPhone'])

    const malformedMy = runListingPreflight({
      ...validMyBase,
      agentCea: 'MY999',
      agencyLicence: 'L3008022J',
    })
    expect(malformedMy.ready).toBe(true)
    expect(malformedMy.issues.map((i) => `${i.severity}:${i.id}`)).toEqual([
      'WARN:malformed_agent_cea',
      'WARN:malformed_agency_licence',
    ])
  })

  it('strictly accepts only COMPLETED Form 3 or Form 7 or external authority, never Form 4 or Form 8', () => {
    expect(
      resolveAuthoritySource([{ formCode: 'FORM_4', status: 'COMPLETED' }], null),
    ).toBeNull()
    expect(
      resolveAuthoritySource([{ formCode: 'FORM_8', status: 'COMPLETED' }], null),
    ).toBeNull()
    expect(
      resolveAuthoritySource([{ formCode: 'FORM_3', status: 'DRAFT' }], null),
    ).toBeNull()
    expect(
      resolveAuthoritySource([{ formCode: 'FORM_7', status: 'AWAITING_SIGNATURE' }], null),
    ).toBeNull()
    expect(
      resolveAuthoritySource([{ formCode: 'FORM_3', status: 'COMPLETED' }], null),
    ).toBe('FORM_3')
    expect(
      resolveAuthoritySource(
        [
          { formCode: 'FORM_3', status: 'COMPLETED' },
          { formCode: 'FORM_7', status: 'COMPLETED' },
        ],
        null,
      ),
    ).toBe('FORM_7')
    expect(
      resolveAuthoritySource([{ formCode: 'FORM_4', status: 'COMPLETED' }], '2026-12-01T00:00:00Z'),
    ).toBe('EXTERNAL_SIGNED')

    const blocked = runListingPreflight({
      ...validSgBase,
      ceaAgreements: [
        { formCode: 'FORM_4', status: 'COMPLETED' },
        { formCode: 'FORM_8', status: 'COMPLETED' },
      ],
      authorityConfirmedAt: null,
    })
    expect(blocked.ready).toBe(false)
    expect(blocked.authorityVerified).toBe(false)
    expect(blocked.authoritySource).toBeNull()
    expect(blocked.issues.some((i) => i.id === 'missing_owner_authority' && i.severity === 'BLOCK')).toBe(true)
  })

  it('blocks banned SG/MY advertising claims', () => {
    const bannedPhrases = [
      'King of D09 listings',
      'Orchard Condo Specialist',
      'Rental Expert in Marina Bay',
      'Contact your #1 agent today',
      'Guaranteed return of 6% every year',
      'Guaranteed yield for investors',
      'Risk-free property investment',
      'Direct tenants only, no co-broke',
      'No agents please',
    ]
    for (const phrase of bannedPhrases) {
      const res = runListingPreflight({
        ...validSgBase,
        description: phrase,
      })
      expect(res.hasBlocker, `Expected blocker for: ${phrase}`).toBe(true)
      expect(res.issues.some((i) => i.severity === 'BLOCK' && i.id.startsWith('banned_claim_'))).toBe(true)
    }
  })

  it('blocks discriminatory phrasing while allowing explicit HDB EIP and Non-Citizen Quota statements', () => {
    const blockedPhrases = [
      'Chinese only preferred',
      'Indian only tenant',
      'Malay only please',
      'No PRC tenants',
      'Locals only',
      'HDB EIP applies. No PRC.',
    ]
    for (const phrase of blockedPhrases) {
      const res = runListingPreflight({
        ...validSgBase,
        description: phrase,
      })
      expect(res.hasBlocker, `Expected blocker for: ${phrase}`).toBe(true)
      expect(res.issues.some((i) => i.id === 'discriminatory_phrasing' && i.severity === 'BLOCK')).toBe(true)
    }

    const allowedHdbPhrases = [
      'All races eligible for this HDB flat.',
      'Subject to HDB Ethnic Integration Policy (EIP): Malay or Indian/Others buyers eligible.',
      'HDB EIP quota: Chinese only eligible for March 2027.',
      'Non-Citizen Quota reached for this block, locals only eligible under HDB rules.',
    ]
    for (const phrase of allowedHdbPhrases) {
      const res = runListingPreflight({
        ...validSgBase,
        propertyType: 'HDB',
        description: phrase,
      })
      expect(
        res.issues.some((i) => i.id === 'discriminatory_phrasing'),
        `Did not expect discriminatory blocker for: ${phrase}`,
      ).toBe(false)
    }
  })

  it('warns on external URLs, phone numbers, and leaked private unit numbers in copy', () => {
    const res = runListingPreflight({
      ...validSgBase,
      title: '2 Marina Boulevard #28-05 For Rent',
      description: 'See https://kivilo.app/l/demo or WhatsApp 9123 4567 for viewing.',
    })
    expect(res.issues.map((i) => `${i.severity}:${i.id}`)).toEqual(
      expect.arrayContaining([
        'WARN:external_url_in_copy',
        'WARN:phone_in_copy',
        'WARN:private_unit_number_in_copy',
      ]),
    )
  })

  it('masks unit numbers in publicMarketingAddress by default and appends floor level', () => {
    expect(
      publicMarketingAddress(
        { line1: '2 Marina Boulevard', unit: '#28-05', postalCode: '018987', country: 'SG' },
        { hideUnitNumber: true, floorLevel: 'HIGH_FLOOR' },
      ),
    ).toBe('2 Marina Boulevard, High Floor, Singapore 018987')

    expect(
      publicMarketingAddress(
        { line1: '8 Scotts Road #16-06', unit: '#16-06', postalCode: '228238', country: 'SG' },
      ),
    ).toBe('8 Scotts Road, Singapore 228238')

    expect(
      publicMarketingAddress(
        { line1: '2 Marina Boulevard', unit: '#28-05', postalCode: '018987', country: 'SG' },
        { hideUnitNumber: false, floorLevel: 'HIGH_FLOOR' },
      ),
    ).toBe('#28-05, 2 Marina Boulevard, High Floor, Singapore 018987')

    expect(
      publicMarketingAddress(
        { line1: 'Jalan Kerinchi', unit: 'A-12-3', postalCode: '59200', country: 'MY' },
        { hideUnitNumber: true, floorLevel: 'PENTHOUSE' },
      ),
    ).toBe('Jalan Kerinchi, Penthouse, 59200 Malaysia')

    expect(floorLevelLabel('GROUND')).toBe('Ground Floor')
    expect(floorLevelLabel('LOW_FLOOR')).toBe('Low Floor')
    expect(floorLevelLabel('MID_FLOOR')).toBe('Mid Floor')
    expect(floorLevelLabel('HIGH_FLOOR')).toBe('High Floor')
    expect(floorLevelLabel('PENTHOUSE')).toBe('Penthouse')
    expect(floorLevelLabel(null)).toBeNull()
  })

  it('strips URLs, phone numbers, private unit numbers, and forbidden punctuation in sanitizePortalDescription', () => {
    const raw = [
      'Bright corner unit at #12-34 \u2014 2\u20133 mins walk -- near MRT \u00b7 quiet facing.',
      'View photos at https://my.kivilo.app/l/test-123 or www.example.com/unit.',
      'Call +65 9123 4567 or 81234567 today. Size 950 sqft, Singapore 018987.',
    ].join('\n')

    const clean = sanitizePortalDescription(raw)
    expect(clean).not.toContain('#12-34')
    expect(clean).not.toContain('http')
    expect(clean).not.toContain('kivilo.app')
    expect(clean).not.toContain('www.example.com')
    expect(clean).not.toContain('9123 4567')
    expect(clean).not.toContain('81234567')
    expect(clean).toContain('950 sqft')
    expect(clean).toContain('Singapore 018987')
    expect(clean).not.toMatch(FORBIDDEN_PUNCTUATION)

    const headline = sanitizePortalHeadline('Scotts Square #16-06 \u2014 Call 91234567 https://kivilo.app/l/x')
    expect(headline).not.toContain('#16-06')
    expect(headline).not.toContain('91234567')
    expect(headline).not.toContain('http')
    expect(headline).not.toMatch(FORBIDDEN_PUNCTUATION)
    expect(headline.length).toBeLessThanOrEqual(100)

    expect(containsPrivateUnitNumber('Unit #12-34 Marina')).toBe(true)
    expect(containsPrivateUnitNumber('Marina Bay 2-Bed High Floor')).toBe(false)
    expect(maskUnitFromText('8 Scotts Road #16-06')).toBe('8 Scotts Road')
    expect(cleanForbiddenPunctuation('A \u2014 B \u2013 C -- D \u00b7 E')).not.toMatch(FORBIDDEN_PUNCTUATION)
  })

  it('enforces strict CEA Form 3/7 scope: SG RENT only and currently in force', () => {
    const now = new Date('2026-12-23T04:00:00Z')
    const validForm7 = {
      formCode: 'FORM_7',
      status: 'COMPLETED',
      commencementDate: new Date('2026-11-01T00:00:00Z'),
      expiryDate: new Date('2027-01-31T00:00:00Z'),
    }
    const expiredForm7 = {
      formCode: 'FORM_7',
      status: 'COMPLETED',
      commencementDate: new Date('2026-06-01T00:00:00Z'),
      expiryDate: new Date('2026-08-31T00:00:00Z'),
    }
    const futureForm7 = {
      formCode: 'FORM_7',
      status: 'COMPLETED',
      commencementDate: new Date('2027-01-15T00:00:00Z'),
      expiryDate: new Date('2027-04-15T00:00:00Z'),
    }

    expect(
      resolveAuthoritySource([validForm7], null, { country: 'SG', listingType: 'RENT', now }),
    ).toBe('FORM_7')
    expect(
      resolveAuthoritySource([validForm7], null, { country: 'SG', listingType: 'SALE', now }),
    ).toBeNull()
    expect(
      resolveAuthoritySource([validForm7], null, { country: 'MY', listingType: 'RENT', now }),
    ).toBeNull()
    expect(
      resolveAuthoritySource([expiredForm7], null, { country: 'SG', listingType: 'RENT', now }),
    ).toBeNull()
    expect(
      resolveAuthoritySource([futureForm7], null, { country: 'SG', listingType: 'RENT', now }),
    ).toBeNull()

    const salePreflight = runListingPreflight({
      ...validSgBase,
      listingType: 'SALE',
      ceaAgreements: [validForm7],
      authorityConfirmedAt: null,
      now,
    })
    expect(salePreflight.hasBlocker).toBe(true)
    expect(salePreflight.authorityVerified).toBe(false)
    expect(salePreflight.authoritySource).toBeNull()

    const expiredPreflight = runListingPreflight({
      ...validSgBase,
      listingType: 'RENT',
      ceaAgreements: [expiredForm7],
      authorityConfirmedAt: null,
      now,
    })
    expect(expiredPreflight.hasBlocker).toBe(true)
    expect(expiredPreflight.authorityVerified).toBe(false)
  })

  it('scopes the HDB EIP / Non-Citizen Quota allowlist strictly to SG HDB properties', () => {
    const myCondo = runListingPreflight({
      ...validMyBase,
      country: 'MY',
      propertyType: 'PRIVATE_NON_LANDED',
      description: 'EIP, Chinese only preferred.',
    })
    expect(myCondo.hasBlocker).toBe(true)
    expect(myCondo.issues.some((i) => i.id === 'discriminatory_phrasing')).toBe(true)

    const sgCondo = runListingPreflight({
      ...validSgBase,
      country: 'SG',
      propertyType: 'PRIVATE_NON_LANDED',
      description: 'HDB EIP quota: Chinese only eligible.',
    })
    expect(sgCondo.hasBlocker).toBe(true)
    expect(sgCondo.issues.some((i) => i.id === 'discriminatory_phrasing')).toBe(true)

    const sgHdb = runListingPreflight({
      ...validSgBase,
      country: 'SG',
      propertyType: 'HDB',
      description: 'HDB EIP quota: Chinese only eligible for March 2027.',
    })
    expect(sgHdb.issues.some((i) => i.id === 'discriminatory_phrasing')).toBe(false)
  })

  it('masks 3-segment MY units, bare units from #unit, and never falls back to unmasked line1', () => {
    expect(containsPrivateUnitNumber('Bangsar South #A-12-3')).toBe(true)
    expect(containsPrivateUnitNumber('Unit A-12-3, Bangsar South')).toBe(true)
    expect(containsPrivateUnitNumber('Residensi B-28-05, Jalan Kerinchi')).toBe(true)
    expect(containsPrivateUnitNumber('Marina unit 28-05 high floor', '#28-05')).toBe(true)

    expect(maskUnitFromText('Bangsar South #A-12-3')).toBe('Bangsar South')
    expect(maskUnitFromText('Unit A-12-3, Bangsar South')).toBe('Bangsar South')
    expect(maskUnitFromText('Residensi B-28-05, Jalan Kerinchi')).toBe('Residensi, Jalan Kerinchi')
    expect(maskUnitFromText('2 Marina Boulevard 28-05', '#28-05')).toBe('2 Marina Boulevard')
    expect(maskUnitFromText('#28-05', '#28-05')).toBe('')

    expect(
      publicMarketingAddress(
        { line1: '#28-05', unit: '#28-05', postalCode: '018987', country: 'SG' },
        { hideUnitNumber: true, floorLevel: 'HIGH_FLOOR' },
      ),
    ).toBe('High Floor, Singapore 018987')
  })

  it('formats SG and MY registration prefixes without duplicating REN/PEA/REA', () => {
    expect(formatAgentRegistrationTag('REN12345', 'MY')).toBe('REN12345')
    expect(formatAgentRegistrationTag('PEA12345', 'MY')).toBe('PEA12345')
    expect(formatAgentRegistrationTag('REA-5678', 'MY')).toBe('REA-5678')
    expect(formatAgentRegistrationTag('12345', 'MY')).toBe('REN 12345')
    expect(formatAgentRegistrationTag('R012345A', 'SG')).toBe('CEA R012345A')
    expect(formatAgentRegistrationTag('CEA R012345A', 'SG')).toBe('CEA R012345A')
    expect(formatAgencyLicenceTag('E(1)1234', 'MY')).toBe('E(1)1234')
    expect(formatAgencyLicenceTag('L3008022J', 'SG')).toBe('Licence L3008022J')
  })

  it('excludes terminated CEA agreements completed on or before authorityEndedAt', () => {
    const now = new Date('2026-12-23T04:00:00Z')
    const endedAt = new Date('2026-12-20T10:00:00Z')
    const priorForm7 = {
      formCode: 'FORM_7',
      status: 'COMPLETED',
      completedAt: new Date('2026-12-05T00:00:00Z'),
      updatedAt: new Date('2026-12-05T00:00:00Z'),
      commencementDate: new Date('2026-12-01T00:00:00Z'),
      expiryDate: new Date('2027-02-28T00:00:00Z'),
    }
    const equalTimeForm7 = {
      ...priorForm7,
      completedAt: endedAt,
      updatedAt: endedAt,
    }
    const undatedForm7 = {
      formCode: 'FORM_7',
      status: 'COMPLETED',
      commencementDate: new Date('2026-12-01T00:00:00Z'),
      expiryDate: new Date('2027-02-28T00:00:00Z'),
    }
    const freshForm7 = {
      formCode: 'FORM_7',
      status: 'COMPLETED',
      completedAt: new Date('2026-12-21T08:00:00Z'),
      updatedAt: new Date('2026-12-21T08:00:00Z'),
      commencementDate: new Date('2026-12-21T00:00:00Z'),
      expiryDate: new Date('2027-03-20T00:00:00Z'),
    }

    expect(
      resolveAuthoritySource([priorForm7, equalTimeForm7, undatedForm7], null, {
        country: 'SG',
        listingType: 'RENT',
        authorityEndedAt: endedAt,
        now,
      }),
    ).toBeNull()

    expect(
      resolveAuthoritySource([priorForm7, freshForm7], null, {
        country: 'SG',
        listingType: 'RENT',
        authorityEndedAt: endedAt,
        now,
      }),
    ).toBe('FORM_7')

    const blocked = runListingPreflight({
      ...validSgBase,
      ceaAgreements: [priorForm7],
      authorityConfirmedAt: null,
      authorityEndedAt: endedAt,
      now,
    })
    expect(blocked.ready).toBe(false)
    expect(blocked.authorityVerified).toBe(false)
    expect(blocked.authoritySource).toBeNull()

    const refreshed = runListingPreflight({
      ...validSgBase,
      ceaAgreements: [priorForm7, freshForm7],
      authorityConfirmedAt: null,
      authorityEndedAt: endedAt,
      now,
    })
    expect(refreshed.ready).toBe(true)
    expect(refreshed.authorityVerified).toBe(true)
    expect(refreshed.authoritySource).toBe('FORM_7')
  })
})
