import { createDownloadUrl, createDownloadUrls } from '@/lib/storage'
import { posterUrls } from '@/lib/poster-urls'
import { propertyLabel } from '@/lib/format'
import { money, registrationLabel } from '@/lib/country'
import { ReportPhotoLightbox } from '@/components/report-photo-lightbox'
import { toAnnotations, type StoredAnnotations } from '@/lib/annotations'
import { assessmentSnapshotSchema, depositStatement } from '@/lib/assessment-schema'
import { shortFingerprint } from '@/lib/report-fingerprint'
import { verifiedParties, type reportInclude } from '@/lib/report'
import { addendumView } from '@/lib/addenda'
import { AddendumSection } from '@/components/addendum-section'
import type { Country, ItemCondition, Prisma } from '@/generated/prisma'
import { reportAgent, reportBranding } from '@/lib/report-agent'

const CONDITION_LABEL: Record<ItemCondition, string> = {
  NEW: 'New',
  GOOD: 'Good',
  FAIR: 'Fair',
  POOR: 'Poor',
  MISSING: 'Missing',
  WORN: 'Worn',
  DAMAGED: 'Damaged',
}

function formatCondition(condition: string): string {
  if (condition in CONDITION_LABEL) return CONDITION_LABEL[condition as ItemCondition]
  const clean = condition.replace(/_/g, ' ').toLowerCase()
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

const VERDICT_LABEL = {
  TENANT_LIABLE: 'Tenant liable',
  FAIR_WEAR: 'Fair wear and tear',
  DISPUTED: 'Disputed',
  UNDECIDED: 'Undecided',
} as const

/// The report as a document: what the landlord and tenant agree to. Rendered by the shared
/// link (`/reports/[token]`) and by the signing page (`/sign/[inspectionId]`), so the
/// thing a party signs and the thing they are later shown are the same markup. The PDF
/// link is the caller's, since only the token page has one that works without a session.
export async function ReportDocument({
  inspection,
  pdfHref,
}: {
  inspection: Prisma.InspectionGetPayload<{ include: typeof reportInclude }>
  pdfHref: string | null
}) {
  const { tenancy, kind } = inspection
  const { country } = tenancy.property
  const isCheckOut = kind === 'CHECK_OUT'
  const verified = verifiedParties(tenancy.cddCases, {
    landlordId: tenancy.landlordId,
    tenantId: tenancy.tenantId,
  })

  // Signed URLs are minted per render, so a link shared today still resolves next month
  // without the storage objects ever being public.
  // Numbered as the PDF numbers them, room then photo, so "photo 3.2" means the same
  // picture on the page, on paper and in a conversation about either.
  const floorPlanRows = tenancy.property.floorPlans ?? []
  const capturePaths = inspection.rooms.flatMap((room) =>
    room.captures.flatMap((capture) => capture.posterPath
      ? [capture.storagePath, capture.posterPath]
      : [capture.storagePath]),
  )
  const floorPlanPaths = floorPlanRows.flatMap((plan) =>
    plan.posterPath ? [plan.storagePath, plan.posterPath] : [plan.storagePath],
  )
  const captureUrls = await createDownloadUrls([...capturePaths, ...floorPlanPaths], 60 * 60 * 24)
  const floorPlans = floorPlanRows.map((plan) => ({
    id: plan.id,
    label: plan.label,
    mimeType: plan.mimeType,
    width: plan.width,
    height: plan.height,
    areaSqm: plan.areaSqm,
    url: captureUrls.get(plan.storagePath)!,
    posterUrl: plan.posterPath ? (captureUrls.get(plan.posterPath) ?? null) : null,
  }))
  const photosByRoom = new Map<string, EvidencePhoto[]>()
  for (const [roomIndex, room] of inspection.rooms.entries()) {
    photosByRoom.set(
      room.id,
      room.captures.map((capture, index) => ({
        id: capture.id,
        ref: `${roomIndex + 1}.${index + 1}`,
        url: captureUrls.get(capture.storagePath)!,
        posterUrl: capture.posterPath ? captureUrls.get(capture.posterPath)! : null,
        note: capture.note,
        annotations: toAnnotations(capture.annotations),
      })),
    )
  }

  const published = inspection.assessments[0] ?? null
  const assessment = published ? assessmentSnapshotSchema.parse(published.snapshot) : null
  const maintenanceEvidenceUrls = new Map<string, {
    id: string; purpose: string; mimeType: string; note: string | null; annotations: StoredAnnotations | null; url: string; posterUrl: string | null
  }[]>()
  const findingPhotos = new Map<string, EvidencePhoto[]>()
  if (assessment) {
    const posters = await posterUrls(assessment.findings.flatMap((finding) => [
      ...(finding.photos ?? []).map((photo) => photo.storagePath),
      ...(finding.maintenanceEvidence?.evidence ?? [])
        .filter((item) => item.mimeType.startsWith('image/'))
        .map((item) => item.storagePath),
    ]), 60 * 60 * 24)
    await Promise.all(assessment.findings.map(async (finding, findingIndex) => {
      findingPhotos.set(finding.id, await Promise.all((finding.photos ?? []).map(async (photo, photoIndex) => ({
        id: photo.id,
        ref: `F${findingIndex + 1}.${photoIndex + 1}`,
        url: await createDownloadUrl(photo.storagePath, 60 * 60 * 24),
        posterUrl: posters.get(photo.storagePath) ?? null,
        note: photo.note,
        annotations: photo.annotations,
      }))))
      const evidence = finding.maintenanceEvidence?.evidence ?? []
      maintenanceEvidenceUrls.set(finding.id, await Promise.all(evidence.map(async (item) => ({
        id: item.id,
        purpose: item.purpose,
        mimeType: item.mimeType,
        note: item.note,
        annotations: item.annotations ?? null,
        url: await createDownloadUrl(item.storagePath, 60 * 60 * 24),
        posterUrl: posters.get(item.storagePath) ?? null,
      }))))
    }))
  }
  const liable = assessment?.findings.filter((f) => f.verdict === 'TENANT_LIABLE') ?? []
  const claimTotal = liable.reduce((sum, f) => sum + Number(f.estimatedCost ?? 0), 0)
  const statement = assessment && depositStatement(assessment)
  const itemCount = inspection.rooms.reduce((n, room) => n + room.items.length, 0)

  const dateFormat = new Intl.DateTimeFormat('en-SG', { dateStyle: 'long', timeZone: 'Asia/Singapore' })
  // The agent on the deal heads the report with their agency, if they have set one.
  const agent = reportAgent(inspection)
  const branding = reportBranding(inspection)
  const logoUrl = branding?.logoPath ? await createDownloadUrl(branding.logoPath, 60 * 60 * 24) : null

  return (
    <article className="mx-auto max-w-3xl bg-white p-5 sm:p-10 print:p-0">
      <header className="border-b border-gray-300 pb-6">
        {branding && agent && (
          <div className="mb-6 flex flex-col gap-4 border-b border-gray-200 pb-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <div className="flex min-w-0 items-center gap-3">
              {logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt={branding.agencyName} className="h-12 w-auto max-w-40 object-contain" />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-gray-900">{branding.agencyName}</p>
                {branding.agencyLicence && (
                  <p className="text-xs text-gray-500">Agency licence {branding.agencyLicence}</p>
                )}
              </div>
            </div>
            <div className="min-w-0 break-words text-xs leading-relaxed text-gray-600 sm:shrink-0 sm:text-right">
              <p className="font-medium text-gray-900">{agent.name}</p>
              {branding.ceaRegistration && <p>{registrationLabel(country)} {branding.ceaRegistration}</p>}
              {branding.phone && <p>{branding.phone}</p>}
              {agent.email && <p>{agent.email}</p>}
            </div>
          </div>
        )}
        <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
              {branding ? 'Condition report' : 'Kivilo condition report'}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">
              {isCheckOut ? 'Check-out' : 'Check-in'} inventory and schedule of condition
            </h1>
            <p className="mt-1 text-sm text-gray-600">{propertyLabel(tenancy.property)}</p>
            {inspection.standaloneMoveOut && <p className="mt-2 text-sm">Move-out observations. No Kivilo check-in was used for this tenancy.</p>}
            {inspection.isAsIs && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950">
                <p className="font-semibold">As-is, where-is handover</p>
                <p className="mt-0.5 text-amber-900">
                  This check-in reuses the previous tenancy&apos;s completed check-out photos and inventory. The property is handed over in its current condition as recorded in this report.
                </p>
              </div>
            )}
          </div>
          {/* The PDF is drawn on the server: a browser print would page the report badly and
              stamp this page's address, which is the share token, into its footer. */}
          {pdfHref && (
            <a
              href={pdfHref}
              className="action-secondary self-start print:hidden"
            >
              Download PDF
            </a>
          )}
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">Landlord</dt>
            <dd className="mt-0.5">{tenancy.landlord.name}</dd>
            {verified.landlord && <IdentityVerified at={verified.landlord} />}
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">Tenant</dt>
            <dd className="mt-0.5">{tenancy.tenant.name}</dd>
            {verified.tenant && <IdentityVerified at={verified.tenant} />}
          </div>
          {agent && (
            <div>
              <dt className="text-xs uppercase tracking-wide text-gray-500">Agent</dt>
              <dd className="mt-0.5">{agent.name}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">Tenancy Period</dt>
            <dd className="mt-0.5">
              {dateFormat.format(tenancy.startDate)} to {dateFormat.format(tenancy.endDate)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">Inspected</dt>
            <dd className="mt-0.5">
              {inspection.conductedAt ? dateFormat.format(inspection.conductedAt) : 'Not recorded'}
              {inspection.conductedBy && ` by ${inspection.conductedBy.name}`}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">Scope</dt>
            <dd className="mt-0.5 tabular-nums">
              {inspection.rooms.length} {inspection.rooms.length === 1 ? 'room' : 'rooms'},{' '}
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </dd>
          </div>
        </dl>
      </header>

      {inspection.rooms.length >= 2 && (
        <nav
          aria-label="Jump to room"
          className="sticky top-0 z-10 -mx-5 mt-4 border-b border-gray-200 bg-white/95 px-5 py-2.5 backdrop-blur-sm sm:-mx-10 sm:px-10 print:hidden"
        >
          <div className="flex items-center gap-2 overflow-x-auto">
            <span className="shrink-0 text-xs font-medium text-gray-500">Rooms</span>
            {inspection.rooms.map((room, index) => (
              <a
                key={room.id}
                href={`#room-${room.id}`}
                className="shrink-0 whitespace-nowrap rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-700 hover:border-gray-300 hover:bg-gray-100 hover:text-gray-900"
              >
                <span className="tabular-nums text-gray-500">{index + 1}.</span> {room.name}
              </a>
            ))}
          </div>
        </nav>
      )}

      {floorPlans.length > 0 && (
        <section className="mt-8 break-inside-avoid">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            {floorPlans.length === 1 ? 'Floor plan' : 'Floor plans'}
          </h2>
          <p className="mt-1 text-xs text-gray-500 print:hidden">
            Property layout reference.
          </p>
          <div className="mt-4 space-y-5">
            {floorPlans.map((plan) => {
              const isPdf = plan.mimeType === 'application/pdf'
              const aspectRatio = plan.width && plan.height ? `${plan.width} / ${plan.height}` : '4 / 3'
              return (
                <div key={plan.id} className="rounded-lg border border-gray-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900">
                      {plan.label}
                      {plan.areaSqm ? ` (${Math.round(plan.areaSqm)} sqm)` : ''}
                    </h3>
                    <a
                      href={plan.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-link text-xs print:hidden"
                    >
                      {isPdf ? 'Open floor plan PDF' : 'Open full size'}
                    </a>
                  </div>
                  {isPdf ? (
                    <p className="mt-2 text-xs text-gray-600">
                      Attached as a PDF document. Use the link above to open or save it.
                    </p>
                  ) : (
                    <div
                      style={{ aspectRatio }}
                      className="relative mt-3 w-full overflow-hidden rounded border border-gray-200 bg-gray-50"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={plan.posterUrl ?? plan.url}
                        alt={plan.label}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
          Inventory and condition
        </h2>
        <p className="mt-1 text-xs text-gray-500 print:hidden">
          Tap any photo to inspect full size.
        </p>

        {inspection.rooms.map((room) => {
          const photos = photosByRoom.get(room.id) ?? []
          return (
            <div key={room.id} id={`room-${room.id}`} className="mt-5 break-inside-avoid scroll-mt-16">
              <h3 className="border-b border-gray-200 pb-1 text-sm font-semibold">{room.name}</h3>

              <table className="mt-2 w-full text-sm">
                <tbody>
                  {room.items.map((item) => (
                    <tr key={item.id} className="break-inside-avoid border-b border-gray-100">
                      <td className="py-2 pr-3 align-top">
                        <span className="font-medium">{item.name}</span>
                        {item.quantity > 1 && (
                          <span className="tabular-nums text-gray-500"> ×{item.quantity}</span>
                        )}
                        {item.identifier && (
                          <span className="mt-0.5 block font-mono text-xs text-gray-500">
                            {item.identifier}
                          </span>
                        )}
                        <PhotoRefs
                          photos={photos.filter((photo) =>
                            item.evidence.some(({ captureId }) => captureId === photo.id),
                          )}
                        />
                      </td>
                      <td className="w-24 py-2 pr-3 align-top text-xs tracking-wide text-gray-600">
                        {formatCondition(item.condition)}
                      </td>
                      <td className="py-2 align-top text-gray-700">
                        {item.meterReading && (
                          <span className="font-mono tabular-nums">Reading: {item.meterReading}</span>
                        )}
                        {item.meterReading && item.notes && <br />}
                        {item.notes}
                      </td>
                    </tr>
                  ))}
                  {room.items.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-2 text-gray-500">
                        Nothing recorded in this room.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {photos.length > 0 && (
                <div className="mt-3 space-y-2">
                  {/* A marked photo gets the full column. A ring around a chip that is
                      5 percent of the frame is 11px across in a 3-up tile and useless
                      on paper; at full width it is legible, which is the only reason
                      the mark exists. */}
                  {photos
                    .filter((photo) => photo.annotations)
                    .map((photo) => (
                      <ReportPhoto key={photo.id} photo={photo} roomName={room.name} />
                    ))}
                  {photos.some((photo) => !photo.annotations) && (
                    <div className="grid grid-cols-3 gap-2">
                      {photos
                        .filter((photo) => !photo.annotations)
                        .map((photo) => (
                          <ReportPhoto key={photo.id} photo={photo} roomName={room.name} />
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </section>

      <section className="mt-10 break-inside-avoid border-t border-gray-300 pt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
          {inspection.signingClosedByAgent ? 'Signatures recorded' : 'Agreed and signed'}
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-6">
          {inspection.signatures.map((signature) => (
            <div key={signature.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signature.imageData}
                alt={`Signature of ${signature.stakeholder.name}`}
                className="h-16 object-contain object-left"
              />
              <p className="mt-1 border-t border-gray-300 pt-1 text-sm font-medium">
                {signature.stakeholder.name}
              </p>
              <p className="text-xs text-gray-500">
                Signed {signature.signedAt.toLocaleString('en-SG', { timeZone: 'Asia/Singapore' })}
              </p>
              {signature.contentHash && (
                <p className="text-xs text-gray-500">
                  Content fingerprint{' '}
                  <span className="font-mono">{shortFingerprint(signature.contentHash)}</span>
                </p>
              )}
            </div>
          ))}
          {inspection.signatures.length === 0 && (
            <p className="text-sm text-gray-500">{inspection.signingClosedByAgent ? 'Finished without signatures.' : 'Not yet countersigned.'}</p>
          )}
        </div>
      </section>

      {inspection.addenda.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            {inspection.kind === 'CHECK_OUT' ? 'Dated updates to this check-out' : 'Updates since signing'}
          </h2>
          <div className="mt-4 space-y-8">
            {inspection.addenda.map((row) => (
              <AddendumSection key={row.id} addendum={addendumView(row, tenancy)} />
            ))}
          </div>
        </section>
      )}

      {isCheckOut && assessment && published && (
        <section className="mt-10 break-inside-avoid border-t border-gray-300 pt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Separate post-signature assessment, version {published.version}
          </h2>
          <p className="mt-2 text-xs text-gray-500">
            Reviewed and published {published.publishedAt.toLocaleString('en-SG', { timeZone: 'Asia/Singapore' })}.
            This assessment is separate from the inventory above.
          </p>
          {assessment.summary && (
            <p className="mt-4 text-sm leading-relaxed text-gray-700">{assessment.summary}</p>
          )}
          {statement ? (
            <DepositStatementView
              statement={statement}
              findingCount={assessment.findings.length}
              responses={published.responses}
              tenancy={tenancy}
            />
          ) : (
            <p className="mt-4 text-sm tabular-nums text-gray-700">
              {liable.length} of {assessment.findings.length} findings assess tenant liability,
              totalling <strong className="tabular-nums">{money(claimTotal, country)}</strong> against a deposit of{' '}
              <span className="tabular-nums">{money(tenancy.deposit.toString(), country)}</span>.
            </p>
          )}
          <ul className="mt-4 space-y-3">
            {assessment.findings.map((finding) => (
              <li key={finding.id} className="break-inside-avoid rounded border border-gray-200 p-3 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-medium">{finding.itemLabel}</span>
                  <span className="shrink-0 text-xs uppercase tracking-wide tabular-nums text-gray-500">
                    {VERDICT_LABEL[finding.verdict]}
                    {finding.estimatedCost && `, ${money(finding.estimatedCost, country)}`}
                  </span>
                </div>
                <p className="mt-1 text-gray-600">{finding.rationale}</p>
                {(findingPhotos.get(finding.id)?.length ?? 0) > 0 && (
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    <p className="text-xs font-medium text-gray-700">Finding photos</p>
                    <div className="mt-2 grid grid-cols-2 items-start gap-3 sm:grid-cols-3">
                      {findingPhotos.get(finding.id)!.map((photo) => (
                        <ReportPhoto key={photo.id} photo={photo} roomName={finding.itemLabel} />
                      ))}
                    </div>
                  </div>
                )}
                {finding.maintenanceEvidence && (
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    <p className="text-xs font-medium text-gray-700">
                      Maintenance record: {finding.maintenanceEvidence.title}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(maintenanceEvidenceUrls.get(finding.id) ?? []).map((item) => (
                        item.mimeType.startsWith('image/') ? (
                          <ReportPhotoLightbox
                            key={item.id}
                            photo={{
                              id: item.id,
                              url: item.url,
                              posterUrl: item.posterUrl,
                              alt: item.note ?? `${item.purpose.toLowerCase()} maintenance evidence`,
                              caption: item.note ?? `${item.purpose.toLowerCase()} maintenance evidence`,
                              annotations: item.annotations,
                            }}
                            triggerAriaLabel={`Inspect ${item.purpose.toLowerCase()} maintenance photo full size`}
                            triggerClassName="relative block w-full cursor-zoom-in self-start rounded border border-gray-200 text-left"
                            thumbClassName="block h-32 w-full object-contain"
                            showCaption={false}
                          />
                        ) : (
                          <a
                            key={item.id}
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded border border-gray-200 p-3 text-xs text-brand-700 underline"
                          >
                            {item.purpose.toLowerCase()} evidence
                          </a>
                        )
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-8 border-t border-gray-200 pt-4 text-xs leading-relaxed text-gray-500">
        Rooms and items in this report were written by the inspector from the photographs
        taken at the property{inspection.signatures.length === 2 ? ' and agreed by the people named above' : ''}. The photographs are
        retained as the underlying evidence. Where a photograph carries
        marks, the inspector drew them to point out a detail; they are recorded
        separately and nothing has been painted onto the photograph itself.
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <a
            href="https://kivilo.app/?utm_source=report&utm_medium=footer"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-gray-600 underline underline-offset-2 hover:text-gray-900"
          >
            Prepared with Kivilo
          </a>
          <a
            href="/verify"
            className="text-gray-600 underline underline-offset-2 hover:text-gray-900"
          >
            Verify this PDF
          </a>
        </div>
      </footer>
    </article>
  )
}

/// The deposit, what the tenant-liable findings take off it, and each party's answer.
/// A party who has not answered is shown as waiting, so nobody reads silence as consent.
export function DepositStatementView({
  statement,
  findingCount,
  responses,
  tenancy,
}: {
  statement: NonNullable<ReturnType<typeof depositStatement>>
  findingCount: number
  responses: { stakeholderId: string; answer: 'AGREED' | 'DISPUTED'; reason: string | null; method: string; respondedAt: Date; stakeholder: { name: string } }[]
  tenancy: { landlordId: string; tenantId: string; landlord: { name: string }; tenant: { name: string }; property: { country: Country } }
}) {
  const { country } = tenancy.property
  const when = new Intl.DateTimeFormat('en-SG', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Singapore' })
  const parties = [
    { id: tenancy.landlordId, name: tenancy.landlord.name, role: 'landlord' },
    { id: tenancy.tenantId, name: tenancy.tenant.name, role: 'tenant' },
  ]
  return (
    <div className="mt-4 rounded border border-gray-200 p-4 text-sm">
      <h3 className="font-semibold">Deposit statement</h3>
      <dl className="mt-3 space-y-1">
        <div className="flex justify-between gap-4"><dt className="text-gray-600">Deposit</dt><dd className="tabular-nums">{money(statement.deposit, country)}</dd></div>
        <div className="flex justify-between gap-4">
          <dt className="text-gray-600">
            Deductions (<span className="tabular-nums">{statement.deducted.length}</span> of <span className="tabular-nums">{findingCount}</span> findings, tenant liable)
          </dt>
          <dd className="tabular-nums">{money(-statement.deductions, country)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-gray-200 pt-1 font-semibold">
          <dt>{statement.toReturn >= 0 ? 'To return to the tenant' : 'Deductions exceed the deposit by'}</dt>
          <dd className="tabular-nums">{money(Math.abs(statement.toReturn), country)}</dd>
        </div>
      </dl>
      <ul className="mt-4 space-y-1">
        {parties.map((party) => {
          const response = responses.find((row) => row.stakeholderId === party.id)
          return (
            <li key={party.id}>
              <span className="font-medium">{party.name}</span> ({party.role}):{' '}
              {response ? (
                <>
                  <span className={response.answer === 'AGREED' ? 'text-emerald-700' : 'text-red-700'}>
                    {response.answer === 'AGREED' ? 'agreed' : 'disputed'}
                  </span>
                  {response.method === 'IN_PERSON' && ' in person'}, {when.format(response.respondedAt)}
                  {response.reason && <span className="block text-gray-600">&ldquo;{response.reason}&rdquo;</span>}
                </>
              ) : (
                <span className="text-gray-500">not answered yet</span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-gray-500">
        Kivilo records each party&apos;s answer. It does not hold or move the deposit.
      </p>
    </div>
  )
}

type EvidencePhoto = {
  id: string
  ref: string
  url: string
  posterUrl: string | null
  note: string | null
  annotations: StoredAnnotations | null
}

/// The photos the inspector said show a line, as links down to each.
function PhotoRefs({ photos }: { photos: EvidencePhoto[] }) {
  if (photos.length === 0) return null
  return (
    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-gray-500">
      <span>{photos.length === 1 ? 'Photo' : 'Photos'}</span>
      {photos.map(photo => (
        <a key={photo.id} href={`#photo-${photo.ref.replace('.', '-')}`} className="whitespace-nowrap tabular-nums text-brand-600 underline underline-offset-4">
          {photo.ref}
        </a>
      ))}
    </span>
  )
}

/// One evidence photograph. The `relative` wrapper contains only the <img>, never the
/// caption, so the overlay's box is exactly the picture's box.
function ReportPhoto({
  photo,
  roomName,
}: {
  photo: EvidencePhoto
  roomName: string
}) {
  const marks = photo.annotations?.marks.length ?? 0
  const markNotes = photo.annotations?.marks.flatMap((mark, index) =>
    mark.note ? [`${index + 1}. ${mark.note}`] : [],
  ) ?? []
  // Also the fallback when the signed URL has expired and the picture will not load:
  // the reader gets the sentence rather than marks floating over a broken image.
  const caption = [photo.ref, photo.note, marks > 0 && `${marks} area${marks === 1 ? '' : 's'} marked`]
    .filter(Boolean)
    .join(', ')

  return (
    <ReportPhotoLightbox
      figureId={`photo-${photo.ref.replace('.', '-')}`}
      triggerAriaLabel={`Inspect photo ${photo.ref} full size`}
      photo={{
        id: photo.id,
        ref: photo.ref,
        url: photo.url,
        posterUrl: photo.posterUrl,
        alt: photo.note ?? `${roomName} evidence photo`,
        caption,
        markNotes,
        annotations: photo.annotations,
      }}
    />
  )
}

/// The agent completed CEA customer due diligence on this party.
function IdentityVerified({ at }: { at: Date }) {
  return (
    <dd className="mt-1 flex items-center gap-1 text-xs font-medium text-green-700">
      <svg viewBox="0 0 24 24" aria-hidden className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
      Identity verified {at.toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore', dateStyle: 'medium' })}
    </dd>
  )
}
