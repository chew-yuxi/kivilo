'use client'

import { useState, type DragEvent } from 'react'
import {
  SAMPLE_REPORT_FILENAME,
  SAMPLE_REPORT_SHA256,
  SAMPLE_REPORT_URL,
  type ReportVerification,
} from '@/lib/report-verify'

type Result =
  | { state: 'idle' }
  | { state: 'checking'; name: string; detail: string }
  | { state: 'match'; name: string; sha256: string; report: ReportVerification; verifiedFromBytes: boolean }
  | { state: 'unknown'; name: string; sha256: string }
  | { state: 'failed'; name: string; message: string }

async function digestBuffer(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function VerifyReport() {
  const [result, setResult] = useState<Result>({ state: 'idle' })
  const [dragging, setDragging] = useState(false)

  const verifyDigest = async (sha256: string, name: string, verifiedFromBytes: boolean) => {
    const response = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sha256 }),
    })
    if (!response.ok) {
      setResult({
        state: 'failed',
        name,
        message: 'The verification service could not be reached right now. Try again in a moment.',
      })
      return
    }
    const body = (await response.json()) as
      | { match: true; report: ReportVerification }
      | { match: false }
    if (body.match) {
      setResult({
        state: 'match',
        name,
        sha256,
        report: body.report,
        verifiedFromBytes,
      })
    } else {
      setResult({ state: 'unknown', name, sha256 })
    }
  }

  const checkFile = async (file: File) => {
    setResult({
      state: 'checking',
      name: file.name,
      detail: 'Computing SHA-256 fingerprint locally on your device...',
    })
    try {
      const sha256 = await digestBuffer(await file.arrayBuffer())
      await verifyDigest(sha256, file.name, true)
    } catch {
      setResult({
        state: 'failed',
        name: file.name,
        message: 'Could not read or hash that file. Make sure it is a readable PDF and try again.',
      })
    }
  }

  const checkSamplePdf = async () => {
    setResult({
      state: 'checking',
      name: SAMPLE_REPORT_FILENAME,
      detail: 'Fetching Kivilo sample PDF and computing SHA-256 locally...',
    })
    let sha256 = SAMPLE_REPORT_SHA256
    let verifiedFromBytes = false
    try {
      const pdfResponse = await fetch(SAMPLE_REPORT_URL, { mode: 'cors' })
      if (pdfResponse.ok) {
        sha256 = await digestBuffer(await pdfResponse.arrayBuffer())
        verifiedFromBytes = true
      }
    } catch {
      // Fallback to checking the published sample PDF digest directly if cross-origin fetch is blocked.
    }
    try {
      await verifyDigest(sha256, SAMPLE_REPORT_FILENAME, verifiedFromBytes)
    } catch {
      setResult({
        state: 'failed',
        name: SAMPLE_REPORT_FILENAME,
        message: 'Could not check the sample PDF right now. Try again in a moment.',
      })
    }
  }

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void checkFile(file)
  }

  const isBusy = result.state === 'checking'

  return (
    <section
      aria-label="Report verification console"
      className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-[#111114] text-zinc-100 shadow-2xl shadow-black/15"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#16161b] px-5 py-3.5 text-xs font-mono text-zinc-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold tracking-wider text-zinc-200">SHA-256 VERIFIER</span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />
          <span>WEB CRYPTO LOCAL HASH</span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />
          <span className="tabular-nums">0 BYTES UPLOADED</span>
        </div>
        <button
          type="button"
          onClick={() => void checkSamplePdf()}
          disabled={isBusy}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-pink-400/40 bg-[#db2777] px-4 py-2 font-sans text-xs font-semibold text-white transition-colors hover:bg-[#be185d] disabled:cursor-not-allowed disabled:opacity-60"
        >
          Test with Kivilo sample PDF
        </button>
      </div>

      <div className="space-y-6 p-5 sm:p-7">
        <label
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? 'border-[#f472b6] bg-[#1e1621]'
              : 'border-white/20 bg-[#17171c] hover:border-[#db2777]'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            width="28"
            height="28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="text-zinc-300"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <path d="M14 2v6h6" />
            <path d="m9 15 2 2 4-4" />
          </svg>
          <span className="mt-3 text-base font-medium text-white">
            Drop a Kivilo report PDF here, or choose a file
          </span>
          <span className="mt-1.5 text-sm text-zinc-400">
            Accepts any signed check-in or check-out PDF issued by Kivilo.
          </span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void checkFile(file)
              event.target.value = ''
            }}
          />
        </label>

        <div className="rounded-xl border border-white/10 bg-[#17171c] p-5 sm:p-6">
          {result.state === 'idle' && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-zinc-400">
                  Ready for check
                </p>
                <p className="mt-1 text-sm text-zinc-300">
                  Select a PDF from your device, or click &ldquo;Test with Kivilo sample PDF&rdquo;
                  above to run an instant verification.
                </p>
              </div>
              <a
                href={SAMPLE_REPORT_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-pink-300 underline underline-offset-4 hover:text-pink-200"
              >
                Download sample PDF
              </a>
            </div>
          )}

          {result.state === 'checking' && (
            <div role="status" className="space-y-1.5">
              <p className="font-mono text-xs uppercase tracking-wider text-zinc-400">
                Checking {result.name}
              </p>
              <p className="text-sm text-zinc-200">{result.detail}</p>
            </div>
          )}

          {result.state === 'failed' && (
            <div role="status" className="rounded-lg border border-red-500/35 bg-red-950/30 p-4">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-red-300">
                Verification error
              </p>
              <p className="mt-1.5 text-sm text-red-100">
                {result.name}: {result.message}
              </p>
            </div>
          )}

          {result.state === 'unknown' && (
            <div role="status" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-full border border-red-400/40 bg-red-500/15 px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-red-200">
                  No match found
                </span>
                <span className="font-mono text-xs text-zinc-400">{result.name}</span>
              </div>

              <div className="rounded-lg border border-red-500/30 bg-red-950/25 p-4">
                <p className="font-semibold text-red-100">Not a report Kivilo issued</p>
                <p className="mt-1.5 text-sm leading-relaxed text-red-200/90">
                  This file does not match any report PDF issued by Kivilo. Either it did not come
                  from Kivilo, or at least one byte was changed after it was issued. Ask the agent
                  to send a fresh copy from Kivilo.
                </p>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  Computed SHA-256 fingerprint
                </p>
                <p className="mt-1.5 rounded-lg border border-white/10 bg-[#111114] px-3.5 py-2.5 font-mono text-xs tabular-nums text-zinc-300 break-all">
                  {result.sha256}
                </p>
              </div>
            </div>
          )}

          {result.state === 'match' && (
            <div role="status" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-emerald-200">
                    <svg
                      viewBox="0 0 24 24"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                    {result.report.isSample ? 'Verified sample report' : 'Genuine and unaltered'}
                  </span>
                  {result.report.isSample && (
                    <span className="inline-flex items-center rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-amber-200">
                      Sample PDF
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs text-zinc-400">{result.name}</span>
              </div>

              {result.report.isSample && result.report.sampleNote && (
                <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                  {result.report.sampleNote}
                </div>
              )}

              {result.report.newerCopyIssuedAt && (
                <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                  A newer copy was issued on {result.report.newerCopyIssuedAt}, after something was
                  added to the report. This copy is genuine, but not the latest.
                </div>
              )}

              <dl className="grid gap-4 rounded-xl border border-white/10 bg-[#111114] p-4 sm:grid-cols-3">
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                    Property
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-white">{result.report.property}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                    Report type
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-white">{result.report.kind}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                    Issued
                  </dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums text-white">
                    {result.report.issuedAt}
                  </dd>
                </div>
              </dl>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                    SHA-256 PDF fingerprint
                  </p>
                  <span
                    className={`font-mono text-[11px] ${
                      result.verifiedFromBytes ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {result.verifiedFromBytes ? 'Hashed locally in browser' : 'Published sample hash'}
                  </span>
                </div>
                <p className="mt-1.5 rounded-lg border border-emerald-500/25 bg-[#111114] px-3.5 py-2.5 font-mono text-xs tabular-nums text-emerald-200 break-all">
                  {result.sha256}
                </p>
                {!result.verifiedFromBytes && (
                  <p className="mt-2 text-xs text-amber-200/90">
                    Live sample file could not be fetched; verified against the published sample
                    digest.
                  </p>
                )}
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  Recorded signatures
                </p>
                <ul className="mt-2 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#111114]">
                  {result.report.signatures.map((signature) => (
                    <li
                      key={`${signature.role}-${signature.name}-${signature.signedAt}`}
                      className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          {signature.name}{' '}
                          <span className="font-normal text-zinc-400">({signature.role})</span>
                        </p>
                        <p className="text-xs tabular-nums text-zinc-400">
                          Signed {signature.signedAt}
                        </p>
                      </div>
                      {signature.fingerprint && (
                        <div className="sm:text-right">
                          <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-300">
                            Content fingerprint
                          </span>
                          <span className="font-mono text-xs tabular-nums text-zinc-200">
                            {signature.fingerprint}
                          </span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {result.report.signatures.some((signature) => signature.fingerprint) && (
                  <p className="mt-2.5 text-xs text-zinc-400">
                    Each content fingerprint should match the code printed beside that signature on
                    the Agreement page of the PDF.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
