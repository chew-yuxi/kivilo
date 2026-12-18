import type { CeaAgencyFormCode } from '@/generated/prisma'

/// Official Singapore Council for Estate Agencies (CEA) statutory wording for:
/// - Pack 1: Prescribed Estate Agency Agreements (Forms 3, 4, 7, 8) under the
///   Estate Agents (Estate Agency Work) Regulations 2010
/// - Pack 2: Practice Guidelines on Due Diligence Checks under the Women's Charter 1961
///   and Immigration Act 1959 (PGD, effective 24 March 2023), Annex A Checklist.
///
/// Every statutory clause, Schedule 1 explanatory note, Schedule 2 duty, Annex A check,
/// Footnote 2, Important Notes 1-4, Declaration, and Acknowledgement is reproduced
/// verbatim from the official CEA PDFs. Do not paraphrase or alter statutory wording.

export type StatutoryNote = {
  number: number
  text: string
}

export type StatutoryDuty = {
  letter: string
  text: string
  hdbOnly?: boolean
}

export type CeaFormDefinition = {
  formCode: CeaAgencyFormCode
  formNumber: '3' | '4' | '7' | '8'
  clientRole: 'LANDLORD' | 'TENANT'
  clientLabel: 'Landlord' | 'Tenant'
  clientPluralLabel: 'Landlord(s)' | 'Tenant(s)'
  counterpartyLabel: 'Tenant' | 'Landlord'
  counterpartyPluralLabel: 'Tenant(s)' | 'Landlord(s)'
  exclusive: boolean
  headerLine: string
  titleLines: readonly [string, string, string]
  renewalSubtitleSuffix: string | null
  preamble: {
    beforeNote: string
    noteNumber: number
    afterNote: string
  }
  generalNote: string
  clauseTitles: Record<number, string>
  clauseNumbers: {
    parties: number
    appointment: number
    validityPeriod: number | null
    scopeOfAgency: number
    expectedRental: number | null
    commission: number
    disclosure: number
    coBroking: number
    warranty: number | null
    schedulesAndNotes: number
    disputeResolution: number
    additionalTerms: number
  }
  appointmentText: {
    beforeAgentNote: string
    agentNoteNumber: number | null
    beforeCounterpartyNote: string
    counterpartyNoteNumber: number
    afterCounterpartyNote: string
    propertyNoteNumbers: readonly number[]
  }
  scopeOfAgencyText: string
  validityPeriodText: {
    clauseAStart: string
    clauseAMiddle: string
    clauseAEnd: string
    clauseB: string
  } | null
  expectedRentalText: string | null
  commissionText: {
    clauseABeforeLeaseNote: string
    leaseNoteNumber: number
    clauseAAfterLeaseNote: string
    periodNoteNumber: number
    commissionPeriodNoteNumbers: readonly number[]
    gstQuestion: string
    gstIfYesBeforeChoice: string
    gstIfYesAfterChoice: string
    leaseRecordNote: string | null
    exclusivePostExpiryClauseB: string | null
    noFaultClauseLetter: 'b' | 'c'
    noFaultText: string
    hdbClauseLetter: 'c' | 'd'
    hdbText: string
    renewalClauseLetter: 'd' | 'e'
    renewalOrdinalNoteNumber: number
    renewalBeforeChoice: string
    renewalAfterChoice: string
    renewalPayablePrefix: string
    renewalForPeriodNoteNumber: number
  }
  disclosureText: {
    conflictNoteNumber: number
    clauseABeforeChoice: string
    clauseAAfterChoice: string
    clauseB: string
  }
  coBrokingText: {
    inspectionClauseA: string | null
    coBrokeClauseLetter: 'a' | 'b'
    coBrokeChoiceA: string
    coBrokeChoiceB: string
    coBrokeBeforeChoice: string
    coBrokeAfterChoice: string
    sharingClauseLetter: 'b' | 'c'
    sharingText: string
  }
  warrantyText: {
    beforeChoice: string
    choiceA: string
    choiceB: string
    afterChoice: string
  } | null
  schedulesAndNotesText: string
  disputeResolutionText: {
    clauseA: string
    clauseBIntro: string
    mediationHeading: string
    mediationI: string
    mediationII: string
    arbitrationHeading: string
    arbitrationIII: string
    arbitrationIV: string
  }
  additionalTermsText: {
    note: string
    cannotConflictBeforeNote: string
    noteNumber: number
    cannotConflictAfterNote: string
  }
  signaturePage: {
    heading: string
    initialNote: string
    idNoteNumber: number
    salespersonNoteNumbers: readonly number[]
    immediateCopyNote: string
  }
  schedule1Notes: readonly StatutoryNote[]
  schedule2Duties: readonly StatutoryDuty[]
  schedule2HdbNote: string
}

const GENERAL_NOTE =
  'Note: Where a number in brackets (e.g. (1)) appears in this Agreement, please read the explanatory note that bears the corresponding number in Schedule 1 to this Agreement. Where any space provided below is insufficient, the relevant particulars shall be written on a separate sheet and attached to this Agreement.'

const SCOPE_OF_AGENCY_TEXT =
  'The Estate Agent’s duties shall be as set out in Schedule 2 to this Agreement, in addition to the duties placed on the Estate Agent by the other terms in this Agreement and any written law.'

const SCHEDULES_AND_NOTES_TEXT =
  'The Schedules and Notes to or in this Agreement form part of this Agreement.'

const ADDITIONAL_TERMS_NOTE =
  'Note: The printed terms prescribed in this form of Agreement cannot be deleted or varied. If the parties wish at any time to agree to or add on any other terms, they must be in writing, dated, inserted as Additional Terms below and initialed by the parties. If the space below is insufficient, the Additional Terms are to be written/printed in black ink on a separate sheet of paper which must be pink in color and in a font not smaller than the font of the above terms.'

const INITIAL_EVERY_PAGE_NOTE =
  'Note: The parties are to initial every page of this Agreement including the Schedules and any attachments.'

const SCHEDULE_2_HDB_NOTE =
  'Note: The following are also applicable in the case of HDB property'

const EXCLUSIVE_VALIDITY_PERIOD_TEXT = {
  clauseAStart: 'This Agreement shall take effect on the ',
  clauseAMiddle: ' (‘‘Commencement Date’’)(1) and shall expire on ',
  clauseAEnd:
    ' (dd/mm/yyyy) or 3 calendar months after the Commencement Date, whichever date is earlier (‘‘Expiry Date’’). In this Agreement, the period from the Commencement Date to the Expiry Date shall be referred to as the ‘‘Validity Period’’.',
  clauseB:
    'This Agreement can only be renewed or extended in the same prescribed Form (‘‘Renewal of Agreement’’), with the necessary changes to the Commencement Date and Expiry Date, and not in any other manner. The parties may enter into any number of such Renewal of Agreements but the term of each Renewal of Agreement shall not exceed 3 calendar months.',
} as const

function disputeResolutionFor(party: 'Landlord' | 'Tenant') {
  return {
    clauseA: 'This Agreement shall be governed by the laws of Singapore.',
    clauseBIntro: `Any dispute between the ${party} and the Estate Agent arising out of or in connection with this Agreement (including any question regarding its existence, validity or termination) shall first be resolved in the following manner:`,
    mediationHeading: 'Mediation First',
    mediationI: `The parties shall proceed to mediation under the mediation scheme prescribed by the CEA unless the ${party} elects in writing not to mediate.`,
    mediationII: `The Estate Agent may ask the ${party} in writing whether he elects to mediate or not. If the ${party} does not reply or make any election within three weeks of receipt of such enquiry, he shall be deemed to have elected in writing not to proceed to mediation.`,
    arbitrationHeading: 'Arbitration',
    arbitrationIII: `If the dispute remains outstanding (i.e. the ${party} has elected not to mediate or the dispute is not resolved by mediation), the dispute shall be referred to and finally resolved by arbitration in Singapore under the arbitration scheme prescribed by the CEA, in accordance with such rules as may be prescribed, unless the ${party} elects in writing not to arbitrate.`,
    arbitrationIV: `The Estate Agent may ask the ${party} in writing whether he elects to resolve the dispute by arbitration or not. If the ${party} does not reply or expressly make any election within three weeks of receipt of such enquiry, he shall be deemed to have elected in writing not to resolve the dispute by arbitration and neither party shall be bound to proceed to arbitration.`,
  }
}

