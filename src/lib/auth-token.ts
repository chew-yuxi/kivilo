/// Stateless HS256 JWT helpers using Web Crypto (`crypto.subtle`) so both
/// Next.js proxy and Node route handlers share the exact same verification logic.

export const ACCESS_COOKIE = 'kivilo_access'
export const REFRESH_COOKIE = 'kivilo_refresh'
export const ACCESS_TTL_SECONDS = 3600
export const REFRESH_TTL_SECONDS = 90 * 24 * 3600

export type AccessTokenPayload = {
  sub: string
  sid: string
  email: string
  iat: number
  exp: number
}

const DEV_FALLBACK_SECRET = 'kivilo-dev-auth-secret-not-for-production-use-0000'
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function authSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim()
  if (configured && configured.length >= 32) return configured
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET must be set to at least 32 characters in production')
  }
  return configured && configured.length > 0 ? configured : DEV_FALLBACK_SECRET
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/')
  const remainder = padded.length % 4
  const base64 = remainder === 0 ? padded : padded + '='.repeat(4 - remainder)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function signAccessToken(
  input: { sub: string; sid: string; email: string },
  ttlSeconds = ACCESS_TTL_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ token: string; expiresAt: number }> {
  const exp = nowSeconds + ttlSeconds
  const payload: AccessTokenPayload = {
    sub: input.sub,
    sid: input.sid,
    email: input.email,
    iat: nowSeconds,
    exp,
  }
  const headerB64 = toBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)))
  const signingInput = `${headerB64}.${payloadB64}`
  const key = await importHmacKey(authSecret())
  const signature = new Uint8Array(
    await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(signingInput)),
  )
  return {
    token: `${signingInput}.${toBase64Url(signature)}`,
    expiresAt: exp,
  }
}

export async function verifyAccessToken(
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<AccessTokenPayload | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, signatureB64] = parts
  if (!headerB64 || !payloadB64 || !signatureB64) return null

  try {
    const headerJson = JSON.parse(decoder.decode(fromBase64Url(headerB64))) as { alg?: string; typ?: string }
    if (headerJson.alg !== 'HS256') return null

    const key = await importHmacKey(authSecret())
    const sigBytes = fromBase64Url(signatureB64)
    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      Uint8Array.from(sigBytes).buffer,
      encoder.encode(`${headerB64}.${payloadB64}`),
    )
    if (!valid) return null

    const payload = JSON.parse(decoder.decode(fromBase64Url(payloadB64))) as Partial<AccessTokenPayload>
    if (
      typeof payload.sub !== 'string' || !payload.sub ||
      typeof payload.sid !== 'string' || !payload.sid ||
      typeof payload.email !== 'string' || !payload.email ||
      typeof payload.iat !== 'number' ||
      typeof payload.exp !== 'number'
    ) {
      return null
    }
    if (payload.exp <= nowSeconds) return null
    return payload as AccessTokenPayload
  } catch {
    return null
  }
}
