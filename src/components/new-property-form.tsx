'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { AddressMatch } from '@/lib/address-lookup'

const PROPERTY_TYPES = [
  { value: 'PRIVATE_NON_LANDED', label: 'Condo / Apartment' },
  { value: 'HDB', label: 'HDB' },
  { value: 'LANDED', label: 'Landed / GCB' },
  { value: 'COMMERCIAL', label: 'Commercial' },
] as const

export function NewPropertyForm({
  defaultCountry,
  agencies,
}: {
  defaultCountry: 'SG' | 'MY'
  agencies: Array<{ id: string; name: string }>
}) {
  const router = useRouter()
  const [goal, setGoal] = useState<'marketing' | 'check_in' | 'property'>('marketing')
  const [country] = useState<'SG' | 'MY'>(defaultCountry)
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<AddressMatch[]>([])
  const [searching, setSearching] = useState(false)
  const searchSeq = useRef(0)
  const skipSearchRef = useRef(false)
  const [line1, setLine1] = useState('')
  const [unit, setUnit] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [propertyType, setPropertyType] = useState<string>('PRIVATE_NON_LANDED')
  const [suggestedNote, setSuggestedNote] = useState<string | null>(null)
  const [bedrooms, setBedrooms] = useState('')
  const [bathrooms, setBathrooms] = useState('')
  const [areaSqft, setAreaSqft] = useState('')
  const [agencyId, setAgencyId] = useState<string>(agencies[0]?.id ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
    skipSearchRef.current = true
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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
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
        }),
      })
      const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string; error?: string }
      if (!response.ok || !data.id) {
        setError(data.message || 'Check the address and postal code and try again.')
        return
      }
      if (goal === 'marketing') {
        router.push(`/properties/${data.id}/marketing?kickoff=1`)
      } else if (goal === 'check_in') {
        const workspace = agencyId || 'personal'
        router.push(`/inspections/new?propertyId=${encodeURIComponent(data.id)}&workspace=${encodeURIComponent(workspace)}`)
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
        : 'Create property'

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 rounded-xl border border-gray-200 bg-white p-6">
      <div>
        <p className="block text-sm font-medium text-gray-700">What are you starting?</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {([
            ['marketing', 'Marketing & listing', 'Stage photos & share links'],
            ['check_in', 'Condition report', 'Start a check-in handover'],
            ['property', 'Property record', 'Save address for later'],
          ] as const).map(([key, title, desc]) => (
            <button
              key={key}
              type="button"
              onClick={() => setGoal(key)}
              className={`rounded-xl border p-3 text-left transition ${
                goal === key
                  ? 'border-brand-500 bg-brand-50 text-brand-800'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              <p className="text-sm font-semibold">{title}</p>
              <p className="mt-0.5 text-xs opacity-80">{desc}</p>
            </button>
          ))}
        </div>
      </div>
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
              <option key={a.id} value={a.id}>{a.name}</option>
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
          <p className="mt-1 text-xs text-brand-700">Auto-detected: {suggestedNote} (tap to change anytime)</p>
        )}
      </div>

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

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="pt-2">
        <button type="submit" disabled={saving} className="action-primary w-full">
          {saving ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  )
}
