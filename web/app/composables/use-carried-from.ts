import { carriedFrom } from '~/lecturer/place'

// The `from` query a link between Staff review pages keeps, so the review's Back link can still
// return to the lecturer's place. It follows the route, so it stays right when the query changes.
export function useCarriedFrom() {
  const route = useRoute()
  return computed(() => carriedFrom(route.query.from))
}
