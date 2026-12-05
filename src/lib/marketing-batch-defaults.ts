import type { MarketingStagingStyle } from '@/generated/prisma'

export type SmartBatchRoomAction = {
  action: 'stage' | 'skip'
  style: MarketingStagingStyle | null
  reason: string | null
}

const EXTERIOR_ROOM_RE = /\b(balcony|exterior|terrace|patio|facade|pool|garden|courtyard)\b/
const SKIP_ROOM_RE =
  /\b(bathroom|toilet|washroom|kitchen|yard|bomb shelter|storeroom|store|utility|foyer|hallway|corridor)\b/

/// Suggests whether a marketing photo should be virtually staged, day-to-dusked,
/// or skipped by default when staging a multi-room shoot.
export function smartBatchActionForRoom(
  roomLabel: string,
  defaultStyle: MarketingStagingStyle,
): SmartBatchRoomAction {
  const normalized = roomLabel.trim().toLowerCase()
  if (EXTERIOR_ROOM_RE.test(normalized)) {
    return {
      action: 'stage',
      style: defaultStyle === 'DECLUTTER_ONLY' ? 'DECLUTTER_ONLY' : 'DAY_TO_DUSK',
      reason: 'Exterior',
    }
  }
  if (SKIP_ROOM_RE.test(normalized)) {
    return {
      action: 'skip',
      style: null,
      reason: 'Best unstaged',
    }
  }
  return {
    action: 'stage',
    style: defaultStyle,
    reason: null,
  }
}

/// Builds per-photo default actions for a batch, falling back to staging all
/// photos in defaultStyle if every room in the batch was classified as skip.
export function buildSmartBatchPlan(
  rooms: Array<{ id: string; roomLabel: string }>,
  defaultStyle: MarketingStagingStyle,
): Record<string, SmartBatchRoomAction> {
  const plan: Record<string, SmartBatchRoomAction> = {}
  let stageCount = 0
  for (const room of rooms) {
    const decision = smartBatchActionForRoom(room.roomLabel, defaultStyle)
    plan[room.id] = decision
    if (decision.action === 'stage') stageCount += 1
  }
  if (rooms.length > 0 && stageCount === 0) {
    for (const room of rooms) {
      plan[room.id] = { action: 'stage', style: defaultStyle, reason: null }
    }
  }
  return plan
}
