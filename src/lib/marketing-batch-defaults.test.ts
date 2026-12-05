import { describe, expect, it } from 'vitest'
import {
  buildSmartBatchPlan,
  smartBatchActionForRoom,
} from '@/lib/marketing-batch-defaults'

describe('smart batch staging defaults', () => {
  it('routes living areas and bedrooms to the chosen default style', () => {
    expect(smartBatchActionForRoom('Living room', 'MODERN_CONDO')).toEqual({
      action: 'stage',
      style: 'MODERN_CONDO',
      reason: null,
    })
    expect(smartBatchActionForRoom('Master bedroom', 'JAPANDI')).toEqual({
      action: 'stage',
      style: 'JAPANDI',
      reason: null,
    })
    expect(smartBatchActionForRoom('Study', 'LUXURY_GCB')).toEqual({
      action: 'stage',
      style: 'LUXURY_GCB',
      reason: null,
    })
  })

  it('defaults exteriors and balconies to Day-to-Dusk unless decluttering', () => {
    expect(smartBatchActionForRoom('Balcony', 'MODERN_CONDO')).toEqual({
      action: 'stage',
      style: 'DAY_TO_DUSK',
      reason: 'Exterior',
    })
    expect(smartBatchActionForRoom('Front patio courtyard', 'MINIMALIST')).toEqual({
      action: 'stage',
      style: 'DAY_TO_DUSK',
      reason: 'Exterior',
    })
    expect(smartBatchActionForRoom('Exterior', 'DECLUTTER_ONLY')).toEqual({
      action: 'stage',
      style: 'DECLUTTER_ONLY',
      reason: 'Exterior',
    })
  })

  it('skips bathrooms, kitchens, and utility rooms by default', () => {
    expect(smartBatchActionForRoom('Master bathroom', 'MODERN_CONDO')).toEqual({
      action: 'skip',
      style: null,
      reason: 'Best unstaged',
    })
    expect(smartBatchActionForRoom('Kitchen', 'JAPANDI')).toEqual({
      action: 'skip',
      style: null,
      reason: 'Best unstaged',
    })
    expect(smartBatchActionForRoom('Bomb shelter', 'MODERN_CONDO')).toEqual({
      action: 'skip',
      style: null,
      reason: 'Best unstaged',
    })
  })

  it('falls back to staging all rooms when every photo in the batch would otherwise be skipped', () => {
    const plan = buildSmartBatchPlan(
      [
        { id: 'a-1', roomLabel: 'Kitchen' },
        { id: 'a-2', roomLabel: 'Bathroom' },
      ],
      'DECLUTTER_ONLY',
    )
    expect(plan).toEqual({
      'a-1': { action: 'stage', style: 'DECLUTTER_ONLY', reason: null },
      'a-2': { action: 'stage', style: 'DECLUTTER_ONLY', reason: null },
    })
  })
})