export const CEA_FORMS: Record<CeaAgencyFormCode, CeaFormDefinition> = {
  FORM_3: {
    formCode: 'FORM_3',
    formNumber: '3',
    clientRole: 'LANDLORD',
    clientLabel: 'Landlord',
    clientPluralLabel: 'Landlord(s)',
    counterpartyLabel: 'Tenant',
    counterpartyPluralLabel: 'Tenant(s)',
    exclusive: false,
    headerLine: 'Council for Estate Agencies, Singapore | Prescribed Estate Agency Agreement: Form 3',
    titleLines: [
      'ESTATE AGENCY AGREEMENT FOR',
      'THE LEASE OF RESIDENTIAL PROPERTY',
      'BY A LANDLORD',
    ],
    renewalSubtitleSuffix: null,
    preamble: {
      beforeNote:
        'This form is prescribed by the Council for Estate Agencies (‘‘CEA’’) under the Estate Agents Act 2010 for use when an estate agent is authorised or engaged by a prospective landlord to introduce a tenant of residential property',
      noteNumber: 2,
      afterNote: ' in Singapore.',
    },
    generalNote: GENERAL_NOTE,
    clauseTitles: {
      1: 'Parties to Agreement',
      2: 'Appointment of Estate Agent by Landlord',
      3: 'Scope of Agency and Duties of Estate Agent',
      4: 'Commission',
      5: 'Disclosure Requirements',
      6: 'Property Inspection and Co-broking',
      7: 'Warranty by Landlord',
      8: 'Schedules and Notes',
      9: 'Applicable Law and Dispute Resolution',
      10: 'Additional Terms',
    },
    clauseNumbers: {
      parties: 1,
      appointment: 2,
      validityPeriod: null,
      scopeOfAgency: 3,
      expectedRental: null,
      commission: 4,
      disclosure: 5,
      coBroking: 6,
      warranty: 7,
      schedulesAndNotes: 8,
      disputeResolution: 9,
      additionalTerms: 10,
    },
    appointmentText: {
      beforeAgentNote:
        'The above landlord(s) (collectively called ‘‘Landlord’’) hereby authorises and engages the Estate Agent',
      agentNoteNumber: 5,
      beforeCounterpartyNote:
        ', subject to and in accordance with the terms of this Agreement, to introduce to him a Tenant',
      counterpartyNoteNumber: 6,
      afterCounterpartyNote: ' of the following Property',
      propertyNoteNumbers: [7],
    },
    scopeOfAgencyText: SCOPE_OF_AGENCY_TEXT,
    validityPeriodText: null,
    expectedRentalText: null,
    commissionText: {
      clauseABeforeLeaseNote: 'If the Landlord enters into a binding lease',
      leaseNoteNumber: 8,
      clauseAAfterLeaseNote:
        ' of the Property with a Tenant introduced by the Estate Agent for ',
      periodNoteNumber: 9,
      commissionPeriodNoteNumbers: [1, 9],
      gstQuestion: 'GST is payable upon the commission:',
      gstIfYesBeforeChoice: 'If Yes, the commission specified is ',
      gstIfYesAfterChoice: ' of GST.',
      leaseRecordNote:
        'Note: If a Tenant introduced by the Estate Agent has entered into a binding lease with the Landlord in respect of the Property, the name and address of the Tenant and the date of the lease may be recorded as follows:',
      exclusivePostExpiryClauseB: null,
      noFaultClauseLetter: 'b',
      noFaultText:
        'The Landlord shall have no obligation to pay any commission to the Estate Agent if the leasing of the Property falls through without fault on the part of the Landlord.',
      hdbClauseLetter: 'c',
      hdbText:
        'In the case of HDB property, if the leasing of the Property falls through by reason of the Landlord’s ineligibility to lease under HDB rules or regulations, the Landlord shall have no obligation to pay any commission to the Estate Agent.',
      renewalClauseLetter: 'd',
      renewalOrdinalNoteNumber: 10,
      renewalBeforeChoice: ' renewal of the lease, the Landlord ',
      renewalAfterChoice: ' be liable to pay further commission to the Estate Agent.',
      renewalPayablePrefix:
        'If further commission is payable upon renewal, such commission shall amount to ',
      renewalForPeriodNoteNumber: 9,
    },
    disclosureText: {
      conflictNoteNumber: 11,
      clauseABeforeChoice: 'The Estate Agent or Salesperson ',
      clauseAAfterChoice:
        ' a conflict or potential conflict of interest in acting for the Landlord. If the Estate Agent or Salesperson has a conflict or potential conflict of interest, the details are as follows:',
      clauseB:
        'If the Estate Agent or Salesperson has declared that there is no conflict or potential conflict of interest but a conflict or potential conflict of interest only arises (or he becomes aware of the conflict or potential conflict of interest) after the execution of this Agreement, the conflict or potential conflict of interest must be immediately disclosed in writing to the Landlord. Upon such disclosure, the Estate Agent and Salesperson may continue to act for the Landlord only if the Landlord, being fully informed, consents in writing to the Estate Agent and Salesperson continuing to act for him.',
    },
    coBrokingText: {
      inspectionClauseA:
        'The Landlord agrees to allow the Estate Agent to show the property to potential Tenant(s) (including their agents) at mutually agreeable time(s).',
      coBrokeClauseLetter: 'b',
      coBrokeChoiceA: 'may',
      coBrokeChoiceB: 'may not',
      coBrokeBeforeChoice: 'The Estate Agent ',
      coBrokeAfterChoice:
        ' co-operate or co-broke with another Estate Agent to secure Tenants for the Property.',
      sharingClauseLetter: 'c',
      sharingText:
        'If co-broking is allowed, the commission may be shared between the Estate Agent and a co-broking agent in such amounts as may be agreed between them but the Landlord is not liable to pay any commission to the co-broking agent.',
    },
    warrantyText: {
      beforeChoice: 'The Landlord warrants that he is ',
      choiceA: 'the owner of',
      choiceB: 'duly authorised',
      afterChoice: ' to lease the Property.',
    },
    schedulesAndNotesText: SCHEDULES_AND_NOTES_TEXT,
    disputeResolutionText: disputeResolutionFor('Landlord'),
    additionalTermsText: {
      note: ADDITIONAL_TERMS_NOTE,
      cannotConflictBeforeNote:
        'The Additional Terms cannot conflict with, vary or otherwise limit the prescribed terms',
      noteNumber: 12,
      cannotConflictAfterNote: ' of this Agreement.',
    },
    signaturePage: {
      heading: 'Signed by the Landlord(s) and the Estate Agent',
      initialNote: INITIAL_EVERY_PAGE_NOTE,
      idNoteNumber: 3,
      salespersonNoteNumbers: [1, 13],
      immediateCopyNote:
        'Note: The Estate Agent must provide the original or a copy of this Agreement to the Landlord immediately upon signing.',
    },
    schedule1Notes: [
      { number: 1, text: '*means delete if not applicable. All deletions must be initialed by the Landlord.' },
      {
        number: 2,
        text: 'This form of agreement is only applicable if all or part of the property to be leased comprises residential property in Singapore.',
      },
      {
        number: 3,
        text: 'If there is no NRIC No., please write another number such as FIN, passport or company incorporation/registration No., as the case may be.',
      },
      { number: 4, text: 'To insert full name of the Estate Agent.' },
      {
        number: 5,
        text: 'The Estate Agent is not an exclusive agent and the Landlord may also lease the property himself or through another agent.',
      },
      { number: 6, text: 'Tenant includes a potential Tenant.' },
      {
        number: 7,
        text: 'If there is more than one Property, the relevant addresses may be recorded on a separate sheet and attached to this Agreement. Alternatively, a separate agreement may be used for each Property.',
      },
      {
        number: 8,
        text: 'A lease includes a sublease and an agreement for lease or sublease, under whatever name.',
      },
      {
        number: 9,
        text: 'The relevant period or number of months should be stated. The amount or rate of commission is negotiable between the Landlord and the Estate Agent. In the case of renewal of lease, whether further commission is payable and, if so, how much are also matters that are subject to negotiation.',
      },
      { number: 10, text: 'To state which renewal e.g. 1st, 2nd or 3rd, etc.' },
      {
        number: 11,
        text: 'The Code of Ethics and Professional Client Care prescribes the Estate Agent’s and Salesperson’s duty to disclose and avoid any potential or actual conflict of interest.',
      },
      {
        number: 12,
        text: 'Where the parties have made any choice above, they may subsequently vary such choice in writing but such variation must be dated and initialed by the parties. The parties may also vary the non-prescribed Additional Terms but such variation must be in writing, dated and initialed by the parties.',
      },
      {
        number: 13,
        text: 'If there is a Salesperson representing the Estate Agent in the proposed lease of the Property, the Salesperson shall sign and fill in his particulars. Otherwise, if the Estate Agent acting in the proposed lease of the Property is a natural person, he shall sign and fill in his particulars. If there is more than one such Salesperson or Estate Agent who is a natural person acting in the proposed lease of the Property, their name(s) and particular(s) shall also be written, if necessary, on a separate sheet and attached to this Agreement.',
      },
    ],
    schedule2Duties: [
      {
        letter: 'a',
        text: 'provide reasonable assistance and advice to the Landlord throughout the process of lease of the Property.',
      },
      {
        letter: 'b',
        text: 'represent the Landlord in negotiations with any prospective Tenant in accordance with his instructions.',
      },
      {
        letter: 'c',
        text: 'promptly forward to the Landlord all offers, proposals or expressions of interest from potential Tenants or their agents.',
      },
      {
        letter: 'd',
        text: 'advance the Landlord’s interest unaffected by any interest of the Estate Agent, Salesperson or any other person.',
      },
      {
        letter: 'e',
        text: 'assist the Landlord to enter into a binding lease with the Tenant and reasonably explain to the Landlord all relevant forms and documents. However, if the Estate Agent is in doubt on any matter, he shall state his doubt and advise the Landlord to seek advice from appropriate professionals.',
      },
      {
        letter: 'f',
        text: 'comply with all reasonable instructions and requests of the Landlord in relation to the transaction.',
      },
      {
        letter: 'g',
        text: 'advise the Landlord on the eligibility of the Landlord to lease his HDB flat.',
        hdbOnly: true,
      },
      {
        letter: 'h',
        text: 'assist the Landlord of the HDB flat to submit such forms, documents and/or information as may be required by HDB.',
        hdbOnly: true,
      },
    ],
    schedule2HdbNote: SCHEDULE_2_HDB_NOTE,
  },

  FORM_4: {
    formCode: 'FORM_4',
    formNumber: '4',
    clientRole: 'TENANT',
    clientLabel: 'Tenant',
    clientPluralLabel: 'Tenant(s)',
    counterpartyLabel: 'Landlord',
    counterpartyPluralLabel: 'Landlord(s)',
    exclusive: false,
    headerLine: 'Council for Estate Agencies, Singapore | Prescribed Estate Agency Agreement: Form 4',
    titleLines: [
      'ESTATE AGENCY AGREEMENT FOR',
      'THE LEASE OF RESIDENTIAL PROPERTY',
      'BY A TENANT',
    ],
    renewalSubtitleSuffix: null,
    preamble: {
      beforeNote:
        'This form is prescribed by the Council for Estate Agencies (‘‘CEA’’) under the Estate Agents Act 2010 for use when an estate agent is authorised or engaged by a prospective tenant to introduce a landlord of residential property',
      noteNumber: 2,
      afterNote: ' in Singapore.',
    },
    generalNote: GENERAL_NOTE,
    clauseTitles: {
      1: 'Parties to Agreement',
      2: 'Appointment of Estate Agent by Tenant',
      3: 'Scope of Agency and Duties of Estate Agent',
      4: 'Commission',
      5: 'Disclosure Requirements',
      6: 'Co-broking',
      7: 'Schedules and Notes',
      8: 'Applicable Law and Dispute Resolution',
      9: 'Additional Terms',
    },
    clauseNumbers: {
      parties: 1,
      appointment: 2,
      validityPeriod: null,
      scopeOfAgency: 3,
      expectedRental: null,
      commission: 4,
      disclosure: 5,
      coBroking: 6,
      warranty: null,
      schedulesAndNotes: 7,
      disputeResolution: 8,
      additionalTerms: 9,
    },
    appointmentText: {
      beforeAgentNote:
        'The above tenant(s) (collectively called ‘‘Tenant’’) hereby authorises and engages the Estate Agent',
      agentNoteNumber: 5,
      beforeCounterpartyNote:
        ' subject to and in accordance with the terms of this Agreement, to introduce to him a Landlord',
      counterpartyNoteNumber: 6,
      afterCounterpartyNote: ' of the following Property',
      propertyNoteNumbers: [7],
    },
    scopeOfAgencyText: SCOPE_OF_AGENCY_TEXT,
    validityPeriodText: null,
    expectedRentalText: null,
    commissionText: {
      clauseABeforeLeaseNote: 'If the Tenant enters into a binding lease',
      leaseNoteNumber: 8,
      clauseAAfterLeaseNote:
        ' of the Property with a Landlord introduced by the Estate Agent for ',
      periodNoteNumber: 9,
      commissionPeriodNoteNumbers: [1, 9],
      gstQuestion: 'GST is payable upon the commission:',
      gstIfYesBeforeChoice: 'If Yes, the commission specified is ',
      gstIfYesAfterChoice: ' of GST.',
      leaseRecordNote:
        'Note: If a Landlord introduced by the Estate Agent has entered into a binding lease with the Tenant in respect of the Property, the name and address of the Landlord and the date of the lease may be recorded as follows:',
      exclusivePostExpiryClauseB: null,
      noFaultClauseLetter: 'b',
      noFaultText:
        'The Tenant shall have no obligation to pay any commission to the Estate Agent if the leasing of the Property falls through without fault on the part of the Tenant.',
      hdbClauseLetter: 'c',
      hdbText:
        'In the case of HDB property, if the leasing of the Property falls through by reason of the Tenant’s ineligibility to lease under HDB rules or regulations, the Tenant shall have no obligation to pay any commission to the Estate Agent.',
      renewalClauseLetter: 'd',
      renewalOrdinalNoteNumber: 10,
      renewalBeforeChoice: ' renewal of the lease, the Tenant ',
      renewalAfterChoice: ' be liable to pay further commission to the Estate Agent.',
      renewalPayablePrefix:
        'If further commission is payable upon renewal, such commission shall amount to ',
      renewalForPeriodNoteNumber: 9,
    },
    disclosureText: {
      conflictNoteNumber: 11,
      clauseABeforeChoice: 'The Estate Agent or Salesperson ',
      clauseAAfterChoice:
        ' a conflict or potential conflict of interest in acting for the Tenant. If the Estate Agent or Salesperson has a conflict or potential conflict of interest, the details are as follows:',
      clauseB:
        'If the Estate Agent or Salesperson has declared that there is no conflict or potential conflict of interest but a conflict or potential conflict of interest only arises (or he becomes aware of the conflict or potential conflict of interest) after the execution of this Agreement, the conflict or potential conflict of interest must be immediately disclosed in writing to the Tenant. Upon such disclosure, the Estate Agent and Salesperson may continue to act for the Tenant only if the Tenant, being fully informed, consents in writing to the Estate Agent and Salesperson continuing to act for him.',
    },
    coBrokingText: {
      inspectionClauseA: null,
      coBrokeClauseLetter: 'a',
      coBrokeChoiceA: 'authorizes',
      coBrokeChoiceB: 'does not authorise',
      coBrokeBeforeChoice: 'The Tenant ',
      coBrokeAfterChoice:
        ' the Estate Agent to co-operate or co-broke with another Estate Agent to secure Landlords for the Property.',
      sharingClauseLetter: 'b',
      sharingText:
        'If co-broking is allowed, the commission may be shared between the Estate Agent and a co-broking agent in such amounts as may be agreed between them but the Tenant is not liable to pay any commission to the co-broking agent.',
    },
    warrantyText: null,
    schedulesAndNotesText: SCHEDULES_AND_NOTES_TEXT,
    disputeResolutionText: disputeResolutionFor('Tenant'),
    additionalTermsText: {
      note: ADDITIONAL_TERMS_NOTE,
      cannotConflictBeforeNote:
        'The Additional Terms cannot conflict with, vary or otherwise limit the prescribed terms',
      noteNumber: 12,
      cannotConflictAfterNote: ' of this Agreement.',
    },
    signaturePage: {
      heading: 'Signed by the Tenant(s) and the Estate Agent',
      initialNote: INITIAL_EVERY_PAGE_NOTE,
      idNoteNumber: 3,
      salespersonNoteNumbers: [1, 13],
      immediateCopyNote:
        'Note: The Estate Agent must provide the original or a copy of this Agreement to the Tenant immediately upon signing.',
    },
    schedule1Notes: [
      { number: 1, text: '*means delete if not applicable. All deletions must be initialed by the Tenant.' },
      {
        number: 2,
        text: 'This form of agreement is only applicable if all or part of the property to be leased comprises residential property in Singapore.',
      },
      {
        number: 3,
        text: 'If there is no NRIC No., please write another number such as FIN, passport or company incorporation/registration No., as the case may be.',
      },
      { number: 4, text: 'To insert full name of the Estate Agent.' },
      {
        number: 5,
        text: 'The Estate Agent is not an exclusive agent and the Tenant may also lease property himself or through another agent.',
      },
      { number: 6, text: 'Landlord includes a potential Landlord.' },
      {
        number: 7,
        text: 'To state description of Property to be leased e.g. type, locality and rental range. If there is more than one Property, the relevant descriptions may be recorded on a separate sheet and attached to this Agreement. Alternatively, a separate agreement may be used for each Property.',
      },
      {
        number: 8,
        text: 'A lease includes a sublease and an agreement for lease or sublease, under whatever name.',
      },
      {
        number: 9,
        text: 'The relevant period or number of months should be stated. The amount or rate of commission is negotiable between the Tenant and the Estate Agent. In the case of renewal of lease, whether further commission is payable and, if so, how much are also matters that are subject to negotiation.',
      },
      { number: 10, text: 'To state which renewal e.g. 1st, 2nd or 3rd, etc.' },
      {
        number: 11,
        text: 'The Code of Ethics and Professional Client Care prescribes the Estate Agent’s and Salesperson’s duty to disclose and avoid any potential or actual conflict of interest.',
      },
      {
        number: 12,
        text: 'Where the parties have made any choice above, they may subsequently vary such choice in writing but such variation must be dated and initialed by the parties. The parties may also vary the non-prescribed Additional Terms but such variation must be in writing, dated and initialed by the parties.',
      },
      {
        number: 13,
        text: 'If there is a Salesperson representing the Estate Agent in the proposed lease of the Property, the Salesperson shall sign and fill in his particulars. Otherwise, if the Estate Agent acting in the proposed lease of the Property is a natural person, he shall sign and fill in his particulars. If there is more than one such Salesperson or Estate Agent who is a natural person acting in the proposed lease of the Property, their name(s) and particular(s) shall also be written, if necessary, on a separate sheet and attached to this Agreement.',
      },
    ],
    schedule2Duties: [
      {
        letter: 'a',
        text: 'provide reasonable assistance and advice to the Tenant throughout the process of lease of the Property.',
      },
      {
        letter: 'b',
        text: 'represent the Tenant in negotiations with any prospective Landlord in accordance with his instructions.',
      },
      {
        letter: 'c',
        text: 'promptly forward to the Tenant all offers, proposals or expressions of interest from potential Landlords or their agents.',
      },
      {
        letter: 'd',
        text: 'advance the Tenant’s interest unaffected by any interest of the Estate Agent, Salesperson or any other person.',
      },
      {
        letter: 'e',
        text: 'assist the Tenant to enter into a binding lease with the Landlord and reasonably explain to the Tenant all relevant forms and documents. However, if the Estate Agent is in doubt on any matter, he shall state his doubt and advise the Tenant to seek advice from appropriate professionals.',
      },
      {
        letter: 'f',
        text: 'comply with all reasonable instructions and requests of the Tenant in relation to the transaction.',
      },
      {
        letter: 'g',
        text: 'advise the Tenant on the eligibility of the Tenant to lease the HDB flat.',
        hdbOnly: true,
      },
      {
        letter: 'h',
        text: 'assist the Tenant of the HDB flat to submit such forms, documents and/or information as may be required by HDB.',
        hdbOnly: true,
      },
    ],
    schedule2HdbNote: SCHEDULE_2_HDB_NOTE,
  },

  FORM_7: {
    formCode: 'FORM_7',
    formNumber: '7',
    clientRole: 'LANDLORD',
    clientLabel: 'Landlord',
    clientPluralLabel: 'Landlord(s)',
    counterpartyLabel: 'Tenant',
    counterpartyPluralLabel: 'Tenant(s)',
    exclusive: true,
    headerLine: 'Council for Estate Agencies, Singapore | Prescribed Estate Agency Agreement: Form 7',
    titleLines: [
      'EXCLUSIVE ESTATE AGENCY AGREEMENT FOR',
      'THE LEASE OF RESIDENTIAL PROPERTY',
      'BY A LANDLORD',
    ],
    renewalSubtitleSuffix: 'RENEWAL OF AGREEMENT',
    preamble: {
      beforeNote:
        'This form is prescribed by the Council for Estate Agencies (‘‘CEA’’) under the Estate Agents Act 2010 for use when an estate agent is exclusively authorised or engaged by a prospective landlord to introduce a tenant of residential property',
      noteNumber: 3,
      afterNote: ' in Singapore.',
    },
    generalNote: GENERAL_NOTE,
    clauseTitles: {
      1: 'Parties to Agreement',
      2: 'Appointment of Estate Agent by Landlord',
      3: 'Validity Period/Renewal',
      4: 'Scope of Agency and Duties of Estate Agent',
      5: 'Expected Rental and Collection of Money',
      6: 'Commission',
      7: 'Disclosure Requirements',
      8: 'Property Inspection and Co-broking',
      9: 'Warranty by Landlord',
      10: 'Schedules and Notes',
      11: 'Applicable Law and Dispute Resolution',
      12: 'Additional Terms',
    },
    clauseNumbers: {
      parties: 1,
      appointment: 2,
      validityPeriod: 3,
      scopeOfAgency: 4,
      expectedRental: 5,
      commission: 6,
      disclosure: 7,
      coBroking: 8,
      warranty: 9,
      schedulesAndNotes: 10,
      disputeResolution: 11,
      additionalTerms: 12,
    },
    appointmentText: {
      beforeAgentNote:
        'The above Landlord(s) (collectively called ‘‘Landlord’’) hereby authorises and engages the Estate Agent',
      agentNoteNumber: null,
      beforeCounterpartyNote:
        ', subject to and in accordance with the terms of this Agreement, to introduce to him a Tenant',
      counterpartyNoteNumber: 6,
      afterCounterpartyNote: ' of the following Property on an exclusive basis',
      propertyNoteNumbers: [7, 8],
    },
    scopeOfAgencyText: SCOPE_OF_AGENCY_TEXT,
    validityPeriodText: EXCLUSIVE_VALIDITY_PERIOD_TEXT,
    expectedRentalText: 'The expected rental shall be Singapore Dollars ',
    commissionText: {
      clauseABeforeLeaseNote: 'If during the Validity Period, the Landlord enters into a binding lease',
      leaseNoteNumber: 10,
      clauseAAfterLeaseNote: ' of the Property for ',
      periodNoteNumber: 11,
      commissionPeriodNoteNumbers: [1, 11],
      gstQuestion: 'GST is payable upon the commission:',
      gstIfYesBeforeChoice: 'If Yes, the commission specified is ',
      gstIfYesAfterChoice: ' of GST.',
      leaseRecordNote: null,
      exclusivePostExpiryClauseB:
        'If the Property is leased after the Validity Period but within 3 calendar months after the Expiry Date, the Landlord shall be liable to pay commission to the Estate Agent if the Tenant is a person whom the Estate Agent had introduced to the Landlord during the Validity Period.',
      noFaultClauseLetter: 'c',
      noFaultText:
        'The Landlord shall have no obligation to pay any commission to the Estate Agent if the leasing of the Property falls through without fault on the part of the Landlord.',
      hdbClauseLetter: 'd',
      hdbText:
        'In the case of HDB property, if the leasing of the Property falls through by reason of the Landlord’s ineligibility to lease under HDB rules or regulations, the Landlord shall have no obligation to pay any commission to the Estate Agent.',
      renewalClauseLetter: 'e',
      renewalOrdinalNoteNumber: 2,
      renewalBeforeChoice: ' renewal of the lease, the Landlord ',
      renewalAfterChoice: ' be liable to pay further commission to the Agent.',
      renewalPayablePrefix:
        'If further commission is payable upon renewal, such commission shall amount to ',
      renewalForPeriodNoteNumber: 11,
    },
    disclosureText: {
      conflictNoteNumber: 12,
      clauseABeforeChoice: 'The Estate Agent or Salesperson ',
      clauseAAfterChoice:
        ' a conflict or potential conflict of interest in acting for the Landlord. If the Estate Agent or Salesperson has a conflict or potential conflict of interest, the details are as follows:',
      clauseB:
        'If the Estate Agent or Salesperson has declared that there is no conflict or potential conflict of interest but a conflict or potential conflict of interest only arises (or he becomes aware of the conflict or potential conflict of interest) after the execution of this Agreement, the conflict or potential conflict of interest must be immediately disclosed in writing to the Landlord. Upon such disclosure, the Estate Agent and Salesperson may continue to act for the Landlord only if the Landlord, being fully informed, consents in writing to the Estate Agent and Salesperson continuing to act for him.',
    },
    coBrokingText: {
      inspectionClauseA:
        'The Landlord agrees to allow the Estate Agent to show the property to potential Tenant(s) (including their agents) at mutually agreeable time(s).',
      coBrokeClauseLetter: 'b',
      coBrokeChoiceA: 'may',
      coBrokeChoiceB: 'may not',
      coBrokeBeforeChoice: 'The Estate Agent ',
      coBrokeAfterChoice:
        ' co-operate or co-broke with another Estate Agent to secure Tenants for the Property.',
      sharingClauseLetter: 'c',
      sharingText:
        'If co-broking is allowed, the commission may be shared between the Estate Agent and a co-broking agent in such amounts as may be agreed between them but the Landlord is not liable to pay any commission to the co-broking agent.',
    },
    warrantyText: {
      beforeChoice: 'The Landlord warrants that he is ',
      choiceA: 'the owner of',
      choiceB: 'duly authorised',
      afterChoice: ' to lease the Property.',
    },
    schedulesAndNotesText: SCHEDULES_AND_NOTES_TEXT,
    disputeResolutionText: disputeResolutionFor('Landlord'),
    additionalTermsText: {
      note: ADDITIONAL_TERMS_NOTE,
      cannotConflictBeforeNote:
        'The Additional Terms cannot conflict with, vary or otherwise limit the prescribed terms',
      noteNumber: 13,
      cannotConflictAfterNote: ' of this Agreement.',
    },
    signaturePage: {
      heading: 'Signed by the Landlord(s) and the Estate Agent',
      initialNote: INITIAL_EVERY_PAGE_NOTE,
      idNoteNumber: 4,
      salespersonNoteNumbers: [1, 14],
      immediateCopyNote:
        'Note: The Estate Agent must provide the original or a copy of this Agreement to the Landlord immediately upon signing.',
    },
    schedule1Notes: [
      { number: 1, text: '*means delete if not applicable. All deletions must be initialed by the Landlord.' },
      { number: 2, text: 'To state which renewal e.g. 1st, 2nd or 3rd, etc.' },
      {
        number: 3,
        text: 'This form of agreement is only applicable if all or part of the property to be leased comprises residential property in Singapore.',
      },
      {
        number: 4,
        text: 'If there is no NRIC No., please write another number such as FIN, passport or company incorporation/registration No., as the case may be.',
      },
      { number: 5, text: 'To insert full name of Estate Agent.' },
      { number: 6, text: 'Tenant includes a potential Tenant.' },
      {
        number: 7,
        text: 'In an exclusive appointment, the Landlord agrees not to appoint any other agent during the Validity Period. Should the Landlord lease the Property himself directly or through another agent, he would be liable to pay commission to the Estate Agent.',
      },
      {
        number: 8,
        text: 'If there is more than one Property, the relevant addresses may be recorded on a separate sheet and attached to this Agreement. Alternatively, a separate agreement may be used for each Property.',
      },
      {
        number: 9,
        text: 'The Landlord does not confer upon the Estate Agent, by virtue of this clause, the right to make or accept an offer on behalf of the Landlord. The expected rental is for the purpose of listing or advertising only.',
      },
      {
        number: 10,
        text: 'A lease includes a sublease and an agreement for lease or sublease, under whatever name.',
      },
      {
        number: 11,
        text: 'The relevant period or number of months should be stated. The amount or rate of commission is negotiable between the Landlord and the Estate Agent. In the case of renewal of lease, whether further commission is payable and, if so, how much are also matters that are subject to negotiation.',
      },
      {
        number: 12,
        text: 'The Code of Ethics and Professional Client Care prescribes the Estate Agent’s and Salesperson’s duty to disclose and avoid any potential or actual conflict of interest.',
      },
      {
        number: 13,
        text: 'Where the parties have made any choice above, they may subsequently vary such choice in writing but such variation must be dated and initialed by the parties. The parties may also vary the non-prescribed Additional Terms but such variation must be in writing, dated and initialed by the parties.',
      },
      {
        number: 14,
        text: 'If there is a Salesperson representing the Estate Agent in the proposed lease of the Property, the Salesperson shall sign and fill in his particulars. Otherwise, if the Estate Agent acting in the proposed lease of the Property is a natural person, he shall sign and fill in his particulars. If there is more than one such Salesperson or Estate Agent who is a natural person acting in the proposed lease of the Property, their name(s) and particular(s) shall also be written, if necessary, on a separate sheet and attached to this Agreement.',
      },
    ],
    schedule2Duties: [
      { letter: 'a', text: 'obtain information in relation to the Property from the Landlord.' },
      {
        letter: 'b',
        text: 'market and promote the Property with reasonable diligence in accordance with the Landlord’s reasonable instructions. Unless otherwise agreed in writing by the Landlord, such marketing and promotion shall be at the Estate Agent’s cost.',
      },
      { letter: 'c', text: 'arrange for potential Tenants to view the Property.' },
      {
        letter: 'd',
        text: 'provide reasonable assistance and advice to the Landlord throughout the process of leasing the Property.',
      },
      {
        letter: 'e',
        text: 'represent the Landlord in negotiations with any prospective Tenant in accordance with his instructions.',
      },
      {
        letter: 'f',
        text: 'promptly forward to the Landlord all offers, proposals or expressions of interest from potential Tenants or their agents.',
      },
      {
        letter: 'g',
        text: 'advance the Landlord’s interest unaffected by any interest of the Estate Agent, Salesperson or any other person.',
      },
      {
        letter: 'h',
        text: 'assist the Landlord to enter into a binding lease with the Tenant and reasonably explain to the Landlord all relevant forms and documents. However, if the Estate Agent is in doubt on any matter, he shall state his doubt and advise the Landlord to seek advice from appropriate professionals.',
      },
      {
        letter: 'i',
        text: 'comply with all reasonable instructions and requests of the Landlord in relation to the transaction.',
      },
      {
        letter: 'j',
        text: 'advise the Landlord on the eligibility of the Landlord to lease his HDB flat.',
        hdbOnly: true,
      },
      {
        letter: 'k',
        text: 'assist the Landlord of the HDB flat to submit such forms, documents and/or information as may be required by HDB.',
        hdbOnly: true,
      },
    ],
    schedule2HdbNote: SCHEDULE_2_HDB_NOTE,
  },

  FORM_8: {
    formCode: 'FORM_8',
    formNumber: '8',
    clientRole: 'TENANT',
    clientLabel: 'Tenant',
    clientPluralLabel: 'Tenant(s)',
    counterpartyLabel: 'Landlord',
    counterpartyPluralLabel: 'Landlord(s)',
    exclusive: true,
    headerLine: 'Council for Estate Agencies, Singapore | Prescribed Estate Agency Agreement: Form 8',
    titleLines: [
      'EXCLUSIVE ESTATE AGENCY AGREEMENT FOR',
      'THE LEASE OF RESIDENTIAL PROPERTY',
      'BY A TENANT',
    ],
    renewalSubtitleSuffix: 'RENEWAL AGREEMENT',
    preamble: {
      beforeNote:
        'This form is prescribed by the Council for Estate Agencies (‘‘CEA’’) under the Estate Agents Act 2010 for use when an estate agent is exclusively authorised or engaged by a prospective tenant to introduce a landlord of residential property',
      noteNumber: 3,
      afterNote: ' in Singapore.',
    },
    generalNote: GENERAL_NOTE,
    clauseTitles: {
      1: 'Parties to Agreement',
      2: 'Appointment of Estate Agent by Tenant',
      3: 'Validity Period/Renewal',
      4: 'Scope of Agency and Duties of Estate Agent',
      5: 'Commission',
      6: 'Disclosure Requirements',
      7: 'Co-broking',
      8: 'Schedules and Notes',
      9: 'Applicable Law and Dispute Resolution',
      10: 'Additional Terms',
    },
    clauseNumbers: {
      parties: 1,
      appointment: 2,
      validityPeriod: 3,
      scopeOfAgency: 4,
      expectedRental: null,
      commission: 5,
      disclosure: 6,
      coBroking: 7,
      warranty: null,
      schedulesAndNotes: 8,
      disputeResolution: 9,
      additionalTerms: 10,
    },
    appointmentText: {
      beforeAgentNote:
        'The above tenant(s) (collectively called ‘‘Tenant’’) hereby authorises and engages the Estate Agent',
      agentNoteNumber: null,
      beforeCounterpartyNote:
        ', subject to and in accordance with the terms of this Agreement, to introduce to him a Landlord',
      counterpartyNoteNumber: 6,
      afterCounterpartyNote: ' of the following Property on an exclusive basis',
      propertyNoteNumbers: [7, 8],
    },
    scopeOfAgencyText: SCOPE_OF_AGENCY_TEXT,
    validityPeriodText: EXCLUSIVE_VALIDITY_PERIOD_TEXT,
    expectedRentalText: null,
    commissionText: {
      clauseABeforeLeaseNote: 'If during the Validity Period, the Tenant enters into a binding lease',
      leaseNoteNumber: 9,
      clauseAAfterLeaseNote: ' of the Property for ',
      periodNoteNumber: 10,
      commissionPeriodNoteNumbers: [1, 10],
      gstQuestion: 'GST is payable upon the commission:',
      gstIfYesBeforeChoice: 'If Yes, the commission specified is ',
      gstIfYesAfterChoice: ' of GST.',
      leaseRecordNote: null,
      exclusivePostExpiryClauseB:
        'If the Property is leased after the Validity Period but within 3 calendar months after the Expiry Date, the Tenant shall be liable to pay commission to the Estate Agent if during the Validity Period, the availability of the Property for lease from the Landlord was made known to the Tenant by the Estate Agent.',
      noFaultClauseLetter: 'c',
      noFaultText:
        'The Tenant shall have no obligation to pay any commission to the Estate Agent if the leasing of the Property falls through without fault on the part of the Tenant.',
      hdbClauseLetter: 'd',
      hdbText:
        'In the case of HDB property, if the leasing falls through by reason of the Tenant’s ineligibility to lease under HDB rules or regulations, the Tenant shall have no obligation to pay any commission to the Estate Agent.',
      renewalClauseLetter: 'e',
      renewalOrdinalNoteNumber: 2,
      renewalBeforeChoice: ' renewal of the lease, the Tenant ',
      renewalAfterChoice: ' be liable to pay further commission to the Agent.',
      renewalPayablePrefix:
        'If further commission is payable upon renewal, such commission shall amount to ',
      renewalForPeriodNoteNumber: 10,
    },
    disclosureText: {
      conflictNoteNumber: 11,
      clauseABeforeChoice: 'The Estate Agent or Salesperson ',
      clauseAAfterChoice:
        ' a conflict or potential conflict of interest in acting for the Tenant. If the Estate Agent or Salesperson has a conflict or potential conflict of interest, the details are as follows:',
      clauseB:
        'If the Estate Agent or Salesperson has declared that there is no conflict or potential conflict of interest but a conflict or potential conflict of interest only arises (or he becomes aware of the conflict or potential conflict of interest) after the execution of this Agreement, the conflict or potential conflict of interest must be immediately disclosed in writing to the Tenant. Upon such disclosure, the Estate Agent and Salesperson may continue to act for the Tenant only if the Tenant, being fully informed, consents in writing to the Estate Agent and Salesperson continuing to act for him.',
    },
    coBrokingText: {
      inspectionClauseA: null,
      coBrokeClauseLetter: 'a',
      coBrokeChoiceA: 'authorizes',
      coBrokeChoiceB: 'does not authorise',
      coBrokeBeforeChoice: 'The Tenant ',
      coBrokeAfterChoice:
        ' the Estate Agent to co-operate or co-broke with another Estate Agent to secure Landlords for the Property.',
      sharingClauseLetter: 'b',
      sharingText:
        'If co-broking is allowed, the commission may be shared between the Estate Agent and a co-broking agent in such amounts as may be agreed between them but the Tenant is not liable to pay any commission to the co-broking agent.',
    },
    warrantyText: null,
    schedulesAndNotesText: SCHEDULES_AND_NOTES_TEXT,
    disputeResolutionText: disputeResolutionFor('Tenant'),
    additionalTermsText: {
      note: ADDITIONAL_TERMS_NOTE,
      cannotConflictBeforeNote:
        'The Additional Terms cannot conflict with, vary or otherwise limit the prescribed terms',
      noteNumber: 12,
      cannotConflictAfterNote: ' of this Agreement.',
    },
    signaturePage: {
      heading: 'Signed by the Tenant(s) and the Estate Agent',
      initialNote: INITIAL_EVERY_PAGE_NOTE,
      idNoteNumber: 4,
      salespersonNoteNumbers: [1, 13],
      immediateCopyNote:
        'Note: The Estate Agent must provide the original or a copy of this Agreement to the Tenant immediately upon signing.',
    },
    schedule1Notes: [
      { number: 1, text: '*means delete if not applicable. All deletions must be initialed by the Tenant.' },
      { number: 2, text: 'To state which renewal e.g. 1st, 2nd or 3rd, etc.' },
      {
        number: 3,
        text: 'This form of agreement is only applicable if all or part of the property to be leased comprises residential property in Singapore.',
      },
      {
        number: 4,
        text: 'If there is no NRIC No., please write another number such as FIN, passport or company incorporation/registration No., as the case may be.',
      },
      { number: 5, text: 'To insert full name of Estate Agent.' },
      { number: 6, text: 'Landlord includes a potential Landlord.' },
      {
        number: 7,
        text: 'In an exclusive appointment, the Tenant agrees not to appoint any other agent during the Validity Period. Should the Tenant lease the Property himself directly or through another agent, he would be liable to pay commission to the Estate Agent.',
      },
      {
        number: 8,
        text: 'To state description of Property to be leased e.g. type, locality and price range. If there is more than one Property, the relevant descriptions may be recorded on a separate sheet and attached to this Agreement. Alternatively, a separate agreement may be used for each Property.',
      },
      {
        number: 9,
        text: 'A lease includes a sublease and an agreement for lease or sublease, under whatever name.',
      },
      {
        number: 10,
        text: 'The relevant period or number of months should be stated. The amount or rate of commission is negotiable between the Tenant and the Estate Agent. In the case of renewal of lease, whether further commission is payable and, if so, how much are also matters that are subject to negotiation.',
      },
      {
        number: 11,
        text: 'The Code of Ethics and Professional Client Care prescribes the Estate Agent’s and Salesperson’s duty to disclose and avoid any potential or actual conflict of interest.',
      },
      {
        number: 12,
        text: 'Where the parties have made any choice above, they may subsequently vary such choice in writing but such variation must be dated and initialed by the parties. The parties may also vary the non-prescribed Additional Terms but such variation must be in writing, dated and initialed by the parties.',
      },
      {
        number: 13,
        text: 'If there is a Salesperson representing the Estate Agent in the proposed lease of the Property, the Salesperson shall sign and fill in his particulars. Otherwise, if the Estate Agent acting in the proposed lease of the Property is a natural person, he shall sign and fill in his particulars. If there is more than one such Salesperson or Estate Agent who is a natural person acting in the proposed lease of the Property, their name(s) and particular(s) shall also be written, if necessary, on a separate sheet and attached to this Agreement.',
      },
    ],
    schedule2Duties: [
      {
        letter: 'a',
        text: 'search for and locate suitable properties in accordance with the Tenant’s instructions for consideration or viewing by the Tenant.',
      },
      {
        letter: 'b',
        text: 'provide reasonable assistance and advice to the Tenant throughout the process of leasing the Property.',
      },
      {
        letter: 'c',
        text: 'represent the Tenant in negotiations with any prospective Landlord in accordance with his instructions.',
      },
      {
        letter: 'd',
        text: 'promptly forward to the Tenant all offers, proposals or expressions of interest from potential Landlords or their agents.',
      },
      {
        letter: 'e',
        text: 'advance the Tenant’s interest unaffected by any interest of the Estate Agent, Salesperson or any other person.',
      },
      {
        letter: 'f',
        text: 'assist the Tenant to enter into a binding lease with the Landlord and reasonably explain to the Tenant all relevant forms and documents. However, if the Estate Agent is in doubt on any matter, he shall state his doubt and advise the Tenant to seek advice from appropriate professionals.',
      },
      {
        letter: 'g',
        text: 'comply with all reasonable instructions and requests of the Tenant in relation to the transaction.',
      },
      {
        letter: 'h',
        text: 'advise the Tenant on the eligibility of the Tenant to lease the HDB flat.',
        hdbOnly: true,
      },
      {
        letter: 'i',
        text: 'assist the Tenant of the HDB flat to submit such forms, documents and/or information as may be required by HDB.',
        hdbOnly: true,
      },
    ],
    schedule2HdbNote: SCHEDULE_2_HDB_NOTE,
  },
}

