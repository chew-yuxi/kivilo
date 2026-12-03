'use client'

import { TenancyPeriodFields } from './tenancy-period-fields'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createRenewal } from '@/lib/renewal-actions'
import { usePwa } from '@/components/locale'

export function RenewalForm({ tenancyId, startDate, monthlyRent, deposit, minorRepairCap, currency, collaboratorNames }: {
  tenancyId: string; startDate: string; monthlyRent: string; deposit: string; minorRepairCap: string
  /// The property's, which a renewal keeps.
  currency: string
  collaboratorNames: string[]
}) {
  const w = usePwa()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const field = 'field mt-1'

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const id = await createRenewal(tenancyId, {
          startDate: String(data.get('startDate')), endDate: String(data.get('endDate')),
          preservesBlankAmounts: true,
          monthlyRent: String(data.get('monthlyRent') ?? '').trim(),
          deposit: String(data.get('deposit') ?? '').trim(),
          minorRepairCap: String(data.get('minorRepairCap') ?? '').trim(),
          keepCollaborators: data.get('keepCollaborators') === 'on',
        })
        router.push(`/inspections/${id}`)
      } catch {
        setError(w.renewalFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-5">
      <TenancyPeriodFields initialStart={startDate} minimumStart={startDate} field={field} />
      <label className="block text-sm">{w.monthlyRentLabel(currency)}<input name="monthlyRent" inputMode="decimal" pattern="[0-9]{1,8}(\.[0-9]{1,2})?" defaultValue={monthlyRent} className={field} /></label>
      <label className="block text-sm">{w.deposit(currency)}<input name="deposit" inputMode="decimal" pattern="[0-9]{1,8}(\.[0-9]{1,2})?" defaultValue={deposit} className={field} /></label>
      <label className="block text-sm">{w.tenantsAmountPerMinorRepair(currency)}<input name="minorRepairCap" inputMode="decimal" pattern="[0-9]{1,8}(\.[0-9]{1,2})?" defaultValue={minorRepairCap} placeholder="e.g. 150" className={field} /></label>
      <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
        <p className="text-sm font-medium">{w.newTenancyAccess}</p>
        <p className="text-sm text-gray-600">
          {collaboratorNames.length > 0
            ? w.renewalPrivateUnless
            : w.renewalStartsPrivate}
        </p>
        {collaboratorNames.length > 0 && (
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" name="keepCollaborators" disabled={pending} className="mt-0.5 size-5 shrink-0 accent-brand-500" />
            <span className="break-words">{w.keepSharing(collaboratorNames.join(w.listSeparator))}</span>
          </label>
        )}
      </div>
      <p className="text-xs text-gray-500">{w.renewalConfirm}</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={pending} type="submit" className="action-primary">{pending ? w.creating : w.createRenewal}</button>
    </form>
  )
}
