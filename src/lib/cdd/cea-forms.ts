import type { CddPartyRelation } from '@/generated/prisma'

/// Official CEA PMLPFTF 30 June 2025 verbatim texts and checklist definitions
/// (Annex F Forms A1, A2, B, C, D and Annex G Forms U1, U2, U5, U6).

export const CEA_PMLPFTF_REGULATIONS =
  'Estate Agents (Prevention of Money Laundering, Proliferation Financing and Terrorism Financing) Regulations 2021'

export const SONAR_STR_URL = 'https://www.police.gov.sg/sonar'
export const FATF_LISTS_URL = 'https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html'
export const TSOFA_URL = 'https://sso.agc.gov.sg/Act/TSFA2002'
export const UN_SANCTIONS_URL = 'https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list'

export const CLIENT_ACKNOWLEDGEMENT = [
  '1. I acknowledge that all the information I have provided in this form is true, accurate and complete to the best of my knowledge.',
  '2. I understand that the estate agent (EA) or real estate salesperson (RES) to whom I am providing the information as set out in this form is required to obtain such information from me and obtain my acknowledgement on the information provided in their conduct of customer due diligence (CDD) measures under the Estate Agents (Prevention of Money Laundering, Proliferation Financing and Terrorism Financing) Regulations 2021. The EA or RES may also request for additional information or documents from me to fulfil their CDD duty.',
] as const

export const UCP_ACKNOWLEDGEMENT = [
  '1. I acknowledge that all the information I have provided in this form is true, accurate and complete to the best of my knowledge.',
  '2. I understand that the estate agent (EA) or real estate salesperson (RES) to whom I am providing the information as set out in this form is required to obtain such information from me and obtain my acknowledgement on the information provided in their conduct of unrepresented counterparty due diligence (UCPDD) measures under the Estate Agents (Prevention of Money Laundering, Proliferation Financing and Terrorism Financing) Regulations 2021. The EA or RES may also request for additional information or documents from me to fulfil their UCPDD duty.',
] as const

export function acknowledgementFor(partyRelation: CddPartyRelation) {
  return partyRelation === 'UNREPRESENTED_COUNTERPARTY' ? UCP_ACKNOWLEDGEMENT : CLIENT_ACKNOWLEDGEMENT
}

export type ScreeningChecklistItem = {
  no: 1 | 2 | 3 | 4 | 5 | 6
  description: string
  followUp: string
}

