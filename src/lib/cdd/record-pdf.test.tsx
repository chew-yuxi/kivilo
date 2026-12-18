import { describe, expect, it } from 'vitest'
import { renderToBuffer } from '@react-pdf/renderer'
import { pdfPageTexts } from '@/lib/report-pdf/pdf-text'
import {
  acknowledgementFor,
  CEA_PMLPFTF_REGULATIONS,
  screeningChecklistQuestions,
  SONAR_STR_URL,
} from './cea-forms'
import { CddRecordDocument, type CddRecordModel } from './record-pdf'

const baseModel = (overrides: Partial<CddRecordModel> = {}): CddRecordModel => ({
  reference: 'DD-1234ABCD',
  version: 1,
  partyRelation: 'CLIENT',
  renewedFromReference: null,
  completedAt: new Date('2026-12-01T08:30:00.000Z'),
  completedBy: 'Jane Agent',
  contentHash: 'a'.repeat(64),
  verified: true,
  agency: 'Kivilo Realty Pte Ltd',
  agencyLicence: 'L3009999A',
  agent: 'Jane Agent',
  ceaRegistration: 'R012345A',
  clientRole: 'Tenant',
  property: '#10-01 10 Marina Way, Singapore 018983',
  propertyType: 'Condo / Private non-landed',
  isHdb: false,
  monthlyRental: 'S$5500',
  acknowledgement: acknowledgementFor('CLIENT'),
  client: {
    kind: 'INDIVIDUAL',
    legalName: 'Tan Wei Ming',
    id: 'NRIC S1234567D',
    nationality: 'Singapore',
    dateOfBirth: '12 April 1985',
    address: '1 Orchard Road, Singapore 238824',
    occupation: 'Software Engineer',
    actingCapacity: 'Acting for himself/herself/itself',
    onBehalfOf: null,
    entityDetails: null,
    signatureDataUrl: null,
    pep: 'None declared',
    submittedInPerson: false,
    obtained: 'Sent by the client through their own signed-in account',
    submittedAt: new Date('2026-12-01T08:00:00.000Z'),
    idSeen: 'Jane Agent, 1 Dec 2026, 4:10 pm',
  },
  beneficialOwners: [],
  screening: {
    ranAt: new Date('2026-12-01T08:01:00.000Z'),
    earlierRuns: 0,
    sources: [
      { name: 'UN Security Council Consolidated List', version: 'Published 2026-12-01', fingerprint: '111111111111' },
      { name: 'Terrorism (Suppression of Financing) Act, First Schedule', version: 'Checked 1 Dec 2026', fingerprint: '222222222222' },
      { name: 'Politically exposed persons, Dilisense', version: 'Checked 1 Dec 2026 (24h cached)', fingerprint: '333333333333' },
    ],
    matches: [],
    section1Checklist: screeningChecklistQuestions('CLIENT').map((q) => ({
      ...q,
      result: q.no === 6 ? 'N/A' : 'No',
    })),
  },
  risk: {
    version: 'cea-2025-06-30',
    levelCode: 'STANDARD',
    level: 'Standard risk',
    answers: [
      { question: 'Is the client, or a family member or close associate, a politically exposed person?', answer: 'No' },
    ],
    sourceOfFunds: null,
    redFlags: {
      indicators: { rf_23: false },
      riskConclusion: 'Standard residential tenancy, no red flags.',
    },
    flaggedRedFlags: [],
    checkedRedFlagCount: 1,
    enhancedDetails: null,
    ongoingReview: null,
    resSignatureDataUrl: null,
    declaringRes: {
      name: 'Jane Agent',
      ceaRegistration: 'R012345A',
      agencyName: 'Kivilo Realty Pte Ltd',
      agencyLicence: 'L3009999A',
    },
    assessed: 'Jane Agent, 1 Dec 2026, 4:20 pm',
    assessedAt: new Date('2026-12-01T08:20:00.000Z'),
    approvedById: null,
    approvedBy: null,
    approvedAt: null,
  },
  trail: [
    { at: new Date('2026-12-01T08:00:00.000Z'), what: 'Deal started', by: 'Jane Agent' },
    { at: new Date('2026-12-01T08:30:00.000Z'), what: 'Completed and locked', by: 'Jane Agent' },
  ],
  ...overrides,
})

