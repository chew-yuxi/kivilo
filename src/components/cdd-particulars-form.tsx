'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import type { CddActingCapacity, CddPartyRelation } from '@/generated/prisma'
import { sendOwnParticulars } from '@/lib/cdd-actions'
import {
  acknowledgementFor,
  ENTITY_TYPE_LABELS,
  SELECTABLE_ENTITY_TYPES,
} from '@/lib/cdd/cea-forms'
import { idNumberProblem, normalizeIdNumber } from '@/lib/cdd/id-number'
import {
  entityParticularsProblem,
  particularsProblem,
  type EntityType,
  type ParticularsField,
  type ParticularsProblem,
} from '@/lib/cdd/particulars-rules'
import { COMMON_COUNTRIES, COUNTRIES } from '@/lib/countries'
import { SignatureCanvas } from '@/components/signature-pad'

const input = 'mt-1.5 block min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-base text-gray-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100'
const label = 'block text-sm font-medium text-gray-700'
const primary = 'action-primary'
const secondary = 'action-secondary w-full'

const INDIVIDUAL_STEPS = ['Your details', 'Your ID', 'Confirm'] as const
const ENTITY_STEPS = ['Entity details', 'Beneficial owners', 'Confirm'] as const

const STEP_OF: Record<ParticularsField, number> = {
  legalName: 0,
  dateOfBirth: 0,
  nationality: 0,
  occupation: 0,
  address: 0,
  actingCapacity: 0,
  idNumber: 1,
  pepDetails: 1,
  clientSignatureDataUrl: 2,
  entityDetails: 0,
  beneficialOwners: 1,
}

const ID_TYPES = [
  { value: 'NRIC', label: 'NRIC' },
  { value: 'FIN', label: 'FIN' },
  { value: 'PASSPORT', label: 'Passport' },
] as const
type IdType = (typeof ID_TYPES)[number]['value']

const ACTING_OPTIONS: Array<{ value: CddActingCapacity; label: string }> = [
  { value: 'SELF', label: 'Acting for myself' },
  { value: 'ON_BEHALF_OF_INDIVIDUAL', label: 'Acting on behalf of another individual' },
  { value: 'ON_BEHALF_OF_ENTITY', label: 'Acting on behalf of a company or legal arrangement' },
]

const ENTITY_TYPES: Array<[EntityType, string]> = SELECTABLE_ENTITY_TYPES.map((type) => [
  type,
  ENTITY_TYPE_LABELS[type],
])

type Values = {
  legalName: string
  dateOfBirth: string
  nationality: string
  occupation: string
  address: string
  actingCapacity: CddActingCapacity
  onBehalfOfAuthorised: boolean
  onBehalfOfName: string
  onBehalfOfNotes: string
  idType: IdType
  idNumber: string
  pepDetails: string
}

type SeniorManagerDraft = {
  designation: string
  fullName: string
  idType: IdType
  idNumber: string
  nationality: string
}

type BeneficialOwnerDraft = {
  legalName: string
  idType: IdType
  idNumber: string
  dateOfBirth: string
  nationality: string
  occupation: string
  ownershipPercent: string
  address: string
  pepDeclared: boolean
}

type EntityValues = {
  representativeAuthorised: boolean
  representativeName: string
  entityName: string
  registrationNumber: string
  entityType: EntityType
  entityTypeOther: string
  incorporationDate: string
  countryOfIncorporation: string
  businessActivity: string
  registeredAddress: string
  principalBusinessAddress: string
  telephone: string
  email: string
  seniorManagementAreBeneficialOwners: boolean
}

const emptyOwner = (): BeneficialOwnerDraft => ({
  legalName: '',
  idType: 'NRIC',
  idNumber: '',
  dateOfBirth: '',
  nationality: 'Singapore',
  occupation: '',
  ownershipPercent: '',
  address: '',
  pepDeclared: false,
})

