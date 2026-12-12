'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import { WhatsAppIcon } from '../icons'
import styles from '../../app/(resources)/tools/tools.module.css'

const STORAGE_KEY = 'kivilo.sg_handover_checklist.v1'

type PropertyTypeId =
  | 'hdb-3'
  | 'hdb-4'
  | 'hdb-5'
  | 'condo-1'
  | 'condo-2'
  | 'condo-3'

type FurnishingId = 'fully' | 'partial' | 'unfurnished'

type ChecklistItem = {
  id: string
  text: string
  checked: boolean
}

type ChecklistRoom = {
  id: string
  name: string
  items: ChecklistItem[]
}

const PROPERTY_TYPES: readonly { id: PropertyTypeId; label: string; isCondo: boolean; bedrooms: number; bathrooms: number; hasStudy: boolean }[] = [
  { id: 'hdb-3', label: 'HDB 3-Room', isCondo: false, bedrooms: 2, bathrooms: 2, hasStudy: false },
  { id: 'hdb-4', label: 'HDB 4-Room', isCondo: false, bedrooms: 3, bathrooms: 2, hasStudy: false },
  { id: 'hdb-5', label: 'HDB 5-Room / Exec', isCondo: false, bedrooms: 3, bathrooms: 2, hasStudy: true },
  { id: 'condo-1', label: 'Condo 1-Bed', isCondo: true, bedrooms: 1, bathrooms: 1, hasStudy: false },
  { id: 'condo-2', label: 'Condo 2-Bed', isCondo: true, bedrooms: 2, bathrooms: 2, hasStudy: false },
  { id: 'condo-3', label: 'Condo 3-Bed+', isCondo: true, bedrooms: 3, bathrooms: 2, hasStudy: true },
]

const FURNISHINGS: readonly { id: FurnishingId; label: string }[] = [
  { id: 'fully', label: 'Fully furnished' },
  { id: 'partial', label: 'Partially furnished' },
  { id: 'unfurnished', label: 'Unfurnished' },
]

