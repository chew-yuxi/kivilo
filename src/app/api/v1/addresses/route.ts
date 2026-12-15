import { authed } from '@/lib/api/route'
import { searchAddresses } from '@/lib/address-lookup'
import { searchMalaysiaAddresses } from '@/lib/my-address-lookup'

export const dynamic = 'force-dynamic'

/// New check-in's address search: `?q=` a postal code, building or street; `?country=SG|MY`.
export const GET = authed(async (agent, _params, request) => {
  const { searchParams } = new URL(request.url)
  const query = searchParams.get('q') ?? ''
  const country = searchParams.get('country')?.toUpperCase()
  return country === 'MY'
    ? searchMalaysiaAddresses(agent.id, query)
    : searchAddresses(agent.id, query)
})
