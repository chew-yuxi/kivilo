'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { shareReport, revokeReportLink } from '@/lib/actions'
import { usePwa } from '@/components/locale'
import { WhatsAppShareButton } from '@/components/whatsapp-share-button'
import { completedReportWhatsAppUrl, type WhatsAppReportKind } from '@/lib/whatsapp'

export function ShareReport({
  inspectionId,
  shareToken,
  address,
  reportKind,
}: {
  inspectionId: string
  shareToken: string | null
  address?: string
  reportKind?: WhatsAppReportKind
}) {
  const w = usePwa()
  const [pending, startTransition] = useTransition()
  const [copied, setCopied] = useState(false)

  // Built in the browser so the link carries whatever host the agent is actually on,
  // rather than a base URL baked in at build time. The server has no window, so it
  // renders the path alone and the origin joins it on hydration.
  const origin = useSyncExternalStore(subscribeToNothing, () => window.location.origin, () => '')
  const url = shareToken ? `${origin}/reports/${shareToken}` : null
  const shareableUrl = shareToken
    ? `${origin || 'https://my.kivilo.app'}/reports/${shareToken}`
    : null

  if (!url || !shareableUrl) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="text-sm font-medium">{w.sendTheReport}</h2>
        <p className="mt-1 text-sm text-gray-500">
          {w.createLinkBody}
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(() => void shareReport(inspectionId))}
          className="action-primary mt-4"
        >
          {pending ? w.creating : w.createReportLink}
        </button>
      </div>
    )
  }

  const whatsAppHref = completedReportWhatsAppUrl({
    address,
    reportKind,
    reportUrl: shareableUrl,
  })

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5">
      <h2 className="text-sm font-medium">{w.reportLink}</h2>
      <p className="mt-1 text-sm text-gray-500">
        {w.reportLinkBody}
      </p>

      <code className="mt-3 block w-full truncate rounded border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs">
        {url}
      </code>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(url).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }}
          className="action-primary w-full px-3 text-sm sm:w-auto"
        >
          {copied ? w.copied : w.copy}
        </button>
        <WhatsAppShareButton href={whatsAppHref} className="action-secondary w-full px-3 text-sm sm:w-auto" />
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="action-secondary w-full px-3 text-sm sm:w-auto"
        >
          {w.preview}
        </a>
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(() => void revokeReportLink(inspectionId))}
          className="action-danger w-full px-3 text-sm sm:w-auto"
        >
          {w.revoke}
        </button>
      </div>
    </div>
  )
}

const subscribeToNothing = () => () => {}
