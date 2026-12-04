'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { messages, type Locale } from '@/lib/i18n'
import { useLocale } from '@/components/locale'

function mapAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('once every') ||
    lower.includes('security purposes') ||
    lower.includes('over_email_send_rate_limit')
  ) {
    return 'Too many code requests. Wait a minute before trying again.'
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Enter a valid email address.'
  }
  if (lower.includes('fetch') || lower.includes('network') || lower.includes('timeout')) {
    return 'Could not reach the sign-in service. Check your connection and try again.'
  }
  return 'Could not send a sign-in code right now. Please try again.'
}

/// A six digit code rather than a magic link. A link opens the phone's default browser,
/// which for an installed PWA means the agent lands in Safari instead of the app they
/// were just using, with no session in the app itself. A code keeps them where they are.
export function LoginForm({ locale }: { locale?: Locale }) {
  const contextLocale = useLocale()
  const words = messages(locale ?? contextLocale).web.login
  const params = useSearchParams()
  const next = params.get('next') || '/inspections'

  const [stage, setStage] = useState<'email' | 'code'>('email')
  // A signing link carries the address it was sent to, so the landlord or tenant only
  // has to ask for the code. Still just a suggestion: they can type any address, and
  // the code is what proves it.
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function requestOtp(isResend: boolean) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string; code?: string } | null
        if (response.status === 429 || body?.code === 'rate_limited') {
          setError('Too many code requests. Wait a minute before trying again.')
        } else {
          setError(mapAuthError(body?.error ?? ''))
        }
        return
      }
      setStage('code')
      setCooldown(60)
      if (isResend) setNotice('A new code has been sent to your email.')
    } catch {
      setError('Could not reach the sign-in service. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function sendCode(event: React.FormEvent) {
    event.preventDefault()
    await requestOtp(false)
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    let redirected = false
    try {
      const response = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: code.trim(), entryPoint: 'WEB' }),
      })
      if (!response.ok) {
        setError(words.wrongCode)
        return
      }

      // Deliberately stay busy, and leave with a full page load rather than the router.
      // The landing page's links prefetch /inspections while the visitor is signed out,
      // and the client router keeps what came back: the proxy's redirect to /login. A
      // router navigation after sign-in replayed that redirect, so the agent landed back
      // here with the button stuck on "Working…" and /inspections was never requested. A
      // full load discards everything the router cached under the old session. It also
      // tears this page down, so there is nothing to reset, and the button keeps saying
      // "Working…" through the seconds a first sign-in's server render can take.
      //
      // `next` comes from the URL, so anyone can link here with their own. A full load
      // would follow it off site, so it must resolve to this origin. A prefix check is not
      // enough: browsers read `/\evil.com` as `//evil.com`.
      const target = new URL(next, window.location.href)
      redirected = true
      window.location.replace(
        target.origin === window.location.origin ? target.href : '/inspections',
      )
    } catch {
      setError('Could not verify that code right now. Check your connection and try again.')
    } finally {
      if (!redirected) setBusy(false)
    }
  }

  return (
    <form onSubmit={stage === 'email' ? sendCode : verify} className="mt-4 space-y-5" aria-busy={busy}>
      <p className="mb-8 text-lg leading-relaxed text-gray-600">
        {stage !== 'email'
          ? words.checkInbox
          : next.startsWith('/cdd/')
            ? words.identityIntro
            : words.intro}
      </p>
      <label className="block text-lg font-medium text-gray-700">
        {words.email}
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          disabled={stage === 'code'}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-2 min-h-14 w-full min-w-0 rounded-xl border-0 bg-white px-4 py-3 text-lg font-normal text-ink focus:ring-2 focus:ring-brand-600/20 disabled:bg-gray-100 disabled:text-gray-600"
        />
      </label>

      {stage === 'code' && (
        <p className="text-lg leading-relaxed break-words text-gray-600" role="status">
          {words.sentTo(email)}
        </p>
      )}

      {stage === 'code' && (
        <label className="block text-lg font-medium text-gray-700">
          {words.code}
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="mt-2 min-h-14 w-full min-w-0 rounded-xl border-0 bg-white px-4 py-3 font-mono text-2xl font-normal tracking-widest text-ink focus:ring-2 focus:ring-brand-600/20"
          />
        </label>
      )}

      {error && <p className="text-lg leading-relaxed text-red-700" role="alert">{error}</p>}
      {notice && <p className="text-sm leading-relaxed text-emerald-800" role="status">{notice}</p>}

      {stage === 'email' && <p className="text-lg leading-relaxed text-gray-600">{words.passwordless}</p>}
      {stage === 'email' && (
        <p className="text-sm leading-relaxed text-gray-500">
          {words.consentStart}
          <Link href="/terms" className="underline">{words.terms}</Link>{words.consentAnd}
          <Link href="/privacy" className="underline">{words.privacy}</Link>{words.consentEnd}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="action-primary"
      >
        {busy ? words.working : stage === 'email' ? words.emailCode : words.signIn}
      </button>

      {stage === 'code' && (
        <div className="space-y-3">
          <button
            type="button"
            disabled={busy || cooldown > 0}
            onClick={() => void requestOtp(true)}
            className="action-secondary w-full"
          >
            {cooldown > 0 ? `Resend code (${cooldown}s)` : 'Resend code'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setStage('email')
              setCode('')
              setCooldown(0)
              setError(null)
              setNotice(null)
            }}
            className="action-secondary w-full"
          >
            {words.differentEmail}
          </button>
        </div>
      )}
    </form>
  )
}
