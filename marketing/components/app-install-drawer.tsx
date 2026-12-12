'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { usePathname } from 'next/navigation'
import { FREE_ACTIVE_PROPERTIES } from '../../src/lib/plan-limits'
import { useMobilePlatform } from '../lib/mobile-platform'
import {
  AppleIcon,
  GooglePlayIcon,
  appStoreUrl,
  googlePlayUrl,
} from './app-downloads'
import { KiviloMark } from './kivilo-mark'
import styles from './app-install-drawer.module.css'

type DrawerContextValue = {
  openDrawer: (trigger?: HTMLElement | null) => void
}

const DrawerContext = createContext<DrawerContextValue | null>(null)

export function AppInstallProvider({
  qrCode,
  children,
}: {
  qrCode: ReactNode
  children: ReactNode
}) {
  const pathname = usePathname()
  const platform = useMobilePlatform()
  const [openedOnPath, setOpenedOnPath] = useState<string | null>(null)
  const [prevPathname, setPrevPathname] = useState<string>(pathname)
  const triggerRef = useRef<HTMLElement | null>(null)
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const wasOpenRef = useRef(false)
  const closedByUserRef = useRef(false)
  const titleId = useId()

  if (prevPathname !== pathname) {
    setPrevPathname(pathname)
    if (openedOnPath !== null) {
      setOpenedOnPath(null)
    }
  }

  const isOpen = openedOnPath !== null && openedOnPath === pathname

  const closeDrawer = useCallback(() => {
    closedByUserRef.current = true
    setOpenedOnPath(null)
  }, [])

  const openDrawer = useCallback(
    (trigger?: HTMLElement | null) => {
      closedByUserRef.current = false
      triggerRef.current = trigger ?? null
      setOpenedOnPath(pathname)
    },
    [pathname],
  )

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        const shouldRestore = closedByUserRef.current
        closedByUserRef.current = false
        const trigger = triggerRef.current
        triggerRef.current = null
        if (shouldRestore && trigger && trigger.isConnected) {
          trigger.focus()
        }
      } else {
        triggerRef.current = null
      }
      return
    }
    wasOpenRef.current = true
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtnRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeDrawer()
        return
      }
      if (event.key === 'Tab') {
        const panel = panelRef.current
        if (!panel) return
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.hasAttribute('disabled') && el.tabIndex !== -1)
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement as HTMLElement | null
        if (event.shiftKey) {
          if (!active || active === first || !panel.contains(active)) {
            event.preventDefault()
            last.focus()
          }
        } else if (!active || active === last || !panel.contains(active)) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isOpen, closeDrawer, pathname])

  const storeButtonsClass =
    platform === 'other'
      ? styles.storeButtons
      : `${styles.storeButtons} ${styles.storeButtonsSingle}`

  return (
    <DrawerContext.Provider value={{ openDrawer }}>
      <div inert={isOpen || undefined}>{children}</div>
      {isOpen && (
        <div
          className={styles.backdrop}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDrawer()
          }}
        >
          <div
            ref={panelRef}
            className={styles.panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <div className={styles.handle} aria-hidden="true" />
            <div className={styles.topRow}>
              <span className={styles.brand}>
                <KiviloMark size={30} />
                <span>kivilo</span>
              </span>
              <button
                ref={closeBtnRef}
                type="button"
                className={styles.closeBtn}
                onClick={closeDrawer}
                aria-label="Close download options"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <h2 id={titleId} className={styles.title}>
              Get Kivilo
            </h2>
            <p className={styles.subtitle}>
              Free for {FREE_ACTIVE_PROPERTIES} properties for agents. Free forever for landlords and tenants.
            </p>

            {platform === 'other' && (
              <div className={styles.qrPanel}>
                {qrCode}
                <div className={styles.qrCopy}>
                  <strong>Scan with your phone camera</strong>
                  <span>Opens Kivilo directly on iPhone or Android.</span>
                </div>
              </div>
            )}

            <div className={storeButtonsClass}>
              {platform === 'ios' ? (
                <a
                  href={appStoreUrl('kivilo_web_drawer')}
                  className={styles.storeBtn}
                  aria-label="Download Kivilo on the App Store"
                >
                  <AppleIcon />
                  <span>Download on App Store</span>
                </a>
              ) : platform === 'android' ? (
                <a
                  href={googlePlayUrl('kivilo_web_drawer')}
                  className={styles.storeBtn}
                  aria-label="Download Kivilo on Google Play"
                >
                  <GooglePlayIcon />
                  <span>Download on Google Play</span>
                </a>
              ) : (
                <>
                  <a
                    href={appStoreUrl('kivilo_web_drawer')}
                    className={styles.storeBtn}
                    aria-label="Download Kivilo on the App Store"
                  >
                    <AppleIcon />
                    <span>App Store</span>
                  </a>
                  <a
                    href={googlePlayUrl('kivilo_web_drawer')}
                    className={styles.storeBtn}
                    aria-label="Download Kivilo on Google Play"
                  >
                    <GooglePlayIcon />
                    <span>Google Play</span>
                  </a>
                </>
              )}
            </div>

            <div className={styles.partyNote}>
              <strong>Landlord or tenant?</strong>
              <p>
                Sign in free to the same app with the email your agent added to see your home,
                repairs, and documents. Only signing a report? Open the link emailed to you in any
                browser, no app needed.
              </p>
            </div>

            <p className={styles.webRow}>
              Agent using a browser?{' '}
              <a href="https://my.kivilo.app/login">Log in on web</a>
            </p>
          </div>
        </div>
      )}
    </DrawerContext.Provider>
  )
}

export function AppInstallTrigger({
  children,
  className,
  ariaLabel,
}: {
  children: ReactNode
  className?: string
  ariaLabel?: string
}) {
  const ctx = useContext(DrawerContext)

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!ctx) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return
    }
    event.preventDefault()
    ctx.openDrawer(event.currentTarget)
  }

  return (
    <a href="/app" className={className} aria-label={ariaLabel} onClick={handleClick}>
      {children}
    </a>
  )
}
