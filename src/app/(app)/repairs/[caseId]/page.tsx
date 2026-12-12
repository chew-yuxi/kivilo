import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStakeholder } from '@/lib/auth'
import { shortMoney } from '@/lib/country'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import { maintenanceCaseDetail } from '@/lib/maintenance'
import { propertyDisplayAddress } from '@/lib/property-display'
import { RepairCaseActions, RepairEvidenceUpload, RepairNoteForm } from '@/components/repair-case-actions'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Repair details',
}

const CATEGORY_LABELS: Record<string, string> = {
  APPLIANCE: 'Appliance',
  PLUMBING: 'Plumbing',
  LOCKSMITH: 'Locksmith',
  ELECTRICAL: 'Electrical',
  AIR_CONDITIONING: 'Air conditioning',
  STRUCTURAL: 'Structural',
  PEST: 'Pest control',
  OTHER: 'General repair',
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  REPORTED: { label: 'Reported', className: 'bg-amber-50 text-amber-800' },
  ACKNOWLEDGED: { label: 'Acknowledged', className: 'bg-[#fde8f1] text-brand-700' },
  SCHEDULED: { label: 'Scheduled', className: 'bg-sky-50 text-sky-800' },
  AWAITING_CONFIRMATION: { label: 'Awaiting confirmation', className: 'bg-violet-50 text-violet-800' },
  RESOLVED: { label: 'Resolved', className: 'bg-emerald-50 text-emerald-700' },
  CLOSED_NO_ACTION: { label: 'Closed', className: 'bg-[#f5f5f7] text-[#52525b]' },
}

const EVIDENCE_PURPOSE_LABELS: Record<string, string> = {
  BEFORE: 'Before',
  AFTER: 'After',
  RECEIPT: 'Receipt',
}

function formatDateTime(iso: string, intl: string): string {
  return new Date(iso).toLocaleString(intl, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Singapore',
  })
}

function eventHeading(event: {
  kind: string
  metadata: unknown
}): string {
  const meta =
    event.metadata && typeof event.metadata === 'object'
      ? (event.metadata as Record<string, unknown>)
      : null
  switch (event.kind) {
    case 'REPORTED':
      return 'Reported repair'
    case 'STATUS_CHANGED': {
      const to = typeof meta?.to === 'string' ? STATUS_BADGE[meta.to]?.label ?? meta.to : 'Updated'
      return `Status changed to ${to}`
    }
    case 'VISIT_RECORDED':
      return meta?.completed ? 'Recorded completed repair visit' : 'Scheduled repair visit'
    case 'VERIFICATION':
      return 'Confirmed repair fixed'
    case 'REOPENED':
      return 'Marked repair as not fixed'
    case 'RESPONSIBILITY_PROPOSED':
      return typeof meta?.summary === 'string' ? `Proposed cost split: ${meta.summary}` : 'Proposed cost split'
    case 'RESPONSIBILITY_ACCEPTED':
      return typeof meta?.summary === 'string' ? `Accepted cost split: ${meta.summary}` : 'Accepted cost split'
    case 'RESPONSIBILITY_REJECTED':
      return 'Declined cost split proposal'
    case 'RESPONSIBILITY_WITHDRAWN':
      return 'Withdrew cost split proposal'
    case 'COMMENT':
      return 'Added note'
    default:
      return event.kind.toLowerCase().replaceAll('_', ' ')
  }
}

