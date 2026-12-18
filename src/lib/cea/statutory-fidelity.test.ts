import { describe, expect, it } from 'vitest'
import {
  ANNEX_A_CHECKLIST,
  CEA_FORMS,
  formatCeaDate,
  formatUtcIsoDate,
  isWithinThreeCalendarMonths,
  maxExclusiveExpiryDate,
  parseUtcCalendarDate,
} from './statutory-text'

describe('CEA statutory text fidelity (Forms 3, 4, 7, 8)', () => {
  it('defines exact clause counts and titles for Form 3 (10 clauses)', () => {
    const f = CEA_FORMS.FORM_3
    expect(f.exclusive).toBe(false)
    expect(f.clientRole).toBe('LANDLORD')
    expect(Object.keys(f.clauseTitles).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(f.clauseTitles[1]).toBe('Parties to Agreement')
    expect(f.clauseTitles[2]).toBe('Appointment of Estate Agent by Landlord')
    expect(f.clauseTitles[3]).toBe('Scope of Agency and Duties of Estate Agent')
    expect(f.clauseTitles[4]).toBe('Commission')
    expect(f.clauseTitles[5]).toBe('Disclosure Requirements')
    expect(f.clauseTitles[6]).toBe('Property Inspection and Co-broking')
    expect(f.clauseTitles[7]).toBe('Warranty by Landlord')
    expect(f.clauseTitles[8]).toBe('Schedules and Notes')
    expect(f.clauseTitles[9]).toBe('Applicable Law and Dispute Resolution')
    expect(f.clauseTitles[10]).toBe('Additional Terms')
    expect(f.schedule1Notes).toHaveLength(13)
    expect(f.schedule1Notes.map((n) => n.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
    expect(f.schedule2Duties).toHaveLength(8)
    expect(f.schedule2Duties.map((d) => d.letter)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(f.schedule2Duties.filter((d) => d.hdbOnly).map((d) => d.letter)).toEqual(['g', 'h'])
    expect(f.signaturePage.immediateCopyNote).toBe(
      'Note: The Estate Agent must provide the original or a copy of this Agreement to the Landlord immediately upon signing.',
    )
  })

  it('defines exact clause counts and titles for Form 4 (9 clauses)', () => {
    const f = CEA_FORMS.FORM_4
    expect(f.exclusive).toBe(false)
    expect(f.clientRole).toBe('TENANT')
    expect(Object.keys(f.clauseTitles).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(f.clauseTitles[6]).toBe('Co-broking')
    expect(f.clauseTitles[7]).toBe('Schedules and Notes')
    expect(f.clauseTitles[8]).toBe('Applicable Law and Dispute Resolution')
    expect(f.clauseTitles[9]).toBe('Additional Terms')
    expect(f.warrantyText).toBeNull()
    expect(f.coBrokingText.coBrokeChoiceA).toBe('authorizes')
    expect(f.coBrokingText.coBrokeChoiceB).toBe('does not authorise')
    expect(f.schedule1Notes).toHaveLength(13)
    expect(f.schedule2Duties).toHaveLength(8)
    expect(f.schedule2Duties.map((d) => d.letter)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(f.signaturePage.immediateCopyNote).toBe(
      'Note: The Estate Agent must provide the original or a copy of this Agreement to the Tenant immediately upon signing.',
    )
  })

  it('defines exact clause counts, 14 notes, and 11 duties for Exclusive Form 7 (12 clauses)', () => {
    const f = CEA_FORMS.FORM_7
    expect(f.exclusive).toBe(true)
    expect(f.clientRole).toBe('LANDLORD')
    expect(f.renewalSubtitleSuffix).toBe('RENEWAL OF AGREEMENT')
    expect(Object.keys(f.clauseTitles).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(f.clauseTitles[3]).toBe('Validity Period/Renewal')
    expect(f.clauseTitles[5]).toBe('Expected Rental and Collection of Money')
    expect(f.clauseTitles[6]).toBe('Commission')
    expect(f.clauseTitles[9]).toBe('Warranty by Landlord')
    expect(f.clauseTitles[12]).toBe('Additional Terms')
    expect(f.schedule1Notes).toHaveLength(14)
    expect(f.schedule1Notes.map((n) => n.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ])
    expect(f.schedule2Duties).toHaveLength(11)
    expect(f.schedule2Duties.map((d) => d.letter)).toEqual([
      'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k',
    ])
    expect(f.schedule2Duties.filter((d) => d.hdbOnly).map((d) => d.letter)).toEqual(['j', 'k'])
    expect(f.validityPeriodText?.clauseAEnd).toContain('or 3 calendar months after the Commencement Date, whichever date is earlier')
    expect(f.commissionText.exclusivePostExpiryClauseB).toContain('within 3 calendar months after the Expiry Date')
    expect(f.commissionText.renewalAfterChoice).toContain('pay further commission to the Agent.')
  })

  it('defines exact clause counts, 13 notes, and 9 duties for Exclusive Form 8 (10 clauses)', () => {
    const f = CEA_FORMS.FORM_8
    expect(f.exclusive).toBe(true)
    expect(f.clientRole).toBe('TENANT')
    expect(f.renewalSubtitleSuffix).toBe('RENEWAL AGREEMENT')
    expect(Object.keys(f.clauseTitles).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(f.clauseTitles[3]).toBe('Validity Period/Renewal')
    expect(f.clauseTitles[5]).toBe('Commission')
    expect(f.clauseTitles[7]).toBe('Co-broking')
    expect(f.clauseTitles[10]).toBe('Additional Terms')
    expect(f.expectedRentalText).toBeNull()
    expect(f.warrantyText).toBeNull()
    expect(f.schedule1Notes).toHaveLength(13)
    expect(f.schedule2Duties).toHaveLength(9)
    expect(f.schedule2Duties.map((d) => d.letter)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    expect(f.schedule2Duties.filter((d) => d.hdbOnly).map((d) => d.letter)).toEqual(['h', 'i'])
    expect(f.commissionText.exclusivePostExpiryClauseB).toContain(
      'the availability of the Property for lease from the Landlord was made known to the Tenant by the Estate Agent.',
    )
  })

  it('preserves pink sheet instruction and statutory dispute resolution verbatim across all four forms', () => {
    for (const form of Object.values(CEA_FORMS)) {
      expect(form.additionalTermsText.note).toContain(
        'written/printed in black ink on a separate sheet of paper which must be pink in color and in a font not smaller than the font of the above terms.',
      )
      expect(form.disputeResolutionText.clauseA).toBe('This Agreement shall be governed by the laws of Singapore.')
      expect(form.disputeResolutionText.mediationI).toContain('mediation scheme prescribed by the CEA')
      expect(form.disputeResolutionText.arbitrationIII).toContain('arbitration scheme prescribed by the CEA')
      expect(form.signaturePage.initialNote).toBe(
        'Note: The parties are to initial every page of this Agreement including the Schedules and any attachments.',
      )
    }
  })
})

describe('CEA Annex A Rental Checklist statutory fidelity', () => {
  it('reproduces all 6 statutory checks, Footnote 2, Important Notes 1-4, Declaration, and HDB Acknowledgement verbatim', () => {
    expect(ANNEX_A_CHECKLIST.title).toBe('CHECKLIST FOR LEASE OF RESIDENTIAL PROPERTIES')
    expect(ANNEX_A_CHECKLIST.subtitle).toBe(
      '(FOR COMPLIANCE WITH THE WOMEN’S CHARTER 1961 AND IMMIGRATION ACT 1959)',
    )
    expect(ANNEX_A_CHECKLIST.scSprChecks).toHaveLength(3)
    expect(ANNEX_A_CHECKLIST.foreignerChecks).toHaveLength(3)
    expect(ANNEX_A_CHECKLIST.scSprChecks.map((c) => c.key)).toEqual(['sc1', 'sc2', 'sc3'])
    expect(ANNEX_A_CHECKLIST.foreignerChecks.map((c) => c.key)).toEqual(['fg1', 'fg2', 'fg3'])

    expect(ANNEX_A_CHECKLIST.scSprChecks[0].text).toBe(
      'Check original NRIC(s) of the tenants and occupiers for forgery and make copies.',
    )
    expect(ANNEX_A_CHECKLIST.scSprChecks[2].text).toBe(
      'Verify the validity of the NRIC(s) with ICA’s database and keep copies of the ICA screen capture or acknowledgement slip.',
    )
    expect(ANNEX_A_CHECKLIST.foreignerChecks[0].text).toBe(
      'Check original immigration pass/work pass/student pass or other passes 2 and make copies.',
    )
    expect(ANNEX_A_CHECKLIST.foreignerChecks[2].text).toBe(
      'Verify the validity of the passes with MOM’s/ICA’s database or via FileSG (for digital LTPs), and keep copies of the MOM/ICA/FileSG screen capture or acknowledgement slip.',
    )

    expect(ANNEX_A_CHECKLIST.footnote2).toContain('Only digital LTPs are issued by ICA from 27 February 2023.')
    expect(ANNEX_A_CHECKLIST.footnote2).toContain('Physical LTP cards issued prior to 27 February 2023 will remain valid until they expire or are cancelled.')

    expect(ANNEX_A_CHECKLIST.importantNotes).toHaveLength(4)
    expect(ANNEX_A_CHECKLIST.importantNotes[1].subItems).toHaveLength(3)
    expect(ANNEX_A_CHECKLIST.importantNotes[2].text).toBe('The EA must keep the submitted records for at least 5 years.')
    expect(ANNEX_A_CHECKLIST.importantNotes[3].text).toContain('Personal Data Protection Act 2012 (PDPA), including Section 24')

    expect(ANNEX_A_CHECKLIST.declarationText).toBe(
      'We declare that we have conducted the due diligence checks on the NRIC/pass/permit as stated above and we have kept the necessary records arising from the checks.',
    )
    expect(ANNEX_A_CHECKLIST.acknowledgementText).toContain(ANNEX_A_CHECKLIST.hdbComplianceSentence)
    expect(ANNEX_A_CHECKLIST.hdbComplianceSentence).toBe(
      'Where the property involved is a HDB flat, the landlord must comply with HDB’s terms and conditions of renting out the flat, including the need to conduct regular checks and ensure that the tenants do not misuse the flat, further rent out the flat, and/or create nuisance to their neighbours.',
    )
    expect(ANNEX_A_CHECKLIST.verificationPortals).toHaveLength(3)
    expect(ANNEX_A_CHECKLIST.verificationPortals[0].url).toContain('ica.gov.sg')
    expect(ANNEX_A_CHECKLIST.verificationPortals[1].url).toContain('file.gov.sg')
    expect(ANNEX_A_CHECKLIST.verificationPortals[2].url).toContain('mom.gov.sg')
  })
})

describe('UTC 3-calendar-month exclusivity cap calculation', () => {
  it('computes exact 3 calendar months including month-end clamping and leap years', () => {
    expect(formatUtcIsoDate(maxExclusiveExpiryDate('2026-01-15'))).toBe('2026-04-15')
    expect(formatUtcIsoDate(maxExclusiveExpiryDate('2026-01-31'))).toBe('2026-04-30')
    expect(formatUtcIsoDate(maxExclusiveExpiryDate('2025-11-30'))).toBe('2026-02-28')
    expect(formatUtcIsoDate(maxExclusiveExpiryDate('2027-11-30'))).toBe('2028-02-29')
    expect(formatUtcIsoDate(maxExclusiveExpiryDate('2026-10-15'))).toBe('2027-01-15')
  })

  it('validates exclusive validity bounds strictly in UTC', () => {
    expect(isWithinThreeCalendarMonths('2026-01-15', '2026-01-15')).toBe(true)
    expect(isWithinThreeCalendarMonths('2026-01-15', '2026-04-15')).toBe(true)
    expect(isWithinThreeCalendarMonths('2026-01-15', '2026-04-16')).toBe(false)
    expect(isWithinThreeCalendarMonths('2026-01-15', '2026-01-14')).toBe(false)
    expect(isWithinThreeCalendarMonths('2026-01-31', '2026-04-30')).toBe(true)
    expect(isWithinThreeCalendarMonths('2026-01-31', '2026-05-01')).toBe(false)
  })

  it('formats official CEA dd/mm/yyyy dates accurately', () => {
    expect(formatCeaDate('2026-03-09')).toBe('09/03/2026')
    expect(formatCeaDate(parseUtcCalendarDate('2026-12-31'))).toBe('31/12/2026')
  })
})
