import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  FLOOR_PLAN_MAX_BYTES,
  floorPlanPinsInput,
  floorPlanRegisterInput,
  floorPlanUploadInput,
} from '@/lib/floor-plan-schema'

describe('floor plan schema validation', () => {
  test('accepts valid upload and LiDAR register payloads', () => {
    const valid = floorPlanRegisterInput.parse({
      clientId: '11111111-1111-4111-8111-111111111111',
      label: 'Level 1',
      mimeType: 'image/png',
      byteSize: 204_800,
      source: 'LIDAR',
      areaSqm: 84.5,
      pins: [{ x: 0.42, y: 0.58, label: 'Living room' }],
    })
    expect(valid.source).toBe('LIDAR')
    expect(valid.pins).toHaveLength(1)
  })

  test('rejects unsupported MIME types, oversized files, and out-of-range pin coordinates', () => {
    expect(() =>
      floorPlanUploadInput.parse({
        clientId: '11111111-1111-4111-8111-111111111111',
        label: 'Floor plan',
        mimeType: 'image/svg+xml',
        byteSize: 1024,
      }),
    ).toThrow()

    expect(() =>
      floorPlanUploadInput.parse({
        clientId: '11111111-1111-4111-8111-111111111111',
        label: 'Floor plan',
        mimeType: 'application/pdf',
        byteSize: FLOOR_PLAN_MAX_BYTES + 1,
      }),
    ).toThrow()

    expect(() =>
      floorPlanPinsInput.parse({
        pins: [{ x: 1.2, y: 0.5, label: 'Living room' }],
      }),
    ).toThrow()

    expect(() =>
      floorPlanPinsInput.parse({
        pins: [{ x: -0.1, y: 0.5, label: 'Living room' }],
      }),
    ).toThrow()
  })
})

describe('floor plans and report uploads migration RLS guard', () => {
  test('migration enables RLS and revokes anon/authenticated/PUBLIC privileges on every new table', () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        'prisma/migrations/20261202090000_floor_plans_and_report_uploads/migration.sql',
      ),
      'utf8',
    )
    expect(sql).toContain('ALTER TYPE "SupportingDocumentKind" ADD VALUE \'PRIOR_CONDITION_REPORT\'')
    expect(sql).toContain('ALTER TABLE public."PropertyFloorPlan" ENABLE ROW LEVEL SECURITY;')
    expect(sql).toContain('ALTER TABLE public."FloorPlanPin" ENABLE ROW LEVEL SECURITY;')
    expect(sql).toMatch(
      /REVOKE ALL PRIVILEGES ON public\."PropertyFloorPlan", public\."FloorPlanPin"\s+FROM anon, authenticated, PUBLIC;/,
    )
    // Partial index must not reference the newly added enum literal in the same transaction.
    expect(sql).toContain('WHERE "kind" <> \'SUPPORTING\'')
  })
})