function buildChecklist(typeId: PropertyTypeId, furnishing: FurnishingId): ChecklistRoom[] {
  const spec = PROPERTY_TYPES.find((item) => item.id === typeId) ?? PROPERTY_TYPES[1]!
  const full = furnishing === 'fully'
  const partialOrFull = furnishing === 'fully' || furnishing === 'partial'

  const makeItems = (roomId: string, lines: string[]): ChecklistItem[] =>
    lines.map((text, idx) => ({ id: `${roomId}-${idx}`, text, checked: false }))

  const rooms: ChecklistRoom[] = [
    {
      id: 'keys-utilities',
      name: 'Keys, Access & SP Group Meters',
      items: makeItems('keys-utilities', [
        'Main door keys and gate keys counted and photographed',
        'Digital door lock tested (PIN reset, RFID cards, physical override keys)',
        'Letterbox key handed over and lock tested',
        ...(spec.isCondo
          ? ['Condo access cards, lift lobby fobs, and carpark transponder recorded by serial number']
          : ['HDB refuse chute seal, gate latch, and service corridor gate checked']),
        'SP Group electricity, water, and gas meter readings photographed on handover day',
        'Fibre ONT / optical termination point intact (no broken fibre patch cord)',
      ]),
    },
    {
      id: 'aircon',
      name: 'Air-Conditioning & Servicing Records',
      items: makeItems('aircon', [
        'Aircon servicing sticker and latest servicing receipt photographed (note date)',
        'Every indoor blower unit cooled to 18 C and tested for water leaks or rattling',
        'Aircon remote controls counted with working batteries and wall brackets',
        'Condenser compressor ledge / bracket and drainage trunking checked for drips',
      ]),
    },
    {
      id: 'living',
      name: 'Living & Dining',
      items: makeItems('living', [
        'Walls, ceiling, and skirting inspected for nail holes, scuffs, or paint patches',
        'Flooring (tiles, vinyl, or parquet) checked for scratches, chipped grout, or swelling',
        ...(spec.isCondo
          ? ['Balcony sliding glass doors, tracks, and lock latch glide smoothly']
          : ['Living room windows, grilles, and friction stays open and lock cleanly']),
        'Lighting fixtures, ceiling fan, switches, and wall power sockets tested',
        ...(partialOrFull ? ['Curtains, day sheers, or blinds intact with working tracks and cords'] : []),
        ...(full
          ? [
              'Sofa upholstery and cushions checked for tears, stains, and sag',
              'Dining table, dining chairs, coffee table, and TV console photographed',
              'Smart TV powered on (remote control and wall mount inspected)',
            ]
          : []),
      ]),
    },
  ]

  for (let b = 1; b <= spec.bedrooms; b++) {
    const isMaster = b === 1
    const roomId = isMaster ? 'master-bed' : `bedroom-${b}`
    rooms.push({
      id: roomId,
      name: isMaster ? 'Master Bedroom' : `Bedroom ${b}`,
      items: makeItems(roomId, [
        'Walls, door leaf, door stopper, and flooring checked for marks or dents',
        'Windows, handles, and aircon blower inspected',
        'Built-in wardrobe doors, soft-close hinges, mirrors, and shelving tested',
        ...(partialOrFull ? ['Blackout curtains or roller blinds checked for stains and smooth draw'] : []),
        ...(full
          ? [
              `${isMaster ? 'Queen or King' : 'Single or Queen'} bedframe and slats checked`,
              'Mattress checked on both sides (note existing marks or protector provided)',
              'Study desk, chair, and bedside tables inspected',
            ]
          : []),
      ]),
    })
  }

  if (spec.hasStudy) {
    rooms.push({
      id: 'study',
      name: spec.isCondo ? 'Study / Utility Room' : 'Study / Household Shelter',
      items: makeItems('study', [
        'Walls, lighting, ventilation sleeve, and floor checked',
        ...(spec.isCondo ? ['Built-in shelving or glass partition checked'] : ['Blast door gasket and lock handle operate smoothly']),
        ...(full ? ['Study table, chair, and storage rack photographed'] : []),
      ]),
    })
  }

  rooms.push({
    id: 'kitchen',
    name: 'Kitchen',
    items: makeItems('kitchen', [
      'Hob (tempered glass / induction / gas burners) tested with no hairline cracks',
      'Cooker hood suction, light, and grease filters inspected',
      'Built-in oven or microwave interior cleaned and powered on',
      ...(partialOrFull ? ['Refrigerator cooling, rubber door seals, glass shelves, and crisper drawers intact'] : []),
      'Kitchen sink, mixer tap, bottle trap, and cabinet under-sink checked for leaks',
      'Countertop (quartz / granite / solid surface) checked for chips or burn marks',
      'Cabinet doors, hinges, and drawer runners open cleanly without swelling',
    ]),
  })

  for (let bath = 1; bath <= spec.bathrooms; bath++) {
    const roomId = bath === 1 ? 'master-bath' : 'common-bath'
    rooms.push({
      id: roomId,
      name: spec.bathrooms === 1 ? 'Bathroom' : bath === 1 ? 'Master Bathroom' : 'Common Bathroom',
      items: makeItems(roomId, [
        'Shower screen glass, hinges, and silicone sealant checked for mould or leaks',
        'Instant or storage water heater switch, shower mixer, and rainshower tested',
        'WC flush cistern, bidet spray hose, and seat hinges tested without drips',
        'Basin tap, vanity cabinet doors, mirror, and exhaust fan checked',
        'Floor trap cover clean and draining freely',
      ]),
    })
  }

  rooms.push({
    id: 'yard-balcony',
    name: spec.isCondo ? 'Service Yard & Balcony' : 'Service Yard',
    items: makeItems('yard-balcony', [
      ...(partialOrFull ? ['Washing machine and dryer inlet hoses, drum gasket, and lint filter inspected'] : ['Washing machine water inlet valve and floor drain checked']),
      'Automated or pole clothes drying rack tested cleanly',
      ...(spec.isCondo
        ? ['Balcony glass railing, timber decking / tiles, and outdoor power point checked']
        : ['HDB yard louvre windows, pipework, and water heater piping checked for leaks']),
    ]),
  })

  return rooms
}

