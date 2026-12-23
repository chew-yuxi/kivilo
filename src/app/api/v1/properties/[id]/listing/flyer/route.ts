import { authed } from '@/lib/api/route'
import { contentDispositionHeader } from '@/lib/storage'
import {
  formatPublicListingAddress,
  loadListingFlyerData,
  renderListingFlyerPdf,
  resolvePublicListingTitle,
  type ListingFlyerMode,
} from '@/lib/listing-flyer-pdf'
import { renderListingCardJpeg } from '@/lib/listing-bento-card'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function slugifyFilename(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return cleaned || 'listing'
}

export const GET = authed<{ id: string }>(async (agent, { id }, request) => {
  const { searchParams } = new URL(request.url)
  const rawFormat = (searchParams.get('format') ?? 'pdf').trim().toLowerCase()
  const rawMode = (searchParams.get('mode') ?? 'branded').trim().toLowerCase()

  if (rawFormat !== 'pdf' && rawFormat !== 'bento' && rawFormat !== 'story') {
    return Response.json(
      { error: 'invalid_request', message: 'format must be pdf, bento, or story' },
      { status: 400 },
    )
  }
  if (rawMode !== 'branded' && rawMode !== 'neutral') {
    return Response.json(
      { error: 'invalid_request', message: 'mode must be branded or neutral' },
      { status: 400 },
    )
  }

  const mode: ListingFlyerMode = rawMode
  const data = await loadListingFlyerData(id, agent.id)
  const safeTitle = resolvePublicListingTitle(data)
  const baseName = slugifyFilename(data.slug || safeTitle || formatPublicListingAddress(data))
  const modeSuffix = mode === 'neutral' ? '-cobroke' : ''

  if (rawFormat === 'pdf') {
    const pdfBuffer = await renderListingFlyerPdf(data, { mode })
    return new Response(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': contentDispositionHeader(`${baseName}${modeSuffix}-flyer.pdf`),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }

  const jpegBuffer = await renderListingCardJpeg(data, { format: rawFormat, mode })
  return new Response(new Uint8Array(jpegBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Disposition': contentDispositionHeader(`${baseName}${modeSuffix}-${rawFormat}.jpg`),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})
