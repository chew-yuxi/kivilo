export type FloorPlanErrorCode =
  | 'floor_plan_missing'
  | 'invalid_floor_plan'
  | 'floor_plan_conflict'

export class FloorPlanError extends Error {
  constructor(readonly code: FloorPlanErrorCode, message: string) {
    super(message)
    this.name = 'FloorPlanError'
  }
}
