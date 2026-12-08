import { afterEach, describe, expect, it, vi } from 'vitest'

/// The OneMap login stays on the server, the three-day token is reused until it is near
/// expiry, and only real addresses with their own postal code come back.

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)
process.env.ONEMAP_EMAIL = 'kivilo@example.test'
process.env.ONEMAP_PASSWORD = 'secret'

const { searchAddresses, geocodeSingaporeAddress } = await import('@/lib/address-lookup')

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
const login = () => json({ access_token: 'token-1', expiry_timestamp: String(Math.floor(Date.now() / 1000) + 3 * 86400) })
const results = (rows: object[]) => json({ found: rows.length, totalNumPages: 1, pageNum: 1, results: rows })
const row = (blk: string, road: string, building: string, postal: string, lat?: string, lng?: string) => ({
  SEARCHVAL: '',
  BLK_NO: blk,
  ROAD_NAME: road,
  BUILDING: building,
  ADDRESS: '',
  POSTAL: postal,
  ...(lat ? { LATITUDE: lat } : {}),
  ...(lng ? { LONGITUDE: lng } : {}),
})

afterEach(() => fetchMock.mockReset())

describe('address lookup', () => {
  it('logs in once, requests geometry, and returns clean addresses with property type suggestions', async () => {
    fetchMock.mockResolvedValueOnce(login()).mockResolvedValueOnce(results([
      row('23', 'MARINA WAY', 'MARINA ONE RESIDENCES', '018979', '1.2775', '103.8535'),
      row('23', 'MARINA WAY', 'MARINA ONE RESIDENCES', '018979', '1.2775', '103.8535'),
      row('231', 'BISHAN STREET 23', 'NIL', '570231', '1.3578', '103.8468'),
      row('18', 'NASSIM ROAD', 'NIL', '258394', '1.3112', '103.8215'),
      row('231', 'BISHAN STREET 23', 'PCF SPARKLETOTS PRESCHOOL', 'NIL'),
    ])).mockResolvedValueOnce(results([]))

    expect(await searchAddresses('agent-1', ' marina ')).toEqual([
      {
        line1: '23 Marina Way',
        postalCode: '018979',
        building: 'Marina One Residences',
        suggestedPropertyType: 'PRIVATE_NON_LANDED',
        suggestedSubType: 'CONDO',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Private condo or apartment',
      },
      {
        line1: '231 Bishan Street 23',
        postalCode: '570231',
        building: null,
        suggestedPropertyType: 'HDB',
        suggestedSubType: 'HDB',
        suggestedBedrooms: 3,
        suggestedBathrooms: 2,
        suggestionReason: 'HDB block (Executive)',
      },
      {
        line1: '18 Nassim Road',
        postalCode: '258394',
        building: null,
        suggestedPropertyType: 'LANDED',
        suggestedSubType: 'GCB',
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Good Class Bungalow area (Nassim Road)',
      },
    ])
    await searchAddresses('agent-1', '570231')

    const [loginUrl, loginInit] = fetchMock.mock.calls[0]
    expect(String(loginUrl)).toBe('https://www.onemap.gov.sg/api/auth/post/getToken')
    expect(JSON.parse(loginInit.body)).toEqual({ email: 'kivilo@example.test', password: 'secret' })
    // The second search reuses the token rather than logging in again.
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const [searchUrl, searchInit] = fetchMock.mock.calls[2]
    const params = new URL(String(searchUrl)).searchParams
    expect(params.get('searchVal')).toBe('570231')
    expect(params.get('returnGeom')).toBe('Y')
    expect(searchInit.headers).toEqual({ Authorization: 'token-1' })
  })

  it('refuses a query too short to mean anything, without calling OneMap', async () => {
    await expect(searchAddresses('agent-2', ' a ')).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('limits one account to a typing pace', async () => {
    fetchMock.mockImplementation(async () => results([]))
    for (let i = 0; i < 60; i++) await searchAddresses('agent-3', `query ${i}`)
    await expect(searchAddresses('agent-3', 'one more')).rejects.toThrow('Too many address lookups')
    await expect(searchAddresses('agent-4', 'someone else')).resolves.toEqual([])
  })

  it('geocodes an exact Singapore postal code and returns null when unverified', async () => {
    fetchMock.mockResolvedValueOnce(results([
      row('8', 'SCOTTS ROAD', 'SCOTTS SQUARE', '228238', '1.3058', '103.8331'),
    ]))
    expect(await geocodeSingaporeAddress({ postalCode: '228238', line1: '8 Scotts Road' })).toEqual({
      lat: 1.3058,
      lng: 103.8331,
      postalCode: '228238',
      building: 'Scotts Square',
      roadName: 'Scotts Road',
      blkNo: '8',
    })

    fetchMock.mockResolvedValueOnce(results([
      row('1', 'OTHER ROAD', 'WRONG', '111111', '1.30', '103.80'),
    ])).mockResolvedValueOnce(results([]))
    expect(await geocodeSingaporeAddress({ postalCode: '999999', line1: '999 Nowhere Street' })).toBeNull()
  })
})
