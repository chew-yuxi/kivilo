'use client'

import Link from 'next/link'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { WhatsAppIcon } from '../icons'
import styles from '../../app/(resources)/tools/tools.module.css'

type DealType = 'private-lease' | 'hdb-lease' | 'residential-sale' | 'commercial'
type RoleChoice = 'landlord-non-excl' | 'landlord-excl' | 'tenant-non-excl' | 'tenant-excl'
type PartyRelation = 'client' | 'ucp'
type PartyKind = 'individual' | 'entity'

type StoredState = {
  dealType: DealType
  roleChoice: RoleChoice
  partyRelation: PartyRelation
  partyKind: PartyKind
  hasForeignOccupier: boolean
  actingOnBehalf: boolean
  enhancedTrigger: boolean
  propertyLabel: string
  checkedIds: string[]
}

const STORAGE_KEY = 'kivilo:cea-cdd-checker:v1'

const DEFAULT_STATE: StoredState = {
  dealType: 'private-lease',
  roleChoice: 'landlord-non-excl',
  partyRelation: 'client',
  partyKind: 'individual',
  hasForeignOccupier: true,
  actingOnBehalf: false,
  enhancedTrigger: false,
  propertyLabel: '',
  checkedIds: [],
}

const listeners = new Set<() => void>()
let memoryState: StoredState | null = null
let cachedRaw: string | null = null
let cachedParsed: StoredState = DEFAULT_STATE

function emitChange() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      memoryState = null
      cachedRaw = null
      emitChange()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function getSnapshot(): StoredState {
  if (memoryState) return memoryState
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_STATE
    if (raw === cachedRaw) return cachedParsed
    const parsed = JSON.parse(raw) as Partial<StoredState>
    cachedRaw = raw
    cachedParsed = {
      dealType: parsed.dealType ?? DEFAULT_STATE.dealType,
      roleChoice: parsed.roleChoice ?? DEFAULT_STATE.roleChoice,
      partyRelation: parsed.partyRelation ?? DEFAULT_STATE.partyRelation,
      partyKind: parsed.partyKind ?? DEFAULT_STATE.partyKind,
      hasForeignOccupier: typeof parsed.hasForeignOccupier === 'boolean' ? parsed.hasForeignOccupier : DEFAULT_STATE.hasForeignOccupier,
      actingOnBehalf: typeof parsed.actingOnBehalf === 'boolean' ? parsed.actingOnBehalf : DEFAULT_STATE.actingOnBehalf,
      enhancedTrigger: typeof parsed.enhancedTrigger === 'boolean' ? parsed.enhancedTrigger : DEFAULT_STATE.enhancedTrigger,
      propertyLabel: typeof parsed.propertyLabel === 'string' ? parsed.propertyLabel : DEFAULT_STATE.propertyLabel,
      checkedIds: Array.isArray(parsed.checkedIds) ? parsed.checkedIds : DEFAULT_STATE.checkedIds,
    }
    return cachedParsed
  } catch {
    return DEFAULT_STATE
  }
}

function getServerSnapshot(): StoredState {
  return DEFAULT_STATE
}

function updateStoredState(updater: (prev: StoredState) => StoredState) {
  const next = updater(getSnapshot())
  memoryState = next
  try {
    const serialized = JSON.stringify(next)
    window.localStorage.setItem(STORAGE_KEY, serialized)
    cachedRaw = serialized
    cachedParsed = next
  } catch {
    // Ignore storage quota or private mode failures.
  }
  emitChange()
}

const DEAL_TYPES: readonly { id: DealType; label: string }[] = [
  { id: 'private-lease', label: 'Private residential lease' },
  { id: 'hdb-lease', label: 'HDB flat lease' },
  { id: 'residential-sale', label: 'Residential sale / purchase' },
  { id: 'commercial', label: 'Commercial / industrial' },
]

