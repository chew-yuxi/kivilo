'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import styles from './feature-carousel.module.css'

function clamp(v: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v))
}

export function FeatureCarousel({
  tag,
  icon,
  ariaLabel,
  dark = false,
  children,
}: {
  tag: string
  icon?: ReactNode
  ariaLabel: string
  dark?: boolean
  children: ReactNode
}) {
  const trackRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const track = trackRef.current
    if (!track) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let curP = 1
    let rafId = 0

    const step = (immediate = false) => {
      rafId = 0
      const cards = Array.from(track.children) as HTMLElement[]
      if (reducedMotion || window.innerWidth < 1024) {
        for (const card of cards) {
          card.style.removeProperty('--fan-x')
          card.style.removeProperty('--fan-y')
          card.style.removeProperty('--fan-rot')
        }
        return
      }

      const vh = window.innerHeight || 900
      const r = track.getBoundingClientRect()
      const targetP = r.top <= vh * 0.62 ? 1 : clamp((vh * 1.05 - r.top) / (vh * 0.44))

      if (immediate) {
        curP = targetP
      } else {
        curP += (targetP - curP) * 0.15
      }

      const visibleCols = Math.min(cards.length, 3)
      const mid = (visibleCols - 1) / 2

      for (let i = 0; i < cards.length; i += 1) {
        const card = cards[i]
        if (curP >= 0.996) {
          card.style.removeProperty('--fan-x')
          card.style.removeProperty('--fan-y')
          card.style.removeProperty('--fan-rot')
        } else {
          const t = 1 - curP
          const offsetX = t * (mid - i) * 260
          const offsetY = t * Math.abs(mid - i) * 16
          const rotDeg = t * (i - mid) * 2.8
          card.style.setProperty('--fan-x', `${offsetX.toFixed(1)}px`)
          card.style.setProperty('--fan-y', `${offsetY.toFixed(1)}px`)
          card.style.setProperty('--fan-rot', `${rotDeg.toFixed(2)}deg`)
        }
      }

      if (!immediate && Math.abs(targetP - curP) > 0.0008) {
        rafId = window.requestAnimationFrame(() => step(false))
      }
    }

    const schedule = () => {
      if (rafId !== 0) return
      rafId = window.requestAnimationFrame(() => step(false))
    }

    step(true)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  function scrollByCard(direction: -1 | 1) {
    const el = trackRef.current
    if (!el) return
    const firstCard = el.firstElementChild as HTMLElement | null
    const stepSize = firstCard ? firstCard.offsetWidth + 24 : 460
    el.scrollBy({ left: direction * stepSize, behavior: 'smooth' })
  }

  return (
    <div className={dark ? `${styles.wrap} ${styles.wrapDark}` : styles.wrap}>
      <div className={styles.bar}>
        <span className={styles.tagPill}>
          {icon}
          <span>{tag}</span>
        </span>
        <div className={styles.controls} role="group" aria-label={`${tag} carousel navigation`}>
          <button type="button" onClick={() => scrollByCard(-1)} aria-label="Scroll previous">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button type="button" onClick={() => scrollByCard(1)} aria-label="Scroll next">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </div>
      <div ref={trackRef} className={styles.track} role="region" aria-label={ariaLabel} tabIndex={0}>
        {children}
      </div>
    </div>
  )
}