export default async function RepairDetailPage({ params }: PageProps<'/repairs/[caseId]'>) {
  const actor = await requireStakeholder()
  const { caseId } = await params
  const locale = await requestLocale(actor)
  const m = messages(locale)

  let detail: Awaited<ReturnType<typeof maintenanceCaseDetail>>
  try {
    detail = await maintenanceCaseDetail(caseId, actor.id)
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) {
      notFound()
    }
    throw error
  }

  const statusMeta = STATUS_BADGE[detail.status] ?? {
    label: detail.status.toLowerCase().replaceAll('_', ' '),
    className: 'bg-[#f5f5f7] text-[#52525b]',
  }
  const categoryLabel = CATEGORY_LABELS[detail.category] ?? detail.category.toLowerCase()
  const displayAddress = propertyDisplayAddress(detail.property)
  const pendingVisit = [...detail.visits]
    .reverse()
    .find((visit) => visit.completedAt !== null && visit.verification === null)
  const completedVisits = detail.visits
    .filter((visit) => visit.completedAt !== null)
    .map((visit) => ({
      id: visit.id,
      label: `Completed ${formatDateTime(visit.completedAt!, m.intl)}`,
    }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/repairs"
          className="text-link inline-flex min-h-11 items-center text-sm font-medium"
        >
          Back to repairs
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {detail.role === 'AGENT' ? (
            <Link
              href={`/properties/${detail.propertyId}`}
              className="text-link inline-flex min-h-11 items-center text-sm font-medium"
            >
              View property
            </Link>
          ) : (
            <Link
              href={`/tenancies/${detail.tenancyId}/documents`}
              className="text-link inline-flex min-h-11 items-center text-sm font-medium"
            >
              Tenancy documents
            </Link>
          )}
        </div>
      </div>

      <header className="space-y-2">
        <p className="text-sm font-medium text-[#52525b]">{displayAddress}</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{detail.title}</h1>
          <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold ${statusMeta.className}`}>
            {statusMeta.label}
          </span>
          {detail.priority === 'SAFETY_EMERGENCY' && (
            <span className="inline-flex items-center rounded-md bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
              Safety emergency
            </span>
          )}
          {detail.priority === 'URGENT' && (
            <span className="inline-flex items-center rounded-md bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
              Urgent
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#52525b]">
          <span>
            {detail.propertyAsset ? `${detail.propertyAsset.name} (${categoryLabel})` : categoryLabel}
          </span>
          <span>Reported by {detail.reportedBy.name}</span>
          <span className="tabular-nums">{formatDateTime(detail.createdAt, m.intl)}</span>
        </div>
      </header>

      <RepairCaseActions
        caseId={detail.id}
        status={detail.status}
        currency={detail.currency}
        minorRepairCap={detail.responsibility.minorRepairCap}
        canManage={detail.canManage}
        canLogVisit={detail.canLogVisit}
        canVerify={detail.canVerify}
        pendingVisitId={pendingVisit?.id ?? null}
        responsibility={{
          arrangedBy: detail.responsibility.arrangedBy,
          pending: detail.responsibility.pending
            ? {
                id: detail.responsibility.pending.id,
                summary: detail.responsibility.pending.summary,
                basis: detail.responsibility.pending.basis,
                reason: detail.responsibility.pending.reason,
                proposedByName: detail.responsibility.pending.proposedBy.name,
                clauseRef: detail.responsibility.pending.clauseRef,
              }
            : null,
          canPropose: detail.responsibility.canPropose,
          canAnswer: detail.responsibility.canAnswer,
          canWithdraw: detail.responsibility.canWithdraw,
        }}
      />

      <section className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4">
        <h2 className="text-base font-semibold text-ink">Issue description</h2>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#374151]">
          {detail.description}
        </p>

        {detail.resolutionReason && (
          <div className="rounded-xl border border-black/[0.08] bg-[#f8f8fa] px-4 py-3 text-sm text-[#374151]">
            <span className="font-semibold text-ink">Closure note: </span>
            {detail.resolutionReason}
          </div>
        )}

        <dl className="grid gap-4 border-t border-black/[0.06] pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-[#52525b]">Minor repair cap</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-ink">
              {detail.responsibility.minorRepairCap
                ? shortMoney(detail.responsibility.minorRepairCap, detail.country)
                : 'Not set'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#52525b]">Arranged by</dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              {detail.responsibility.arrangedBy === 'TENANT' ? 'Tenant' : 'Landlord'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#52525b]">Cost split</dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              {detail.responsibility.agreement
                ? 'Agreed'
                : detail.responsibility.pending
                  ? 'Pending answer'
                  : 'Not proposed'}
            </dd>
          </div>
        </dl>

        {detail.responsibility.agreement && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Agreed cost split
            </p>
            <p className="text-sm font-semibold text-ink">{detail.responsibility.agreement.summary}</p>
            <p className="text-sm text-[#374151]">
              {detail.responsibility.agreement.reason}
              {detail.responsibility.agreement.clauseRef
                ? ` (${detail.responsibility.agreement.clauseRef})`
                : ''}
            </p>
            {detail.responsibility.shares && Number(detail.responsibility.shares.total) > 0 && (
              <p className="text-xs font-medium text-emerald-900 tabular-nums">
                Recorded total: {shortMoney(detail.responsibility.shares.total, detail.country)} (Tenant:{' '}
                {shortMoney(detail.responsibility.shares.tenant, detail.country)}, Landlord:{' '}
                {shortMoney(detail.responsibility.shares.landlord, detail.country)})
              </p>
            )}
          </div>
        )}
        <RepairEvidenceUpload caseId={detail.id} completedVisits={completedVisits} />
      </section>

      <section className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Visits</h2>
          <span className="text-xs text-[#52525b] tabular-nums">
            {detail.visits.length} {detail.visits.length === 1 ? 'visit' : 'visits'}
          </span>
        </div>
        {detail.visits.length === 0 ? (
          <p className="text-sm text-[#52525b]">No contractor visits recorded yet.</p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {detail.visits.map((visit) => (
              <li key={visit.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink tabular-nums">
                    {visit.completedAt
                      ? `Completed ${formatDateTime(visit.completedAt, m.intl)}`
                      : visit.scheduledAt
                        ? `Scheduled ${formatDateTime(visit.scheduledAt, m.intl)}`
                        : 'Visit recorded'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {visit.cost && (
                      <span className="text-sm font-semibold tabular-nums text-ink">
                        {shortMoney(visit.cost, detail.country)}
                      </span>
                    )}
                    {visit.verification && (
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                          visit.verification.outcome === 'FIXED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {visit.verification.outcome === 'FIXED' ? 'Confirmed fixed' : 'Not fixed'}
                      </span>
                    )}
                  </div>
                </div>
                {visit.provider && (
                  <p className="text-xs text-[#52525b]">Provider: {visit.provider.name}</p>
                )}
                {visit.notes && <p className="text-sm text-[#374151]">{visit.notes}</p>}
                {visit.verification?.note && (
                  <p className="text-xs text-[#52525b]">
                    Verification note: {visit.verification.note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Evidence</h2>
          <span className="text-xs text-[#52525b] tabular-nums">
            {detail.evidence.length} {detail.evidence.length === 1 ? 'file' : 'files'}
          </span>
        </div>
        {detail.evidence.length === 0 ? (
          <p className="text-sm text-[#52525b]">No photos or receipts attached yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {detail.evidence.map((item) => {
              const isImage = item.mimeType.startsWith('image/')
              const purposeLabel = EVIDENCE_PURPOSE_LABELS[item.purpose] ?? item.purpose
              return (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group overflow-hidden rounded-xl border border-black/[0.08] bg-[#f8f8fa] transition-colors hover:bg-[#f1f1f4]"
                >
                  {isImage ? (
                    <div className="aspect-[4/3] w-full bg-[#e6e6eb]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.posterUrl ?? item.url}
                        alt={item.note ?? `${purposeLabel} evidence`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-[4/3] items-center justify-center bg-[#ececf0] px-4 text-center text-sm font-medium text-ink">
                      Download {item.mimeType === 'application/pdf' ? 'PDF receipt' : 'video'}
                    </div>
                  )}
                  <div className="p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">{purposeLabel}</span>
                      <span className="text-[#52525b] tabular-nums">
                        {formatDateTime(item.createdAt, m.intl)}
                      </span>
                    </div>
                    {item.note && (
                      <p className="text-xs text-[#374151] line-clamp-2">{item.note}</p>
                    )}
                  </div>
                </a>
              )
            })}
          </div>
        )}
        <RepairEvidenceUpload caseId={detail.id} completedVisits={completedVisits} />
      </section>

      <section className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4">
        <h2 className="text-base font-semibold text-ink">Timeline and notes</h2>
        <ol className="space-y-4">
          {detail.events.map((event) => (
            <li key={event.id} className="border-l-2 border-black/[0.1] pl-4 space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-ink">{eventHeading(event)}</p>
                <span className="text-xs text-[#52525b] tabular-nums">
                  {formatDateTime(event.createdAt, m.intl)}
                </span>
              </div>
              {event.actor && (
                <p className="text-xs text-[#52525b]">{event.actor.name}</p>
              )}
              {event.body && (
                <p className="whitespace-pre-wrap text-sm text-[#374151]">{event.body}</p>
              )}
            </li>
          ))}
        </ol>

        <RepairNoteForm caseId={detail.id} />
      </section>
    </div>
  )
}
