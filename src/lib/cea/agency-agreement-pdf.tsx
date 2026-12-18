// @react-pdf/renderer Image draws into the PDF and does not accept an HTML alt prop.
/* eslint-disable jsx-a11y/alt-text */
import { createHash } from 'node:crypto'
import { Document, Font, Image, Page, Path, renderToBuffer, StyleSheet, Svg, Text, View } from '@react-pdf/renderer'
import type { CeaAgencyAgreement } from '@/generated/prisma'
import { db } from '@/lib/db'
import { createDownloadUrl, downloadCapture, uploadBytes } from '@/lib/storage'
import {
  ceaAgreementScope,
  decryptAgreementIdNumber,
  serializeAgencyAgreement,
  type CeaAgreementPayload,
  type SerializedCeaAgreement,
} from './agency-agreements'
import {
  CEA_FORMS,
  formatCeaDate,
  formatSgtCeaDate,
  stripLeadingPer,
  stripTrailingRenewal,
  stripTrailingRent,
} from './statutory-text'

Font.registerHyphenationCallback((word) => [word])

const BLACK = '#000000'
const INK = '#111827'
const MUTED = '#4B5563'
const RULE = '#9CA3AF'
const LIGHT_RULE = '#D1D5DB'
const PINK_SHEET_BG = '#FCE7F3'
const PREVIEW_PURGE_DELAY_MS = 3 * 60 * 60 * 1000

// No `lineHeight` on the page style: in @react-pdf 4.9 it stops page numbers drawing.
const s = StyleSheet.create({
  page: {
    paddingTop: 42,
    paddingBottom: 58,
    paddingHorizontal: 40,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: INK,
  },
  pinkPage: {
    paddingTop: 42,
    paddingBottom: 58,
    paddingHorizontal: 40,
    fontFamily: 'Helvetica',
    fontSize: 9.5,
    color: BLACK,
    backgroundColor: PINK_SHEET_BG,
  },
  header: {
    position: 'absolute',
    top: 18,
    left: 40,
    right: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 0.75,
    borderBottomColor: RULE,
    paddingBottom: 4,
    fontSize: 7.5,
    color: MUTED,
  },
  footer: {
    position: 'absolute',
    bottom: 16,
    left: 40,
    right: 40,
    borderTopWidth: 0.75,
    borderTopColor: RULE,
    paddingTop: 5,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: 7,
    color: MUTED,
  },
  initialsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  initialBox: {
    borderWidth: 0.75,
    borderColor: INK,
    paddingHorizontal: 5,
    paddingVertical: 2,
    minWidth: 52,
    alignItems: 'center',
  },
  initialBoxLabel: {
    fontSize: 6,
    color: MUTED,
  },
  initialBoxValue: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: INK,
  },
  titleBlock: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  titleLine: {
    fontSize: 11.5,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: BLACK,
  },
  renewalSubtitle: {
    marginTop: 5,
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: BLACK,
  },
  paragraph: {
    marginTop: 4,
    lineHeight: 1.38,
  },
  noteText: {
    marginTop: 4,
    fontSize: 8.2,
    color: INK,
    lineHeight: 1.35,
  },
  clauseHeading: {
    marginTop: 9,
    marginBottom: 3,
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: BLACK,
  },
  subClause: {
    flexDirection: 'row',
    marginTop: 4,
  },
  subClauseMarker: {
    width: 24,
    fontFamily: 'Helvetica-Bold',
  },
  subClauseBody: {
    flex: 1,
    lineHeight: 1.38,
  },
  indentSubClause: {
    flexDirection: 'row',
    marginTop: 3,
    marginLeft: 18,
  },
  partyBox: {
    marginTop: 4,
    paddingVertical: 3,
    borderBottomWidth: 0.5,
    borderBottomColor: LIGHT_RULE,
  },
  partyRow: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  fieldValue: {
    fontFamily: 'Helvetica-Bold',
    color: BLACK,
  },
  struck: {
    textDecoration: 'line-through',
    color: MUTED,
  },
  initialMark: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#9D174D',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
    marginBottom: 3,
    lineHeight: 1,
  },
  checkboxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    lineHeight: 1,
  },
  checkbox: {
    width: 10.5,
    height: 10.5,
    borderWidth: 0.85,
    borderColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxLabel: {
    lineHeight: 1,
  },
  ruledBox: {
    marginTop: 4,
    padding: 6,
    borderWidth: 0.6,
    borderColor: RULE,
    minHeight: 34,
  },
  additionalLine: {
    borderBottomWidth: 0.5,
    borderBottomColor: RULE,
    minHeight: 15,
    justifyContent: 'flex-end',
    paddingBottom: 2,
    marginTop: 2,
  },
  sigCard: {
    marginTop: 6,
    padding: 7,
    borderWidth: 0.7,
    borderColor: RULE,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  sigCol: {
    flex: 1,
  },
  sigImage: {
    height: 36,
    width: 130,
    objectFit: 'contain',
    marginBottom: 2,
  },
  sigLine: {
    borderBottomWidth: 0.7,
    borderBottomColor: BLACK,
    height: 28,
    marginBottom: 3,
  },
  scheduleHeading: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: BLACK,
    marginTop: 4,
  },
  scheduleSubHeading: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: BLACK,
    marginBottom: 6,
  },
  scheduleNote: {
    flexDirection: 'row',
    marginTop: 2.5,
  },
  scheduleNoteBody: {
    flex: 1,
    lineHeight: 1.28,
  },
  bold: {
    fontFamily: 'Helvetica-Bold',
  },
  small: {
    fontSize: 8,
    color: MUTED,
  },
})

const MAX_INLINE_ADDITIONAL_LINES = 4
const APPROX_CHARS_PER_LINE = 86

