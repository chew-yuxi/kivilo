import Link from 'next/link'
import { listAdminSupportCases } from '@/lib/support'
import { AdminSupportDesk } from '@/components/admin-support-desk'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Support Inbox | Admin', robots: { index: false, follow: false } }

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>
}) {
  const [inbox, query] = await Promise.all([listAdminSupportCases(), searchParams])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Support Inbox</h1>
          <p className="mt-1 text-sm text-gray-500">
            {inbox.waitingCount} escalated {inbox.waitingCount === 1 ? 'case' : 'cases'} awaiting staff reply
          </p>
        </div>
        <nav className="flex gap-2 text-xs font-semibold">
          <Link href="/admin" className="rounded-full bg-[#f5f5f7] px-3.5 py-1.5 text-gray-700 hover:bg-gray-200">
            Overview &amp; AI Review
          </Link>
          <Link href="/admin/support" className="rounded-full bg-ink px-3.5 py-1.5 text-white">
            Support Inbox ({inbox.waitingCount})
          </Link>
        </nav>
      </div>

      <AdminSupportDesk
        initialCases={inbox.cases}
        initialWaitingCount={inbox.waitingCount}
        initialSelectedId={query.case}
      />
    </div>
  )
}
