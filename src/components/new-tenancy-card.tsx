'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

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
  currency,
  defaultLandlordName,
  defaultLandlordEmail,
  contacts = [],
}: {
  propertyId: string
  currency: string
  defaultLandlordName: string | null
  defaultLandlordEmail: string | null
  contacts?: ContactOption[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [landlordName, setLandlordName] = useState(defaultLandlordName ?? '')
  const [landlordEmail, setLandlordEmail] = useState(defaultLandlordEmail ?? '')
  const [tenantName, setTenantName] = useState('')
  const [tenantEmail, setTenantEmail] = useState('')
  const [startDate, setStartDate] = useState(singaporeToday)
  const [endDate, setEndDate] = useState(() => addLeaseYears(singaporeToday(), 1))
  const [monthlyRent, setMonthlyRent] = useState('')
  const [deposit, setDeposit] = useState('')
  const [minorRepairCap, setMinorRepairCap] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
        }),
      })
      const payload = await response.json().catch(() => ({})) as { message?: string }
      if (!response.ok) {
        throw new Error(payload.message ?? 'Could not add ongoing tenancy')
      }
      setOpen(false)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not add ongoing tenancy')
    } finally {
      setSaving(false)
    }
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
    <section aria-label="Add ongoing tenancy" className="rounded-2xl bg-[#f5f5f7] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold text-ink">Add ongoing tenancy</h2>
          <p className="mt-1 text-sm text-[#52525b]">
            Track repairs, documents, and renewals without needing a check-in report first.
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
              onChange={(event) => setStartDate(event.target.value)}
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
              onChange={(event) => setEndDate(event.target.value)}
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
            {saving ? 'Saving...' : 'Save ongoing tenancy'}
          </button>
          <button type="button" disabled={saving} className="action-secondary" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  )
}
