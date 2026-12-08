'use client'

import Image from 'next/image'
import { useRef, useState } from 'react'
import styles from './app-showcase.module.css'

type ScreenKey = 'handovers' | 'repairs' | 'offline'

const SCREENS: Array<{
  key: ScreenKey
  label: string
  src: string
  alt: string
  caption: string
  badge: string
}> = [
  {
    key: 'handovers',
    label: 'Handovers',
    src: '/guides/handover-check-in-out.jpg',
    alt: 'Kivilo mobile app showing room walkthrough capture, check-in wide-angle matching, and item inventory photos.',
    caption: 'Check-in and check-out room walkthroughs with angle matching and side-by-side history.',
    badge: 'iPhone & Android',
  },
  {
    key: 'repairs',
    label: 'Repairs',
    src: '/guides/repairs-deposits.jpg',
    alt: 'Kivilo mobile app displaying the unit maintenance log, S$200 minor-repair cap, and property appliance tracking.',
    caption: 'Maintenance log, S$200 minor-repair cap, and landlord or tenant cost approvals.',
    badge: 'Shared tenancy record',
  },
  {
    key: 'offline',
    label: 'Offline queue',
    src: '/guides/offline-uploads.jpg',
    alt: 'Kivilo mobile app room photos screen saving photos on the phone until mobile signal returns.',
    caption: 'Photos stay saved on your phone in weak lift lobbies and upload automatically.',
    badge: 'Zero lost captures',
  },
]

export function AppShowcase() {
  const [active, setActive] = useState<ScreenKey>('handovers')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const currentIndex = Math.max(0, SCREENS.findIndex((screen) => screen.key === active))
  const current = SCREENS[currentIndex] ?? SCREENS[0]

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SCREENS.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + SCREENS.length) % SCREENS.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = SCREENS.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    setActive(SCREENS[nextIndex].key)
    tabRefs.current[nextIndex]?.focus()
  }

  return (
    <div className={styles.shell}>
      <div className={styles.topRow}>
        <div className={styles.tabBar} role="tablist" aria-label="Kivilo mobile app screens">
          {SCREENS.map((screen, index) => {
            const isSelected = screen.key === current.key
            return (
              <button
                key={screen.key}
                ref={(el) => {
                  tabRefs.current[index] = el
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls="app-panel"
                id={`app-tab-${screen.key}`}
                tabIndex={isSelected ? 0 : -1}
                className={isSelected ? `${styles.tab} ${styles.tabActive}` : styles.tab}
                onClick={() => setActive(screen.key)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                <span>{screen.label}</span>
              </button>
            )
          })}
        </div>
        <span className={styles.badge}>{current.badge}</span>
      </div>

      <figure
        id="app-panel"
        role="tabpanel"
        aria-labelledby={`app-tab-${current.key}`}
        className={styles.frameCard}
      >
        <div className={styles.mediaWrap}>
          <Image
            key={current.key}
            src={current.src}
            alt={current.alt}
            width={1200}
            height={760}
            sizes="(max-width: 960px) 92vw, 680px"
            loading="eager"
            unoptimized
            className={styles.media}
          />
        </div>
        <figcaption className={styles.caption}>{current.caption}</figcaption>
      </figure>
    </div>
  )
}
