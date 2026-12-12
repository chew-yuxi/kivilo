import { recordedAmount } from '@/lib/tenancy-amounts'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'
import { requireAgent, inspectionScope, tenancyScope } from '@/lib/auth'
import { propertyLabel } from '@/lib/format'
import { costStanding, tenancyDetail } from '@/lib/maintenance'
import { StatusBadge } from '@/components/status-badge'
import { RoomCapture, type RoomRow } from '@/components/room-capture'
import { SignaturePad } from '@/components/signature-pad'
import { FindingsPanel, type ComparableItem, type FindingRow } from '@/components/findings-panel'
import { CheckOutButton } from '@/components/check-out-button'
import { DownloadPdf } from '@/components/download-pdf'
import { CompleteReviewButton } from '@/components/complete-review-button'
import { ShareReport } from '@/components/share-report'
import { SigningEmail } from '@/components/signing-email'
import { signingParties } from '@/lib/report-email'
import { AddendaPanel } from '@/components/addenda-panel'
import { addendaWorkspace } from '@/lib/addenda-workspace'
import { inspectionHandover } from '@/lib/handover'
import { TenantHandoverCard } from '@/components/tenant-handover-card'
import { DefectWindowForm } from '@/components/defect-window-form'
import { findingCheckInConditions } from '@/lib/check-in-reference'
import { DepositStatementView } from '@/components/report-document'
import { DepositStatementAnswer } from '@/components/deposit-statement-answer'
import { assessmentSnapshotSchema, depositStatement } from '@/lib/assessment-schema'
import { tenancyAccess } from '@/lib/tenancy-access'
import { TenancyAccessPanel } from '@/components/tenancy-access-panel'
import { TenancyAssignmentPanel } from '@/components/tenancy-assignment-panel'
import { agencyList } from '@/lib/agency'
import { listPropertyFloorPlans } from '@/lib/floor-plans'
import { priorConditionReportSummary } from '@/lib/supporting-documents'
import { formatDate, messages, type Locale, type Messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'

export default async function InspectionPage({ params }: PageProps<'/inspections/[id]'>) {
  const { id } = await params

  const agent = await requireAgent()
  const locale = await requestLocale(agent)
  const m = messages(locale)
  const w = m.pwa

  // Scoped rather than found-then-checked, so an inspection belonging to another agent
  // is indistinguishable from one that does not exist.
  const inspection = await db.inspection.findFirst({
    where: { AND: [{ id }, inspectionScope(agent.id)] },
    include: {
      tenancy: { include: { property: true, landlord: true, tenant: true, agent: true } },
      rooms: {
        orderBy: { order: 'asc' },
        // The frozen check-in reference only `check-in-reference.ts` reads.
        omit: { baseline: true },
        include: {
          captures: { orderBy: { createdAt: 'asc' } },
          _count: { select: { items: true } },
        },
      },
      signatures: true,
      checkOut: { where: inspectionScope(agent.id), select: { id: true } },
      baseline: { where: inspectionScope(agent.id), select: { id: true, conductedAt: true } },
      findings: {
        orderBy: { createdAt: 'asc' },
        include: {
          item: { include: { room: { select: { name: true } } } },
          baselineItem: { where: { room: { inspection: inspectionScope(agent.id) } }, include: { room: { select: { name: true } } } },
          maintenanceCase: { where: { tenancy: tenancyScope(agent.id) }, select: { id: true, title: true } },
        },
      },
      assessments: {
        orderBy: { version: 'desc' },
        take: 1,
        include: { responses: { include: { stakeholder: { select: { name: true } } }, orderBy: { respondedAt: 'asc' } } },
      },
    },
  })

  if (!inspection) notFound()

  const { tenancy, status, kind } = inspection
  const [access, { agencies }, floorPlanData, priorReport] = await Promise.all([
    tenancyAccess(tenancy.id, agent.id),
    agencyList(agent.id),
    tenancy.property.trashedAt
      ? { floorPlans: [], canEdit: false }
      : listPropertyFloorPlans(tenancy.propertyId, agent.id).catch(() => ({ floorPlans: [], canEdit: false })),
    priorConditionReportSummary(tenancy.id, agent.id),
  ])
  const published = inspection.assessments[0]
  const snapshot = published && assessmentSnapshotSchema.parse(published.snapshot)
  const deposit = snapshot && depositStatement(snapshot)
  const statement = deposit && { ...deposit, findingCount: snapshot.findings.length }
  const isCapturePhase = ['DRAFT', 'CAPTURING', 'PROCESSING', 'REVIEW', 'FAILED'].includes(status)

  const rooms: RoomRow[] = inspection.rooms.map((room) => ({
    id: room.id,
    name: room.name,
    status: room.status,
    itemCount: room._count.items,
    videos: room.captures.filter((capture) => capture.kind === 'VIDEO').length,
    photos: room.captures.filter((capture) => capture.kind === 'PHOTO').length,
  }))

  const allReviewed = rooms.length > 0 && rooms.every((room) => room.status === 'REVIEWED')

  const parties = status === 'AWAITING_SIGNATURE' || status === 'COMPLETED'
    ? await signingParties(id)
    : []

  const checkInConditions = kind === 'CHECK_OUT' && inspection.findings.length > 0
    ? await findingCheckInConditions(id, agent.id) : null
  const findings: FindingRow[] = inspection.findings.map((finding) => ({
    id: finding.id,
    changeType: finding.changeType,
    verdict: finding.verdict,
    rationale: finding.rationale,
    estimatedCost: finding.estimatedCost?.toString() ?? null,
    editedByHuman: finding.editedByHuman,
    itemLabel: finding.item ? `${finding.item.room.name}: ${finding.item.name}` : null,
    baselineLabel: inspection.baseline && finding.baselineItem
      ? `${finding.baselineItem.room.name}: ${finding.baselineItem.name}`
      : null,
    baselineCondition: inspection.baseline
      ? checkInConditions?.get(finding.baselineItemId ? `item:${finding.baselineItemId}` : finding.item?.baselineKey ?? '')
        ?? finding.baselineItem?.condition ?? null
      : null,
    currentCondition: finding.item?.condition ?? null,
    maintenanceCaseId: finding.maintenanceCase?.id ?? null,
    maintenanceCaseTitle: finding.maintenanceCase?.title ?? null,
  }))

  // What the add-finding form offers: every item on both signed reports.
  const comparable = async (inspectionId: string | null): Promise<ComparableItem[]> =>
    inspectionId && kind === 'CHECK_OUT' && status === 'COMPLETED'
      ? (
          await db.inspectionItem.findMany({
            where: { room: { inspectionId, inspection: inspectionScope(agent.id) } },
            orderBy: [{ room: { order: 'asc' } }, { createdAt: 'asc' }],
            include: { room: { select: { name: true } } },
          })
        ).map((item) => ({ id: item.id, label: `${item.room.name}: ${item.name}` }))
      : []
  const checkOutItems = await comparable(id)
  const checkInItems = await comparable(inspection.baseline?.id ?? null)

  const maintenanceCases = await db.maintenanceCase.findMany({
    where: { tenancyId: inspection.tenancyId, tenancy: tenancyScope(agent.id) },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, title: true, status: true,
      responsibilityProposals: { orderBy: { createdAt: 'asc' }, select: { status: true } },
    },
  })
  const unsettledCosts = maintenanceCases.flatMap((item) => {
    const standing = costStanding(item.status, item.responsibilityProposals)
    return standing && standing !== 'AGREED' ? [{ ...item, standing }] : []
  })

  // Updates since signing, on a countersigned check-in only.
  const addenda = status === 'COMPLETED' ? await addendaWorkspace(id, agent.id) : null
  const tenantSigned = inspection.signatures.some((signature) => signature.stakeholderId === tenancy.tenantId)
  const handover = kind === 'CHECK_IN' && tenantSigned ? await inspectionHandover(id, agent.id) : null
  let defectWindow = null
  if (kind === 'CHECK_IN' && !tenantSigned) {
    try {
      const detail = await tenancyDetail(tenancy.id, agent.id)
      if (detail.moveInDefects.canEditWindow) defectWindow = detail.moveInDefects
    } catch (error) {
      // Historical inspection access can outlast active tenancy management access.
      // The domain decides whether the defect period can still be changed.
      if (!(error instanceof Error && error.message === 'Tenancy not found')) throw error
    }
  }

  // Where the inspection stands and the one thing to do next, under the header, so the
  // agent does not have to scroll a signed report's full inventory to find it.
  const itemCount = inspection.rooms.reduce((sum, room) => sum + room._count.items, 0)
  const signedCount = parties.filter((party) => party.signedAt).length
  const answers = published?.responses ?? []
  const nextStep =
    status === 'AWAITING_SIGNATURE'
      ? {
          title: w.collectingSignatures(signedCount, parties.length),
          body: w.collectingSignaturesBody,
          links: [{ href: '#signatures', label: w.goToSignatures }],
        }
      : status === 'COMPLETED' && kind === 'CHECK_IN'
        ? {
            title: w.signedByBoth,
            body: w.sendBothParties,
            links: [
              { href: '#send', label: w.sendTheReport },
              ...(inspection.checkOut
                ? [{ href: `/inspections/${inspection.checkOut.id}`, label: w.openTheCheckOut }]
                : access.scope === 'TENANCY' ? [{ href: '#check-out', label: w.startTheCheckOut }] : []),
            ],
          }
        : status === 'COMPLETED' && kind === 'CHECK_OUT'
          ? statement
            ? {
                title: w.depositStatus(
                  answers.filter((row) => row.answer === 'AGREED').length,
                  answers.filter((row) => row.answer === 'DISPUTED').length,
                  2 - answers.length,
                ),
                body: w.eachPartyAnswers,
                links: [{ href: '#comparison', label: w.goToStatement }],
              }
            : {
                title: inspection.signingClosedByAgent ? w.checkOutComplete : w.signedByBoth,
                body: w.recordWhatChanged,
                links: [{ href: '#comparison', label: w.goToComparison }],
              }
          : null

  return (
    <div className="space-y-8">
      <div>
        <Link href="/inspections" className="text-link inline-flex min-h-11 items-center text-sm">
          {w.allInspections}
        </Link>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">
              {kind === 'CHECK_IN' ? w.checkIn : w.checkOut}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {propertyLabel(tenancy.property)}, {tenancy.tenant.name}
            </p>
            {inspection.baseline && (
              <p className="mt-1 text-sm text-gray-500">
                {w.roomsCopiedFrom}{' '}
                <Link
                  href={`/inspections/${inspection.baseline.id}`}
                  className="text-link"
                >
                  {w.theCheckIn}
                </Link>
                {inspection.baseline.conductedAt &&
                  w.ofDate(formatDate(m, inspection.baseline.conductedAt, { dateStyle: 'long' }))}
                .
              </p>
            )}
          </div>
          <div className="flex w-full flex-col items-start gap-3 sm:w-auto sm:shrink-0 sm:items-end">
            <StatusBadge status={status} />
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0">
              <Link href={`/properties/${tenancy.propertyId}/settings`} className="action-secondary px-3 text-sm">{w.propertySettings}</Link>
              <Link href={`/properties/${tenancy.propertyId}/history`} className="action-secondary px-3 text-sm">{w.history}</Link>
            </div>
          </div>
        </div>
        {inspection.summary && (
          <p className="mt-4 max-w-3xl rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            {inspection.summary}
          </p>
        )}
      </div>

      <TenancyAccessPanel access={access} viewerId={agent.id} />
      <TenancyAssignmentPanel
        key={`${tenancy.id}-${access.agency?.id ?? 'personal'}-${access.leadAgent?.id ?? ''}-${access.collaborators.map((c) => c.stakeholderId).sort().join(',')}-${access.availableMembers.map((m) => m.stakeholderId).sort().join(',')}`}
        access={access}
        agencies={agencies}
      />

      {access.scope === 'TENANCY' && (
        <Link href={`/tenancies/${tenancy.id}/documents`} className="nav-row">
          <span>
            <span className="block text-sm font-medium">{w.documents}</span>
            <span className="mt-1 block text-xs font-normal text-gray-500">{w.tenancyAgreementAndOtherPrivateFiles}</span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      )}

      {kind === 'CHECK_OUT' && !inspection.baseline && priorReport && (
        <Link href={`/tenancies/${tenancy.id}/documents#prior-condition-report`} className="nav-row">
          <span>
            <span className="block text-sm font-medium">
              {priorReport.files.length > 0 ? w.openPriorConditionReport : w.attachPriorConditionReport}
            </span>
            <span className="mt-1 block text-xs font-normal text-gray-500">
              {priorReport.files[0]?.fileName ?? w.priorConditionReportBody}
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      )}

      {nextStep && (
        <div className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-3">
          <p className="text-sm font-medium text-gray-900">{nextStep.title}</p>
          <p className="mt-0.5 text-sm text-gray-600">{nextStep.body}</p>
          <div className="action-group mt-3">
            {nextStep.links.map((link) => (
              <a key={link.href} href={link.href} className="action-secondary">
                {link.label} →
              </a>
            ))}
          </div>
        </div>
      )}

      {isCapturePhase && (
        <>
          <RoomCapture
            inspectionId={id}
            rooms={rooms}
            propertyId={tenancy.propertyId}
            floorPlans={floorPlanData.floorPlans}
            canEditFloorPlans={floorPlanData.canEdit}
          />
          {allReviewed && <CompleteReviewButton inspectionId={id} roomCount={rooms.length} checkOut={kind === 'CHECK_OUT'} round={inspection.signingRound} />}
        </>
      )}

      {defectWindow && (
        <DefectWindowForm tenancyId={tenancy.id} inspectionId={id} windowDays={defectWindow.windowDays} deadline={defectWindow.deadline} country={tenancy.property.country} />
      )}

      {handover && <TenantHandoverCard handover={handover} tenantName={tenancy.tenant.name} tenantEmail={tenancy.tenant.email} />}

      {(status === 'AWAITING_SIGNATURE' || status === 'COMPLETED') && (
        <>
          {/* Read through with both parties before they sign, so open then; afterwards
              it is the record, and folded so what is left to do is in reach. */}
          <details open={status === 'AWAITING_SIGNATURE'} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm">
              <span>
                <span className="font-medium">{w.agreedInventory}</span>
                <span className="text-gray-500">
                  , {w.roomsItems(inspection.rooms.length, itemCount)}
                </span>
              </span>
              <span className="text-xs font-medium text-brand-600 group-open:hidden">{w.show}</span>
              <span className="hidden text-xs font-medium text-brand-600 group-open:inline">{w.hide}</span>
            </summary>
            <div className="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-white">
              {inspection.rooms.map((room) => (
                <AgreedRoom key={room.id} roomId={room.id} name={room.name} locale={locale} />
              ))}
            </div>
          </details>

          {((status === 'AWAITING_SIGNATURE' && (kind === 'CHECK_OUT' || signedCount === 0)) ||
            (status === 'COMPLETED' && kind === 'CHECK_OUT' && signedCount === 0 && !published && (addenda?.published.length ?? 0) === 0)) && (
            <CompleteReviewButton
              inspectionId={id}
              roomCount={rooms.length}
              checkOut={kind === 'CHECK_OUT'}
              awaiting={status === 'AWAITING_SIGNATURE'}
              canRecall={status === 'AWAITING_SIGNATURE' && signedCount === 0}
              canReopen={status === 'COMPLETED' && kind === 'CHECK_OUT' && signedCount === 0 && !published && (addenda?.published.length ?? 0) === 0}
              round={inspection.signingRound}
            />
          )}
          <section id="signatures" className="scroll-mt-4 space-y-3">
            <h2 className="text-sm font-medium">{w.signatures}</h2>
            {status === 'AWAITING_SIGNATURE' && (
              <p className="text-sm text-gray-500">
                {w.signaturesBody}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {parties.map((party) => (
                <div key={party.stakeholderId}>
                  {inspection.signingClosedByAgent && !party.signedAt
                    ? <p>{party.name}, {w.noSignatureRecorded}</p>
                    : <SignaturePad round={inspection.signingRound}
                    inspectionId={id}
                    stakeholderId={party.stakeholderId}
                    stakeholderName={party.name}
                    role={m.web.role[party.role]}
                    signedAt={party.signedAt}
                  />}
                  {!party.signedAt && !inspection.signingClosedByAgent && (
                    <SigningEmail
                      inspectionId={id}
                      stakeholderId={party.stakeholderId}
                      recipientName={party.name}
                      role={party.role}
                      address={propertyLabel(tenancy.property)}
                      reportKind={kind}
                      round={inspection.signingRound}
                      email={party.email}
                      signingEmail={party.signingEmail}
                      canSend={status === 'AWAITING_SIGNATURE'}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {status === 'COMPLETED' && (
        <div id="send" className="scroll-mt-4 space-y-8">
          <ShareReport
            inspectionId={id}
            shareToken={inspection.shareToken}
            address={propertyLabel(tenancy.property)}
            reportKind={kind}
          />
          <DownloadPdf inspectionId={id} />
        </div>
      )}

      {addenda && <AddendaPanel checkOut={kind === 'CHECK_OUT'} inspectionId={id} {...addenda} />}

      {status === 'COMPLETED' && kind === 'CHECK_IN' && (access.scope === 'TENANCY' || inspection.checkOut) && (
        <div id="check-out" className="scroll-mt-4">
          <CheckOutButton baselineId={id} existingCheckOutId={inspection.checkOut?.id ?? null} />
        </div>
      )}

      {kind === 'CHECK_OUT' && status === 'COMPLETED' && (
        <section id="comparison" className="scroll-mt-4 space-y-3">
          <h2 className="text-sm font-medium">{w.comparison}</h2>
          {unsettledCosts.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
              <p className="font-medium text-amber-900">
                {w.unsettledCosts(unsettledCosts.length)}
              </p>
              <p className="mt-1 text-amber-800">
                {w.settleInApp}
              </p>
              <ul className="mt-3 space-y-1">
                {unsettledCosts.map((item) => (
                  <li key={item.id} className="flex justify-between gap-4">
                    <span className="text-gray-900">{item.title}</span>
                    <span className="shrink-0 text-amber-800">{standingLabel(w)[item.standing]}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <FindingsPanel
            inspectionId={id}
            findings={findings}
            depositAmount={recordedAmount(tenancy.deposit, tenancy.depositEntered) ?? (snapshot?.depositConfirmed ? snapshot.deposit ?? null : null)}
            country={tenancy.property.country}
            publishedVersion={inspection.assessments[0]?.version ?? null}
            maintenanceCases={maintenanceCases}
            checkOutItems={checkOutItems}
            checkInItems={checkInItems}
          />
          {published && statement && (
            <div className="space-y-3">
              <DepositStatementView
                statement={statement}
                findingCount={statement.findingCount}
                responses={published.responses}
                tenancy={tenancy}
              />
              {[
                { id: tenancy.landlordId, name: tenancy.landlord.name, role: m.party.LANDLORD },
                { id: tenancy.tenantId, name: tenancy.tenant.name, role: m.party.TENANT },
              ]
                .filter((party) => !published.responses.some((response) => response.stakeholderId === party.id))
                .map((party) => (
                  <DepositStatementAnswer
                    key={party.id}
                    inspectionId={id}
                    version={published.version}
                    inPerson={{ stakeholderId: party.id, name: party.name, role: party.role }}
                  />
                ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

const standingLabel = (w: Messages['pwa']) => ({
  PENDING: w.waitingForAnswer,
  DISPUTED: w.disputed,
  NOT_PROPOSED: w.nobodyProposed,
})

async function AgreedRoom({ roomId, name, locale }: { roomId: string; name: string; locale: Locale }) {
  const w = messages(locale).pwa
  const items = await db.inspectionItem.findMany({
    where: { roomId },
    orderBy: { createdAt: 'asc' },
  })

  return (
    <div>
      <h3 className="border-t border-gray-200 bg-gray-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 first:border-t-0">
        {name}
      </h3>
      {items.map((item) => (
        // Stacked on a phone, one row from sm up, same as the review editor.
        <div
          key={item.id}
          className="grid grid-cols-1 gap-x-4 gap-y-1 border-t border-gray-100 px-4 py-2.5 text-sm sm:grid-cols-12 sm:items-baseline"
        >
          <span className="sm:col-span-4">
            <span className="font-medium">{item.name}</span>
            {item.identifier && (
              <span className="mt-0.5 block break-all font-mono text-xs text-gray-500">
                {item.identifier}
              </span>
            )}
          </span>
          <span className="text-xs text-gray-500 sm:col-span-2">{w.condition(item.condition)}</span>
          <span className="text-gray-600 sm:col-span-6">
            {item.meterReading ? w.readingValue(item.meterReading) : item.notes}
          </span>
        </div>
      ))}
    </div>
  )
}
