import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

describe('GET /api/v1/app-config', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('retires and offers nothing until a build is set', async () => {
    vi.stubEnv('KIVILO_MIN_BUILD_IOS', undefined)
    vi.stubEnv('KIVILO_MIN_BUILD_ANDROID', undefined)
    vi.stubEnv('KIVILO_LATEST_BUILD_IOS', undefined)
    vi.stubEnv('KIVILO_LATEST_BUILD_ANDROID', undefined)
    const body = await GET().json()
    expect(body.ios.minBuild).toBe(0)
    expect(body.android.minBuild).toBe(0)
    expect(body.ios.latestBuild).toBe(0)
    expect(body.android.latestBuild).toBe(0)
  })

  /// Apple review lags Play, so one platform's builds must move without the other's.
  it('serves each platform its own builds and store', async () => {
    vi.stubEnv('KIVILO_MIN_BUILD_IOS', '22')
    vi.stubEnv('KIVILO_MIN_BUILD_ANDROID', '24')
    vi.stubEnv('KIVILO_LATEST_BUILD_IOS', '34')
    vi.stubEnv('KIVILO_LATEST_BUILD_ANDROID', '35')
    const body = await GET().json()
    expect(body.ios).toEqual({
      minBuild: 22,
      latestBuild: 34,
      storeUrl: 'https://apps.apple.com/app/id6821514302',
    })
    expect(body.android).toEqual({
      minBuild: 24,
      latestBuild: 35,
      storeUrl: 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo',
    })
  })

  /// The app fails open on 0, so a typo in a variable must not retire or prompt everyone.
  it('treats a build that is not a number as none', async () => {
    vi.stubEnv('KIVILO_MIN_BUILD_IOS', 'twenty-two')
    vi.stubEnv('KIVILO_LATEST_BUILD_IOS', 'thirty-four')
    const body = await GET().json()
    expect(body.ios.minBuild).toBe(0)
    expect(body.ios.latestBuild).toBe(0)
  })
})
