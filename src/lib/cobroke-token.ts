import { createCipheriv, createDecipheriv, createHash, createHmac } from 'node:crypto'

const IV_BYTES = 12
const TAG_BYTES = 16

function resolveCobrokeKey(): Buffer {
  const raw =
    process.env.COBROKE_LINK_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SEND_EMAIL_HOOK_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    (process.env.NODE_ENV === 'production' ? '' : 'kivilo-dev-cobroke-secret')
  if (!raw) {
    throw new Error('COBROKE_LINK_SECRET or server secret is required in production')
  }
  return createHash('sha256').update(`kivilo:cobroke:v1:${raw}`).digest()
}

/// Produces a stable, opaque, authenticated token for an unbranded co-broke link.
/// Neither the listing slug nor the internal id can be read from the token.
export function createCobrokeToken(listingId: string): string {
  const key = resolveCobrokeKey()
  const iv = createHmac('sha256', key)
    .update(`kivilo:cobroke:iv:${listingId}`)
    .digest()
    .subarray(0, IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(listingId, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString('base64url')
}

/// Decodes and authenticates an opaque co-broke token back to its listing id,
/// returning null on malformed or tampered tokens.
export function decodeCobrokeToken(token: string): string | null {
  if (!token || token.length < 36 || token.length > 256) return null
  try {
    const buf = Buffer.from(token, 'base64url')
    if (buf.length <= IV_BYTES + TAG_BYTES) return null
    const iv = buf.subarray(0, IV_BYTES)
    const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES)
    const ciphertext = buf.subarray(IV_BYTES + TAG_BYTES)
    const key = resolveCobrokeKey()
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
    return plaintext.trim() || null
  } catch {
    return null
  }
}
