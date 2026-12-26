import { readSysEvalRoute, sysEvalQuery } from '~/sys-eval/route'
import type { SysEvalRoute } from '~/sys-eval/route'

// The page's place, read from the address, and the ways to move it.
export function useSysEvalRoute() {
  const route = useRoute()
  const router = useRouter()
  const place = computed(() => readSysEvalRoute(route.query))

  function go(next: Partial<SysEvalRoute>, options: { replace?: boolean } = {}) {
    const location = { query: sysEvalQuery({ section: place.value.section, ...next }) }
    void (options.replace ? router.replace(location) : router.push(location))
  }

  return { place, go }
}
