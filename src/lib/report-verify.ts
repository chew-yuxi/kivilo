export type ReportSignatureVerification = {
  role: 'Landlord' | 'Tenant' | 'Agent'
  name: string
  signedAt: string
  fingerprint: string | null
}

export type ReportVerification = {
  kind: string
  property: string
  issuedAt: string
  newerCopyIssuedAt: string | null
  isSample: boolean
  sha256: string
  sampleNote?: string
  signatures: ReportSignatureVerification[]
}

/// Exact SHA-256 hex digest of `marketing/public/reports/property-condition-report.pdf`.
export const SAMPLE_REPORT_SHA256 =
  '5fb5363cb9daf0cd20d05321030efe3bb2f9658c0e3290f23d4129b1bcc98d12'

export const SAMPLE_REPORT_URL =
  'https://kivilo.app/reports/property-condition-report.pdf'

export const SAMPLE_REPORT_FILENAME = 'property-condition-report.pdf'

export const SAMPLE_REPORT_VERIFICATION: ReportVerification = {
  kind: 'Check-in condition report (Sample)',
  property: 'Apartment 08-12, Linden Court',
  issuedAt: '24 October 2026 at 11:08 am',
  newerCopyIssuedAt: null,
  isSample: true,
  sha256: SAMPLE_REPORT_SHA256,
  sampleNote:
    'Published Kivilo sample report (Report ET102426, Elm & Tide). Property details and signatures are fictional for demonstration.',
  signatures: [
    {
      role: 'Landlord',
      name: 'Alex Lim',
      signedAt: '24 October 2026 at 11:05 am',
      fingerprint: '2687 F41D 2583 E0F0',
    },
    {
      role: 'Tenant',
      name: 'Jim Tan',
      signedAt: '24 October 2026 at 11:08 am',
      fingerprint: '2687 F41D 2583 E0F0',
    },
  ],
}

/// Recognizes Kivilo's own downloadable sample PDF when no production `IssuedReportFile`
/// row matches the hash, so agents testing the verifier with the sample file see a valid
/// sample verification instead of a false rejection.
export function matchSampleReport(sha256: string): ReportVerification | null {
  const normalized = sha256.trim().toLowerCase()
  if (normalized !== SAMPLE_REPORT_SHA256) return null
  return {
    ...SAMPLE_REPORT_VERIFICATION,
    signatures: SAMPLE_REPORT_VERIFICATION.signatures.map((signature) => ({ ...signature })),
  }
}
