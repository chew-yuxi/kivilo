import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { KiviloMark } from '@/components/kivilo-mark'
import { SignOut } from '@/components/sign-out'
import { CeaAgreementSigner } from '@/components/cea-agreement-signer'
import { currentStakeholder } from '@/lib/auth'
import {
  extractInitials,
  matchingClientSlotsForStakeholder,
  serializeAgencyAgreement,
} from '@/lib/cea/agency-agreements'
import {
  CEA_FORMS,
  formatCeaDate,
  formatSgtCeaDate,
  stripLeadingPer,
  stripTrailingRenewal,
  stripTrailingRent,
} from '@/lib/cea/statutory-text'
import { db } from '@/lib/db'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Sign Estate Agency Agreement | Kivilo',
  robots: { index: false, follow: false, nocache: true },
}

/// Public OTP own-account signing page for CEA Prescribed Estate Agency Agreements
/// (Forms 3, 4, 7, 8). The link is not a credential: visitors sign in with their own
/// verified email OTP before viewing or signing.
export default async function SignCeaAgreementPage({
  params,
  searchParams,
}: {
  params: Promise<{ agreementId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { agreementId } = await params
  const sp = await searchParams
  const invited = typeof sp.email === 'string' ? sp.email : null
  const roundParam = typeof sp.round === 'string' ? sp.round : null
  const here = `/sign/cea/${agreementId}`
  const destination = roundParam ? `${here}?${new URLSearchParams({ round: roundParam })}` : here
  const login = `/login?${new URLSearchParams({ next: destination, ...(invited && { email: invited }) })}`

  const signer = await currentStakeholder()
  if (!signer) redirect(login)
  const locale = await requestLocale(signer)

  const row = await db.ceaAgencyAgreement.findFirst({
    where: {
      id: agreementId,
      status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
      property: { trashedAt: null },
    },
    include: {
      tenancy: { select: { landlordId: true, tenantId: true } },
    },
  })

  const matchedSlots =
    row && signer.id !== row.agentId ? matchingClientSlotsForStakeholder(row, signer) : []
  if (!row || matchedSlots.length === 0) {
    return (
      <div lang={locale} className="mx-auto max-w-md px-6 py-24 text-center">
        <Brand />
        <h1 className="mt-6 text-lg font-semibold text-gray-900">Nothing to sign here</h1>
        <p className="mt-2 text-sm text-gray-600">
          We could not find an active estate agency agreement for {signer.email ?? 'this account'}.
          Check that you signed in with the email address your property agent sent the request to.
        </p>
        <div className="mt-6 flex justify-center">
          <SignOut email={null} then={login} locale={locale} />
        </div>
      </div>
    )
  }

  if (row.status === 'AWAITING_SIGNATURE' && roundParam !== String(row.signingRound)) {
    return (
      <main lang={locale} className="mx-auto max-w-md px-6 py-24 text-center">
        <Brand />
        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-gray-900">This signing link was replaced</h1>
          <p className="mt-2 text-sm text-gray-600">
            Your agent updated or recalled the request, or the link is incomplete. Open the latest link sent to your email.
          </p>
        </div>
      </main>
    )
  }

  const agreement = serializeAgencyAgreement(row)
  const form = CEA_FORMS[agreement.formCode]
  const p = agreement.payload
  // Official CEA Form 7 prints (5) on Name of Estate Agent; Forms 3, 4, and 8 print (4).
  const estateAgentNote = form.formCode === 'FORM_7' ? '(5)' : '(4)'
  const idNote = `(${form.signaturePage.idNoteNumber})`
  const signedSlotMap = new Map(agreement.clientSignatures.map((sig) => [sig.slot, sig]))
  const nextUnsignedSlot = matchedSlots.find((c) => !signedSlotMap.has(c.slot)) ?? null
  const awaitingMe = agreement.status === 'AWAITING_SIGNATURE' && nextUnsignedSlot !== null
  const allMySlotsSigned = matchedSlots.every((c) => signedSlotMap.has(c.slot))

  return (
    <div lang={locale} className="mx-auto max-w-3xl pb-16">
      <header className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-10">
        <Brand />
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-gray-500">
          <span className="min-w-0 max-w-full break-all">Signed in as {signer.email ?? signer.name}</span>
          <SignOut email={null} then={login} locale={locale} />
        </div>
      </header>

      <div className="mx-5 mt-5 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm sm:mx-10">
        {awaitingMe && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-gray-800">
              <span className="font-semibold text-gray-900">Ready for your signature.</span>{' '}
              Review the prescribed CEA Form {form.formNumber} agreement below and sign as {form.clientLabel} ({nextUnsignedSlot.slot}).
            </p>
            <a href="#sign-section" className="action-primary shrink-0 sm:w-auto">
              Jump to sign
            </a>
          </div>
        )}
        {agreement.status === 'AWAITING_SIGNATURE' && allMySlotsSigned && (
          <p className="text-gray-800">
            <span className="font-semibold text-gray-900">Your signature is recorded.</span>{' '}
            Waiting for the remaining parties to finish signing. You will receive your signed PDF copy by email immediately upon completion.
          </p>
        )}
        {agreement.status === 'COMPLETED' && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-emerald-900">
              <span className="font-semibold">Agreement completed.</span>{' '}
              All parties have signed. Document fingerprint:{' '}
              <span className="font-mono text-xs">{agreement.contentHash?.slice(0, 16)}</span>.
            </p>
            <a
              href={`/sign/cea/${agreement.id}/pdf`}
              className="action-primary shrink-0 sm:w-auto"
            >
              Download signed PDF
            </a>
          </div>
        )}
      </div>

      {/* Verbatim Statutory Agreement Document */}
      <article className="mx-5 mt-6 space-y-6 rounded-xl border border-gray-200 bg-white p-6 text-sm leading-relaxed text-gray-800 sm:mx-10 sm:p-8">
        <div className="border-b border-gray-200 pb-4 text-center">
          <p className="text-xs font-medium text-gray-500">{form.headerLine}</p>
          <h1 className="mt-2 text-base font-bold text-gray-950">
            {form.titleLines.join(' ')}
          </h1>
          {form.exclusive && form.renewalSubtitleSuffix && (
            <p className="mt-1 text-xs font-semibold text-gray-900">
              *(1){' '}
              {!agreement.isRenewalAgreement ? (
                <span className="font-bold text-gray-950">ORIGINAL</span>
              ) : (
                <del className="font-normal text-gray-400">ORIGINAL</del>
              )}
              {' / '}
              {agreement.isRenewalAgreement ? (
                <span className="font-bold text-gray-950">
                  {stripTrailingRenewal(agreement.renewalOrdinal ?? '') || '____________'}(2){' '}
                  {form.renewalSubtitleSuffix}
                </span>
              ) : (
                <del className="font-normal text-gray-400">
                  ____________(2) {form.renewalSubtitleSuffix}
                </del>
              )}
            </p>
          )}
        </div>

        <p>
          {form.preamble.beforeNote}({form.preamble.noteNumber}){form.preamble.afterNote}
        </p>
        <p className="text-xs text-gray-600">{form.generalNote}</p>

        {/* Clause 1 */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">1. {form.clauseTitles[1]}</h2>
          <p>
            Agreement Date: <span className="font-semibold tabular-nums">{formatCeaDate(agreement.agreementDate)}</span> (dd/mm/yyyy)
          </p>
          <div className="space-y-2">
            {p.clients.map((client) => (
              <div key={client.slot} className="rounded-md border border-gray-100 bg-gray-50 p-3">
                <p>
                  <span className="font-semibold">{form.clientLabel} ({client.slot}) Name:</span> {client.name}
                </p>
                <p>
                  <span className="font-semibold">NRIC No.({form.signaturePage.idNoteNumber}):</span>{' '}
                  <span className="font-mono">{client.idNumberMasked}</span>
                </p>
                <p>
                  <span className="font-semibold">Address:</span> {client.address}
                </p>
              </div>
            ))}
            <div className="rounded-md border border-gray-100 bg-gray-50 p-3">
              <p>
                <span className="font-semibold">Name of Estate Agent{estateAgentNote}:</span> {p.estateAgent.name}
              </p>
              <p>
                <span className="font-semibold">Licence No.:</span> {p.estateAgent.licenceNo}
              </p>
              <p>
                <span className="font-semibold">Address:</span> {p.estateAgent.address}
              </p>
            </div>
          </div>
        </section>

        {/* Clause 2 */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">2. {form.clauseTitles[2]}</h2>
          <p>
            {form.appointmentText.beforeAgentNote}
            {form.appointmentText.agentNoteNumber ? `(${form.appointmentText.agentNoteNumber})` : ''}
            {form.appointmentText.beforeCounterpartyNote}({form.appointmentText.counterpartyNoteNumber})
            {form.appointmentText.afterCounterpartyNote}
            {form.appointmentText.propertyNoteNumbers.map((n) => `(${n})`).join(' ')}:
          </p>
          <p className="rounded-md border border-gray-200 bg-gray-50 p-3 font-semibold text-gray-900">
            {p.propertyDescription} (‘‘Property’’)
          </p>
        </section>

        {/* Exclusive Validity Period */}
        {form.clauseNumbers.validityPeriod && form.validityPeriodText && (
          <section className="space-y-2">
            <h2 className="font-bold text-gray-950">
              {form.clauseNumbers.validityPeriod}. {form.clauseTitles[form.clauseNumbers.validityPeriod]}
            </h2>
            <p>
              (a) {form.validityPeriodText.clauseAStart}
              <WebChoice
                selected={p.commencementOnAgreementDate ? 'A' : 'B'}
                optionA="Agreement Date"
                optionB={
                  !p.commencementOnAgreementDate && agreement.commencementDate
                    ? formatCeaDate(agreement.commencementDate)
                    : '___________'
                }
                noteSuffix=""
              />
              {form.validityPeriodText.clauseAMiddle}
              <span className="font-semibold tabular-nums">
                {agreement.expiryDate ? formatCeaDate(agreement.expiryDate) : '____________________'}
              </span>
              {form.validityPeriodText.clauseAEnd}
            </p>
            <p>(b) {form.validityPeriodText.clauseB}</p>
          </section>
        )}

        {/* Scope of Agency */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.scopeOfAgency}. {form.clauseTitles[form.clauseNumbers.scopeOfAgency]}
          </h2>
          <p>{form.scopeOfAgencyText}</p>
        </section>

        {/* Form 7 Expected Rental */}
        {form.clauseNumbers.expectedRental && form.expectedRentalText && p.expectedRental && (
          <section className="space-y-2">
            <h2 className="font-bold text-gray-950">
              {form.clauseNumbers.expectedRental}. {form.clauseTitles[form.clauseNumbers.expectedRental]}
            </h2>
            <p>
              {form.expectedRentalText}
              <span className="font-semibold">{p.expectedRental.amountWords}</span> ($
              <span className="font-semibold tabular-nums">{p.expectedRental.amountNumeric}</span>)(9) per{' '}
              <span className="font-semibold">{stripLeadingPer(p.expectedRental.period) || '____________'}</span>.
            </p>
          </section>
        )}

        {/* Commission */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.commission}. {form.clauseTitles[form.clauseNumbers.commission]}
          </h2>
          <p>
            (a) {form.commissionText.clauseABeforeLeaseNote}({form.commissionText.leaseNoteNumber})
            {form.commissionText.clauseAAfterLeaseNote}
            <span className="font-semibold">{p.commission.leasePeriod}</span>
            ({form.commissionText.periodNoteNumber})
            {form.exclusive
              ? ` with a ${form.counterpartyLabel}, whether such ${form.counterpartyLabel} is introduced by the Estate Agent or not, the ${form.clientLabel} shall pay the Estate Agent commission of `
              : `, the ${form.clientLabel} shall pay the Estate Agent commission of `}
            <WebCommissionAmount
              mode={p.commission.mode}
              fixedAmount={p.commission.fixedAmount}
              rentEquivalent={p.commission.rentEquivalent}
              noteSuffix={form.commissionText.commissionPeriodNoteNumbers.map((n) => `(${n})`).join(' ')}
            />.
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{form.commissionText.gstQuestion}</span>
            <span className={p.commission.gstPayable ? 'font-semibold text-gray-950' : 'text-gray-500'}>
              [{p.commission.gstPayable ? 'X' : '\u00A0'}] Yes
            </span>
            <span className={!p.commission.gstPayable ? 'font-semibold text-gray-950' : 'text-gray-500'}>
              [{!p.commission.gstPayable ? 'X' : '\u00A0'}] No
            </span>
          </p>
          <p>
            {form.commissionText.gstIfYesBeforeChoice}
            {p.commission.gstPayable ? (
              <WebChoice
                selected={p.commission.gstTreatment === 'EXCLUSIVE' ? 'B' : 'A'}
                optionA="inclusive"
                optionB="exclusive"
                noteSuffix="(1)"
              />
            ) : (
              <span>*inclusive / exclusive(1)</span>
            )}
            {form.commissionText.gstIfYesAfterChoice}
          </p>
          {form.commissionText.leaseRecordNote && (
            <div className="space-y-1 rounded-md border border-gray-100 bg-gray-50 p-3 text-xs text-gray-700">
              <p>{form.commissionText.leaseRecordNote}</p>
              <p className="font-semibold text-gray-900">
                {p.commission.leaseRecord || '________________________________'}
              </p>
            </div>
          )}
          {form.commissionText.exclusivePostExpiryClauseB && (
            <p>(b) {form.commissionText.exclusivePostExpiryClauseB}</p>
          )}
          <p>({form.commissionText.noFaultClauseLetter}) {form.commissionText.noFaultText}</p>
          <p>({form.commissionText.hdbClauseLetter}) {form.commissionText.hdbText}</p>
          <p>
            ({form.commissionText.renewalClauseLetter}) On{' '}
            <span className="font-semibold">
              {p.commission.renewalPayable && p.commission.renewalOrdinal
                ? (stripTrailingRenewal(p.commission.renewalOrdinal) || '__________________')
                : '__________________'}
            </span>
            ({form.commissionText.renewalOrdinalNoteNumber})
            {form.commissionText.renewalBeforeChoice}
            <WebChoice
              selected={p.commission.renewalPayable ? 'A' : 'B'}
              optionA="shall"
              optionB="shall not"
              noteSuffix="(1)"
            />
            {form.commissionText.renewalAfterChoice}{' '}
            {form.commissionText.renewalPayablePrefix}
            {p.commission.renewalPayable && p.commission.renewalMode ? (
              <WebCommissionAmount
                mode={p.commission.renewalMode}
                fixedAmount={p.commission.renewalFixedAmount}
                rentEquivalent={p.commission.renewalRentEquivalent}
                noteSuffix="(1)"
              />
            ) : (
              <span>*S$____________ / ____________(1) rent</span>
            )}{' '}
            for{' '}
            <span className="font-semibold">
              {p.commission.renewalPayable && p.commission.renewalLeasePeriod
                ? p.commission.renewalLeasePeriod
                : '____________'}
            </span>
            ({form.commissionText.renewalForPeriodNoteNumber}).
          </p>
        </section>

        {/* Disclosure */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.disclosure}. {form.clauseTitles[form.clauseNumbers.disclosure]}
          </h2>
          <p>
            (a) {form.disclosureText.clauseABeforeChoice}
            <WebChoice
              selected={p.disclosure.hasConflict ? 'A' : 'B'}
              optionA="has"
              optionB="does not have"
              noteSuffix={`(1) (${form.disclosureText.conflictNoteNumber})`}
            />
            {form.disclosureText.clauseAAfterChoice}
          </p>
          {p.disclosure.hasConflict && p.disclosure.conflictDetails ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-950">
              {p.disclosure.conflictDetails}
            </p>
          ) : (
            <p className="rounded-md border border-gray-100 bg-gray-50 p-3 font-semibold text-gray-900">
              Nil
            </p>
          )}
          <p>(b) {form.disclosureText.clauseB}</p>
        </section>

        {/* Co-broking */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.coBroking}. {form.clauseTitles[form.clauseNumbers.coBroking]}
          </h2>
          {form.coBrokingText.inspectionClauseA && <p>(a) {form.coBrokingText.inspectionClauseA}</p>}
          <p>
            ({form.coBrokingText.coBrokeClauseLetter}) {form.coBrokingText.coBrokeBeforeChoice}
            <WebChoice
              selected={p.coBroking.allowed ? 'A' : 'B'}
              optionA={form.coBrokingText.coBrokeChoiceA}
              optionB={form.coBrokingText.coBrokeChoiceB}
              noteSuffix="(1)"
            />
            {form.coBrokingText.coBrokeAfterChoice}
          </p>
          <p>({form.coBrokingText.sharingClauseLetter}) {form.coBrokingText.sharingText}</p>
        </section>

        {/* Warranty (Forms 3 & 7) */}
        {form.clauseNumbers.warranty && form.warrantyText && (
          <section className="space-y-2">
            <h2 className="font-bold text-gray-950">
              {form.clauseNumbers.warranty}. {form.clauseTitles[form.clauseNumbers.warranty]}
            </h2>
            <p>
              {form.warrantyText.beforeChoice}
              <WebChoice
                selected={p.landlordWarranty === 'DULY_AUTHORISED' ? 'B' : 'A'}
                optionA={form.warrantyText.choiceA}
                optionB={form.warrantyText.choiceB}
                noteSuffix="(1)"
              />
              {form.warrantyText.afterChoice}
            </p>
          </section>
        )}

        {/* Schedules & Dispute Resolution */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.schedulesAndNotes}. {form.clauseTitles[form.clauseNumbers.schedulesAndNotes]}
          </h2>
          <p>{form.schedulesAndNotesText}</p>
        </section>

        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.disputeResolution}. {form.clauseTitles[form.clauseNumbers.disputeResolution]}
          </h2>
          <p>(a) {form.disputeResolutionText.clauseA}</p>
          <p>(b) {form.disputeResolutionText.clauseBIntro}</p>
          <p className="font-semibold">{form.disputeResolutionText.mediationHeading}</p>
          <p className="pl-4">(i) {form.disputeResolutionText.mediationI}</p>
          <p className="pl-4">(ii) {form.disputeResolutionText.mediationII}</p>
          <p className="font-semibold">{form.disputeResolutionText.arbitrationHeading}</p>
          <p className="pl-4">(iii) {form.disputeResolutionText.arbitrationIII}</p>
          <p className="pl-4">(iv) {form.disputeResolutionText.arbitrationIV}</p>
        </section>

        {/* Additional Terms */}
        <section className="space-y-2">
          <h2 className="font-bold text-gray-950">
            {form.clauseNumbers.additionalTerms}. {form.clauseTitles[form.clauseNumbers.additionalTerms]}
          </h2>
          <p className="text-xs text-gray-600">{form.additionalTermsText.note}</p>
          <p>
            {form.additionalTermsText.cannotConflictBeforeNote}({form.additionalTermsText.noteNumber})
            {form.additionalTermsText.cannotConflictAfterNote}
          </p>
          {p.additionalTerms ? (
            <div className="space-y-2 rounded-md border border-pink-200 bg-pink-50 p-4 text-gray-950">
              <div className="whitespace-pre-wrap">{p.additionalTerms}</div>
              <p className="text-xs font-medium text-gray-900">
                Dated: {formatCeaDate(p.additionalTermsDate ?? agreement.agreementDate)}
              </p>
            </div>
          ) : (
            <p className="text-xs text-gray-500">None.</p>
          )}
        </section>

        {/* Signatures & Salesperson / Estate Agent Particulars */}
        <section className="space-y-3 border-t border-gray-200 pt-5">
          <h2 className="font-bold text-gray-950">{form.signaturePage.heading}</h2>
          <p className="text-xs text-gray-700">{form.signaturePage.initialNote}</p>
          <div className="space-y-2">
            {p.clients.map((client) => {
              const sig = signedSlotMap.get(client.slot)
              return (
                <div
                  key={client.slot}
                  className="grid gap-3 rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-800 sm:grid-cols-2"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-gray-950">
                      Signed by {form.clientLabel} ({client.slot})
                    </p>
                    <p>
                      Name: <span className="font-semibold text-gray-950">{client.name}</span>
                    </p>
                    <p>
                      Date:{' '}
                      <span className="font-semibold tabular-nums text-gray-950">
                        {sig ? formatSgtCeaDate(sig.signedAt) : 'Pending signature'}
                      </span>
                    </p>
                  </div>
                  <div className="space-y-1">
                    {client.hasInterpreter ? (
                      <>
                        <p>
                          *Through the interpretation of{' '}
                          <span className="font-semibold text-gray-950">{client.interpreterName}</span>
                        </p>
                        <p className="font-semibold text-gray-950">Signed by interpreter:</p>
                        <p>
                          Interpreter’s NRIC No.{idNote}:{' '}
                          <span className="font-mono font-semibold text-gray-950">
                            {client.interpreterIdNumberMasked ?? '______________'}
                          </span>
                        </p>
                        <p>
                          Date:{' '}
                          <span className="font-semibold tabular-nums text-gray-950">
                            {sig?.interpreterSignature
                              ? formatSgtCeaDate(sig.interpreterSignature.signedAt)
                              : 'Pending signature'}
                          </span>
                        </p>
                      </>
                    ) : (
                      <div className="text-gray-400 line-through">
                        <p>*Through the interpretation of ______________________</p>
                        <p>Signed by interpreter: _________</p>
                        <p>Interpreter’s NRIC No.{idNote}:</p>
                        <p>Date:</p>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="space-y-1.5 rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-800">
            <p>
              Signed by{' '}
              <WebChoice
                selected={p.salesperson.capacity === 'SALESPERSON' ? 'A' : 'B'}
                optionA="Salesperson for and on behalf of the Estate Agent"
                optionB="Estate Agent"
                noteSuffix={form.signaturePage.salespersonNoteNumbers.map((n) => `(${n})`).join(' ')}
              />
            </p>
            <p>
              Name of{' '}
              <WebChoice
                selected={p.salesperson.capacity === 'SALESPERSON' ? 'A' : 'B'}
                optionA="Salesperson"
                optionB="Estate Agent"
                noteSuffix="(1)"
              />
              : <span className="font-semibold text-gray-950">{p.salesperson.name}</span>
            </p>
            <p>
              NRIC No.{idNote}:{' '}
              <span className="font-mono font-semibold text-gray-950">
                {p.salesperson.idNumberMasked ?? '______________'}
              </span>
            </p>
            <p>
              Address: <span className="font-semibold text-gray-950">{p.salesperson.address}</span>
            </p>
            <p>
              <WebChoice
                selected={p.salesperson.capacity === 'SALESPERSON' ? 'A' : 'B'}
                optionA="Salesperson Registration"
                optionB="Estate Agent Licence"
                noteSuffix=""
              />{' '}
              No.(1): <span className="font-semibold text-gray-950">{p.salesperson.registrationNo}</span>
            </p>
            <p>
              Telephone number: <span className="font-semibold text-gray-950">{p.salesperson.telephone}</span>
            </p>
            <p>
              Date:{' '}
              <span className="font-semibold tabular-nums text-gray-950">
                {agreement.salespersonSignature
                  ? formatSgtCeaDate(agreement.salespersonSignature.signedAt)
                  : 'Pending signature'}
              </span>
            </p>
          </div>
        </section>

        {/* Schedule 1 */}
        <section className="space-y-2 border-t border-gray-200 pt-5">
          <h2 className="font-bold text-gray-950">SCHEDULE 1: EXPLANATORY NOTES</h2>
          <ol className="space-y-1.5 text-xs text-gray-700">
            {form.schedule1Notes.map((note) => (
              <li key={note.number}>
                <span className="font-semibold">({note.number})</span> {note.text}
              </li>
            ))}
          </ol>
        </section>

        {/* Schedule 2 */}
        <section className="space-y-2 border-t border-gray-200 pt-5">
          <h2 className="font-bold text-gray-950">SCHEDULE 2: DUTIES OF ESTATE AGENT</h2>
          <p className="font-medium text-gray-900">The Estate Agent shall:</p>
          <ol className="space-y-1.5 text-xs text-gray-700">
            {form.schedule2Duties
              .filter((d) => !d.hdbOnly)
              .map((duty) => (
                <li key={duty.letter}>
                  <span className="font-semibold">({duty.letter})</span> {duty.text}
                </li>
              ))}
          </ol>
          <p className="pt-2 text-xs font-semibold text-gray-900">{form.schedule2HdbNote}</p>
          <ol className="space-y-1.5 text-xs text-gray-700">
            {form.schedule2Duties
              .filter((d) => d.hdbOnly)
              .map((duty) => (
                <li key={duty.letter}>
                  <span className="font-semibold">({duty.letter})</span> {duty.text}
                </li>
              ))}
          </ol>
        </section>

        <p className="border-t border-gray-200 pt-4 text-xs font-medium text-gray-700">
          {form.signaturePage.immediateCopyNote}
        </p>
      </article>

      {awaitingMe && nextUnsignedSlot && (
        <section id="sign-section" className="mx-5 mt-8 scroll-mt-6 space-y-3 sm:mx-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Sign Agreement
          </h2>
          <CeaAgreementSigner
            agreementId={agreement.id}
            slot={nextUnsignedSlot.slot}
            signingRound={agreement.signingRound}
            clientName={nextUnsignedSlot.name}
            roleLabel={form.clientLabel}
            defaultInitials={extractInitials(nextUnsignedSlot.name)}
            hasInterpreter={nextUnsignedSlot.hasInterpreter}
            interpreterName={nextUnsignedSlot.interpreterName}
            locale={locale}
          />
        </section>
      )}
    </div>
  )
}

function WebChoice({
  selected,
  optionA,
  optionB,
  noteSuffix = '(1)',
}: {
  selected: 'A' | 'B'
  optionA: string
  optionB: string
  noteSuffix?: string
}) {
  return (
    <span>
      *
      {selected === 'A' ? (
        <span className="font-semibold text-gray-950">{optionA}</span>
      ) : (
        <del className="text-gray-400">{optionA}</del>
      )}
      {' / '}
      {selected === 'B' ? (
        <span className="font-semibold text-gray-950">{optionB}</span>
      ) : (
        <del className="text-gray-400">{optionB}</del>
      )}
      {noteSuffix}
    </span>
  )
}

function WebCommissionAmount({
  mode,
  fixedAmount,
  rentEquivalent,
  noteSuffix,
}: {
  mode: 'FIXED_AMOUNT' | 'RENT_EQUIVALENT'
  fixedAmount: string | null
  rentEquivalent: string | null
  noteSuffix: string
}) {
  const fixedText = `S$${fixedAmount || '____________'}`
  const cleanedRent = rentEquivalent ? stripTrailingRent(rentEquivalent) : ''
  const rentBase = cleanedRent || '____________'
  return (
    <span>
      *
      {mode === 'FIXED_AMOUNT' ? (
        <span className="font-semibold text-gray-950">{fixedText}</span>
      ) : (
        <del className="text-gray-400">{fixedText}</del>
      )}
      {' / '}
      {mode === 'RENT_EQUIVALENT' ? (
        <span className="font-semibold text-gray-950">{rentBase}</span>
      ) : (
        <del className="text-gray-400">{rentBase}</del>
      )}
      {noteSuffix}{' '}
      {mode === 'RENT_EQUIVALENT' ? (
        <span className="font-semibold text-gray-950">rent</span>
      ) : (
        <del className="text-gray-400">rent</del>
      )}
    </span>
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
