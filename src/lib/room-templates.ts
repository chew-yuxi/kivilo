import type { FurnishingLevel, ItemCategory } from '@/generated/prisma'

type TemplateRow = { name: string; category: ItemCategory }

const EVERY_ROOM: TemplateRow[] = [
  { name: 'Walls', category: 'SURFACE' },
  { name: 'Ceiling', category: 'SURFACE' },
  { name: 'Floor', category: 'SURFACE' },
  { name: 'Door', category: 'FIXTURE' },
  { name: 'Lights and switches', category: 'FIXTURE' },
]

const KITCHEN_FIXED: TemplateRow[] = [
  { name: 'Cabinets', category: 'FIXTURE' },
  { name: 'Sink and tap', category: 'FIXTURE' },
]

const KITCHEN_APPLIANCES: TemplateRow[] = [
  { name: 'Hob', category: 'APPLIANCE' },
  { name: 'Cooker hood', category: 'APPLIANCE' },
  { name: 'Fridge', category: 'APPLIANCE' },
  { name: 'Washing machine', category: 'APPLIANCE' },
]

const BEDROOM_PARTIAL: TemplateRow[] = [
  { name: 'Wardrobe', category: 'FURNITURE' },
]

const BEDROOM_FULL: TemplateRow[] = [
  { name: 'Bed', category: 'FURNITURE' },
  { name: 'Wardrobe', category: 'FURNITURE' },
]

const LIVING: TemplateRow[] = [
  { name: 'Sofa', category: 'FURNITURE' },
  { name: 'Table', category: 'FURNITURE' },
]

const BATHROOM: TemplateRow[] = [
  { name: 'Toilet', category: 'FIXTURE' },
  { name: 'Basin and tap', category: 'FIXTURE' },
  { name: 'Shower', category: 'FIXTURE' },
  { name: 'Mirror', category: 'FIXTURE' },
]

const HALF_BATH: TemplateRow[] = [
  { name: 'Toilet', category: 'FIXTURE' },
  { name: 'Basin and tap', category: 'FIXTURE' },
  { name: 'Mirror', category: 'FIXTURE' },
]

const GATE_AND_PORCH: TemplateRow[] = [
  { name: 'Driveway and paving', category: 'SURFACE' },
  { name: 'Boundary walls and fence', category: 'SURFACE' },
  { name: 'Porch ceiling and lights', category: 'FIXTURE' },
  { name: 'Intercom and doorbell', category: 'FIXTURE' },
  { name: 'Autogate and motor', category: 'APPLIANCE' },
]

const GARDEN_PATIO: TemplateRow[] = [
  { name: 'Lawn and landscaping', category: 'SURFACE' },
  { name: 'Patio flooring', category: 'SURFACE' },
  { name: 'Outdoor lighting', category: 'FIXTURE' },
  { name: 'Drainage and taps', category: 'FIXTURE' },
]

const POOL: TemplateRow[] = [
  { name: 'Pool tiles and coping', category: 'SURFACE' },
  { name: 'Pool deck', category: 'SURFACE' },
  { name: 'Pool fence and gate', category: 'FIXTURE' },
  { name: 'Pool lighting', category: 'FIXTURE' },
  { name: 'Pump and filtration system', category: 'APPLIANCE' },
]

const ROOF_TERRACE: TemplateRow[] = [
  { name: 'Floor tiles and waterproofing', category: 'SURFACE' },
  { name: 'Railing and parapet wall', category: 'FIXTURE' },
  { name: 'Floor traps and drainage', category: 'FIXTURE' },
  { name: 'Outdoor lights and sockets', category: 'FIXTURE' },
]

const MAIN_DOOR_GATE: TemplateRow[] = [
  { name: 'Entry floor and walls', category: 'SURFACE' },
  { name: 'Metal gate and lock', category: 'FIXTURE' },
  { name: 'Main door and lock', category: 'FIXTURE' },
  { name: 'Doorbell and intercom', category: 'FIXTURE' },
  { name: 'Lights and switches', category: 'FIXTURE' },
]

const AIRCON_UNITS: TemplateRow[] = [
  { name: 'Aircon fan coil units', category: 'APPLIANCE' },
  { name: 'Aircon compressor', category: 'APPLIANCE' },
  { name: 'Aircon remotes', category: 'OTHER' },
  { name: 'Last servicing record', category: 'OTHER' },
]

function keysAndMetersRows(name: string, furnished: boolean): TemplateRow[] {
  const rows: TemplateRow[] = []
  if (name.includes('remote')) {
    rows.push(
      { name: 'Gate and door keys', category: 'OTHER' },
      { name: 'Autogate remotes', category: 'OTHER' },
    )
  } else if (name.includes('access')) {
    rows.push(
      { name: 'Main door keys', category: 'OTHER' },
      { name: 'Access cards', category: 'OTHER' },
    )
    if (name.includes('card')) {
      rows.push({ name: 'Letterbox key', category: 'OTHER' })
      if (furnished) rows.push({ name: 'Aircon and TV remotes', category: 'OTHER' })
    }
  } else {
    rows.push(
      { name: 'Main door and gate keys', category: 'OTHER' },
      { name: 'Letterbox key', category: 'OTHER' },
    )
  }
  if (name.includes('meter')) {
    rows.push(
      { name: 'Electricity meter', category: 'METER' },
      { name: 'Water meter', category: 'METER' },
      { name: 'Gas meter', category: 'METER' },
    )
  } else if (name.includes('access') && !name.includes('card')) {
    // Commercial "Keys & access" also checks utility meters at handover.
    rows.push(
      { name: 'Electricity meter', category: 'METER' },
      { name: 'Water meter', category: 'METER' },
    )
  }
  return rows
}