/// Splits Additional Terms into visual lines to decide whether the mandatory pink sheet
/// attachment is required (CEA Forms 3/4/7/8 Additional Terms provide 5 printed lines,
/// with the 5th line reserved for the mandatory Date and Initials).
export function splitAdditionalTermsLines(text: string | null | undefined): string[] {
  if (!text || !text.trim()) return []
  const lines: string[] = []
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      lines.push('')
      continue
    }
    let remaining = trimmed
    while (remaining.length > APPROX_CHARS_PER_LINE) {
      let cut = remaining.lastIndexOf(' ', APPROX_CHARS_PER_LINE)
      if (cut < 20) cut = APPROX_CHARS_PER_LINE
      lines.push(remaining.slice(0, cut).trim())
      remaining = remaining.slice(cut).trim()
    }
    if (remaining) lines.push(remaining)
  }
  return lines
}

export function needsPinkOverflowSheet(additionalTerms: string | null | undefined): boolean {
  return splitAdditionalTermsLines(additionalTerms).length > MAX_INLINE_ADDITIONAL_LINES
}

function clientInitialsSummary(agreement: SerializedCeaAgreement): string {
  const sigBySlot = new Map(agreement.clientSignatures.map((sig) => [sig.slot, sig]))
  return agreement.payload.clients
    .map((c) => sigBySlot.get(c.slot)?.initialsText?.trim() ?? '')
    .filter(Boolean)
    .join('/')
}

function agentInitialsSummary(agreement: SerializedCeaAgreement): string {
  return agreement.salespersonSignature?.initialsText?.trim() ?? ''
}

function Choice({
  selected,
  optionA,
  optionB,
  initials,
  prefixStar = true,
  noteSuffix = '(1)',
}: {
  selected: 'A' | 'B'
  optionA: string
  optionB: string
  initials: string
  prefixStar?: boolean
  noteSuffix?: string
}) {
  return (
    <Text>
      {prefixStar ? '*' : ''}
      <Text style={selected === 'A' ? s.fieldValue : s.struck}>{optionA}</Text>
      {' / '}
      <Text style={selected === 'B' ? s.fieldValue : s.struck}>{optionB}</Text>
      {noteSuffix}
      {initials ? <Text style={s.initialMark}>{` [${initials}]`}</Text> : null}
    </Text>
  )
}

function PageChrome({
  agreement,
  headerLine,
  isPinkSheet = false,
}: {
  agreement: SerializedCeaAgreement
  headerLine: string
  isPinkSheet?: boolean
}) {
  const clientInitials = clientInitialsSummary(agreement)
  const agentInitials = agentInitialsSummary(agreement)
  const statusBadge =
    agreement.status === 'DRAFT'
      ? ' [DRAFT]'
      : agreement.status === 'VOIDED'
        ? ' [VOID]'
        : ''
  const hashDisplay = agreement.contentHash
    ? `SHA-256 ${agreement.contentHash.slice(0, 16)}`
    : `Draft ${agreement.id.slice(0, 10)}`

  return (
    <>
      <View
        fixed
        style={[
          s.header,
          isPinkSheet ? { color: BLACK, borderBottomColor: BLACK } : {},
        ]}
      >
        <Text style={isPinkSheet ? { color: BLACK } : undefined}>{headerLine}</Text>
        <Text style={isPinkSheet ? { color: BLACK } : undefined}>
          {isPinkSheet
            ? `Attachment: Pink Sheet (Additional Terms)${statusBadge}`
            : `Ref: ${agreement.id.slice(0, 10).replace(/_+$/, '').toUpperCase()}${statusBadge}`}
        </Text>
      </View>
      <View
        fixed
        style={[
          s.footer,
          isPinkSheet ? { color: BLACK, borderTopColor: BLACK } : {},
        ]}
      >
        <View>
          <Text style={{ color: isPinkSheet ? BLACK : MUTED }}>
            {hashDisplay} | Kivilo Statutory Record
          </Text>
          <Text
            style={{ color: isPinkSheet ? BLACK : MUTED, marginTop: 1 }}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
        <View style={s.initialsRow}>
          <View style={[s.initialBox, isPinkSheet ? { borderColor: BLACK } : {}]}>
            <Text style={[s.initialBoxLabel, isPinkSheet ? { color: BLACK } : {}]}>
              {CEA_FORMS[agreement.formCode].clientLabel} Initials
            </Text>
            <Text style={[s.initialBoxValue, isPinkSheet ? { color: BLACK } : {}]}>
              {clientInitials || ' '}
            </Text>
          </View>
          <View style={[s.initialBox, isPinkSheet ? { borderColor: BLACK } : {}]}>
            <Text style={[s.initialBoxLabel, isPinkSheet ? { color: BLACK } : {}]}>Agent Initials</Text>
            <Text style={[s.initialBoxValue, isPinkSheet ? { color: BLACK } : {}]}>
              {agentInitials || ' '}
            </Text>
          </View>
        </View>
      </View>
    </>
  )
}

export type DecryptedAgreementIds = {
  clients: Partial<Record<1 | 2 | 3 | 4, string>>
  interpreters: Partial<Record<1 | 2 | 3 | 4, string>>
  salesperson: string | null
}

/// Server-only decryption for rendering statutory CEA Prescribed Estate Agency Agreement
/// Forms 3, 4, 7, and 8 PDFs with full NRIC/FIN/Passport/UEN as required by CEA regulations
/// and permitted by PDPC Advisory Guidelines for formal property transaction contracts.
export function decryptAgreementIdsForPdf(payload: CeaAgreementPayload): DecryptedAgreementIds {
  const clients: Partial<Record<1 | 2 | 3 | 4, string>> = {}
  const interpreters: Partial<Record<1 | 2 | 3 | 4, string>> = {}
  for (const client of payload.clients) {
    if (client.idNumberEncrypted) {
      clients[client.slot] = decryptAgreementIdNumber(client.idNumberEncrypted)
    }
    if (client.hasInterpreter && client.interpreterIdNumberEncrypted) {
      interpreters[client.slot] = decryptAgreementIdNumber(client.interpreterIdNumberEncrypted)
    }
  }
  const salesperson = payload.salesperson.idNumberEncrypted
    ? decryptAgreementIdNumber(payload.salesperson.idNumberEncrypted)
    : null
  return { clients, interpreters, salesperson }
}

