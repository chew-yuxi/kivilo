import styles from './app-downloads.module.css'

export const APP_STORE_URL = 'https://apps.apple.com/sg/app/kivilo/id6821514302'
export const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo'

export function appStoreUrl(campaign = 'kivilo_web_home'): string {
  return `${APP_STORE_URL}?ct=${encodeURIComponent(campaign)}&mt=8`
}

export function googlePlayUrl(campaign = 'kivilo_web_home'): string {
  const referrer = `utm_source=kivilo_web&utm_medium=cta&utm_campaign=${campaign}`
  return `${GOOGLE_PLAY_URL}&referrer=${encodeURIComponent(referrer)}`
}

export function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="26" aria-hidden="true" fill="currentColor">
      <path d="M17.1 12.3c0-2.2 1.8-3.3 1.9-3.4-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.7.8-3.4.8-.7 0-1.7-.8-2.8-.8-1.5 0-2.9.9-3.7 2.2-1.6 2.7-.4 6.8 1.1 8.9.7 1 1.5 2.1 2.6 2.1 1.1 0 1.4-.7 2.8-.7 1.3 0 1.6.7 2.8.7s1.9-1 2.6-2c.8-1.2 1.2-2.4 1.2-2.5-.1 0-2.7-1-2.7-3.5ZM14.8 5.7c.6-.8 1.1-1.9 1-3-1 .1-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4Z" />
    </svg>
  )
}

export function GooglePlayIcon() {
  return (
    <svg viewBox="0 0 24 27" width="22" height="26" aria-hidden="true">
      <path d="M1 1.3 13.2 13.5 1 25.7Z" fill="#4285f4" />
      <path d="m1 1.3 15.5 8.8-3.3 3.4Z" fill="#34a853" />
      <path d="m13.2 13.5 3.3-3.4 5.5 3.1c.3.2.3.4 0 .6l-5.5 3.1Z" fill="#fbbc04" />
      <path d="m1 25.7 12.2-12.2 3.3 3.4Z" fill="#ea4335" />
    </svg>
  )
}

export function StoreButtons({
  dark = false,
  campaign = 'kivilo_web_home',
}: {
  dark?: boolean
  campaign?: string
}) {
  const storeClass = dark ? `${styles.store} ${styles.storeDark}` : styles.store
  return (
    <div className={styles.options}>
      <a
        className={storeClass}
        href={appStoreUrl(campaign)}
        aria-label="Download Kivilo on the App Store"
      >
        <AppleIcon />
        <span>App Store</span>
      </a>
      <a
        className={storeClass}
        href={googlePlayUrl(campaign)}
        aria-label="Download Kivilo on Google Play"
      >
        <GooglePlayIcon />
        <span>Google Play</span>
      </a>
    </div>
  )
}

export function AppDownloads({
  dark = false,
  campaign = 'kivilo_web_home',
}: {
  dark?: boolean
  campaign?: string
}) {
  return (
    <div className={dark ? `${styles.downloads} ${styles.downloadsDark}` : styles.downloads}>
      <p>Prefer an app?</p>
      <StoreButtons dark={dark} campaign={campaign} />
    </div>
  )
}
