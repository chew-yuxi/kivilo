import { describe, expect, it } from 'vitest'
import {
  acknowledgementFor,
  CEA_PMLPFTF_REGULATIONS,
  RED_FLAG_INDICATORS,
  screeningChecklistQuestions,
  SONAR_STR_URL,
} from './cea-forms'
import { riskAnswersInput, riskLevel } from './risk'

const clear = { pep: false, highRiskCountry: false, cash: false, actingForAnother: false, unusual: false }

describe('CEA PMLPFTF 2025 risk and form wording', () => {
  it('keeps 100% backward compatibility with legacy 5-key payloads', () => {
    const parsed = riskAnswersInput.parse({ answers: clear, sourceOfFunds: null })
    expect(riskLevel(parsed.answers)).toBe('STANDARD')
    expect(riskLevel({ ...clear, cash: true })).toBe('HIGHER')
  })

  it('accepts 2025 Form B/U5 red flags, Form C/U6 ECDD, and Form D ongoing review', () => {
    const parsed = riskAnswersInput.parse({
      answers: clear,
      sourceOfFunds: 'Personal Savings',
      redFlags: {
        indicators: { rf_23: true },
        exemptionOrder: 'NA',
        riskConclusion: 'Rent paid 6 months in advance; verified bank statement.',
      },
      enhancedDetails: {
        transactionPurpose: 'OWN_STAY',
        sourceOfFundsCategories: ['Personal Savings', 'Business Income'],
        sourceOfFundsDocuments: ['Bank Statements'],
        sourceOfWealthCategories: ['Employment Income'],
        resRecommendation: 'RECOMMENDED',
        resRecommendationReason: 'Verified income matches rent.',
      },
      ongoingReview: {
        informationStillCurrent: true,
        transactionsConsistent: true,
        nextReviewDate: '2027-12-01',
        resFollowUpAction: 'NO_CHANGES',
      },
    })
    expect(riskLevel(parsed.answers, parsed.redFlags)).toBe('HIGHER')
  })

  it('strips client-supplied enhancedDetails.approval so callers cannot forge designated officer approval', () => {
    const parsed = riskAnswersInput.parse({
      answers: { ...clear, cash: true },
      sourceOfFunds: 'Personal Savings',
      enhancedDetails: {
        transactionPurpose: 'OWN_STAY',
        approval: {
          approved: true,
          approverId: 'forged-id',
          approverName: 'Forged Approver',
          approvedAt: '2026-12-01T00:00:00Z',
          alignsWithResRecommendation: true,
          separationOfDutiesWarning: false,
          approverSignatureDataUrl: 'http://169.254.169.254/latest/meta-data/',
        },
      } as Record<string, unknown>,
    })
    expect(parsed.enhancedDetails).toEqual({ transactionPurpose: 'OWN_STAY' })
    expect('approval' in (parsed.enhancedDetails ?? {})).toBe(false)
  })

  it('uses exact verbatim 30 June 2025 CEA Client and UCP acknowledgement wording and SONAR URL', () => {
    const clientAck = acknowledgementFor('CLIENT')
    expect(clientAck[0]).toBe(
      '1. I acknowledge that all the information I have provided in this form is true, accurate and complete to the best of my knowledge.',
    )
    expect(clientAck[1]).toContain('customer due diligence (CDD) measures under the')
    expect(clientAck[1]).toContain(CEA_PMLPFTF_REGULATIONS)
    expect(clientAck[1]).toContain('fulfil their CDD duty.')

    const ucpAck = acknowledgementFor('UNREPRESENTED_COUNTERPARTY')
    expect(ucpAck[0]).toBe(clientAck[0])
    expect(ucpAck[1]).toContain('unrepresented counterparty due diligence (UCPDD) measures under the')
    expect(ucpAck[1]).toContain(CEA_PMLPFTF_REGULATIONS)
    expect(ucpAck[1]).toContain('fulfil their UCPDD duty.')

    const formB = screeningChecklistQuestions('CLIENT')
    const formU5 = screeningChecklistQuestions('UNREPRESENTED_COUNTERPARTY')
    expect(formB).toHaveLength(6)
    expect(formU5).toHaveLength(6)
    expect(formB[5].followUp).toContain(SONAR_STR_URL)
    expect(formU5[3].followUp).toContain(SONAR_STR_URL)
    expect(formU5[5].followUp).toContain(SONAR_STR_URL)
    expect(RED_FLAG_INDICATORS).toHaveLength(29)
    expect(RED_FLAG_INDICATORS.find((r) => r.no === 23)?.text).toBe('Is the rent paid far in advance (>3 months)?')
  })
})
