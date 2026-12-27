import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { AssistantModule, VerifiedIssue } from '#shared/assistant'
import type { PythonRunner } from '../python/runner'
import { createCourseChecker, type CheckReport } from './course-checks'

// The verified Course issues the Course editor holds (Spec 15). A module has none until it is
// checked, by a scan or by Publish; from then on it is checked again whenever typing pauses on a
// change to it. Nothing is stored: a reload starts empty.

export const recheckPauseMs = 1000

export interface CheckedCourse {
  parts: readonly string[]
  modules: readonly AssistantModule[]
}

interface Checked extends CheckReport {
  // The module and parts as they were checked.
  source: string
  order: number
}

export function useCourseIssues(course: () => CheckedCourse | null, createRunner: () => PythonRunner | Promise<PythonRunner>) {
  const checker = createCourseChecker(createRunner)
  const checked = shallowRef<ReadonlyMap<string, Checked>>(new Map())
  const progress = ref<{ done: number, total: number } | null>(null)
  // Cancels the scan in progress.
  let scanning: AbortController | null = null
  // Ends with the draft it was made for.
  let draft = new AbortController()
  let checks = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const sourceOf = (module: AssistantModule, parts: readonly string[]) => JSON.stringify({ module, parts })

  // Checks one module as it stands now. Null when there is no such module.
  async function check(id: string, signal: AbortSignal, fresh: boolean): Promise<CheckReport | null> {
    const now = course()
    const module = now?.modules.find(candidate => candidate.id === id)
    if (!now || !module) return null
    const source = sourceOf(module, now.parts)
    const order = ++checks
    const copy = JSON.parse(source) as { module: AssistantModule, parts: string[] }
    const report = await checker.checkModule(copy.module, copy.parts, { signal, fresh })
    // A later check of the same module may have finished first.
    if (!signal.aborted && order > (checked.value.get(id)?.order ?? 0)) {
      checked.value = new Map(checked.value).set(id, { ...report, source, order })
    }
    return report
  }

  // Null when cancelled, or when the draft it was checking is gone.
  async function scan(ids: readonly string[]): Promise<CheckReport | null> {
    cancel()
    const job = new AbortController()
    scanning = job
    const signal = AbortSignal.any([job.signal, draft.signal])
    const whole: CheckReport = { issues: [], unchecked: false }
    progress.value = { done: 0, total: ids.length }
    try {
      for (const [index, id] of ids.entries()) {
        const report = await check(id, signal, true)
        if (signal.aborted) return null
        whole.issues.push(...report?.issues ?? [])
        whole.unchecked ||= report?.unchecked ?? false
        progress.value = { done: index + 1, total: ids.length }
      }
      return whole
    }
    catch (error) {
      if (signal.aborted) return null
      throw error
    }
    finally {
      if (scanning === job) {
        scanning = null
        progress.value = null
      }
    }
  }

  function cancel() {
    scanning?.abort()
    scanning = null
    progress.value = null
  }

  function reset() {
    cancel()
    clearTimeout(timer)
    draft.abort()
    draft = new AbortController()
    checked.value = new Map()
  }

  function recheck() {
    const now = course()
    if (!now) return
    for (const module of now.modules) {
      const last = checked.value.get(module.id)
      // A cancelled or discarded check rejects, and leaves nothing to report.
      if (last && last.source !== sourceOf(module, now.parts)) check(module.id, draft.signal, false).catch(() => {})
    }
  }

  watch(() => JSON.stringify(course()), () => {
    clearTimeout(timer)
    timer = setTimeout(recheck, recheckPauseMs)
  })

  // In course order, without the modules since removed.
  const results = computed(() => (course()?.modules ?? []).flatMap(module => checked.value.get(module.id) ?? []))
  const issues = computed<VerifiedIssue[]>(() => results.value.flatMap(result => result.issues))
  const unchecked = computed(() => results.value.some(result => result.unchecked))
  const hasChecked = computed(() => results.value.length > 0)

  if (getCurrentScope()) {
    onScopeDispose(() => {
      reset()
      checker.stop()
    })
  }

  return { issues, unchecked, hasChecked, progress, scan, cancel, reset }
}
