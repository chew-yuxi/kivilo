'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createRepairCaseAction } from '@/lib/maintenance-actions'

export type RepairTenancyOption = {
  id: string
  address: string
  tenantName: string
}

const CATEGORIES = [
  { value: 'AIR_CONDITIONING', label: 'Air conditioning' },
  { value: 'PLUMBING', label: 'Plumbing' },
  { value: 'ELECTRICAL', label: 'Electrical' },
  { value: 'APPLIANCE', label: 'Appliance' },
  { value: 'LOCKSMITH', label: 'Locksmith' },
  { value: 'STRUCTURAL', label: 'Structural' },
  { value: 'PEST', label: 'Pest control' },
  { value: 'OTHER', label: 'General repair' },
] as const

const PRIORITIES = [
  { value: 'ROUTINE', label: 'Routine' },
  { value: 'URGENT', label: 'Urgent' },
  { value: 'SAFETY_EMERGENCY', label: 'Safety emergency' },
] as const

type CategoryValue = (typeof CATEGORIES)[number]['value']
type PriorityValue = (typeof PRIORITIES)[number]['value']

export function CreateRepairForm({
  tenancies,
  defaultTenancyId,
}: {
  tenancies: RepairTenancyOption[]
  defaultTenancyId?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [tenancyId, setTenancyId] = useState(
    defaultTenancyId && tenancies.some((item) => item.id === defaultTenancyId)
      ? defaultTenancyId
      : tenancies[0]?.id ?? '',
  )
  const [category, setCategory] = useState<CategoryValue>('AIR_CONDITIONING')
  const [priority, setPriority] = useState<PriorityValue>('ROUTINE')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (tenancies.length === 0) return null

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!tenancyId) {
      setError('Choose a tenancy for this repair.')
      return
    }
    if (!title.trim()) {
      setError('Enter a short title for the repair.')
      return
    }
    if (!description.trim()) {
      setError('Describe what needs to be repaired.')
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await createRepairCaseAction({
        tenancyId,
        category,
        priority,
        title: title.trim(),
        description: description.trim(),
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      setTitle('')
      setDescription('')
      router.push(`/repairs/${result.id}`)
      router.refresh()
    })
  }

  return (
    <div className="mb-6">
      {!open ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="action-primary sm:w-auto"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              className="mr-1.5 h-4 w-4 shrink-0"
            >
              <path
                d="M8 3.25v9.5M3.25 8h9.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
            Log a repair
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">Log a repair</h2>
              <p className="mt-0.5 text-sm text-[#52525b]">
                Record a maintenance issue on an active tenancy so all parties can track visits and cost splits.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="repair-tenancy" className="block text-sm font-medium text-ink">
              Tenancy
            </label>
            <select
              id="repair-tenancy"
              value={tenancyId}
              onChange={(e) => setTenancyId(e.target.value)}
              className="field mt-1 bg-white"
            >
              {tenancies.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.address} ({item.tenantName})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="repair-category" className="block text-sm font-medium text-ink">
                Category
              </label>
              <select
                id="repair-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryValue)}
                className="field mt-1 bg-white"
              >
                {CATEGORIES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="repair-priority" className="block text-sm font-medium text-ink">
                Urgency
              </label>
              <select
                id="repair-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityValue)}
                className="field mt-1 bg-white"
              >
                {PRIORITIES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="repair-title" className="block text-sm font-medium text-ink">
              Issue title
            </label>
            <input
              id="repair-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Master bedroom aircon leaking water"
              className="field mt-1 bg-white"
            />
          </div>

          <div>
            <label htmlFor="repair-description" className="block text-sm font-medium text-ink">
              Description
            </label>
            <textarea
              id="repair-description"
              rows={3}
              required
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened, when it started, and any access details for the contractor."
              className="field mt-1 bg-white"
            />
          </div>

          <div className="action-group">
            <button type="submit" disabled={isPending} className="action-primary sm:w-auto">
              {isPending ? 'Saving...' : 'Create repair'}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setOpen(false)
                setError(null)
              }}
              className="action-secondary"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