export function CeaAgencyAgreementDocument({
  agreement,
  decryptedIds,
}: {
  agreement: SerializedCeaAgreement
  decryptedIds?: DecryptedAgreementIds
}) {
  const form = CEA_FORMS[agreement.formCode]
  const p = agreement.payload
  const clientInitials = clientInitialsSummary(agreement)
  const agentInitials = agentInitialsSummary(agreement)
  const deletionInitials = [clientInitials, agentInitials].filter(Boolean).join(' / ')
  const sigBySlot = new Map(agreement.clientSignatures.map((sig) => [sig.slot, sig]))
  const clientsBySlot = new Map(p.clients.map((client) => [client.slot, client]))
  const additionalLines = splitAdditionalTermsLines(p.additionalTerms)
  const usePinkSheet = needsPinkOverflowSheet(p.additionalTerms)
  const idNote = `(${form.signaturePage.idNoteNumber})`
  // Official CEA Form 7 prints (5) on Name of Estate Agent; Forms 3, 4, and 8 print (4).
  const estateAgentNote = form.formCode === 'FORM_7' ? '(5)' : '(4)'

  const formatCommissionAmount = (
    mode: 'FIXED_AMOUNT' | 'RENT_EQUIVALENT',
    fixedAmount: string | null,
    rentEquivalent: string | null,
    noteSuffix: string,
  ) => {
    const fixedText = `S$${fixedAmount || '____________'}`
    const cleanedRent = rentEquivalent ? stripTrailingRent(rentEquivalent) : ''
    const rentBase = cleanedRent || '____________'
    return (
      <Text>
        *
        <Text style={mode === 'FIXED_AMOUNT' ? s.fieldValue : s.struck}>{fixedText}</Text>
        {' / '}
        <Text style={mode === 'RENT_EQUIVALENT' ? s.fieldValue : s.struck}>{rentBase}</Text>
        {noteSuffix}
        {' '}
        <Text style={mode === 'RENT_EQUIVALENT' ? s.fieldValue : s.struck}>rent</Text>
        {deletionInitials ? <Text style={s.initialMark}>{` [${deletionInitials}]`}</Text> : null}
      </Text>
    )
  }

  return (
    <Document
      title={`${form.headerLine} (${agreement.id})`}
      author={p.estateAgent.name}
    >
      {/* PAGES 1-4: Prescribed Terms */}
      <Page size="A4" style={s.page}>
        <PageChrome agreement={agreement} headerLine={form.headerLine} />

        <View style={s.titleBlock}>
          {form.titleLines.map((line) => (
            <Text key={line} style={s.titleLine}>{line}</Text>
          ))}
          {form.exclusive && form.renewalSubtitleSuffix && (
            <Text style={s.renewalSubtitle}>
              *(1){' '}
              <Text style={!agreement.isRenewalAgreement ? s.fieldValue : s.struck}>ORIGINAL</Text>
              {' / '}
              <Text style={agreement.isRenewalAgreement ? s.fieldValue : s.struck}>
                {agreement.isRenewalAgreement
                  ? (stripTrailingRenewal(agreement.renewalOrdinal ?? '') || '____________')
                  : '____________'}(2){' '}
                {form.renewalSubtitleSuffix}
              </Text>
              {deletionInitials ? <Text style={s.initialMark}>{` [${deletionInitials}]`}</Text> : null}
            </Text>
          )}
        </View>

        <Text style={s.paragraph}>
          {form.preamble.beforeNote}({form.preamble.noteNumber}){form.preamble.afterNote}
        </Text>
        <Text style={s.noteText}>{form.generalNote}</Text>

        {/* Clause 1: Parties to Agreement */}
        <Text style={s.clauseHeading}>1. {form.clauseTitles[1]}</Text>
        <Text style={s.paragraph}>
          Agreement Date :{' '}
          <Text style={s.fieldValue}>{formatCeaDate(agreement.agreementDate)}</Text> (dd/mm/yyyy)
        </Text>

        {([1, 2, 3, 4] as const).map((slot) => {
          const client = clientsBySlot.get(slot)
          return (
            <View key={slot} style={s.partyBox} wrap={false}>
              <View style={s.partyRow}>
                <Text style={{ flex: 1 }}>
                  {form.clientLabel} ({slot}) Name:{' '}
                  <Text style={s.fieldValue}>{client ? client.name : '________________________________'}</Text>
                </Text>
                <Text style={{ width: 175 }}>
                  NRIC No.{idNote}:{' '}
                  <Text style={s.fieldValue}>
                    {client ? (decryptedIds?.clients[slot] ?? client.idNumberMasked) : '______________'}
                  </Text>
                </Text>
              </View>
              <Text>
                Address:{' '}
                <Text style={s.fieldValue}>{client ? client.address : '__________________________________________________________'}</Text>
              </Text>
            </View>
          )
        })}

        <View style={s.partyBox} wrap={false}>
          <View style={s.partyRow}>
            <Text style={{ flex: 1 }}>
              Name of Estate Agent{estateAgentNote}:{' '}
              <Text style={s.fieldValue}>{p.estateAgent.name}</Text>
            </Text>
            <Text style={{ width: 175 }}>
              Licence No.: <Text style={s.fieldValue}>{p.estateAgent.licenceNo}</Text>
            </Text>
          </View>
          <Text>
            Address: <Text style={s.fieldValue}>{p.estateAgent.address}</Text>
          </Text>
        </View>

        {/* Clause 2: Appointment */}
        <Text style={s.clauseHeading}>2. {form.clauseTitles[2]}</Text>
        <Text style={s.paragraph}>
          {form.appointmentText.beforeAgentNote}
          {form.appointmentText.agentNoteNumber ? `(${form.appointmentText.agentNoteNumber})` : ''}
          {form.appointmentText.beforeCounterpartyNote}({form.appointmentText.counterpartyNoteNumber})
          {form.appointmentText.afterCounterpartyNote}
          {form.appointmentText.propertyNoteNumbers.map((n) => `(${n})`).join(' ')}:
        </Text>
        <View style={s.ruledBox}>
          <Text style={s.fieldValue}>{p.propertyDescription}</Text>
          <Text style={{ textAlign: 'right', marginTop: 4 }}>(‘‘Property’’)</Text>
        </View>

        {/* Clause 3 (Forms 7 & 8 only): Validity Period/Renewal */}
        {form.clauseNumbers.validityPeriod && form.validityPeriodText && (
          <View>
            <Text style={s.clauseHeading} minPresenceAhead={50}>
              {form.clauseNumbers.validityPeriod}. {form.clauseTitles[form.clauseNumbers.validityPeriod]}
            </Text>
            <View style={s.subClause} wrap={false}>
              <Text style={s.subClauseMarker}>( a )</Text>
              <Text style={s.subClauseBody}>
                {form.validityPeriodText.clauseAStart}
                <Choice
                  selected={p.commencementOnAgreementDate ? 'A' : 'B'}
                  optionA="Agreement Date"
                  optionB={
                    !p.commencementOnAgreementDate && agreement.commencementDate
                      ? formatCeaDate(agreement.commencementDate)
                      : '___________'
                  }
                  initials={deletionInitials}
                  noteSuffix=""
                />
                {form.validityPeriodText.clauseAMiddle}
                <Text style={s.fieldValue}>
                  {agreement.expiryDate ? formatCeaDate(agreement.expiryDate) : '____________________'}
                </Text>
                {form.validityPeriodText.clauseAEnd}
              </Text>
            </View>
            <View style={s.subClause} wrap={false}>
              <Text style={s.subClauseMarker}>( b )</Text>
              <Text style={s.subClauseBody}>{form.validityPeriodText.clauseB}</Text>
            </View>
          </View>
        )}

        {/* Scope of Agency and Duties of Estate Agent */}
        <Text style={s.clauseHeading} minPresenceAhead={40}>
          {form.clauseNumbers.scopeOfAgency}. {form.clauseTitles[form.clauseNumbers.scopeOfAgency]}
        </Text>
        <Text style={s.paragraph}>{form.scopeOfAgencyText}</Text>

        {/* Clause 5 (Form 7 only): Expected Rental and Collection of Money */}
        {form.clauseNumbers.expectedRental && form.expectedRentalText && (
          <View>
            <Text style={s.clauseHeading} minPresenceAhead={40}>
              {form.clauseNumbers.expectedRental}. {form.clauseTitles[form.clauseNumbers.expectedRental]}
            </Text>
            <Text style={s.paragraph}>
              {form.expectedRentalText}
              <Text style={s.fieldValue}>{p.expectedRental?.amountWords ?? '_________________________'}</Text>
              {' ($'}
              <Text style={s.fieldValue}>{p.expectedRental?.amountNumeric ?? '____________'}</Text>
              {')(9) per '}
              <Text style={s.fieldValue}>
                {p.expectedRental ? stripLeadingPer(p.expectedRental.period) || '____________' : '____________'}
              </Text>.
            </Text>
          </View>
        )}

        {/* Commission */}
        <Text style={s.clauseHeading} minPresenceAhead={60}>
          {form.clauseNumbers.commission}. {form.clauseTitles[form.clauseNumbers.commission]}
        </Text>
        <View style={s.subClause}>
          <Text style={s.subClauseMarker}>( a )</Text>
          <View style={s.subClauseBody}>
            {form.exclusive ? (
              <Text>
                {form.commissionText.clauseABeforeLeaseNote}({form.commissionText.leaseNoteNumber})
                {form.commissionText.clauseAAfterLeaseNote}
                <Text style={s.fieldValue}>{p.commission.leasePeriod}</Text>({form.commissionText.periodNoteNumber})
                {` with a ${form.counterpartyLabel}, whether such ${form.counterpartyLabel} is introduced by the Estate Agent or not, the ${form.clientLabel} shall pay the Estate Agent commission of `}
                {formatCommissionAmount(
                  p.commission.mode,
                  p.commission.fixedAmount,
                  p.commission.rentEquivalent,
                  form.commissionText.commissionPeriodNoteNumbers.map((n) => `(${n})`).join(' '),
                )}
                .
              </Text>
            ) : (
              <Text>
                {form.commissionText.clauseABeforeLeaseNote}({form.commissionText.leaseNoteNumber})
                {form.commissionText.clauseAAfterLeaseNote}
                <Text style={s.fieldValue}>{p.commission.leasePeriod}</Text>({form.commissionText.periodNoteNumber})
                {`, the ${form.clientLabel} shall pay the Estate Agent commission of `}
                {formatCommissionAmount(
                  p.commission.mode,
                  p.commission.fixedAmount,
                  p.commission.rentEquivalent,
                  form.commissionText.commissionPeriodNoteNumbers.map((n) => `(${n})`).join(' '),
                )}
                .
              </Text>
            )}

            <View style={s.checkboxRow}>
              <Text style={s.checkboxLabel}>{form.commissionText.gstQuestion}</Text>
              <View style={s.checkboxItem}>
                <View style={s.checkbox}>
                  {p.commission.gstPayable && (
                    <Svg width={8} height={8} viewBox="0 0 10 10">
                      <Path d="M1.5 5.2 L4.2 8 L8.5 2" stroke="#000000" strokeWidth={1.6} fill="none" />
                    </Svg>
                  )}
                </View>
                <Text style={p.commission.gstPayable ? [s.checkboxLabel, s.fieldValue] : s.checkboxLabel}>Yes</Text>
              </View>
              <View style={s.checkboxItem}>
                <View style={s.checkbox}>
                  {!p.commission.gstPayable && (
                    <Svg width={8} height={8} viewBox="0 0 10 10">
                      <Path d="M1.5 5.2 L4.2 8 L8.5 2" stroke="#000000" strokeWidth={1.6} fill="none" />
                    </Svg>
                  )}
                </View>
                <Text style={!p.commission.gstPayable ? [s.checkboxLabel, s.fieldValue] : s.checkboxLabel}>No</Text>
              </View>
            </View>

            <Text>
              {form.commissionText.gstIfYesBeforeChoice}
              {p.commission.gstPayable ? (
                <Choice
                  selected={p.commission.gstTreatment === 'EXCLUSIVE' ? 'B' : 'A'}
                  optionA="inclusive"
                  optionB="exclusive"
                  initials={deletionInitials}
                />
              ) : (
                <Text>*inclusive / exclusive(1)</Text>
              )}
              {form.commissionText.gstIfYesAfterChoice}
            </Text>

            {form.commissionText.leaseRecordNote && (
              <View style={{ marginTop: 4 }}>
                <Text style={s.noteText}>{form.commissionText.leaseRecordNote}</Text>
                <View style={s.additionalLine}>
                  <Text style={s.fieldValue}>{p.commission.leaseRecord ?? ''}</Text>
                </View>
              </View>
            )}
          </View>
        </View>

        {form.commissionText.exclusivePostExpiryClauseB && (
          <View style={s.subClause} wrap={false}>
            <Text style={s.subClauseMarker}>( b )</Text>
            <Text style={s.subClauseBody}>{form.commissionText.exclusivePostExpiryClauseB}</Text>
          </View>
        )}

        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>{`( ${form.commissionText.noFaultClauseLetter} )`}</Text>
          <Text style={s.subClauseBody}>{form.commissionText.noFaultText}</Text>
        </View>

        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>{`( ${form.commissionText.hdbClauseLetter} )`}</Text>
          <Text style={s.subClauseBody}>{form.commissionText.hdbText}</Text>
        </View>

        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>{`( ${form.commissionText.renewalClauseLetter} )`}</Text>
          <Text style={s.subClauseBody}>
            {'On '}
            <Text style={s.fieldValue}>
              {p.commission.renewalPayable && p.commission.renewalOrdinal
                ? (stripTrailingRenewal(p.commission.renewalOrdinal) || '__________________')
                : '__________________'}
            </Text>
            {`(${form.commissionText.renewalOrdinalNoteNumber})`}
            {form.commissionText.renewalBeforeChoice}
            <Choice
              selected={p.commission.renewalPayable ? 'A' : 'B'}
              optionA="shall"
              optionB="shall not"
              initials={deletionInitials}
            />
            {form.commissionText.renewalAfterChoice}{' '}
            {form.commissionText.renewalPayablePrefix}
            {p.commission.renewalPayable && p.commission.renewalMode ? (
              formatCommissionAmount(
                p.commission.renewalMode,
                p.commission.renewalFixedAmount,
                p.commission.renewalRentEquivalent,
                '(1)',
              )
            ) : (
              <Text>*S$____________ / ____________(1) rent</Text>
            )}
            {' for '}
            <Text style={s.fieldValue}>
              {p.commission.renewalPayable && p.commission.renewalLeasePeriod
                ? p.commission.renewalLeasePeriod
                : '____________'}
            </Text>
            {`(${form.commissionText.renewalForPeriodNoteNumber}).`}
          </Text>
        </View>

        {/* Disclosure Requirements */}
        <Text style={s.clauseHeading} minPresenceAhead={50}>
          {form.clauseNumbers.disclosure}. {form.clauseTitles[form.clauseNumbers.disclosure]}
        </Text>
        <View
          style={s.subClause}
          wrap={Boolean(p.disclosure.conflictDetails && p.disclosure.conflictDetails.length >= 300)}
        >
          <Text style={s.subClauseMarker}>( a )</Text>
          <View style={s.subClauseBody}>
            <Text>
              {form.disclosureText.clauseABeforeChoice}
              <Choice
                selected={p.disclosure.hasConflict ? 'A' : 'B'}
                optionA="has"
                optionB="does not have"
                initials={deletionInitials}
                noteSuffix={`(1) (${form.disclosureText.conflictNoteNumber})`}
              />
              {form.disclosureText.clauseAAfterChoice}
            </Text>
            <View style={s.ruledBox}>
              <Text style={s.fieldValue}>
                {p.disclosure.hasConflict ? p.disclosure.conflictDetails : 'Nil'}
              </Text>
            </View>
          </View>
        </View>
        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>( b )</Text>
          <Text style={s.subClauseBody}>{form.disclosureText.clauseB}</Text>
        </View>

        {/* Property Inspection and Co-broking / Co-broking */}
        <Text style={s.clauseHeading} minPresenceAhead={50}>
          {form.clauseNumbers.coBroking}. {form.clauseTitles[form.clauseNumbers.coBroking]}
        </Text>
        {form.coBrokingText.inspectionClauseA && (
          <View style={s.subClause} wrap={false}>
            <Text style={s.subClauseMarker}>( a )</Text>
            <Text style={s.subClauseBody}>{form.coBrokingText.inspectionClauseA}</Text>
          </View>
        )}
        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>{`( ${form.coBrokingText.coBrokeClauseLetter} )`}</Text>
          <Text style={s.subClauseBody}>
            {form.coBrokingText.coBrokeBeforeChoice}
            <Choice
              selected={p.coBroking.allowed ? 'A' : 'B'}
              optionA={form.coBrokingText.coBrokeChoiceA}
              optionB={form.coBrokingText.coBrokeChoiceB}
              initials={deletionInitials}
            />
            {form.coBrokingText.coBrokeAfterChoice}
          </Text>
        </View>
        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>{`( ${form.coBrokingText.sharingClauseLetter} )`}</Text>
          <Text style={s.subClauseBody}>{form.coBrokingText.sharingText}</Text>
        </View>

        {/* Warranty by Landlord (Forms 3 & 7 only) */}
        {form.clauseNumbers.warranty && form.warrantyText && (
          <View wrap={false}>
            <Text style={s.clauseHeading}>
              {form.clauseNumbers.warranty}. {form.clauseTitles[form.clauseNumbers.warranty]}
            </Text>
            <Text style={s.paragraph}>
              {form.warrantyText.beforeChoice}
              <Choice
                selected={p.landlordWarranty === 'DULY_AUTHORISED' ? 'B' : 'A'}
                optionA={form.warrantyText.choiceA}
                optionB={form.warrantyText.choiceB}
                initials={deletionInitials}
              />
              {form.warrantyText.afterChoice}
            </Text>
          </View>
        )}

        {/* Schedules and Notes */}
        <View wrap={false}>
          <Text style={s.clauseHeading}>
            {form.clauseNumbers.schedulesAndNotes}. {form.clauseTitles[form.clauseNumbers.schedulesAndNotes]}
          </Text>
          <Text style={s.paragraph}>{form.schedulesAndNotesText}</Text>
        </View>

        {/* Applicable Law and Dispute Resolution */}
        <Text style={s.clauseHeading} minPresenceAhead={70}>
          {form.clauseNumbers.disputeResolution}. {form.clauseTitles[form.clauseNumbers.disputeResolution]}
        </Text>
        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>( a )</Text>
          <Text style={s.subClauseBody}>{form.disputeResolutionText.clauseA}</Text>
        </View>
        <View style={s.subClause} wrap={false}>
          <Text style={s.subClauseMarker}>( b )</Text>
          <Text style={s.subClauseBody}>{form.disputeResolutionText.clauseBIntro}</Text>
        </View>
        <View wrap={false}>
          <Text style={[s.bold, { marginLeft: 24, marginTop: 4 }]} minPresenceAhead={45}>
            {form.disputeResolutionText.mediationHeading}
          </Text>
          <View style={s.indentSubClause}>
            <Text style={s.subClauseMarker}>(i)</Text>
            <Text style={s.subClauseBody}>{form.disputeResolutionText.mediationI}</Text>
          </View>
        </View>
        <View style={s.indentSubClause} wrap={false}>
          <Text style={s.subClauseMarker}>(ii)</Text>
          <Text style={s.subClauseBody}>{form.disputeResolutionText.mediationII}</Text>
        </View>
        <View wrap={false}>
          <Text style={[s.bold, { marginLeft: 24, marginTop: 4 }]} minPresenceAhead={45}>
            {form.disputeResolutionText.arbitrationHeading}
          </Text>
          <View style={s.indentSubClause}>
            <Text style={s.subClauseMarker}>(iii)</Text>
            <Text style={s.subClauseBody}>{form.disputeResolutionText.arbitrationIII}</Text>
          </View>
        </View>
        <View style={s.indentSubClause} wrap={false}>
          <Text style={s.subClauseMarker}>(iv)</Text>
          <Text style={s.subClauseBody}>{form.disputeResolutionText.arbitrationIV}</Text>
        </View>

        {/* Additional Terms */}
        <View wrap={false}>
          <Text style={s.clauseHeading}>
            {form.clauseNumbers.additionalTerms}. {form.clauseTitles[form.clauseNumbers.additionalTerms]}
          </Text>
          <Text style={s.noteText}>{form.additionalTermsText.note}</Text>
          <Text style={s.paragraph}>
            {form.additionalTermsText.cannotConflictBeforeNote}({form.additionalTermsText.noteNumber})
            {form.additionalTermsText.cannotConflictAfterNote}
          </Text>
          {[0, 1, 2, 3, 4].map((lineIdx) => {
            const effectiveAdditionalDate = formatCeaDate(p.additionalTermsDate ?? agreement.agreementDate)
            const initialsLine = `Dated: ${effectiveAdditionalDate}   Initials: ${clientInitials ? `[${clientInitials}]` : '______'} / ${agentInitials ? `[${agentInitials}]` : '______'}`
            let content = ''
            if (usePinkSheet) {
              if (lineIdx === 0) {
                content = 'See attached Additional Terms attachment (to be printed in black ink on pink paper).'
              } else if (lineIdx === 1) {
                content = initialsLine
              }
            } else if (p.additionalTerms) {
              if (lineIdx < 4) {
                content = additionalLines[lineIdx] ?? ''
              } else {
                content = initialsLine
              }
            }
            return (
              <View key={lineIdx} style={s.additionalLine}>
                <Text style={s.fieldValue}>{content}</Text>
              </View>
            )
          })}
        </View>
      </Page>

      {/* SIGNATURE PAGE */}
      <Page size="A4" style={s.page}>
        <PageChrome agreement={agreement} headerLine={form.headerLine} />

        <Text style={s.clauseHeading}>{form.signaturePage.heading}</Text>
        <Text style={s.noteText}>{form.signaturePage.initialNote}</Text>

        {([1, 2, 3, 4] as const).map((slot) => {
          const client = clientsBySlot.get(slot)
          const sig = sigBySlot.get(slot)
          return (
            <View key={slot} style={s.sigCard} wrap={false}>
              <View style={s.sigCol}>
                {sig ? (
                  <Image src={sig.imageData} style={s.sigImage} />
                ) : (
                  <View style={s.sigLine} />
                )}
                <Text style={s.bold}>Signed by {form.clientLabel} ({slot})</Text>
                <Text>Name: <Text style={s.fieldValue}>{client?.name ?? '________________'}</Text></Text>
                <Text>
                  Date:{' '}
                  <Text style={s.fieldValue}>
                    {sig ? formatSgtCeaDate(sig.signedAt) : '________________'}
                  </Text>
                </Text>
              </View>
              <View style={s.sigCol}>
                {client?.hasInterpreter ? (
                  <>
                    <Text>
                      *Through the interpretation of{' '}
                      <Text style={s.fieldValue}>{client.interpreterName}</Text>
                    </Text>
                    {sig?.interpreterSignature ? (
                      <Image src={sig.interpreterSignature.imageData} style={s.sigImage} />
                    ) : (
                      <View style={s.sigLine} />
                    )}
                    <Text>Signed by interpreter:</Text>
                    <Text>
                      Interpreter’s NRIC No.{idNote}:{' '}
                      <Text style={s.fieldValue}>
                        {decryptedIds?.interpreters[slot] ?? client.interpreterIdNumberMasked ?? ''}
                      </Text>
                    </Text>
                    <Text>
                      Date:{' '}
                      <Text style={s.fieldValue}>
                        {sig?.interpreterSignature
                          ? formatSgtCeaDate(sig.interpreterSignature.signedAt)
                          : '________________'}
                      </Text>
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={s.struck}>*Through the interpretation of______________________</Text>
                    <Text style={s.struck}>Signed by interpreter:_________</Text>
                    <Text style={s.struck}>Interpreter’s NRIC No.{idNote}:</Text>
                    <Text style={s.struck}>Date:</Text>
                    {client && (() => {
                      const slotInitials = [sig?.initialsText?.trim() ?? '', agentInitials]
                        .filter(Boolean)
                        .join(' / ')
                      return slotInitials ? (
                        <Text style={s.initialMark}>{`[${slotInitials}]`}</Text>
                      ) : null
                    })()}
                  </>
                )}
              </View>
            </View>
          )
        })}

        {/* Salesperson / Estate Agent Signature Block */}
        <View style={[s.sigCard, { flexDirection: 'column', gap: 3 }]} wrap={false}>
          {agreement.salespersonSignature ? (
            <Image src={agreement.salespersonSignature.imageData} style={s.sigImage} />
          ) : (
            <View style={[s.sigLine, { width: 220 }]} />
          )}
          <Text>
            Signed by{' '}
            <Choice
              selected={p.salesperson.capacity === 'SALESPERSON' ? 'A' : 'B'}
              optionA="Salesperson for and on behalf of the Estate Agent"
              optionB="Estate Agent"
              initials={deletionInitials}
              noteSuffix={form.signaturePage.salespersonNoteNumbers.map((n) => `(${n})`).join(' ')}
            />
          </Text>
          <Text>
            Name of{' '}
            <Choice
              selected={p.salesperson.capacity === 'SALESPERSON' ? 'A' : 'B'}
              optionA="Salesperson"
              optionB="Estate Agent"
              initials={deletionInitials}
            />
            : <Text style={s.fieldValue}>{p.salesperson.name}</Text>
          </Text>
          <Text>
            NRIC No.{idNote}:{' '}
            <Text style={s.fieldValue}>
              {decryptedIds?.salesperson ?? p.salesperson.idNumberMasked ?? '______________'}
            </Text>
          </Text>
          <Text>
            Address: <Text style={s.fieldValue}>{p.salesperson.address}</Text>
          </Text>
          <Text>
            <Choice
              selected={p.salesperson.capacity === 'SALESPERSON' ? 'A' : 'B'}
              optionA="Salesperson Registration"
              optionB="Estate Agent Licence"
              initials=""
              noteSuffix=""
            />
            {' No.(1)'}
            {deletionInitials ? <Text style={s.initialMark}>{` [${deletionInitials}]`}</Text> : null}
            {': '}
            <Text style={s.fieldValue}>{p.salesperson.registrationNo}</Text>
          </Text>
          <Text>
            Telephone number: <Text style={s.fieldValue}>{p.salesperson.telephone}</Text>
          </Text>
          <Text>
            Date:{' '}
            <Text style={s.fieldValue}>
              {agreement.salespersonSignature
                ? formatSgtCeaDate(agreement.salespersonSignature.signedAt)
                : '________________'}
            </Text>
          </Text>
        </View>

        <Text style={[s.noteText, s.bold, { marginTop: 10 }]}>
          {form.signaturePage.immediateCopyNote}
        </Text>
      </Page>

      {/* SCHEDULE 1: EXPLANATORY NOTES */}
      <Page size="A4" style={s.page}>
        <PageChrome agreement={agreement} headerLine={form.headerLine} />
        <Text style={s.scheduleHeading}>SCHEDULE 1</Text>
        <Text style={s.scheduleSubHeading}>EXPLANATORY NOTES</Text>

        {form.schedule1Notes.map((note) => (
          <View key={note.number} style={s.scheduleNote} wrap={false}>
            <Text style={s.subClauseMarker}>({note.number})</Text>
            <Text style={s.scheduleNoteBody}>{note.text}</Text>
          </View>
        ))}
      </Page>

      {/* SCHEDULE 2: DUTIES OF ESTATE AGENT */}
      <Page size="A4" style={s.page}>
        <PageChrome agreement={agreement} headerLine={form.headerLine} />
        <Text style={s.scheduleHeading}>SCHEDULE 2</Text>
        <Text style={s.scheduleSubHeading}>DUTIES OF ESTATE AGENT</Text>
        <Text style={[s.paragraph, s.bold]}>The Estate Agent shall:</Text>

        {form.schedule2Duties
          .filter((d) => !d.hdbOnly)
          .map((duty) => (
            <View key={duty.letter} style={s.subClause} wrap={false}>
              <Text style={s.subClauseMarker}>{`( ${duty.letter} )`}</Text>
              <Text style={s.subClauseBody}>{duty.text}</Text>
            </View>
          ))}

        <Text style={[s.paragraph, s.bold, { marginTop: 10 }]}>{form.schedule2HdbNote}</Text>
        {form.schedule2Duties
          .filter((d) => d.hdbOnly)
          .map((duty) => (
            <View key={duty.letter} style={s.subClause} wrap={false}>
              <Text style={s.subClauseMarker}>{`( ${duty.letter} )`}</Text>
              <Text style={s.subClauseBody}>{duty.text}</Text>
            </View>
          ))}
      </Page>

      {/* OPTIONAL PINK OVERFLOW SHEET FOR ADDITIONAL TERMS (> 5 LINES) */}
      {usePinkSheet && (
        <Page size="A4" style={s.pinkPage}>
          <PageChrome agreement={agreement} headerLine={form.headerLine} isPinkSheet />
          <Text style={[s.scheduleHeading, { color: BLACK }]}>
            ADDITIONAL TERMS (ATTACHMENT TO PRESCRIBED FORM {form.formNumber})
          </Text>
          <Text style={[s.paragraph, { color: BLACK, fontSize: 9.5 }]}>
            Additional Terms attachment (to be printed in black ink on pink paper in a font not smaller than the
            prescribed terms, in accordance with Clause {form.clauseNumbers.additionalTerms} of CEA Prescribed Estate
            Agency Agreement Form {form.formNumber}). The Additional Terms cannot conflict with, vary or otherwise
            limit the prescribed terms of this Agreement.
          </Text>
          <Text style={[s.paragraph, { color: BLACK, fontSize: 9.5 }]}>
            Property: <Text style={s.fieldValue}>{p.propertyDescription}</Text>
          </Text>
          <Text style={[s.paragraph, { color: BLACK, fontSize: 9.5 }]}>
            Date:{' '}
            <Text style={s.fieldValue}>
              {formatCeaDate(p.additionalTermsDate ?? agreement.agreementDate)}
            </Text>
          </Text>
          <View style={{ marginTop: 10, padding: 10, borderWidth: 0.75, borderColor: BLACK }}>
            {additionalLines.map((line, index) => (
              <Text key={index} style={{ color: BLACK, fontSize: 9.5, lineHeight: 1.45 }}>
                {line || ' '}
              </Text>
            ))}
          </View>
          <View style={{ marginTop: 14, flexDirection: 'row', justifyContent: 'space-between' }} wrap={false}>
            <Text style={{ color: BLACK, fontSize: 9.5 }}>
              {form.clientLabel} Initials: <Text style={s.fieldValue}>{clientInitials || '____________'}</Text>
            </Text>
            <Text style={{ color: BLACK, fontSize: 9.5 }}>
              Estate Agent / Salesperson Initials:{' '}
              <Text style={s.fieldValue}>{agentInitials || '____________'}</Text>
            </Text>
          </View>
        </Page>
      )}
    </Document>
  )
}

