'use client'

import { useEffect, useRef } from 'react'
import styles from './animated-door.module.css'

export function AnimatedDoorMark({
  size = 56,
  variant = 'pink',
  mode = 'swing',
  className,
}: {
  size?: number
  variant?: 'pink' | 'white'
  mode?: 'swing' | 'unlock' | 'sparkle' | 'seal'
  className?: string
}) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const tileColor = variant === 'white' ? '#FFFFFF' : '#DB2777'
  const fgColor = variant === 'white' ? '#DB2777' : '#FFFFFF'

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          el.setAttribute('data-active', entry.isIntersecting ? 'true' : 'false')
        }
      },
      { threshold: 0.25 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <span
      ref={ref}
      data-mode={mode}
      className={className ? `${styles.root} ${className}` : styles.root}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 100 100" fill="none" className={styles.svg}>
        <g className={styles.tile}>
          <rect width="100" height="100" rx="26" fill={tileColor} />
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            fill={fgColor}
            d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z"
          />
          <g className={styles.leaf}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              fill={fgColor}
              d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z"
            />
          </g>
        </g>
        {mode === 'sparkle' && (
          <g className={styles.sparkle} fill="#F472B6">
            <path d="M90 4 L92.6 11.4 L100 14 L92.6 16.6 L90 24 L87.4 16.6 L80 14 L87.4 11.4 Z" />
          </g>
        )}
      </svg>
    </span>
  )
}
