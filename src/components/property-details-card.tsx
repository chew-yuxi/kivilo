'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { usePwa } from '@/components/locale'

type ContactOption = { name: string; email: string | null; roles: string[] }

type PropertyDetailsProps = {
  property: {
    id: string
    line1: string
    unit: string | null
    postalCode: string
    propertyType: string
    country: string
    bedrooms: number | null
    bathrooms: number | null
    areaSqft: number | null
    landlordName?: string | null
    landlordEmail?: string | null
    canEditLandlord?: boolean
    canEditPropertyDetails: boolean
    propertyDetailsLockedReason: string | null
  }
  contacts?: ContactOption[]
}

const PROPERTY_TYPE_OPTIONS = ['PRIVATE_NON_LANDED', 'HDB', 'LANDED', 'COMMERCIAL'] as const

function parseOptionalInt(raw: string, min: number, max: number, label: string): { value: number | null; error?: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { value: null }
  if (!/^\d+$/.test(trimmed)) return { value: null, error: `${label}: enter ${min} to ${max}.` }
  const parsed = Number(trimmed)
  if (parsed < min || parsed > max) return { value: null, error: `${label}: enter ${min} to ${max}.` }
  return { value: parsed }
}

export function PropertyDetailsCard({ property, contacts = [] }: PropertyDetailsProps) {
  const w = usePwa()
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [line1, setLine1] = useState(property.line1)
  const [unit, setUnit] = useState(property.unit ?? '')
  const [postalCode, setPostalCode] = useState(property.postalCode)
  const [propertyType, setPropertyType] = useState(property.propertyType)
  const [bedrooms, setBedrooms] = useState(property.bedrooms != null ? String(property.bedrooms) : '')
  const [bathrooms, setBathrooms] = useState(property.bathrooms != null ? String(property.bathrooms) : '')
  const [areaSqft, setAreaSqft] = useState(property.areaSqft != null ? String(property.areaSqft) : '')
  const [landlordName, setLandlordName] = useState(property.landlordName ?? '')
  const [landlordEmail, setLandlordEmail] = useState(property.landlordEmail ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const malaysia = property.country === 'MY'
  const canEdit = property.canEditPropertyDetails
  const canEditLandlord = Boolean(property.canEditLandlord)

  function resetDraft() {
    setLine1(property.line1)
    setUnit(property.unit ?? '')
    setPostalCode(property.postalCode)
    setPropertyType(property.propertyType)
    setBedrooms(property.bedrooms != null ? String(property.bedrooms) : '')
    setBathrooms(property.bathrooms != null ? String(property.bathrooms) : '')
    setAreaSqft(property.areaSqft != null ? String(property.areaSqft) : '')
    setLandlordName(property.landlordName ?? '')
    setLandlordEmail(property.landlordEmail ?? '')
    setError(null)
  }

  function toggleExpanded() {
    if (expanded) {
      resetDraft()
      setExpanded(false)
    } else {
      resetDraft()
      setNotice(null)
      setExpanded(true)
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    if (!canEdit || saving) return
    setError(null)
    setNotice(null)

    const trimmedLine1 = line1.trim()
    const trimmedPostal = postalCode.trim()
    if (!trimmedLine1) {
      setError('Enter the property address.')
      return
    }
    if (!trimmedPostal) {
      setError(malaysia ? 'Enter the postcode.' : 'Enter the postal code.')
      return
    }
    if (malaysia && !/^\d{5}$/.test(trimmedPostal)) {
      setError('A Malaysian postcode has 5 digits.')
      return
    }

    const beds = parseOptionalInt(bedrooms, 0, 20, w.beds)
    if (beds.error) {
      setError(beds.error)
      return
    }
    const baths = parseOptionalInt(bathrooms, 0, 20, w.baths)
    if (baths.error) {
      setError(baths.error)
      return
    }
    const sqft = parseOptionalInt(areaSqft, 100, 100_000, w.sqft)
    if (sqft.error) {
      setError(sqft.error)
      return
    }
    const trimmedLandlordName = landlordName.trim()
    const trimmedLandlordEmail = landlordEmail.trim().toLowerCase()
    if (canEditLandlord && trimmedLandlordEmail && !trimmedLandlordName) {
      setError('Enter the landlord name.')
      return
    }

    setSaving(true)
    try {
      const response = await fetch(`/api/v1/properties/${property.id}/details`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          line1: trimmedLine1,
          unit: unit.trim() || null,
          postalCode: trimmedPostal,
          propertyType,
          bedrooms: beds.value,
          bathrooms: baths.value,
          areaSqft: sqft.value,
          ...(canEditLandlord
            ? {
                landlordName: trimmedLandlordName || null,
                landlordEmail: trimmedLandlordEmail || null,
              }
            : {}),
        }),
      })
      const payload = await response.json().catch(() => ({})) as { message?: string }
      if (!response.ok) {
        throw new Error(payload.message ?? w.updatePropertyFailed)
      }
      setExpanded(false)
      setNotice(w.propertyDetailsSaved)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : w.updatePropertyFailed)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-label={w.propertyDetails} className="rounded-2xl bg-[#f5f5f7] p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-semibold text-ink">{w.propertyDetails}</h2>
          <p className="mt-1 text-sm text-[#52525b]">
            {malaysia ? w.addressUnitPostcodeAndType : w.addressUnitPostalCodeAndType}
          </p>
        </div>
        <button
          type="button"
          className="action-secondary shrink-0"
          aria-expanded={expanded}
          onClick={toggleExpanded}
        >
          {expanded ? w.cancel : canEdit ? w.edit : w.view}
        </button>
      </div>

      {notice && !expanded && (
        <p role="status" className="mt-3 text-sm font-medium text-emerald-700">
          {notice}
        </p>
      )}

      {expanded && (
        <form onSubmit={(event) => void handleSave(event)} className="mt-4 space-y-4 border-t border-black/[0.06] pt-4">
          {!canEdit && (
            <p className="rounded-xl border border-black/[0.08] bg-white p-3 text-sm text-[#52525b]">
              {property.propertyDetailsLockedReason ?? 'These property details are available to view but cannot be edited.'}
            </p>
          )}

          <div>
            <label htmlFor="property-details-line1" className="block text-sm font-medium text-gray-700">
              {w.address}
            </label>
            <input
              id="property-details-line1"
              type="text"
              required
              disabled={!canEdit || saving}
              value={line1}
              onChange={(event) => setLine1(event.target.value)}
              className="field mt-1 w-full bg-white"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="property-details-unit" className="block text-sm font-medium text-gray-700">
                {w.unit} {w.optional}
              </label>
              <input
                id="property-details-unit"
                type="text"
                disabled={!canEdit || saving}
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                className="field mt-1 w-full bg-white"
              />
            </div>
            <div>
              <label htmlFor="property-details-postal" className="block text-sm font-medium text-gray-700">
                {malaysia ? 'Postcode' : w.postalCode}
              </label>
              <input
                id="property-details-postal"
                type="text"
                required
                disabled={!canEdit || saving}
                value={postalCode}
                onChange={(event) => setPostalCode(event.target.value)}
                className="field mt-1 w-full bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="property-details-type" className="block text-sm font-medium text-gray-700">
              {w.type}
            </label>
            <select
              id="property-details-type"
              disabled={!canEdit || saving}
              value={propertyType}
              onChange={(event) => setPropertyType(event.target.value)}
              className="field mt-1 w-full bg-white"
            >
              {PROPERTY_TYPE_OPTIONS.filter((code) => !malaysia || code !== 'HDB').map((code) => (
                <option key={code} value={code}>
                  {w.propertyType(code)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="text-sm font-medium text-gray-700">{w.unitDetailsOptional}</p>
            <div className="mt-2 grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="property-details-beds" className="block text-xs font-medium text-gray-600">
                  {w.beds}
                </label>
                <input
                  id="property-details-beds"
                  type="number"
                  min={0}
                  max={20}
                  disabled={!canEdit || saving}
                  value={bedrooms}
                  onChange={(event) => setBedrooms(event.target.value)}
                  className="field mt-1 w-full bg-white"
                />
              </div>
              <div>
                <label htmlFor="property-details-baths" className="block text-xs font-medium text-gray-600">
                  {w.baths}
                </label>
                <input
                  id="property-details-baths"
                  type="number"
                  min={0}
                  max={20}
                  disabled={!canEdit || saving}
                  value={bathrooms}
                  onChange={(event) => setBathrooms(event.target.value)}
                  className="field mt-1 w-full bg-white"
                />
              </div>
              <div>
                <label htmlFor="property-details-sqft" className="block text-xs font-medium text-gray-600">
                  {w.sqft}
                </label>
                <input
                  id="property-details-sqft"
                  type="number"
                  min={100}
                  max={100_000}
                  disabled={!canEdit || saving}
                  value={areaSqft}
                  onChange={(event) => setAreaSqft(event.target.value)}
                  className="field mt-1 w-full bg-white"
                />
              </div>
            </div>
          </div>

          {canEditLandlord && (
            <div className="space-y-3">
              {canEdit && contacts.length > 0 && (
                <div>
                  <label htmlFor="property-details-landlord-contact" className="block text-sm font-medium text-gray-700">
                    Choose from your contacts
                  </label>
                  <select
                    id="property-details-landlord-contact"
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
                    <option value="">Select a landlord contact...</option>
                    {[...contacts]
                      .sort((a, b) => Number(b.roles.includes('LANDLORD')) - Number(a.roles.includes('LANDLORD')))
                      .map((contact, idx) => (
                        <option key={`${contact.name}-${contact.email ?? idx}`} value={contacts.indexOf(contact)}>
                          {contact.email ? `${contact.name} (${contact.email})` : contact.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="property-details-landlord-name" className="block text-sm font-medium text-gray-700">
                    Landlord name {w.optional}
                  </label>
                  <input
                    id="property-details-landlord-name"
                    type="text"
                    disabled={!canEdit || saving}
                    value={landlordName}
                    onChange={(event) => setLandlordName(event.target.value)}
                    className="field mt-1 w-full bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="property-details-landlord-email" className="block text-sm font-medium text-gray-700">
                    Landlord email {w.optional}
                  </label>
                  <input
                    id="property-details-landlord-email"
                    type="email"
                    disabled={!canEdit || saving}
                    value={landlordEmail}
                    onChange={(event) => setLandlordEmail(event.target.value)}
                    className="field mt-1 w-full bg-white"
                  />
                </div>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}

          {canEdit && (
            <div className="action-group pt-1">
              <button type="submit" disabled={saving} className="action-primary">
                {saving ? w.saving : w.saveDetails}
              </button>
              <button type="button" disabled={saving} className="action-secondary" onClick={toggleExpanded}>
                {w.cancel}
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  )
}
