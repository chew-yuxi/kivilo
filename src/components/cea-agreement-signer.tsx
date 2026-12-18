'use client'

import { useState } from 'react'
import { SignatureCanvas } from '@/components/signature-pad'
import { signOwnCeaAgreementAction } from '@/lib/cea/sign-actions'
import type { Locale } from '@/lib/i18n'

export function CeaAgreementSigner({
  agreementId,
  slot,
  signingRound,
  clientName,
  roleLabel,
  defaultInitials,
  hasInterpreter,
  interpreterName,
  locale,
}: {
  agreementId: string
  slot: 1 | 2 | 3 | 4
  signingRound: number
  clientName: string
  roleLabel: string
  defaultInitials: string
  hasInterpreter: boolean
  interpreterName: string | null
  locale?: Locale
}) {
  const [initialsText, setInitialsText] = useState(defaultInitials)
  const [interpreterSig, setInterpreterSig] = useState<string | null>(null)
  const [confirmedInitials, setConfirmedInitials] = useState(false)

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <label htmlFor="cea-initials" className="block text-sm font-medium text-gray-900">
          Your initials for all pages and statutory deletions
        </label>
        <p className="mt-1 text-xs text-gray-600">
          CEA requires the {roleLabel} to initial every page, Schedule 1, Schedule 2, any attachment, and all deletions marked with an asterisk (*).
        </p>
        <input
          id="cea-initials"
          type="text"
          maxLength={8}
          value={initialsText}
          onChange={(event) => setInitialsText(event.target.value.toUpperCase())}
          className="mt-2 w-32 rounded-md border border-gray-300 px-3 py-2 text-sm font-semibold uppercase tracking-wider text-gray-900"
        />
        <label className="mt-3 flex items-start gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={confirmedInitials}
            onChange={(event) => setConfirmedInitials(event.target.checked)}
            className="mt-1 h-4 w-4 rounded border-gray-300 text-pink-600"
          />
          <span>
            I have read the prescribed agreement terms, Schedule 1, and Schedule 2, and confirm my initials{' '}
            <span className="font-semibold text-gray-900">{initialsText.trim() || defaultInitials}</span> apply to every page and marked deletion.
          </span>
        </label>
      </div>

      {hasInterpreter && (
        <div className="space-y-2">
          {interpreterSig ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <div className="flex items-center justify-between gap-2">
                <span>
                  Interpreter signature captured for <span className="font-semibold">{interpreterName ?? 'Interpreter'}</span>.
                </span>
                <button
                  type="button"
                  onClick={() => setInterpreterSig(null)}
                  className="text-xs font-medium text-emerald-800 underline"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : (
            <SignatureCanvas
              label={
                <>
                  Interpreter signature <span className="font-normal text-gray-500">({interpreterName ?? 'Interpreter'})</span>
                </>
              }
              onSign={async (imageData) => {
                setInterpreterSig(imageData)
              }}
              locale={locale}
            />
          )}
        </div>
      )}

      <SignatureCanvas
        label={
          <>
            {clientName} <span className="font-normal text-gray-500">({roleLabel} {slot})</span>
          </>
        }
        blocked={!confirmedInitials || (hasInterpreter && !interpreterSig)}
        note={
          !confirmedInitials
            ? 'Confirm your initials above before signing.'
            : hasInterpreter && !interpreterSig
              ? 'Capture the interpreter signature above first.'
              : null
        }
        onSign={async (imageData) => {
          const res = await signOwnCeaAgreementAction({
            agreementId,
            slot,
            signingRound,
            imageData,
            initialsText: initialsText.trim() || defaultInitials,
            interpreterImageData: interpreterSig,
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
