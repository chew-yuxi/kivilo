import Link from 'next/link'
import { requireAgent } from '@/lib/auth'
import { db } from '@/lib/db'
import { NewPropertyForm } from '@/components/new-property-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'New property' }

export default async function NewPropertyPage() {
  const agent = await requireAgent()
  const memberships = await db.agencyMembership.findMany({
    where: { stakeholderId: agent.id, status: 'ACTIVE' },
    include: { agency: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' },
  })
  const agencies = memberships.map((m) => m.agency)

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <Link href="/properties" className="text-link inline-flex min-h-11 items-center text-sm">
          Back to Properties
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">New property</h1>
        <p className="mt-1 text-sm text-gray-500">
          Add the address once. Stage marketing photos, upload floor plans, blast a trackable listing or start a check-in whenever ready.
        </p>
      </div>

      <NewPropertyForm
        defaultCountry={agent.country === 'MY' ? 'MY' : 'SG'}
        agencies={agencies}
      />
    </div>
  )
}
