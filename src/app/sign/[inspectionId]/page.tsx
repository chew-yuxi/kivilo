import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { db } from '@/lib/db'
import { currentStakeholder, signingPartyScope } from '@/lib/auth'
import { KiviloMark } from '@/components/kivilo-mark'
import { signOwnReport } from '@/lib/actions'
import { reportInclude } from '@/lib/report'
import { reportFingerprint, shortFingerprint } from '@/lib/report-fingerprint'
import { ReportDocument } from '@/components/report-document'
import { SignatureCanvas } from '@/components/signature-pad'
import { SignOut } from '@/components/sign-out'
import { DepositStatementAnswer } from '@/components/deposit-statement-answer'
import { assessmentSnapshotSchema, depositStatement } from '@/lib/assessment-schema'
import { formatDate, messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: messages(await requestLocale(await currentStakeholder())).web.sign.pageTitle,
    robots: { index: false, follow: false, nocache: true },
  }
}

/// Where the "please review and sign" email lands. The link is not a credential: it
/// names the report and suggests an address, and the visitor must sign in as the
/// landlord or tenant before seeing anything. Outside `(app)`, like a shared report, so
/// it is a document with no install prompt or upload queue.
export default async function SignPage({ params, searchParams }: PageProps<'/sign/[inspectionId]'>) {
  const { inspectionId } = await params
  const { email, round } = await searchParams
  const invited = typeof email === 'string' ? email : null
  const here = `/sign/${inspectionId}`
  const invitationRound = typeof round === 'string' ? round : invited ? '0' : null
  const destination = invitationRound === null ? here : here + '?' + new URLSearchParams({ round: invitationRound })
  const login = `/login?${new URLSearchParams({ next: destination, ...(invited && { email: invited }) })}`

  const signer = await currentStakeholder()
  if (!signer) redirect(login)
  const locale = await requestLocale(signer)
  const m = messages(locale)
  const w = m.pwa
  const words = m.web.sign

  const inspection = await db.inspection.findFirst({
    where: signingPartyScope(inspectionId, signer.id),
    include: reportInclude,
  })
  // Someone else's report, one not yet sent, and one that never existed all read the
  // same, so the page cannot be used to find out which ids are real.
  if (!inspection) {
    return (
      <div lang={locale} className="mx-auto max-w-md px-6 py-24 text-center">
        <Brand />
        <h1 className="mt-6 text-lg font-semibold">{words.nothingTitle}</h1>
        <p className="mt-2 text-sm text-gray-600">{words.nothingBody(signer.email ?? words.thisAccount)}</p>
        <div className="mt-6 flex justify-center">
          <SignOut email={null} then={login} locale={locale} />
        </div>
      </div>
    )
  }

  const { tenancy, signingRound } = inspection
  const role = tenancy.landlordId === signer.id ? 'LANDLORD' : 'TENANT'
  const mine = inspection.signatures.find((signature) => signature.stakeholderId === signer.id)
  const other = role === 'LANDLORD' ? tenancy.tenant : tenancy.landlord
  if (inspection.status === 'AWAITING_SIGNATURE' && invitationRound !== null && invitationRound !== String(inspection.signingRound)) {
    return (
      <main lang={locale} className="mx-auto max-w-md px-6 py-24 text-center">
        <Brand />
        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
          <h1 className="text-lg font-semibold">{w.recalledRequest}</h1>
          <p className="mt-2 text-sm text-gray-600">{w.openLatestRequest}</p>
        </div>
      </main>
    )
  }
  const awaitingMe = inspection.status === 'AWAITING_SIGNATURE' && !mine
  const kind = m.web.kind[inspection.kind]
  const roleLabel = m.web.role[role]
  // The latest published assessment's deposit statement, while this party has not
  // answered it. Only a completed check-out has one.
  const published = inspection.status === 'COMPLETED' ? inspection.assessments[0] : undefined
  const statementToAnswer =
    published &&
    depositStatement(assessmentSnapshotSchema.parse(published.snapshot)) &&
    !published.responses.some((response) => response.stakeholderId === signer.id)
      ? published
      : null

  return (
    <div className="mx-auto max-w-3xl">
      <div lang={locale} className="contents">
      <header className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-10 print:hidden">
        <Brand />
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-gray-500">
          <span className="min-w-0 max-w-full break-all">{m.web.signedInAs(signer.email ?? signer.name)}</span>
          <SignOut email={null} then={login} locale={locale} />
        </div>
      </header>

      <div className="mx-5 mt-5 rounded-lg border px-4 py-3 text-sm sm:mx-10 print:hidden">
        {awaitingMe && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>
              <span className="font-medium">{words.awaitingLead}</span> {words.awaitingBody(kind, roleLabel)}
            </p>
            <a href="#sign-section" className="action-primary shrink-0 sm:w-auto">
              Jump to sign
            </a>
          </div>
        )}
        {inspection.status === 'AWAITING_SIGNATURE' && mine && (
          <p>
            <span className="font-medium">{words.signedLead}</span>{' '}
            {words.signedBody(formatDate(m, mine.signedAt, { dateStyle: 'medium', timeStyle: 'short' }), other.name)}
          </p>
        )}
        {statementToAnswer && (
          <p className="mb-2">
            <span className="font-medium">{words.statementLead}</span> {words.statementBody}
          </p>
        )}
        {inspection.signingClosedByAgent && <p>{w.checkOutComplete}. {w.noMoreSignatures}</p>}
        {inspection.status === 'COMPLETED' && !inspection.signingClosedByAgent && (
          <p>
            <span className="font-medium">{words.completedLead}</span> {words.completedBody(Boolean(signer.email))}
          </p>
        )}
      </div>

      {role === 'TENANT' && mine && inspection.kind === 'CHECK_IN' && (
        <p className="mx-5 mt-4 text-sm sm:mx-10 print:hidden">
          <Link href={`/handover/${inspectionId}`} className="font-medium text-brand-700 underline">{words.handoverLink}</Link>
        </p>
      )}

      {role === 'LANDLORD' && mine && (
        <div className="mx-5 mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm sm:mx-10 print:hidden">
          <p className="font-semibold text-gray-900">Keep your property records in Kivilo</p>
          <p className="mt-1 text-gray-600">
            Sign in free with {signer.email ?? 'this email'} in the Kivilo app to track this property, repairs, and tenancy documents under <span className="font-medium text-gray-900">Homes I own</span>.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <a
              href="https://apps.apple.com/app/id6821514302?ct=sign_landlord&mt=8"
              target="_blank"
              rel="noopener noreferrer"
              className="action-secondary sm:w-auto"
            >
              {m.web.handover.ios}
            </a>
            <a
              href="https://play.google.com/store/apps/details?id=one.kivilo.kivilo&referrer=utm_source%3Dsign_landlord"
              target="_blank"
              rel="noopener noreferrer"
              className="action-secondary sm:w-auto"
            >
              {m.web.handover.android}
            </a>
          </div>
        </div>
      )}
      </div>

      <p className="mx-5 mt-4 text-sm sm:mx-10 print:hidden">
        <Link href={`/tenancies/${tenancy.id}/documents`} className="font-medium text-brand-700 underline">{w.documents}</Link>
        <span className="ml-2 text-gray-500">{w.tenancyAgreementAndOtherPrivateFiles}</span>
      </p>

      <ReportDocument
        inspection={inspection}
        pdfHref={inspection.status === 'COMPLETED' ? `${here}/pdf` : null}
      />

      {statementToAnswer && (
        <section lang={locale} className="space-y-3 px-5 pb-12 sm:px-10 print:hidden">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{words.answerHeading}</h2>
          <DepositStatementAnswer inspectionId={inspectionId} version={statementToAnswer.version} locale={locale} />
        </section>
      )}

      {awaitingMe && (
        <section id="sign-section" lang={locale} className="scroll-mt-6 space-y-3 px-5 pb-12 sm:px-10 print:hidden">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{words.signatureHeading}</h2>
          <p className="text-sm text-gray-600">
            {words.agreementBefore}{' '}
            <span className="font-mono">{shortFingerprint(await reportFingerprint(db, inspectionId))}</span>
            {words.agreementAfter}
          </p>
          <SignatureCanvas
            label={
              <>
                {signer.name} <span className="font-normal text-gray-500">({roleLabel})</span>
              </>
            }
            onSign={async (imageData) => {
              'use server'
              await signOwnReport(inspectionId, imageData, signingRound)
            }}
            locale={locale}
          />
        </section>
      )}
    </div>
  )
}

function Brand() {
  return (
    <a
      href="https://kivilo.app"
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center justify-center gap-2 text-ink hover:opacity-80"
    >
      <KiviloMark size={24} />
      <span className="text-sm font-semibold tracking-tight">Kivilo</span>
    </a>
  )
}
