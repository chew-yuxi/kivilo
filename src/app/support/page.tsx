import Link from 'next/link'
import type { Metadata } from 'next'
import { currentStakeholder } from '@/lib/auth'
import { KIVILO_GUIDES, KIVILO_SUPPORT_PLAYBOOK } from '@/lib/guides-catalog'
import { getCustomerSupportOverview } from '@/lib/support'
import { SupportChatClient } from '@/components/support-chat-client'
import { SupportGuidesClient } from '@/components/support-guides-client'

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
        <Link href="/" className="text-sm font-medium text-brand-600 hover:underline">
          ← Kivilo
        </Link>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-gray-900">
          Support &amp; Feature Guides
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Kivilo is provided by NotTooSweetLabs Pte. Ltd. in Singapore. Explore step-by-step feature guides below, chat with support when signed in, or email{' '}
          <a className="text-brand-600 underline" href="mailto:support@kivilo.app">
            support@kivilo.app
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
          <h2 className="text-lg font-semibold text-gray-900">Need help with a handover, staging, or account?</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600">
            Email us directly without signing in, browse the feature guides below, or sign in to chat live with our Singapore support team.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href="mailto:support@kivilo.app?subject=Kivilo%20support"
              className="action-primary sm:w-auto"
            >
              Email support@kivilo.app
            </a>
            <Link href="/login" className="action-secondary sm:w-auto">
              Sign in for live chat
            </Link>
          </div>
        </div>
      )}

      <SupportGuidesClient guides={KIVILO_GUIDES} faqs={KIVILO_SUPPORT_PLAYBOOK} />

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
