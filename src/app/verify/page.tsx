import type { Metadata } from 'next'
import Link from 'next/link'
import { KiviloMark } from '@/components/kivilo-mark'
import { VerifyReport } from '@/components/verify-report'
import { SAMPLE_REPORT_URL } from '@/lib/report-verify'

export const metadata: Metadata = {
  title: 'Verify a report PDF | Kivilo',
  description:
    'Check whether a property condition report PDF is an unaltered copy issued by Kivilo. The file is hashed locally on your device; only its SHA-256 fingerprint is checked.',
  alternates: { canonical: '/verify' },
  robots: { index: true, follow: true },
}

export default function VerifyPage() {
  return (
    <div className="min-h-screen bg-[#f7f5fa] text-[#141118]">
      <header className="border-b border-black/[0.07] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-4">
          <a
            href="https://kivilo.app"
            className="inline-flex min-h-11 items-center gap-2.5 text-[22px] font-bold tracking-tight text-[#141118] hover:opacity-80"
            aria-label="Kivilo home"
          >
            <KiviloMark size={28} className="shrink-0" />
            <span>kivilo</span>
          </a>

          <nav className="flex items-center gap-2 text-sm font-medium sm:gap-4" aria-label="Verification links">
            <a
              href={SAMPLE_REPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center px-2 text-zinc-700 transition-colors hover:text-[#141118]"
            >
              Sample PDF
            </a>
            <a
              href="https://kivilo.app"
              className="inline-flex min-h-11 items-center rounded-full border border-black/10 bg-white px-4 text-[#141118] transition-colors hover:bg-zinc-50"
            >
              kivilo.app
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12 sm:py-16">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#be185d]">
            Independent PDF verification
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#141118] sm:text-4xl">
            Verify any Kivilo report PDF.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-zinc-600">
            Drop a signed condition report PDF below to confirm it was issued by Kivilo and has not
            changed by a single byte. Your browser computes the SHA-256 fingerprint locally, so the
            PDF itself never leaves your device.
          </p>
        </div>

        <VerifyReport />

        <section
          aria-labelledby="how-verify-works"
          className="mt-10 grid gap-4 sm:grid-cols-3"
        >
          <h2 id="how-verify-works" className="sr-only">
            How verification works
          </h2>
          <div className="rounded-2xl border border-black/[0.07] bg-white p-5">
            <p className="font-mono text-xs font-semibold text-zinc-600">01</p>
            <h3 className="mt-2 text-sm font-semibold text-[#141118]">Hashed on your device</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Web Crypto computes the 64-character SHA-256 digest in your browser. Zero bytes of the
              PDF are uploaded.
            </p>
          </div>
          <div className="rounded-2xl border border-black/[0.07] bg-white p-5">
            <p className="font-mono text-xs font-semibold text-zinc-600">02</p>
            <h3 className="mt-2 text-sm font-semibold text-[#141118]">Exact byte match</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Changing one letter, date, or photo alters the digest completely and fails the check
              immediately.
            </p>
          </div>
          <div className="rounded-2xl border border-black/[0.07] bg-white p-5">
            <p className="font-mono text-xs font-semibold text-zinc-600">03</p>
            <h3 className="mt-2 text-sm font-semibold text-[#141118]">Signature fingerprints</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
              Compare each party&apos;s content fingerprint below against the code printed beside
              their signature on the last page.
            </p>
          </div>
        </section>

        <section className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#141118]">
              Need tamper-proof handover reports for your next tenancy?
            </h2>
            <p className="mt-1 text-sm text-zinc-600">
              Issue SHA-256 verified check-in and check-out PDFs in minutes on iPhone, Android, or web.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-[#db2777] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#be185d]"
          >
            Start free
          </Link>
        </section>
      </main>
    </div>
  )
}
