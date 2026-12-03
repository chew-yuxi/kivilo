'use client'

export function OfflineRetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="action-primary mt-6"
    >
      Try again
    </button>
  )
}
