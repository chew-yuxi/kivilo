import Link from 'next/link'
import { requireAgent } from '@/lib/auth'
import { agencyList } from '@/lib/agency'
import { getBranding } from '@/lib/branding'
import { ProfileBrandingEditor } from '@/components/profile-branding-editor'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Profile & report branding' }

export default async function AccountProfilePage() {
  const agent = await requireAgent()
  const [branding, { agencies }] = await Promise.all([
    getBranding(agent.id),
    agencyList(agent.id),
  ])

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/account" className="text-link inline-flex min-h-11 items-center text-sm">
          Account
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Profile &amp; report branding
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Update how your name, contact details, agency, and logo appear on handover reports and marketing listings.
        </p>
      </div>

      <ProfileBrandingEditor
        initialProfile={{
          name: agent.name,
          email: agent.email,
          phone: agent.phone,
          country: agent.country,
        }}
        initialBranding={branding}
        teams={agencies.map((agency) => ({
          id: agency.id,
          name: agency.name,
          role: agency.role,
        }))}
      />
    </div>
  )
}
