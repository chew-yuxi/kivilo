import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({
  currentStakeholder: vi.fn().mockResolvedValue({ id: 'agent-1', name: 'Agent' }),
}))

const updateItemMock = vi.fn().mockResolvedValue(undefined)
const setItemsConditionMock = vi.fn().mockResolvedValue(undefined)

vi.mock('@/lib/actions', () => ({
  updateItem: (...args: unknown[]) => updateItemMock(...args),
  deleteItem: vi.fn().mockResolvedValue(undefined),
  setItemsCondition: (...args: unknown[]) => setItemsConditionMock(...args),
}))

import { PATCH } from './route'
import { POST as setCondition } from '../../rooms/[roomId]/items/condition/route'

describe('item mutation API routes accept every schema category and condition', () => {
  it('accepts category OTHER and conditions WORN and MISSING when updating an item', async () => {
    const request = new Request('http://localhost/api/v1/inspections/insp-1/items/item-1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Letterbox key',
        category: 'OTHER',
        condition: 'WORN',
        quantity: 1,
        notes: null,
        identifier: null,
        meterReading: null,
      }),
    })
    const response = await PATCH(request, {
      params: Promise.resolve({ id: 'insp-1', itemId: 'item-1' }),
    })
    expect(response.status).toBe(200)
    expect(updateItemMock).toHaveBeenCalledWith('item-1', 'insp-1', {
      name: 'Letterbox key',
      category: 'OTHER',
      condition: 'WORN',
      quantity: 1,
      notes: null,
      identifier: null,
      meterReading: null,
    })

    const missingReq = new Request('http://localhost/api/v1/inspections/insp-1/items/item-1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ condition: 'MISSING' }),
    })
    const missingRes = await PATCH(missingReq, {
      params: Promise.resolve({ id: 'insp-1', itemId: 'item-1' }),
    })
    expect(missingRes.status).toBe(200)
  })

  it('accepts WORN and MISSING in bulk room condition updates', async () => {
    for (const condition of ['WORN', 'MISSING'] as const) {
      const request = new Request('http://localhost/api/v1/inspections/insp-1/rooms/room-1/items/condition', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itemIds: ['item-1'], condition }),
      })
      const response = await setCondition(request, {
        params: Promise.resolve({ id: 'insp-1', roomId: 'room-1' }),
      })
      expect(response.status).toBe(200)
      expect(setItemsConditionMock).toHaveBeenCalledWith('room-1', 'insp-1', ['item-1'], condition)
    }
  })
})
