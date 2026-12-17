import { after } from 'next/server'
import { currentStakeholder } from '@/lib/auth'
import { db } from '@/lib/db'
import { recordServerError } from '@/lib/errors'
import {
  AGREEMENT_MAX_BYTES,
  AGREEMENT_MAX_IMAGES,
  AgreementExtractError,
  extractTenancyAgreement,
  type AgreementCountry,
} from '@/lib/agreement-ai-extract'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MULTIPART_OVERHEAD_BYTES = 256 * 1024

export async function POST(request: Request) {
  const stakeholder = await currentStakeholder()
  if (!stakeholder) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  const [deletionRequest, stakeholderRoles] = await Promise.all([
    db.accountDeletionRequest.findFirst({
      where: {
        stakeholderId: stakeholder.id,
        status: { in: ['PROCESSING', 'COMPLETED'] },
      },
      select: { id: true },
    }),
    db.stakeholder.findUnique({
      where: { id: stakeholder.id },
      select: {
        branding: { select: { stakeholderId: true } },
        _count: {
          select: {
            tenanciesAsLandlord: true,
            tenanciesAsTenant: true,
            tenanciesAsAgent: true,
            tenancyCollaborations: true,
            agencyMemberships: true,
            propertiesCreated: true,
          },
        },
      },
    }),
  ])

  if (deletionRequest) {
    return Response.json(
      { error: 'account_deleting', message: 'This account is scheduled for deletion.' },
      { status: 403 },
    )
  }

  if (stakeholderRoles) {
    const hasPartyTenancy =
      stakeholderRoles._count.tenanciesAsLandlord > 0 ||
      stakeholderRoles._count.tenanciesAsTenant > 0
    const hasAgentRecord =
      stakeholderRoles._count.tenanciesAsAgent > 0 ||
      stakeholderRoles._count.tenancyCollaborations > 0 ||
      stakeholderRoles._count.agencyMemberships > 0 ||
      stakeholderRoles._count.propertiesCreated > 0 ||
      stakeholderRoles.branding !== null

    if (hasPartyTenancy && !hasAgentRecord) {
      return Response.json(
        {
          error: 'agent_only',
          message: 'Agreement scanning is available for property agent accounts.',
        },
        { status: 403 },
      )
    }
  }

  const rawContentLength = request.headers.get('content-length')
  if (rawContentLength !== null) {
    const parsedLength = Number(rawContentLength)
    if (
      Number.isFinite(parsedLength) &&
      parsedLength > AGREEMENT_MAX_BYTES + MULTIPART_OVERHEAD_BYTES
    ) {
      return Response.json(
        { error: 'file_too_large', message: 'Keep the uploaded agreement under 4 MB total.' },
        { status: 413 },
      )
    }
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return Response.json(
      { error: 'invalid_file', message: 'Upload the tenancy agreement as form data.' },
      { status: 400 },
    )
  }

  const primaryFiles = formData
    .getAll('files')
    .filter((entry): entry is File => entry instanceof File)
  const rawFiles =
    primaryFiles.length > 0
      ? primaryFiles
      : formData.getAll('file').filter((entry): entry is File => entry instanceof File)

  if (rawFiles.length === 0) {
    return Response.json(
      { error: 'invalid_file', message: 'Attach a tenancy agreement PDF or up to 6 photos.' },
      { status: 400 },
    )
  }

  if (rawFiles.length > AGREEMENT_MAX_IMAGES) {
    return Response.json(
      {
        error: 'invalid_file',
        message: `Upload up to ${AGREEMENT_MAX_IMAGES} agreement photos at a time.`,
      },
      { status: 400 },
    )
  }

  if (rawFiles.some((file) => file.size === 0)) {
    return Response.json(
      { error: 'invalid_file', message: 'Uploaded agreement file is empty. Choose the file again.' },
      { status: 400 },
    )
  }

  const declaredTotal = rawFiles.reduce((sum, file) => sum + file.size, 0)
  if (declaredTotal > AGREEMENT_MAX_BYTES) {
    return Response.json(
      { error: 'file_too_large', message: 'Keep the uploaded agreement under 4 MB total.' },
      { status: 413 },
    )
  }

  const rawCountry = formData.get('country')
  const normalizedCountry =
    typeof rawCountry === 'string' ? rawCountry.trim().toUpperCase() : ''
  const country: AgreementCountry | undefined =
    normalizedCountry === 'SG' || normalizedCountry === 'MY' ? normalizedCountry : undefined

  try {
    const files: Array<{ bytes: Uint8Array; mimeType: string; fileName: string }> = []
    let actualTotalBytes = 0

    for (const file of rawFiles) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (bytes.length === 0) {
        return Response.json(
          {
            error: 'invalid_file',
            message: 'Uploaded agreement file is empty. Choose the file again.',
          },
          { status: 400 },
        )
      }
      actualTotalBytes += bytes.length
      if (actualTotalBytes > AGREEMENT_MAX_BYTES) {
        return Response.json(
          { error: 'file_too_large', message: 'Keep the uploaded agreement under 4 MB total.' },
          { status: 413 },
        )
      }
      files.push({
        bytes,
        mimeType: file.type,
        fileName: file.name,
      })
    }

    const result = await extractTenancyAgreement({
      stakeholderId: stakeholder.id,
      files,
      country,
    })

    return Response.json(result, { status: 200 })
  } catch (error) {
    if (error instanceof AgreementExtractError) {
      return Response.json(
        { error: error.code, message: error.message },
        { status: error.status },
      )
    }

    console.error('Agreement extract API route failed:', error)
    after(() =>
      recordServerError(error, {
        context: 'api',
        path: new URL(request.url).pathname,
        userAgent: request.headers.get('user-agent'),
        stakeholderId: stakeholder.id,
      }),
    )
    return Response.json({ error: 'server_error' }, { status: 500 })
  }
}
