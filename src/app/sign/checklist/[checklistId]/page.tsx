import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { KiviloMark } from '@/components/kivilo-mark'
import { SignOut } from '@/components/sign-out'
import { CeaChecklistSigner } from '@/components/cea-checklist-signer'
import { currentStakeholder } from '@/lib/auth'
import { resolveChecklistParties, serializeRentalChecklist } from '@/lib/cea/rental-checklist'
import { ANNEX_A_CHECKLIST, formatCeaDate } from '@/lib/cea/statutory-text'
import { db } from '@/lib/db'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Acknowledge CEA Rental Checklist | Kivilo',
  robots: { index: false, follow: false, nocache: true },
}

/// Public OTP own-account acknowledgement page for CEA Annex A Checklist for Lease of
/// Residential Properties (Women's Charter 1961 & Immigration Act 1959).
export default async function SignCeaChecklistPage({
  params,
  searchParams,
}: {
  params: Promise<{ checklistId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { checklistId } = await params
  const sp = await searchParams
  const invited = typeof sp.email === 'string' ? sp.email : null
  const roundParam = typeof sp.round === 'string' ? sp.round : null
  const here = `/sign/checklist/${checklistId}`
  const destination = roundParam ? `${here}?${new URLSearchParams({ round: roundParam })}` : here
  const login = `/login?${new URLSearchParams({ next: destination, ...(invited && { email: invited }) })}`

  const signer = await currentStakeholder()
  if (!signer) redirect(login)
  const locale = await requestLocale(signer)

  const row = await db.ceaRentalChecklist.findFirst({
    where: {
      id: checklistId,
      status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
      tenancy: {
        property: { trashedAt: null },
      },
    },
    include: {
      tenancy: {
        include: {
          property: true,
          landlord: { select: { id: true, name: true, email: true } },
          tenant: { select: { id: true, name: true, email: true } },
        },
      },
    },
  })

  const parties = row ? resolveChecklistParties(row.frozenSnapshot, row.tenancy) : null
  const isAuthorizedParty =
    parties !== null && (parties.landlordId === signer.id || parties.tenantId === signer.id)

  if (!row || !parties || !isAuthorizedParty) {
    return (
      <div lang={locale} className="mx-auto max-w-md px-6 py-24 text-center">
        <Brand />
        <h1 className="mt-6 text-lg font-semibold text-gray-900">Nothing to acknowledge here</h1>
        <p className="mt-2 text-sm text-gray-600">
          We could not find an active CEA rental checklist for {signer.email ?? 'this account'}.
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
          <h1 className="text-lg font-semibold text-gray-900">This link was replaced</h1>
          <p className="mt-2 text-sm text-gray-600">
            Your agent updated or recalled the checklist, or the link is incomplete. Open the latest acknowledgement link sent to your email.
          </p>
        </div>
      </main>
    )
  }

  const checklist = serializeRentalChecklist(row)
  const isLandlord = parties.landlordId === signer.id
  const roleLabel = isLandlord ? 'Landlord' : 'Main Tenant'
  const partyName = isLandlord ? parties.landlordName : parties.tenantName
  const myAck = isLandlord ? checklist.landlordAcknowledgement : checklist.tenantAcknowledgement
  const awaitingMe = checklist.status === 'AWAITING_SIGNATURE' && !myAck
  const isHdb = parties.isHdb
  const address = parties.propertyAddress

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
              <span className="font-semibold text-gray-900">Ready for your acknowledgement.</span>{' '}
              Review the CEA Annex A due diligence checks below and sign as {roleLabel}.
            </p>
            <a href="#sign-section" className="action-primary shrink-0 sm:w-auto">
              Jump to sign
            </a>
          </div>
        )}
        {checklist.status === 'AWAITING_SIGNATURE' && myAck && (
          <p className="text-gray-800">
            <span className="font-semibold text-gray-900">Your acknowledgement is recorded.</span>{' '}
            Waiting for the remaining parties to finish signing.
          </p>
        )}
        {checklist.status === 'COMPLETED' && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-emerald-900">
              <span className="font-semibold">Checklist completed.</span>{' '}
              Document fingerprint:{' '}
              <span className="font-mono text-xs">{checklist.contentHash?.slice(0, 16)}</span>.
            </p>
            <a
              href={`/sign/checklist/${checklist.id}/pdf`}
              className="action-primary shrink-0 sm:w-auto"
            >
              Download signed PDF
            </a>
          </div>
        )}
      </div>

      <article className="mx-5 mt-6 space-y-6 rounded-xl border border-gray-200 bg-white p-6 text-sm leading-relaxed text-gray-800 sm:mx-10 sm:p-8">
        <div className="border-b border-gray-200 pb-4 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            {ANNEX_A_CHECKLIST.annexLabel}
          </p>
          <h1 className="mt-1 text-base font-bold text-gray-950">{ANNEX_A_CHECKLIST.title}</h1>
          <p className="mt-1 text-xs font-medium text-gray-700">{ANNEX_A_CHECKLIST.subtitle}</p>
        </div>

        <div className="grid gap-2 rounded-lg border border-gray-100 bg-gray-50 p-4 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <span className="text-gray-500">Address of Property:</span>{' '}
            <span className="font-semibold text-gray-950">{address}</span>
          </div>
          <div>
            <span className="text-gray-500">Rental start date:</span>{' '}
            <span className="font-semibold tabular-nums text-gray-950">
              {formatCeaDate(parties.rentalStartDate)}
            </span>
          </div>
          <div>
            <span className="text-gray-500">Rental end date:</span>{' '}
            <span className="font-semibold tabular-nums text-gray-950">
              {formatCeaDate(parties.rentalEndDate)}
            </span>
          </div>
        </div>

        {/* SC / SPR Checks */}
        <section className="space-y-2">
          <h2 className="font-semibold text-gray-950">{ANNEX_A_CHECKLIST.scSprHeading}</h2>
          <div className="divide-y divide-gray-200 rounded-lg border border-gray-200">
            {ANNEX_A_CHECKLIST.scSprChecks.map((item) => {
              const state = checklist.checks[item.key]
              return (
                <div key={item.key} className="flex items-start justify-between gap-4 p-3">
                  <div>
                    <span className="font-semibold">{item.number}.</span> {item.text}
                    {checklist.hasScSpr && state.remarks && (
                      <p className="mt-1 text-xs text-gray-600">Remarks: {state.remarks}</p>
                    )}
                  </div>
                  <span className="shrink-0 rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-900">
                    {checklist.hasScSpr ? (state.checked === 'YES' ? 'Yes' : state.checked === 'NO' ? 'No' : 'N/A') : 'N/A'}
                  </span>
                </div>
              )
            })}
          </div>
        </section>

        {/* Foreigner Checks */}
        <section className="space-y-2">
          <h2 className="font-semibold text-gray-950">{ANNEX_A_CHECKLIST.foreignerHeading}</h2>
          <div className="divide-y divide-gray-200 rounded-lg border border-gray-200">
            {ANNEX_A_CHECKLIST.foreignerChecks.map((item) => {
              const state = checklist.checks[item.key]
              return (
                <div key={item.key} className="flex items-start justify-between gap-4 p-3">
                  <div>
                    <span className="font-semibold">{item.number}.</span>{' '}
                    {item.key === 'fg1' ? (
                      <>
                        Check original immigration pass/work pass/student pass or other passes
                        <sup>2</sup> and make copies.
                      </>
                    ) : (
                      item.text
                    )}
                    {checklist.hasForeigner && state.remarks && (
                      <p className="mt-1 text-xs text-gray-600">Remarks: {state.remarks}</p>
                    )}
                  </div>
                  <span className="shrink-0 rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-900">
                    {checklist.hasForeigner ? (state.checked === 'YES' ? 'Yes' : state.checked === 'NO' ? 'No' : 'N/A') : 'N/A'}
                  </span>
                </div>
              )
            })}
          </div>
          <p className="text-xs text-gray-600">2 {ANNEX_A_CHECKLIST.footnote2}</p>
        </section>

        {/* Occupier Verification Summary */}
        {checklist.occupiers.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold text-gray-950">Occupier Verification Summary</h2>
            <div className="divide-y divide-gray-200 rounded-lg border border-gray-200 text-xs">
              {checklist.occupiers.map((occ) => (
                <div key={occ.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div>
                    <p className="font-semibold text-gray-900">{occ.fullName}</p>
                    <p className="text-gray-600">
                      {occ.role.replace('_', ' ')} ({occ.residency}, {occ.idOrPassType.replace('_', ' ')})
                      {occ.idNumberMasked ? `, ID ${occ.idNumberMasked}` : ''}
                    </p>
                  </div>
                  <div className="text-right text-gray-600 tabular-nums">
                    {occ.passExpiryDate && <p>Pass expiry: {formatCeaDate(occ.passExpiryDate)}</p>}
                    <p>{occ.faceToFaceVerified ? 'Face-to-face verified' : 'Pending face-to-face check'}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Important Notes */}
        <section className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
          <h2 className="font-semibold text-gray-900">{ANNEX_A_CHECKLIST.importantNotesHeading}</h2>
          <ol className="space-y-1.5">
            {ANNEX_A_CHECKLIST.importantNotes.map((note) => (
              <li key={note.number}>
                <span className="font-semibold">{note.number}.</span> {note.text}
                {'subItems' in note && (
                  <ul className="mt-1 space-y-1 pl-4">
                    {note.subItems.map((sub) => (
                      <li key={sub.letter}>
                        <span className="font-semibold">({sub.letter})</span> {sub.text}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </section>

        {/* Declaration */}
        <section className="space-y-2 border-t border-gray-200 pt-4">
          <h2 className="font-bold text-gray-950">{ANNEX_A_CHECKLIST.declarationHeading}</h2>
          <p>{ANNEX_A_CHECKLIST.declarationText}</p>
          <div className="grid gap-3 pt-1 text-xs sm:grid-cols-2">
            <div className="rounded-lg border border-gray-200 p-3">
              <p className="font-semibold text-gray-900">Real Estate Salesperson representing Landlord</p>
              {checklist.landlordResSignature ? (
                <p className="mt-1 text-emerald-800">
                  Signed by {checklist.landlordResSignature.name} ({checklist.landlordResSignature.registrationNo})
                </p>
              ) : (
                <p className="mt-1 text-gray-500">Not signed</p>
              )}
            </div>
            <div className="rounded-lg border border-gray-200 p-3">
              <p className="font-semibold text-gray-900">Real Estate Salesperson representing Tenant</p>
              {checklist.tenantResSignature ? (
                <p className="mt-1 text-emerald-800">
                  Signed by {checklist.tenantResSignature.name} ({checklist.tenantResSignature.registrationNo})
                </p>
              ) : (
                <p className="mt-1 text-gray-500">Not signed</p>
              )}
            </div>
          </div>
        </section>

        {/* Acknowledgement */}
        <section className="space-y-2 border-t border-gray-200 pt-4">
          <h2 className="font-bold text-gray-950">{ANNEX_A_CHECKLIST.acknowledgementHeading}</h2>
          <div className={isHdb ? 'rounded-lg border border-pink-300 bg-pink-50 p-4 text-gray-950' : undefined}>
            <p>{ANNEX_A_CHECKLIST.acknowledgementText}</p>
          </div>
        </section>

        {/* Official Verification Portals Table */}
        <section className="space-y-2 border-t border-gray-200 pt-4">
          <h2 className="font-semibold text-gray-950">{ANNEX_A_CHECKLIST.verificationPortalsHeading}</h2>
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-gray-700">
                  <th className="px-3 py-2 font-semibold">S/N</th>
                  <th className="px-3 py-2 font-semibold">Description</th>
                  <th className="px-3 py-2 font-semibold">Official Portal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {ANNEX_A_CHECKLIST.verificationPortals.map((portal) => (
                  <tr key={portal.portalKey}>
                    <td className="px-3 py-2 align-top font-semibold text-gray-900">{portal.sn}</td>
                    <td className="px-3 py-2 align-top text-gray-700">{portal.description}</td>
                    <td className="px-3 py-2 align-top">
                      <p className="font-medium text-gray-900">{portal.portalName}</p>
                      <a
                        href={portal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all text-pink-700 underline hover:text-pink-900"
                      >
                        {portal.url}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </article>

      {awaitingMe && (
        <section id="sign-section" className="mx-5 mt-8 scroll-mt-6 space-y-3 sm:mx-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Sign Acknowledgement
          </h2>
          <CeaChecklistSigner
            checklistId={checklist.id}
            signingRound={checklist.signingRound}
            partyName={partyName}
            roleLabel={roleLabel}
            isHdb={isHdb}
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
