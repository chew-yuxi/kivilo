'use client'

import { useSyncExternalStore } from 'react'

export type MobilePlatform = 'ios' | 'android' | 'other'

const subscribeNoop = () => () => {}
const getServerSnapshot = (): MobilePlatform => 'other'

export function detectMobilePlatform(): MobilePlatform {
  if (typeof navigator === 'undefined') return 'other'
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    return 'ios'
  }
  return 'other'
}

export function useMobilePlatform(): MobilePlatform {
  return useSyncExternalStore(subscribeNoop, detectMobilePlatform, getServerSnapshot)
}