export function screeningChecklistQuestions(partyRelation: CddPartyRelation): ScreeningChecklistItem[] {
  if (partyRelation === 'UNREPRESENTED_COUNTERPARTY') {
    return [
      {
        no: 1,
        description: 'Is the UCP or BO a foreign PEP, a family member or close associate of a foreign PEP?',
        followUp: 'Important Note: If the above screening result is positive, EAs and RESs must conduct Enhanced UCP Due Diligence (Form U6).',
      },
      {
        no: 2,
        description: 'Is the transaction high risk? (Refer to red flag indicators in Annex A)',
        followUp: 'Important Note: If the above screening result is positive, EAs and RESs must conduct Enhanced UCP Due Diligence (Form U6).',
      },
      {
        no: 3,
        description: `Is the UCP or BO from a High-Risk or Other Monitored Jurisdiction? (${FATF_LISTS_URL})`,
        followUp: 'Important Note: If the above screening result is positive, EAs and RESs must conduct Enhanced UCP Due Diligence (Form U6).',
      },
      {
        no: 4,
        description: `Is the UCP or BO a designated individual or entity under the Terrorism (Suppression of Financing) Act 2002 (TSOFA)? (${TSOFA_URL})`,
        followUp: `Important Note: If the above screening result is positive, proceed to Q6 below. If no exemption order is obtained, EAs and RESs must not carry out any transaction with the UCP and must terminate any transaction already entered into, and consider submitting a Suspicious Transaction Report (STR) via SONAR (${SONAR_STR_URL}).`,
      },
      {
        no: 5,
        description: `Is the UCP or BO a designated individual or entity under United Nations sanctions lists or any regulations made under the United Nations Act 2001 (UN Act)? (${UN_SANCTIONS_URL})`,
        followUp: 'Important Note: If the above screening result is positive, proceed to Q6 below.',
      },
      {
        no: 6,
        description: 'Has the UCP or BO obtained an exemption order under the TSOFA or UN Act?',
        followUp: `Important Note: If screening result for either Q4 or Q5 above is positive and no exemption order has been obtained under TSOFA or UN Act, EAs and RESs must not carry out any transaction with the UCP and must terminate any transaction already entered into. They must submit a Suspicious Transaction Report (STR) via SONAR (${SONAR_STR_URL}).`,
      },
    ]
  }
  return [
    {
      no: 1,
      description: 'Is the client or BO a foreign PEP, a family member or close associate of a foreign PEP?',
      followUp: 'Important Note: If the screening result is positive, EAs and RESs must conduct Enhanced Customer Due Diligence (Form C).',
    },
    {
      no: 2,
      description: 'Is the transaction high risk? (Refer to red flag indicators in Annex A)',
      followUp: 'Important Note: If the screening result is positive, EAs and RESs must conduct Enhanced Customer Due Diligence (Form C).',
    },
    {
      no: 3,
      description: `Is the client or BO from a High-Risk or Other Monitored Jurisdiction? (${FATF_LISTS_URL})`,
      followUp: 'Important Note: If the screening result is positive, EAs and RESs must conduct Enhanced Customer Due Diligence (Form C).',
    },
    {
      no: 4,
      description: `Is the client or BO a designated individual or entity under the Terrorism (Suppression of Financing) Act 2002 (TSOFA)? (${TSOFA_URL})`,
      followUp: `Important Note: If the screening result is positive, proceed to Q6 below. If no exemption order is obtained, EAs and RESs must not carry out any transaction with the client and must terminate any transaction already entered into, and consider submitting a Suspicious Transaction Report (STR) via SONAR (${SONAR_STR_URL}).`,
    },
    {
      no: 5,
      description: `Is the client or BO a designated individual or entity under United Nations sanctions lists or any regulations made under the United Nations Act 2001 (UN Act)? (${UN_SANCTIONS_URL})`,
      followUp: 'Important Note: If the screening result is positive, proceed to Q6 below.',
    },
    {
      no: 6,
      description: 'Has the client or BO obtained an exemption order under the TSOFA or UN Act?',
      followUp: `Important Note: If screening result for either Q4 or Q5 above is positive and no exemption order has been obtained under TSOFA or UN Act, EAs and RESs must not carry out any transaction with the client and must terminate any transaction already entered into. They must submit a Suspicious Transaction Report (STR) via SONAR (${SONAR_STR_URL}).`,
    },
  ]
}

export type RedFlagDefinition = {
  code: string
  no: number
  text: string
  ucpText: string
  rentalRelevant: boolean
}

