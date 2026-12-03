import { Suspense } from 'react'
import type { Metadata } from 'next'
import { KiviloMark } from '@/components/kivilo-mark'
import { LoginForm } from '@/components/login-form'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export async function generateMetadata(): Promise<Metadata> {
  return { title: messages(await requestLocale()).web.login.welcome }
}

/// In the browser's language. Not the language stored for the `email` a signing link
/// carries: that would tell anyone probing this page which addresses have an account.
export default async function LoginPage() {
  const locale = await requestLocale()
  return (
    <main lang={locale} className="flex min-h-dvh items-center justify-center bg-white px-5 py-10 sm:py-16" aria-labelledby="welcome-title">
      <div className="w-full max-w-lg rounded-3xl bg-[#f5f5f7] px-6 py-8 sm:p-10">
        <div className="flex items-center gap-3">
          <KiviloMark size={42} />
          <span className="text-3xl font-extrabold tracking-[-1.2px] text-ink">kivilo</span>
        </div>
        <h1 id="welcome-title" className="mt-9 text-[32px] leading-tight font-semibold tracking-tight text-ink sm:text-4xl">{messages(locale).web.login.welcome}</h1>
        <Suspense>
          <LoginForm locale={locale} />
        </Suspense>
      </div>
    </main>
  )
}
