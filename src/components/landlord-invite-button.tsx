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
  const router = useRouter()
  const [invitedAt, setInvitedAt] = useState(initialInvitedAt)
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function handleInvite() {
    if (sending) return
    setSending(true)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch(`/api/v1/properties/${propertyId}/landlord-invite`, {
        method: 'POST',
      })
      const payload = await response.json().catch(() => ({})) as { invitedAt?: string; message?: string }
      if (!response.ok) {
        throw new Error(payload.message ?? 'Could not send invite email')
      }
      if (payload.invitedAt) setInvitedAt(payload.invitedAt)
      setNotice(`Invite sent to ${landlordEmail}.`)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send invite email')
    } finally {
      setSending(false)
    }
  }

  async function handleCopy() {
    setError(null)
    const message = [
      `Hi ${landlordName}, I added ${address} on Kivilo.`,
      `Sign in with ${landlordEmail} on the Kivilo app (https://kivilo.app) or at https://my.kivilo.app/login to see it under Homes I own.`,
    ].join(' ')
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Could not copy invite message.')
    }
  }

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={sending}
          onClick={() => void handleInvite()}
          className="action-secondary"
        >
          {sending ? 'Sending...' : invitedAt ? 'Resend invite email' : 'Send invite email'}
        </button>
        <button
          type="button"
          disabled={sending}
          onClick={() => void handleCopy()}
          className="action-secondary"
        >
          {copied ? 'Copied invite message' : 'Copy invite message'}
        </button>
      </div>
      {notice && (
        <p className="text-xs text-emerald-700" role="status">
          {notice}
        </p>
      )}
      {!notice && invitedAt && (
        <p className="text-xs text-gray-500">
          Invite sent {formatInviteDate(invitedAt)}.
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
