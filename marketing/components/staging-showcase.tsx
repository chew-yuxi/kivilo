'use client'

import Image from 'next/image'
import { useRef, useState, type PointerEvent } from 'react'
import {
  FREE_MONTHLY_STAGINGS,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_SGD_PER_SEAT,
} from '../../src/lib/plan-limits'
import { AppInstallTrigger } from './app-install-drawer'
import styles from './staging-showcase.module.css'

type RoomSample = {
  id: string
  label: string
  style: string
  beforeSrc: string
  afterSrc: string
  beforeAlt: string
  afterAlt: string
  lockReadout: string
  windowsStatus: string
  flooringStatus: string
  presetTag: string
}

const PRO_COST_PER_PHOTO = (PRO_PRICE_SGD_PER_SEAT / PRO_MONTHLY_STAGINGS).toFixed(2)

const ROOM_SAMPLES: readonly RoomSample[] = [
  {
    id: 'living',
    label: 'Living room',
    style: 'Modern Condo',
    beforeSrc: '/staging/living-before.jpg',
    afterSrc: '/staging/living-after.jpg',
    beforeAlt: 'Original Singapore condominium living room with clutter, laundry rack, cables, and floor boxes.',
    afterAlt: 'Virtually staged Modern Condo living room with balcony sliding glass and cove ceiling preserved.',
    lockReadout: 'Balcony sliding glass, ceiling cove, and floor tiles preserved',
    windowsStatus: 'Locked',
    flooringStatus: 'Preserved',
    presetTag: '1 credit Standard / 2 credits 2K HD',
  },
  {
    id: 'bedroom',
    label: 'Bedroom',
    style: 'Japandi',
    beforeSrc: '/staging/bedroom-before.jpg',
    afterSrc: '/staging/bedroom-after.jpg',
    beforeAlt: 'Original Singapore bedroom with unmade bedding, moving boxes, laundry basket, and power cords.',
    afterAlt: 'Virtually staged Japandi bedroom keeping the exact HDB window, aircon unit, and built-in wardrobe intact.',
    lockReadout: 'HDB window, wall aircon, and built-in wardrobe locked',
    windowsStatus: 'Locked',
    flooringStatus: 'Preserved',
    presetTag: 'True SG room clearance',
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    style: 'Declutter Only',
    beforeSrc: '/staging/kitchen-before.jpg',
    afterSrc: '/staging/kitchen-after.jpg',
    beforeAlt: 'Original Singapore kitchen counter crowded with appliances, bottles, dish rack, and groceries.',
    afterAlt: 'Decluttered kitchen with clear quartz countertop while keeping cabinetry, sink, stove, and window unchanged.',
    lockReadout: 'Cabinets, sink, stove, and window view untouched',
    windowsStatus: 'Locked',
    flooringStatus: 'Preserved',
    presetTag: 'Smart default or 1-tap declutter',
  },
  {
    id: 'yard',
    label: 'Service yard',
    style: 'Declutter Only',
    beforeSrc: '/staging/yard-before.jpg',
    afterSrc: '/staging/yard-after.jpg',
    beforeAlt: 'Original Singapore HDB service yard with hanging laundry, buckets, mop, and cardboard boxes.',
    afterAlt: 'Clean service yard keeping the louvre window, exposed piping, and washing machine alcove unchanged.',
    lockReadout: 'Louvre window, piping, and washer alcove untouched',
    windowsStatus: 'Locked',
    flooringStatus: 'Preserved',
    presetTag: 'No fake structural edits',
  },
]