/// The client's or unrepresented counterparty's own CEA 2025 due-diligence particulars
/// (Form A1/U1 for individuals, Form A2/U2 for companies/entities), in three short steps.
/// Every check here is repeated on the server; these only save a round trip.
export function CddParticularsForm({
  caseId,
  agentName,
  partyRelation = 'CLIENT',
}: {
  caseId: string
  agentName: string
  partyRelation?: CddPartyRelation
}) {
  const [mode, setMode] = useState<'INDIVIDUAL' | 'COMPANY'>('INDIVIDUAL')
  const [step, setStep] = useState(0)
  const [values, setValues] = useState<Values>({
    legalName: '',
    dateOfBirth: '',
    nationality: '',
    occupation: '',
    address: '',
    actingCapacity: 'SELF',
    onBehalfOfAuthorised: false,
    onBehalfOfName: '',
    onBehalfOfNotes: '',
    idType: 'NRIC',
    idNumber: '',
    pepDetails: '',
  })
  const [entityValues, setEntityValues] = useState<EntityValues>({
    representativeAuthorised: false,
    representativeName: '',
    entityName: '',
    registrationNumber: '',
    entityType: 'PRIVATE_COMPANY',
    entityTypeOther: '',
    incorporationDate: '',
    countryOfIncorporation: 'Singapore',
    businessActivity: '',
    registeredAddress: '',
    principalBusinessAddress: '',
    telephone: '',
    email: '',
    seniorManagementAreBeneficialOwners: false,
  })
  const [seniorManagement, setSeniorManagement] = useState<SeniorManagerDraft[]>([
    { designation: 'Director', fullName: '', idType: 'NRIC', idNumber: '', nationality: 'Singapore' },
  ])
  const [beneficialOwners, setBeneficialOwners] = useState<BeneficialOwnerDraft[]>([emptyOwner()])
  const [pep, setPep] = useState<boolean | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null)
  const [showSignaturePad, setShowSignaturePad] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [problem, setProblem] = useState<ParticularsProblem | null>(null)
  const [pending, startTransition] = useTransition()
  // Disabled until hydrated: this page usually arrives by a full load straight after sign-in.
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false)

  const steps = mode === 'COMPANY' ? ENTITY_STEPS : INDIVIDUAL_STEPS
  const acknowledgement = acknowledgementFor(partyRelation)
  const isUcp = partyRelation === 'UNREPRESENTED_COUNTERPARTY'

  const invalidateDeclaration = () => {
    setConfirmed(false)
    setSignatureDataUrl(null)
    setShowSignaturePad(false)
  }

  const set = (key: keyof Values) => (event: { target: { value: string } }) => {
    if (problem?.field === key || (key.startsWith('onBehalfOf') && problem?.field === 'actingCapacity')) {
      setProblem(null)
    }
    invalidateDeclaration()
    const nextValue = event.target.value
    setValues((current) => {
      if (key === 'actingCapacity') {
        const nextCapacity = nextValue as CddActingCapacity
        return {
          ...current,
          actingCapacity: nextCapacity,
          onBehalfOfAuthorised: false,
          ...(nextCapacity === 'SELF' ? { onBehalfOfName: '', onBehalfOfNotes: '' } : {}),
        }
      }
      return { ...current, [key]: nextValue }
    })
  }
  const setEntity = (key: keyof EntityValues) => (event: { target: { value: string } }) => {
    if (problem?.field === 'entityDetails') setProblem(null)
    invalidateDeclaration()
    setEntityValues((current) => ({ ...current, [key]: event.target.value }))
  }
  const invalid = (field: ParticularsField) => problem?.field === field
  const fieldError = (field: ParticularsField) =>
    invalid(field) && <span className="mt-1.5 block text-sm font-normal text-red-700" role="alert">{problem!.message}</span>
  const errorInput = 'border-red-400 focus:border-red-500 focus:ring-red-100'
  const idProblem = values.idNumber.trim() ? idNumberProblem(values.idType, values.idNumber) : null
  const idValid = values.idNumber.trim() !== '' && idProblem === null
  const idMessage = invalid('idNumber')
    ? problem!.message
    : idProblem && normalizeIdNumber(values.idNumber).length >= 9 ? idProblem : null

  const buildEntityPayload = () => ({
    kind: 'COMPANY' as const,
    entityDetails: {
      entityName: entityValues.entityName,
      registrationNumber: normalizeIdNumber(entityValues.registrationNumber),
      registeredAddress: entityValues.registeredAddress,
      principalBusinessAddress: entityValues.principalBusinessAddress.trim() || null,
      telephone: entityValues.telephone.trim() || null,
      email: entityValues.email.trim() || null,
      incorporationDate: entityValues.incorporationDate,
      countryOfIncorporation: entityValues.countryOfIncorporation,
      businessActivity: entityValues.businessActivity,
      entityType: entityValues.entityType,
      entityTypeOther: entityValues.entityType === 'OTHERS' ? entityValues.entityTypeOther.trim() || null : null,
      representativeAuthorised: entityValues.representativeAuthorised,
      representativeName: entityValues.representativeName.trim() || null,
      seniorManagementAreBeneficialOwners: entityValues.seniorManagementAreBeneficialOwners,
      seniorManagement: seniorManagement
        .filter((sm) => sm.fullName.trim() || sm.designation.trim())
        .map((sm) => ({
          designation: sm.designation,
          fullName: sm.fullName,
          idType: sm.idNumber.trim() ? sm.idType : null,
          idNumber: sm.idNumber.trim() ? normalizeIdNumber(sm.idNumber) : null,
          nationality: sm.nationality,
        })),
    },
    beneficialOwners: beneficialOwners.map((bo) => ({
      legalName: bo.legalName,
      idType: bo.idType,
      idNumber: normalizeIdNumber(bo.idNumber),
      nationality: bo.nationality,
      dateOfBirth: bo.dateOfBirth,
      address: bo.address.trim() || null,
      occupation: bo.occupation.trim() || null,
      ownershipPercent: bo.ownershipPercent.trim() ? Number(bo.ownershipPercent) : null,
      pepDeclared: bo.pepDeclared,
    })),
    clientSignatureDataUrl: signatureDataUrl,
  })

  const next = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setProblem(null)

    if (mode === 'INDIVIDUAL') {
      const found = particularsProblem({
        legalName: values.legalName,
        dateOfBirth: values.dateOfBirth,
        nationality: values.nationality,
        occupation: values.occupation.trim() || null,
        address: values.address,
        actingCapacity: values.actingCapacity,
        idType: values.idType,
        idNumber: values.idNumber,
        pepDeclared: pep === true,
        pepDetails: values.pepDetails,
        clientSignatureDataUrl: signatureDataUrl,
      })
      if (found && STEP_OF[found.field] <= step) {
        setProblem(found)
        return setStep(STEP_OF[found.field])
      }
      if (values.actingCapacity !== 'SELF') {
        if (!values.onBehalfOfAuthorised) {
          const msg =
            values.actingCapacity === 'ON_BEHALF_OF_INDIVIDUAL'
              ? 'Confirm you are authorised to act on behalf of this individual'
              : 'Confirm you are authorised to act on behalf of this company or legal arrangement'
          setProblem({ field: 'actingCapacity', message: msg })
          setError(msg)
          return setStep(0)
        }
        if (values.onBehalfOfName.trim().length < 2) {
          const msg =
            values.actingCapacity === 'ON_BEHALF_OF_INDIVIDUAL'
              ? 'Enter the full name of the individual you are acting on behalf of'
              : 'Enter the full name of the entity you are acting on behalf of'
          setProblem({ field: 'actingCapacity', message: msg })
          setError(msg)
          return setStep(0)
        }
      }
      if (step === 1 && pep === null) return setError('Answer the question about public positions')
      if (step < 2) return setStep(step + 1)

      startTransition(async () => {
        try {
          const result = await sendOwnParticulars(caseId, {
            kind: 'INDIVIDUAL',
            legalName: values.legalName,
            dateOfBirth: values.dateOfBirth,
            nationality: values.nationality,
            occupation: values.occupation.trim() || null,
            address: values.address,
            actingCapacity: values.actingCapacity,
            onBehalfOfDetails:
              values.actingCapacity === 'SELF'
                ? null
                : {
                    authorised: values.onBehalfOfAuthorised,
                    name: values.actingCapacity === 'ON_BEHALF_OF_INDIVIDUAL' ? values.onBehalfOfName.trim() || null : null,
                    entityName: values.actingCapacity === 'ON_BEHALF_OF_ENTITY' ? values.onBehalfOfName.trim() || null : null,
                    notes: values.onBehalfOfNotes.trim() || null,
                  },
            idType: values.idType,
            idNumber: normalizeIdNumber(values.idNumber),
            pepDeclared: pep,
            pepDetails: pep ? values.pepDetails : null,
            clientSignatureDataUrl: signatureDataUrl,
          })
          if (result.error) setError(result.error)
        } catch {
          setError('Could not send your details. Reload the page and try again.')
        }
      })
      return
    }

    // Company / Entity flow (Form A2 / U2).
    if (!entityValues.representativeAuthorised) {
      const msg = 'Confirm you are authorised to act on behalf of this entity or legal arrangement'
      setProblem({ field: 'entityDetails', message: msg })
      setError(msg)
      return setStep(0)
    }
    if (entityValues.representativeName.trim().length < 2) {
      const msg = 'Enter the full name of the authorised representative'
      setProblem({ field: 'entityDetails', message: msg })
      setError(msg)
      return setStep(0)
    }
    if (step >= 1) {
      for (let i = 0; i < beneficialOwners.length; i++) {
        const rawPct = beneficialOwners[i].ownershipPercent.trim()
        if (!rawPct) continue
        const pct = Number(rawPct)
        if (!Number.isFinite(pct) || pct < 0.01 || pct > 100) {
          const msg = `Beneficial owner ${i + 1}: ownership percentage must be between 0.01 and 100`
          setProblem({ field: 'beneficialOwners', message: msg })
          setError(msg)
          return setStep(1)
        }
        if (
          !/^\d+(?:\.\d{1,2})?$/.test(rawPct) ||
          Math.abs(Math.round(pct * 100) - pct * 100) >= 1e-9
        ) {
          const msg = `Beneficial owner ${i + 1}: ownership percentage can have at most 2 decimal places`
          setProblem({ field: 'beneficialOwners', message: msg })
          setError(msg)
          return setStep(1)
        }
      }
    }
    const entityPayload = buildEntityPayload()
    const found = entityParticularsProblem(entityPayload)
    if (found && STEP_OF[found.field] <= step) {
      setProblem(found)
      setError(found.message)
      return setStep(STEP_OF[found.field])
    }
    if (step < 2) return setStep(step + 1)

    startTransition(async () => {
      try {
        const result = await sendOwnParticulars(caseId, entityPayload)
        if (result.error) setError(result.error)
      } catch {
        setError('Could not send your details. Reload the page and try again.')
      }
    })
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <ol className="flex gap-2" aria-label="Progress">
        {steps.map((name, i) => (
          <li key={name} className="flex-1" aria-current={i === step ? 'step' : undefined}>
            <span className={`block h-1.5 rounded-full ${i <= step ? 'bg-brand-500' : 'bg-gray-200'}`} />
            <span className={`mt-2 block text-xs font-medium ${i === step ? 'text-brand-700' : i < step ? 'text-gray-700' : 'text-gray-400'}`}>
              {name}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-gray-400">Step {step + 1} of 3</p>

      {step === 0 && (
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Party type">
          {([
            ['INDIVIDUAL', 'Individual'],
            ['COMPANY', 'Company / Entity'],
          ] as const).map(([tab, text]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mode === tab}
              onClick={() => {
                if (mode !== tab) {
                  invalidateDeclaration()
                }
                setMode(tab)
                setError(null)
                setProblem(null)
              }}
              className={`min-h-10 rounded-lg text-sm font-semibold ${
                mode === tab ? 'border border-brand-700 bg-brand-50 text-brand-700' : 'text-gray-600'
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={next} className="mt-4 space-y-4">
        {mode === 'INDIVIDUAL' && step === 0 && (
          <>
            <h2 className="text-lg font-semibold text-gray-900">Your details</h2>
            <label className={label}>
              Full name, as on your ID
              <input value={values.legalName} onChange={set('legalName')} required autoComplete="name" aria-invalid={invalid('legalName')} className={`${input} ${invalid('legalName') ? errorInput : ''}`} />
              {fieldError('legalName')}
            </label>
            <label className={label}>
              Date of birth
              <input value={values.dateOfBirth} onChange={set('dateOfBirth')} type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} required autoComplete="bday" aria-invalid={invalid('dateOfBirth')} className={`${input} ${invalid('dateOfBirth') ? errorInput : ''}`} />
              {fieldError('dateOfBirth')}
            </label>
            <label className={label}>
              Nationality
              <select value={values.nationality} onChange={set('nationality')} required aria-invalid={invalid('nationality')} className={`${input} ${values.nationality ? '' : 'text-gray-400'} ${invalid('nationality') ? errorInput : ''}`}>
                <option value="" disabled>Choose your nationality</option>
                <optgroup label="Common">
                  {COMMON_COUNTRIES.map((country) => <option key={`common-${country}`} value={country}>{country}</option>)}
                </optgroup>
                <optgroup label="All countries">
                  {COUNTRIES.map((country) => <option key={country} value={country}>{country}</option>)}
                </optgroup>
              </select>
              {fieldError('nationality')}
            </label>
            <label className={label}>
              Occupation
              <input value={values.occupation} onChange={set('occupation')} maxLength={120} placeholder="e.g. Software Engineer, Business Owner" aria-invalid={invalid('occupation')} className={`${input} ${invalid('occupation') ? errorInput : ''}`} />
              {fieldError('occupation')}
            </label>
            <label className={label}>
              Residential address
              <textarea value={values.address} onChange={set('address')} required rows={2} autoComplete="street-address" placeholder="Blk 231 Bishan Street 23, #10-120, Singapore 570231" aria-invalid={invalid('address')} className={`${input} ${invalid('address') ? errorInput : ''}`} />
              {fieldError('address')}
            </label>
            <label className={label}>
              Acting capacity
              <select value={values.actingCapacity} onChange={set('actingCapacity')} className={input}>
                {ACTING_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </label>
            {values.actingCapacity !== 'SELF' && (
              <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {values.actingCapacity === 'ON_BEHALF_OF_INDIVIDUAL'
                    ? 'Individual you are acting on behalf of'
                    : 'Company or legal arrangement you are acting on behalf of'}
                </p>
                <label className="flex items-center gap-2.5 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    required
                    checked={values.onBehalfOfAuthorised}
                    onChange={(event) => {
                      if (problem?.field === 'actingCapacity') setProblem(null)
                      invalidateDeclaration()
                      setValues((cur) => ({ ...cur, onBehalfOfAuthorised: event.target.checked }))
                    }}
                    className="size-4 accent-brand-500"
                  />
                  Authorised to act on their behalf (Letter of Authorisation)
                </label>
                <label className={label}>
                  {values.actingCapacity === 'ON_BEHALF_OF_INDIVIDUAL' ? 'Full name of individual' : 'Full name of entity'}
                  <input value={values.onBehalfOfName} onChange={set('onBehalfOfName')} required maxLength={200} className={input} />
                </label>
                <label className={label}>
                  Relationship or notes (optional)
                  <input value={values.onBehalfOfNotes} onChange={set('onBehalfOfNotes')} maxLength={500} className={input} />
                </label>
                {fieldError('actingCapacity')}
              </div>
            )}
          </>
        )}

        {mode === 'INDIVIDUAL' && step === 1 && (
          <>
            <h2 className="text-lg font-semibold text-gray-900">Your ID</h2>
            <fieldset>
              <legend className={label}>ID type</legend>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1">
                {ID_TYPES.map((type) => (
                  <button
                    key={type.value}
                    type="button"
                    aria-pressed={values.idType === type.value}
                    onClick={() => {
                      if (problem?.field === 'idNumber') setProblem(null)
                      invalidateDeclaration()
                      setValues((current) => ({ ...current, idType: type.value }))
                    }}
                    className={`min-h-10 rounded-lg text-sm font-semibold ${values.idType === type.value ? 'border border-brand-700 bg-brand-50 text-brand-700' : 'text-gray-600'}`}
                  >
                    {type.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className={label}>
              ID number
              <span className="relative block">
                <input
                  value={values.idNumber}
                  onChange={set('idNumber')}
                  required
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-invalid={idMessage !== null}
                  className={`${input} pr-11 font-mono uppercase tracking-wider ${idMessage ? errorInput : ''}`}
                />
                {idValid && !invalid('idNumber') && (
                  <svg viewBox="0 0 24 24" aria-label="Valid" className="absolute right-3.5 top-1/2 size-5 -translate-y-1/2 text-green-600" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              {idMessage && <span className="mt-1.5 block text-sm font-normal text-red-700" role="alert">{idMessage}</span>}
            </label>
            <fieldset>
              <legend className={label}>
                Do you, or a close family member or associate, hold or have held a prominent public
                position, such as a minister, senior official, judge or senior military officer?
              </legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[false, true].map((answer) => (
                  <button
                    key={String(answer)}
                    type="button"
                    aria-pressed={pep === answer}
                    onClick={() => {
                      invalidateDeclaration()
                      setPep(answer)
                    }}
                    className={`min-h-12 rounded-xl border text-sm font-semibold ${pep === answer ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-300 text-gray-700'}`}
                  >
                    {answer ? 'Yes' : 'No'}
                  </button>
                ))}
              </div>
              {pep && (
                <label className={`${label} mt-3`}>
                  Which position, and who holds it
                  <textarea value={values.pepDetails} onChange={set('pepDetails')} required rows={2} aria-invalid={invalid('pepDetails')} className={`${input} ${invalid('pepDetails') ? errorInput : ''}`} />
                  {fieldError('pepDetails')}
                </label>
              )}
            </fieldset>
          </>
        )}

        {mode === 'COMPANY' && step === 0 && (
          <>
            <h2 className="text-lg font-semibold text-gray-900">Entity details</h2>
            <label className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
              <input
                type="checkbox"
                required
                checked={entityValues.representativeAuthorised}
                onChange={(event) => {
                  if (problem?.field === 'entityDetails') setProblem(null)
                  invalidateDeclaration()
                  setEntityValues((cur) => ({ ...cur, representativeAuthorised: event.target.checked }))
                }}
                className="mt-0.5 size-4 accent-brand-500"
              />
              I am authorised to act on behalf of this entity or legal arrangement
            </label>
            <label className={label}>
              Full name of authorised representative
              <input
                value={entityValues.representativeName}
                onChange={setEntity('representativeName')}
                required
                maxLength={200}
                placeholder="Person completing this form on behalf of the entity"
                className={input}
              />
            </label>
            <label className={label}>
              Full name of entity (as per ACRA records)
              <input value={entityValues.entityName} onChange={setEntity('entityName')} required maxLength={200} className={input} />
            </label>
            <label className={label}>
              UEN / Incorporation / Registration No.
              <input value={entityValues.registrationNumber} onChange={setEntity('registrationNumber')} required maxLength={40} className={`${input} font-mono uppercase`} placeholder="201234567A" />
            </label>
            <label className={label}>
              Type of entity or legal arrangement
              <select value={entityValues.entityType} onChange={setEntity('entityType')} className={input}>
                {ENTITY_TYPES.map(([val, text]) => <option key={val} value={val}>{text}</option>)}
              </select>
            </label>
            {entityValues.entityType === 'OTHERS' && (
              <label className={label}>
                Specify entity type
                <input value={entityValues.entityTypeOther} onChange={setEntity('entityTypeOther')} required maxLength={120} className={input} />
              </label>
            )}
            <label className={label}>
              Date of incorporation / registration
              <input value={entityValues.incorporationDate} onChange={setEntity('incorporationDate')} type="date" max={new Date().toISOString().slice(0, 10)} required className={input} />
            </label>
            <label className={label}>
              Country or territory of incorporation
              <select value={entityValues.countryOfIncorporation} onChange={setEntity('countryOfIncorporation')} required className={input}>
                <optgroup label="Common">
                  {COMMON_COUNTRIES.map((country) => <option key={`e-common-${country}`} value={country}>{country}</option>)}
                </optgroup>
                <optgroup label="All countries">
                  {COUNTRIES.map((country) => <option key={`e-${country}`} value={country}>{country}</option>)}
                </optgroup>
              </select>
            </label>
            <label className={label}>
              Main business activity
              <input value={entityValues.businessActivity} onChange={setEntity('businessActivity')} required maxLength={200} className={input} />
            </label>
            <label className={label}>
              Registered office address
              <textarea value={entityValues.registeredAddress} onChange={setEntity('registeredAddress')} required rows={2} className={input} />
            </label>
            <label className={label}>
              Principal business address (if different)
              <textarea value={entityValues.principalBusinessAddress} onChange={setEntity('principalBusinessAddress')} rows={2} className={input} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Telephone number
                <input
                  value={entityValues.telephone}
                  onChange={setEntity('telephone')}
                  type="tel"
                  maxLength={40}
                  placeholder="+65 6123 4567"
                  className={input}
                />
              </label>
              <label className={label}>
                Email address
                <input
                  value={entityValues.email}
                  onChange={setEntity('email')}
                  type="email"
                  maxLength={320}
                  placeholder="contact@company.com"
                  className={input}
                />
              </label>
            </div>
            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Senior management personnel</p>
                <button
                  type="button"
                  onClick={() => {
                    invalidateDeclaration()
                    setSeniorManagement((cur) => [...cur, { designation: 'Director', fullName: '', idType: 'NRIC', idNumber: '', nationality: 'Singapore' }])
                  }}
                  className="text-xs font-semibold text-brand-700"
                >
                  + Add person
                </button>
              </div>
              {seniorManagement.map((sm, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-500">Person {idx + 1}</span>
                    {seniorManagement.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          invalidateDeclaration()
                          setSeniorManagement((cur) => cur.filter((_, i) => i !== idx))
                        }}
                        className="text-xs text-red-600"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    value={sm.designation}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setSeniorManagement((cur) => cur.map((item, i) => (i === idx ? { ...item, designation: event.target.value } : item)))
                    }}
                    placeholder="Designation (e.g. Managing Director)"
                    className={input}
                  />
                  <input
                    value={sm.fullName}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setSeniorManagement((cur) => cur.map((item, i) => (i === idx ? { ...item, fullName: event.target.value } : item)))
                    }}
                    placeholder="Full name as per NRIC/passport"
                    className={input}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label={`Senior management person ${idx + 1} ID type`}
                      value={sm.idType}
                      onChange={(event) => {
                        invalidateDeclaration()
                        setSeniorManagement((cur) => cur.map((item, i) => (i === idx ? { ...item, idType: event.target.value as IdType } : item)))
                      }}
                      className={input}
                    >
                      {ID_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                    </select>
                    <input
                      aria-label={`Senior management person ${idx + 1} ID number`}
                      value={sm.idNumber}
                      onChange={(event) => {
                        invalidateDeclaration()
                        setSeniorManagement((cur) => cur.map((item, i) => (i === idx ? { ...item, idNumber: event.target.value } : item)))
                      }}
                      placeholder="ID / Passport No. (optional)"
                      maxLength={40}
                      className={`${input} font-mono uppercase`}
                    />
                  </div>
                  <select
                    value={sm.nationality}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setSeniorManagement((cur) => cur.map((item, i) => (i === idx ? { ...item, nationality: event.target.value } : item)))
                    }}
                    className={input}
                  >
                    {COUNTRIES.map((country) => <option key={`sm-${idx}-${country}`} value={country}>{country}</option>)}
                  </select>
                </div>
              ))}
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={entityValues.seniorManagementAreBeneficialOwners}
                  onChange={(event) => {
                    invalidateDeclaration()
                    setEntityValues((cur) => ({ ...cur, seniorManagementAreBeneficialOwners: event.target.checked }))
                  }}
                  className="size-4 accent-brand-500"
                />
                Senior management personnel are the beneficial owners
              </label>
            </div>
          </>
        )}

        {mode === 'COMPANY' && step === 1 && (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">Beneficial owners</h2>
              <button
                type="button"
                onClick={() => {
                  invalidateDeclaration()
                  setBeneficialOwners((cur) => [...cur, emptyOwner()])
                }}
                className="text-sm font-semibold text-brand-700"
              >
                + Add owner
              </button>
            </div>
            <p className="text-xs text-gray-500">
              Provide particulars of all individuals who own or have control over the entity.
            </p>
            {beneficialOwners.map((bo, idx) => (
              <div key={idx} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-900">Beneficial owner {idx + 1}</span>
                  {beneficialOwners.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        invalidateDeclaration()
                        setBeneficialOwners((cur) => cur.filter((_, i) => i !== idx))
                      }}
                      className="text-xs font-medium text-red-600"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <label className={label}>
                  Full name (as per NRIC/passport)
                  <input
                    value={bo.legalName}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, legalName: event.target.value } : item)))
                    }}
                    required
                    className={input}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className={label}>
                    ID type
                    <select
                      value={bo.idType}
                      onChange={(event) => {
                        invalidateDeclaration()
                        setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, idType: event.target.value as IdType } : item)))
                      }}
                      className={input}
                    >
                      {ID_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                    </select>
                  </label>
                  <label className={label}>
                    ID number
                    <input
                      value={bo.idNumber}
                      onChange={(event) => {
                        invalidateDeclaration()
                        setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, idNumber: event.target.value } : item)))
                      }}
                      required
                      className={`${input} font-mono uppercase`}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className={label}>
                    Date of birth
                    <input
                      value={bo.dateOfBirth}
                      onChange={(event) => {
                        invalidateDeclaration()
                        setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, dateOfBirth: event.target.value } : item)))
                      }}
                      type="date"
                      required
                      className={input}
                    />
                  </label>
                  <label className={label}>
                    Ownership % (optional)
                    <input
                      value={bo.ownershipPercent}
                      onChange={(event) => {
                        if (problem?.field === 'beneficialOwners') setProblem(null)
                        invalidateDeclaration()
                        setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, ownershipPercent: event.target.value } : item)))
                      }}
                      type="number"
                      inputMode="decimal"
                      min="0.01"
                      max="100"
                      step="0.01"
                      placeholder="e.g. 50"
                      className={input}
                    />
                  </label>
                </div>
                <label className={label}>
                  Nationality
                  <select
                    value={bo.nationality}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, nationality: event.target.value } : item)))
                    }}
                    className={input}
                  >
                    <optgroup label="Common">
                      {COMMON_COUNTRIES.map((country) => <option key={`bo-c-${idx}-${country}`} value={country}>{country}</option>)}
                    </optgroup>
                    <optgroup label="All countries">
                      {COUNTRIES.map((country) => <option key={`bo-${idx}-${country}`} value={country}>{country}</option>)}
                    </optgroup>
                  </select>
                </label>
                <label className={label}>
                  Occupation (optional)
                  <input
                    value={bo.occupation}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, occupation: event.target.value } : item)))
                    }}
                    className={input}
                  />
                </label>
                <label className={label}>
                  Residential address (optional)
                  <textarea
                    value={bo.address}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, address: event.target.value } : item)))
                    }}
                    rows={2}
                    maxLength={500}
                    placeholder="Blk 231 Bishan Street 23, #10-120, Singapore 570231"
                    className={input}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={bo.pepDeclared}
                    onChange={(event) => {
                      invalidateDeclaration()
                      setBeneficialOwners((cur) => cur.map((item, i) => (i === idx ? { ...item, pepDeclared: event.target.checked } : item)))
                    }}
                    className="size-4 accent-brand-500"
                  />
                  This beneficial owner is a politically exposed person (PEP)
                </label>
              </div>
            ))}
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="text-lg font-semibold text-gray-900">Check and confirm</h2>
            {mode === 'INDIVIDUAL' ? (
              <dl className="divide-y divide-gray-100 rounded-xl bg-gray-50 px-4 text-sm">
                <Review label="Name" value={values.legalName} onEdit={() => setStep(0)} />
                <Review label="Date of birth" value={formatDate(values.dateOfBirth)} onEdit={() => setStep(0)} />
                <Review label="Nationality" value={values.nationality} onEdit={() => setStep(0)} />
                {values.occupation.trim() && <Review label="Occupation" value={values.occupation.trim()} onEdit={() => setStep(0)} />}
                <Review label="Address" value={values.address} onEdit={() => setStep(0)} />
                <Review
                  label="Acting as"
                  value={ACTING_OPTIONS.find((o) => o.value === values.actingCapacity)?.label ?? values.actingCapacity}
                  onEdit={() => setStep(0)}
                />
                {values.actingCapacity !== 'SELF' && (
                  <>
                    <Review
                      label={values.actingCapacity === 'ON_BEHALF_OF_INDIVIDUAL' ? 'Principal name' : 'Principal entity'}
                      value={values.onBehalfOfName.trim()}
                      onEdit={() => setStep(0)}
                    />
                    <Review
                      label="Authorisation"
                      value={values.onBehalfOfAuthorised ? 'Authorised (Letter of Authorisation)' : 'Not confirmed'}
                      onEdit={() => setStep(0)}
                    />
                    {values.onBehalfOfNotes.trim() && (
                      <Review label="Relationship" value={values.onBehalfOfNotes.trim()} onEdit={() => setStep(0)} />
                    )}
                  </>
                )}
                <Review label={values.idType === 'PASSPORT' ? 'Passport' : values.idType} value={normalizeIdNumber(values.idNumber)} onEdit={() => setStep(1)} />
                <Review label="Public position" value={pep ? values.pepDetails || 'Yes' : 'None'} onEdit={() => setStep(1)} />
              </dl>
            ) : (
              <dl className="divide-y divide-gray-100 rounded-xl bg-gray-50 px-4 text-sm">
                <Review
                  label="Representative"
                  value={`${entityValues.representativeName.trim()} (${entityValues.representativeAuthorised ? 'Authorised' : 'Not confirmed'})`}
                  onEdit={() => setStep(0)}
                />
                <Review label="Entity" value={entityValues.entityName} onEdit={() => setStep(0)} />
                <Review
                  label="Entity type"
                  value={
                    entityValues.entityType === 'OTHERS' && entityValues.entityTypeOther.trim()
                      ? entityValues.entityTypeOther.trim()
                      : ENTITY_TYPE_LABELS[entityValues.entityType]
                  }
                  onEdit={() => setStep(0)}
                />
                <Review label="UEN / Reg No." value={normalizeIdNumber(entityValues.registrationNumber)} onEdit={() => setStep(0)} />
                <Review label="Incorporated" value={`${formatDate(entityValues.incorporationDate)}, ${entityValues.countryOfIncorporation}`} onEdit={() => setStep(0)} />
                <Review label="Activity" value={entityValues.businessActivity} onEdit={() => setStep(0)} />
                <Review label="Registered address" value={entityValues.registeredAddress} onEdit={() => setStep(0)} />
                {entityValues.principalBusinessAddress.trim() && (
                  <Review label="Business address" value={entityValues.principalBusinessAddress.trim()} onEdit={() => setStep(0)} />
                )}
                {(entityValues.telephone.trim() || entityValues.email.trim()) && (
                  <Review
                    label="Contact"
                    value={[entityValues.telephone.trim(), entityValues.email.trim()].filter(Boolean).join(', ')}
                    onEdit={() => setStep(0)}
                  />
                )}
                <Review
                  label="Senior management"
                  value={(() => {
                    const filled = seniorManagement.filter((sm) => sm.fullName.trim() || sm.designation.trim())
                    const lines = filled.map((sm) =>
                      [
                        `${sm.fullName.trim()}${sm.designation.trim() ? ` (${sm.designation.trim()})` : ''}`,
                        sm.idNumber.trim() ? `${sm.idType} ${normalizeIdNumber(sm.idNumber)}` : null,
                        sm.nationality,
                      ]
                        .filter(Boolean)
                        .join(', '),
                    )
                    if (entityValues.seniorManagementAreBeneficialOwners) {
                      lines.push('Senior management personnel are the beneficial owners')
                    }
                    return lines.length > 0 ? lines.join('; ') : 'None listed'
                  })()}
                  onEdit={() => setStep(0)}
                />
                {beneficialOwners.map((bo, idx) => (
                  <Review
                    key={`review-bo-${idx}`}
                    label={`Beneficial owner ${idx + 1}`}
                    value={[
                      bo.legalName.trim(),
                      `${bo.idType} ${normalizeIdNumber(bo.idNumber)}`,
                      `DOB ${formatDate(bo.dateOfBirth)}`,
                      bo.nationality,
                      bo.ownershipPercent.trim() ? `${bo.ownershipPercent.trim()}% ownership` : null,
                      bo.occupation.trim() ? `Occupation: ${bo.occupation.trim()}` : null,
                      bo.address.trim() ? `Address: ${bo.address.trim()}` : null,
                      bo.pepDeclared ? 'PEP: Yes' : 'PEP: No',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    onEdit={() => setStep(1)}
                  />
                ))}
              </dl>
            )}

            <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs leading-relaxed text-gray-700">
              <p className="font-semibold text-gray-900">
                {isUcp ? "Unrepresented Counterparty's Acknowledgement" : "Client's Acknowledgement"}
              </p>
              <p>{acknowledgement[0]}</p>
              <p>{acknowledgement[1]}</p>
            </div>

            <div className="space-y-2">
              {signatureDataUrl ? (
                <div className="rounded-xl border border-green-200 bg-green-50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-green-900">Signature attached</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSignatureDataUrl(null)
                        setShowSignaturePad(true)
                      }}
                      className="text-xs font-semibold text-brand-700"
                    >
                      Sign again
                    </button>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={signatureDataUrl} alt="Your signature" className="mt-2 h-16 max-w-full object-contain" />
                </div>
              ) : showSignaturePad ? (
                <SignatureCanvas
                  label="Draw your signature (optional)"
                  onSign={async (imageData) => {
                    setSignatureDataUrl(imageData)
                    setShowSignaturePad(false)
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSignaturePad(true)}
                  className="w-full rounded-xl border border-dashed border-gray-300 px-3.5 py-3 text-sm font-medium text-gray-700 hover:border-brand-400"
                >
                  Add handwritten signature (optional)
                </button>
              )}
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-gray-200 p-3.5 text-sm text-gray-700">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required className="mt-0.5 size-5 shrink-0 accent-brand-500" />
              <span>
                I acknowledge the declaration above and confirm these details are true, accurate and
                complete for {agentName}.
              </span>
            </label>
          </>
        )}

        {error && <p className="rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-800" role="alert">{error}</p>}
        <div className="space-y-3 pt-1">
          <button type="submit" disabled={!hydrated || pending || (step === 2 && !confirmed)} className={primary}>
            {step < 2 ? 'Continue' : pending ? 'Sending...' : 'Send my details'}
          </button>
          {step > 0 && (
            <button type="button" onClick={() => { setError(null); setStep(step - 1) }} className={secondary}>
              Back
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

function Review({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <dt className="w-28 shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-words font-medium text-gray-900">{value}</dd>
      <button type="button" onClick={onEdit} className="shrink-0 text-sm font-semibold text-brand-700">Edit</button>
    </div>
  )
}

function formatDate(iso: string) {
  const date = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString('en-SG', { timeZone: 'UTC', dateStyle: 'long' })
}

const subscribeNever = () => () => {}
