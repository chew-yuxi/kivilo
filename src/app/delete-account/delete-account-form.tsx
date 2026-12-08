'use client'

import { useActionState } from 'react'

export function DeleteAccountForm({
  action,
}: {
  action: () => Promise<{ error?: string } | void>
}) {
  const [state, formAction, pending] = useActionState(async () => {
    const result = await action()
    return result ?? null
  }, null as { error?: string } | null)

  return (
    <form action={formAction} className="mt-8 space-y-3">
      {state?.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="action-danger-confirm"
      >
        {pending ? 'Submitting...' : 'Request account deletion'}
      </button>
    </form>
  )
}
