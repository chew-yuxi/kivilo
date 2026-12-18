// @react-pdf/renderer Image draws into the PDF and does not accept an HTML alt prop.
/* eslint-disable jsx-a11y/alt-text */
import { createHash } from 'node:crypto'
import { Document, Font, Image, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer'
import { actsAsAgent } from '@/lib/auth'
import { db } from '@/lib/db'
import { createDownloadUrl, downloadCapture, uploadBytes } from '@/lib/storage'
import {
  resolveChecklistParties,
  serializeRentalChecklist,
  type CheckAnswer,
  type SerializedRentalChecklist,
} from './rental-checklist'
import { ANNEX_A_CHECKLIST, formatCeaDate, formatSgtCeaDate } from './statutory-text'

Font.registerHyphenationCallback((word) => [word])

const BLACK = '#000000'
const INK = '#111827'
const MUTED = '#4B5563'
const RULE = '#9CA3AF'
const LIGHT_BG = '#F9FAFB'
const HDB_BG = '#FDF2F8'
const HDB_BORDER = '#BE185D'
const PREVIEW_PURGE_DELAY_MS = 3 * 60 * 60 * 1000

// No `lineHeight` on the page style: in @react-pdf 4.9 it stops page numbers drawing.
const s = StyleSheet.create({
  page: {
    paddingTop: 38,
    paddingBottom: 52,
    paddingHorizontal: 38,
    fontFamily: 'Helvetica',
    fontSize: 8.5,
    color: INK,
  },
  header: {
    position: 'absolute',
    top: 16,
    left: 38,
    right: 38,
    borderBottomWidth: 0.75,
    borderBottomColor: RULE,
    paddingBottom: 3,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7.2,
    color: MUTED,
  },
  footer: {
    position: 'absolute',
    bottom: 16,
    left: 38,
    right: 38,
    borderTopWidth: 0.75,
    borderTopColor: RULE,
    paddingTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7.2,
    color: MUTED,
  },
  annexLabel: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: BLACK,
  },
  title: {
    fontSize: 11.5,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: BLACK,
    marginTop: 2,
  },
  subtitle: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    textAlign: 'center',
    color: INK,
    marginTop: 2,
    marginBottom: 8,
  },
  metaBox: {
    borderWidth: 0.75,
    borderColor: RULE,
    padding: 7,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 3,
  },
  sectionHeading: {
    fontSize: 8.8,
    fontFamily: 'Helvetica-Bold',
    color: BLACK,
    marginTop: 8,
    marginBottom: 4,
    lineHeight: 1.32,
  },
  table: {
    borderWidth: 0.75,
    borderColor: RULE,
    marginBottom: 6,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: LIGHT_BG,
    borderBottomWidth: 0.75,
    borderBottomColor: RULE,
    paddingVertical: 4,
    paddingHorizontal: 5,
    fontFamily: 'Helvetica-Bold',
    fontSize: 7.8,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: RULE,
    paddingVertical: 4,
    paddingHorizontal: 5,
  },
  colNum: {
    width: 18,
    fontFamily: 'Helvetica-Bold',
  },
  colDesc: {
    flex: 1,
    paddingRight: 6,
    lineHeight: 1.32,
  },
  colChecked: {
    width: 64,
    textAlign: 'center',
    fontFamily: 'Helvetica-Bold',
  },
  colRemarks: {
    width: 115,
    paddingLeft: 4,
    lineHeight: 1.25,
  },
  footnote: {
    fontSize: 7.4,
    color: MUTED,
    lineHeight: 1.32,
    marginTop: 4,
    marginBottom: 6,
  },
  notesBox: {
    borderWidth: 0.7,
    borderColor: RULE,
    backgroundColor: LIGHT_BG,
    padding: 7,
    marginTop: 6,
  },
  noteRow: {
    flexDirection: 'row',
    marginTop: 3,
  },
  noteNum: {
    width: 16,
    fontFamily: 'Helvetica-Bold',
  },
  noteBody: {
    flex: 1,
    fontSize: 7.8,
    lineHeight: 1.32,
  },
  subNoteRow: {
    flexDirection: 'row',
    marginTop: 2,
    marginLeft: 12,
  },
  subNoteLetter: {
    width: 18,
    fontFamily: 'Helvetica-Bold',
    fontSize: 7.8,
  },
  declarationHeading: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: BLACK,
    marginTop: 10,
    marginBottom: 3,
  },
  paragraph: {
    fontSize: 8.4,
    lineHeight: 1.35,
  },
  hdbCallout: {
    marginTop: 5,
    padding: 6,
    borderWidth: 0.85,
    borderColor: HDB_BORDER,
    backgroundColor: HDB_BG,
  },
  sigGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  sigBox: {
    flex: 1,
    borderWidth: 0.7,
    borderColor: RULE,
    padding: 7,
  },
  sigImage: {
    height: 36,
    width: 130,
    objectFit: 'contain',
    marginBottom: 3,
  },
  sigLine: {
    borderBottomWidth: 0.7,
    borderBottomColor: BLACK,
    height: 30,
    marginBottom: 4,
  },
  bold: {
    fontFamily: 'Helvetica-Bold',
  },
  small: {
    fontSize: 7.5,
    color: MUTED,
  },
})

