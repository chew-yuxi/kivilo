import { describe, expect, it, vi, beforeEach } from 'vitest'

const { copyCapture, removeCaptures } = vi.hoisted(() => ({
  copyCapture: vi.fn<(from: string, to: string) => Promise<string>>(async (_from, to) => to),
  removeCaptures: vi.fn<(paths: string[]) => Promise<void>>(async () => {}),
}))

vi.mock('@/lib/storage', () => ({ copyCapture, removeCaptures }))

import { buildAsIsCopyPlan, copyAsIsMedia, type AsIsSource } from './as-is-check-in'

const sampleSource: AsIsSource = {
  id: 'checkout-1',
  conductedAt: new Date('2026-11-20T04:00:00Z'),
  createdAt: new Date('2026-11-20T04:00:00Z'),
  tenancy: { propertyId: 'prop-1' },
  rooms: [
    {
      id: 'old-room-1',
      name: 'Kitchen',
      order: 0,
      captures: [
        {
          id: 'old-cap-1',
          storagePath: 'old-room-1/abc.jpg',
          posterPath: 'old-room-1/old-cap-1.poster.webp',
          mimeType: 'image/jpeg',
          sizeBytes: 12000,
          note: 'Worktop scratch',
          annotations: { width: 1000, height: 800, marks: [] },
        },
        {
          id: 'old-cap-2',
          storagePath: 'old-room-1/def.png',
          posterPath: null,
          mimeType: 'image/png',
          sizeBytes: 8000,
          note: null,
          annotations: null,
        },
      ],
      items: [
        {
          id: 'old-item-1',
          name: 'Worktop',
          category: 'SURFACE',
          condition: 'FAIR',
          quantity: 1,
          notes: 'Minor scratch',
          identifier: 'Quartz-4001',
          meterReading: null,
          propertyAssetId: 'asset-active',
          propertyAsset: { active: true },
          evidence: [{ captureId: 'old-cap-1' }, { captureId: 'unstamped-cap' }],
        },
        {
          id: 'old-item-2',
          name: 'Old Fridge',
          category: 'APPLIANCE',
          condition: 'GOOD',
          quantity: 1,
          notes: null,
          identifier: null,
          meterReading: null,
          propertyAssetId: 'asset-retired',
          propertyAsset: { active: false },
          evidence: [],
        },
      ],
    },
  ],
}

describe('as-is check-in copy plan and storage isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('generates isolated flat room paths, remaps evidence, and drops retired asset links', () => {
    const plan = buildAsIsCopyPlan(sampleSource)
    expect(plan.sourceId).toBe('checkout-1')
    expect(plan.rooms).toHaveLength(1)

    const room = plan.rooms[0]
    expect(room.id).not.toBe('old-room-1')
    expect(room.captures).toHaveLength(2)

    const [cap1, cap2] = room.captures
    expect(cap1.storagePath).toBe(`${room.id}/${cap1.id}.jpg`)
    expect(cap1.posterPath).toBe(`${room.id}/${cap1.id}.poster.webp`)
    expect(cap2.storagePath).toBe(`${room.id}/${cap2.id}.png`)
    expect(cap2.posterPath).toBeNull()

    // Flat under room folder (no nested sub-folders)
    for (const copy of plan.storageCopies) {
      expect(copy.toPath.split('/')).toHaveLength(2)
      expect(copy.toPath).not.toBe(copy.fromPath)
    }

    // Active asset kept, retired asset dropped
    expect(room.items[0].propertyAssetId).toBe('asset-active')
    expect(room.items[1].propertyAssetId).toBeNull()

    // Evidence remapped only for copied captures (unstamped ignored)
    expect(room.itemEvidence).toEqual([{ itemId: room.items[0].id, captureId: cap1.id }])
  })

  it('copies all photos and posters, and cleans up already-copied files on failure', async () => {
    const plan = buildAsIsCopyPlan(sampleSource)
    const paths = await copyAsIsMedia(plan)
    expect(paths).toHaveLength(3) // 2 originals + 1 poster
    expect(copyCapture).toHaveBeenCalledTimes(3)
    expect(removeCaptures).not.toHaveBeenCalled()

    vi.clearAllMocks()
    copyCapture
      .mockResolvedValueOnce('copied-1')
      .mockRejectedValueOnce(new Error('storage failure'))
      .mockResolvedValueOnce('copied-3')

    await expect(copyAsIsMedia(plan)).rejects.toThrow('storage failure')
    expect(removeCaptures).toHaveBeenCalledTimes(1)
    expect(removeCaptures.mock.calls[0][0]).toHaveLength(2)
  })
})