/// Strips an optional walking-order level prefix such as "Outside ", "L1 ",
/// "L2 ", "Basement ", or "Attic " (with legacy middot separator) so template matching works with or without levels.
function stripLevelPrefix(roomName: string): string {
  return roomName.toLowerCase().trim().replace(/^(?:outside|basement|attic|b\d+|l\d+)\s*·\s*/i, '')
}

/// The standard rows a new room starts with, chosen by its name since that is all a new
/// room has. They are ordinary lines: the inspector edits, removes or adds to them
/// exactly as to a line they added themselves.
export function templateRows(
  roomName: string,
  furnishing: FurnishingLevel = 'FULLY_FURNISHED',
): TemplateRow[] {
  const name = stripLevelPrefix(roomName)
  const furnished = furnishing !== 'UNFURNISHED'
  const fullyFurnished = furnishing === 'FULLY_FURNISHED'

  // Dedicated handover checklists that do not have room walls/ceilings.
  if (name.includes('key') || name.includes('meter')) {
    return keysAndMetersRows(name, furnished)
  }
  if (name.includes('aircon')) {
    return [...AIRCON_UNITS]
  }
  if (name.includes('car porch') || name.includes('carporch') || (name.includes('gate') && !name.includes('main door'))) {
    return [...GATE_AND_PORCH]
  }
  if (name.includes('main door') && name.includes('gate')) {
    return [...MAIN_DOOR_GATE]
  }
  if (name.includes('garden') || name.includes('patio')) {
    return [
      ...GARDEN_PATIO,
      ...(fullyFurnished ? [{ name: 'Outdoor furniture', category: 'FURNITURE' as const }] : []),
    ]
  }
  if (name === 'pool' || name.includes('swimming pool')) {
    return [...POOL]
  }
  if (name.includes('roof terrace')) {
    return [
      ...ROOF_TERRACE,
      ...(fullyFurnished ? [{ name: 'Outdoor furniture', category: 'FURNITURE' as const }] : []),
    ]
  }

  const living = name.includes('living') || name.includes('lounge') || name === 'hall'
  const bedroom = name.includes('bedroom') || name.includes('bed room')
  const helper = name.includes('helper') || name.includes('maid')
  const yard = name.includes('yard')
  const fullBath = ['bath', 'toilet', 'shower', 'wc'].some((word) => name.includes(word))
  const halfBath = !fullBath && (name.includes('powder') || name.includes('washroom'))
  const bombShelter = name.includes('bomb shelter') || name.includes('household shelter')
  const reception = name.includes('reception') || name.includes('main area')
  const meeting = name.includes('meeting')
  const pantry = name.includes('pantry')
  const storage = name === 'storage' || name.startsWith('storage ')

  return [
    ...EVERY_ROOM,
    ...(name.includes('kitchen') ? KITCHEN_FIXED : []),
    ...(name.includes('kitchen') && furnished ? KITCHEN_APPLIANCES : []),
    ...(pantry
      ? [
          ...KITCHEN_FIXED,
          ...(furnished
            ? [
                { name: 'Fridge', category: 'APPLIANCE' as const },
                { name: 'Water dispenser', category: 'APPLIANCE' as const },
              ]
            : []),
        ]
      : []),
    ...(yard
      ? [
          { name: 'Laundry rack', category: 'FIXTURE' as const },
          ...(furnished ? [{ name: 'Washing machine', category: 'APPLIANCE' as const }] : []),
        ]
      : []),
    ...(bedroom || helper
      ? fullyFurnished
        ? BEDROOM_FULL
        : furnished
          ? BEDROOM_PARTIAL
          : []
      : []),
    ...(living && fullyFurnished ? LIVING : []),
    ...(name.includes('dining') && !living && fullyFurnished
      ? [{ name: 'Table', category: 'FURNITURE' as const }]
      : []),
    ...(fullBath ? BATHROOM : []),
    ...(halfBath ? HALF_BATH : []),
    ...(bombShelter
      ? [
          { name: 'Blast door and seal', category: 'FIXTURE' as const },
          { name: 'Ventilation sleeves', category: 'FIXTURE' as const },
          ...(furnished ? [{ name: 'Shelving', category: 'FURNITURE' as const }] : []),
        ]
      : []),
    ...(reception
      ? [
          { name: 'Power sockets and data points', category: 'FIXTURE' as const },
          { name: 'Aircon units', category: 'APPLIANCE' as const },
          ...(fullyFurnished
            ? [
                { name: 'Reception desk', category: 'FURNITURE' as const },
                { name: 'Workstations and chairs', category: 'FURNITURE' as const },
              ]
            : []),
        ]
      : []),
    ...(meeting
      ? [
          { name: 'Glass partition', category: 'FIXTURE' as const },
          { name: 'Aircon unit', category: 'APPLIANCE' as const },
          ...(fullyFurnished ? [{ name: 'Meeting table and chairs', category: 'FURNITURE' as const }] : []),
        ]
      : []),
    ...(storage && furnished ? [{ name: 'Shelving', category: 'FURNITURE' as const }] : []),
  ]
}
