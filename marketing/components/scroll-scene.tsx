'use client'

import { useEffect, useRef, type ReactNode } from 'react'

type Rgb = readonly [number, number, number]

const LIGHT_BG: Rgb = [247, 245, 250]
const DARK_BG: Rgb = [27, 20, 32]
const ROSE_BG: Rgb = [244, 198, 219]

function clamp(v: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v))
}

function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
}

export function ScrollScene({
  className,
  children,
}: {
  className: string
  children: ReactNode
}) {
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const prevHtmlBg = document.documentElement.style.backgroundColor
    const navProbeY = 44

    let curDark = 0
    let curRose = 0
    let curHero = 0
    const curStage = new Map<HTMLElement, number>()
    const curStageExit = new Map<HTMLElement, number>()
    let rafId = 0

    const step = (immediate = false) => {
      rafId = 0
      const vh = window.innerHeight || 900
      const trustEl = document.getElementById('trust')
      const lightResumeEl = document.getElementById('mobile-app') ?? document.getElementById('pricing')
      const startEl = document.getElementById('get-started')

      let targetDark = 0
      if (trustEl && lightResumeEl) {
        const trustRect = trustEl.getBoundingClientRect()
        const lightResumeRect = lightResumeEl.getBoundingClientRect()
        const isNarrow = window.innerWidth < 1020
        const enterTrigger = isNarrow ? vh * 0.88 : vh * 0.56
        const enterDark = clamp((enterTrigger - trustRect.top) / (vh * 0.22))
        const leaveDark = clamp((vh * 0.88 - lightResumeRect.top) / (vh * 0.22))
        targetDark = clamp(enterDark - leaveDark)
      }

      let targetRose = 0
      const hasRoseStart = Boolean(startEl?.hasAttribute('data-rose-surface'))
      if (startEl && hasRoseStart) {
        const startRect = startEl.getBoundingClientRect()
        targetRose = clamp((vh * 0.88 - startRect.top) / (vh * 0.32))
      }

      const targetHero = reducedMotion ? 0 : clamp(window.scrollY / 620)
      const factor = immediate || reducedMotion ? 1 : 0.16

      curDark += (targetDark - curDark) * factor
      curRose += (targetRose - curRose) * factor
      curHero += (targetHero - curHero) * factor

      let moving =
        !immediate &&
        !reducedMotion &&
        (Math.abs(targetDark - curDark) > 0.0006 ||
          Math.abs(targetRose - curRose) > 0.0006 ||
          Math.abs(targetHero - curHero) > 0.0006)

      const rgb1 = lerpRgb(LIGHT_BG, DARK_BG, clamp(curDark))
      const finalRgb = lerpRgb(rgb1, ROSE_BG, clamp(curRose))
      const bgCss = `rgb(${finalRgb[0]}, ${finalRgb[1]}, ${finalRgb[2]})`
      root.style.setProperty('--page-bg', bgCss)
      root.style.setProperty('--hero-p', curHero.toFixed(4))
      document.documentElement.style.backgroundColor = bgCss

      // Adaptive navbar theme over dark hero, dark sections, or rose closing band
      let navTheme: 'dark' | 'rose' | 'light' = curDark > 0.45 ? 'dark' : 'light'
      if (navTheme === 'light') {
        const darkSurfaces = root.querySelectorAll<HTMLElement>(
          '[data-hero-surface="true"], [data-dark-surface="true"]',
        )
        for (const el of darkSurfaces) {
          const r = el.getBoundingClientRect()
          if (r.top <= navProbeY && r.bottom >= navProbeY) {
            navTheme = 'dark'
            break
          }
        }
      }
      if (navTheme === 'light' && startEl && hasRoseStart) {
        const sr = startEl.getBoundingClientRect()
        if (curRose > 0.55 || (sr.top <= navProbeY && sr.bottom >= navProbeY)) {
          navTheme = 'rose'
        }
      }
      root.setAttribute('data-nav-theme', navTheme)

      // Sticky chapter reveal (entrance + soft recede as card carousel rises)
      const stages = root.querySelectorAll<HTMLElement>('[data-chapter-stage]')
      for (const stage of stages) {
        if (reducedMotion) {
          stage.style.setProperty('--stage-p', '1')
          stage.style.setProperty('--stage-exit', '1')
          continue
        }
        const r = stage.getBoundingClientRect()
        const rawEnter = r.top <= vh * 0.56 ? 1 : clamp((vh * 0.96 - r.top) / (vh * 0.42))
        const isTrustStage = stage.getAttribute('data-chapter-stage') === 'trust'
        const targetEnter = isTrustStage ? Math.min(rawEnter, clamp((curDark - 0.12) * 1.45)) : rawEnter
        const targetExit = r.bottom >= vh * 0.52 ? 1 : clamp((r.bottom - vh * 0.16) / (vh * 0.36), 0.25, 1)

        const prevEnter = curStage.get(stage) ?? targetEnter
        const prevExit = curStageExit.get(stage) ?? targetExit
        const nextEnter = prevEnter + (targetEnter - prevEnter) * factor
        const nextExit = prevExit + (targetExit - prevExit) * factor

        curStage.set(stage, nextEnter)
        curStageExit.set(stage, nextExit)
        if (
          !immediate &&
          (Math.abs(targetEnter - nextEnter) > 0.0006 || Math.abs(targetExit - nextExit) > 0.0006)
        ) {
          moving = true
        }

        stage.style.setProperty('--stage-p', nextEnter.toFixed(4))
        stage.style.setProperty('--stage-exit', nextExit.toFixed(4))
      }

      if (moving) {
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
      document.documentElement.style.backgroundColor = prevHtmlBg
    }
  }, [])

  return (
    <div ref={rootRef} className={className} data-nav-theme="light">
      {children}
    </div>
  )
}
