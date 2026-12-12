import Link from 'next/link'
import type { ReactNode } from 'react'
import { KiviloMark } from '../../components/kivilo-mark'
import { AppInstallTrigger } from '../../components/app-install-drawer'
import styles from './resources.module.css'

export default function ResourcesLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#main">Skip to content</a>
      <div className={styles.headerWrap}>
        <header className={styles.header}>
          <Link className={styles.wordmark} href="/" aria-label="Kivilo home"><KiviloMark size={30} />kivilo</Link>
          <nav className={styles.navPill} aria-label="Main navigation">
            <Link href="/#how-it-works">Handovers</Link>
            <Link href="/virtual-staging">Virtual staging</Link>
            <Link href="/#pricing">Pricing</Link>
            <Link href="/tools">Tools</Link>
            <Link href="/compare">Compare</Link>
            <Link href="/guides">Guides</Link>
          </nav>
          <div className={styles.headerActions}>
            <a className={styles.loginLink} href="https://my.kivilo.app/login">Log in</a>
            <AppInstallTrigger className={styles.button}>Get the app</AppInstallTrigger>
          </div>
        </header>
      </div>
      <nav className={styles.mobileNavBar} aria-label="Quick navigation">
        <Link href="/">Home</Link>
        <Link href="/#pricing">Pricing</Link>
        <Link href="/virtual-staging">Virtual staging</Link>
        <Link href="/tools">Tools</Link>
        <Link href="/guides">Guides</Link>
        <Link href="/compare">Compare</Link>
      </nav>
      <main id="main">{children}</main>
      <footer className={styles.footer}>
        <p>
          © {new Date().getFullYear()} Kivilo. Property condition records and virtual staging for Singapore agents.
          <br />
          <a href="mailto:support@kivilo.app">support@kivilo.app</a>
        </p>
        <nav aria-label="Footer navigation">
          <Link href="/virtual-staging">Virtual staging</Link>
          <Link href="/tools">Tools</Link>
          <AppInstallTrigger>Get the app</AppInstallTrigger>
          <Link href="/product">Product facts</Link>
          <Link href="/compare">Comparisons</Link>
          <Link href="/guides">Guides</Link>
          <a href="https://my.kivilo.app/support">Support</a>
          <a href="https://my.kivilo.app/verify">Verify a report</a>
          <a href="https://my.kivilo.app/privacy">Privacy</a>
          <a href="https://my.kivilo.app/terms">Terms</a>
        </nav>
      </footer>
    </div>
  )
}