export async function renderAgreementPdfBuffer(
  agreement: SerializedCeaAgreement,
  decryptedIds?: DecryptedAgreementIds,
): Promise<Buffer> {
  return renderToBuffer(
    <CeaAgencyAgreementDocument agreement={agreement} decryptedIds={decryptedIds} />,
  )
}

export async function generateAndStoreAgreementPdf(
  agreementId: string,
  actorId: string,
  options: { skipAuth?: boolean } = {},
): Promise<{
  storagePath: string
  pdfBytes: Uint8Array
  filename: string
  agreement: CeaAgencyAgreement
}> {
  const row = options.skipAuth
    ? await db.ceaAgencyAgreement.findUnique({ where: { id: agreementId } })
    : await db.ceaAgencyAgreement.findFirst({
        where: { id: agreementId, ...ceaAgreementScope(actorId) },
      })
  if (!row) throw new Error('Agreement not found')

  const serialized = serializeAgencyAgreement(row)
  const filename = `CEA Form ${serialized.formNumber} Estate Agency Agreement ${row.id.slice(0, 8)}.pdf`

  // Completed agreements retain their immutable stored PDF once generated.
  if (row.status === 'COMPLETED' && row.pdfPath) {
    const pdfBytes = await downloadCapture(row.pdfPath)
    return { storagePath: row.pdfPath, pdfBytes, filename, agreement: row }
  }

  const rawPayload = row.payload as unknown as CeaAgreementPayload
  const decryptedIds = decryptAgreementIdsForPdf(rawPayload)
  const pdfBuffer = await renderToBuffer(
    <CeaAgencyAgreementDocument agreement={serialized} decryptedIds={decryptedIds} />,
  )
  const hash = createHash('sha256').update(pdfBuffer).digest('hex').slice(0, 16)
  const storagePath = `cea/agreements/${row.id}/${hash}.pdf`
  await uploadBytes(storagePath, pdfBuffer, 'application/pdf')

  if (row.status !== 'COMPLETED') {
    const readyAt = new Date(Date.now() + PREVIEW_PURGE_DELAY_MS)
    await db.storagePurge.upsert({
      where: { path: storagePath },
      create: { path: storagePath, isPrefix: false, readyAt },
      update: { completedAt: null, readyAt },
    })
    return { storagePath, pdfBytes: pdfBuffer, filename, agreement: row }
  }

  const updatedCount = await db.ceaAgencyAgreement.updateMany({
    where: { id: row.id, status: 'COMPLETED', pdfPath: null },
    data: { pdfPath: storagePath },
  })
  const fresh = await db.ceaAgencyAgreement.findUniqueOrThrow({ where: { id: row.id } })
  if (updatedCount.count === 0 && fresh.status === 'COMPLETED' && fresh.pdfPath) {
    if (fresh.pdfPath !== storagePath) {
      const readyAt = new Date(Date.now() + PREVIEW_PURGE_DELAY_MS)
      await db.storagePurge
        .upsert({
          where: { path: storagePath },
          create: { path: storagePath, isPrefix: false, readyAt },
          update: { completedAt: null, readyAt },
        })
        .catch(() => undefined)
    }
    const immutableBytes = await downloadCapture(fresh.pdfPath)
    return { storagePath: fresh.pdfPath, pdfBytes: immutableBytes, filename, agreement: fresh }
  }

  return { storagePath, pdfBytes: pdfBuffer, filename, agreement: fresh }
}

/// Generates (or returns the immutable completed) statutory CEA Form PDF, stores it privately at
/// `cea/agreements/<id>/<hash>.pdf`, and returns a 10-minute signed download URL.
export async function agencyAgreementPdfUrl(
  agreementId: string,
  actorId: string,
  options: { skipAuth?: boolean } = {},
) {
  const row = options.skipAuth
    ? await db.ceaAgencyAgreement.findUnique({ where: { id: agreementId } })
    : await db.ceaAgencyAgreement.findFirst({
        where: { id: agreementId, ...ceaAgreementScope(actorId) },
      })
  if (!row) throw new Error('Agreement not found')

  const form = CEA_FORMS[row.formCode]
  const filename = `CEA Form ${form.formNumber} Estate Agency Agreement ${row.id.slice(0, 8)}.pdf`
  if (row.status === 'COMPLETED' && row.pdfPath) {
    const url = await createDownloadUrl(row.pdfPath, 10 * 60, filename, 'application/pdf')
    return { url, storagePath: row.pdfPath, filename }
  }

  const { storagePath } = await generateAndStoreAgreementPdf(agreementId, actorId, options)
  const url = await createDownloadUrl(storagePath, 10 * 60, filename, 'application/pdf')
  return { url, storagePath, filename }
}