const ROLE_CHOICES: readonly { id: RoleChoice; label: string; saleLabel: string }[] = [
  { id: 'landlord-non-excl', label: 'Landlord (Non-exclusive)', saleLabel: 'Seller (Non-exclusive)' },
  { id: 'landlord-excl', label: 'Landlord (Exclusive)', saleLabel: 'Seller (Exclusive)' },
  { id: 'tenant-non-excl', label: 'Tenant (Non-exclusive)', saleLabel: 'Buyer (Non-exclusive)' },
  { id: 'tenant-excl', label: 'Tenant (Exclusive)', saleLabel: 'Buyer (Exclusive)' },
]

type RequiredStep = {
  id: string
  category: string
  title: string
  detail: string
  linkLabel?: string
  linkHref?: string
}

function resolvePrescribedAgreement(dealType: DealType, roleChoice: RoleChoice) {
  if (dealType === 'commercial') {
    return {
      code: 'Agency written agreement',
      detail: 'CEA Prescribed Forms 1 to 8 apply to residential property transactions. Use your estate agent’s approved written commercial agency agreement.',
      isExclusive: roleChoice === 'landlord-excl' || roleChoice === 'tenant-excl',
    }
  }
  const isLease = dealType === 'private-lease' || dealType === 'hdb-lease'
  if (isLease) {
    switch (roleChoice) {
      case 'landlord-non-excl':
        return {
          code: 'CEA Form 3',
          detail: 'Non-Exclusive Estate Agency Agreement for Lease of Residential Property by a Landlord.',
          isExclusive: false,
        }
      case 'tenant-non-excl':
        return {
          code: 'CEA Form 4',
          detail: 'Non-Exclusive Estate Agency Agreement for Lease of Residential Property by a Tenant.',
          isExclusive: false,
        }
      case 'landlord-excl':
        return {
          code: 'CEA Form 7',
          detail: 'Exclusive Estate Agency Agreement for Lease of Residential Property by a Landlord (maximum 3 calendar months validity).',
          isExclusive: true,
        }
      case 'tenant-excl':
        return {
          code: 'CEA Form 8',
          detail: 'Exclusive Estate Agency Agreement for Lease of Residential Property by a Tenant (maximum 3 calendar months validity).',
          isExclusive: true,
        }
    }
  }
  switch (roleChoice) {
    case 'landlord-non-excl':
      return {
        code: 'CEA Form 1',
        detail: 'Non-Exclusive Estate Agency Agreement for Sale of Residential Property.',
        isExclusive: false,
      }
    case 'tenant-non-excl':
      return {
        code: 'CEA Form 2',
        detail: 'Non-Exclusive Estate Agency Agreement for Purchase of Residential Property.',
        isExclusive: false,
      }
    case 'landlord-excl':
      return {
        code: 'CEA Form 5',
        detail: 'Exclusive Estate Agency Agreement for Sale of Residential Property (maximum 3 calendar months validity).',
        isExclusive: true,
      }
    case 'tenant-excl':
      return {
        code: 'CEA Form 6',
        detail: 'Exclusive Estate Agency Agreement for Purchase of Residential Property (maximum 3 calendar months validity).',
        isExclusive: true,
      }
  }
}

