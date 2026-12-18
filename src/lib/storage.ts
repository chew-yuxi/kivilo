import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

/// Captures are evidence: private Cloudflare R2 / S3 bucket, presigned URLs only.
export const CAPTURE_BUCKET = process.env.S3_BUCKET?.trim() || 'captures'

let cachedClient: { key: string; client: S3Client } | null = null

function storageConfig() {
  const endpoint = process.env.S3_ENDPOINT?.trim()
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim()
  const region = process.env.S3_REGION?.trim() || 'auto'
  const bucket = process.env.S3_BUCKET?.trim() || CAPTURE_BUCKET
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE?.trim() ?? 'true') !== 'false'
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error('S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set')
  }
  return { endpoint, accessKeyId, secretAccessKey, region, bucket, forcePathStyle }
}

/// Server-only S3/R2 client. Never import this in a browser component.
export function s3Client(): S3Client {
  const cfg = storageConfig()
  const key = `${cfg.endpoint}|${cfg.region}|${cfg.accessKeyId}|${cfg.secretAccessKey}|${cfg.forcePathStyle}`
  if (cachedClient && cachedClient.key === key) {
    return cachedClient.client
  }
  const client = new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
    // Avoid mandatory flexible CRC32 checksum headers in presigned PUT URLs so browsers
    // and mobile background uploaders can upload raw bytes directly to Cloudflare R2.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })
  cachedClient = { key, client }
  return client
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } }
  return (
    err.$metadata?.httpStatusCode === 404 ||
    err.name === 'NotFound' ||
    err.name === 'NoSuchKey' ||
    err.Code === 'NoSuchKey'
  )
}

function encodeCopySource(bucket: string, storagePath: string): string {
  const cleanKey = storagePath.replace(/^\/+/u, '')
  const encodedKey = cleanKey.split('/').map(encodeURIComponent).join('/')
  return `${encodeURIComponent(bucket)}/${encodedKey}`
}