export const RED_FLAG_INDICATORS: readonly RedFlagDefinition[] = [
  { code: 'rf_1', no: 1, text: 'Is the client linked to negative news or crime (e.g. named in crime reports or UN Security Council Resolutions)?', ucpText: 'Is the UCP linked to negative news or crime (e.g. named in crime reports or UN Security Council Resolutions)?', rentalRelevant: true },
  { code: 'rf_2', no: 2, text: 'Has the client provided multiple travel documents or documents from citizenship by investment (CBI) and residency by investment (RBI) programmes countries or FATF-flagged countries?', ucpText: 'Has the UCP provided multiple travel documents or documents from citizenship by investment (CBI) and residency by investment (RBI) programmes countries or FATF-flagged countries?', rentalRelevant: true },
  { code: 'rf_3', no: 3, text: 'Does the client appear to be a shell company refusing to disclose the identity of its BO(s)?', ucpText: 'Does the UCP appear to be a shell company refusing to disclose the identity of its BO(s)?', rentalRelevant: true },
  { code: 'rf_4', no: 4, text: 'Is the client overly concerned about AML/CPF/CFT requirements and due diligence checks?', ucpText: 'Is the UCP overly concerned about AML/CFT requirements and due diligence checks?', rentalRelevant: true },
  { code: 'rf_5', no: 5, text: 'Is the client resistant to providing additional information about BO or source of funds?', ucpText: 'Is the UCP resistant to providing additional information about BO or source of funds?', rentalRelevant: true },
  { code: 'rf_6', no: 6, text: 'Does the client appear hesitant to put their name on property transaction documents?', ucpText: 'Does the UCP appear hesitant to put their name on property transaction documents?', rentalRelevant: true },
  { code: 'rf_7', no: 7, text: 'Is the client using different names on Option to Purchase, closing documents and deposit receipts?', ucpText: 'Is the UCP using different names on Option to Purchase, closing documents and deposit receipts?', rentalRelevant: true },
  { code: 'rf_8', no: 8, text: 'Is the client purchasing property in the name of nominees (excluding spouse/child)?', ucpText: 'Is the UCP purchasing property in the name of nominees (excluding spouse/child)?', rentalRelevant: false },
  { code: 'rf_9', no: 9, text: 'Is the client acting as a proxy and attempting to conceal the identity of a BO?', ucpText: 'Is the UCP acting as a proxy and attempting to conceal the identity of a BO?', rentalRelevant: true },
  { code: 'rf_10', no: 10, text: 'Does the client appear to be structuring the transaction to hide the identity of a BO?', ucpText: 'Does the UCP appear to be structuring the transaction to hide the identity of a BO?', rentalRelevant: true },
  { code: 'rf_11', no: 11, text: 'Has the client inadequately explained last-minute changes to a purchasing party?', ucpText: 'Has the UCP inadequately explained last-minute changes to a purchasing party?', rentalRelevant: true },
  { code: 'rf_12', no: 12, text: 'Has the client used different identification documents/passports for purchases?', ucpText: 'Has the UCP used different identification documents/passports for purchases?', rentalRelevant: true },
  { code: 'rf_13', no: 13, text: 'Has the client provided suspicious addresses (unknown/false/PO box)?', ucpText: 'Has the UCP provided suspicious addresses (unknown/false/PO box)?', rentalRelevant: true },
  { code: 'rf_14', no: 14, text: 'Is the client taking on debt significantly higher than the property value?', ucpText: 'Is the UCP taking on debt significantly higher than the property value?', rentalRelevant: false },
  { code: 'rf_15', no: 15, text: 'Is the client unconcerned about property value, location, or condition?', ucpText: 'Is the UCP unconcerned about property value, location, or condition?', rentalRelevant: true },
  { code: 'rf_16', no: 16, text: 'Is the client purchasing property without inspection or reviewing materials?', ucpText: 'Is the UCP purchasing property without inspection or reviewing materials?', rentalRelevant: false },
  { code: 'rf_17', no: 17, text: 'Is the client purchasing multiple properties quickly without due consideration?', ucpText: 'Is the UCP purchasing multiple properties quickly without due consideration?', rentalRelevant: false },
  { code: 'rf_18', no: 18, text: 'Is the client a new legal entity with large transaction amounts?', ucpText: 'Is the UCP a new legal entity with large transaction amounts?', rentalRelevant: true },
  { code: 'rf_19', no: 19, text: "Does the client's business activity not appear to match the purpose of the transaction?", ucpText: "Does the UCP's business activity not match the transaction purpose?", rentalRelevant: true },
  { code: 'rf_20', no: 20, text: 'Is the client purchasing high-end property without professional assistance?', ucpText: 'Is the UCP purchasing high-end property without professional assistance?', rentalRelevant: false },
  { code: 'rf_21', no: 21, text: 'Are there cash transactions exceeding S$20,000?', ucpText: 'Are there cash transactions exceeding S$20,000?', rentalRelevant: true },
  { code: 'rf_22', no: 22, text: 'Is there a substantial cash down payment (>S$20,000)?', ucpText: 'Is there a substantial cash down payment (>S$20,000)?', rentalRelevant: false },
  { code: 'rf_23', no: 23, text: 'Is the rent paid far in advance (>3 months)?', ucpText: 'Is the rent paid far in advance (>3 months)?', rentalRelevant: true },
  { code: 'rf_24', no: 24, text: 'Are there unexplained third-party payments or unusual funding sources?', ucpText: 'Are there unexplained third-party payments or unusual funding sources?', rentalRelevant: true },
  { code: 'rf_25', no: 25, text: 'Is the transaction value significantly different from the market value?', ucpText: 'Is the transaction value significantly different from market value?', rentalRelevant: true },
  { code: 'rf_26', no: 26, text: 'Are there successive transactions with unusual price differences?', ucpText: 'Are there successive transactions with unusual price differences?', rentalRelevant: false },
  { code: 'rf_27', no: 27, text: 'Does the transaction involve unnecessarily complex legal structures?', ucpText: 'Does the transaction involve unnecessarily complex legal structures?', rentalRelevant: true },
  { code: 'rf_28', no: 28, text: 'Is the property purchased without a loan?', ucpText: 'Is the property purchased without a loan?', rentalRelevant: false },
  { code: 'rf_29', no: 29, text: 'Is there a transfer of property within an unusually short period?', ucpText: 'Is there a transfer of property within an unusually short period?', rentalRelevant: false },
] as const

