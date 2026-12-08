/// The browser half of error tracking (the server half is `src/lib/errors.ts`). A report
/// is written to localStorage the moment it is made and leaves only once the server has
/// confirmed it: errors cluster where the signal is worst, and the report sent into a
/// dead connection is the one we most needed.

const STORAGE_KEY = 'kivilo:error-reports'
/// Enough to see what went wrong without letting a phone that is offline for a week
/// hoard every error it saw.
const MAX_PENDING = 20

type Context = 'boundary' | 'window' | 'rejection'

type PendingReport = {
  id: string
  context: Context
  name: string
  message: string
  stack: string | null
  path: string
  release: string | null
  occurredAt: string
}

/// One report per message per page load, so a render loop is one report, not thousands.
const reported = new Set<string>()
let currentOwner: string | null = null

export function setErrorReporterOwner(owner: string | null) {
  currentOwner = owner
  reported.clear()
}

function storageKey(owner: string | null = currentOwner) {
  return owner ? `${STORAGE_KEY}:${owner}` : STORAGE_KEY
}

function sanitizeText(text: string) {
  return text
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, ':jwt')
    .replace(/(https?:\/\/[^\s?#]+)\?[^\s#]+/gi, '$1')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ':email')
}

function pending(owner: string | null = currentOwner): PendingReport[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(owner)) ?? '[]')
    return Array.isArray(parsed) ? (parsed as PendingReport[]) : []
  } catch {
    return []
  }
}

function writePending(reports: PendingReport[], owner: string | null = currentOwner) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(storageKey(owner), JSON.stringify(reports))
  } catch {
    // Restricted or full storage cannot break the UI boundary.
  }
}

export function reportError(error: unknown, context: Context) {
  // A digest means the server threw it, and `onRequestError` has already recorded it
  // with the real message. The browser only holds a redacted copy. Next's redirect and
  // not-found signals carry one too, and are not errors at all.
  if (typeof error === 'object' && error !== null && 'digest' in error) return

  const { name, message, stack } = error instanceof Error
    ? error
    : { name: 'NonError', message: String(error), stack: undefined }
  const cleanName = name.replace(/[\r\n]+/g, ' ').trim().slice(0, 200) || 'Error'
  const cleanMessage = sanitizeText(message).slice(0, 2000)
  const key = `${cleanName}: ${cleanMessage}`
  if (reported.has(key)) return
  reported.add(key)

  const path = typeof location !== 'undefined' ? location.pathname.slice(0, 500) : '/'
  const owner = currentOwner
  const report: PendingReport = {
    id: crypto.randomUUID(),
    context,
    name: cleanName,
    message: cleanMessage,
    stack: stack ? sanitizeText(stack).slice(0, 8000) : null,
    path,
    release: process.env.NEXT_PUBLIC_BUILD_ID ?? null,
    occurredAt: new Date().toISOString(),
  }
  writePending([...pending(owner), report].slice(-MAX_PENDING), owner)
  void flushErrorReports(owner)
}

export async function flushErrorReports(owner: string | null = currentOwner) {
  const reports = pending(owner)
  if (reports.length === 0) return

  let response: Response
  try {
    response = await fetch('/api/v1/errors', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(owner ? { 'x-kivilo-owner': owner } : {}),
      },
      body: JSON.stringify({ errors: reports }),
    })
  } catch {
    // Offline. Nothing is lost: the reports stay in storage and go with the next flush,
    // on the next page load or the moment the connection comes back.
    return
  }
  // A 400 will never be accepted, so it is dropped rather than retried forever. Any other
  // failure keeps the reports for next time.
  if (!response.ok && response.status !== 400) return
  const sent = new Set(reports.map((report) => report.id))
  writePending(pending(owner).filter((report) => !sent.has(report.id)), owner)
}