export function contentDispositionHeader(downloadAs: string): string {
  const withoutControls = Array.from(downloadAs)
    .filter((ch) => {
      const code = ch.charCodeAt(0)
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
  const asciiFallback =
    withoutControls
      .replace(/["\\;/]/g, '')
      .replace(/[^\x20-\x7e]/g, '-')
      .trim() || 'download'
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(withoutControls || 'download')}`
}

/// A one-shot presigned PUT URL so browsers and mobile apps upload straight to R2/S3.
/// Serverless functions cannot buffer multi-megabyte walkthroughs.
export async function createUploadUrl(storagePath: string, expiresInSec = 7200) {
  const { bucket } = storageConfig()
  const signedUrl = await getSignedUrl(
    s3Client(),
    new PutObjectCommand({ Bucket: bucket, Key: storagePath }),
    { expiresIn: expiresInSec },
  )
  return { signedUrl, path: storagePath, token: 's3' }
}

/// Confirms whether bytes are present in private object storage.
export async function captureExists(storagePath: string): Promise<boolean> {
  const { bucket } = storageConfig()
  try {
    await s3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: storagePath }))
    return true
  } catch (error) {
    if (isNotFoundError(error)) return false
    throw error
  }
}

/// Reads object byte length and content type via HEAD without downloading payload bytes.
export async function captureInfo(
  storagePath: string,
): Promise<{ size: number; contentType: string | null } | null> {
  const { bucket } = storageConfig()
  try {
    const head = await s3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: storagePath }))
    return {
      size: head.ContentLength ?? 0,
      contentType: head.ContentType ?? null,
    }
  } catch (error) {
    if (isNotFoundError(error)) return null
    throw error
  }
}

/// With `downloadAs`, storage serves the object as an attachment under that file name.
/// With `contentType`, storage forces `ResponseContentType` so browsers never sniff or execute smuggled HTML/SVG.
export async function createDownloadUrl(
  storagePath: string,
  expiresInSec = 3600,
  downloadAs?: string,
  contentType?: string,
) {
  const { bucket } = storageConfig()
  return getSignedUrl(
    s3Client(),
    new GetObjectCommand({
      Bucket: bucket,
      Key: storagePath,
      ...(downloadAs ? { ResponseContentDisposition: contentDispositionHeader(downloadAs) } : {}),
      ...(contentType ? { ResponseContentType: contentType } : {}),
    }),
    { expiresIn: expiresInSec },
  )
}

/// Sign a screen's originals and posters via presigned S3/R2 URLs. Callers authorize
/// the rows first; any empty path or failed signature must refuse rather than leak.
export async function createDownloadUrls(storagePaths: string[], expiresInSec = 3600) {
  const paths = [...new Set(storagePaths)]
  const signed = new Map<string, string>()
  if (paths.length === 0) return signed

  const entries = await Promise.all(
    paths.map(async (path) => {
      if (!path) throw new Error('Could not sign capture')
      const url = await createDownloadUrl(path, expiresInSec)
      if (!url) throw new Error('Could not sign capture')
      return [path, url] as const
    }),
  )
  for (const [path, url] of entries) {
    signed.set(path, url)
  }
  if (paths.some((path) => !signed.has(path))) throw new Error('Could not sign capture')
  return signed
}

/// Lists object keys and nested sub-prefixes under `prefix`.
export async function listPrefix(
  prefix: string,
  options: { maxKeys?: number; delimiter?: string } = {},
): Promise<{ keys: string[]; commonPrefixes: string[] }> {
  const { bucket } = storageConfig()
  const normalizedPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`
  const keys: string[] = []
  const commonPrefixes: string[] = []
  let continuationToken: string | undefined

  do {
    const page = await s3Client().send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: normalizedPrefix,
        MaxKeys: options.maxKeys ?? 1000,
        ...(options.delimiter ? { Delimiter: options.delimiter } : {}),
        ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
      }),
    )
    for (const item of page.Contents ?? []) {
      if (item.Key) keys.push(item.Key)
    }
    for (const sub of page.CommonPrefixes ?? []) {
      if (sub.Prefix) commonPrefixes.push(sub.Prefix)
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (continuationToken && (!options.maxKeys || keys.length < options.maxKeys))

  return { keys, commonPrefixes }
}

/// Deletes every object directly under `prefix`, except `keep`. For prefixes that hold a
/// handful of generated files, not capture folders.
export async function removePrefix(prefix: string, { keep }: { keep?: string } = {}) {
  const { keys } = await listPrefix(prefix, { maxKeys: 1000, delimiter: '/' })
  const paths = keys.filter((path) => path !== keep)
  if (paths.length === 0) return
  await removeCaptures(paths)
}

export async function downloadCapture(storagePath: string): Promise<Uint8Array> {
  const { bucket } = storageConfig()
  const res = await s3Client().send(new GetObjectCommand({ Bucket: bucket, Key: storagePath }))
  if (!res.Body) throw new Error(`Object ${storagePath} has no body`)
  return res.Body.transformToByteArray()
}

/// Reads only the leading bytes of a stored object (for magic-byte inspection without
/// pulling large videos or receipts into serverless memory).
export async function downloadCapturePrefix(storagePath: string, maxBytes = 64): Promise<Uint8Array> {
  const { bucket } = storageConfig()
  const end = Math.max(0, maxBytes - 1)
  const res = await s3Client().send(
    new GetObjectCommand({ Bucket: bucket, Key: storagePath, Range: `bytes=0-${end}` }),
  )
  if (!res.Body) throw new Error(`Object ${storagePath} has no body`)
  return res.Body.transformToByteArray()
}

export async function uploadBytes(storagePath: string, bytes: Uint8Array, contentType: string) {
  const { bucket } = storageConfig()
  await s3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: storagePath,
      Body: bytes,
      ContentType: contentType,
    }),
  )
  return storagePath
}

/// Duplicates an evidence object inside the private bucket so a new report owns its
/// own copy and never mutates or shares storage fate with the source report.
/// When `contentType` is supplied, replaces object metadata so the copied object carries
/// the server-validated MIME type.
export async function copyCapture(fromPath: string, toPath: string, contentType?: string) {
  const { bucket } = storageConfig()
  await s3Client().send(
    new CopyObjectCommand({
      Bucket: bucket,
      CopySource: encodeCopySource(bucket, fromPath),
      Key: toPath,
      ...(contentType ? { MetadataDirective: 'REPLACE', ContentType: contentType } : {}),
    }),
  )
  return toPath
}

/// Removes a list of storage paths in chunks (used to roll back copied files on error).
export async function removeCaptures(storagePaths: string[]) {
  const unique = [...new Set(storagePaths)].filter(Boolean)
  if (unique.length === 0) return
  const { bucket } = storageConfig()
  for (let i = 0; i < unique.length; i += 1000) {
    const chunk = unique.slice(i, i + 1000)
    const result = await s3Client().send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
      }),
    )
    if (result.Errors && result.Errors.length > 0) {
      for (const err of result.Errors) {
        if (!err.Key || (await captureExists(err.Key))) {
          throw new Error(`Could not remove storage object ${err.Key ?? ''}`)
        }
      }
    }
  }
}
