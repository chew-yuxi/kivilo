'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'next/navigation'
import { messages, type Locale } from '@/lib/i18n'
import { useLocale } from '@/components/locale'
import {
  normalizeReferralCode,
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE_SECONDS,
  REFERRAL_WELCOME_CREDITS,
} from '@/lib/referral-code'

function readReferralCookie(): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === REFERRAL_COOKIE) {
      try {
        return normalizeReferralCode(decodeURIComponent(rest.join('=')))
      } catch {
        return null
      }
    }
  }
  return null
}

function subscribeReferralCookie() {
  return () => {}
}

function writeReferralCookie(code: string) {
  if (typeof document === 'undefined') return
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${REFERRAL_COOKIE}=${encodeURIComponent(code)}; Path=/; Max-Age=${REFERRAL_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`
}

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
  const next = params.get('next') || '/properties'
  let nextPathname = '/properties'
  try {
    nextPathname = new URL(next, 'https://my.kivilo.app').pathname
  } catch {
    nextPathname = '/properties'
  }
  const isNonAgentFlow =
    nextPathname.startsWith('/sign/') ||
    nextPathname.startsWith('/cdd/') ||
    nextPathname.startsWith('/handover/') ||
    nextPathname.startsWith('/updates/')
  const urlRefCode = normalizeReferralCode(params.get('ref'))

  const [stage, setStage] = useState<'email' | 'code'>('email')
  const cookieRefCode = useSyncExternalStore(
    subscribeReferralCookie,
    readReferralCookie,
    () => null,
  )
  const referralCode = urlRefCode ?? cookieRefCode
  // A signing link carries the address it was sent to, so the landlord or tenant only
  // has to ask for the code. Still just a suggestion: they can type any address, and
  // the code is what proves it.
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [code, setCode] = useState('')
  const [codeFocused, setCodeFocused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const codeInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (urlRefCode) {
      writeReferralCookie(urlRefCode)
    }
  }, [urlRefCode])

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
      setCode('')
      setCooldown(60)
      if (isResend) {
        setNotice('A new code has been sent to your email.')
      }
      window.requestAnimationFrame(() => codeInputRef.current?.focus())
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
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          entryPoint: 'WEB',
          next,
          ...(referralCode && !isNonAgentFlow ? { referralCode } : {}),
        }),
      })
      if (!response.ok) {
        setError(words.wrongCode)
        return
      }

      // Deliberately stay busy, and leave with a full page load rather than the router.
      // The landing page's links prefetch /properties while the visitor is signed out,
      // and the client router keeps what came back: the proxy's redirect to /login. A
      // router navigation after sign-in replayed that redirect, so the agent landed back
      // here with the button stuck on "Working…" and /properties was never requested. A
      // full load discards everything the router cached under the old session. It also
      // tears this page down, so there is nothing to reset, and the button keeps saying
      // "Working…" through the seconds a first sign-in's server render can take.
      //
      // `next` comes from the URL, so anyone can link here with their own. A full load
      // would follow it off site, so it must resolve to this origin. A prefix check is not
      // enough: browsers read `/\evil.com` as `//evil.com`.
      let destination = '/properties'
      try {
        const target = new URL(next, window.location.href)
        if (target.origin === window.location.origin) {
          destination = target.href
        }
      } catch {
        destination = '/properties'
      }
      redirected = true
      window.location.replace(destination)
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
      {referralCode && !isNonAgentFlow && (
        <div
          role="status"
          className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-700"
        >
          Referral code <span className="font-mono font-semibold">{referralCode}</span> applied. Sign in as a new agent to receive {REFERRAL_WELCOME_CREDITS} bonus staging credits.
        </div>
      )}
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
          <div className="relative mt-3">
            <input
              ref={codeInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              value={code}
              onFocus={() => setCodeFocused(true)}
              onBlur={() => setCodeFocused(false)}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
                setCode(digits)
                if (error) setError(null)
              }}
              className="peer absolute inset-0 z-10 h-full w-full cursor-text border-0 bg-transparent text-[1px] tracking-[1em] text-transparent caret-transparent selection:bg-transparent selection:text-transparent focus:outline-none focus-visible:outline-none"
            />
            <div
              aria-hidden="true"
              className="grid grid-cols-6 gap-2.5 rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-brand-600/30 peer-focus-visible:ring-offset-4 sm:gap-3"
            >
              {Array.from({ length: 6 }, (_, index) => {
                const digit = code[index] ?? ''
                const isFilled = digit.length > 0
                const isActive =
                  codeFocused &&
                  (index === code.length || (code.length === 6 && index === 5))
                const showCaret = codeFocused && index === code.length
                const lineColor = error
                  ? isActive || isFilled
                    ? 'border-red-600'
                    : 'border-red-300'
                  : isActive
                    ? 'border-brand-600'
                    : isFilled
                      ? 'border-ink'
                      : 'border-gray-300'
                return (
                  <div
                    key={index}
                    className={`flex h-14 flex-col items-center justify-end border-b-2 pb-2 transition-colors ${lineColor}`}
                  >
                    <div className="flex h-7 items-center justify-center">
                      {isFilled ? (
                        <span className="font-mono text-[28px] leading-none font-semibold text-ink tabular-nums">
                          {digit}
                        </span>
                      ) : showCaret ? (
                        <span
                          className={`h-6 w-0.5 rounded-full ${error ? 'bg-red-600' : 'bg-brand-600'}`}
                        />
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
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
