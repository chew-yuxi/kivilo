import { createHash, timingSafeEqual } from 'node:crypto'

function sha256(value: string) {
  return createHash('sha256').update(value).digest()
}

/// Constant-time check against `CRON_SECRET`. Fails closed when unset or empty.
export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return false
  const header = request.headers.get('authorization')?.trim() ?? ''
  if (!header) return false
  const expected = `Bearer ${secret}`
  return timingSafeEqual(sha256(header), sha256(expected))
}
