import {
  processStagingJobs,
  scheduleStagingJobDrain,
} from '@/lib/marketing-staging-jobs'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  return Boolean(secret && request.headers.get('authorization') === `Bearer ${secret}`)
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const summary = await processStagingJobs({ chainOnRemaining: true })
  return Response.json(summary)
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const batchId = new URL(request.url).searchParams.get('batchId')?.trim() || undefined
  scheduleStagingJobDrain(batchId)
  return Response.json({ queued: true }, { status: 202 })
}
