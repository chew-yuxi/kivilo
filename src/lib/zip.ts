const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosTimestamp(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear()) - 1980
  const month = date.getUTCMonth() + 1
  const day = date.getUTCDate()
  const hours = date.getUTCHours()
  const minutes = date.getUTCMinutes()
  const seconds = Math.floor(date.getUTCSeconds() / 2)
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: (year << 9) | (month << 5) | day,
  }
}

function deduplicateName(rawName: string, seen: Map<string, number>): string {
  const clean = rawName.replace(/^[\\/]+/, '').replace(/[\\/:*?"<>|]/g, '-') || 'photo.jpg'
  const count = seen.get(clean) ?? 0
  seen.set(clean, count + 1)
  if (count === 0) return clean
  const dot = clean.lastIndexOf('.')
  if (dot > 0) {
    return `${clean.slice(0, dot)}-${count + 1}${clean.slice(dot)}`
  }
  return `${clean}-${count + 1}`
}

/// Builds an uncompressed (STORE method 0) PKZIP archive runnable identically in
/// the browser and Node with zero runtime dependencies.
export function buildStoreZip(
  entries: Array<{ name: string; bytes: Uint8Array }>,
  modifiedAt: Date = new Date(),
): Uint8Array {
  const encoder = new TextEncoder()
  const { dosTime, dosDate } = dosTimestamp(modifiedAt)
  const seenNames = new Map<string, number>()

  type PreparedEntry = {
    nameBytes: Uint8Array
    bytes: Uint8Array
    crc: number
    offset: number
  }
  const prepared: PreparedEntry[] = []
  let localTotal = 0
  let centralTotal = 0

  for (const entry of entries) {
    const safeName = deduplicateName(entry.name, seenNames)
    const nameBytes = encoder.encode(safeName)
    const crc = crc32(entry.bytes)
    prepared.push({ nameBytes, bytes: entry.bytes, crc, offset: localTotal })
    localTotal += 30 + nameBytes.length + entry.bytes.length
    centralTotal += 46 + nameBytes.length
  }

  const out = new Uint8Array(localTotal + centralTotal + 22)
  const view = new DataView(out.buffer)

  let cursor = 0
  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true) // Local file header signature
    view.setUint16(cursor + 4, 20, true) // Version needed to extract (2.0)
    view.setUint16(cursor + 6, 0x0800, true) // UTF-8 filename flag
    view.setUint16(cursor + 8, 0, true) // Compression method: STORE
    view.setUint16(cursor + 10, dosTime, true)
    view.setUint16(cursor + 12, dosDate, true)
    view.setUint32(cursor + 14, item.crc, true)
    view.setUint32(cursor + 18, item.bytes.length, true)
    view.setUint32(cursor + 22, item.bytes.length, true)
    view.setUint16(cursor + 26, item.nameBytes.length, true)
    view.setUint16(cursor + 28, 0, true) // Extra field length
    out.set(item.nameBytes, cursor + 30)
    out.set(item.bytes, cursor + 30 + item.nameBytes.length)
    cursor += 30 + item.nameBytes.length + item.bytes.length
  }

  const centralOffset = cursor
  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true) // Central directory header signature
    view.setUint16(cursor + 4, 20, true) // Version made by
    view.setUint16(cursor + 6, 20, true) // Version needed
    view.setUint16(cursor + 8, 0x0800, true) // UTF-8 flag
    view.setUint16(cursor + 10, 0, true) // Compression method: STORE
    view.setUint16(cursor + 12, dosTime, true)
    view.setUint16(cursor + 14, dosDate, true)
    view.setUint32(cursor + 16, item.crc, true)
    view.setUint32(cursor + 20, item.bytes.length, true)
    view.setUint32(cursor + 24, item.bytes.length, true)
    view.setUint16(cursor + 28, item.nameBytes.length, true)
    view.setUint16(cursor + 30, 0, true)
    view.setUint16(cursor + 32, 0, true)
    view.setUint16(cursor + 34, 0, true)
    view.setUint16(cursor + 36, 0, true)
    view.setUint32(cursor + 38, 0, true)
    view.setUint32(cursor + 42, item.offset, true)
    out.set(item.nameBytes, cursor + 46)
    cursor += 46 + item.nameBytes.length
  }

  view.setUint32(cursor, 0x06054b50, true) // EOCD signature
  view.setUint16(cursor + 4, 0, true)
  view.setUint16(cursor + 6, 0, true)
  view.setUint16(cursor + 8, prepared.length, true)
  view.setUint16(cursor + 10, prepared.length, true)
  view.setUint32(cursor + 12, centralTotal, true)
  view.setUint32(cursor + 16, centralOffset, true)
  view.setUint16(cursor + 20, 0, true)

  return out
}
