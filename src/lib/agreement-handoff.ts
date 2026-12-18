export type AgreementHandoffExtracted = {
  tenantName: string | null
  tenantEmail: string | null
  startDate: string | null
  endDate: string | null
  monthlyRent: string | null
  deposit: string | null
  minorRepairCap: string | null
  currency: string | null
  airconServicing: string | null
}

export type AgreementHandoffFlag = {
  title: string
  detail: string
  clauseRef?: string | null
  severity?: string | null
}

export type AgreementHandoffRecord = {
  extracted: AgreementHandoffExtracted
  flags: AgreementHandoffFlag[]
  disclaimer: string
  isRenewal?: boolean
  hadScannedFile?: boolean
  savedAt: number
}

export type AgreementHandoffInput = {
  extracted: AgreementHandoffExtracted
  flags: AgreementHandoffFlag[]
  disclaimer: string
  isRenewal?: boolean
  hadScannedFile?: boolean
}

const STORAGE_KEY_PREFIX = 'kivilo:ta-handoff:'
const HANDOFF_TTL_MS = 15 * 60 * 1000

function storageKey(propertyId: string): string {
  return `${STORAGE_KEY_PREFIX}${propertyId}`
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function optionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parseExtracted(raw: unknown): AgreementHandoffExtracted | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  return {
    tenantName: optionalString(obj.tenantName),
    tenantEmail: optionalString(obj.tenantEmail),
    startDate: optionalString(obj.startDate),
    endDate: optionalString(obj.endDate),
    monthlyRent: optionalString(obj.monthlyRent),
    deposit: optionalString(obj.deposit),
    minorRepairCap: optionalString(obj.minorRepairCap),
    currency: optionalString(obj.currency),
    airconServicing: optionalString(obj.airconServicing),
  }
}

function parseFlags(raw: unknown): AgreementHandoffFlag[] | null {
  if (!Array.isArray(raw)) return null
  const result: AgreementHandoffFlag[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null
    const obj = item as Record<string, unknown>
    const title = optionalString(obj.title)
    const detail = optionalString(obj.detail)
    if (!title || !detail) continue
    result.push({
      title,
      detail,
      clauseRef: optionalString(obj.clauseRef),
      severity: optionalString(obj.severity),
    })
  }
  return result
}

export function saveAgreementHandoff(
  propertyId: string,
  payload: AgreementHandoffInput,
): void {
  const id = propertyId.trim()
  if (!id) return
  const storage = getSessionStorage()
  if (!storage) return
  const record: AgreementHandoffRecord = {
    extracted: payload.extracted,
    flags: payload.flags,
    disclaimer: payload.disclaimer,
    ...(payload.isRenewal ? { isRenewal: true } : {}),
    ...(payload.hadScannedFile ? { hadScannedFile: true } : {}),
    savedAt: Date.now(),
  }
  try {
    storage.setItem(storageKey(id), JSON.stringify(record))
  } catch {
    // Ignore quota or privacy mode errors; manual entry remains available.
  }
}

export function readAgreementHandoff(propertyId: string): AgreementHandoffRecord | null {
  const id = propertyId.trim()
  if (!id) return null
  const storage = getSessionStorage()
  if (!storage) return null
  const key = storageKey(id)
  let raw: string | null = null
  try {
    raw = storage.getItem(key)
  } catch {
    return null
  }
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') {
      storage.removeItem(key)
      return null
    }
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : NaN
    if (!Number.isFinite(savedAt) || Date.now() - savedAt > HANDOFF_TTL_MS || savedAt > Date.now() + 60_000) {
      storage.removeItem(key)
      return null
    }
    const extracted = parseExtracted(parsed.extracted)
    const flags = parseFlags(parsed.flags)
    const disclaimer = typeof parsed.disclaimer === 'string' ? parsed.disclaimer.trim() : ''
    if (!extracted || !flags) {
      storage.removeItem(key)
      return null
    }
    return {
      extracted,
      flags,
      disclaimer,
      ...(parsed.isRenewal === true ? { isRenewal: true } : {}),
      ...(parsed.hadScannedFile === true ? { hadScannedFile: true } : {}),
      savedAt,
    }
  } catch {
    try {
      storage.removeItem(key)
    } catch {
      // Ignore cleanup errors.
    }
    return null
  }
}

export function clearAgreementHandoff(propertyId: string): void {
  const id = propertyId.trim()
  if (!id) return
  const storage = getSessionStorage()
  if (!storage) return
  try {
    storage.removeItem(storageKey(id))
  } catch {
    // Ignore blocked storage errors.
  }
}

export function consumeAgreementHandoff(propertyId: string): AgreementHandoffRecord | null {
  const record = readAgreementHandoff(propertyId)
  if (record) clearAgreementHandoff(propertyId)
  return record
}
