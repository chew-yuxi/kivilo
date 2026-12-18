'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { AddressMatch } from '@/lib/address-lookup'
import {
  saveAgreementHandoff,
  type AgreementHandoffExtracted,
} from '@/lib/agreement-handoff'
import { downscale } from '@/lib/downscale'

const AGREEMENT_CLIENT_MAX_BYTES = 4 * 1024 * 1024
const ALLOWED_AGREEMENT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])

const EMPTY_LEASE_PREVIEW: AgreementHandoffExtracted = {
  tenantName: null,
  tenantEmail: null,
  startDate: null,
  endDate: null,
  monthlyRent: null,
  deposit: null,
  minorRepairCap: null,
  currency: null,
  airconServicing: null,
}

function isPdfAgreementFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

function isAllowedAgreementImageFile(file: File): boolean {
  if (ALLOWED_AGREEMENT_IMAGE_MIMES.has(file.type)) return true
  if (file.type && !file.type.startsWith('image/')) return false
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)
}

function toJpegFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'agreement-page'
  return `${base}.jpg`
}

const PROPERTY_TYPES = [
  { value: 'PRIVATE_NON_LANDED', label: 'Condo / Apartment' },
  { value: 'HDB', label: 'HDB' },
  { value: 'LANDED', label: 'Landed / GCB' },
  { value: 'COMMERCIAL', label: 'Commercial' },
] as const

type PropertyGoal =
  | 'marketing'
  | 'check_in'
  | 'check_out'
  | 'renewal'
  | 'active_tenancy'
  | 'property'

function isTenancyPropertyGoal(goal: PropertyGoal): boolean {
  return (
    goal === 'check_in' ||
    goal === 'check_out' ||
    goal === 'renewal' ||
    goal === 'active_tenancy'
  )
}

type AgreementExtractFlag = {
  title: string
  detail: string
  clauseRef?: string | null
  severity?: string | null
}

type AgreementExtractPayload = {
  extracted?: {
    addressLine1?: string | null
    unit?: string | null
    postalCode?: string | null
    country?: 'SG' | 'MY' | null
    propertyType?: string | null
    landlordName?: string | null
    landlordEmail?: string | null
    tenantName?: string | null
    tenantEmail?: string | null
    startDate?: string | null
    endDate?: string | null
    monthlyRent?: string | number | null
    deposit?: string | number | null
    minorRepairCap?: string | number | null
    currency?: string | null
    airconServicing?: string | null
  } | null
  flags?: AgreementExtractFlag[]
  source?: string | null
  disclaimer?: string | null
  message?: string | null
}

type ExtractedLeasePreview = {
  tenantName: string | null
  tenantEmail: string | null
  startDate: string | null
  endDate: string | null
  monthlyRent: string | null
  deposit: string | null
  minorRepairCap: string | null
  currency: string | null
  airconServicing: string | null
}

function normalizeExtractedPropertyType(
  raw: string | null | undefined,
  country: 'SG' | 'MY',
): string | null {
  if (!raw) return null
  const upper = raw.trim().toUpperCase()
  if (upper === 'HDB') return country === 'SG' ? 'HDB' : 'PRIVATE_NON_LANDED'
  if (upper === 'PRIVATE_NON_LANDED' || upper === 'CONDO' || upper === 'APARTMENT') {
    return 'PRIVATE_NON_LANDED'
  }
  if (upper === 'LANDED' || upper === 'GCB' || upper === 'BUNGALOW') return 'LANDED'
  if (upper === 'COMMERCIAL') return 'COMMERCIAL'
  return null
}

function asTrimmedText(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text.length > 0 ? text : null
}

