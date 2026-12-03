import type { RouteLocationNormalized, Router } from 'vue-router'

// Middleware that checks in the background lets the page change first. Its answer
// can come back before that navigation lands, so it waits for the navigation to
// settle, then acts only if the page it checked is still the one showing (by path, as
// the workspace may add its layout to the query on the way).
export function whenStillOn(router: Router, to: RouteLocationNormalized, check: Promise<string | null>): void {
  const settled = new Promise<void>((resolve) => {
    const stop = router.afterEach(() => {
      stop()
      resolve()
    })
  })
  void Promise.all([check, settled]).then(([destination]) => {
    if (destination && router.currentRoute.value.path === to.path) void router.replace(destination)
  })
}
