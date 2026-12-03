import Link from 'next/link'
import type { Metadata } from 'next'
import { currentStakeholder } from '@/lib/auth'
import { KIVILO_GUIDES } from '@/lib/guides-catalog'
import { getCustomerSupportOverview } from '@/lib/support'
import { SupportChatClient } from '@/components/support-chat-client'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Support & Guides | Kivilo',
  description:
    'Read Kivilo feature guides or chat with Kivilo Support for handovers, virtual staging, photo uploads, and account help.',
  alternates: { canonical: '/support' },
  robots: { index: true, follow: true },
}

export default async function SupportPage() {
  const stakeholder = await currentStakeholder()
  const support = stakeholder ? await getCustomerSupportOverview(stakeholder.id) : null

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-6 py-12 text-gray-800">
      <div>
        <Link href="/" className="text-sm text-brand-600 hover:underline">
          ← Kivilo
        </Link>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-gray-900">
          Support &amp; Feature Guides
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Kivilo is provided by NotTooSweetLabs Pte. Ltd. in Singapore. Explore step-by-step feature guides below, chat with support when signed in, or email{' '}
          <a className="text-brand-600 underline" href="mailto:hello@nottoosweetlabs.com">
            hello@nottoosweetlabs.com
          </a>
          .
        </p>
      </div>

      {support ? (
        <SupportChatClient
          initialAssistantEnabled={support.meta.assistantEnabled}
          initialCase={support.activeCase}
        />
      ) : (
        <div className="rounded-2xl border border-gray-200 bg-[#f5f5f7] p-5">
          <h2 className="text-sm font-semibold text-gray-900">Need live help with a deal or account?</h2>
          <p className="mt-1 text-xs text-gray-600">
            Sign in to chat directly with Kivilo AI and our Singapore support team, or open Support inside the Kivilo mobile app.
          </p>
          <div className="mt-3">
            <Link href="/login" className="action-primary inline-flex text-xs">
              Sign in to chat with support
            </Link>
          </div>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Kivilo Feature Guides</h2>
        <div className="space-y-2.5">
          {KIVILO_GUIDES.map((guide) => (
            <details
              key={guide.slug}
              className="group rounded-2xl border border-gray-200 bg-white px-5 py-4"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-gray-900">{guide.title}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{guide.summary}</p>
                </div>
                <span className="shrink-0 rounded-full bg-[#f5f5f7] px-2.5 py-0.5 text-[11px] font-medium text-gray-600">
                  {guide.readTime}
                </span>
              </summary>
              <ol className="mt-4 space-y-2 border-t border-gray-100 pt-3 text-sm text-gray-700">
                {guide.steps.map((step, idx) => (
                  <li key={idx} className="flex gap-2.5">
                    <span className="font-semibold text-brand-700">{idx + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              {guide.tips.length > 0 && (
                <div className="mt-3 rounded-xl bg-[#f5f5f7] p-3 text-xs text-gray-600">
                  {guide.tips.map((tip, idx) => (
                    <p key={idx}>Tip: {tip}</p>
                  ))}
                </div>
              )}
            </details>
          ))}
        </div>
      </section>

      <div className="border-t border-gray-100 pt-4 text-sm text-gray-600">
        <p className="leading-relaxed">
          If a capture has not uploaded, keep the app and its saved data on your phone.
          Include the inspection and room name in your message, but do not email private property photos or sign-in codes.
        </p>
        <p className="mt-4">
          <Link href="/delete-account" className="text-brand-600 underline">
            Request account deletion online
          </Link>{' '}
          or read our{' '}
          <Link href="/privacy" className="text-brand-600 underline">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </main>
  )
}