type PendingPreset = {
  type: PropertyTypeId
  furnishing: FurnishingId
  isReset: boolean
}

type SavedChecklistState = {
  propertyType: PropertyTypeId
  furnishing: FurnishingId
  unitAddress: string
  handoverDate: string
  rooms: ChecklistRoom[]
  isDirty: boolean
}

function isValidPropertyType(value: unknown): value is PropertyTypeId {
  return PROPERTY_TYPES.some((item) => item.id === value)
}

function isValidFurnishing(value: unknown): value is FurnishingId {
  return FURNISHINGS.some((item) => item.id === value)
}

function isValidRooms(value: unknown): value is ChecklistRoom[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (room) =>
        room &&
        typeof room === 'object' &&
        typeof (room as ChecklistRoom).id === 'string' &&
        typeof (room as ChecklistRoom).name === 'string' &&
        Array.isArray((room as ChecklistRoom).items) &&
        (room as ChecklistRoom).items.every(
          (item) =>
            item &&
            typeof item === 'object' &&
            typeof (item as ChecklistItem).id === 'string' &&
            typeof (item as ChecklistItem).text === 'string' &&
            typeof (item as ChecklistItem).checked === 'boolean',
        ),
    )
  )
}

const DEFAULT_CHECKLIST_STATE: SavedChecklistState = {
  propertyType: 'hdb-4',
  furnishing: 'fully',
  unitAddress: '',
  handoverDate: '',
  rooms: buildChecklist('hdb-4', 'fully'),
  isDirty: false,
}

let memoryChecklistState: SavedChecklistState | null = null
let cachedStorageRaw: string | null = null
let cachedStorageParsed: SavedChecklistState = DEFAULT_CHECKLIST_STATE
const checklistListeners = new Set<() => void>()

function emitChecklistChange() {
  for (const listener of checklistListeners) {
    listener()
  }
}

function subscribeChecklist(listener: () => void) {
  checklistListeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      memoryChecklistState = null
      cachedStorageRaw = null
      emitChecklistChange()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    checklistListeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function getChecklistSnapshot(): SavedChecklistState {
  if (memoryChecklistState) return memoryChecklistState
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_CHECKLIST_STATE
    if (raw === cachedStorageRaw) return cachedStorageParsed
    const parsed = JSON.parse(raw) as Partial<SavedChecklistState>
    if (
      isValidPropertyType(parsed.propertyType) &&
      isValidFurnishing(parsed.furnishing) &&
      isValidRooms(parsed.rooms)
    ) {
      cachedStorageRaw = raw
      cachedStorageParsed = {
        propertyType: parsed.propertyType,
        furnishing: parsed.furnishing,
        unitAddress: typeof parsed.unitAddress === 'string' ? parsed.unitAddress : '',
        handoverDate: typeof parsed.handoverDate === 'string' ? parsed.handoverDate : '',
        rooms: parsed.rooms,
        isDirty: Boolean(parsed.isDirty),
      }
      return cachedStorageParsed
    }
  } catch {
    // Ignore storage access errors in private browsing or restricted contexts.
  }
  return DEFAULT_CHECKLIST_STATE
}

function getServerChecklistSnapshot(): SavedChecklistState {
  return DEFAULT_CHECKLIST_STATE
}

function updateChecklistState(updater: (prev: SavedChecklistState) => SavedChecklistState) {
  const prev = getChecklistSnapshot()
  const next = updater(prev)
  memoryChecklistState = next
  try {
    const serialized = JSON.stringify(next)
    window.localStorage.setItem(STORAGE_KEY, serialized)
    cachedStorageRaw = serialized
    cachedStorageParsed = next
  } catch {
    // Ignore quota or storage restriction errors; in-memory state still updates.
  }
  emitChecklistChange()
}

