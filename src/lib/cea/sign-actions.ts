'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { requireStakeholder } from '@/lib/auth'
import { CddInputError, CddStateError } from '@/lib/cdd/errors'
import { signAgencyAgreementOwn } from './agency-agreements'
import { signRentalChecklistOwn } from './rental-checklist'
import { sanitizeIpAddress } from './statutory-text'

export type SignActionResult = { ok: true } | { ok: false; error: string }

export async function signOwnCeaAgreementAction(input: {
  agreementId: string
  slot: 1 | 2 | 3 | 4
  signingRound: number
  imageData: string
  initialsText?: string
  interpreterImageData?: string | null
}): Promise<SignActionResult> {
  try {
    const signer = await requireStakeholder()
    const ip = sanitizeIpAddress((await headers()).get('x-forwarded-for'))
    await signAgencyAgreementOwn(
      input.agreementId,
      signer,
      {
        slot: input.slot,
        signingRound: input.signingRound,
        imageData: input.imageData,
        initialsText: input.initialsText,
        interpreterImageData: input.interpreterImageData ?? null,
      },
      ip,
    )
    revalidatePath(`/sign/cea/${input.agreementId}`)
    return { ok: true }
  } catch (err) {
    if (err instanceof CddInputError || err instanceof CddStateError) {
      return { ok: false, error: err.message }
    }
    if (err instanceof Error && err.message === 'Agreement not found') {
      return { ok: false, error: 'We could not find an active signing request for your account.' }
    }
    return { ok: false, error: 'Could not record your signature. Please refresh and try again.' }
  }
}

export async function signOwnCeaChecklistAction(input: {
  checklistId: string
  signingRound: number
  imageData: string
}): Promise<SignActionResult> {
  try {
    const signer = await requireStakeholder()
    const ip = sanitizeIpAddress((await headers()).get('x-forwarded-for'))
    await signRentalChecklistOwn(
      input.checklistId,
      signer,
      {
        signingRound: input.signingRound,
        imageData: input.imageData,
      },
      ip,
    )
    revalidatePath(`/sign/checklist/${input.checklistId}`)
    return { ok: true }
  } catch (err) {
    if (err instanceof CddInputError || err instanceof CddStateError) {
      return { ok: false, error: err.message }
    }
    if (err instanceof Error && err.message === 'Checklist not found') {
      return { ok: false, error: 'We could not find an active checklist acknowledgement for your account.' }
    }
    return { ok: false, error: 'Could not record your acknowledgement. Please refresh and try again.' }
  }
}
