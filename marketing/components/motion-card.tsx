'use client'

import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import styles from './motion-card.module.css'

type CardStyle = CSSProperties & Record<`--${string}`, string>

export function MotionCard({
  title,
  slug,
  bg,
  ink,
  id,
  version,
}: {
  title: string
  slug: string
  bg: string
  ink: 'light' | 'dark'
  id?: string
  version?: string
}) {
  const cardRef = useRef<HTMLElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const video = videoRef.current
    const card = cardRef.current
    if (!video || !card || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            void video.play().catch(() => {})
          } else {
            video.pause()
          }
        }
      },
      { rootMargin: '100px 0px', threshold: 0.2 },
    )
    observer.observe(card)
    return () => observer.disconnect()
  }, [])

  function playOnFocus() {
    const video = videoRef.current
    if (!video) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    void video.play().catch(() => {})
  }

  function liftCard(e: PointerEvent<HTMLDivElement>) {
    playOnFocus()
    if (e.pointerType !== 'mouse') return
    const inner = innerRef.current
    if (!inner) return
    inner.style.setProperty('--lift', '-3px')
    inner.style.setProperty('--sc', '1.01')
  }

  function resetCard() {
    const inner = innerRef.current
    if (!inner) return
    inner.style.setProperty('--lift', '0px')
    inner.style.setProperty('--sc', '1')
  }

  const cardStyle: CardStyle = {
    backgroundColor: bg,
  }
  const qs = version ? `?v=${version}` : ''

  return (
    <article
      ref={cardRef}
      id={id}
      style={cardStyle}
      className={styles.card}
    >
      <div
        ref={innerRef}
        className={styles.inner}
        onPointerEnter={liftCard}
        onPointerLeave={resetCard}
      >
        <video
          ref={videoRef}
          className={styles.video}
          muted
          loop
          playsInline
          preload="metadata"
          poster={`/videos/${slug}-poster.webp${qs}`}
          aria-hidden="true"
        >
          <source src={`/videos/${slug}.webm${qs}#t=0.01`} type="video/webm" />
          <source src={`/videos/${slug}.mp4${qs}#t=0.01`} type="video/mp4" />
        </video>
        <h3 className={`${styles.title} ${ink === 'light' ? styles.inkLight : styles.inkDark}`}>
          {title}
        </h3>
      </div>
    </article>
  )
}
