import {
  processStagingJobs,
  scheduleStagingJobDrain,
} from '@/lib/marketing-staging-jobs'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const summary = await processStagingJobs({ chainOnRemaining: true })
  return Response.json(summary)
}

export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const batchId = new URL(request.url).searchParams.get('batchId')?.trim() || undefined
  scheduleStagingJobDrain(batchId)
  return Response.json({ queued: true }, { status: 202 })
}
