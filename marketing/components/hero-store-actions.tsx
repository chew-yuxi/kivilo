'use client'

import { useMobilePlatform } from '../lib/mobile-platform'
import {
  AppleIcon,
  GooglePlayIcon,
  appStoreUrl,
  googlePlayUrl,
} from './app-downloads'
import { AppInstallTrigger } from './app-install-drawer'
import styles from '../app/landing.module.css'

export function HeroStoreActions() {
  const platform = useMobilePlatform()

  return (
    <>
      <div className={styles.heroActions}>
        <a
          href="https://my.kivilo.app/login"
          className={styles.heroPrimaryBtn}
        >
          Start free on web
        </a>
        <AppInstallTrigger className={styles.heroWhiteBtn}>
          Get the mobile app
        </AppInstallTrigger>
      </div>

      <div className={styles.heroMobileAction}>
        {platform === 'ios' ? (
          <a
            href={appStoreUrl('kivilo_web_hero')}
            className={styles.heroMobileBtn}
            aria-label="Download Kivilo on the App Store"
          >
            <AppleIcon />
            <span>Get on App Store</span>
          </a>
        ) : platform === 'android' ? (
          <a
            href={googlePlayUrl('kivilo_web_hero')}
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
        <a
          href="https://my.kivilo.app/login"
          className={styles.heroMobileWebLink}
        >
          or start free on web
        </a>
      </div>
    </>
  )
}
