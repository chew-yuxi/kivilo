'use client'

import { useState } from 'react'
import { SignatureCanvas } from '@/components/signature-pad'
import { signOwnCeaChecklistAction } from '@/lib/cea/sign-actions'
import type { Locale } from '@/lib/i18n'

export function CeaChecklistSigner({
  checklistId,
  signingRound,
  partyName,
  roleLabel,
  isHdb,
  locale,
}: {
  checklistId: string
  signingRound: number
  partyName: string
  roleLabel: 'Landlord' | 'Main Tenant'
  isHdb: boolean
  locale?: Locale
}) {
  const [acknowledged, setAcknowledged] = useState(false)

  return (
    <div className="space-y-4">
      <label className="flex items-start gap-2 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-800">
        <input
          type="checkbox"
          checked={acknowledged}
          onChange={(event) => setAcknowledged(event.target.checked)}
          className="mt-1 h-4 w-4 rounded border-gray-300 text-pink-600"
        />
        <span>
          I confirm the Annex A acknowledgement above
          {isHdb && roleLabel === 'Landlord'
            ? ', including HDB’s terms and conditions of renting out the flat.'
            : '.'}
        </span>
      </label>

      <SignatureCanvas
        label={
          <>
            {partyName} <span className="font-normal text-gray-500">({roleLabel})</span>
          </>
        }
        blocked={!acknowledged}
        note={!acknowledged ? 'Tick the confirmation box above before signing.' : null}
        onSign={async (imageData) => {
          const res = await signOwnCeaChecklistAction({
            checklistId,
            signingRound,
            imageData,
          })
          if (!res.ok) {
            throw new Error(res.error)
          }
        }}
        locale={locale}
      />
    </div>
  )
}