export function StagingShowcase({ compact = false }: { compact?: boolean }) {
  const [activeId, setActiveId] = useState<string>('living')
  const [position, setPosition] = useState<number>(50)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const draggingRef = useRef<number | null>(null)

  const activeRoom = ROOM_SAMPLES.find((room) => room.id === activeId) ?? ROOM_SAMPLES[0]!

  function updateFromClientX(clientX: number) {
    const node = stageRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    if (!rect.width) return
    const pct = ((clientX - rect.left) / rect.width) * 100
    setPosition(Math.round(Math.max(0, Math.min(100, pct))))
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    draggingRef.current = event.pointerId
    updateFromClientX(event.clientX)
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (draggingRef.current !== event.pointerId) return
    updateFromClientX(event.clientX)
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (draggingRef.current !== event.pointerId) return
    draggingRef.current = null
  }

  return (
    <section
      className={`${styles.console} ${compact ? styles.compact : ''}`}
      data-dark-surface="true"
      aria-label="Interactive virtual staging playground"
    >
      <div className={styles.toolbar}>
        <div className={styles.roomTabs} role="tablist" aria-label="Singapore room examples">
          {ROOM_SAMPLES.map((room) => {
            const selected = room.id === activeRoom.id
            return (
              <button
                key={room.id}
                id={`staging-tab-${room.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="staging-tabpanel"
                className={`${styles.roomTab} ${selected ? styles.roomTabActive : ''}`}
                onClick={() => {
                  setActiveId(room.id)
                  setPosition(50)
                }}
              >
                {room.label}
              </button>
            )
          })}
        </div>

        <div className={styles.presetButtons} role="group" aria-label="Comparison view">
          <button
            type="button"
            className={`${styles.presetButton} ${position >= 90 ? styles.presetActive : ''}`}
            onClick={() => setPosition(100)}
          >
            Before
          </button>
          <button
            type="button"
            className={`${styles.presetButton} ${position > 10 && position < 90 ? styles.presetActive : ''}`}
            onClick={() => setPosition(50)}
          >
            Split compare
          </button>
          <button
            type="button"
            className={`${styles.presetButton} ${position <= 10 ? styles.presetActive : ''}`}
            onClick={() => setPosition(0)}
          >
            After staged
          </button>
        </div>
      </div>

      <div
        id="staging-tabpanel"
        role="tabpanel"
        aria-labelledby={`staging-tab-${activeRoom.id}`}
      >
        <div
          ref={stageRef}
          className={styles.stage}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={handlePointerEnd}
        >
        <Image
          src={activeRoom.afterSrc}
          alt={activeRoom.afterAlt}
          width={1200}
          height={900}
          sizes="(max-width: 700px) 94vw, 1080px"
          className={styles.stageImage}
          priority={compact}
          unoptimized
          draggable={false}
        />

        <div
          className={styles.beforeLayer}
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <Image
            src={activeRoom.beforeSrc}
            alt={activeRoom.beforeAlt}
            width={1200}
            height={900}
            sizes="(max-width: 700px) 94vw, 1080px"
            className={styles.stageImage}
            priority={compact}
            unoptimized
            draggable={false}
          />
        </div>

        <div
          className={styles.divider}
          style={{ left: `${position}%` }}
          aria-hidden="true"
        >
          <div className={styles.handle}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 7l-5 5 5 5" />
              <path d="M15 7l5 5-5 5" />
            </svg>
          </div>
        </div>

        <span className={styles.badgeLeft}>Before</span>

        <span className={styles.badgeRight}>
          <span>After staged</span>
          <span className={styles.styleName}>{activeRoom.style}</span>
        </span>

        <input
          type="range"
          min={0}
          max={100}
          value={position}
          aria-label={`Compare before and after staged ${activeRoom.label.toLowerCase()}`}
          className={styles.rangeInput}
          onChange={(event) => setPosition(Number(event.target.value))}
        />
      </div>

      <div className={styles.readoutBar}>
        <div className={styles.lockNote}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="11" width="16" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <span>{activeRoom.lockReadout}</span>
        </div>
        <span className={styles.presetTag}>{activeRoom.presetTag}</span>
      </div>

      <dl className={styles.proofGrid}>
        <div className={styles.proofCell}>
          <dt>Windows</dt>
          <dd>{activeRoom.windowsStatus}</dd>
        </div>
        <div className={styles.proofCell}>
          <dt>Flooring</dt>
          <dd>{activeRoom.flooringStatus}</dd>
        </div>
        <div className={styles.proofCell}>
          <dt>Architecture check</dt>
          <dd>Auto-verified</dd>
        </div>
        <div className={styles.proofCell}>
          <dt>Cost on Pro</dt>
          <dd>S${PRO_COST_PER_PHOTO} / photo</dd>
        </div>
      </dl>
      </div>

      <div className={styles.playgroundFooter}>
        <a
          href="https://my.kivilo.app/login?next=/studio"
          className={styles.playgroundPrimaryCta}
        >
          Try on your own room ({FREE_MONTHLY_STAGINGS} one-time trial credits)
        </a>
        <AppInstallTrigger className={styles.playgroundSecondaryCta}>
          Or get the mobile app
        </AppInstallTrigger>
      </div>
    </section>
  )
}
