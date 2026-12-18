'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { requireStakeholder } from '@/lib/auth'
import { signAgencyAgreementOwn } from './agency-agreements'
import { signRentalChecklistOwn } from './rental-checklist'
import { sanitizeIpAddress } from './statutory-text'

export async function signOwnCeaAgreementAction(input: {
  agreementId: string
  slot: 1 | 2 | 3 | 4
  signingRound: number
  imageData: string
  initialsText?: string
  interpreterImageData?: string | null
}) {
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
}

export async function signOwnCeaChecklistAction(input: {
  checklistId: string
  signingRound: number
  imageData: string
}) {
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
}
