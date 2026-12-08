'use client'

import { useMobilePlatform } from '../lib/mobile-platform'
import {
  APP_STORE_URL,
  AppleIcon,
  GOOGLE_PLAY_URL,
  GooglePlayIcon,
} from './app-downloads'
import { AppInstallTrigger } from './app-install-drawer'
import styles from '../app/landing.module.css'

export function HeroStoreActions() {
  const platform = useMobilePlatform()

  return (
    <>
      <div className={styles.heroActions}>
        <a
          href={APP_STORE_URL}
          className={styles.heroWhiteBtn}
          aria-label="Download Kivilo on the App Store"
        >
          <AppleIcon />
          <span>App Store</span>
        </a>
        <a
          href={GOOGLE_PLAY_URL}
          className={styles.heroWhiteBtn}
          aria-label="Download Kivilo on Google Play"
        >
          <GooglePlayIcon />
          <span>Google Play</span>
        </a>
      </div>

      <div className={styles.heroMobileAction}>
        {platform === 'ios' ? (
          <a
            href={APP_STORE_URL}
            className={styles.heroMobileBtn}
            aria-label="Download Kivilo on the App Store"
          >
            <AppleIcon />
            <span>Get on App Store</span>
          </a>
        ) : platform === 'android' ? (
          <a
            href={GOOGLE_PLAY_URL}
            className={styles.heroMobileBtn}
            aria-label="Download Kivilo on Google Play"
          >
            <GooglePlayIcon />
            <span>Get on Google Play</span>
          </a>
        ) : (
          <AppInstallTrigger className={styles.heroMobileBtn}>
            Get the app
          </AppInstallTrigger>
        )}
      </div>
    </>
  )
}
