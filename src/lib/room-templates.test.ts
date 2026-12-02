import { describe, expect, it } from 'vitest'
import { templateRows } from './room-templates'

const names = (roomName: string) => templateRows(roomName).map((row) => row.name)
const EVERY_ROOM = ['Walls', 'Ceiling', 'Floor', 'Door', 'Lights and switches']

describe('templateRows', () => {
  it('gives every room its surfaces, door and lights', () => {
    expect(names('Balcony')).toEqual(EVERY_ROOM)
    expect(names('Hallway')).toEqual(EVERY_ROOM)
    expect(templateRows('Store room').map((row) => row.category)).toEqual([
      'SURFACE',
      'SURFACE',
      'SURFACE',
      'FIXTURE',
      'FIXTURE',
    ])
  })

  it('adds the kitchen fittings to a room named as a kitchen, in any case', () => {
    const kitchen = [...EVERY_ROOM, 'Cabinets', 'Sink and tap', 'Hob', 'Cooker hood', 'Fridge', 'Washing machine']
    expect(names('Kitchen')).toEqual(kitchen)
    expect(names('DRY KITCHEN')).toEqual(kitchen)
    expect(templateRows('Kitchen').slice(-2).map((row) => row.category)).toEqual(['APPLIANCE', 'APPLIANCE'])
  })

  it('adds furniture to the rooms where it belongs without duplicate combined-room rows', () => {
    expect(names('Bedroom 2')).toEqual([...EVERY_ROOM, 'Bed', 'Wardrobe'])
    expect(names('Living / dining room')).toEqual([...EVERY_ROOM, 'Sofa', 'Table'])
    expect(names('Lounge / dining room')).toEqual([...EVERY_ROOM, 'Sofa', 'Table'])
    expect(names('Dining room')).toEqual([...EVERY_ROOM, 'Table'])
    expect(templateRows('Bedroom').slice(-2).map((row) => row.category)).toEqual(['FURNITURE', 'FURNITURE'])
  })

  it('adds the sanitary fittings to a bathroom, toilet, shower room or WC', () => {
    const bathroom = [...EVERY_ROOM, 'Toilet', 'Basin and tap', 'Shower', 'Mirror']
    for (const name of ['Master bathroom', 'Common Bath', 'Guest toilet', 'Shower room', 'WC']) {
      expect(names(name)).toEqual(bathroom)
    }
  })

  it('varies editable starter rows by furnishing level', () => {
    expect(templateRows('Kitchen', 'UNFURNISHED').map((row) => row.name)).toEqual([
      ...EVERY_ROOM, 'Cabinets', 'Sink and tap',
    ])
    expect(templateRows('Bedroom', 'PARTIALLY_FURNISHED').map((row) => row.name)).toEqual([
      ...EVERY_ROOM, 'Wardrobe',
    ])
    expect(templateRows('Living / dining room', 'PARTIALLY_FURNISHED').map((row) => row.name)).toEqual(EVERY_ROOM)
    expect(templateRows('Bedroom', 'FULLY_FURNISHED').map((row) => row.name)).toEqual([
      ...EVERY_ROOM, 'Bed', 'Wardrobe',
    ])
  })

  it('handles level-prefixed landed and GCB rooms accurately', () => {
    expect(names('Outside · Gate & car porch')).toEqual([
      'Driveway and paving',
      'Boundary walls and fence',
      'Porch ceiling and lights',
      'Intercom and doorbell',
      'Autogate and motor',
    ])
    expect(names('Outside · Garden / patio')).toEqual([
      'Lawn and landscaping',
      'Patio flooring',
      'Outdoor lighting',
      'Drainage and taps',
      'Outdoor furniture',
    ])
    expect(templateRows('Outside · Garden / patio', 'UNFURNISHED').map((row) => row.name)).toEqual([
      'Lawn and landscaping',
      'Patio flooring',
      'Outdoor lighting',
      'Drainage and taps',
    ])
    expect(names('Outside · Pool')).toEqual([
      'Pool tiles and coping',
      'Pool deck',
      'Pool fence and gate',
      'Pool lighting',
      'Pump and filtration system',
    ])
    expect(names('L1 · Powder room')).toEqual([...EVERY_ROOM, 'Toilet', 'Basin and tap', 'Mirror'])
    expect(names("L1 · Helper's room")).toEqual([...EVERY_ROOM, 'Bed', 'Wardrobe'])
    expect(names('L2 · Master bedroom')).toEqual([...EVERY_ROOM, 'Bed', 'Wardrobe'])
    expect(names('Attic · Roof terrace')).toEqual([
      'Floor tiles and waterproofing',
      'Railing and parapet wall',
      'Floor traps and drainage',
      'Outdoor lights and sockets',
      'Outdoor furniture',
    ])
    expect(templateRows('Keys, remotes & meters').map((row) => [row.name, row.category])).toEqual([
      ['Gate and door keys', 'OTHER'],
      ['Autogate remotes', 'OTHER'],
      ['Electricity meter', 'METER'],
      ['Water meter', 'METER'],
      ['Gas meter', 'METER'],
    ])
  })

  it('handles condo, HDB and commercial walkthrough rooms while respecting furnishing level', () => {
    expect(names('Main door & gate')).toEqual([
      'Entry floor and walls',
      'Metal gate and lock',
      'Main door and lock',
      'Doorbell and intercom',
      'Lights and switches',
    ])
    expect(names('Service yard')).toEqual([...EVERY_ROOM, 'Laundry rack', 'Washing machine'])
    expect(templateRows('Service yard', 'UNFURNISHED').map((row) => row.name)).toEqual([
      ...EVERY_ROOM,
      'Laundry rack',
    ])
    expect(names("Yard / Helper's room")).toEqual([
      ...EVERY_ROOM,
      'Laundry rack',
      'Washing machine',
      'Bed',
      'Wardrobe',
    ])
    expect(names('Storeroom / bomb shelter')).toEqual([
      ...EVERY_ROOM,
      'Blast door and seal',
      'Ventilation sleeves',
      'Shelving',
    ])
    expect(templateRows('Storeroom / bomb shelter', 'UNFURNISHED').map((row) => row.name)).toEqual([
      ...EVERY_ROOM,
      'Blast door and seal',
      'Ventilation sleeves',
    ])
    expect(names('Aircon units')).toEqual([
      'Aircon fan coil units',
      'Aircon compressor',
      'Aircon remotes',
      'Last servicing record',
    ])
    expect(names('Keys & access cards')).toEqual([
      'Main door keys',
      'Access cards',
      'Letterbox key',
      'Aircon and TV remotes',
    ])
    expect(templateRows('Keys & access cards', 'UNFURNISHED').map((row) => row.name)).toEqual([
      'Main door keys',
      'Access cards',
      'Letterbox key',
    ])
    expect(names('Keys & meters')).toEqual([
      'Main door and gate keys',
      'Letterbox key',
      'Electricity meter',
      'Water meter',
      'Gas meter',
    ])
    expect(names('Main area / Reception')).toEqual([
      ...EVERY_ROOM,
      'Power sockets and data points',
      'Aircon units',
      'Reception desk',
      'Workstations and chairs',
    ])
    expect(templateRows('Main area / Reception', 'UNFURNISHED').map((row) => row.name)).toEqual([
      ...EVERY_ROOM,
      'Power sockets and data points',
      'Aircon units',
    ])
    expect(names('Meeting room')).toEqual([
      ...EVERY_ROOM,
      'Glass partition',
      'Aircon unit',
      'Meeting table and chairs',
    ])
    expect(names('Pantry')).toEqual([
      ...EVERY_ROOM,
      'Cabinets',
      'Sink and tap',
      'Fridge',
      'Water dispenser',
    ])
    expect(names('Washroom')).toEqual([...EVERY_ROOM, 'Toilet', 'Basin and tap', 'Mirror'])
    expect(names('Storage')).toEqual([...EVERY_ROOM, 'Shelving'])
    expect(names('Keys & access')).toEqual([
      'Main door keys',
      'Access cards',
      'Electricity meter',
      'Water meter',
    ])
  })
})
