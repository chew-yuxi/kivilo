'use client'
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { downscale } from '@/lib/downscale'

type BrandingValue = {
  agencyName: string
  agencyLicence: string | null
  ceaRegistration: string | null
  phone: string | null
  logoUrl: string | null
}

type TeamSummary = {
  id: string
  name: string
  role: string
}

export function ProfileBrandingEditor({
  initialProfile,
  initialBranding,
  teams,
}: {
  initialProfile: {
    name: string
    email: string | null
    phone: string | null
    country: 'SG' | 'MY' | null
  }
  initialBranding: BrandingValue | null
  teams: TeamSummary[]
}) {
  const router = useRouter()
  const logoInputRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(initialProfile.name)
  const [country, setCountry] = useState<'SG' | 'MY'>(initialProfile.country ?? 'SG')
  const [phone, setPhone] = useState(initialProfile.phone ?? initialBranding?.phone ?? '')
  const [agencyName, setAgencyName] = useState(initialBranding?.agencyName ?? '')
  const [agencyLicence, setAgencyLicence] = useState(initialBranding?.agencyLicence ?? '')
  const [ceaRegistration, setCeaRegistration] = useState(initialBranding?.ceaRegistration ?? '')
  const [existingLogoUrl, setExistingLogoUrl] = useState<string | null>(
    initialBranding?.logoUrl ?? null,
  )
  const [pendingLogoBlob, setPendingLogoBlob] = useState<Blob | null>(null)
  const [pendingLogoPreview, setPendingLogoPreview] = useState<string | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (pendingLogoPreview) URL.revokeObjectURL(pendingLogoPreview)
    }
  }, [pendingLogoPreview])

  const previewLogoUrl = removeLogo ? null : (pendingLogoPreview ?? existingLogoUrl)
  const regLabel = country === 'MY' ? 'REN' : 'CEA'
  const initials = useMemo(() => {
    const parts = name.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return 'K'
    if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase()
    return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`.toUpperCase()
  }, [name])

  async function handleLogoPick(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setError(null)
    let uploadBlob: Blob = file
    if (
      file.size > 1_000_000 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    ) {
      const resized = await downscale(file, { always: true })
      if (!resized || resized.size > 1_000_000) {
        setError('Use a PNG, JPEG, or WebP logo under 1 MB.')
        return
      }
      uploadBlob = resized
    }
    if (pendingLogoPreview) URL.revokeObjectURL(pendingLogoPreview)
    setPendingLogoBlob(uploadBlob)
    setPendingLogoPreview(URL.createObjectURL(uploadBlob))
    setRemoveLogo(false)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) {
      setError('Enter your name before saving.')
      return
    }
    const cleanAgency = agencyName.trim()
    const wantsBrandingSave =
      Boolean(cleanAgency) ||
      Boolean(agencyLicence.trim()) ||
      Boolean(ceaRegistration.trim()) ||
      Boolean(initialBranding) ||
      pendingLogoBlob !== null ||
      removeLogo
    if (wantsBrandingSave && !cleanAgency) {
      setError('Enter an agency name to save report branding, licence or logo.')
      return
    }

    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const profileRes = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: phone.trim() || null,
          country,
        }),
      })
      if (!profileRes.ok) {
        const data = await profileRes.json().catch(() => ({}))
        throw new Error(data.message ?? 'Could not save your profile.')
      }

      if (cleanAgency) {
        const brandRes = await fetch('/api/v1/me/branding', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            agentName: cleanName,
            agencyName: cleanAgency,
            agencyLicence: agencyLicence.trim() || null,
            ceaRegistration: ceaRegistration.trim() || null,
            phone: phone.trim() || null,
          }),
        })
        if (!brandRes.ok) {
          const data = await brandRes.json().catch(() => ({}))
          throw new Error(data.message ?? 'Could not save report branding.')
        }
        let nextBranding = ((await brandRes.json()) as { branding: BrandingValue | null }).branding

        if (pendingLogoBlob) {
          const logoRes = await fetch('/api/v1/me/branding/logo', {
            method: 'POST',
            body: await pendingLogoBlob.arrayBuffer(),
          })
          if (!logoRes.ok) {
            const data = await logoRes.json().catch(() => ({}))
            throw new Error(data.message ?? 'Could not upload agency logo.')
          }
          nextBranding = ((await logoRes.json()) as { branding: BrandingValue | null }).branding
        } else if (removeLogo) {
          const logoRes = await fetch('/api/v1/me/branding/logo', { method: 'DELETE' })
          if (!logoRes.ok) {
            const data = await logoRes.json().catch(() => ({}))
            throw new Error(data.message ?? 'Could not remove agency logo.')
          }
          nextBranding = ((await logoRes.json()) as { branding: BrandingValue | null }).branding
        }

        setExistingLogoUrl(nextBranding?.logoUrl ?? null)
        if (pendingLogoPreview) URL.revokeObjectURL(pendingLogoPreview)
        setPendingLogoBlob(null)
        setPendingLogoPreview(null)
        setRemoveLogo(false)
      }

      setNotice(cleanAgency ? 'Profile and branding saved.' : 'Profile saved.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <section className="rounded-2xl bg-[#111114] p-5 text-white">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#f59bc0]">
          Report, watermark &amp; listing preview
        </p>
        <div className="mt-4 flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#1c1c1f]">
            {previewLogoUrl ? (
              <img
                src={previewLogoUrl}
                alt={agencyName.trim() || 'Agency logo'}
                className="h-full w-full object-contain p-1.5"
              />
            ) : (
              <span className="text-base font-bold text-[#f59bc0]">{initials}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">
              {agencyName.trim() || 'Personal report header'}
            </p>
            <p className="truncate text-sm text-[#d4d4d8]">
              {[
                name.trim() || 'Your name',
                ceaRegistration.trim() ? `${regLabel} ${ceaRegistration.trim()}` : null,
                agencyLicence.trim() ? `Licence ${agencyLicence.trim()}` : null,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
            <p className="truncate text-xs text-[#a1a1aa]">
              {phone.trim() || initialProfile.email || 'Add your contact number for landlords and tenants'}
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl bg-[#f5f5f7] p-5">
        <h2 className="text-base font-semibold text-ink">Your profile</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink">Your name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="field bg-white"
              placeholder="e.g. Yuxi Lin"
              maxLength={120}
              required
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink">Phone / WhatsApp</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="field bg-white"
              placeholder="e.g. +65 9123 4567"
              maxLength={40}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink">Where you work</span>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value === 'MY' ? 'MY' : 'SG')}
              className="field bg-white"
            >
              <option value="SG">Singapore (CEA)</option>
              <option value="MY">Malaysia (REN)</option>
            </select>
          </label>
          <div className="space-y-1.5 text-sm">
            <span className="block font-medium text-ink">Sign-in email</span>
            <p className="flex min-h-12 items-center rounded-xl bg-white/70 px-4 text-sm text-[#52525b]">
              {initialProfile.email ?? 'No email on file'}
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl bg-[#f5f5f7] p-5">
        <div>
          <h2 className="text-base font-semibold text-ink">Personal report &amp; studio branding</h2>
          <p className="mt-1 text-xs text-[#52525b]">
            Used on condition reports, photo watermarks, and listings prepared outside your teams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-[#f5f5f7]">
            {previewLogoUrl ? (
              <img
                src={previewLogoUrl}
                alt="Report logo"
                className="h-full w-full object-contain p-1.5"
              />
            ) : (
              <span className="text-xs font-medium text-[#71717a]">No logo</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">Agency logo</p>
            <p className="text-xs text-[#52525b]">PNG, JPEG, or WebP up to 1 MB</p>
          </div>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => handleLogoPick(e.target.files)}
          />
          <div
            className={
              previewLogoUrl
                ? 'grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center'
                : 'flex w-full items-center gap-2 sm:w-auto'
            }
          >
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="action-secondary w-full px-3 text-xs sm:w-auto"
            >
              {previewLogoUrl ? 'Replace logo' : 'Upload logo'}
            </button>
            {previewLogoUrl && (
              <button
                type="button"
                onClick={() => {
                  if (pendingLogoPreview) URL.revokeObjectURL(pendingLogoPreview)
                  setPendingLogoBlob(null)
                  setPendingLogoPreview(null)
                  setRemoveLogo(true)
                  if (logoInputRef.current) logoInputRef.current.value = ''
                }}
                className="action-danger w-full px-3 text-xs sm:w-auto"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-ink">Agency name</span>
            <input
              type="text"
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              className="field bg-white"
              placeholder="e.g. PropNex Realty Pte Ltd"
              maxLength={120}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink">Agency licence (optional)</span>
            <input
              type="text"
              value={agencyLicence}
              onChange={(e) => setAgencyLicence(e.target.value)}
              className="field bg-white"
              placeholder="e.g. L3008022J"
              maxLength={40}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-ink">Your {regLabel} registration (optional)</span>
            <input
              type="text"
              value={ceaRegistration}
              onChange={(e) => setCeaRegistration(e.target.value)}
              className="field bg-white"
              placeholder={country === 'MY' ? 'e.g. REN 12345' : 'e.g. R061234B'}
              maxLength={40}
            />
          </label>
        </div>
      </section>

      {teams.length > 0 && (
        <section className="space-y-3 rounded-2xl bg-[#f5f5f7] p-5">
          <div>
            <h2 className="text-base font-semibold text-ink">Team report headers</h2>
            <p className="mt-1 text-xs text-[#52525b]">
              Team properties combine your team header with your {regLabel} number and contact details.
            </p>
          </div>
          <div className="space-y-2">
            {teams.map((team) => (
              <Link key={team.id} href={`/team/${team.id}`} className="nav-row bg-white">
                <span>{team.name}</span>
                <span className="text-xs text-[#52525b]">
                  {team.role === 'AGENT' ? 'Member' : 'Manage'}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      )}
      {notice && (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>
      )}

      <div className="action-group">
        <button type="submit" disabled={saving} className="action-primary sm:w-auto">
          {saving ? 'Saving...' : 'Save changes'}
        </button>
        <Link href="/account" className="action-secondary sm:w-auto">
          Back to account
        </Link>
      </div>
    </form>
  )
}
