'use client'

import { TenancyPeriodFields } from './tenancy-period-fields'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { usePwa } from '@/components/locale'

type RenewalMode = 'ONGOING' | 'CHECK_IN'

const DEFAULT_STARTER_ROOMS = [
  'Living room',
  'Kitchen',
  'Master bedroom',
  'Bathroom',
] as const

export function RenewalForm({
  tenancyId,
  propertyId,
  country,
  startDate,
  monthlyRent,
  deposit,
  minorRepairCap,
  currency,
  collaboratorNames,
}: {
  tenancyId: string
  propertyId?: string
  country?: 'SG' | 'MY'
  startDate: string
  monthlyRent: string
  deposit: string
  minorRepairCap: string
  /// The property's, which a renewal keeps.
  currency: string
  collaboratorNames: string[]
}) {
  const w = usePwa()
  const router = useRouter()
  const [mode, setMode] = useState<RenewalMode>('ONGOING')
  const [starterRooms, setStarterRooms] = useState<string[]>([...DEFAULT_STARTER_ROOMS])
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const field = 'field mt-1'
  const isSingapore = country ? country === 'SG' : currency === 'SGD'

  useEffect(() => {
    let cancelled = false
    async function loadPreviousRooms() {
      try {
        const res = await fetch(`/api/v1/renewals/${encodeURIComponent(tenancyId)}`)
        if (!res.ok || cancelled) return
        const data = (await res.json()) as { rooms?: unknown }
        if (cancelled || !Array.isArray(data.rooms)) return
        const cleaned = data.rooms
          .filter((room): room is string => typeof room === 'string')
          .map((room) => room.trim())
          .filter(Boolean)
        if (cleaned.length > 0) {
          setStarterRooms(cleaned)
        }
      } catch {
        // Keep default starter rooms if metadata lookup is unavailable.
      }
    }
    void loadPreviousRooms()
    return () => {
      cancelled = true
    }
  }, [tenancyId])

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const response = await fetch(`/api/v1/renewals/${encodeURIComponent(tenancyId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode,
            startDate: String(data.get('startDate')),
            endDate: String(data.get('endDate')),
            preservesBlankAmounts: true,
            monthlyRent: String(data.get('monthlyRent') ?? '').trim(),
            deposit: String(data.get('deposit') ?? '').trim(),
            minorRepairCap: String(data.get('minorRepairCap') ?? '').trim(),
            keepCollaborators: data.get('keepCollaborators') === 'on',
            ...(mode === 'CHECK_IN'
              ? {
                  rooms:
                    starterRooms.length > 0 ? starterRooms : [...DEFAULT_STARTER_ROOMS],
                }
              : {}),
          }),
        })
        const payload = (await response.json().catch(() => ({}))) as {
          id?: string
          tenancyId?: string
          error?: string
          message?: string
        }
        if (!response.ok) {
          if (response.status === 402 || payload.error === 'plan_limit') {
            setError(
              payload.message ??
                'You have reached the active property limit on the Free plan. Upgrade to Pro or archive an ended property to renew this lease.',
            )
            return
          }
          setError(payload.message ?? w.renewalFailed)
          return
        }

        if (mode === 'ONGOING' && payload.tenancyId) {
          let targetPropertyId = propertyId
          let targetCountry: 'SG' | 'MY' = isSingapore ? 'SG' : 'MY'
          if (!targetPropertyId) {
            try {
              const packRes = await fetch(
                `/api/v1/tenancies/${encodeURIComponent(payload.tenancyId)}/cea`,
              )
              if (packRes.ok) {
                const packData = (await packRes.json()) as {
                  propertyId?: string
                  country?: 'SG' | 'MY'
                }
                if (packData.propertyId) targetPropertyId = packData.propertyId
                if (packData.country === 'SG' || packData.country === 'MY') {
                  targetCountry = packData.country
                }
              }
            } catch {
              // Fall back to properties list if metadata lookup is unavailable.
            }
          }
          if (targetPropertyId && targetCountry === 'SG') {
            router.push(
              `/properties/${encodeURIComponent(targetPropertyId)}/cea?tenancyId=${encodeURIComponent(payload.tenancyId)}`,
            )
          } else if (targetPropertyId) {
            router.push(`/properties/${encodeURIComponent(targetPropertyId)}`)
          } else {
            router.push('/properties')
          }
          router.refresh()
          return
        }

        if (payload.id) {
          router.push(`/inspections/${encodeURIComponent(payload.id)}`)
          router.refresh()
          return
        }

        setError(w.renewalFailed)
      } catch {
        setError(w.renewalFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-5">
      <div>
        <p className="block text-sm font-semibold text-ink">How would you like to renew?</p>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={pending}
            aria-pressed={mode === 'ONGOING'}
            onClick={() => setMode('ONGOING')}
            className={`rounded-xl border p-3.5 text-left transition ${
              mode === 'ONGOING'
                ? 'border-brand-600 bg-brand-50 text-brand-700'
                : 'border-gray-200 bg-[#f5f5f7] text-gray-800 hover:bg-gray-100'
            }`}
          >
            <p className="text-sm font-semibold">
              {isSingapore ? 'Renew lease & CEA forms' : 'Renew lease only'}
            </p>
            <p className="mt-0.5 text-xs opacity-80">
              {isSingapore
                ? 'Keep the existing condition report and go straight to Singapore CEA forms.'
                : 'Keep the existing condition report and start tracking the renewed lease.'}
            </p>
          </button>
          <button
            type="button"
            disabled={pending}
            aria-pressed={mode === 'CHECK_IN'}
            onClick={() => setMode('CHECK_IN')}
            className={`rounded-xl border p-3.5 text-left transition ${
              mode === 'CHECK_IN'
                ? 'border-brand-600 bg-brand-50 text-brand-700'
                : 'border-gray-200 bg-[#f5f5f7] text-gray-800 hover:bg-gray-100'
            }`}
          >
            <p className="text-sm font-semibold">Renew + new check-in report</p>
            <p className="mt-0.5 text-xs opacity-80">
              Start a fresh room-by-room check-in walk-through with new photos and signatures.
            </p>
          </button>
        </div>
      </div>

      <TenancyPeriodFields initialStart={startDate} minimumStart={startDate} field={field} />
      <label className="block text-sm">
        {w.monthlyRentLabel(currency)}
        <input
          name="monthlyRent"
          inputMode="decimal"
          pattern="[0-9]{1,8}(\.[0-9]{1,2})?"
          defaultValue={monthlyRent}
          className={field}
        />
      </label>
      <label className="block text-sm">
        {w.deposit(currency)}
        <input
          name="deposit"
          inputMode="decimal"
          pattern="[0-9]{1,8}(\.[0-9]{1,2})?"
          defaultValue={deposit}
          className={field}
        />
      </label>
      <label className="block text-sm">
        {w.tenantsAmountPerMinorRepair(currency)}
        <input
          name="minorRepairCap"
          inputMode="decimal"
          pattern="[0-9]{1,8}(\.[0-9]{1,2})?"
          defaultValue={minorRepairCap}
          placeholder="e.g. 150"
          className={field}
        />
      </label>
      <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
        <p className="text-sm font-medium">{w.newTenancyAccess}</p>
        <p className="text-sm text-gray-600">
          {collaboratorNames.length > 0 ? w.renewalPrivateUnless : w.renewalStartsPrivate}
        </p>
        {collaboratorNames.length > 0 && (
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="keepCollaborators"
              disabled={pending}
              className="mt-0.5 size-5 shrink-0 accent-brand-500"
            />
            <span className="break-words">
              {w.keepSharing(collaboratorNames.join(w.listSeparator))}
            </span>
          </label>
        )}
      </div>
      <p className="text-xs text-gray-500">
        {mode === 'ONGOING'
          ? 'Your previous signed tenancy and condition report stay untouched.'
          : w.renewalConfirm}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button disabled={pending} type="submit" className="action-primary">
        {pending
          ? w.creating
          : mode === 'ONGOING'
            ? isSingapore
              ? 'Renew & open CEA forms'
              : 'Renew lease'
            : w.createRenewal}
      </button>
    </form>
  )
}