/// Pack 2: Official CEA Annex A Checklist for Lease of Residential Properties
/// (Practice Guidelines on Due Diligence Checks under the Women's Charter 1961
/// and Immigration Act 1959, effective 24 March 2023).
export const ANNEX_A_CHECKLIST = {
  annexLabel: 'ANNEX A',
  title: 'CHECKLIST FOR LEASE OF RESIDENTIAL PROPERTIES',
  subtitle: '(FOR COMPLIANCE WITH THE WOMEN’S CHARTER 1961 AND IMMIGRATION ACT 1959)',
  guidelineTitle:
    'PRACTICE GUIDELINES ON DUE DILIGENCE CHECKS UNDER THE WOMEN’S CHARTER 1961 AND IMMIGRATION ACT 1959 (PGD)',
  effectiveDate: '24 March 2023',
  scSprHeading:
    'Where any tenant or occupier is a Singapore Citizen or Singapore Permanent Resident, to perform the following checks on each tenant and occupier:',
  scSprChecks: [
    {
      key: 'sc1' as const,
      number: 1,
      text: 'Check original NRIC(s) of the tenants and occupiers for forgery and make copies.',
    },
    {
      key: 'sc2' as const,
      number: 2,
      text: 'Check photograph(s) on NRIC(s) against the actual person(s) to confirm identity.',
    },
    {
      key: 'sc3' as const,
      number: 3,
      text: 'Verify the validity of the NRIC(s) with ICA’s database and keep copies of the ICA screen capture or acknowledgement slip.',
    },
  ],
  foreignerHeading:
    'Where any tenant or occupier is a foreigner, to perform the following checks on each tenant and occupier:',
  foreignerChecks: [
    {
      key: 'fg1' as const,
      number: 1,
      text: 'Check original immigration pass/work pass/student pass or other passes 2 and make copies.',
    },
    {
      key: 'fg2' as const,
      number: 2,
      text: 'Cross check particulars in these passes with original passport(s) and check photograph(s) against the actual person(s) to confirm identity. Keep copies of the passport(s).',
    },
    {
      key: 'fg3' as const,
      number: 3,
      text: 'Verify the validity of the passes with MOM’s/ICA’s database or via FileSG (for digital LTPs), and keep copies of the MOM/ICA/FileSG screen capture or acknowledgement slip.',
    },
  ],
  footnote2:
    'Long-Term Pass (LTP) cards comprise the Long-Term Visit Pass and Student’s Pass issued by the Immigration and Checkpoint Authority (ICA), and the Dependent’s Pass granted by the Ministry of Social and Family Development. Only digital LTPs are issued by ICA from 27 February 2023. Physical LTP cards issued prior to 27 February 2023 will remain valid until they expire or are cancelled. RESs must continue to check the physical LTPs issued before 27 February 2023. For LTPs issued on or after 27 February 2023, checks are to be conducted on the digital LTPs.',
  importantNotesHeading: 'Important Notes:',
  importantNotes: [
    {
      number: 1,
      text: 'Pursuant to the Women’s Charter 1961 and the Immigration Act 1959, real estate salespersons (RESs) who facilitate residential rental transactions for their clients (whether representing the landlord or the tenant) are required to conduct due diligence checks on the tenants and occupiers.',
    },
    {
      number: 2,
      text: 'The RES (whether representing the landlord or tenant) must each keep his own record of the checks conducted and submit a copy of the documents to his estate agent (EA), which includes:',
      subItems: [
        { letter: 'a', text: 'This Checklist, duly completed and signed.' },
        { letter: 'b', text: 'For each SC/SPR tenant and occupier: a copy of the NRIC and verification of NRIC with ICA.' },
        {
          letter: 'c',
          text: 'For each foreign tenant and foreign occupier: a copy of the immigration pass/work pass/student pass, a copy of the verification of the passes with MOM’s/ICA’s database or via FileSG (for digital LTPs), and a copy of the passport.',
        },
      ],
    },
    {
      number: 3,
      text: 'The EA must keep the submitted records for at least 5 years.',
    },
    {
      number: 4,
      text: 'EAs and RESs are also reminded to comply with the provisions of the Personal Data Protection Act 2012 (PDPA), including Section 24, which states that an organisation must protect personal data in its possession or under its control by making reasonable security arrangements to prevent unauthorised access, collection, use, disclosure, copying, modification, disposal or similar risks.',
    },
  ],
  declarationHeading: 'DECLARATION',
  declarationText:
    'We declare that we have conducted the due diligence checks on the NRIC/pass/permit as stated above and we have kept the necessary records arising from the checks.',
  acknowledgementHeading: 'ACKNOWLEDGEMENT',
  acknowledgementText:
    'I acknowledge that the NRIC/pass/permit checks as stated have been carried out on the tenant(s) and occupier(s). Where the property involved is a HDB flat, the landlord must comply with HDB’s terms and conditions of renting out the flat, including the need to conduct regular checks and ensure that the tenants do not misuse the flat, further rent out the flat, and/or create nuisance to their neighbours.',
  hdbComplianceSentence:
    'Where the property involved is a HDB flat, the landlord must comply with HDB’s terms and conditions of renting out the flat, including the need to conduct regular checks and ensure that the tenants do not misuse the flat, further rent out the flat, and/or create nuisance to their neighbours.',
  verificationPortalsHeading: 'Where to conduct the NRIC/pass/permit validity checks',
  verificationPortals: [
    {
      sn: '1',
      portalKey: 'ICA_NRIC_AND_PHYSICAL_LTP' as const,
      description:
        'To check validity of NRIC OR Validity of Student Passes/Dependant’s Passes/Long-Term Visit Passes issued by ICA (Physical LTP)',
      portalName: 'ICA e-Services (NRIC & Physical Pass Enquiry)',
      url: 'https://eservices.ica.gov.sg/ipienquiry/',
    },
    {
      sn: '1',
      portalKey: 'FILESG_DIGITAL_LTP' as const,
      description:
        'To check validity of Student Passes/Dependant’s Passes/Long-Term Visit Passes issued by ICA (Digital LTP)',
      portalName: 'FileSG Verify',
      url: 'https://www.file.gov.sg/verify',
    },
    {
      sn: '2',
      portalKey: 'MOM_SGWORKPASS' as const,
      description:
        'To check validity of MOM work passes, please download SG Workpass Mobile App.',
      portalName: 'MOM SGWorkPass App',
      url: 'https://www.mom.gov.sg/eservices/sgworkpass',
    },
  ],
} as const

