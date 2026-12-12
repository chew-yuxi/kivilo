'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { WhatsAppIcon } from '../icons'
import {
  CEA_DISCLOSURE_CHECKLIST,
  CEA_STAGING_SCOPES,
  type ScopeId,
} from '../../content/tools'
import styles from '../../app/(resources)/tools/tools.module.css'

type PortalId = 'propertyguru' | '99co' | 'edgeprop-whatsapp'

const PORTALS: readonly { id: PortalId; label: string; note: string }[] = [
  { id: 'propertyguru', label: 'PropertyGuru', note: 'Structured bullet lead + clear bottom disclosure block' },
  { id: '99co', label: '99.co', note: 'Clean scannable highlights + concise CEA visual notice' },
  { id: 'edgeprop-whatsapp', label: 'EdgeProp / WhatsApp', note: 'Compact mobile-ready caption + disclosure footer' },
]

export function CeaDisclosureTool() {
  const [portal, setPortal] = useState<PortalId>('propertyguru')
  const [scope, setScope] = useState<ScopeId>('virtual-furniture')
  const [highlights, setHighlights] = useState(
    '3-Bed 1,055 sqft, high floor with unblocked greenery view, 4-min walk to Great World MRT, bright squarish layout.',
  )
  const [agentDetails, setAgentDetails] = useState('')
  const [includeOriginalsLine, setIncludeOriginalsLine] = useState(true)
  const [copiedMode, setCopiedMode] = useState<'full' | 'footer' | null>(null)
  const [copyError, setCopyError] = useState<string | null>(null)

  const activePortal = PORTALS.find((item) => item.id === portal) ?? PORTALS[0]!
  const activeScope = CEA_STAGING_SCOPES.find((item) => item.id === scope) ?? CEA_STAGING_SCOPES[0]!

  const { fullText, footerText } = useMemo(() => {
    const cleanHighlights = highlights.trim()
    const cleanAgent = agentDetails.trim()
    const originalsLine = includeOriginalsLine
      ? ' Unedited actual-condition photos are included in this listing and available on request before viewing.'
      : ''

    const footer = [
      `Photo disclosure (${activeScope.badgeText}): ${activeScope.scopeSentence}${originalsLine}`,
      'Unit is leased or sold on an as-is basis per physical viewing and written agreement.',
      ...(cleanAgent ? [`Advertised by: ${cleanAgent}`] : []),
    ].join('\n')

    if (!cleanHighlights) {
      return { fullText: footer, footerText: footer }
    }

    let body = ''
    if (portal === 'propertyguru') {
      const parts = cleanHighlights
        .split(/\n+|,\s+/)
        .map((part) => part.trim())
        .filter(Boolean)
      const bullets = parts.map((line) => `- ${line}`).join('\n')
      body = `Key unit highlights:\n${bullets}\n\nContact to arrange a physical viewing and receive the full unedited photo set.`
    } else if (portal === '99co') {
      body = `Unit overview:\n${cleanHighlights}\n\nBook an in-person viewing to inspect the actual layout, fittings, and natural lighting.`
    } else {
      body = `${cleanHighlights}\n\nPM to book a viewing or request the unedited room photos.`
    }

    return {
      fullText: `${body}\n\n${footer}`,
      footerText: footer,
    }
  }, [activeScope, agentDetails, highlights, includeOriginalsLine, portal])

  async function copyContent(mode: 'full' | 'footer') {
    const value = mode === 'full' ? fullText : footerText
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(value)
      setCopyError(null)
      setCopiedMode(mode)
      window.setTimeout(() => {
        setCopiedMode((current) => (current === mode ? null : current))
      }, 2400)
    } catch {
      setCopiedMode(null)
      setCopyError(
        mode === 'full'
          ? 'Clipboard access was blocked by your browser. Select the generated text above and press Ctrl+C or Cmd+C.'
          : 'Clipboard access was blocked by your browser. Select the disclosure block at the bottom of the box above and copy it manually.',
      )
    }
  }

  return (
    <div>
      <section className={styles.tray} aria-label="Disclosure settings">
        <div className={styles.controlGrid}>
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>1. Portal or channel</span>
            <div className={styles.pillGroup} role="group" aria-label="Target portal">
              {PORTALS.map((item) => {
                const active = item.id === portal
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setPortal(item.id)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            <span className={styles.fieldHint}>{activePortal.note}</span>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>2. Staging scope</span>
            <div className={styles.pillGroup} role="group" aria-label="Staging scope">
              {CEA_STAGING_SCOPES.map((item) => {
                const active = item.id === scope
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setScope(item.id)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            <span className={styles.fieldHint}>Suggested image label: &ldquo;{activeScope.badgeText}&rdquo;</span>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="cea-unit-highlights" className={styles.fieldLabel}>
              Unit highlights (optional)
            </label>
            <textarea
              id="cea-unit-highlights"
              className={styles.textarea}
              placeholder="e.g. 2-Bed 786 sqft, high floor, 5 min to Tiong Bahru MRT, newly serviced aircon"
              value={highlights}
              onChange={(event) => setHighlights(event.target.value)}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="cea-agent-particulars" className={styles.fieldLabel}>
              Agent name, CEA reg &amp; agency licence (optional)
            </label>
            <input
              id="cea-agent-particulars"
              type="text"
              className={styles.input}
              placeholder="e.g. Alex Tan (CEA R012345A) / Example Realty (L3001234A)"
              value={agentDetails}
              onChange={(event) => setAgentDetails(event.target.value)}
            />
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                className={styles.checkToggle}
                checked={includeOriginalsLine}
                onChange={(event) => setIncludeOriginalsLine(event.target.checked)}
              />
              <span>State that unedited actual photos are available</span>
            </label>
          </div>
        </div>
      </section>

      <section className={styles.darkConsole} aria-label="Generated CEA disclosure and listing caption">
        <div className={styles.consoleTop}>
          <span className={styles.consoleTitle}>
            {activePortal.label} copy ({activeScope.label})
          </span>
          <span className={styles.consoleMeta}>{fullText.length} characters</span>
        </div>

        <pre className={styles.consoleOutput}>{fullText}</pre>

        <div className={styles.consoleActions}>
          <button type="button" className={styles.primaryBtn} onClick={() => copyContent('full')}>
            {copiedMode === 'full' ? 'Copied full text' : 'Copy text'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(fullText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.darkWhatsappBtn}
          >
            <WhatsAppIcon />
            <span>Share on WhatsApp</span>
          </a>
          <button type="button" className={styles.darkGhostBtn} onClick={() => copyContent('footer')}>
            {copiedMode === 'footer' ? 'Copied disclosure footer' : 'Copy disclosure footer only'}
          </button>
          <Link href="/virtual-staging" className={styles.darkGhostBtn}>
            Explore window-locked virtual staging
          </Link>
        </div>

        {copyError && (
          <p className={styles.darkCopyFallback} role="alert">
            {copyError}
          </p>
        )}
      </section>

      <section className={styles.tray} style={{ marginTop: 20 }} aria-labelledby="cea-verify-title">
        <h2 id="cea-verify-title" style={{ fontSize: 18, fontWeight: 750 }}>
          Before publishing on Singapore portals
        </h2>
        <div className={styles.checklistGrid}>
          {CEA_DISCLOSURE_CHECKLIST.map((point) => (
            <div key={point} className={styles.complianceItem}>
              <span className={styles.complianceCheck} aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <span>{point}</span>
            </div>
          ))}
        </div>
        <p className={styles.disclaimer}>
          Read our full breakdown in{' '}
          <Link href="/guides/cea-virtual-staging-rules-singapore" style={{ textDecoration: 'underline' }}>
            CEA virtual staging rules in Singapore
          </Link>
          . Agents remain responsible for accurate listing facts and owner consent.
        </p>
      </section>

      <section className={styles.ctaBanner} aria-labelledby="cea-kivilo-cta">
        <div>
          <h2 id="cea-kivilo-cta">Stage rooms with pixel-locked windows and automatic CEA badges</h2>
          <p>
            Kivilo keeps every original photo grouped beside its staged render, checks windows automatically, and exports labeled portal bundles in one batch.
          </p>
        </div>
        <Link href="/virtual-staging" className={styles.primaryBtn}>
          Try the virtual staging showcase
        </Link>
      </section>
    </div>
  )
}