export function HandoverChecklistTool() {
  const checklist = useSyncExternalStore(
    subscribeChecklist,
    getChecklistSnapshot,
    getServerChecklistSnapshot,
  )
  const { propertyType, furnishing, unitAddress, handoverDate, rooms, isDirty } = checklist
  const [draftItems, setDraftItems] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const [copyFallbackText, setCopyFallbackText] = useState<string | null>(null)
  const [pendingPreset, setPendingPreset] = useState<PendingPreset | null>(null)
  const hasSavedDraft = isDirty || unitAddress.length > 0 || handoverDate.length > 0

  const currentTypeLabel =
    PROPERTY_TYPES.find((item) => item.id === propertyType)?.label ?? 'Singapore Unit'
  const currentFurnishingLabel =
    FURNISHINGS.find((item) => item.id === furnishing)?.label ?? 'Fully furnished'

  function commitPreset(nextType: PropertyTypeId, nextFurnishing: FurnishingId) {
    updateChecklistState((prev) => ({
      ...prev,
      propertyType: nextType,
      furnishing: nextFurnishing,
      rooms: buildChecklist(nextType, nextFurnishing),
      isDirty: false,
    }))
    setCopied(false)
    setCopyFallbackText(null)
    setPendingPreset(null)
  }

  function requestPresetChange(nextType: PropertyTypeId, nextFurnishing: FurnishingId, isReset = false) {
    if (!isReset && nextType === propertyType && nextFurnishing === furnishing) {
      setPendingPreset(null)
      return
    }
    if (isDirty) {
      setPendingPreset({ type: nextType, furnishing: nextFurnishing, isReset })
      return
    }
    commitPreset(nextType, nextFurnishing)
  }

  const stats = useMemo(() => {
    let total = 0
    let checked = 0
    for (const room of rooms) {
      total += room.items.length
      checked += room.items.filter((item) => item.checked).length
    }
    return { total, checked, rooms: rooms.length }
  }, [rooms])

  function toggleItem(roomId: string, itemId: string) {
    setPendingPreset(null)
    updateChecklistState((prev) => ({
      ...prev,
      isDirty: true,
      rooms: prev.rooms.map((room) =>
        room.id !== roomId
          ? room
          : {
              ...room,
              items: room.items.map((item) =>
                item.id === itemId ? { ...item, checked: !item.checked } : item,
              ),
            },
      ),
    }))
  }

  function updateItemText(roomId: string, itemId: string, rawText: string) {
    const text = rawText.replace(/\r?\n/g, ' ')
    setPendingPreset(null)
    updateChecklistState((prev) => ({
      ...prev,
      isDirty: true,
      rooms: prev.rooms.map((room) =>
        room.id !== roomId
          ? room
          : {
              ...room,
              items: room.items.map((item) =>
                item.id === itemId ? { ...item, text } : item,
              ),
            },
      ),
    }))
  }

  function removeItem(roomId: string, itemId: string) {
    setPendingPreset(null)
    updateChecklistState((prev) => ({
      ...prev,
      isDirty: true,
      rooms: prev.rooms.map((room) =>
        room.id !== roomId
          ? room
          : { ...room, items: room.items.filter((item) => item.id !== itemId) },
      ),
    }))
  }

  function addItem(roomId: string) {
    const text = (draftItems[roomId] ?? '').trim()
    if (!text) return
    setPendingPreset(null)
    updateChecklistState((prev) => ({
      ...prev,
      isDirty: true,
      rooms: prev.rooms.map((room) =>
        room.id !== roomId
          ? room
          : {
              ...room,
              items: [...room.items, { id: `${roomId}-custom-${Date.now()}`, text, checked: false }],
            },
      ),
    }))
    setDraftItems((prev) => ({ ...prev, [roomId]: '' }))
  }

  const plainText = useMemo(() => {
    const headerLines = [
      `SINGAPORE RENTAL HANDOVER CHECKLIST (${currentTypeLabel}, ${currentFurnishingLabel})`,
      ...(unitAddress.trim() ? [`Unit: ${unitAddress.trim()}`] : []),
      ...(handoverDate.trim() ? [`Handover date: ${handoverDate.trim()}`] : []),
      '',
    ]
    const bodyLines = rooms.flatMap((room) => [
      `${room.name.toUpperCase()}`,
      ...room.items.map((item) => `[${item.checked ? 'x' : ' '}] ${item.text}`),
      '',
    ])
    return [...headerLines, ...bodyLines, 'Generated with kivilo.app/tools/singapore-handover-checklist'].join('\n')
  }, [currentFurnishingLabel, currentTypeLabel, handoverDate, rooms, unitAddress])

  const whatsappHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(plainText)}`,
    [plainText],
  )

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(plainText)
      setCopyFallbackText(null)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      setCopied(false)
      setCopyFallbackText(plainText)
    }
  }

  const pendingLabel = pendingPreset
    ? `${PROPERTY_TYPES.find((item) => item.id === pendingPreset.type)?.label ?? ''} (${FURNISHINGS.find((item) => item.id === pendingPreset.furnishing)?.label ?? ''})`
    : ''

  return (
    <div>
      <section className={styles.printHeader} aria-hidden="true">
        <dl className={styles.printMetaGrid}>
          <div>
            <dt>Property type</dt>
            <dd>{currentTypeLabel}</dd>
          </div>
          <div>
            <dt>Furnishing</dt>
            <dd>{currentFurnishingLabel}</dd>
          </div>
          <div>
            <dt>Unit address</dt>
            <dd>{unitAddress.trim() || '________________________________________'}</dd>
          </div>
          <div>
            <dt>Inspection date</dt>
            <dd>{handoverDate.trim() || '____________________'}</dd>
          </div>
          <div>
            <dt>Checklist scope</dt>
            <dd>
              {stats.rooms} sections, {stats.total} items ({stats.checked} checked)
            </dd>
          </div>
        </dl>
      </section>

      <section className={`${styles.tray} ${styles.noPrint}`} aria-label="Checklist configuration">
        <div className={styles.controlGrid}>
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>1. Property type</span>
            <div className={styles.pillGroup} role="group" aria-label="Property type">
              {PROPERTY_TYPES.map((item) => {
                const active = item.id === propertyType
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => requestPresetChange(item.id, furnishing)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>2. Furnishing level</span>
            <div className={styles.pillGroup} role="group" aria-label="Furnishing level">
              {FURNISHINGS.map((item) => {
                const active = item.id === furnishing
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => requestPresetChange(propertyType, item.id)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="sg-unit-address" className={styles.fieldLabel}>
              Unit address (optional, included on copy and print)
            </label>
            <input
              id="sg-unit-address"
              type="text"
              className={styles.input}
              placeholder="e.g. #12-08, 2 Martin Place, Singapore 237988"
              value={unitAddress}
              onChange={(event) => {
                const value = event.target.value
                updateChecklistState((prev) => ({ ...prev, unitAddress: value }))
              }}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="sg-handover-date" className={styles.fieldLabel}>
              Handover date (optional)
            </label>
            <input
              id="sg-handover-date"
              type="date"
              className={styles.input}
              value={handoverDate}
              onChange={(event) => {
                const value = event.target.value
                updateChecklistState((prev) => ({ ...prev, handoverDate: value }))
              }}
            />
          </div>
        </div>

        {pendingPreset && (
          <div className={styles.confirmBar} role="status" aria-live="polite">
            <p>
              {pendingPreset.isReset
                ? `Reset ${currentTypeLabel} (${currentFurnishingLabel}) to default items? Your checked boxes and edits will be cleared.`
                : `Switch to ${pendingLabel}? Your checked boxes and edits in the current list will be replaced.`}
            </p>
            <div className={styles.confirmActions}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => commitPreset(pendingPreset.type, pendingPreset.furnishing)}
              >
                {pendingPreset.isReset ? 'Reset list' : 'Replace list'}
              </button>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => setPendingPreset(null)}
              >
                Keep my edits
              </button>
            </div>
          </div>
        )}

        <div className={styles.actionRow}>
          <div className={styles.statReadout}>
            {stats.rooms} sections, {stats.checked} of {stats.total} items checked
            {hasSavedDraft ? ' (autosaved in browser)' : ''}
          </div>
          <div className={styles.actionButtons}>
            <button type="button" className={styles.primaryBtn} onClick={handleCopy}>
              {copied ? 'Checklist copied' : 'Copy checklist'}
            </button>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.whatsappBtn}
            >
              <WhatsAppIcon />
              <span>Share on WhatsApp</span>
            </a>
            <button type="button" className={styles.secondaryBtn} onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button
              type="button"
              className={styles.ghostBtn}
              onClick={() => requestPresetChange(propertyType, furnishing, true)}
            >
              Reset preset
            </button>
          </div>
        </div>

        {copyFallbackText && (
          <div className={styles.copyFallback} role="alert">
            <div className={styles.copyFallbackHead}>
              <span>Clipboard access was blocked by your browser. Select and copy your checklist below:</span>
              <button
                type="button"
                className={styles.ghostBtn}
                onClick={() => setCopyFallbackText(null)}
              >
                Dismiss
              </button>
            </div>
            <textarea
              readOnly
              rows={6}
              className={styles.textarea}
              value={copyFallbackText}
              aria-label="Plain text handover checklist"
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        )}
      </section>

      <div className={styles.roomList}>
        {rooms.map((room) => {
          const doneCount = room.items.filter((item) => item.checked).length
          return (
            <section key={room.id} className={styles.roomCard} aria-label={room.name}>
              <div className={styles.roomHead}>
                <h2>{room.name}</h2>
                <span className={styles.roomCount}>
                  {doneCount} / {room.items.length} checked
                </span>
              </div>

              <ul className={styles.checkRows}>
                {room.items.map((item) => (
                  <li key={item.id} className={styles.checkRow}>
                    <label className={styles.checkToggleWrap}>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => toggleItem(room.id, item.id)}
                        aria-label={`Mark checked: ${item.text}`}
                        className={styles.checkToggle}
                      />
                    </label>
                    <div
                      className={styles.itemEditWrap}
                      data-replicated-value={item.text}
                    >
                      <textarea
                        rows={1}
                        value={item.text}
                        aria-label={`Edit item in ${room.name}`}
                        onChange={(event) => updateItemText(room.id, item.id, event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            event.currentTarget.blur()
                          }
                        }}
                        className={`${styles.itemInput} ${item.checked ? styles.itemInputChecked : ''}`}
                      />
                    </div>
                    <span
                      className={`${styles.printItemText} ${item.checked ? styles.itemInputChecked : ''}`}
                    >
                      {item.text}
                    </span>
                    <button
                      type="button"
                      className={styles.removeItemBtn}
                      aria-label={`Remove ${item.text}`}
                      onClick={() => removeItem(room.id, item.id)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>

              <div className={styles.addItemRow}>
                <input
                  type="text"
                  className={styles.input}
                  placeholder={`Add item to ${room.name}...`}
                  aria-label={`Add item to ${room.name}`}
                  value={draftItems[room.id] ?? ''}
                  onChange={(event) =>
                    setDraftItems((prev) => ({ ...prev, [room.id]: event.target.value }))
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addItem(room.id)
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.ghostBtn}
                  onClick={() => addItem(room.id)}
                >
                  Add
                </button>
              </div>
            </section>
          )
        })}
      </div>

      <section className={styles.ctaBanner} aria-labelledby="checklist-kivilo-cta">
        <div>
          <h2 id="checklist-kivilo-cta">Run this handover with timestamped photos in Kivilo</h2>
          <p>
            Pair every room line with offline-safe evidence photos, collect both landlord and tenant signatures on your phone or browser, and freeze a SHA-256 verified PDF baseline for check-out.
          </p>
        </div>
        <a href="https://my.kivilo.app/login" className={styles.primaryBtn}>
          Start a check-in free
        </a>
      </section>
    </div>
  )
}
