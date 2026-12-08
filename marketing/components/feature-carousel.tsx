'use client'

import {
  Children,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import styles from './feature-carousel.module.css'

type CardWrapStyle = CSSProperties & Record<`--${string}`, string>

type DragState = {
  pointerId: number
  startX: number
  startY: number
  startOffset: number
  lastX: number
  lastTime: number
  velocity: number
  moved: boolean
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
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
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const items = Children.toArray(children)

  const [dealt, setDealt] = useState(true)
  const [animated, setAnimated] = useState(false)
  const [deckOffsets, setDeckOffsets] = useState<number[]>(() => items.map(() => 0))
  const [desktopMode, setDesktopMode] = useState(true)
  const [canScrollDesktop, setCanScrollDesktop] = useState(false)
  const [desktopNav, setDesktopNav] = useState({ canPrev: false, canNext: false })
  const [mobileNav, setMobileNav] = useState({ canPrev: false, canNext: false })

  const dealtRef = useRef(true)
  const slideOffsetRef = useRef(0)
  const maxSlideRef = useRef(0)
  const desktopModeRef = useRef(true)
  const dragStateRef = useRef<DragState | null>(null)
  const suppressClickRef = useRef(false)
  const wheelSettleTimerRef = useRef<number | null>(null)
  const clickResetTimerRef = useRef<number | null>(null)

  const applySlide = useCallback((offset: number, instant: boolean) => {
    const track = trackRef.current
    slideOffsetRef.current = offset

    if (track) {
      track.dataset.dragging = instant ? 'true' : 'false'
      track.style.transform =
        desktopModeRef.current && Math.abs(offset) > 0.1
          ? `translate3d(${-offset}px, 0, 0)`
          : ''
    }

    if (desktopModeRef.current) {
      const limit = maxSlideRef.current
      const nextCanPrev = offset > 2
      const nextCanNext = limit > 4 && offset < limit - 2
      setDesktopNav((prev) =>
        prev.canPrev === nextCanPrev && prev.canNext === nextCanNext
          ? prev
          : { canPrev: nextCanPrev, canNext: nextCanNext },
      )
    }
  }, [])

  const ensureDealt = useCallback(() => {
    if (!dealtRef.current) {
      dealtRef.current = true
      setDealt(true)
    }
  }, [])

  const measureLayout = useCallback(() => {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!viewport || !track) return { nextMaxSlide: 0 }

    const slots = Array.from(track.children) as HTMLElement[]
    if (slots.length === 0) return { nextMaxSlide: 0 }

    const padLeft = Number.parseFloat(getComputedStyle(track).paddingLeft) || 24
    const padRight = Number.parseFloat(getComputedStyle(track).paddingRight) || padLeft
    const lastSlot = slots[slots.length - 1]
    const contentEnd = lastSlot.offsetLeft + lastSlot.offsetWidth + padRight
    const nextMaxSlide = Math.max(0, Math.round(contentEnd - viewport.clientWidth))
    maxSlideRef.current = nextMaxSlide
    setCanScrollDesktop(window.innerWidth >= 1024 && nextMaxSlide > 4)

    const clamped = clamp(slideOffsetRef.current, 0, nextMaxSlide)
    applySlide(clamped, false)

    if (slots.length <= 1 || window.innerWidth < 1024) {
      setDeckOffsets(slots.map(() => 0))
      return { nextMaxSlide }
    }

    const cardW = slots[0].offsetWidth
    const stackCount = Math.min(slots.length, 4)
    const deckStep = 24
    const stackWidth = cardW + (stackCount - 1) * deckStep
    const deckLeft = Math.max(padLeft, (viewport.clientWidth - stackWidth) / 2)

    const nextOffsets = slots.map((slot, i) => {
      const targetX = deckLeft + Math.min(i, 3) * deckStep
      return Math.round(targetX - slot.offsetLeft)
    })
    setDeckOffsets(nextOffsets)
    return { nextMaxSlide }
  }, [applySlide])

  const syncMobileControls = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth)
    setMobileNav({
      canPrev: viewport.scrollLeft > 4,
      canNext: maxScroll > 6 && viewport.scrollLeft < maxScroll - 4,
    })
  }, [])

  useEffect(() => {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!viewport || !track) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const isDesktop = () => window.innerWidth >= 1024
    const canAnimate = () => !reducedMotion && isDesktop()

    desktopModeRef.current = isDesktop()
    setDesktopMode(desktopModeRef.current)
    measureLayout()
    syncMobileControls()

    const initialRect = viewport.getBoundingClientRect()
    const initialVh = window.innerHeight || 900
    if (canAnimate() && initialRect.top > initialVh * 0.72) {
      dealtRef.current = false
      setDealt(false)
    } else {
      dealtRef.current = true
      setDealt(true)
    }

    let raf1 = 0
    let raf2 = 0
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setAnimated(true)
      })
    })

    let scrollRaf = 0
    const evaluateScroll = () => {
      scrollRaf = 0
      if (!canAnimate()) {
        if (!dealtRef.current) {
          dealtRef.current = true
          setDealt(true)
        }
        return
      }
      const vh = window.innerHeight || 900
      const rect = viewport.getBoundingClientRect()
      if (!dealtRef.current && rect.top <= vh * 0.66) {
        dealtRef.current = true
        setDealt(true)
      } else if (dealtRef.current && rect.top > vh * 1.15) {
        measureLayout()
        applySlide(0, false)
        dealtRef.current = false
        setDealt(false)
      }
    }

    const onScroll = () => {
      if (scrollRaf !== 0) return
      scrollRaf = window.requestAnimationFrame(evaluateScroll)
    }

    const onResize = () => {
      desktopModeRef.current = isDesktop()
      setDesktopMode(desktopModeRef.current)
      if (!canAnimate()) {
        dealtRef.current = true
        setDealt(true)
      }
      measureLayout()
      syncMobileControls()
    }

    const onWheel = (e: WheelEvent) => {
      if (!desktopModeRef.current || maxSlideRef.current <= 4) return

      const rawX =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0.5
          ? e.deltaX
          : e.shiftKey && Math.abs(e.deltaY) > 0.5
            ? e.deltaY
            : 0
      if (rawX === 0) return

      const scale = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 360 : 1
      const delta = rawX * scale
      const prev = slideOffsetRef.current
      const next = clamp(Math.round(prev + delta), 0, maxSlideRef.current)
      if (next === prev) return

      e.preventDefault()
      ensureDealt()
      applySlide(next, true)

      if (wheelSettleTimerRef.current !== null) {
        window.clearTimeout(wheelSettleTimerRef.current)
      }
      wheelSettleTimerRef.current = window.setTimeout(() => {
        if (trackRef.current) {
          trackRef.current.dataset.dragging = 'false'
        }
        wheelSettleTimerRef.current = null
      }, 140)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (!desktopModeRef.current || maxSlideRef.current <= 4) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const target = e.target as HTMLElement | null
      if (target?.closest('button, a, input, video[controls]')) return

      if (wheelSettleTimerRef.current !== null) {
        window.clearTimeout(wheelSettleTimerRef.current)
        wheelSettleTimerRef.current = null
      }
      if (clickResetTimerRef.current !== null) {
        window.clearTimeout(clickResetTimerRef.current)
        clickResetTimerRef.current = null
      }

      dragStateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startOffset: slideOffsetRef.current,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocity: 0,
        moved: false,
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        finishDrag(e)
        return
      }

      const totalDx = e.clientX - drag.startX
      const totalDy = e.clientY - drag.startY

      if (!drag.moved) {
        if (Math.abs(totalDy) > Math.abs(totalDx) && Math.abs(totalDy) > 6) {
          dragStateRef.current = null
          return
        }
        if (Math.abs(totalDx) < 5) return
        drag.moved = true
        suppressClickRef.current = true
        viewport.dataset.dragging = 'true'
        ensureDealt()
        if (viewport.setPointerCapture) {
          try {
            viewport.setPointerCapture(e.pointerId)
          } catch {
            // Pointer capture can throw if pointer is already inactive.
          }
        }
      }

      const now = performance.now()
      const dt = Math.max(4, now - drag.lastTime)
      const instVelocity = (e.clientX - drag.lastX) / dt
      drag.velocity = instVelocity * 0.65 + drag.velocity * 0.35
      drag.lastX = e.clientX
      drag.lastTime = now

      const raw = drag.startOffset - totalDx
      const limit = maxSlideRef.current
      const visualOffset =
        raw < 0 ? raw * 0.22 : raw > limit ? limit + (raw - limit) * 0.22 : raw
      applySlide(Math.round(visualOffset), true)
    }

    const finishDrag = (e: PointerEvent) => {
      const drag = dragStateRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      dragStateRef.current = null

      if (!drag.moved) {
        viewport.dataset.dragging = 'false'
        return
      }

      viewport.dataset.dragging = 'false'
      if (viewport.hasPointerCapture?.(e.pointerId)) {
        try {
          viewport.releasePointerCapture(e.pointerId)
        } catch {
          // Ignore if already released.
        }
      }

      const totalDx = e.clientX - drag.startX
      const raw = drag.startOffset - totalDx
      const projected = raw - drag.velocity * 240
      const target = clamp(Math.round(projected), 0, maxSlideRef.current)
      applySlide(target, false)

      clickResetTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false
        clickResetTimerRef.current = null
      }, 90)
    }

    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            onResize()
          })
    ro?.observe(viewport)

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)
    viewport.addEventListener('scroll', syncMobileControls, { passive: true })
    viewport.addEventListener('wheel', onWheel, { passive: false })
    viewport.addEventListener('pointerdown', onPointerDown)
    viewport.addEventListener('pointermove', onPointerMove)
    viewport.addEventListener('lostpointercapture', finishDrag)

    return () => {
      if (raf1 !== 0) window.cancelAnimationFrame(raf1)
      if (raf2 !== 0) window.cancelAnimationFrame(raf2)
      if (scrollRaf !== 0) window.cancelAnimationFrame(scrollRaf)
      if (wheelSettleTimerRef.current !== null) window.clearTimeout(wheelSettleTimerRef.current)
      if (clickResetTimerRef.current !== null) window.clearTimeout(clickResetTimerRef.current)
      ro?.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', finishDrag)
      viewport.removeEventListener('scroll', syncMobileControls)
      viewport.removeEventListener('wheel', onWheel)
      viewport.removeEventListener('pointerdown', onPointerDown)
      viewport.removeEventListener('pointermove', onPointerMove)
      viewport.removeEventListener('lostpointercapture', finishDrag)
    }
  }, [applySlide, ensureDealt, measureLayout, syncMobileControls])

  function scrollByCard(direction: -1 | 1) {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!viewport || !track) return

    ensureDealt()

    const firstSlot = track.firstElementChild as HTMLElement | null
    const gap = Number.parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 24
    const stepSize = firstSlot ? firstSlot.offsetWidth + gap : 440

    if (window.innerWidth >= 1024) {
      const slots = Array.from(track.children) as HTMLElement[]
      const padRight = Number.parseFloat(getComputedStyle(track).paddingRight) || 24
      const lastSlot = slots[slots.length - 1]
      const limit = lastSlot
        ? Math.max(0, Math.round(lastSlot.offsetLeft + lastSlot.offsetWidth + padRight - viewport.clientWidth))
        : 0
      maxSlideRef.current = limit
      const next = clamp(Math.round(slideOffsetRef.current + direction * stepSize), 0, limit)
      applySlide(next, false)
      return
    }

    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth'
    viewport.scrollBy({ left: direction * stepSize, behavior })
  }

  function handleViewportClickCapture(e: MouseEvent<HTMLDivElement>) {
    if (suppressClickRef.current) {
      e.preventDefault()
      e.stopPropagation()
      suppressClickRef.current = false
      if (clickResetTimerRef.current !== null) {
        window.clearTimeout(clickResetTimerRef.current)
        clickResetTimerRef.current = null
      }
      return
    }

    if (!desktopModeRef.current || maxSlideRef.current <= 4) return
    const target = e.target as HTMLElement | null
    if (target?.closest('button, a, input, video[controls]')) return

    const slot = target?.closest('[data-carousel-slot="true"]') as HTMLElement | null
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!slot || !viewport || !track) return

    const vpRect = viewport.getBoundingClientRect()
    const slotRect = slot.getBoundingClientRect()
    const pad = Number.parseFloat(getComputedStyle(track).paddingLeft) || 24

    if (slotRect.right > vpRect.right - 8) {
      ensureDealt()
      const next = clamp(
        Math.round(slideOffsetRef.current + (slotRect.right - vpRect.right) + pad),
        0,
        maxSlideRef.current,
      )
      applySlide(next, false)
    } else if (slotRect.left < vpRect.left + 8) {
      ensureDealt()
      const next = clamp(
        Math.round(slideOffsetRef.current - (vpRect.left - slotRect.left + pad)),
        0,
        maxSlideRef.current,
      )
      applySlide(next, false)
    }
  }

  function handleViewportKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      scrollByCard(-1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      scrollByCard(1)
    }
  }

  const canPrev = desktopMode ? desktopNav.canPrev : mobileNav.canPrev
  const canNext = desktopMode ? desktopNav.canNext : mobileNav.canNext

  return (
    <div className={dark ? `${styles.wrap} ${styles.wrapDark}` : styles.wrap}>
      <div className={styles.bar}>
        <span className={styles.tagPill}>
          {icon}
          <span>{tag}</span>
        </span>
        <div className={styles.controls} role="group" aria-label={`${tag} carousel navigation`}>
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            disabled={!canPrev}
            aria-label="Scroll previous"
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            disabled={!canNext}
            aria-label="Scroll next"
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={styles.viewport}
        data-dealt={dealt ? 'true' : 'false'}
        data-animated={animated ? 'true' : 'false'}
        data-scrollable={canScrollDesktop ? 'true' : 'false'}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        onClickCapture={handleViewportClickCapture}
        onKeyDown={handleViewportKeyDown}
      >
        <div ref={trackRef} className={styles.track}>
          {items.map((child, i) => {
            const cardWrapStyle: CardWrapStyle = {
              '--deck-x': `${deckOffsets[i] ?? 0}px`,
            }
            return (
              <div
                key={i}
                className={styles.slot}
                data-carousel-slot="true"
                style={{ zIndex: items.length - i }}
              >
                <div className={styles.cardWrap} style={cardWrapStyle}>
                  {child}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