export function CeaCddChecklistTool() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const {
    dealType,
    roleChoice,
    partyRelation,
    partyKind,
    hasForeignOccupier,
    actingOnBehalf,
    enhancedTrigger,
    propertyLabel,
    checkedIds,
  } = state
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const setDealType = (value: DealType) => updateStoredState((prev) => ({ ...prev, dealType: value }))
  const setRoleChoice = (value: RoleChoice) => updateStoredState((prev) => ({ ...prev, roleChoice: value }))
  const setPartyRelation = (value: PartyRelation) => updateStoredState((prev) => ({ ...prev, partyRelation: value }))
  const setPartyKind = (value: PartyKind) => updateStoredState((prev) => ({ ...prev, partyKind: value }))
  const setHasForeignOccupier = (value: boolean) => updateStoredState((prev) => ({ ...prev, hasForeignOccupier: value }))
  const setActingOnBehalf = (value: boolean) => updateStoredState((prev) => ({ ...prev, actingOnBehalf: value }))
  const setEnhancedTrigger = (value: boolean) => updateStoredState((prev) => ({ ...prev, enhancedTrigger: value }))
  const setPropertyLabel = (value: string) => updateStoredState((prev) => ({ ...prev, propertyLabel: value }))
  const setCheckedIds = (updater: string[] | ((prev: string[]) => string[])) =>
    updateStoredState((prev) => ({
      ...prev,
      checkedIds: typeof updater === 'function' ? updater(prev.checkedIds) : updater,
    }))

  const isLease = dealType === 'private-lease' || dealType === 'hdb-lease'
  const isSale = dealType === 'residential-sale'

  const agreement = useMemo(() => resolvePrescribedAgreement(dealType, roleChoice), [dealType, roleChoice])

  const pmlpftfForms = useMemo(() => {
    const forms: string[] = []
    if (partyRelation === 'client') {
      forms.push(partyKind === 'individual' ? 'Form A1 (Client Particulars: Individual)' : 'Form A2 (Client Particulars: Entity / Legal Arrangement)')
      forms.push('Form B (CDD Screening & Risk Assessment Checklist)')
      if (enhancedTrigger) {
        forms.push('Form C (Enhanced CDD Measures & Senior Management Approval)')
      }
    } else {
      forms.push(partyKind === 'individual' ? 'Form U1 (UCP Particulars: Individual)' : 'Form U2 (UCP Particulars: Entity / Legal Arrangement)')
      forms.push('Form U5 (UCPDD Screening & Risk Assessment Checklist)')
      if (enhancedTrigger) {
        forms.push('Form U6 (Enhanced UCPDD Measures & Senior Management Approval)')
      }
    }
    return forms
  }, [enhancedTrigger, partyKind, partyRelation])

  const pmlpftfShortCode = useMemo(() => {
    if (partyRelation === 'client') {
      const base = partyKind === 'individual' ? 'Forms A1 + B' : 'Forms A2 + B'
      return enhancedTrigger ? `${base} + C` : base
    }
    const base = partyKind === 'individual' ? 'Forms U1 + U5' : 'Forms U2 + U5'
    return enhancedTrigger ? `${base} + U6` : base
  }, [enhancedTrigger, partyKind, partyRelation])

  const checklistSteps = useMemo<RequiredStep[]>(() => {
    const items: RequiredStep[] = []

    if (partyRelation === 'client') {
      items.push({
        id: 'prescribed-agreement',
        category: 'Agency Agreement',
        title: `Execute ${agreement.code} before marketing or closing`,
        detail: `${agreement.detail} Give your client a signed copy immediately upon signing. Any additional clauses beyond standard boxes must sit on the prescribed continuation sheet without altering statutory terms.`,
      })
    } else {
      items.push({
        id: 'ucp-notice',
        category: 'Unrepresented Counterparty',
        title: 'Confirm counterparty has no CEA-licensed salesperson',
        detail: 'Document that the counterparty is unrepresented before collecting UCPDD particulars. Do not collect commission from both parties in the same transaction.',
      })
    }

    items.push({
      id: 'particulars-form',
      category: 'PMLPFTF Particulars',
      title: `Complete ${pmlpftfForms[0]} with full verified ID`,
      detail:
        partyKind === 'individual'
          ? 'Verify original NRIC, FIN, or Passport face-to-face or via reliable government digital identity. Full ID numbers are required for statutory CEA CDD/UCPDD records under PDPC guidelines, and the party must sign the statutory acknowledgement.'
          : 'Obtain ACRA BizFile or equivalent registry extract, UEN, registered address, ownership structure, and identify all Beneficial Owners holding 25% or more ownership/control (or senior managing official if none).',
    })

    if (actingOnBehalf) {
      items.push({
        id: 'acting-on-behalf',
        category: 'Authorised Representative',
        title: 'Verify authority and ID of person acting on behalf',
        detail: 'Inspect written authority (Power of Attorney, Board Resolution, or Letter of Authorisation), verify the representative’s own NRIC/Passport, and screen both the representative and the underlying principal.',
      })
    }

    items.push({
      id: 'screening-checklist',
      category: 'PMLPFTF Screening',
      title: `Complete ${pmlpftfForms[1]} against mandatory lists`,
      detail: 'Screen the party, any Beneficial Owners, and authorised representatives against UN Security Council Consolidated Lists, Singapore TSOFA 2002 designated lists, FATF High-Risk & Monitored Jurisdictions, Foreign PEP status, and CEA Annex A red flag indicators before entering into any transaction agreement.',
      linkLabel: 'FATF High-Risk & Monitored Jurisdictions',
      linkHref: 'https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html',
    })

    if (enhancedTrigger) {
      items.push({
        id: 'enhanced-dd',
        category: 'Enhanced Due Diligence',
        title: `Complete ${partyRelation === 'client' ? 'Form C (Enhanced CDD)' : 'Form U6 (Enhanced UCPDD)'} & obtain KEO / management approval`,
        detail: 'Establish source of wealth and source of funds for the property transaction, document corroborating evidence, and secure written senior management / KEO approval before proceeding. If TSOFA or UN sanctions match with no exemption order, stop immediately and file an STR on SPF STRO SONAR.',
      })
    } else {
      items.push({
        id: 'sanctions-stop',
        category: 'Sanctions & STR Rule',
        title: 'Confirm zero TSOFA / UN sanctions hits (or file STR via SONAR)',
        detail: 'If screening returns a confirmed TSOFA 2002 or UN Act match without an exemption order, you must not carry out the transaction, must terminate any existing transaction, and must file a Suspicious Transaction Report (STR) via SPF STRO SONAR.',
        linkLabel: 'SPF STRO SONAR portal',
        linkHref: 'https://www.police.gov.sg/sonar',
      })
    }

    if (isLease && hasForeignOccupier) {
      items.push({
        id: 'annex-a-check',
        category: 'CEA Annex A (Foreign Pass)',
        title: 'Complete CEA Annex A Occupier & Pass Verification Checklist',
        detail: 'Under the Immigration Act 1959 and Women’s Charter 1961, inspect original passports and valid passes for every foreign tenant and occupier (minimum 6 months pass validity for private residential tenancies where applicable). Cross-check against ICA iEnquiry, FileSG Verify (for Digital LTPs issued from 27 Feb 2023), and MOM SGWorkPass, and keep copies secure under PDPA Section 24.',
        linkLabel: 'Verify Digital LTPs on FileSG',
        linkHref: 'https://www.file.gov.sg/verify',
      })
    }

    if (dealType === 'hdb-lease') {
      items.push({
        id: 'hdb-approval',
        category: 'HDB Rental Check',
        title: 'Confirm HDB approval to rent out flat / bedrooms & Non-Citizen Quota',
        detail: 'Verify HDB’s written approval for the flat rental, Non-Citizen (NC) Quota eligibility, Minimum Occupation Period (MOP), and maximum approved occupier cap before handing over keys.',
      })
    }

    items.push({
      id: 'retention-5-years',
      category: 'Regulation 14 Retention',
      title: 'Archive signed forms & screening evidence with EA for at least 5 years',
      detail: 'Under Regulation 14 of the Estate Agents (PMLPFTF) Regulations 2021, submit all signed particulars forms, screening timestamps, risk assessments, and Annex A checklists to your estate agent for at least 5 years retention.',
    })

    return items
  }, [actingOnBehalf, agreement, dealType, enhancedTrigger, hasForeignOccupier, isLease, partyKind, partyRelation, pmlpftfForms])

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds])
  const completedCount = checklistSteps.filter((step) => checkedSet.has(step.id)).length

  function toggleStep(id: string) {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const summaryText = useMemo(() => {
    const dealLabel = DEAL_TYPES.find((d) => d.id === dealType)?.label ?? dealType
    const headerUnit = propertyLabel.trim() ? `Property: ${propertyLabel.trim()}\n` : ''
    const lines = [
      'SINGAPORE CEA & PMLPFTF COMPLIANCE CHECKLIST',
      `${headerUnit}Transaction: ${dealLabel} | Party: ${partyRelation === 'client' ? 'Client (CDD)' : 'Unrepresented Counterparty (UCPDD)'} (${partyKind === 'individual' ? 'Individual' : 'Corporate Entity'})`,
      `Agency Agreement: ${partyRelation === 'client' ? agreement.code : 'Unrepresented counterparty (no agency agreement)'}`,
      `Required PMLPFTF Forms: ${pmlpftfShortCode}${isLease && hasForeignOccupier ? ' + CEA Annex A' : ''}`,
      '',
      ...checklistSteps.map((step, index) => {
        const mark = checkedSet.has(step.id) ? '[x]' : '[ ]'
        return `${index + 1}. ${mark} ${step.title}\n   ${step.detail}`
      }),
      '',
      'Official verification portals:',
      '- ICA iEnquiry: https://eservices.ica.gov.sg/ipienquiry/',
      '- FileSG Verify (Digital LTP): https://www.file.gov.sg/verify',
      '- MOM SGWorkPass: https://www.mom.gov.sg/eservices/sgworkpass',
      '- SPF STRO SONAR (STR): https://www.police.gov.sg/sonar',
      '',
      'Generated with Kivilo (https://kivilo.app/tools/cea-cdd-pmlpftf-checklist). Practical checklist only; verify with your KEO and CEA circulars.',
    ]
    return lines.join('\n')
  }, [agreement.code, checkedSet, checklistSteps, dealType, hasForeignOccupier, isLease, partyKind, partyRelation, pmlpftfShortCode, propertyLabel])

  async function copySummary() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(summaryText)
      setCopyError(null)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      setCopied(false)
      setCopyError('Clipboard access was blocked by your browser. Select the generated checklist text above and copy manually.')
    }
  }

  return (
    <div>
      <section className={styles.tray} aria-label="Transaction compliance profile">
        <div className={styles.controlGrid}>
          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>1. Transaction type</span>
            <div className={styles.pillGroup} role="group" aria-label="Transaction type">
              {DEAL_TYPES.map((item) => {
                const active = item.id === dealType
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setDealType(item.id)}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>2. Party relationship (CDD vs UCPDD)</span>
            <div className={styles.pillGroup} role="group" aria-label="Party relationship">
              <button
                type="button"
                aria-pressed={partyRelation === 'client'}
                className={`${styles.choiceBtn} ${partyRelation === 'client' ? styles.choiceBtnActive : ''}`}
                onClick={() => setPartyRelation('client')}
              >
                My client (CDD)
              </button>
              <button
                type="button"
                aria-pressed={partyRelation === 'ucp'}
                className={`${styles.choiceBtn} ${partyRelation === 'ucp' ? styles.choiceBtnActive : ''}`}
                onClick={() => setPartyRelation('ucp')}
              >
                Unrepresented counterparty (UCPDD)
              </button>
            </div>
            <span className={styles.fieldHint}>
              Under the June 2025 CEA PMLPFTF rules, agents must screen unrepresented counterparties using Form U series.
            </span>
          </div>

          {partyRelation === 'client' && (
            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>3. Client role &amp; appointment type</span>
              <div className={styles.pillGroup} role="group" aria-label="Client role">
                {ROLE_CHOICES.map((item) => {
                  const active = item.id === roleChoice
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                      onClick={() => setRoleChoice(item.id)}
                    >
                      {isSale ? item.saleLabel : item.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>{partyRelation === 'client' ? '4.' : '3.'} Party legal type</span>
            <div className={styles.pillGroup} role="group" aria-label="Party legal type">
              <button
                type="button"
                aria-pressed={partyKind === 'individual'}
                className={`${styles.choiceBtn} ${partyKind === 'individual' ? styles.choiceBtnActive : ''}`}
                onClick={() => setPartyKind('individual')}
              >
                Individual
              </button>
              <button
                type="button"
                aria-pressed={partyKind === 'entity'}
                className={`${styles.choiceBtn} ${partyKind === 'entity' ? styles.choiceBtnActive : ''}`}
                onClick={() => setPartyKind('entity')}
              >
                Company / Entity / Trust
              </button>
            </div>
            <span className={styles.fieldHint}>
              Entities require Beneficial Owner identification (25% or more ownership/control or senior managing official).
            </span>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Additional risk &amp; occupancy triggers</span>
            {isLease && (
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkToggle}
                  checked={hasForeignOccupier}
                  onChange={(event) => setHasForeignOccupier(event.target.checked)}
                />
                <span>Foreign tenant or occupier (triggers CEA Annex A pass check)</span>
              </label>
            )}
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                className={styles.checkToggle}
                checked={actingOnBehalf}
                onChange={(event) => setActingOnBehalf(event.target.checked)}
              />
              <span>Someone is signing or acting on behalf of the party (POA / corporate rep)</span>
            </label>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                className={styles.checkToggle}
                checked={enhancedTrigger}
                onChange={(event) => setEnhancedTrigger(event.target.checked)}
              />
              <span>Foreign PEP, FATF high-risk jurisdiction, or Annex A red flag (triggers Enhanced DD)</span>
            </label>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="cea-property-label" className={styles.fieldLabel}>
              Property address or deal ref (optional)
            </label>
            <input
              id="cea-property-label"
              type="text"
              className={styles.input}
              placeholder="e.g. Blk 123B Tampines St 11 #08-45 or The Sail #32-08"
              value={propertyLabel}
              onChange={(event) => setPropertyLabel(event.target.value)}
            />
            <span className={styles.fieldHint}>Included in your WhatsApp summary and saved locally in your browser only.</span>
          </div>
        </div>
      </section>

      <section className={styles.darkConsole} aria-label="Required CEA forms summary">
        <div className={styles.consoleTop}>
          <span className={styles.consoleTitle}>Required CEA compliance pack</span>
          <span className={styles.consoleMeta}>
            {completedCount} of {checklistSteps.length} steps checked
          </span>
        </div>

        <div className={styles.consoleMetricsGrid}>
          <div className={styles.consoleMetricCard}>
            <div className={styles.consoleMetricLabel}>Prescribed Agency Form</div>
            <div className={styles.consoleMetricValue}>
              {partyRelation === 'client' ? agreement.code : 'N/A (UCP)'}
            </div>
            <div className={styles.consoleMetricSub}>
              {partyRelation === 'client'
                ? agreement.detail
                : 'Unrepresented counterparty has no agency agreement with you.'}
            </div>
          </div>

          <div className={styles.consoleMetricCard}>
            <div className={styles.consoleMetricLabel}>June 2025 PMLPFTF Forms</div>
            <div className={styles.consoleMetricValue}>{pmlpftfShortCode}</div>
            <div className={styles.consoleMetricSub}>
              {isLease && hasForeignOccupier
                ? 'Plus CEA Annex A Foreign Pass & Occupier Verification Checklist.'
                : 'Retain signed records and screening logs for at least 5 years (Reg 14).'}
            </div>
          </div>
        </div>

        <div className={styles.consoleActions}>
          <button type="button" className={styles.primaryBtn} onClick={copySummary}>
            {copied ? 'Copied compliance checklist' : 'Copy full checklist'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(summaryText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.darkWhatsappBtn}
          >
            <WhatsAppIcon />
            <span>Share on WhatsApp</span>
          </a>
          <button
            type="button"
            className={styles.darkGhostBtn}
            onClick={() => setCheckedIds([])}
          >
            Reset ticks
          </button>
        </div>

        {copyError && (
          <p className={styles.darkCopyFallback} role="alert">
            {copyError}
          </p>
        )}
      </section>

      <section className={styles.roomList} aria-label="Step-by-step CEA compliance checklist">
        <div className={styles.roomCard}>
          <div className={styles.roomHead}>
            <h2>Action steps for this transaction</h2>
            <span className={styles.roomCount}>
              {completedCount}/{checklistSteps.length} done
            </span>
          </div>
          <ul className={styles.checkRows}>
            {checklistSteps.map((step) => {
              const checked = checkedSet.has(step.id)
              return (
                <li key={step.id} className={styles.checkRow}>
                  <label className={styles.checkToggleWrap}>
                    <input
                      type="checkbox"
                      className={styles.checkToggle}
                      checked={checked}
                      onChange={() => toggleStep(step.id)}
                      aria-label={step.title}
                    />
                  </label>
                  <div style={{ flex: '1 1 auto', padding: '10px 8px 10px 4px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <span className={styles.badgeArea}>{step.category}</span>
                      <strong
                        style={{
                          fontSize: 15,
                          color: checked ? '#52525b' : '#111114',
                          textDecoration: checked ? 'line-through' : 'none',
                        }}
                      >
                        {step.title}
                      </strong>
                    </div>
                    <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.55, color: '#3f3f46' }}>
                      {step.detail}
                    </p>
                    {step.linkHref && step.linkLabel && (
                      <p style={{ marginTop: 6, fontSize: 13 }}>
                        <a
                          href={step.linkHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#be185d', textDecoration: 'underline' }}
                        >
                          {step.linkLabel}
                        </a>
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <section className={styles.tray} style={{ marginTop: 20 }} aria-labelledby="cea-ref-links">
        <h2 id="cea-ref-links" style={{ fontSize: 18, fontWeight: 750 }}>
          Deep-dive Singapore CEA playbooks
        </h2>
        <div className={styles.checklistGrid}>
          <div className={styles.complianceItem}>
            <div>
              <strong>
                <Link href="/guides/cea-forms-3-4-7-8-digital-signing-singapore" style={{ textDecoration: 'underline' }}>
                  CEA Forms 3, 4, 7 and 8 digital signing guide
                </Link>
              </strong>
              <p style={{ marginTop: 4 }}>
                3-calendar-month exclusivity cap, pink continuation sheet, immediate signed copy rule, and full NRIC guidance.
              </p>
            </div>
          </div>
          <div className={styles.complianceItem}>
            <div>
              <strong>
                <Link href="/guides/cea-pmlpftf-2025-cdd-ucpdd-guide-singapore" style={{ textDecoration: 'underline' }}>
                  CEA June 2025 PMLPFTF CDD &amp; UCPDD guide
                </Link>
              </strong>
              <p style={{ marginTop: 4 }}>
                Forms A1 to D and U1 to U6, Beneficial Owner checks, 6 screening questions, SONAR STR, and 5-year retention.
              </p>
            </div>
          </div>
          <div className={styles.complianceItem}>
            <div>
              <strong>
                <Link href="/guides/cea-annex-a-foreigner-pass-verification-singapore" style={{ textDecoration: 'underline' }}>
                  CEA Annex A foreign tenant pass verification guide
                </Link>
              </strong>
              <p style={{ marginTop: 4 }}>
                Immigration Act 1959, Women’s Charter 1961, Digital LTPs on FileSG Verify, ICA iEnquiry, and MOM SGWorkPass.
              </p>
            </div>
          </div>
          <div className={styles.complianceItem}>
            <div>
              <strong>
                <Link href="/tools/singapore-handover-checklist" style={{ textDecoration: 'underline' }}>
                  Singapore Rental Inventory Checklist Builder
                </Link>
              </strong>
              <p style={{ marginTop: 4 }}>
                Pair your CEA forms with a room-by-room HDB or condo handover inventory and key count sheet.
              </p>
            </div>
          </div>
        </div>
        <p className={styles.disclaimer}>
          This checker is a practical workflow guide based on CEA’s Estate Agents (PMLPFTF) Regulations 2021 (updated 30 June 2025) and Prescribed Estate Agency Agreements. It is not legal advice; confirm agency-specific procedures with your Key Executive Officer (KEO) and official CEA circulars.
        </p>
      </section>

      <section className={styles.ctaBanner} aria-labelledby="cea-cdd-kivilo-cta">
        <div>
          <h2 id="cea-cdd-kivilo-cta">Auto-fill CEA Forms 3/4/7/8, Annex A and PMLPFTF CDD PDFs in Kivilo</h2>
          <p>
            Share a tenancy agreement straight from OneDrive or WhatsApp into Kivilo to populate renewal details, collect digital signatures, run automated sanctions screening, and export submission-ready CEA PDFs with encrypted full NRIC handling.
          </p>
        </div>
        <a href="https://my.kivilo.app/login" className={styles.primaryBtn}>
          Try free on Kivilo
        </a>
      </section>
    </div>
  )
}