describe('CddRecordDocument (CEA PMLPFTF 30 June 2025 Compliance Pack)', () => {
  it('renders Annex F (Form A1 + Form B + Form C + Form D) with verbatim client acknowledgement and SONAR link', async () => {
    const model = baseModel({
      renewedFromReference: 'DD-0000PREV',
      risk: {
        ...baseModel().risk,
        levelCode: 'HIGHER',
        level: 'Higher risk',
        sourceOfFunds: 'Personal Savings, Business Income',
        enhancedDetails: {
          transactionPurpose: 'OWN_STAY',
          totalTransactionAmount: 'S$132,000',
          sourceOfFundsCategories: ['Personal Savings', 'Business Income'],
          sourceOfFundsDocuments: ['Bank Statements', 'Others'],
          sourceOfFundsBankStatementMonths: '6 months (Jun-Nov 2026)',
          sourceOfFundsDocumentsOther: 'CPF withdrawal confirmation letter',
          estimatedNetWorth: 'S$2,500,000',
          sourceOfWealthCategories: ['Employment Income'],
          sourceOfWealthDocuments: ['Tax Returns', 'Others'],
          sourceOfWealthDocumentsOther: 'Audited director dividend voucher',
          highRiskBasis: 'Rent paid 6 months upfront.',
          resRecommendation: 'RECOMMENDED',
          resRecommendationReason: 'Source of funds verified against DBS bank statements.',
          approval: {
            approved: true,
            approverId: 'mgr-1',
            approverName: 'Director Lim',
            designation: 'Key Executive Officer',
            approvedAt: '2026-12-01T08:25:00.000Z',
            alignsWithResRecommendation: true,
            separationOfDutiesWarning: false,
          },
        },
        ongoingReview: {
          natureOfRelationship: 'Residential lease renewal',
          reviewFrequency: 'Annual',
          nextReviewDate: '2027-12-01',
          informationStillCurrent: true,
          transactionsConsistent: true,
          resFollowUpAction: 'NO_CHANGES',
          eaReview: {
            agreesWithRes: true,
            riskRatingAction: 'MAINTAINED',
            followUpActions: 'Continue annual monitoring at next lease renewal',
            approverName: 'Compliance Officer Tan',
            designation: 'Compliance Director',
            reviewedAt: '2026-12-02',
          },
        },
        approvedById: 'mgr-1',
        approvedBy: 'Director Lim',
        approvedAt: new Date('2026-12-01T08:25:00.000Z'),
      },
    })

    const buffer = await renderToBuffer(<CddRecordDocument model={model} />)
    const text = (await pdfPageTexts(buffer)).join(' ')

    for (const expected of [
      'Customer due diligence record',
      'Annex F (CDD): Form A1 + Form B + Form C + Form D',
      CEA_PMLPFTF_REGULATIONS,
      'Form A1: Customer particulars (Individual)',
      'NRIC S1234567D',
      'Software Engineer',
      '1. I acknowledge that all the information I have provided in this form is true, accurate and complete to the best of my knowledge.',
      'customer due diligence (CDD) measures under the',
      'Form B: Risk determination and screening checklist',
      SONAR_STR_URL,
      'Form C: Enhanced customer due diligence (ECDD)',
      '6 months (Jun-Nov 2026)',
      'CPF withdrawal confirmation letter',
      'Audited director dividend voucher',
      'Director Lim',
      'Key Executive Officer',
      'Form D: Ongoing due diligence',
      'Section D.4: Estate Agent Review',
      'Continue annual monitoring at next lease renewal',
      'Compliance Officer Tan',
      'Compliance Director',
      '2026-12-02',
      'Is the rent paid far in advance (>3 months)?',
      'Is there a transfer of property within an unusually short period?',
      'Not reviewed',
      'DD-0000PREV',
      model.contentHash!,
      'it matches, so nothing has changed since completion',
    ]) {
      expect(text, expected).toContain(expected)
    }
  })

  it('renders Annex G (Form U2 + Form U5 + Form U6) for an unrepresented counterparty company with beneficial owners', async () => {
    const model = baseModel({
      partyRelation: 'UNREPRESENTED_COUNTERPARTY',
      acknowledgement: acknowledgementFor('UNREPRESENTED_COUNTERPARTY'),
      client: {
        ...baseModel().client,
        kind: 'ENTITY',
        legalName: 'Apex Holdings Pte Ltd',
        id: 'UEN/Reg No. 202012345K',
        entityDetails: {
          entityName: 'Apex Holdings Pte Ltd',
          registrationNumberMasked: '*****345K',
          registeredAddress: '10 Marina Boulevard, #39-01, Singapore 018983',
          incorporationDate: '2020-05-01',
          countryOfIncorporation: 'Singapore',
          businessActivity: 'Investment Holding',
          entityType: 'COMPANY',
          representativeAuthorised: true,
          representativeName: 'Lim Boon Huat (Authorised Rep)',
          seniorManagementAreBeneficialOwners: false,
          seniorManagement: [
            {
              designation: 'Director',
              fullName: 'Lim Boon Huat',
              idType: 'NRIC',
              idNumberMasked: '*****223C',
              idNumberDisplay: 'S8011223C',
              nationality: 'Singapore',
            },
          ],
        },
      },
      beneficialOwners: [
        {
          id: 'bo-1',
          legalName: 'Lim Mei Ling',
          idLabel: 'NRIC S8234678Z',
          nationality: 'Singapore',
          dateOfBirth: '10 March 1982',
          ownershipPercent: '100%',
          pepDeclared: false,
          address: '18 Bukit Timah Road, Singapore 259756',
          occupation: 'Managing Director',
          ranAt: new Date('2026-12-01T08:01:00.000Z'),
          sources: [
            { name: 'Politically exposed persons, Dilisense', version: 'Checked 1 Dec 2026', fingerprint: '444444444444' },
          ],
          matches: [],
        },
      ],
      screening: {
        ...baseModel().screening,
        section1Checklist: screeningChecklistQuestions('UNREPRESENTED_COUNTERPARTY').map((q) => ({
          ...q,
          result: q.no === 6 ? 'N/A' : 'No',
        })),
      },
    })

    const buffer = await renderToBuffer(<CddRecordDocument model={model} />)
    const text = (await pdfPageTexts(buffer)).join(' ')

    for (const expected of [
      'Unrepresented counterparty due diligence record',
      'Annex G (UCPDD): Form U2 + Form U5',
      'Form U2: Unrepresented counterparty particulars (Entity / Legal Arrangement)',
      'Section 4: Unrepresented Counterparty’s Acknowledgement and Declaration',
      'Lim Boon Huat (Authorised Rep)',
      'Apex Holdings Pte Ltd',
      'UEN/Reg No. 202012345K',
      'Lim Boon Huat',
      'NRIC S8011223C',
      'Lim Mei Ling',
      'NRIC S8234678Z',
      'unrepresented counterparty due diligence (UCPDD) measures under the',
      'Form U5: Risk determination and screening checklist',
      'Section 1: Check Against Lists on Terrorist Designation and Designated Individuals and Entities',
      SONAR_STR_URL,
    ]) {
      expect(text, expected).toContain(expected)
    }
  })

  it('ignores forged enhancedDetails.approval when authoritative approvedBy/approvedAt are absent and blocks non-PNG image URLs', async () => {
    const model = baseModel({
      risk: {
        ...baseModel().risk,
        levelCode: 'HIGHER',
        level: 'Higher risk',
        sourceOfFunds: 'Personal Savings',
        approvedById: null,
        approvedBy: null,
        approvedAt: null,
        enhancedDetails: {
          transactionPurpose: 'INVESTMENT',
          approval: {
            approved: true,
            approverId: 'attacker',
            approverName: 'Forged Officer',
            designation: 'Fake KEO',
            approvedAt: '2026-12-01T08:25:00.000Z',
            alignsWithResRecommendation: true,
            separationOfDutiesWarning: false,
            approverSignatureDataUrl: 'http://169.254.169.254/latest/meta-data/',
          },
        },
        resSignatureDataUrl: 'http://127.0.0.1:8080/internal-ssrf',
      },
    })

    const buffer = await renderToBuffer(<CddRecordDocument model={model} />)
    const text = (await pdfPageTexts(buffer)).join(' ')
    expect(text).toContain('Pending designated officer approval')
    expect(text).not.toContain('Forged Officer')
    expect(text).not.toContain('Fake KEO')
  })

  it('prints declaring RES attribution, in-person wording, STR flags, approval remarks, Regulation 14 copy, and paginates 20 BO matches cleanly', async () => {
    const manyMatches = Array.from({ length: 20 }, (_, idx) => ({
      source: 'Politically exposed persons, Dilisense',
      sourceCode: 'PEP' as const,
      reference: `Dilisense pep-${idx + 1}`,
      name: `Candidate Person ${idx + 1}`,
      score: 85,
      decision: 'Not the same person',
      confirmed: false,
      reason: `Different birth year and nationality for match ${idx + 1}.`,
      decided: 'Assessor Lim, 1 Dec 2026, 4:15 pm',
    }))

    const model = baseModel({
      contentHash: null,
      verified: false,
      client: {
        ...baseModel().client,
        kind: 'ENTITY',
        submittedInPerson: true,
        signatureDataUrl: null,
        onBehalfOf: {
          authorised: true,
          entityName: 'Parent Trust Ltd',
          registrationNumberMasked: '*****888Z',
          registrationNumberDisplay: '201899888Z',
          nationality: 'Singapore',
          notes: 'Board resolution sighted.',
        },
        entityDetails: {
          entityName: 'Private Co Pte Ltd',
          registrationNumberMasked: '*****999A',
          registeredAddress: '10 Marina Way, Singapore 018983',
          incorporationDate: '2021-01-01',
          countryOfIncorporation: 'Singapore',
          businessActivity: 'Advisory',
          entityType: 'PRIVATE_COMPANY',
          representativeAuthorised: true,
          representativeName: 'Lee Wei',
          seniorManagementAreBeneficialOwners: true,
          seniorManagement: [],
        },
      },
      beneficialOwners: [
        {
          id: 'bo-unscreened',
          legalName: 'Unscreened Owner',
          idLabel: 'NRIC *****111A',
          nationality: 'Singapore',
          dateOfBirth: '10 March 1982',
          ownershipPercent: '50%',
          pepDeclared: false,
          address: '12 Orchard Rd',
          occupation: 'Director',
          ranAt: null,
          sources: [],
          matches: [],
        },
        {
          id: 'bo-many',
          legalName: 'Many Matches Owner',
          idLabel: 'NRIC *****222B',
          nationality: 'Singapore',
          dateOfBirth: '11 April 1983',
          ownershipPercent: '50%',
          pepDeclared: false,
          address: '14 Orchard Rd',
          occupation: 'Shareholder',
          ranAt: new Date('2026-12-01T08:01:00.000Z'),
          sources: [],
          matches: manyMatches,
        },
      ],
      risk: {
        ...baseModel().risk,
        levelCode: 'HIGHER',
        level: 'Higher risk',
        sourceOfFunds: 'Personal Savings',
        redFlags: {
          indicators: { rf_23: true },
          strConsidered: true,
          strFiled: false,
          riskConclusion: 'Advance rent reviewed.',
        },
        declaringRes: {
          name: 'Assessor Lim',
          ceaRegistration: 'R099999Z',
          agencyName: 'Kivilo Realty Pte Ltd',
          agencyLicence: 'L3009999A',
        },
        enhancedDetails: {
          transactionPurpose: 'OWN_STAY',
          resRecommendation: 'RECOMMENDED',
          approval: {
            approved: true,
            approverId: 'mgr-1',
            approverName: 'Assessor Lim',
            designation: 'Agency Manager',
            approvedAt: '2026-12-01T08:25:00.000Z',
            alignsWithResRecommendation: true,
            reason: 'Reviewed supporting bank statements in full.',
            separationOfDutiesWarning: true,
            soleProprietor: false,
          },
        },
        approvedById: 'mgr-1',
        approvedBy: 'Assessor Lim',
        approvedAt: new Date('2026-12-01T08:25:00.000Z'),
      },
    })

    const buffer = await renderToBuffer(<CddRecordDocument model={model} />)
    const pages = await pdfPageTexts(buffer)
    const text = pages.join(' ')
    expect(pages.length).toBeGreaterThanOrEqual(3)
    expect(text).toContain('Private company')
    expect(text).not.toContain('PRIVATE_COMPANY')
    expect(text).toContain('Particulars taken in person by RES (signature not captured on device)')
    expect(text).not.toContain('Acknowledged electronically via signed-in account')
    expect(text).toContain('I, Assessor Lim (RES Name), R099999Z (Registration No.)')
    expect(text).toContain('Parent Trust Ltd')
    expect(text).toContain('201899888Z')
    expect(text).toContain('STR Considered')
    expect(text).toContain('STR Filed (SONAR)')
    expect(text).toContain('Reviewed supporting bank statements in full.')
    expect(text).toContain('agency owner or manager acting as both RES and approving officer')
    expect(text).toContain('Screening not completed for this subject.')
    expect(text).toContain('Candidate Person 20')
    expect(text).toContain('Regulation 14, Estate Agents (PMLPFTF) Regulations 2021')
    expect(text).toContain('printed in full for CEA compliance submission')
    expect(text).not.toContain('never printed')
    expect(text).toContain('Unverified')
  })
})
