import { describe, expect, it } from 'vitest'
import { classifySingaporeAddress, normalizeSingaporeStreet } from './address-property-type'

describe('normalizeSingaporeStreet', () => {
  it('normalizes full OneMap street names to HDB abbreviations', () => {
    expect(normalizeSingaporeStreet('BISHAN STREET 23')).toBe('BISHAN ST 23')
    expect(normalizeSingaporeStreet('BEDOK SOUTH AVENUE 1')).toBe('BEDOK STH AVE 1')
    expect(normalizeSingaporeStreet('BUKIT BATOK WEST AVENUE 6')).toBe('BT BATOK WEST AVE 6')
    expect(normalizeSingaporeStreet('LORONG 7 TOA PAYOH')).toBe('LOR 7 TOA PAYOH')
    expect(normalizeSingaporeStreet("SAINT GEORGE'S ROAD")).toBe("ST GEORGE'S RD")
    expect(normalizeSingaporeStreet('COMMONWEALTH CRESCENT')).toBe("C'WEALTH CRES")
  })
})

describe('classifySingaporeAddress', () => {
  it('identifies Good Class Bungalow Areas from official URA SDCP polygons', () => {
    expect(
      classifySingaporeAddress({
        blkNo: '18',
        roadName: 'NASSIM ROAD',
        building: null,
        postalCode: '258394',
        latitude: 1.3112,
        longitude: 103.8215,
      }),
    ).toEqual({
      suggestedPropertyType: 'LANDED',
      suggestedSubType: 'GCB',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Good Class Bungalow area (Nassim Road)',
    })

    expect(
      classifySingaporeAddress({
        blkNo: '12',
        roadName: 'LEEDON PARK',
        building: null,
        latitude: 1.3162,
        longitude: 103.7965,
      }),
    ).toMatchObject({
      suggestedPropertyType: 'LANDED',
      suggestedSubType: 'GCB',
      suggestionReason: 'Good Class Bungalow area (Leedon Park)',
    })
  })

  it('identifies regular landed housing areas separately from GCBAs', () => {
    expect(
      classifySingaporeAddress({
        blkNo: '42',
        roadName: 'SERANGOON GARDEN WAY',
        building: null,
        latitude: 1.3635,
        longitude: 103.8665,
      }),
    ).toEqual({
      suggestedPropertyType: 'LANDED',
      suggestedSubType: 'LANDED',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Landed housing area',
    })
  })

  it('identifies HDB blocks and suggests bedrooms and bathrooms when flat mix is unambiguous', () => {
    // 4-room dominant HDB block
    expect(
      classifySingaporeAddress({
        blkNo: '1',
        roadName: "SAINT GEORGE'S ROAD",
        building: null,
        latitude: 1.3228,
        longitude: 103.8617,
      }),
    ).toEqual({
      suggestedPropertyType: 'HDB',
      suggestedSubType: 'HDB',
      suggestedBedrooms: 3,
      suggestedBathrooms: 2,
      suggestionReason: 'HDB block (4-room)',
    })

    // 3-room dominant HDB block
    expect(
      classifySingaporeAddress({
        blkNo: '1',
        roadName: 'BEACH ROAD',
        building: null,
      }),
    ).toEqual({
      suggestedPropertyType: 'HDB',
      suggestedSubType: 'HDB',
      suggestedBedrooms: 2,
      suggestedBathrooms: 2,
      suggestionReason: 'HDB block (3-room)',
    })

    // Executive dominant HDB block
    expect(
      classifySingaporeAddress({
        blkNo: '231',
        roadName: 'BISHAN STREET 23',
        building: null,
      }),
    ).toEqual({
      suggestedPropertyType: 'HDB',
      suggestedSubType: 'HDB',
      suggestedBedrooms: 3,
      suggestedBathrooms: 2,
      suggestionReason: 'HDB block (Executive)',
    })

    // Mixed flat-type HDB block: suggests HDB without guessing room counts
    expect(
      classifySingaporeAddress({
        blkNo: '101',
        roadName: 'BUKIT BATOK WEST AVENUE 6',
        building: null,
      }),
    ).toEqual({
      suggestedPropertyType: 'HDB',
      suggestedSubType: 'HDB',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'HDB block',
    })

    // HDB commercial-only block
    expect(
      classifySingaporeAddress({
        blkNo: '1',
        roadName: 'CANTONMENT ROAD',
        building: null,
      }),
    ).toMatchObject({
      suggestedPropertyType: 'COMMERCIAL',
      suggestedSubType: 'COMMERCIAL',
    })
  })

  it('identifies private condos and apartments without misclassifying mixed-use towers as commercial', () => {
    expect(
      classifySingaporeAddress({
        blkNo: '23',
        roadName: 'MARINA WAY',
        building: 'Marina One Residences',
        latitude: 1.2775,
        longitude: 103.8535,
      }),
    ).toEqual({
      suggestedPropertyType: 'PRIVATE_NON_LANDED',
      suggestedSubType: 'CONDO',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Private condo or apartment',
    })

    expect(
      classifySingaporeAddress({
        blkNo: '180',
        roadName: 'DEPOT ROAD',
        building: 'The Interlace',
        latitude: 1.2823,
        longitude: 103.8035,
      }),
    ).toMatchObject({
      suggestedPropertyType: 'PRIVATE_NON_LANDED',
      suggestedSubType: 'CONDO',
    })
  })

  it('identifies commercial and business zones from URA Master Plan Land Use', () => {
    expect(
      classifySingaporeAddress({
        blkNo: '1',
        roadName: 'RAFFLES PLACE',
        building: 'One Raffles Place',
        latitude: 1.2843,
        longitude: 103.8512,
      }),
    ).toEqual({
      suggestedPropertyType: 'COMMERCIAL',
      suggestedSubType: 'COMMERCIAL',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Commercial zone',
    })

    expect(
      classifySingaporeAddress({
        blkNo: '20',
        roadName: 'PASIR PANJANG ROAD',
        building: 'Mapletree Business City',
        latitude: 1.2747,
        longitude: 103.7995,
      }),
    ).toEqual({
      suggestedPropertyType: 'COMMERCIAL',
      suggestedSubType: 'COMMERCIAL',
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: 'Business or industrial zone',
    })
  })

  it('returns null suggestions when there is no reliable signal', () => {
    expect(
      classifySingaporeAddress({
        blkNo: '999',
        roadName: 'UNKNOWN STREET',
        building: null,
        latitude: null,
        longitude: null,
      }),
    ).toEqual({
      suggestedPropertyType: null,
      suggestedSubType: null,
      suggestedBedrooms: null,
      suggestedBathrooms: null,
      suggestionReason: null,
    })
  })
})
