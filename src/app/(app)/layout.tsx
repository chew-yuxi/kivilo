import Link from 'next/link'
import { KiviloMark } from '@/components/kivilo-mark'
import { MainNavigation } from '@/components/main-navigation'
import { UploadQueueProvider, QueueStatus } from '@/components/upload-queue'
import { ServiceWorker } from '@/components/service-worker'
import { ErrorReporter } from '@/components/error-reporter'
import { ProductEventReporter } from '@/components/product-event-reporter'
import { isAdmin } from '@/lib/admin'
import { SignOut } from '@/components/sign-out'
import { requireAgent } from '@/lib/auth'
import { LocaleProvider } from '@/components/locale'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

/// Everything an inspector sees. Shared reports live outside this group and get none
/// of it, so a landlord following a link never meets the upload queue or an install
/// prompt for an app they have no reason to install.
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const agent = await requireAgent()
  const locale = await requestLocale(agent)
  const w = messages(locale).pwa

  return (
    <LocaleProvider locale={locale}>
    <UploadQueueProvider>
      <ErrorReporter owner={agent.id} />
      <ProductEventReporter owner={agent.id} />
      <div lang={locale} className="app-shell flex min-h-full flex-col bg-white text-ink">
        <header className="border-b border-black/[0.06] bg-white">
          <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
            <Link href="/properties" className="flex min-h-11 items-center gap-2.5">
              <KiviloMark size={26} />
              <span className="text-[15px] font-bold tracking-tight">Kivilo</span>
            </Link>
            <span className="hidden text-sm text-gray-400 sm:inline">{w.checkInCheckOut}</span>
            <div className="ml-auto flex items-center gap-3">
              <QueueStatus />
              <Link href="/inspections" className="hidden min-h-11 items-center text-xs font-medium text-[#52525b] transition-colors hover:text-ink sm:inline-flex">
                {w.myWork}
              </Link>
              <Link href="/team" className="inline-flex min-h-11 items-center text-xs font-medium text-[#52525b] transition-colors hover:text-ink">
                {w.team}
              </Link>
              {isAdmin(agent.email) && <Link href="/admin" className="text-link inline-flex min-h-11 items-center text-xs">{w.admin}</Link>}
              <ServiceWorker />
              <Link href="/account" className="action-secondary px-3 text-xs">
                {w.account}
              </Link>
              {/* A phone header has room for the way home, Teams and Account; signing out,
                  done rarely, is on the Account page. */}
              <div className="hidden sm:block">
                <SignOut email={agent.email} />
              </div>
            </div>
          </div>
        </header>
        <MainNavigation label={w.workspaceNav} properties={w.properties} repairs={w.repairs} studio={w.studio} />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">{children}</main>
      </div>
    </UploadQueueProvider>
    </LocaleProvider>
  )
}