/// Parses an ISO calendar date string (`YYYY-MM-DD`) into a UTC Date at midnight.
export function parseUtcCalendarDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) throw new Error('Date must be in YYYY-MM-DD format')
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error('Date is not a valid calendar date')
  }
  return date
}

/// Formats a UTC Date as `YYYY-MM-DD`.
export function formatUtcIsoDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0')
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const SGT_CEA_DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Singapore',
})

/// Formats a UTC Date in the official Singapore CEA `dd/mm/yyyy` format.
export function formatCeaDate(date: Date | string): string {
  const parsed = typeof date === 'string' ? parseUtcCalendarDate(date.slice(0, 10)) : date
  const d = String(parsed.getUTCDate()).padStart(2, '0')
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0')
  const y = String(parsed.getUTCFullYear()).padStart(4, '0')
  return `${d}/${m}/${y}`
}

/// Formats an instant in Singapore Time (`Asia/Singapore`) using official CEA `dd/mm/yyyy` format.
/// Use for signature, verification, and upload timestamps so signing after midnight SGT
/// never prints the previous UTC calendar date. Bare `YYYY-MM-DD` dates stay as calendar dates.
export function formatSgtCeaDate(isoOrDate: string | Date): string {
  if (typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) {
    return formatCeaDate(isoOrDate)
  }
  const parsed = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Date is not a valid timestamp')
  }
  return SGT_CEA_DATE_FORMATTER.format(parsed)
}

