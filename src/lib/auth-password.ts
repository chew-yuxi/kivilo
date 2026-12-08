import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 64

const HEX_DIGEST = new RegExp(`^[0-9a-f]{${KEY_LENGTH * 2}}$`, 'i')

/// Hashes an App Review or operator password with per-password random scrypt salt.
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(password, salt, KEY_LENGTH).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const [, salt, expectedHex] = parts
  if (!salt || !expectedHex || !HEX_DIGEST.test(expectedHex)) return false
  try {
    const expected = Buffer.from(expectedHex, 'hex')
    if (expected.length !== KEY_LENGTH) return false
    const actual = scryptSync(password, salt, KEY_LENGTH)
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
