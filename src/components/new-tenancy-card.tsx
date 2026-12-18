'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import {
  clearAgreementHandoff,
  readAgreementHandoff,
  type AgreementHandoffFlag,
} from '@/lib/agreement-handoff'

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && ISO_DATE_RE.test(value))
}

function singaporeToday(): string {
  const sg = new Date(Date.now() + 8 * 3_600_000)
  return sg.toISOString().slice(0, 10)
}

function addLeaseYears(startIso: string, years: number): string {
  const base = new Date(`${startIso}T00:00:00.000Z`)
  if (Number.isNaN(base.getTime())) return startIso
  base.setUTCFullYear(base.getUTCFullYear() + years)
  base.setUTCDate(base.getUTCDate() - 1)
  return base.toISOString().slice(0, 10)
}

type ContactOption = { name: string; email: string | null; roles: string[] }

export function NewTenancyCard({
  propertyId,
  country,
  currency,
  defaultLandlordName,
  defaultLandlordEmail,
  contacts = [],
  initialOpen = false,
  initialIsRenewal = false,
  afterCreateNext,
}: {
  propertyId: string
  country?: 'SG' | 'MY'
  currency: string
  defaultLandlordName: string | null
  defaultLandlordEmail: string | null
  contacts?: ContactOption[]
  initialOpen?: boolean
  initialIsRenewal?: boolean
  afterCreateNext?: 'check_out'
}) {
  const router = useRouter()
  const [open, setOpen] = useState(initialOpen)
  const [isRenewal, setIsRenewal] = useState(initialIsRenewal)
  const [landlordName, setLandlordName] = useState(defaultLandlordName ?? '')
  const [landlordEmail, setLandlordEmail] = useState(defaultLandlordEmail ?? '')
  const [tenantName, setTenantName] = useState('')
  const [tenantEmail, setTenantEmail] = useState('')
  const [startDate, setStartDate] = useState(singaporeToday)
  const [endDate, setEndDate] = useState(() => addLeaseYears(singaporeToday(), 1))
  const [monthlyRent, setMonthlyRent] = useState('')
  const [deposit, setDeposit] = useState('')
  const [minorRepairCap, setMinorRepairCap] = useState('')
  const [handoffFlags, setHandoffFlags] = useState<AgreementHandoffFlag[]>([])
  const [handoffDisclaimer, setHandoffDisclaimer] = useState('')
  const [handoffHadScannedFile, setHandoffHadScannedFile] = useState(false)
  const [createdTenancyId, setCreatedTenancyId] = useState<string | null>(null)
  const [startingCheckOut, setStartingCheckOut] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const datesTouchedRef = useRef(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      const handoff = readAgreementHandoff(propertyId)
      if (!handoff) {
        setHandoffFlags([])
        setHandoffDisclaimer('')
        setHandoffHadScannedFile(false)
        return
      }
      const { extracted, flags, disclaimer } = handoff
      const urlHasRenewalGoal =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('goal') === 'renewal'
      if (urlHasRenewalGoal && handoff.isRenewal) {
        setIsRenewal(true)
      }
      if (extracted.tenantName) {
        setTenantName((cur) => (cur.trim() ? cur : extracted.tenantName!))
      }
      if (extracted.tenantEmail) {
        setTenantEmail((cur) => (cur.trim() ? cur : extracted.tenantEmail!))
      }
      if (extracted.monthlyRent) {
        setMonthlyRent((cur) => (cur.trim() ? cur : extracted.monthlyRent!))
      }
      if (extracted.deposit) {
        setDeposit((cur) => (cur.trim() ? cur : extracted.deposit!))
      }
      if (extracted.minorRepairCap) {
        setMinorRepairCap((cur) => (cur.trim() ? cur : extracted.minorRepairCap!))
      }
      if (!datesTouchedRef.current) {
        const nextStart = isIsoDate(extracted.startDate) ? extracted.startDate : null
        const nextEnd = isIsoDate(extracted.endDate) ? extracted.endDate : null
        if (nextStart) {
          setStartDate(nextStart)
          if (!nextEnd) setEndDate(addLeaseYears(nextStart, 1))
        }
        if (nextEnd) {
          setEndDate(nextEnd)
        }
      }
      setHandoffFlags(flags)
      setHandoffDisclaimer(disclaimer)
      setHandoffHadScannedFile(Boolean(handoff.hadScannedFile))
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, propertyId])

  async function startCheckOutForTenancy(tenancyId: string) {
    setStartingCheckOut(true)
    setError(null)
    try {
      const inspectRes = await fetch(`/api/v1/tenancies/${tenancyId}/inspections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'CHECK_OUT' }),
      })
      const inspectPayload = (await inspectRes.json().catch(() => ({}))) as {
        id?: string
        message?: string
      }
      if (!inspectRes.ok || !inspectPayload.id) {
        throw new Error(inspectPayload.message ?? 'Tenancy saved, but check-out could not start yet.')
      }
      router.push(`/inspections/${inspectPayload.id}`)
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Tenancy saved, but check-out could not start yet.',
      )
      setStartingCheckOut(false)
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    setError(null)
    if (!landlordName.trim()) {
      setError('Enter the landlord name.')
      return
    }
    if (!tenantName.trim()) {
      setError('Enter the tenant name.')
      return
    }
    const normalizedLandlordEmail = landlordEmail.trim().toLowerCase() || null
    const defaultEmail = defaultLandlordEmail?.trim().toLowerCase() || null
    const reuseLandlord = Boolean(
      defaultLandlordName
      && landlordName.trim() === defaultLandlordName.trim()
      && normalizedLandlordEmail === defaultEmail,
    )
    setSaving(true)
    try {
      const response = await fetch(`/api/v1/properties/${propertyId}/tenancies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(reuseLandlord
            ? { sameLandlord: true }
            : { landlordName: landlordName.trim(), landlordEmail: normalizedLandlordEmail }),
          tenantName: tenantName.trim(),
          tenantEmail: tenantEmail.trim().toLowerCase() || null,
          startDate,
          endDate,
          monthlyRent: monthlyRent.trim(),
          deposit: deposit.trim(),
          minorRepairCap: minorRepairCap.trim() || null,
          preservesBlankAmounts: true,
          isRenewal,
        }),
      })
      const payload = (await response.json().catch(() => ({}))) as {
        id?: string
        message?: string
      }
      if (!response.ok) {
        throw new Error(payload.message ?? 'Could not add ongoing tenancy')
      }
      clearAgreementHandoff(propertyId)
      setHandoffFlags([])
      setHandoffDisclaimer('')
      setHandoffHadScannedFile(false)
      if (isRenewal && country === 'SG' && payload.id) {
        router.push(`/properties/${propertyId}/cea?tenancyId=${encodeURIComponent(payload.id)}`)
        return
      }
      if (afterCreateNext === 'check_out' && payload.id) {
        setCreatedTenancyId(payload.id)
        const inspectRes = await fetch(`/api/v1/tenancies/${payload.id}/inspections`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'CHECK_OUT' }),
        })
        const inspectPayload = (await inspectRes.json().catch(() => ({}))) as {
          id?: string
          message?: string
        }
        if (inspectRes.ok && inspectPayload.id) {
          router.push(`/inspections/${inspectPayload.id}`)
          return
        }
        setError(
          inspectPayload.message ?? 'Tenancy saved, but check-out could not start yet.',
        )
        router.replace(`/properties/${propertyId}`)
        router.refresh()
        return
      }
      setOpen(false)
      if (initialOpen) {
        router.replace(`/properties/${propertyId}`)
      }
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not add ongoing tenancy')
    } finally {
      setSaving(false)
    }
  }

  if (createdTenancyId) {
    return (
      <section aria-label="Tenancy saved" className="space-y-3 rounded-2xl bg-[#f5f5f7] p-5">
        <h2 className="font-semibold text-ink">Tenancy saved</h2>
        <p className="text-sm text-[#52525b]">
          Your tenancy is ready. Start the check-out report whenever you are ready.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="action-group pt-1">
          <button
            type="button"
            disabled={startingCheckOut}
            onClick={() => void startCheckOutForTenancy(createdTenancyId)}
            className="action-primary"
          >
            {startingCheckOut ? 'Opening...' : 'Start check-out'}
          </button>
        </div>
      </section>
    )
  }

  if (!open) {
    return (
      <button
        type="button"
        className="action-secondary"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        Add ongoing tenancy
      </button>
    )
  }

  return (
    <section aria-label={isRenewal ? 'Renewal tenancy' : 'Add ongoing tenancy'} className="rounded-2xl bg-[#f5f5f7] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold text-ink">{isRenewal ? 'Renewal tenancy' : 'Add ongoing tenancy'}</h2>
          <p className="mt-1 text-sm text-[#52525b]">
            {isRenewal
              ? country === 'SG'
                ? 'Confirm the renewal lease details first, then Kivilo opens your Singapore CEA forms and checks.'
                : 'Confirm the renewal lease dates and terms to track repairs, documents, and reminders.'
              : afterCreateNext === 'check_out'
                ? 'Confirm the tenant and lease dates first, then Kivilo opens your check-out report right away.'
                : 'Track repairs, documents, and renewals without needing a check-in report first.'}
          </p>
        </div>
        <button
          type="button"
          className="action-secondary shrink-0"
          disabled={saving}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} className="mt-4 space-y-4 border-t border-black/[0.06] pt-4">
        {handoffHadScannedFile && (
          <div
            role="status"
            className="rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-xs text-[#52525b]"
          >
            Your lease details are pre-filled. Upload the signed tenancy agreement PDF under
            Supporting documents after saving.
          </div>
        )}
        {handoffFlags.length > 0 && (
          <div
            role="status"
            className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">Heads up from this agreement</p>
              <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-950">
                {handoffFlags.length} {handoffFlags.length === 1 ? 'item' : 'items'}
              </span>
            </div>
            <ul className="space-y-1.5">
              {handoffFlags.map((flag, idx) => (
                <li key={`${flag.title}-${idx}`} className="rounded-lg bg-white/80 px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-amber-950">{flag.title}</span>
                    {flag.clauseRef && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                        {flag.clauseRef}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-amber-900">{flag.detail}</p>
                </li>
              ))}
            </ul>
            {handoffDisclaimer && <p className="text-xs text-amber-900">{handoffDisclaimer}</p>}
          </div>
        )}
        {contacts.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="new-tenancy-landlord-contact" className="block text-xs font-medium text-gray-600">
                Choose landlord from your contacts
              </label>
              <select
                id="new-tenancy-landlord-contact"
                disabled={saving}
                defaultValue=""
                onChange={(event) => {
                  const picked = contacts[Number(event.target.value)]
                  if (!picked) return
                  setLandlordName(picked.name)
                  setLandlordEmail(picked.email ?? '')
                }}
                className="field mt-1 w-full bg-white"
              >
                <option value="">Select a contact...</option>
                {[...contacts]
                  .sort((a, b) => Number(b.roles.includes('LANDLORD')) - Number(a.roles.includes('LANDLORD')))
                  .map((contact, idx) => (
                    <option key={`ll-${contact.name}-${contact.email ?? idx}`} value={contacts.indexOf(contact)}>
                      {contact.email ? `${contact.name} (${contact.email})` : contact.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-tenancy-tenant-contact" className="block text-xs font-medium text-gray-600">
                Choose tenant from your contacts
              </label>
              <select
                id="new-tenancy-tenant-contact"
                disabled={saving}
                defaultValue=""
                onChange={(event) => {
                  const picked = contacts[Number(event.target.value)]
                  if (!picked) return
                  setTenantName(picked.name)
                  setTenantEmail(picked.email ?? '')
                }}
                className="field mt-1 w-full bg-white"
              >
                <option value="">Select a contact...</option>
                {[...contacts]
                  .sort((a, b) => Number(b.roles.includes('TENANT')) - Number(a.roles.includes('TENANT')))
                  .map((contact, idx) => (
                    <option key={`tt-${contact.name}-${contact.email ?? idx}`} value={contacts.indexOf(contact)}>
                      {contact.email ? `${contact.name} (${contact.email})` : contact.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="new-tenancy-landlord-name" className="block text-sm font-medium text-gray-700">
              Landlord name
            </label>
            <input
              id="new-tenancy-landlord-name"
              type="text"
              required
              disabled={saving}
              value={landlordName}
              onChange={(event) => setLandlordName(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
          <div>
            <label htmlFor="new-tenancy-landlord-email" className="block text-sm font-medium text-gray-700">
              Landlord email (optional)
            </label>
            <input
              id="new-tenancy-landlord-email"
              type="email"
              disabled={saving}
              value={landlordEmail}
              onChange={(event) => setLandlordEmail(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
          <div>
            <label htmlFor="new-tenancy-tenant-name" className="block text-sm font-medium text-gray-700">
              Tenant name
            </label>
            <input
              id="new-tenancy-tenant-name"
              type="text"
              required
              disabled={saving}
              value={tenantName}
              onChange={(event) => setTenantName(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
          <div>
            <label htmlFor="new-tenancy-tenant-email" className="block text-sm font-medium text-gray-700">
              Tenant email (optional)
            </label>
            <input
              id="new-tenancy-tenant-email"
              type="email"
              disabled={saving}
              value={tenantEmail}
              onChange={(event) => setTenantEmail(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="new-tenancy-start" className="block text-sm font-medium text-gray-700">
              Start date
            </label>
            <input
              id="new-tenancy-start"
              type="date"
              required
              disabled={saving}
              value={startDate}
              onChange={(event) => {
                datesTouchedRef.current = true
                setStartDate(event.target.value)
              }}
              className="field mt-1 w-full bg-white"
            />
          </div>
          <div>
            <label htmlFor="new-tenancy-end" className="block text-sm font-medium text-gray-700">
              End date
            </label>
            <input
              id="new-tenancy-end"
              type="date"
              required
              disabled={saving}
              value={endDate}
              onChange={(event) => {
                datesTouchedRef.current = true
                setEndDate(event.target.value)
              }}
              className="field mt-1 w-full bg-white"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="new-tenancy-rent" className="block text-sm font-medium text-gray-700">
              Monthly rent ({currency}, optional)
            </label>
            <input
              id="new-tenancy-rent"
              type="text"
              inputMode="decimal"
              disabled={saving}
              value={monthlyRent}
              onChange={(event) => setMonthlyRent(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
          <div>
            <label htmlFor="new-tenancy-deposit" className="block text-sm font-medium text-gray-700">
              Deposit ({currency}, optional)
            </label>
            <input
              id="new-tenancy-deposit"
              type="text"
              inputMode="decimal"
              disabled={saving}
              value={deposit}
              onChange={(event) => setDeposit(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
          <div>
            <label htmlFor="new-tenancy-cap" className="block text-sm font-medium text-gray-700">
              Minor repair cap ({currency}, optional)
            </label>
            <input
              id="new-tenancy-cap"
              type="text"
              inputMode="decimal"
              disabled={saving}
              value={minorRepairCap}
              onChange={(event) => setMinorRepairCap(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="action-group pt-1">
          <button type="submit" disabled={saving} className="action-primary">
            {saving
              ? 'Saving...'
              : isRenewal
                ? country === 'SG'
                  ? 'Save & open CEA forms'
                  : 'Save renewal tenancy'
                : afterCreateNext === 'check_out'
                  ? 'Save & start check-out'
                  : 'Save ongoing tenancy'}
          </button>
          <button type="button" disabled={saving} className="action-secondary" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  )
}
