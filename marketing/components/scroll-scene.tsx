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
    let rafId = 0

    const update = () => {
      rafId = 0
      const vh = window.innerHeight || 900
      const trustEl = document.getElementById('trust')
      const pricingEl = document.getElementById('pricing')
      const startEl = document.getElementById('get-started')

      // Continuous 4-act canvas blend
      let pDark = 0
      if (trustEl && pricingEl) {
        const trustRect = trustEl.getBoundingClientRect()
        const pricingRect = pricingEl.getBoundingClientRect()
        const enterDark = clamp((vh * 0.96 - trustRect.top) / (vh * 0.34))
        const leaveDark = clamp((vh * 1.15 - pricingRect.top) / (vh * 0.3))
        pDark = clamp(enterDark - leaveDark)
      }

      let pRose = 0
      if (startEl) {
        const startRect = startEl.getBoundingClientRect()
        pRose = clamp((vh * 0.94 - startRect.top) / (vh * 0.34))
      }

      const rgb1 = lerpRgb(LIGHT_BG, DARK_BG, pDark)
      const finalRgb = lerpRgb(rgb1, ROSE_BG, pRose)
      const bgCss = `rgb(${finalRgb[0]}, ${finalRgb[1]}, ${finalRgb[2]})`
      root.style.setProperty('--page-bg', bgCss)
      document.documentElement.style.backgroundColor = bgCss

      // Adaptive navbar theme when scrolled over dark or rose canvases
      let navTheme: 'dark' | 'rose' | 'light' = 'light'
      const darkSurfaces = root.querySelectorAll<HTMLElement>('[data-dark-surface="true"]')
      for (const el of darkSurfaces) {
        const r = el.getBoundingClientRect()
        if (r.top <= navProbeY && r.bottom >= navProbeY) {
          navTheme = 'dark'
          break
        }
      }
      if (navTheme === 'light' && startEl) {
        const sr = startEl.getBoundingClientRect()
        if (sr.top <= navProbeY && sr.bottom >= navProbeY) {
          navTheme = 'rose'
        }
      }
      root.setAttribute('data-nav-theme', navTheme)

      // Sticky chapter headline reveal scale/opacity
      const stages = root.querySelectorAll<HTMLElement>('[data-chapter-stage]')
      for (const stage of stages) {
        if (reducedMotion) {
          stage.style.setProperty('--stage-p', '1')
          continue
        }
        const r = stage.getBoundingClientRect()
        const p = r.top <= vh * 0.56 ? 1 : clamp((vh * 0.96 - r.top) / (vh * 0.4), 0, 1)
        stage.style.setProperty('--stage-p', p.toFixed(3))
      }
    }

    const schedule = () => {
      if (rafId !== 0) return
      rafId = window.requestAnimationFrame(update)
    }

    update()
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
