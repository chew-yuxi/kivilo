import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getSignedUrlMock, sendMock } = vi.hoisted(() => ({
  getSignedUrlMock: vi.fn(),
  sendMock: vi.fn(),
}))

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: getSignedUrlMock,
}))

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = sendMock
  },
  PutObjectCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
  GetObjectCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
  HeadObjectCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
  ListObjectsV2Command: class {
    constructor(public input: Record<string, unknown>) {}
  },
  DeleteObjectsCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
  CopyObjectCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
}))

import { captureInfo, createDownloadUrls, createUploadUrl } from '@/lib/storage'

beforeEach(() => {
  getSignedUrlMock.mockReset()
  sendMock.mockReset()
  vi.stubEnv('S3_ENDPOINT', 'https://r2.example.invalid')
  vi.stubEnv('S3_ACCESS_KEY_ID', 'test-key')
  vi.stubEnv('S3_SECRET_ACCESS_KEY', 'test-secret')
  vi.stubEnv('S3_BUCKET', 'captures')
})

afterEach(() => vi.unstubAllEnvs())

describe('R2/S3 capture URLs and metadata', () => {
  it('signs unique originals and posters once and returns a map keyed by storage path', async () => {
    getSignedUrlMock.mockImplementation(async (_client, cmd: { input: { Key: string } }) => {
      if (cmd.input.Key === 'room/photo.poster.webp') return 'https://r2.example.invalid/poster?X-Amz-Signature=1'
      if (cmd.input.Key === 'room/photo.jpg') return 'https://r2.example.invalid/original?X-Amz-Signature=2'
      return ''
    })

    const urls = await createDownloadUrls(['room/photo.jpg', 'room/photo.poster.webp', 'room/photo.jpg'], 600)
    expect(getSignedUrlMock).toHaveBeenCalledTimes(2)
    expect(urls.get('room/photo.jpg')).toBe('https://r2.example.invalid/original?X-Amz-Signature=2')
    expect(urls.get('room/photo.poster.webp')).toBe('https://r2.example.invalid/poster?X-Amz-Signature=1')
  })

  it('makes no storage request for an empty list', async () => {
    expect(await createDownloadUrls([])).toEqual(new Map())
    expect(getSignedUrlMock).not.toHaveBeenCalled()
  })

  it('fails when presigning rejects or returns an empty URL', async () => {
    getSignedUrlMock.mockResolvedValueOnce('')
    await expect(createDownloadUrls(['photo.jpg'])).rejects.toThrow('Could not sign capture')

    const err = new Error('Signer failure')
    getSignedUrlMock.mockRejectedValueOnce(err)
    await expect(createDownloadUrls(['photo.jpg'])).rejects.toBe(err)
  })

  it('creates a raw PUT presigned upload URL and reads HEAD metadata', async () => {
    getSignedUrlMock.mockResolvedValueOnce('https://r2.example.invalid/put?X-Amz-Signature=abc')
    const upload = await createUploadUrl('room/item.jpg')
    expect(upload).toEqual({
      signedUrl: 'https://r2.example.invalid/put?X-Amz-Signature=abc',
      path: 'room/item.jpg',
      token: 's3',
    })

    sendMock.mockResolvedValueOnce({ ContentLength: 1024, ContentType: 'image/jpeg' })
    expect(await captureInfo('room/item.jpg')).toEqual({ size: 1024, contentType: 'image/jpeg' })

    sendMock.mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 }, name: 'NotFound' })
    expect(await captureInfo('room/missing.jpg')).toBeNull()
  })
})
