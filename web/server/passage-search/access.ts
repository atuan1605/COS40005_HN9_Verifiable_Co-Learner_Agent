import type { AuthorizedPassageSearch, Passage, PassageAccessScope, PassageSearch } from './types'

export function canReadPassage(passage: Pick<Passage, 'courseId' | 'access'>, scope: PassageAccessScope): boolean {
  return passage.courseId === scope.courseId
    && passage.access?.studentVisible === true
    && typeof passage.access.moduleId === 'string'
    && passage.access.moduleId.length > 0
    && scope.moduleIds.includes(passage.access.moduleId)
}

export function createAuthorizedPassageSearch(store: PassageSearch, allowed: PassageAccessScope): AuthorizedPassageSearch {
  const scope = Object.freeze({ courseId: allowed.courseId, moduleIds: Object.freeze([...allowed.moduleIds]) })
  return {
    async search(query, limit) {
      if (!scope.courseId || !scope.moduleIds.length || !query.trim() || !Number.isSafeInteger(limit) || limit <= 0) return []
      const results = await store.search(scope.courseId, query, limit, scope)
      // An older/custom adapter may ignore the new argument. Never hand its
      // unauthorized results on, even when that leaves no evidence.
      return results.filter(passage => canReadPassage(passage, scope)).slice(0, limit)
    },
  }
}