export const RED_FLAG_CODES = new Set<string>(RED_FLAG_INDICATORS.map((rf) => rf.code))

export const RED_FLAG_IMPORTANT_NOTE =
  'Important Note: EA/RES must determine whether to file an STR if the answer to any of the above is a \u201cyes\u201d.'

export const ECDD_SOURCE_OF_FUNDS_OPTIONS = [
  'Personal Savings',
  'Sale of Property',
  'Business Income',
  'Investment Returns',
  'Loan',
  'CPF Funds',
  'Gift/Inheritance',
  'Others',
] as const

export const ECDD_SOURCE_OF_FUNDS_DOCS = [
  'Bank Statements',
  'CPF Statement',
  'Sale & Purchase Agreement of previous property',
  'Loan Approval Letter',
  'Investment Portfolio Statements',
  'Gift Deed/Inheritance Documents',
  'Others',
] as const

export const ECDD_SOURCE_OF_WEALTH_OPTIONS = [
  'Business Ownership',
  'Employment Income',
  'Investments',
  'Inheritance',
  'Property Portfolio',
  'Others',
] as const

export const ECDD_SOURCE_OF_WEALTH_DOCS = [
  'Company Financial Statements',
  'Employment Letter/Pay Slips',
  'Tax Returns',
  'Investment Certificates',
  'Property Ownership Documents',
  'Others',
] as const

export const FORM_D_CHANGED_ITEMS = [
  "Client's identification documents (e.g. citizenship)",
  'Residential address',
  'List of Beneficial Owners',
  'Source of wealth/funds',
  'Others',
] as const

export const ENTITY_TYPES = [
  'LIMITED_PARTNERSHIP',
  'LIMITED_LIABILITY_PARTNERSHIP',
  'LLP',
  'PARTNERSHIP',
  'COMPANY',
  'PRIVATE_COMPANY',
  'PUBLIC_COMPANY',
  'COMPANY_PRIVATE_LIMITED',
  'COMPANY_PUBLIC',
  'CORPORATION',
  'SOLE_PROPRIETORSHIP',
  'TRUST',
  'SOCIETY',
  'OTHERS',
] as const

export type EntityType = (typeof ENTITY_TYPES)[number]

export const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  LIMITED_PARTNERSHIP: 'Limited partnership',
  LIMITED_LIABILITY_PARTNERSHIP: 'Limited liability partnership',
  LLP: 'Limited liability partnership',
  PARTNERSHIP: 'Partnership',
  COMPANY: 'Company',
  PRIVATE_COMPANY: 'Private company',
  PUBLIC_COMPANY: 'Public company',
  COMPANY_PRIVATE_LIMITED: 'Private company',
  COMPANY_PUBLIC: 'Public company',
  CORPORATION: 'Corporation',
  SOLE_PROPRIETORSHIP: 'Sole proprietorship',
  TRUST: 'Trust',
  SOCIETY: 'Society',
  OTHERS: 'Others',
}

/// Clean deduplicated entity types for UI dropdowns.
export const SELECTABLE_ENTITY_TYPES = [
  'PRIVATE_COMPANY',
  'PUBLIC_COMPANY',
  'LLP',
  'PARTNERSHIP',
  'SOLE_PROPRIETORSHIP',
  'TRUST',
  'SOCIETY',
  'OTHERS',
] as const satisfies readonly EntityType[]

export const ACTING_CAPACITY_LABELS: Record<string, string> = {
  SELF: 'Acting for himself/herself/itself',
  ON_BEHALF_OF_INDIVIDUAL: 'Acting on behalf of another individual',
  ON_BEHALF_OF_ENTITY: 'Acting on behalf of a corporate or legal arrangement',
}
