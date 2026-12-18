'use server'

import { revalidatePath } from 'next/cache'
import type { z } from 'zod'
import { requireStakeholder } from '@/lib/auth'
import { CddInputError, submitOwnParticulars } from '@/lib/cdd/cases'
import { entityParticulars, individualParticulars } from '@/lib/cdd/input'

function friendlyValidationError(issue: z.core.$ZodIssue | undefined): string {
  if (!issue) return 'Check the form and try again.'
  const path = issue.path.map((segment) => String(segment))
  const joined = path.join('.')
  const msg = issue.message?.trim() ?? ''
  const isGenericZod =
    !msg ||
    /^invalid input/i.test(msg) ||
    /^invalid option/i.test(msg) ||
    /^invalid string/i.test(msg) ||
    /^too small/i.test(msg) ||
    /^too big/i.test(msg)

  if (!isGenericZod) return msg

  if (joined === 'legalName') return 'Enter your full name as it appears on your ID.'
  if (joined === 'dateOfBirth') return 'Enter your date of birth.'
  if (joined === 'nationality') return 'Choose your nationality from the list.'
  if (joined === 'address') return 'Enter your full residential address.'
  if (joined === 'idType') return 'Choose an ID type (NRIC, FIN, or Passport).'
  if (joined === 'idNumber') return 'Enter your ID or passport number.'
  if (joined === 'pepDeclared') return 'Answer the question about prominent public positions.'
  if (joined === 'pepDetails') return 'Enter details of the public position held.'
  if (joined === 'actingCapacity') return 'Choose whether you are acting for yourself or on behalf of another party.'
  if (joined === 'entityDetails.entityName') return 'Enter the full name of the entity as per ACRA records.'
  if (joined === 'entityDetails.registrationNumber') return 'Enter the UEN, incorporation, or registration number.'
  if (joined === 'entityDetails.registeredAddress') return 'Enter the registered office address.'
  if (joined === 'entityDetails.incorporationDate') return 'Enter the date of incorporation or registration.'
  if (joined === 'entityDetails.countryOfIncorporation') return 'Choose the country or territory of incorporation.'
  if (joined === 'entityDetails.businessActivity') return 'Enter the main business activity of the entity.'
  if (joined === 'entityDetails.entityType') return 'Choose the type of entity or legal arrangement.'
  if (joined === 'entityDetails.email') return 'Enter a valid entity email address, or leave it blank.'
  if (joined === 'entityDetails.representativeAuthorised') {
    return 'Confirm you are authorised to act on behalf of this entity.'
  }
  if (joined === 'entityDetails.representativeName') {
    return 'Enter the full name of the authorised representative.'
  }
  if (path[0] === 'beneficialOwners') {
    const index = Number(path[1])
    const prefix = Number.isInteger(index) ? `Beneficial owner ${index + 1}: ` : 'Beneficial owner: '
    const field = path[2]
    if (field === 'legalName') return `${prefix}enter the full name as on their ID.`
    if (field === 'idType') return `${prefix}choose an ID type.`
    if (field === 'idNumber') return `${prefix}enter the ID or passport number.`
    if (field === 'dateOfBirth') return `${prefix}enter a valid date of birth.`
    if (field === 'nationality') return `${prefix}choose the nationality from the list.`
    if (field === 'ownershipPercent') return `${prefix}enter an ownership percentage between 0.01 and 100.`
    return 'Check the beneficial owner details and try again.'
  }
  if (path[0] === 'entityDetails' && path[1] === 'seniorManagement') {
    return 'Check the senior management details and try again.'
  }
  return 'Check the highlighted details on the form and try again.'
}

/// The client sends their own particulars (Form A1/U1 individual or Form A2/U2 entity).
/// The client is the signed-in person, never an id from the request. A fixable mistake
/// comes back as a message; anything else throws.
export async function sendOwnParticulars(caseId: string, raw: unknown): Promise<{ error?: string }> {
  const client = await requireStakeholder()
  const isEntity = Boolean(
    raw &&
      typeof raw === 'object' &&
      (('kind' in raw &&
        ((raw as { kind?: unknown }).kind === 'COMPANY' ||
          (raw as { kind?: unknown }).kind === 'ENTITY')) ||
        'entityDetails' in raw),
  )

  if (isEntity) {
    const parsed = entityParticulars.safeParse(raw)
    if (!parsed.success) return { error: friendlyValidationError(parsed.error.issues[0]) }
    if (!parsed.data.entityDetails.representativeAuthorised) {
      return { error: 'Confirm you are authorised to act on behalf of this entity or legal arrangement.' }
    }
    if ((parsed.data.entityDetails.representativeName?.trim().length ?? 0) < 2) {
      return { error: 'Enter the full name of the authorised representative.' }
    }
    try {
      await submitOwnParticulars(caseId, client.id, parsed.data)
    } catch (error) {
      if (error instanceof CddInputError) return { error: error.message }
      throw error
    }
  } else {
    const parsed = individualParticulars.safeParse(raw)
    if (!parsed.success) return { error: friendlyValidationError(parsed.error.issues[0]) }
    const capacity = parsed.data.actingCapacity ?? 'SELF'
    if (capacity !== 'SELF') {
      if (!parsed.data.onBehalfOfDetails?.authorised) {
        return {
          error:
            capacity === 'ON_BEHALF_OF_INDIVIDUAL'
              ? 'Confirm you are authorised to act on behalf of this individual.'
              : 'Confirm you are authorised to act on behalf of this company or legal arrangement.',
        }
      }
      const principalName =
        capacity === 'ON_BEHALF_OF_INDIVIDUAL'
          ? parsed.data.onBehalfOfDetails.name?.trim() ?? ''
          : parsed.data.onBehalfOfDetails.entityName?.trim() ?? ''
      if (principalName.length < 2) {
        return {
          error:
            capacity === 'ON_BEHALF_OF_INDIVIDUAL'
              ? 'Enter the full name of the individual you are acting on behalf of.'
              : 'Enter the full name of the entity you are acting on behalf of.',
        }
      }
    }
    try {
      await submitOwnParticulars(caseId, client.id, { ...parsed.data, kind: 'INDIVIDUAL' })
    } catch (error) {
      if (error instanceof CddInputError) return { error: error.message }
      throw error
    }
  }

  revalidatePath(`/cdd/${caseId}`)
  return {}
}
