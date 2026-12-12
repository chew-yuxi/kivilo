'use client'

import { useMemo, useState } from 'react'
import { WhatsAppIcon } from '../icons'
import {
  FAIR_WEAR_DISPUTES,
  type DisputeArea,
  type DisputeCase,
  type Verdict,
} from '../../content/tools'
import styles from '../../app/(resources)/tools/tools.module.css'

const tabIdFor = (option: 'All' | Verdict) =>
  `fair-wear-tab-${option.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

const VERDICTS: readonly ('All' | Verdict)[] = ['All', 'Fair wear', 'Tenant cost', 'Depends on clause']
const AREAS: readonly DisputeArea[] = [
  'All areas',
  'Aircon',
  'Walls & floors',
  'Kitchen & appliances',
  'Furnishings',
  'Bathroom',
  'Keys & clauses',
]

export function FairWearTool() {
  const [query, setQuery] = useState('')
  const [verdict, setVerdict] = useState<'All' | Verdict>('All')
  const [area, setArea] = useState<DisputeArea>('All areas')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [fallbackId, setFallbackId] = useState<string | null>(null)

  const searchFiltered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return FAIR_WEAR_DISPUTES.filter((item) => {
      if (area !== 'All areas' && item.area !== area) return false
      if (!needle) return true
      return [item.title, item.area, item.clauseRef, item.sgNorm, item.checkInProof]
        .some((text) => text.toLowerCase().includes(needle))
    })
  }, [area, query])

  const counts = useMemo(() => {
    const map: Record<'All' | Verdict, number> = {
      All: searchFiltered.length,
      'Fair wear': 0,
      'Tenant cost': 0,
      'Depends on clause': 0,
    }
    for (const item of searchFiltered) {
      map[item.verdict] += 1
    }
    return map
  }, [searchFiltered])

  const visible = useMemo(
    () => (verdict === 'All' ? searchFiltered : searchFiltered.filter((item) => item.verdict === verdict)),
    [searchFiltered, verdict],
  )

  async function copyWhatsApp(item: DisputeCase) {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(item.whatsappCopy)
      setFallbackId(null)
      setCopiedId(item.id)
      window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current))
      }, 2400)
    } catch {
      setCopiedId(null)
      setFallbackId(item.id)
    }
  }

  return (
    <div>
      <section className={styles.tray} aria-label="Filter disputes">
        <div className={styles.controlGrid}>
          <div className={styles.fieldGroup}>
            <label htmlFor="fair-wear-search" className={styles.fieldLabel}>
              Search check-out issue
            </label>
            <input
              id="fair-wear-search"
              type="search"
              className={styles.input}
              placeholder="e.g. aircon, parquet, S$150, curtain, mattress, mould..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="fair-wear-area" className={styles.fieldLabel}>
              Room or topic
            </label>
            <select
              id="fair-wear-area"
              className={styles.select}
              value={area}
              onChange={(event) => setArea(event.target.value as DisputeArea)}
            >
              {AREAS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.tabStrip} role="tablist" aria-label="Typical verdict filter">
          {VERDICTS.map((option) => {
            const active = verdict === option
            return (
              <button
                key={option}
                id={tabIdFor(option)}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="fair-wear-tabpanel"
                className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ''}`}
                onClick={() => setVerdict(option)}
              >
                <span>{option}</span>
                <span className={styles.tabCount}>{counts[option]}</span>
              </button>
            )
          })}
        </div>
      </section>

      <div
        id="fair-wear-tabpanel"
        role="tabpanel"
        aria-labelledby={tabIdFor(verdict)}
      >
      {visible.length === 0 ? (
        <div className={styles.tray} style={{ marginTop: 18, textAlign: 'center' }}>
          <p className={styles.disputeTitle}>No matching check-out disputes</p>
          <p className={styles.fieldHint} style={{ marginTop: 6 }}>
            Try another keyword like aircon, hob, nail holes, or reset your filters.
          </p>
          <div style={{ marginTop: 14 }}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                setQuery('')
                setArea('All areas')
                setVerdict('All')
              }}
            >
              Show all {FAIR_WEAR_DISPUTES.length} disputes
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.disputeList}>
          {visible.map((item) => {
            const badgeClass =
              item.verdict === 'Fair wear'
                ? styles.badgeFairWear
                : item.verdict === 'Tenant cost'
                  ? styles.badgeTenantCost
                  : styles.badgeClause
            const isCopied = copiedId === item.id
            const showFallback = fallbackId === item.id

            return (
              <article key={item.id} className={styles.disputeCard}>
                <div className={styles.disputeTop}>
                  <h2 className={styles.disputeTitle}>{item.title}</h2>
                  <div className={styles.disputeBadges}>
                    <span className={styles.badgeArea}>{item.area}</span>
                    <span className={badgeClass}>{item.verdict}</span>
                  </div>
                </div>

                <div className={styles.disputeGrid}>
                  <div className={styles.disputeBox}>
                    <div className={styles.disputeBoxLabel}>Typical Singapore tenancy norm</div>
                    <p>{item.sgNorm}</p>
                  </div>
                  <div className={styles.disputeBox}>
                    <div className={styles.disputeBoxLabel}>Check-in proof that settles it</div>
                    <p>{item.checkInProof}</p>
                  </div>
                </div>

                <div className={styles.disputeFoot}>
                  <span className={styles.clauseTag}>{item.clauseRef}</span>
                  <div className={styles.disputeActions}>
                    <button
                      type="button"
                      className={isCopied ? styles.primaryBtn : styles.secondaryBtn}
                      onClick={() => copyWhatsApp(item)}
                    >
                      {isCopied ? 'Copied for WhatsApp' : 'Copy explanation'}
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(item.whatsappCopy)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.whatsappBtn}
                    >
                      <WhatsAppIcon />
                      <span>Share on WhatsApp</span>
                    </a>
                  </div>
                </div>

                {showFallback && (
                  <div className={styles.copyFallback} role="alert">
                    <div className={styles.copyFallbackHead}>
                      <span>Clipboard access was blocked. Select and copy this WhatsApp explanation:</span>
                      <button
                        type="button"
                        className={styles.ghostBtn}
                        onClick={() => setFallbackId(null)}
                      >
                        Dismiss
                      </button>
                    </div>
                    <textarea
                      readOnly
                      rows={3}
                      className={styles.textarea}
                      value={item.whatsappCopy}
                      aria-label={`WhatsApp explanation for ${item.title}`}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
      </div>

      <p className={styles.disclaimer}>
        Reference guide based on common Singapore residential tenancy agreement practice (not legal advice). Always check the signed tenancy agreement wording, itemized invoices, and dated check-in evidence.
      </p>

      <section className={styles.ctaBanner} aria-labelledby="fairwear-kivilo-cta">
        <div>
          <h2 id="fairwear-kivilo-cta">Settle check-outs with side-by-side signed proof</h2>
          <p>
            Kivilo freezes check-in photos and room notes on signature, then lets you record check-out changes, verdicts, and deposit statements in one shared record.
          </p>
        </div>
        <a href="https://my.kivilo.app/login" className={styles.primaryBtn}>
          Start a check-in free
        </a>
      </section>
    </div>
  )
}