export function NewPropertyForm({
  defaultCountry,
  agencies,
}: {
  defaultCountry: 'SG' | 'MY'
  agencies: Array<{ id: string; name: string }>
}) {
  const router = useRouter()
  const [goal, setGoal] = useState<PropertyGoal>('marketing')
  const [country, setCountry] = useState<'SG' | 'MY'>(defaultCountry)
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<AddressMatch[]>([])
  const [searching, setSearching] = useState(false)
  const searchSeq = useRef(0)
  const skipSearchRef = useRef(false)
  const extractSeqRef = useRef(0)
  const extractAbortRef = useRef<AbortController | null>(null)
  const agreementInputRef = useRef<HTMLInputElement>(null)
  const [line1, setLine1] = useState('')
  const [unit, setUnit] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [propertyType, setPropertyType] = useState<string>('PRIVATE_NON_LANDED')
  const [suggestedNote, setSuggestedNote] = useState<string | null>(null)
  const [bedrooms, setBedrooms] = useState('')
  const [bathrooms, setBathrooms] = useState('')
  const [areaSqft, setAreaSqft] = useState('')
  const [landlordName, setLandlordName] = useState('')
  const [landlordEmail, setLandlordEmail] = useState('')
  const [agencyId, setAgencyId] = useState<string>(agencies[0]?.id ?? '')
  const [extractingTa, setExtractingTa] = useState(false)
  const [taDragActive, setTaDragActive] = useState(false)
  const [taError, setTaError] = useState<string | null>(null)
  const [taNotice, setTaNotice] = useState<string | null>(null)
  const [taFlags, setTaFlags] = useState<AgreementExtractFlag[]>([])
  const [taDisclaimer, setTaDisclaimer] = useState<string | null>(null)
  const [taLeasePreview, setTaLeasePreview] = useState<ExtractedLeasePreview | null>(null)
  const [taScanned, setTaScanned] = useState(false)
  const [suggestedCountry, setSuggestedCountry] = useState<'SG' | 'MY' | null>(null)
  const [suggestedCountryCurrency, setSuggestedCountryCurrency] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isTenancyGoal = isTenancyPropertyGoal(goal)

  useEffect(() => {
    if (skipSearchRef.current) {
      skipSearchRef.current = false
      return
    }
    const trimmed = query.trim()
    if (trimmed.length < 2) return
    const seq = ++searchSeq.current
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const response = await fetch(
          `/api/v1/addresses?q=${encodeURIComponent(trimmed)}&country=${country}`,
        )
        if (!response.ok) return
        const data = (await response.json()) as AddressMatch[]
        if (searchSeq.current === seq) setSuggestions(Array.isArray(data) ? data : [])
      } catch {
        // Leave manual entry unaffected if address lookup is unavailable.
      } finally {
        if (searchSeq.current === seq) setSearching(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [query, country])

  useEffect(() => {
    return () => {
      extractSeqRef.current += 1
      extractAbortRef.current?.abort()
      extractAbortRef.current = null
    }
  }, [])

  function abortActiveExtraction() {
    extractSeqRef.current += 1
    if (extractAbortRef.current) {
      extractAbortRef.current.abort()
      extractAbortRef.current = null
    }
    setExtractingTa(false)
  }

  function switchCountry(target: 'SG' | 'MY') {
    if (target === country) return
    searchSeq.current++
    if (query.trim().length >= 2) {
      skipSearchRef.current = true
    }
    setCountry(target)
    setSuggestions([])
    setSearching(false)
    if (target === 'MY' && propertyType === 'HDB') {
      setPropertyType('PRIVATE_NON_LANDED')
      setSuggestedNote(null)
    }
  }

  function handleSearchChange(value: string) {
    setQuery(value)
    if (value.trim().length < 2) {
      searchSeq.current++
      setSuggestions([])
      setSearching(false)
    }
  }

  function pickSuggestion(item: AddressMatch) {
    searchSeq.current++
    if (item.line1 !== query) {
      skipSearchRef.current = true
    }
    setLine1(item.line1)
    setPostalCode(item.postalCode)
    if (item.suggestedPropertyType) {
      setPropertyType(item.suggestedPropertyType)
      setSuggestedNote(item.suggestionReason ?? null)
    }
    setSuggestions([])
    setSearching(false)
    setQuery(item.line1)
  }

  async function handleAgreementFiles(files: FileList | File[] | null) {
    if (!files || extractingTa) return
    const list = Array.from(files)
    if (list.length === 0) return

    const invalidFile = list.find(
      (file) => !isPdfAgreementFile(file) && !isAllowedAgreementImageFile(file),
    )
    if (invalidFile) {
      setTaError('Upload a PDF or JPG, PNG, WebP, or HEIC agreement photos.')
      return
    }

    const pdfs = list.filter((file) => isPdfAgreementFile(file))
    if (pdfs.length > 1 || (pdfs.length === 1 && list.length > 1)) {
      setTaError('Upload either 1 PDF or up to 6 agreement photos.')
      return
    }
    if (pdfs.length === 0 && list.length > 6) {
      setTaError('Upload up to 6 agreement photos at a time.')
      return
    }

    const seq = ++extractSeqRef.current
    extractAbortRef.current?.abort()
    const controller = new AbortController()
    extractAbortRef.current = controller

    setExtractingTa(true)
    setTaError(null)
    setTaNotice(null)
    try {
      const prepared: Array<{ blob: Blob; fileName: string }> = []
      for (const file of list) {
        if (extractSeqRef.current !== seq || controller.signal.aborted) return
        if (isPdfAgreementFile(file)) {
          prepared.push({ blob: file, fileName: file.name })
          continue
        }
        const needsReencode = !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
        const shrunk = await downscale(file, { always: needsReencode })
        if (extractSeqRef.current !== seq || controller.signal.aborted) return
        if (shrunk) {
          prepared.push({ blob: shrunk, fileName: toJpegFileName(file.name) })
        } else {
          prepared.push({ blob: file, fileName: file.name })
        }
      }

      const totalBytes = prepared.reduce((sum, item) => sum + item.blob.size, 0)
      if (totalBytes > AGREEMENT_CLIENT_MAX_BYTES) {
        setTaError('Keep the uploaded agreement under 4 MB total.')
        return
      }

      const formData = new FormData()
      for (const item of prepared) {
        formData.append('files', item.blob, item.fileName)
      }
      formData.append('country', country)

      const response = await fetch('/api/v1/agreements/extract', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      })
      if (extractSeqRef.current !== seq || controller.signal.aborted) return

      const payload = (await response.json().catch(() => ({}))) as AgreementExtractPayload
      if (extractSeqRef.current !== seq || controller.signal.aborted) return

      if (!response.ok) {
        if (response.status === 401) {
          setTaError('Please sign in again to scan this agreement.')
        } else if (response.status === 413) {
          setTaError('Keep the uploaded agreement under 4 MB total.')
        } else {
          setTaError(
            payload.message ||
              'Could not read that agreement right now. You can still enter the address below.',
          )
        }
        return
      }

      const extracted = payload.extracted ?? null
      const detectedCountry: 'SG' | 'MY' | null =
        extracted?.country === 'SG' || extracted?.country === 'MY'
          ? extracted.country
          : null
      if (detectedCountry && detectedCountry !== country) {
        setSuggestedCountry(detectedCountry)
        setSuggestedCountryCurrency(
          asTrimmedText(extracted?.currency) ?? (detectedCountry === 'MY' ? 'MYR' : 'SGD'),
        )
      } else {
        setSuggestedCountry(null)
        setSuggestedCountryCurrency(null)
      }

      const filledFields: string[] = []
      const nextLine1 = asTrimmedText(extracted?.addressLine1)
      if (nextLine1) {
        searchSeq.current++
        if (nextLine1 !== query) {
          skipSearchRef.current = true
        }
        setLine1(nextLine1)
        setQuery(nextLine1)
        setSuggestions([])
        filledFields.push('address')
      }
      const nextUnit = asTrimmedText(extracted?.unit)
      if (nextUnit) {
        setUnit(nextUnit)
        filledFields.push('unit')
      }
      const nextPostal = asTrimmedText(extracted?.postalCode)
      if (nextPostal) {
        setPostalCode(nextPostal)
        filledFields.push(country === 'MY' ? 'postcode' : 'postal code')
      }
      const nextType = normalizeExtractedPropertyType(
        extracted?.propertyType,
        country,
      )
      if (nextType) {
        setPropertyType(nextType)
        setSuggestedNote('From tenancy agreement')
        filledFields.push('property type')
      } else if (country === 'MY' && propertyType === 'HDB') {
        setPropertyType('PRIVATE_NON_LANDED')
        setSuggestedNote(null)
      }
      const nextLandlordName = asTrimmedText(extracted?.landlordName)
      if (nextLandlordName) {
        setLandlordName(nextLandlordName)
        filledFields.push('landlord')
      }
      const nextLandlordEmail = asTrimmedText(extracted?.landlordEmail)
      if (nextLandlordEmail) {
        setLandlordEmail(nextLandlordEmail)
      }

      const leasePreview: ExtractedLeasePreview = {
        tenantName: asTrimmedText(extracted?.tenantName),
        tenantEmail: asTrimmedText(extracted?.tenantEmail),
        startDate: asTrimmedText(extracted?.startDate),
        endDate: asTrimmedText(extracted?.endDate),
        monthlyRent: asTrimmedText(extracted?.monthlyRent),
        deposit: asTrimmedText(extracted?.deposit),
        minorRepairCap: asTrimmedText(extracted?.minorRepairCap),
        currency: asTrimmedText(extracted?.currency),
        airconServicing: asTrimmedText(extracted?.airconServicing),
      }
      const hasLeasePreview = Boolean(
        leasePreview.tenantName ||
          leasePreview.tenantEmail ||
          leasePreview.startDate ||
          leasePreview.endDate ||
          leasePreview.monthlyRent ||
          leasePreview.deposit ||
          leasePreview.minorRepairCap ||
          leasePreview.airconServicing,
      )
      setTaLeasePreview(hasLeasePreview ? leasePreview : null)
      setTaFlags(Array.isArray(payload.flags) ? payload.flags : [])
      setTaDisclaimer(asTrimmedText(payload.disclaimer))
      setTaScanned(true)
      setTaNotice(
        filledFields.length > 0
          ? `Pre-filled ${filledFields.join(', ')} from your agreement. Review before saving.`
          : 'Agreement checked. Fill in any missing fields below.',
      )
    } catch {
      if (extractSeqRef.current !== seq || controller.signal.aborted) return
      setTaError('Could not read that agreement right now. You can still enter the address below.')
    } finally {
      if (extractSeqRef.current === seq) {
        extractAbortRef.current = null
        setExtractingTa(false)
      }
      if (agreementInputRef.current) agreementInputRef.current.value = ''
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (saving || extractingTa) return
    abortActiveExtraction()
    setError(null)
    if (landlordEmail.trim() && !landlordName.trim()) {
      setError('Enter the landlord name to save their email.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch('/api/v1/properties', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          line1: line1.trim(),
          unit: unit.trim() || null,
          postalCode: postalCode.trim(),
          propertyType,
          country,
          agencyId: agencyId || null,
          bedrooms: bedrooms.trim() ? Number(bedrooms) : null,
          bathrooms: bathrooms.trim() ? Number(bathrooms) : null,
          areaSqft: areaSqft.trim() ? Number(areaSqft) : null,
          ...(landlordName.trim()
            ? {
                landlordName: landlordName.trim(),
                landlordEmail: landlordEmail.trim().toLowerCase() || null,
              }
            : {}),
        }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        id?: string
        message?: string
        error?: string
      }
      if (!response.ok || !data.id) {
        setError(data.message || 'Check the address and postal code and try again.')
        return
      }
      if (isTenancyGoal && (taLeasePreview || taFlags.length > 0 || taScanned || goal === 'renewal')) {
        saveAgreementHandoff(data.id, {
          extracted: taLeasePreview ?? EMPTY_LEASE_PREVIEW,
          flags: taFlags,
          disclaimer: taDisclaimer ?? '',
          isRenewal: goal === 'renewal',
          ...(taScanned ? { hadScannedFile: true } : {}),
        })
      }
      const workspace = agencyId || 'personal'
      if (goal === 'marketing') {
        router.push(`/properties/${data.id}/marketing?promptUpload=1`)
      } else if (goal === 'check_in') {
        router.push(
          `/inspections/new?propertyId=${encodeURIComponent(data.id)}&workspace=${encodeURIComponent(workspace)}`,
        )
      } else if (goal === 'renewal') {
        router.push(`/properties/${data.id}?addTenancy=1&goal=renewal`)
      } else if (goal === 'active_tenancy') {
        router.push(`/properties/${data.id}?addTenancy=1`)
      } else if (goal === 'check_out') {
        router.push(`/properties/${data.id}?addTenancy=1&next=check_out`)
      } else {
        router.push(`/properties/${data.id}`)
      }
      router.refresh()
    } catch {
      setError('Could not save this property right now.')
    } finally {
      setSaving(false)
    }
  }

  const submitLabel =
    goal === 'marketing'
      ? 'Create & open Marketing'
      : goal === 'check_in'
        ? 'Create & start check-in'
        : goal === 'check_out'
          ? 'Create & prepare check-out'
          : goal === 'renewal'
            ? 'Create & set up renewal'
            : goal === 'active_tenancy'
              ? 'Create & track tenancy'
              : 'Save property'

  const workspaceParam = agencyId || 'personal'

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6"
    >
      <div>
        <p className="block text-sm font-semibold text-ink">What are you doing today?</p>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          {(
            [
              ['marketing', 'Market & stage a unit', 'Upload photos, stage rooms, share listing'],
              ['check_in', 'Start a check-in', 'Walk rooms and collect signatures'],
              ['check_out', 'Start a check-out', 'Document move-out changes'],
              ['renewal', 'Renew a tenancy', 'Upload renewal agreement and prepare lease forms'],
              ['active_tenancy', 'Track an active tenancy', 'Ongoing lease, repairs, documents and reminders'],
              ['property', 'Just save property', 'Save the address for later'],
            ] as const
          ).map(([key, title, desc]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                if (key !== goal) {
                  abortActiveExtraction()
                  if (!isTenancyPropertyGoal(key)) {
                    setTaLeasePreview(null)
                    setTaFlags([])
                    setTaDisclaimer(null)
                    setTaNotice(null)
                    setTaError(null)
                    setTaScanned(false)
                    setSuggestedCountry(null)
                    setSuggestedCountryCurrency(null)
                  }
                  setGoal(key)
                }
              }}
              aria-pressed={goal === key}
              className={`rounded-xl border p-3 text-left transition ${
                goal === key
                  ? 'border-brand-600 bg-brand-50 text-brand-800'
                  : 'border-gray-200 bg-[#f5f5f7] text-gray-800 hover:bg-gray-100'
              }`}
            >
              <p className="text-sm font-semibold">{title}</p>
              <p className="mt-0.5 text-xs opacity-80">{desc}</p>
            </button>
          ))}
        </div>
        {goal === 'check_out' && (
          <p className="mt-2 text-xs text-gray-600">
            Already have this tenancy in Kivilo?{' '}
            <Link
              href={`/inspections/move-out?workspace=${encodeURIComponent(workspaceParam)}`}
              className="text-link font-medium"
            >
              Go straight to Start check-out
            </Link>
            .
          </p>
        )}
      </div>

      {isTenancyGoal && (
        <section className="space-y-3 rounded-2xl bg-[#f5f5f7] p-4">
          <input
            ref={agreementInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
            multiple
            className="hidden"
            onChange={(event) => void handleAgreementFiles(event.target.files)}
          />
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">Have the Tenancy Agreement?</h2>
              <p className="mt-0.5 text-xs text-gray-600">
                Drop 1 PDF or up to 6 photos to auto-fill address, property type, and landlord details.
              </p>
            </div>
          </div>
          <div
            onDragOver={(event) => {
              event.preventDefault()
              if (!taDragActive) setTaDragActive(true)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setTaDragActive(false)
              }
            }}
            onDrop={(event) => {
              event.preventDefault()
              setTaDragActive(false)
              void handleAgreementFiles(event.dataTransfer.files)
            }}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
              taDragActive
                ? 'border-brand-600 bg-rose-50/70'
                : 'border-gray-300 bg-white'
            }`}
          >
            <button
              type="button"
              disabled={extractingTa}
              onClick={() => agreementInputRef.current?.click()}
              className="action-secondary"
            >
              {extractingTa ? 'Reading agreement...' : 'Upload PDF or photos (optional)'}
            </button>
            <p className="mt-2 text-xs text-gray-600">
              AI reads uploaded pages once to pre-fill fields and check key clauses; files are not stored here.
            </p>
          </div>

          {taError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {taError}
            </div>
          )}
          {taNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              {taNotice}
            </div>
          )}
          {taLeasePreview && (
            <div className="rounded-xl bg-white p-3 text-xs text-gray-700 space-y-1">
              <p className="font-semibold text-ink">Lease details spotted (confirm on next step)</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                {taLeasePreview.tenantName && <span>Tenant: {taLeasePreview.tenantName}</span>}
                {taLeasePreview.tenantEmail && (
                  <span>Tenant email: {taLeasePreview.tenantEmail}</span>
                )}
                {taLeasePreview.startDate && taLeasePreview.endDate ? (
                  <span>
                    Term: {taLeasePreview.startDate} to {taLeasePreview.endDate}
                  </span>
                ) : taLeasePreview.startDate ? (
                  <span>Lease start: {taLeasePreview.startDate}</span>
                ) : taLeasePreview.endDate ? (
                  <span>Lease end: {taLeasePreview.endDate}</span>
                ) : null}
                {taLeasePreview.monthlyRent && (
                  <span>
                    Rent: {taLeasePreview.currency ? `${taLeasePreview.currency} ` : ''}
                    {taLeasePreview.monthlyRent}
                  </span>
                )}
                {taLeasePreview.deposit && (
                  <span>
                    Deposit: {taLeasePreview.currency ? `${taLeasePreview.currency} ` : ''}
                    {taLeasePreview.deposit}
                  </span>
                )}
                {taLeasePreview.minorRepairCap && (
                  <span>
                    Minor repair cap: {taLeasePreview.currency ? `${taLeasePreview.currency} ` : ''}
                    {taLeasePreview.minorRepairCap}
                  </span>
                )}
                {taLeasePreview.airconServicing && (
                  <span>Aircon: {taLeasePreview.airconServicing}</span>
                )}
              </div>
            </div>
          )}
          {taFlags.length > 0 && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">Heads up from this agreement</p>
                <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-950">
                  {taFlags.length} {taFlags.length === 1 ? 'item' : 'items'}
                </span>
              </div>
              <ul className="space-y-1.5">
                {taFlags.map((flag, idx) => (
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
              {taDisclaimer && <p className="text-xs text-amber-900">{taDisclaimer}</p>}
            </div>
          )}
        </section>
      )}

      {((suggestedCountry && suggestedCountry !== country) || country !== defaultCountry) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          {suggestedCountry && suggestedCountry !== country ? (
            <>
              <p className="font-medium">
                This agreement looks like a{' '}
                {suggestedCountry === 'MY' ? 'Malaysia' : 'Singapore'} property (
                {suggestedCountryCurrency ?? (suggestedCountry === 'MY' ? 'MYR' : 'SGD')}). Switch
                to {suggestedCountry === 'MY' ? 'Malaysia' : 'Singapore'}?
              </p>
              <button
                type="button"
                onClick={() => switchCountry(suggestedCountry)}
                className="action-secondary shrink-0 text-xs"
              >
                Switch to {suggestedCountry === 'MY' ? 'Malaysia' : 'Singapore'}
              </button>
            </>
          ) : (
            <>
              <p className="font-medium">
                Using {country === 'MY' ? 'Malaysia (MYR)' : 'Singapore (SGD)'} for this property.
              </p>
              <button
                type="button"
                onClick={() => switchCountry(defaultCountry)}
                className="action-secondary shrink-0 text-xs"
              >
                Switch back to {defaultCountry === 'MY' ? 'Malaysia' : 'Singapore'}
              </button>
            </>
          )}
        </div>
      )}

      {agencies.length > 0 && (
        <div>
          <label htmlFor="prop-workspace" className="block text-sm font-medium text-gray-700">
            Team
          </label>
          <select
            id="prop-workspace"
            value={agencyId}
            onChange={(e) => setAgencyId(e.target.value)}
            className="field mt-1 w-full"
          >
            <option value="">Personal</option>
            {agencies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="prop-search" className="block text-sm font-medium text-gray-700">
          {country === 'MY'
            ? 'Find Malaysia postcode, area, or residence'
            : 'Find Singapore address or postal code'}
        </label>
        <input
          id="prop-search"
          type="text"
          value={query}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder={
            country === 'MY'
              ? 'e.g. 50480, Subang Jaya, or Mont Kiara'
              : 'e.g. 8 Scotts Road or 228238'
          }
          className="field mt-1 w-full"
        />
        {searching && <p className="mt-1 text-xs text-gray-500">Searching...</p>}
        {suggestions.length > 0 && (
          <ul className="mt-1 divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white shadow-sm">
            {suggestions.slice(0, 5).map((item, idx) => (
              <li key={`${item.postalCode}-${idx}`}>
                <button
                  type="button"
                  onClick={() => pickSuggestion(item)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50"
                >
                  <span className="font-medium text-gray-900">{item.line1}</span>
                  <span className="text-xs text-gray-500">
                    {[item.building, item.suggestionReason, item.postalCode].filter(Boolean).join(', ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <label htmlFor="prop-line1" className="block text-sm font-medium text-gray-700">
          Street address
        </label>
        <input
          id="prop-line1"
          type="text"
          required
          value={line1}
          onChange={(e) => setLine1(e.target.value)}
          placeholder={
            country === 'MY'
              ? 'e.g. Residensi Sentral, Jalan Tun Sambanthan, Kuala Lumpur'
              : '8 Scotts Road'
          }
          className="field mt-1 w-full"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="prop-unit" className="block text-sm font-medium text-gray-700">
            Unit (optional)
          </label>
          <input
            id="prop-unit"
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder={country === 'MY' ? 'e.g. A-12-03' : '#16-06'}
            className="field mt-1 w-full"
          />
        </div>
        <div>
          <label htmlFor="prop-postal" className="block text-sm font-medium text-gray-700">
            {country === 'MY' ? 'Postcode' : 'Postal code'}
          </label>
          <input
            id="prop-postal"
            type="text"
            required
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            placeholder={country === 'MY' ? '50450' : '228238'}
            className="field mt-1 w-full"
          />
        </div>
      </div>

      <div>
        <label htmlFor="prop-type" className="block text-sm font-medium text-gray-700">
          Property type
        </label>
        <select
          id="prop-type"
          value={propertyType}
          onChange={(e) => setPropertyType(e.target.value)}
          className="field mt-1 w-full"
        >
          {PROPERTY_TYPES.filter((t) => country === 'SG' || t.value !== 'HDB').map((t) => (
            <option key={t.value} value={t.value}>
              {country === 'MY' && t.value === 'LANDED' ? 'Landed' : t.label}
            </option>
          ))}
        </select>
        {suggestedNote && (
          <p className="mt-1 text-xs text-brand-700">
            Auto-detected: {suggestedNote} (tap to change anytime)
          </p>
        )}
      </div>

      {isTenancyGoal ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prop-landlord-name" className="block text-sm font-medium text-gray-700">
                Landlord name (optional)
              </label>
              <input
                id="prop-landlord-name"
                type="text"
                value={landlordName}
                onChange={(e) => setLandlordName(e.target.value)}
                placeholder="e.g. Tan Wei Ming"
                className="field mt-1 w-full"
              />
            </div>
            <div>
              <label htmlFor="prop-landlord-email" className="block text-sm font-medium text-gray-700">
                Landlord email (optional)
              </label>
              <input
                id="prop-landlord-email"
                type="email"
                value={landlordEmail}
                onChange={(e) => setLandlordEmail(e.target.value)}
                placeholder="owner@example.com"
                className="field mt-1 w-full"
              />
            </div>
          </div>

          <details className="rounded-xl bg-[#f5f5f7] px-4 py-3 text-sm">
            <summary className="cursor-pointer font-medium text-gray-700">
              Add property size (optional)
            </summary>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="prop-beds" className="block text-xs font-medium text-gray-600">
                  Bedrooms
                </label>
                <input
                  id="prop-beds"
                  type="number"
                  min={0}
                  max={20}
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                  placeholder="3"
                  className="field mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="prop-baths" className="block text-xs font-medium text-gray-600">
                  Bathrooms
                </label>
                <input
                  id="prop-baths"
                  type="number"
                  min={0}
                  max={20}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  placeholder="2"
                  className="field mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="prop-sqft" className="block text-xs font-medium text-gray-600">
                  Size (sqft)
                </label>
                <input
                  id="prop-sqft"
                  type="number"
                  min={100}
                  max={100000}
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  placeholder="1250"
                  className="field mt-1 w-full"
                />
              </div>
            </div>
          </details>
        </>
      ) : (
        <details className="rounded-xl bg-[#f5f5f7] px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-gray-700">
            Add size or landlord (optional)
          </summary>
          <div className="mt-3 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="prop-beds" className="block text-xs font-medium text-gray-600">
                  Bedrooms
                </label>
                <input
                  id="prop-beds"
                  type="number"
                  min={0}
                  max={20}
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                  placeholder="3"
                  className="field mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="prop-baths" className="block text-xs font-medium text-gray-600">
                  Bathrooms
                </label>
                <input
                  id="prop-baths"
                  type="number"
                  min={0}
                  max={20}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  placeholder="2"
                  className="field mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="prop-sqft" className="block text-xs font-medium text-gray-600">
                  Size (sqft)
                </label>
                <input
                  id="prop-sqft"
                  type="number"
                  min={100}
                  max={100000}
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  placeholder="1250"
                  className="field mt-1 w-full"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="prop-landlord-name" className="block text-xs font-medium text-gray-600">
                  Landlord name
                </label>
                <input
                  id="prop-landlord-name"
                  type="text"
                  value={landlordName}
                  onChange={(e) => setLandlordName(e.target.value)}
                  placeholder="e.g. Tan Wei Ming"
                  className="field mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="prop-landlord-email" className="block text-xs font-medium text-gray-600">
                  Landlord email
                </label>
                <input
                  id="prop-landlord-email"
                  type="email"
                  value={landlordEmail}
                  onChange={(e) => setLandlordEmail(e.target.value)}
                  placeholder="owner@example.com"
                  className="field mt-1 w-full"
                />
              </div>
            </div>
          </div>
        </details>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="pt-2">
        <button type="submit" disabled={saving || extractingTa} className="action-primary w-full">
          {saving ? 'Saving...' : extractingTa ? 'Reading agreement...' : submitLabel}
        </button>
      </div>
    </form>
  )
}
