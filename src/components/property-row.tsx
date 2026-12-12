import Link from 'next/link'
import type { PropertyStage, propertyWork } from '@/lib/property-work'
import {
  compactStageLabel,
  leaseCountdown,
  propertyDisplayAddress,
} from '@/lib/property-display'
import { PropertyCover } from '@/components/property-cover'

export type PropertyRowItem = Awaited<ReturnType<typeof propertyWork>>[number]

function stageBadgeStyles(stage: PropertyStage, trashed: boolean, archived: boolean, live: boolean) {
  if (trashed) return { label: 'Deleted', className: 'bg-[#f5f5f7] text-[#52525b]' }
  if (archived) return { label: 'Archived', className: 'bg-[#f5f5f7] text-[#52525b]' }
  if (live) return { label: 'Live', className: 'bg-emerald-50 text-emerald-700' }

  const className = stage === 'RUNNING'
    ? 'bg-emerald-50 text-emerald-700'
    : stage === 'PRE_LEASE' || stage === 'CHECK_IN_AWAITING' || stage === 'CHECK_OUT_AWAITING'
      ? 'bg-[#fde8f1] text-brand-700'
      : stage === 'ENDED'
        ? 'bg-[#f5f5f7] text-[#52525b]'
        : 'bg-amber-50 text-amber-800'

  return { label: compactStageLabel(stage, stage), className }
}

function rowDetail(property: PropertyRowItem, trashed: boolean, archived: boolean, attentionLabels: string[]): {
  text: string | null
  urgent: boolean
  consumedAttention: boolean
} {
  if (trashed) return { text: 'Recently deleted', urgent: false, consumedAttention: false }
  if (archived) return { text: property.stageLabel, urgent: false, consumedAttention: false }
  if (property.listingPublished) {
    const views = `${property.listingViews} ${property.listingViews === 1 ? 'view' : 'views'}`
    const enquiries = property.listingEnquiries > 0
      ? `, ${property.listingEnquiries} ${property.listingEnquiries === 1 ? 'enquiry' : 'enquiries'}`
      : ''
    return { text: `${views}${enquiries}`, urgent: false, consumedAttention: false }
  }
  if (property.stage === 'PRE_LEASE') {
    if (property.marketingPhotoCount > 0) {
      return {
        text: `${property.marketingPhotoCount} ${property.marketingPhotoCount === 1 ? 'photo' : 'photos'} ready`,
        urgent: false,
        consumedAttention: false,
      }
    }
    return { text: 'Add photos or tenancy', urgent: false, consumedAttention: false }
  }
  if (property.nextStep && property.nextStep !== property.stageLabel) {
    return { text: property.nextStep, urgent: false, consumedAttention: false }
  }
  if (attentionLabels.length === 1) {
    return { text: attentionLabels[0]!, urgent: true, consumedAttention: true }
  }
  const meta = [property.tenant || null, property.agencyName ?? 'Personal', property.leadAgentName]
    .filter(Boolean)
    .join(', ')
  return { text: meta || null, urgent: false, consumedAttention: false }
}

export function PropertyRow({
  property,
  intl,
  restoreBefore,
  now,
}: {
  property: PropertyRowItem
  intl: string
  restoreBefore: (date: string) => string
  now: Date
}) {
  const trashed = property.state === 'TRASHED'
  const archived = !trashed && property.state === 'ARCHIVED'
  const badge = stageBadgeStyles(property.stage, trashed, archived, property.listingPublished)
  const lease = !trashed && property.stage !== 'ENDED'
    ? leaseCountdown(property.startDate, property.endDate, now)
    : null

  const attentionLabels = [
    property.attention.openRepairs > 0
      ? `${property.attention.openRepairs} open ${property.attention.openRepairs === 1 ? 'repair' : 'repairs'}`
      : null,
    property.attention.pendingUpdates > 0
      ? `${property.attention.pendingUpdates} ${property.attention.pendingUpdates === 1 ? 'update' : 'updates'} to acknowledge`
      : null,
    property.attention.depositAnswersMissing > 0
      ? `Deposit: ${property.attention.depositAnswersMissing} ${property.attention.depositAnswersMissing === 1 ? 'answer' : 'answers'} pending`
      : null,
  ].filter((value): value is string => Boolean(value))

  const detail = rowDetail(property, trashed, archived, attentionLabels)
  const extraAttention = detail.consumedAttention ? [] : attentionLabels

  return (
    <li>
      <Link
        href={trashed ? `/properties/${property.id}/settings` : `/properties/${property.id}`}
        className="flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#f8f8fa] sm:px-5"
      >
        <PropertyCover
          url={property.coverUrl}
          address={property.address}
          seed={`${property.id}|${property.address}`}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-[15px] font-semibold tracking-tight text-ink">
              {propertyDisplayAddress(property.address)}
            </p>
            {lease && (
              <span
                className={`shrink-0 text-xs font-medium tabular-nums ${lease.urgent ? 'text-amber-700' : 'text-[#6b7280]'}`}
              >
                {lease.label}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${badge.className}`}>
              {badge.label}
            </span>
            {detail.text && (
              <span
                className={`min-w-0 truncate text-[13px] font-medium ${detail.urgent ? 'text-amber-700' : 'text-[#52525b]'}`}
              >
                {detail.text}
              </span>
            )}
          </div>

          {extraAttention.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {extraAttention.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800"
                >
                  {label}
                </span>
              ))}
            </div>
          )}

          {property.trashExpiresAt && (
            <p className="mt-1.5 text-xs font-medium text-red-700">
              {restoreBefore(
                new Date(property.trashExpiresAt).toLocaleDateString(intl, {
                  dateStyle: 'long',
                  timeZone: 'Asia/Singapore',
                }),
              )}
            </p>
          )}
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className="h-4 w-4 shrink-0 text-gray-400"
        >
          <path
            d="M6 3.5L10.5 8 6 12.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Link>
    </li>
  )
}
