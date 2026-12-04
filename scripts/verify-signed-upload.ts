import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { captureExists, createUploadUrl, removeCaptures } from '../src/lib/storage'

// Exercises the raw presigned PUT flow against Cloudflare R2 / S3 storage.
async function main() {
  const path = `__kivilo_release_probe__/${randomUUID()}.png`
  try {
    const credential = await createUploadUrl(path)
    const bytes = await readFile('/private/tmp/kivilo-synthetic-kitchen.png')
    const response = await fetch(credential.signedUrl, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: bytes,
    })
    if (!response.ok) throw new Error(`Signed PUT upload failed: HTTP ${response.status}`)
    if (!await captureExists(path)) throw new Error('Storage did not confirm the synthetic object')
    console.log(JSON.stringify({ signedPut: 'ok', storageExists: true }))
  } finally {
    await removeCaptures([path])
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
