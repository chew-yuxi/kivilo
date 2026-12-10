'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

function formatInviteDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Singapore',
  })
}

export function PartyInviteButton({
  role,
  propertyId,
  address,
  partyName,
  partyEmail,
  initialInvitedAt,
}: {
  role: 'LANDLORD' | 'TENANT'
  propertyId: string
  address: string
  partyName: string
  partyEmail: string
  initialInvitedAt: string | null
}) {
  const router = useRouter()
  const [invitedAt, setInvitedAt] = useState(initialInvitedAt)
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const isLandlord = role === 'LANDLORD'

  async function handleInvite() {
    if (sending) return
    setSending(true)
    setError(null)
    setNotice(null)
    try {
      const segment = isLandlord ? 'landlord-invite' : 'tenant-invite'
      const response = await fetch(`/api/v1/properties/${propertyId}/${segment}`, {
        method: 'POST',
      })
      const payload = await response.json().catch(() => ({})) as { invitedAt?: string; message?: string }
      if (!response.ok) {
        throw new Error(payload.message ?? 'Could not send invite email')
      }
      if (payload.invitedAt) setInvitedAt(payload.invitedAt)
      setNotice(`Invite sent to ${partyEmail}.`)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send invite email')
    } finally {
      setSending(false)
    }
  }

  async function handleCopy() {
    setError(null)
    const message = isLandlord
      ? [
          `Hi ${partyName}, I added ${address} on Kivilo.`,
          `Sign in with ${partyEmail} on the Kivilo app (https://kivilo.app) or at https://my.kivilo.app/login to see it under Homes I own.`,
        ].join(' ')
      : [
          `Hi ${partyName}, I added your tenancy at ${address} on Kivilo.`,
          `Sign in with ${partyEmail} on the Kivilo app (https://kivilo.app) or at https://my.kivilo.app/login to see it under Homes I rent.`,
        ].join(' ')
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Could not copy invite message.')
    }
  }

  const sendLabel = isLandlord ? 'Send invite email' : 'Send tenant invite'
  const resendLabel = isLandlord ? 'Resend invite email' : 'Resend tenant invite'
  const copyLabel = isLandlord ? 'Copy invite message' : 'Copy tenant invite'
  const copiedLabel = isLandlord ? 'Copied invite message' : 'Copied tenant invite'

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={sending}
          onClick={() => void handleInvite()}
          className="action-secondary"
        >
          {sending ? 'Sending...' : invitedAt ? resendLabel : sendLabel}
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={() => void handleCopy()}
          className="action-secondary"
        >
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>
      {notice && (
        <p className="text-xs text-emerald-700" role="status">
          {notice}
        </p>
      )}
      {!notice && invitedAt && (
        <p className="text-xs text-gray-500">
          {isLandlord ? 'Invite sent' : 'Tenant invite sent'} {formatInviteDate(invitedAt)}.
        </p>
      )}
      {error && (
        <p className="text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function LandlordInviteButton({
  propertyId,
  address,
  landlordName,
  landlordEmail,
  initialInvitedAt,
}: {
  propertyId: string
  address: string
  landlordName: string
  landlordEmail: string
  initialInvitedAt: string | null
}) {
  return (
    <PartyInviteButton
      role="LANDLORD"
      propertyId={propertyId}
      address={address}
      partyName={landlordName}
      partyEmail={landlordEmail}
      initialInvitedAt={initialInvitedAt}
    />
  )
}
