'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { emailSigningLink } from '@/lib/actions'
import type { SigningEmailState } from '@/lib/report-email'
import { useLocale, usePwa } from '@/components/locale'
import { WhatsAppShareButton } from '@/components/whatsapp-share-button'
import { formatDate, messages } from '@/lib/i18n'
import {
  buildSigningUrl,
  signingInviteWhatsAppUrl,
  type WhatsAppReportKind,
} from '@/lib/whatsapp'

/// Beside each party's signature: whether they have been emailed the signing link, and
/// buttons to email or share the signing link on WhatsApp. Send emails it to both automatically.
export function SigningEmail({
  inspectionId,
  stakeholderId,
  recipientName,
  role,
  address,
  reportKind,
  round = 0,
  email,
  signingEmail,
  canSend,
}: {
  inspectionId: string
  stakeholderId: string
  recipientName?: string
  role?: 'LANDLORD' | 'TENANT'
  address?: string
  reportKind?: WhatsAppReportKind
  round?: number
  email: string | null
  signingEmail: { state: SigningEmailState; at: Date } | null
  canSend: boolean
}) {
  const w = usePwa()
  const m = messages(useLocale())
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const origin = useSyncExternalStore(subscribeToNothing, () => window.location.origin, () => '')

  const status = !email
    ? w.noEmailOnFile
    : !signingEmail
      ? w.notEmailed(email)
      : signingEmail.state === 'SENT'
        ? w.signingLinkEmailed(email, formatDate(m, signingEmail.at, { dateStyle: 'medium', timeStyle: 'short' }))
        : signingEmail.state === 'QUEUED'
          ? w.emailingSigningLink(email)
          : w.couldNotEmail(email)

  const whatsAppHref =
    email && canSend && address && reportKind
      ? signingInviteWhatsAppUrl({
          recipientName,
          role,
          address,
          reportKind,
          signingUrl: buildSigningUrl({ origin, inspectionId, email, round }),
        })
      : null

  return (
    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-gray-500">
      <span>{error ?? status}</span>
      {email && canSend && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pending || signingEmail?.state === 'QUEUED'}
            onClick={() => {
              setError(null)
              startTransition(async () => {
                try {
                  await emailSigningLink(inspectionId, stakeholderId)
                } catch (failure) {
                  setError(failure instanceof Error ? failure.message : String(failure))
                }
              })
            }}
            className="action-secondary shrink-0 px-3 text-xs"
          >
            {signingEmail ? w.resendLink : w.emailSigningLink}
          </button>
          {whatsAppHref && <WhatsAppShareButton href={whatsAppHref} compact />}
        </div>
      )}
    </div>
  )
}

const subscribeToNothing = () => () => {}
