'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ReferralSummary } from '@/lib/referral-code'
import { WhatsAppShareButton } from '@/components/whatsapp-share-button'

type ReferralCardProps = {
  initialSummary: ReferralSummary
}

export function ReferralCard({ initialSummary }: ReferralCardProps) {
  const router = useRouter()
  const [summary, setSummary] = useState<ReferralSummary>(initialSummary)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const [claimOpen, setClaimOpen] = useState(false)
  const [claimInput, setClaimInput] = useState('')
  const [claimBusy, setClaimBusy] = useState(false)
  const [claimError, setClaimError] = useState<string | null>(null)
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null)

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(summary.whatsappText)}`

  async function handleCopyLink() {
    setCopyError(null)
    try {
      await navigator.clipboard.writeText(summary.shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopyError('Could not copy automatically. Select and copy the link above.')
    }
  }

  async function handleClaimSubmit(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = claimInput.trim()
    if (!trimmed) {
      setClaimError('Enter a referral code.')
      return
    }

    setClaimBusy(true)
    setClaimError(null)
    setClaimSuccess(null)
    try {
      const response = await fetch('/api/v1/referrals/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: trimmed }),
      })
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string
            message?: string
            creditsGranted?: number
            alreadyClaimed?: boolean
            summary?: ReferralSummary
          }
        | null

      if (!response.ok) {
        setClaimError(payload?.message || 'Could not apply that referral code. Check the code and try again.')
        return
      }

      if (payload?.summary) {
        setSummary(payload.summary)
      }
      const credits = payload?.creditsGranted ?? summary.welcomeCredits
      setClaimSuccess(
        payload?.alreadyClaimed
          ? 'That referral code is already applied to your account.'
          : `${credits} bonus staging credits added to your account.`,
      )
      setClaimInput('')
      setClaimOpen(false)
      router.refresh()
    } catch {
      setClaimError('Could not reach the server. Check your connection and try again.')
    } finally {
      setClaimBusy(false)
    }
  }

  return (
    <section
      id="referrals"
      aria-labelledby="referral-card-title"
      className="mt-6 rounded-2xl border border-gray-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="referral-card-title" className="text-base font-semibold tracking-tight text-ink">
          Give {summary.welcomeCredits} staging credits, get {summary.rewardCredits}
        </h2>
        <span className="font-mono text-xs font-semibold tracking-wider text-brand-700">
          {summary.code}
        </span>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-gray-600">
        Invite another agent with your link. They receive {summary.welcomeCredits} bonus staging credits on sign-up, and you earn {summary.rewardCredits} credits when they finish their first inspection or virtual staging.
      </p>

      <div className="mt-4 rounded-xl border border-gray-200 bg-[#f5f5f7] px-3.5 py-2.5">
        <p className="text-xs font-medium text-gray-600">Your referral link</p>
        <p className="mt-0.5 break-all font-mono text-xs text-ink select-all">
          {summary.shareUrl}
        </p>
      </div>

      <div className="action-group mt-4">
        <WhatsAppShareButton
          href={whatsappHref}
          label="Share on WhatsApp"
          className="action-primary sm:flex-1"
        />
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="action-secondary w-full sm:w-auto"
        >
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>

      {copyError && (
        <p className="mt-2 text-xs text-red-700" role="alert">
          {copyError}
        </p>
      )}

      <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-gray-100 pt-4">
        <div>
          <dt className="text-xs text-gray-500">Earned credits</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">
            {summary.totalEarnedCredits}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Rewarded</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">
            {summary.rewardedCount}
            <span className="text-xs font-normal text-gray-500"> / {summary.maxRewarded}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Pending</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">
            {summary.pendingCount}
          </dd>
        </div>
      </dl>

      {claimSuccess && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
        >
          {claimSuccess}
        </div>
      )}

      {summary.claimedCode && !claimSuccess && (
        <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">
          Referral code <span className="font-mono font-semibold text-gray-700">{summary.claimedCode}</span> applied to your account.
        </p>
      )}

      {summary.canClaim && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          {!claimOpen ? (
            <button
              type="button"
              onClick={() => {
                setClaimOpen(true)
                setClaimError(null)
              }}
              className="text-link inline-flex min-h-11 items-center text-sm font-medium"
            >
              Have a referral code?
            </button>
          ) : (
            <form onSubmit={(e) => void handleClaimSubmit(e)} className="space-y-3 pt-1">
              <div>
                <label htmlFor="referral-claim-input" className="block text-sm font-medium text-gray-700">
                  Referral code
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="referral-claim-input"
                    type="text"
                    value={claimInput}
                    onChange={(e) => {
                      setClaimInput(e.target.value.toUpperCase())
                      if (claimError) setClaimError(null)
                    }}
                    placeholder="KVL7X9M2"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={16}
                    disabled={claimBusy}
                    className="field font-mono uppercase tracking-wider sm:flex-1"
                  />
                  <button
                    type="submit"
                    disabled={claimBusy || !claimInput.trim()}
                    className="action-secondary w-full shrink-0 sm:w-auto"
                  >
                    {claimBusy ? 'Applying...' : 'Apply code'}
                  </button>
                </div>
              </div>
              {claimError && (
                <p className="text-sm text-red-700" role="alert">
                  {claimError}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setClaimOpen(false)
                  setClaimError(null)
                }}
                className="text-xs font-medium text-gray-500 underline underline-offset-4 hover:text-gray-700"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
