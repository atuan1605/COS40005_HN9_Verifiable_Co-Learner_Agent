import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, toRaw, watch } from 'vue'
import type { AssistantModule, AssistantScan, CourseOutlineEntry, CourseSuggestion, ModuleItem, VerifiedIssue } from '#shared/assistant'
import type { PythonRunner } from '../python/runner'
import { same } from './change-marks'
import { createCourseChecker, type CheckReport } from './course-checks'

// The Course issues the Course editor holds (Spec 15). A module has no verified issue until it is
// checked, by a scan or by Publish; from then on it is checked again whenever typing pauses on a
// change to it. Suggestions are the Assistant's, asked for only by a scan. Nothing is stored: a
// reload starts empty.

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

// Asks the Assistant about one module.
export type Suggest = (request: { outline: CourseOutlineEntry[], module: AssistantModule }, signal: AbortSignal) => Promise<AssistantScan>

export const outlineOf = (modules: readonly AssistantModule[]): CourseOutlineEntry[] =>
  modules.map(({ id, name, summary, keywords }) => ({ id, name, summary, keywords: [...keywords] }))

interface Held extends CourseSuggestion {
  key: number
  // The item as the Assistant read it.
  seen: unknown
  // A block has no id, so it is followed as the object it was, wherever it moves.
  block: object | null
}

export interface ShownSuggestion extends CourseSuggestion {
  key: number
  moduleId: string
  changed: boolean
}

// The item of a module as it stands, or undefined once it is gone.
function itemValue(module: AssistantModule, item: ModuleItem, block: object | null): unknown {
  const content = module.content
  switch (item.kind) {
    case 'details': return { name: module.name, summary: module.summary, keywords: module.keywords }
    case 'block': return content?.materials.find(candidate => toRaw(candidate) === block)
    case 'question': return content?.quiz.find(question => question.id === item.id)
    case 'exercise': return content?.exercises.find(exercise => exercise.id === item.id)
    case 'hint': return content?.hintLadder[item.index]
  }
}

export function useCourseIssues(course: () => CheckedCourse | null, createRunner: () => PythonRunner | Promise<PythonRunner>, suggest?: Suggest) {
  const checker = createCourseChecker(createRunner)
  const checked = shallowRef<ReadonlyMap<string, Checked>>(new Map())
  const progress = ref<{ done: number, total: number } | null>(null)
  // Cancels the scan in progress.
  let scanning: AbortController | null = null
  // Ends with the draft it was made for.
  let draft = new AbortController()
  let checks = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const suggested = shallowRef<ReadonlyMap<string, readonly Held[]>>(new Map())
  // The modules whose last scan got no answer from the Assistant, with what it said.
  const unanswered = shallowRef<ReadonlyMap<string, unknown>>(new Map())
  let keys = 0

  const sourceOf = (module: AssistantModule, parts: readonly string[]) => JSON.stringify({ module, parts })

  // Checks one module as it stands now. Null when there is no such module.
  async function check(id: string, signal: AbortSignal, fresh: boolean, noPython = false): Promise<CheckReport | null> {
    const now = course()
    const module = now?.modules.find(candidate => candidate.id === id)
    if (!now || !module) return null
    const source = sourceOf(module, now.parts)
    const order = ++checks
    const copy = JSON.parse(source) as { module: AssistantModule, parts: string[] }
    const report = await checker.checkModule(copy.module, copy.parts, { signal, fresh, noPython })
    // A later check of the same module may have finished first.
    if (!signal.aborted && order > (checked.value.get(id)?.order ?? 0)) {
      checked.value = new Map(checked.value).set(id, { ...report, source, order })
    }
    return report
  }

  // Asks the Assistant about one module as it stands now. A failure costs the module only its
  // suggestions: those of an earlier scan stay.
  async function ask(id: string, signal: AbortSignal) {
    const now = course()
    const module = now?.modules.find(candidate => candidate.id === id)
    if (!suggest || !now || !module) return
    const sent = JSON.parse(JSON.stringify(module)) as AssistantModule
    const blocks = module.content?.materials.map(block => toRaw(block)) ?? []
    const failed = new Map(unanswered.value)
    failed.delete(id)
    try {
      const { suggestions } = await suggest({ outline: outlineOf(now.modules), module: sent }, signal)
      if (signal.aborted) return
      const held = suggestions.map((suggestion): Held => {
        const block = suggestion.item.kind === 'block' ? blocks[suggestion.item.index] ?? null : null
        const seen = suggestion.item.kind === 'block' ? sent.content?.materials[suggestion.item.index] : itemValue(sent, suggestion.item, null)
        return { ...suggestion, key: ++keys, seen, block }
      })
      suggested.value = new Map(suggested.value).set(id, held)
    }
    catch (error) {
      if (signal.aborted) return
      failed.set(id, error)
    }
    unanswered.value = failed
  }

  function dismiss(key: number) {
    suggested.value = new Map([...suggested.value].map(([id, held]) => [id, held.filter(suggestion => suggestion.key !== key)]))
  }

  // Null when cancelled, or when the draft it was checking is gone. With `suggest`, as the scan
  // buttons do, the Assistant is asked about each module after its fixed checks; Publish never is.
  async function scan(ids: readonly string[], options: { suggest?: boolean } = {}): Promise<CheckReport | null> {
    cancel()
    const job = new AbortController()
    scanning = job
    const signal = AbortSignal.any([job.signal, draft.signal])
    const whole: CheckReport = { issues: [], unchecked: false }
    progress.value = { done: 0, total: ids.length }
    try {
      for (const [index, id] of ids.entries()) {
        const report = await check(id, signal, true, whole.unchecked)
        if (signal.aborted) return null
        if (options.suggest) await ask(id, signal)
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
    suggested.value = new Map()
    unanswered.value = new Map()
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
  const suggestions = computed<ShownSuggestion[]>(() => (course()?.modules ?? []).flatMap(module =>
    (suggested.value.get(module.id) ?? []).flatMap(({ key, item, text, seen, block }) => {
      const now = itemValue(module, item, block)
      return now === undefined ? [] : [{ key, item, text, moduleId: module.id, changed: !same(now, seen) }]
    })))
  // How many modules are without suggestions, and what the first refusal was.
  const missing = computed(() => (course()?.modules ?? []).filter(module => unanswered.value.has(module.id)).length)
  const missingReason = computed(() => (course()?.modules ?? []).map(module => unanswered.value.get(module.id)).find(Boolean))

  if (getCurrentScope()) {
    onScopeDispose(() => {
      reset()
      checker.stop()
    })
  }

  return { issues, unchecked, hasChecked, suggestions, missing, missingReason, progress, scan, cancel, reset, dismiss, checkSolution: checker.checkSolution }
}
