'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createInspection } from '@/lib/actions'
import type { AddressMatch } from '@/lib/address-lookup'
import {
  clearAgreementHandoff,
  readAgreementHandoff,
  type AgreementHandoffFlag,
} from '@/lib/agreement-handoff'
import { currency } from '@/lib/country'
import type { startableProperties } from '@/lib/property-work'
import { tenancyEndDate } from '@/lib/tenancy-period'
import type { PropertyType } from '@/generated/prisma'
import { rememberWorkspace, type WorkspaceTeam } from '@/lib/web-workspace'
import { usePwa } from '@/components/locale'

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && ISO_DATE_RE.test(value))
}

function singaporeToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' })
}

const PROPERTY_TYPES: PropertyType[] = ['PRIVATE_NON_LANDED', 'HDB', 'LANDED', 'COMMERCIAL']

type StartableProperty = Awaited<ReturnType<typeof startableProperties>>[number]

const field = 'field mt-1'
const requirement = 'ml-1 font-normal text-gray-600'

export function NewInspectionForm({
  agentId,
  teams,
  initialWorkspace,
  rememberInitial,
  plans,
  defaultCountry = 'SG',
  initialProperty = null,
}: {
  agentId: string
  teams: WorkspaceTeam[]
  initialWorkspace: string
  rememberInitial: boolean
  plans: Record<string, { active: number; limit: number; unlimitedProperties?: boolean; needsMoreSeats: boolean }>
  defaultCountry?: 'SG' | 'MY'
  initialProperty?: StartableProperty | null
}) {
  const w = usePwa()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [selectedProperty, setSelectedProperty] = useState<StartableProperty | null>(initialProperty)
  const [workspace, setWorkspace] = useState(initialWorkspace)
  const activeCountry = selectedProperty?.country ?? defaultCountry
  const activeCurrency = currency(activeCountry)
  const [line1, setLine1] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [propertyType, setPropertyType] = useState<PropertyType>('PRIVATE_NON_LANDED')
  const [guessedReason, setGuessedReason] = useState<string | null>(null)
  const [lookupQuery, setLookupQuery] = useState('')
  const [lookupMatches, setLookupMatches] = useState<AddressMatch[]>([])
  const [lookingUp, setLookingUp] = useState(false)
  const lookupSeq = useRef(0)
  const [today] = useState(singaporeToday)
  const [tenantName, setTenantName] = useState('')
  const [tenantEmail, setTenantEmail] = useState('')
  const [startDate, setStartDate] = useState(today)
  const [periodYears, setPeriodYears] = useState(2)
  const [endDate, setEndDate] = useState(() => tenancyEndDate(today, 2))
  const [monthlyRent, setMonthlyRent] = useState('')
  const [deposit, setDeposit] = useState('')
  const [handoffFlags, setHandoffFlags] = useState<AgreementHandoffFlag[]>([])
  const [handoffDisclaimer, setHandoffDisclaimer] = useState('')
  const datesTouchedRef = useRef(false)

  useEffect(() => {
    if (rememberInitial) rememberWorkspace(agentId, initialWorkspace)
  }, [agentId, initialWorkspace, rememberInitial])

  useEffect(() => {
    const propertyId = selectedProperty?.id
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      if (!propertyId) {
        setHandoffFlags([])
        setHandoffDisclaimer('')
        return
      }
      const handoff = readAgreementHandoff(propertyId)
      if (!handoff) {
        setHandoffFlags([])
        setHandoffDisclaimer('')
        return
      }
      const { extracted, flags, disclaimer } = handoff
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
      if (!datesTouchedRef.current) {
        const nextStart = isIsoDate(extracted.startDate) ? extracted.startDate : null
        const nextEnd = isIsoDate(extracted.endDate) ? extracted.endDate : null
        if (nextStart && nextEnd) {
          setStartDate(nextStart)
          setEndDate(nextEnd)
          const matchedYears = [1, 2, 3].find((y) => tenancyEndDate(nextStart, y) === nextEnd) ?? 0
          setPeriodYears(matchedYears)
        } else if (nextStart) {
          setStartDate(nextStart)
          setPeriodYears(2)
          setEndDate(tenancyEndDate(nextStart, 2))
        } else if (nextEnd) {
          setEndDate(nextEnd)
          setPeriodYears(0)
        }
      }
      setHandoffFlags(flags)
      setHandoffDisclaimer(disclaimer)
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [selectedProperty?.id])

  useEffect(() => {
    const query = lookupQuery.trim()
    if (query.length < 2) return
    const seq = ++lookupSeq.current
    const timer = setTimeout(async () => {
      setLookingUp(true)
      try {
        const res = await fetch(`/api/v1/addresses?q=${encodeURIComponent(query)}`)
        if (!res.ok) return
        const rows = (await res.json()) as AddressMatch[]
        if (lookupSeq.current === seq) setLookupMatches(rows)
      } catch {
        // Leave manual entry unaffected if address lookup is unavailable.
      } finally {
        if (lookupSeq.current === seq) setLookingUp(false)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [lookupQuery])

  function handleLookupChange(next: string) {
    setLookupQuery(next)
    if (next.trim().length < 2) {
      lookupSeq.current++
      setLookupMatches([])
      setLookingUp(false)
    }
  }

  function applyMatch(match: AddressMatch) {
    lookupSeq.current++
    setLine1(match.line1)
    setPostalCode(match.postalCode)
    setLookupQuery('')
    setLookupMatches([])
    setLookingUp(false)
    if (match.suggestedPropertyType) {
      setPropertyType(match.suggestedPropertyType)
      setGuessedReason(match.suggestionReason ?? '')
    }
  }
  const plan = plans[workspace]
  const limited = plan.needsMoreSeats || (!plan.unlimitedProperties && plan.active >= plan.limit)

  function dismissKeyboard() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  // onSubmit rather than a form action: React resets a form once its action returns,
  // which after a validation error would wipe everything the agent had typed.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    dismissKeyboard()
    const formData = new FormData(event.currentTarget)
    const value = (name: string) => String(formData.get(name) ?? '')
    setError(null)

    startTransition(async () => {
      try {
        const id = await createInspection({
          ...(workspace !== 'personal' && { agencyId: workspace }),
          ...(selectedProperty
            ? {
                propertyId: selectedProperty.id,
                line1: '',
                unit: null,
                postalCode: '',
                propertyType: selectedProperty.propertyType,
              }
            : {
                country: activeCountry,
                line1: value('line1'),
                unit: value('unit') || null,
                postalCode: value('postalCode'),
                propertyType: value('propertyType') as PropertyType,
              }),
          furnishingLevel: value('furnishingLevel') as
            | 'FULLY_FURNISHED'
            | 'PARTIALLY_FURNISHED'
            | 'UNFURNISHED',
          landlordName: value('landlordName'),
          landlordEmail: value('landlordEmail') || null,
          tenantName: value('tenantName'),
          tenantEmail: value('tenantEmail') || null,
          startDate: value('startDate'),
          endDate: value('endDate'),
          preservesBlankAmounts: true,
          monthlyRent: value('monthlyRent'),
          deposit: value('deposit'),
        })
        if (selectedProperty?.id) {
          clearAgreementHandoff(selectedProperty.id)
        }
        router.push(`/inspections/${id}`)
      } catch (e) {
        setError(e instanceof Error ? e.message : w.createFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-8">
      <fieldset className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
        <legend className="text-sm font-medium">{w.propertyWorkspace}</legend>
        <label className="block text-xs font-medium text-gray-600">
          {w.workspace}
          <select name="workspace" className={field} value={workspace} disabled={pending || Boolean(selectedProperty)} onChange={(event) => {
            setWorkspace(event.target.value)
            rememberWorkspace(agentId, event.target.value)
          }}>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            <option value="personal">{w.personal}</option>
          </select>
        </label>
        <p className="text-sm text-gray-600">
          {selectedProperty
            ? `This property belongs to ${selectedProperty.agencyName ?? w.personal}.`
            : workspace === 'personal'
              ? w.newPersonalNote
              : w.newTeamNote}
        </p>
        <Link href="/team" className="text-link inline-flex min-h-11 items-center text-sm">{w.createOrJoinTeam}</Link>
      </fieldset>
      {limited && (
        <div className="rounded-lg border border-gray-200 bg-white p-5" data-testid="plan-limit">
          <p className="text-sm font-medium">
            {plan.needsMoreSeats ? w.thisTeamNeedsAPaidSeatFor : `Your plan’s ${plan.limit} active ${plan.limit === 1 ? w.propertyIs : w.propertiesAre} in use`}
          </p>
          <p className="mt-1 text-sm text-gray-500">{w.aPropertyStopsCountingWhenItsCheck}</p>
          <Link href={workspace === 'personal' ? '/account' : `/account?agencyId=${encodeURIComponent(workspace)}`} className="action-primary mt-4">{w.seeYourPlan}</Link>
        </div>
      )}
      <fieldset disabled={pending || limited} className={limited ? 'hidden' : 'space-y-8'}>
      <fieldset className="space-y-4">
        <legend className="text-sm font-medium">{w.property}</legend>
        {selectedProperty ? (
          <div className="rounded-lg border border-gray-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-gray-900">{selectedProperty.address}</p>
                <p className="mt-1 text-xs text-gray-600">
                  {w.propertyType(selectedProperty.propertyType)}, {selectedProperty.agencyName ?? w.personal}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProperty(null)}
                className="text-link inline-flex min-h-11 items-center text-xs font-medium"
              >
                Use a different property
              </button>
            </div>
          </div>
        ) : (
          <>
            {activeCountry === 'SG' && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-gray-600">
                  {w.findSgAddress} <span className={requirement}>{w.optional}</span>
                  <input
                    type="search"
                    value={lookupQuery}
                    onChange={(event) => handleLookupChange(event.target.value)}
                    placeholder={w.findSgAddressHint}
                    className={field}
                  />
                </label>
                {lookingUp && <p className="text-xs text-gray-500">Searching...</p>}
                {lookupMatches.length > 0 && (
                  <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
                    {lookupMatches.map((match) => (
                      <li key={`${match.line1}|${match.postalCode}`}>
                        <button
                          type="button"
                          onClick={() => applyMatch(match)}
                          className="flex w-full flex-col px-3 py-2.5 text-left hover:bg-gray-50"
                        >
                          <span className="text-sm font-medium text-gray-900">{match.line1}</span>
                          <span className="text-xs text-gray-500">
                            {[match.building, `Singapore ${match.postalCode}`, match.suggestionReason]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <label className="block text-xs font-medium text-gray-600">
              {w.address} <span className={requirement}>{w.required}</span>
              <input
                name="line1"
                required
                value={line1}
                onChange={(event) => setLine1(event.target.value)}
                placeholder={activeCountry === 'MY' ? '12 Jalan Ampang' : '2 Marina Boulevard'}
                className={field}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-xs font-medium text-gray-600">
                {w.unit} <span className={requirement}>{w.optional}</span>
                <input name="unit" placeholder={activeCountry === 'MY' ? 'A-12-3' : '#28-05'} className={field} />
              </label>
              <label className="block text-xs font-medium text-gray-600">
                {activeCountry === 'MY' ? 'Postcode' : w.postalCode} <span className={requirement}>{w.required}</span>
                <div className="group relative">
                  <input
                    name="postalCode"
                    required
                    value={postalCode}
                    onChange={(event) => setPostalCode(event.target.value)}
                    inputMode="numeric"
                    placeholder={activeCountry === 'MY' ? '50450' : '018987'}
                    className={`${field} pr-16 sm:pr-3`}
                  />
                  <button
                    type="button"
                    onClick={dismissKeyboard}
                    className="pointer-events-none absolute right-2 bottom-1.5 rounded px-2 py-1 text-xs font-medium text-brand-600 opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 sm:hidden"
                  >
                    {w.done}
                  </button>
                </div>
              </label>
              <label className="block text-xs font-medium text-gray-600">
                {w.type} <span className={requirement}>{w.required}</span>
                <select
                  name="propertyType"
                  value={propertyType}
                  onChange={(event) => {
                    setPropertyType(event.target.value as PropertyType)
                    setGuessedReason(null)
                  }}
                  className={field}
                >
                  {PROPERTY_TYPES.filter((type) => activeCountry === 'SG' || type !== 'HDB').map((type) => (
                    <option key={type} value={type}>
                      {w.propertyType(type)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {guessedReason !== null && (
              <p className="text-xs font-medium text-brand-700">
                {w.guessedFromAddress(guessedReason || null)}
              </p>
            )}
          </>
        )}
        <fieldset>
          <legend className="text-xs font-medium text-gray-600">
            {w.furnishing} <span className={requirement}>{w.required}</span>
          </legend>
          <p className="mt-1 text-xs text-gray-500">{w.roomsStartWithEditableInventoryRowsSuited}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {[
              ['FULLY_FURNISHED', 'Fully furnished'],
              ['PARTIALLY_FURNISHED', 'Partially furnished'],
              ['UNFURNISHED', 'Unfurnished'],
            ].map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-11 items-center gap-2 rounded-md border border-gray-300 px-3 py-2 text-sm font-normal text-gray-700"
              >
                <input
                  name="furnishingLevel"
                  type="radio"
                  value={value}
                  required
                  defaultChecked={selectedProperty?.furnishingLevel === value}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>

      {handoffFlags.length > 0 && (
        <div
          role="status"
          className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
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

      <fieldset className="space-y-4">
        <legend className="text-sm font-medium">{w.parties}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-medium text-gray-600">
            {w.landlord} <span className={requirement}>{w.required}</span>
            <input
              name="landlordName"
              required
              defaultValue={selectedProperty?.lastLandlord?.name ?? ''}
              placeholder={w.fullName}
              className={field}
            />
          </label>
          <label className="block text-xs font-medium text-gray-600">
            {w.landlordEmail} <span className={requirement}>{w.optional}</span>
            <input
              name="landlordEmail"
              type="email"
              defaultValue={selectedProperty?.lastLandlord?.email ?? ''}
              className={field}
            />
          </label>
          <label className="block text-xs font-medium text-gray-600">
            {w.tenant} <span className={requirement}>{w.required}</span>
            <input
              name="tenantName"
              required
              value={tenantName}
              onChange={(event) => setTenantName(event.target.value)}
              placeholder={w.fullName}
              className={field}
            />
          </label>
          <label className="block text-xs font-medium text-gray-600">
            {w.tenantEmail} <span className={requirement}>{w.optional}</span>
            <input
              name="tenantEmail"
              type="email"
              value={tenantEmail}
              onChange={(event) => setTenantEmail(event.target.value)}
              className={field}
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-medium">{w.tenancy}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm sm:col-span-2">
            {w.tenancyLength}
            <select
              className={field}
              value={periodYears}
              onChange={(event) => {
                datesTouchedRef.current = true
                const next = Number(event.target.value)
                setPeriodYears(next)
                if (next) setEndDate(tenancyEndDate(startDate, next))
              }}
            >
              <option value={1}>{w.oneYear}</option>
              <option value={2}>{w.twoYears}</option>
              <option value={3}>{w.threeYears}</option>
              <option value={0}>{w.customDates}</option>
            </select>
          </label>
          <label className="block text-sm">
            {w.starts}
            <input
              name="startDate"
              type="date"
              required
              value={startDate}
              className={field}
              onChange={(event) => {
                datesTouchedRef.current = true
                const next = event.target.value
                setStartDate(next)
                if (periodYears) setEndDate(tenancyEndDate(next, periodYears))
              }}
            />
          </label>
          <label className="block text-sm">
            {w.ends}
            <input
              name="endDate"
              type="date"
              required
              min={startDate || undefined}
              value={endDate}
              className={field}
              onChange={(event) => {
                datesTouchedRef.current = true
                setPeriodYears(0)
                setEndDate(event.target.value)
              }}
            />
          </label>
          <label className="block text-xs font-medium text-gray-600">
            {w.monthlyRentLabel(activeCurrency)} <span className={requirement}>{w.optional}</span>
            <div className="group relative">
              <input
                name="monthlyRent"
                value={monthlyRent}
                onChange={(event) => setMonthlyRent(event.target.value)}
                pattern={String.raw`[0-9]{1,8}(\.[0-9]{1,2})?`}
                inputMode="decimal"
                placeholder="6800"
                className={`${field} pr-16 sm:pr-3`}
              />
              <button
                type="button"
                onClick={dismissKeyboard}
                className="pointer-events-none absolute right-2 bottom-1.5 rounded px-2 py-1 text-xs font-medium text-brand-600 opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 sm:hidden"
              >
                {w.done}
              </button>
            </div>
          </label>
          <label className="block text-xs font-medium text-gray-600">
            {w.deposit(activeCurrency)} <span className={requirement}>{w.optional}</span>
            <div className="group relative">
              <input
                name="deposit"
                value={deposit}
                onChange={(event) => setDeposit(event.target.value)}
                pattern={String.raw`[0-9]{1,8}(\.[0-9]{1,2})?`}
                inputMode="decimal"
                enterKeyHint="done"
                placeholder="13600"
                className={`${field} pr-16 sm:pr-3`}
              />
              <button
                type="button"
                onClick={dismissKeyboard}
                className="pointer-events-none absolute right-2 bottom-1.5 rounded px-2 py-1 text-xs font-medium text-brand-600 opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 sm:hidden"
              >
                {w.done}
              </button>
            </div>
          </label>
        </div>
        <p className="text-xs text-gray-500">
          {w.depositNote}
        </p>
      </fieldset>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={pending || limited}
        className="action-primary"
      >
        {pending ? w.creating : w.createAndCapture}
      </button>
      </fieldset>
    </form>
  )
}