export type ChecklistPdfContext = {
  propertyAddress: string
  isHdb: boolean
  rentalStartDate: string
  rentalEndDate: string
  landlordName: string
  mainTenantName: string
  checklist: SerializedRentalChecklist
}

function answerLabel(answer: CheckAnswer): string {
  if (answer === 'YES') return 'Yes'
  if (answer === 'NO') return 'No'
  return 'N/A'
}

function formatPortal(portal: string | null): string {
  switch (portal) {
    case 'ICA_NRIC':
      return 'ICA (NRIC)'
    case 'ICA_PHYSICAL_LTP':
      return 'ICA (Physical LTP)'
    case 'FILESG_DIGITAL_LTP':
      return 'FileSG (Digital LTP)'
    case 'MOM_SGWORKPASS':
      return 'MOM SGWorkPass'
    default:
      return 'Pending'
  }
}

function formatPassType(passType: string): string {
  switch (passType) {
    case 'NRIC':
      return 'NRIC'
    case 'EMPLOYMENT_PASS':
      return 'Employment Pass'
    case 'S_PASS':
      return 'S Pass'
    case 'WORK_PERMIT':
      return 'Work Permit'
    case 'DEPENDANT_PASS':
      return 'Dependant’s Pass'
    case 'STUDENT_PASS':
      return 'Student’s Pass'
    case 'LTVP':
      return 'Long-Term Visit Pass'
    case 'IMMIGRATION_EXEMPTION':
      return 'Immigration Exemption'
    default:
      return 'Other Pass'
  }
}

