export const dynamic = 'force-dynamic'

/// Read by the native app at launch to learn whether its build has been retired, and
/// whether a newer one is in its store. Public, because the sign-in screen sits behind the
/// same wall, and it says nothing about anyone.
///
/// Each number comes from the environment, so it moves without shipping anything. Unset is
/// 0. `minBuild` retires every build below it behind a wall; `latestBuild` offers anything
/// older an update it can put off. Raise either only once the newer build is live in that
/// store to everyone, or the app sends people to a page with nothing newer on it.
export function GET() {
  return Response.json({
    ios: {
      minBuild: Number(process.env.KIVILO_MIN_BUILD_IOS) || 0,
      latestBuild: Number(process.env.KIVILO_LATEST_BUILD_IOS) || 0,
      storeUrl: 'https://apps.apple.com/app/id6821514302',
    },
    android: {
      minBuild: Number(process.env.KIVILO_MIN_BUILD_ANDROID) || 0,
      latestBuild: Number(process.env.KIVILO_LATEST_BUILD_ANDROID) || 0,
      storeUrl: 'https://play.google.com/store/apps/details?id=one.kivilo.kivilo',
    },
  })
}
