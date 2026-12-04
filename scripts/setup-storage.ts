import 'dotenv/config'
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
} from '@aws-sdk/client-s3'
import { CAPTURE_BUCKET, s3Client } from '../src/lib/storage'

/// Idempotent bucket and CORS initializer for Cloudflare R2 / S3 storage. Run once
/// after creating the bucket, or when allowed browser origins change.
async function main() {
  const client = s3Client()
  try {
    await client.send(new HeadBucketCommand({ Bucket: CAPTURE_BUCKET }))
    console.log(`Found private bucket "${CAPTURE_BUCKET}"`)
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: CAPTURE_BUCKET }))
    console.log(`Created private bucket "${CAPTURE_BUCKET}"`)
  }

  const origins = [...new Set([
    process.env.KIVILO_APP_URL?.trim(),
    'https://my.kivilo.app',
    'https://kivilo.nottoosweetlabs.com',
    'https://kivilo.app',
    'http://localhost:3000',
    'http://localhost:3111',
  ].filter((origin): origin is string => Boolean(origin)))]

  await client.send(
    new PutBucketCorsCommand({
      Bucket: CAPTURE_BUCKET,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: origins,
            AllowedMethods: ['GET', 'PUT', 'HEAD'],
            AllowedHeaders: ['*'],
            ExposeHeaders: ['ETag', 'Content-Length', 'Content-Type'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  )
  console.log(`Applied CORS rules on "${CAPTURE_BUCKET}" for ${origins.length} origins`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
