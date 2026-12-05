import { authed } from '@/lib/api/route'
import {
  enqueueMarketingStagingBatch,
  scheduleStagingJobDrain,
} from '@/lib/marketing-staging-jobs'

export const maxDuration = 120

export const POST = authed<{ id: string }>(async (agent, { id }, request) => {
  const result = await enqueueMarketingStagingBatch(
    id,
    agent.id,
    await request.json(),
  )
  if (result.jobs.some((job) => job.status === 'QUEUED')) {
    scheduleStagingJobDrain(result.batchId)
  }
  return Response.json(result, { status: 202 })
})