/// Computes the exact statutory maximum expiry date for CEA Exclusive Forms 7 & 8:
/// 3 calendar months after the Commencement Date (clamped to the last day of the
/// target month in UTC, e.g., 31 Jan -> 30 Apr, 30 Nov -> 28 Feb or 29 Feb on leap years).
export function maxExclusiveExpiryDate(commencementDate: Date | string): Date {
  const start = typeof commencementDate === 'string' ? parseUtcCalendarDate(commencementDate) : commencementDate
  const startYear = start.getUTCFullYear()
  const startMonth = start.getUTCMonth()
  const startDay = start.getUTCDate()
  const rawMonth = startMonth + 3
  const targetYear = startYear + Math.floor(rawMonth / 12)
  const targetMonth = rawMonth % 12
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(startDay, daysInTargetMonth)))
}

/// Validates whether an exclusive expiry date satisfies CEA Form 7 & 8 Clause 3(a):
/// must be on or after Commencement Date and no later than 3 calendar months after Commencement Date.
export function isWithinThreeCalendarMonths(
  commencementDate: Date | string,
  expiryDate: Date | string,
): boolean {
  const start = typeof commencementDate === 'string' ? parseUtcCalendarDate(commencementDate) : commencementDate
  const end = typeof expiryDate === 'string' ? parseUtcCalendarDate(expiryDate) : expiryDate
  const maxEnd = maxExclusiveExpiryDate(start)
  return end.getTime() >= start.getTime() && end.getTime() <= maxEnd.getTime()
}

/// Defensively strips a trailing `" rent"` from a rent-equivalent commission input
/// so statutory templates (`... rent`) never render `"1 month rent rent"`.
export function stripTrailingRent(value: string): string {
  return value.trim().replace(/(?:\s+rent)+$/i, '').trim()
}

/// Defensively strips a leading `"per "` from an expected-rental period input
/// so Form 7 Clause 5 (`... per <period>.`) never renders `"per per month"`.
export function stripLeadingPer(value: string): string {
  return value.trim().replace(/^(?:per\s+)+/i, '').trim()
}

/// Defensively strips a trailing `" renewal"` or `" renewals"` from a renewal ordinal input
/// so statutory templates (`On <ordinal>(10) renewal of the lease`) never render `"1st renewal(10) renewal"`.
export function stripTrailingRenewal(value: string): string {
  return value.trim().replace(/(?:\s+renewals?)+$/i, '').trim()
}

/// Extracts and bounds the first client IP from an `x-forwarded-for` header.
export function sanitizeIpAddress(raw: string | null | undefined): string | null {
  return raw?.split(',')[0]?.trim().slice(0, 64) || null
}