export function CeaRentalChecklistDocument({ ctx }: { ctx: ChecklistPdfContext }) {
  const { checklist } = ctx
  const statusBadge =
    checklist.status === 'DRAFT'
      ? ' [DRAFT]'
      : checklist.status === 'VOIDED'
        ? ' [VOID]'
        : ''
  const hashDisplay = checklist.contentHash
    ? `SHA-256 ${checklist.contentHash.slice(0, 16)}`
    : `Draft ${checklist.id.slice(0, 10)}`

  return (
    <Document title={`CEA Annex A Checklist - ${ctx.propertyAddress}`} author="Kivilo">
      <Page size="A4" style={s.page}>
        <View fixed style={s.header}>
          <Text>CEA Practice Guidelines (PGD 24 March 2023) | Annex A</Text>
          <Text>
            Ref: {checklist.id.slice(0, 10).replace(/_+$/, '').toUpperCase()}
            {statusBadge}
          </Text>
        </View>

        <View fixed style={s.footer}>
          <Text>{hashDisplay} | Retain for at least 5 years (COPEA para 7(1))</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>

        <Text style={s.annexLabel}>{ANNEX_A_CHECKLIST.annexLabel}</Text>
        <Text style={s.title}>{ANNEX_A_CHECKLIST.title}</Text>
        <Text style={s.subtitle}>{ANNEX_A_CHECKLIST.subtitle}</Text>

        <View style={s.metaBox} wrap={false}>
          <Text>
            Address of Property: <Text style={s.bold}>{ctx.propertyAddress}</Text>
            {ctx.isHdb ? '  [HDB Flat]' : ''}
          </Text>
          <View style={s.metaRow}>
            <Text>
              Rental start date: <Text style={s.bold}>{formatCeaDate(ctx.rentalStartDate)}</Text>
            </Text>
            <Text>
              Rental end date: <Text style={s.bold}>{formatCeaDate(ctx.rentalEndDate)}</Text>
            </Text>
          </View>
        </View>

        {/* Important Notes 1-4 (Verbatim, positioned right after Property/Dates per official Annex A) */}
        <View style={[s.notesBox, { marginTop: 0, marginBottom: 6 }]} wrap={false}>
          <Text style={[s.bold, { fontSize: 8.5, marginBottom: 2 }]}>
            {ANNEX_A_CHECKLIST.importantNotesHeading}
          </Text>
          {ANNEX_A_CHECKLIST.importantNotes.map((note) => (
            <View key={note.number}>
              <View style={s.noteRow}>
                <Text style={s.noteNum}>{note.number}.</Text>
                <Text style={s.noteBody}>{note.text}</Text>
              </View>
              {'subItems' in note &&
                note.subItems.map((sub) => (
                  <View key={sub.letter} style={s.subNoteRow}>
                    <Text style={s.subNoteLetter}>({sub.letter})</Text>
                    <Text style={s.noteBody}>{sub.text}</Text>
                  </View>
                ))}
            </View>
          ))}
        </View>

        {/* SC / SPR Checks Table */}
        <Text style={s.sectionHeading}>{ANNEX_A_CHECKLIST.scSprHeading}</Text>
        <View style={s.table}>
          <View style={s.tableHeader}>
            <Text style={s.colNum}>#</Text>
            <Text style={s.colDesc}>Check Required</Text>
            <Text style={s.colChecked}>Checked (Yes or No)</Text>
            <Text style={s.colRemarks}>Remarks</Text>
          </View>
          {ANNEX_A_CHECKLIST.scSprChecks.map((item) => {
            const state = checklist.checks[item.key]
            return (
              <View key={item.key} style={s.tableRow} wrap={false}>
                <Text style={s.colNum}>{item.number}</Text>
                <Text style={s.colDesc}>{item.text}</Text>
                <Text style={s.colChecked}>
                  {checklist.hasScSpr ? answerLabel(state.checked) : 'N/A'}
                </Text>
                <Text style={s.colRemarks}>
                  {checklist.hasScSpr ? state.remarks : 'No SC/SPR tenant or occupier'}
                </Text>
              </View>
            )
          })}
        </View>

        {/* Foreigner Checks Table */}
        <Text style={s.sectionHeading}>{ANNEX_A_CHECKLIST.foreignerHeading}</Text>
        <View style={s.table}>
          <View style={s.tableHeader}>
            <Text style={s.colNum}>#</Text>
            <Text style={s.colDesc}>Check Required</Text>
            <Text style={s.colChecked}>Checked (Yes or No)</Text>
            <Text style={s.colRemarks}>Remarks</Text>
          </View>
          {ANNEX_A_CHECKLIST.foreignerChecks.map((item) => {
            const state = checklist.checks[item.key]
            return (
              <View key={item.key} style={s.tableRow} wrap={false}>
                <Text style={s.colNum}>{item.number}</Text>
                {item.key === 'fg1' ? (
                  <Text style={s.colDesc}>
                    Check original immigration pass/work pass/student pass or other passes
                    <Text style={{ fontSize: 6 }}>2</Text>
                    {' and make copies.'}
                  </Text>
                ) : (
                  <Text style={s.colDesc}>{item.text}</Text>
                )}
                <Text style={s.colChecked}>
                  {checklist.hasForeigner ? answerLabel(state.checked) : 'N/A'}
                </Text>
                <Text style={s.colRemarks}>
                  {checklist.hasForeigner ? state.remarks : 'No foreign tenant or occupier'}
                </Text>
              </View>
            )
          })}
        </View>

        {/* Verbatim Footnote 2 */}
        <Text style={s.footnote}>
          <Text style={{ fontSize: 6 }}>2</Text> {ANNEX_A_CHECKLIST.footnote2}
        </Text>

        {/* DECLARATION (Verbatim) */}
        <View wrap={false}>
          <Text style={s.declarationHeading}>{ANNEX_A_CHECKLIST.declarationHeading}</Text>
          <Text style={s.paragraph}>{ANNEX_A_CHECKLIST.declarationText}</Text>

          <View style={s.sigGrid}>
            <View style={s.sigBox}>
              {checklist.landlordResSignature ? (
                <Image src={checklist.landlordResSignature.imageData} style={s.sigImage} />
              ) : (
                <View style={s.sigLine} />
              )}
              <Text style={s.small}>(Signature of Real Estate Salesperson)</Text>
              <Text style={[s.bold, { marginTop: 2 }]}>Real Estate Salesperson representing Landlord</Text>
              <Text>Name: <Text style={s.bold}>{checklist.landlordResSignature?.name ?? ''}</Text></Text>
              <Text>Registration No: <Text style={s.bold}>{checklist.landlordResSignature?.registrationNo ?? ''}</Text></Text>
              <Text>Estate Agent: <Text style={s.bold}>{checklist.landlordResSignature?.estateAgent ?? ''}</Text></Text>
              <Text>
                Date:{' '}
                <Text style={s.bold}>
                  {checklist.landlordResSignature
                    ? formatSgtCeaDate(checklist.landlordResSignature.signedAt)
                    : ''}
                </Text>
              </Text>
            </View>

            <View style={s.sigBox}>
              {checklist.tenantResSignature ? (
                <Image src={checklist.tenantResSignature.imageData} style={s.sigImage} />
              ) : (
                <View style={s.sigLine} />
              )}
              <Text style={s.small}>(Signature of Real Estate Salesperson)</Text>
              <Text style={[s.bold, { marginTop: 2 }]}>Real Estate Salesperson representing Tenant</Text>
              <Text>Name: <Text style={s.bold}>{checklist.tenantResSignature?.name ?? ''}</Text></Text>
              <Text>Registration No: <Text style={s.bold}>{checklist.tenantResSignature?.registrationNo ?? ''}</Text></Text>
              <Text>Estate Agent: <Text style={s.bold}>{checklist.tenantResSignature?.estateAgent ?? ''}</Text></Text>
              <Text>
                Date:{' '}
                <Text style={s.bold}>
                  {checklist.tenantResSignature
                    ? formatSgtCeaDate(checklist.tenantResSignature.signedAt)
                    : ''}
                </Text>
              </Text>
            </View>
          </View>
        </View>

        {/* ACKNOWLEDGEMENT (Verbatim, including mandatory HDB compliance sentence) */}
        <View wrap={false}>
          <Text style={s.declarationHeading}>{ANNEX_A_CHECKLIST.acknowledgementHeading}</Text>
          <View style={ctx.isHdb ? s.hdbCallout : undefined}>
            <Text style={s.paragraph}>{ANNEX_A_CHECKLIST.acknowledgementText}</Text>
          </View>

          <View style={s.sigGrid}>
            <View style={s.sigBox}>
              {checklist.landlordAcknowledgement ? (
                <Image src={checklist.landlordAcknowledgement.imageData} style={s.sigImage} />
              ) : (
                <View style={s.sigLine} />
              )}
              <Text style={s.small}>(Signature of Landlord)</Text>
              <Text style={{ marginTop: 2 }}>
                Name of Landlord:{' '}
                <Text style={s.bold}>{checklist.landlordAcknowledgement?.name ?? ctx.landlordName}</Text>
              </Text>
              <Text>
                Date:{' '}
                <Text style={s.bold}>
                  {checklist.landlordAcknowledgement
                    ? formatSgtCeaDate(checklist.landlordAcknowledgement.signedAt)
                    : ''}
                </Text>
              </Text>
            </View>

            <View style={s.sigBox}>
              {checklist.tenantAcknowledgement ? (
                <Image src={checklist.tenantAcknowledgement.imageData} style={s.sigImage} />
              ) : (
                <View style={s.sigLine} />
              )}
              <Text style={s.small}>(Signature of Main Tenant)</Text>
              <Text style={{ marginTop: 2 }}>
                Name of Main Tenant:{' '}
                <Text style={s.bold}>{checklist.tenantAcknowledgement?.name ?? ctx.mainTenantName}</Text>
              </Text>
              <Text>
                Date:{' '}
                <Text style={s.bold}>
                  {checklist.tenantAcknowledgement
                    ? formatSgtCeaDate(checklist.tenantAcknowledgement.signedAt)
                    : ''}
                </Text>
              </Text>
            </View>
          </View>
        </View>

        {/* Official Verification Portals Table */}
        <View style={{ marginTop: 10 }} wrap={false}>
          <Text style={s.sectionHeading}>{ANNEX_A_CHECKLIST.verificationPortalsHeading}</Text>
          <View style={s.table}>
            <View style={s.tableHeader}>
              <Text style={{ width: 26 }}>S/N</Text>
              <Text style={{ flex: 1 }}>Description</Text>
              <Text style={{ width: 175 }}>Official Portal</Text>
            </View>
            {ANNEX_A_CHECKLIST.verificationPortals.map((portal) => (
              <View key={portal.portalKey} style={s.tableRow} wrap={false}>
                <Text style={{ width: 26, fontFamily: 'Helvetica-Bold' }}>{portal.sn}</Text>
                <Text style={{ flex: 1, paddingRight: 6 }}>{portal.description}</Text>
                <Text style={{ width: 175 }}>
                  {portal.portalName}{'\n'}
                  {portal.url}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Appendix: Occupier Verification Summary & Attached Proofs */}
        <Text style={s.sectionHeading} break>
          Appendix: Occupier Verification Summary & Attached Proofs ({checklist.occupiers.length})
        </Text>
        <View style={s.table}>
          <View style={s.tableHeader}>
            <Text style={{ width: 92, paddingRight: 5 }}>Full Name</Text>
            <Text style={{ width: 64, paddingRight: 5 }}>Role</Text>
            <Text style={{ width: 56, paddingRight: 5 }}>Status</Text>
            <Text style={{ width: 78, paddingRight: 5 }}>ID / Pass</Text>
            <Text style={{ width: 58, paddingRight: 5 }}>Masked ID</Text>
            <Text style={{ width: 54, paddingRight: 5 }}>Pass Expiry</Text>
            <Text style={{ flex: 1 }}>Portal & Verification</Text>
          </View>
          {checklist.occupiers.length === 0 ? (
            <View style={s.tableRow}>
              <Text style={s.small}>No individual tenant or occupier entries recorded yet.</Text>
            </View>
          ) : (
            checklist.occupiers.map((occ) => (
              <View key={occ.id} style={s.tableRow} wrap={false}>
                <Text style={{ width: 92, paddingRight: 5, fontFamily: 'Helvetica-Bold' }}>{occ.fullName}</Text>
                <Text style={{ width: 64, paddingRight: 5 }}>{occ.role.replace('_', ' ')}</Text>
                <Text style={{ width: 56, paddingRight: 5 }}>{occ.residency}</Text>
                <Text style={{ width: 78, paddingRight: 5 }}>
                  {formatPassType(occ.idOrPassType)}
                  {occ.isDigitalLtp ? ' (Digital)' : ''}
                </Text>
                <Text style={{ width: 58, paddingRight: 5 }}>{occ.idNumberMasked ?? 'Not recorded'}</Text>
                <Text style={{ width: 54, paddingRight: 5 }}>
                  {occ.passExpiryDate ? formatCeaDate(occ.passExpiryDate) : 'N/A'}
                </Text>
                <Text style={{ flex: 1 }}>
                  {formatPortal(occ.verificationPortal)}
                  {occ.faceToFaceVerified ? ' | Face-to-face OK' : ''}
                  {occ.verifiedAt ? ` | ${formatSgtCeaDate(occ.verifiedAt)}` : ''}
                </Text>
              </View>
            ))
          )}
        </View>

        {checklist.evidenceFiles.length > 0 && (
          <View style={{ marginBottom: 6 }} wrap={false}>
            <Text style={[s.bold, { fontSize: 8 }]}>
              Attached Verification Proofs Retained Privately ({checklist.evidenceFiles.length}):
            </Text>
            {checklist.evidenceFiles.map((file, idx) => (
              <Text key={file.id} style={s.small}>
                {idx + 1}. {file.fileName}
                {file.label ? ` (${file.label})` : ''} | Uploaded {formatSgtCeaDate(file.uploadedAt)}
              </Text>
            ))}
          </View>
        )}
      </Page>
    </Document>
  )
}

export async function renderChecklistPdfBuffer(ctx: ChecklistPdfContext): Promise<Buffer> {
  return renderToBuffer(<CeaRentalChecklistDocument ctx={ctx} />)
}

export async function generateAndStoreChecklistPdf(
  tenancyId: string,
  actorId: string,
  options: { skipAuth?: boolean } = {},
): Promise<{
  storagePath: string
  pdfBytes: Uint8Array
  filename: string
}> {
  const tenancy = await db.tenancy.findFirst({
    where: options.skipAuth ? { id: tenancyId } : { id: tenancyId, ...actsAsAgent(actorId) },
    include: {
      property: true,
      landlord: { select: { name: true } },
      tenant: { select: { name: true } },
      ceaRentalChecklist: true,
    },
  })
  if (!tenancy || !tenancy.ceaRentalChecklist) {
    throw new Error('Checklist not found')
  }

  const checklistRow = tenancy.ceaRentalChecklist
  const filename = `CEA Annex A Rental Checklist ${checklistRow.id.slice(0, 8)}.pdf`

  // Completed checklists retain their immutable stored PDF once generated.
  if (checklistRow.status === 'COMPLETED' && checklistRow.pdfPath) {
    const pdfBytes = await downloadCapture(checklistRow.pdfPath)
    return { storagePath: checklistRow.pdfPath, pdfBytes, filename }
  }

  const serialized = serializeRentalChecklist(checklistRow)
  const parties = resolveChecklistParties(checklistRow.frozenSnapshot, tenancy)
  const ctx: ChecklistPdfContext = {
    propertyAddress: parties.propertyAddress,
    isHdb: parties.isHdb,
    rentalStartDate: parties.rentalStartDate,
    rentalEndDate: parties.rentalEndDate,
    landlordName: parties.landlordName,
    mainTenantName: parties.tenantName,
    checklist: serialized,
  }

  const pdfBuffer = await renderToBuffer(<CeaRentalChecklistDocument ctx={ctx} />)
  const hash = createHash('sha256').update(pdfBuffer).digest('hex').slice(0, 16)
  const storagePath = `cea/checklists/${checklistRow.id}/${hash}.pdf`
  await uploadBytes(storagePath, pdfBuffer, 'application/pdf')

  if (checklistRow.status !== 'COMPLETED') {
    const readyAt = new Date(Date.now() + PREVIEW_PURGE_DELAY_MS)
    await db.storagePurge.upsert({
      where: { path: storagePath },
      create: { path: storagePath, isPrefix: false, readyAt },
      update: { completedAt: null, readyAt },
    })
    return { storagePath, pdfBytes: pdfBuffer, filename }
  }

  const updatedCount = await db.ceaRentalChecklist.updateMany({
    where: { id: checklistRow.id, status: 'COMPLETED', pdfPath: null },
    data: { pdfPath: storagePath },
  })
  if (updatedCount.count === 0) {
    const fresh = await db.ceaRentalChecklist.findUnique({ where: { id: checklistRow.id } })
    if (fresh?.status === 'COMPLETED' && fresh.pdfPath) {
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
      return { storagePath: fresh.pdfPath, pdfBytes: immutableBytes, filename }
    }
  }

  return { storagePath, pdfBytes: pdfBuffer, filename }
}

/// Generates (or returns the immutable completed) official CEA Annex A PDF at
/// `cea/checklists/<id>/<hash>.pdf` and returns a 10-minute signed download URL.
export async function rentalChecklistPdfUrl(
  tenancyId: string,
  actorId: string,
  options: { skipAuth?: boolean } = {},
) {
  const tenancy = await db.tenancy.findFirst({
    where: options.skipAuth ? { id: tenancyId } : { id: tenancyId, ...actsAsAgent(actorId) },
    select: {
      ceaRentalChecklist: {
        select: { id: true, status: true, pdfPath: true },
      },
    },
  })
  if (!tenancy || !tenancy.ceaRentalChecklist) {
    throw new Error('Checklist not found')
  }
  const checklistRow = tenancy.ceaRentalChecklist
  const filename = `CEA Annex A Rental Checklist ${checklistRow.id.slice(0, 8)}.pdf`
  if (checklistRow.status === 'COMPLETED' && checklistRow.pdfPath) {
    const url = await createDownloadUrl(checklistRow.pdfPath, 10 * 60, filename, 'application/pdf')
    return { url, storagePath: checklistRow.pdfPath, filename }
  }

  const { storagePath } = await generateAndStoreChecklistPdf(tenancyId, actorId, options)
  const url = await createDownloadUrl(storagePath, 10 * 60, filename, 'application/pdf')
  return { url, storagePath, filename }
}
