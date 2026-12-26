import { teacherPausedReason } from '#shared/interview'
import type { FinishedRun, PracticeTestResult, QuizSelection, Quote, RedrawState, RunOutput, SubmissionStage, TurnEvent, TurnRequestEvent, TurnTrace } from '#shared/turn'
import type { EditorSnapshot } from '../drafts/editor-snapshot'

// The workspace's conversation with `POST /turn`: which turn may start, the order their states
// are shown in, what a failure rolls back, and the ids a retry repeats. The page shows `view` and
// supplies what a turn needs from the browser through `hooks`.

export const turnUrl = '/turn'

const refreshQuietMs = 400

export interface TurnView {
  workspace: RedrawState | null
  latestTrace: TurnTrace | null
  workingMode: 'learn' | 'practice'
  // A module, exercise or quiz turn is unconfirmed; other turns wait for it.
  selecting: boolean
  // The Teacher is answering; other turns wait for it.
  sending: boolean
  // The chosen module is not on screen yet (it was not cached), so another change must wait.
  openingModule: boolean
  // select_module turns not confirmed yet. While only these are open, a further module may be chosen.
  moduleSyncing: number
  pendingModuleId: string
  pendingModuleName: string
  // What the current select turn is waiting on, so that control shows a spinner.
  selectingModuleId: string
  selectingExerciseId: string
  answering: QuizSelection | null
  // Today's plan was asked for and did not come, so the card offers a retry.
  dailyPlanFailed: boolean
  suggestionBusy: boolean
  submissionStage: SubmissionStage | null
  streamingTeacher: string
  selectError: string
  sendError: string
  suggestionError: string
}

export function emptyTurnView(): TurnView {
  return {
    workspace: null,
    latestTrace: null,
    workingMode: 'learn',
    selecting: false,
    sending: false,
    openingModule: false,
    moduleSyncing: 0,
    pendingModuleId: '',
    pendingModuleName: '',
    selectingModuleId: '',
    selectingExerciseId: '',
    answering: null,
    dailyPlanFailed: false,
    suggestionBusy: false,
    submissionStage: null,
    streamingTeacher: '',
    selectError: '',
    sendError: '',
    suggestionError: '',
  }
}

export function moduleChangeBlocked(view: TurnView): boolean {
  return view.openingModule || view.sending || (view.selecting && view.moduleSyncing === 0)
}

// The student's own turns, named as the server names them.
export type StudentAction = 'select_module' | 'select_exercise' | 'quiz_answer' | 'message' | 'submission'

export interface TurnHooks {
  // The turn passed its locks and is about to be sent.
  onAction?: (action: StudentAction) => void
  // An activity report that does not redraw the workspace.
  report?: (body: Record<string, unknown>) => void
  // The Co-learner started on the student's work.
  onAnalysing?: () => void
  // The server refused or withheld the Teacher because an Interview is open.
  onTeacherPaused?: () => void
  // Waits for the browser to paint, so a buffered reply is seen being written.
  painted?: () => Promise<void>
  // Waits until a new stage has been seen; a buffered response can hold several.
  stageShown?: () => Promise<void>
}

export type TurnClient = ReturnType<typeof createTurnClient>

export function createTurnClient(view: TurnView, hooks: TurnHooks = {}, send: typeof fetch = (...request) => fetch(...request)) {
  // Bumped by every state shown, so an answer to an older workspace can be dropped.
  let version = 0
  // Module views already fetched, and those on their way.
  const moduleViews = new Map<string, RedrawState>()
  const moduleLoads = new Map<string, Promise<RedrawState>>()
  // A module change unlocks as soon as the new module is on screen; its select_module turn
  // (which saves the resume point) is confirmed in the background. Those turns go to the
  // server one at a time, in the order chosen, so the last module chosen is the one saved.
  // `selecting` stays true while any is unconfirmed, so other turns still wait for them.
  let moduleSyncQueue: Promise<void> = Promise.resolve()
  let selectGeneration = 0
  // The last state the server confirmed, which a failed select rolls back to, rather
  // than to a module the student only passed through on the way.
  let confirmedState: RedrawState | null = null
  // The id of a request whose answer never came, repeated when the student sends the same again.
  const retries = { quiz: retryId(), message: retryId(), submission: retryId() }
  const runReviews: { run: FinishedRun, eventId: string }[] = []
  // Today's plan is asked for once; after a failure only the student's retry asks again.
  let dailyPlanAsked = false
  let refreshTimer: ReturnType<typeof setTimeout> | undefined

  const busy = () => view.selecting || view.sending

  // The server's own words when it refuses a turn during an Interview (409).
  class Refused extends Error {}
  async function refusalIfAny(response: Response) {
    if (response.status !== 409) return
    const body = await response.json().catch(() => null) as { statusMessage?: string } | null
    if (body?.statusMessage !== teacherPausedReason) return
    hooks.onTeacherPaused?.()
    throw new Refused(body.statusMessage)
  }

  // A turn whose work was kept but drew no reply says why beside the work, not only in the chat.
  function noteTeacherPaused(state: RedrawState) {
    if (state.notice !== teacherPausedReason) return
    view.selectError = state.notice
    hooks.onTeacherPaused?.()
  }

  function post(event: TurnRequestEvent, accept: string): Promise<Response> {
    return send(turnUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept },
      body: JSON.stringify(event),
    })
  }

  async function ask(event: TurnRequestEvent): Promise<RedrawState> {
    const response = await post(event, 'application/json')
    await refusalIfAny(response)
    if (!response.ok) throw new Error(`The ${event.event} turn failed with status ${response.status}.`)
    return await response.json() as RedrawState
  }

  // Shows a streamed turn as it arrives. False when no state came back.
  async function stream(event: TurnRequestEvent): Promise<boolean> {
    const response = await post(event, 'application/x-ndjson')
    await refusalIfAny(response)
    if (!response.ok || !response.body) return false

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let sawState = false
    while (true) {
      const { done, value } = await reader.read()
      if (value) buffer += decoder.decode(value, { stream: !done })
      if (done) buffer += decoder.decode()
      const lines = buffer.split('\n')
      buffer = done ? '' : (lines.pop() ?? '')
      const events = lines.filter(line => line.trim().length > 0).map(line => JSON.parse(line) as TurnEvent)
      if (await applyEvents(events)) sawState = true
      if (done) break
    }
    return sawState
  }

  async function applyEvents(events: TurnEvent[]): Promise<boolean> {
    const textCount = events.filter(event => event.type === 'text').length
    // A buffered reply arrives as one chunk. Reveal it a word at a time so the
    // student sees it being written. Live chunks already contain one piece.
    const buffered = textCount > 1 && events.some(event => event.type === 'state')
    let sawState = false
    for (const event of events) {
      if (event.type === 'progress') {
        if (event.stage === 'analysing' && view.submissionStage !== 'analysing') hooks.onAnalysing?.()
        view.submissionStage = event.stage
        // A buffered response can put both stages and the reply in one read.
        if (event.stage !== 'answering') await hooks.stageShown?.()
      }
      if (event.type === 'text') {
        view.submissionStage = null
        view.streamingTeacher += event.delta
        if (buffered) await hooks.painted?.()
      }
      if (event.type === 'state') {
        view.submissionStage = null
        show(event.state)
        noteTeacherPaused(event.state)
        view.streamingTeacher = ''
        sawState = true
      }
    }
    return sawState
  }

  function rememberModule(state: RedrawState) {
    // A remembered view never keeps a study suggestion: the server decides what to show.
    moduleViews.set(state.workingArea.moduleId, { ...state, studySuggestion: null })
  }

  // Every state the page shows comes through here, so this is the one place that
  // fills in weak-spot cards a server from before the Weak spots layout did not send.
  function show(incoming: RedrawState) {
    let state = Array.isArray(incoming.weakSpotCards) ? incoming : { ...incoming, weakSpotCards: [] }
    // An answer worked out before the plan was stored does not take the plan away.
    if (state.dailyPlan?.status === 'missing' && view.workspace?.dailyPlan?.status === 'ready') state = withShownPlan(state)
    const shown = view.workspace?.workingArea
    const sameModule = shown?.moduleId === state.workingArea.moduleId
    if (!sameModule) retries.quiz.settle()
    if (!sameModule || shown?.exercise.id !== state.workingArea.exercise.id) retries.submission.settle()
    version += 1
    if (state.workingArea.mode === 'learn') view.workingMode = 'learn'
    if (state.trace) view.latestTrace = state.trace
    view.workspace = state
    rememberModule(state)
    // The server's page render leaves the asking to the browser.
    if (state.dailyPlan?.status === 'missing' && !dailyPlanAsked && !import.meta.server) void askDailyPlan()
  }

  // The plan is the same in every module, so a remembered view takes the one on screen.
  function withShownPlan(state: RedrawState): RedrawState {
    return { ...state, dailyPlan: view.workspace?.dailyPlan ?? state.dailyPlan }
  }

  // Runs beside the student's own turns: it holds no lock, and only the plan is taken from the
  // answer, so it never overwrites what the student did meanwhile.
  async function askDailyPlan() {
    dailyPlanAsked = true
    view.dailyPlanFailed = false
    try {
      const { dailyPlan } = await ask({ event: 'daily_plan' })
      if (!dailyPlan || dailyPlan.status === 'missing') view.dailyPlanFailed = true
      else {
        dailyPlanAsked = false
        // A turn answered meanwhile may already hold the plan, with more of it done.
        if (view.workspace && view.workspace.dailyPlan?.status !== 'ready') view.workspace = { ...view.workspace, dailyPlan }
      }
    }
    catch {
      view.dailyPlanFailed = true
    }
  }

  function prefetchModule(moduleId: string): Promise<RedrawState> | null {
    if (moduleViews.has(moduleId)) return null
    const existing = moduleLoads.get(moduleId)
    if (existing) return existing
    const chosen = view.workspace?.courseRoadmap.find(module => module.id === moduleId)
    if (!chosen || chosen.current || chosen.state === 'closed') return null
    const pending = ask({ event: 'preview_module', moduleId }).then((state) => {
      if (state.workingArea.moduleId === moduleId) moduleViews.set(moduleId, state)
      return state
    }).finally(() => {
      moduleLoads.delete(moduleId)
    })
    moduleLoads.set(moduleId, pending)
    return pending
  }

  // Fetches the open modules one after another, so choosing one shows it at once.
  function warmModules() {
    const next = view.workspace?.courseRoadmap.find(module =>
      module.state !== 'closed' && !module.current && !moduleViews.has(module.id) && !moduleLoads.has(module.id))
    if (next) prefetchModule(next.id)?.then(warmModules).catch(() => {})
  }

  async function selectModule(moduleId: string) {
    const current = view.workspace
    if (!current || moduleChangeBlocked(view)) return
    const chosen = current.courseRoadmap.find(module => module.id === moduleId)
    if (!chosen || chosen.current || chosen.state === 'closed') return

    hooks.onAction?.('select_module')
    if (view.moduleSyncing === 0) confirmedState = current
    const modeBeforeSelect = view.workingMode
    const generation = ++selectGeneration
    rememberModule(current)
    view.selectError = ''

    function finishOpening() {
      view.openingModule = false
      view.selectingModuleId = ''
      view.pendingModuleId = ''
      view.pendingModuleName = ''
    }

    const cached = moduleViews.get(moduleId)
    if (cached) {
      finishOpening()
      show(withShownPlan(withCurrentModule(cached, moduleId)))
    }
    else {
      view.openingModule = true
      view.selectingModuleId = moduleId
      view.pendingModuleId = moduleId
      view.pendingModuleName = chosen.name
      view.workspace = withCurrentModule(current, moduleId)
      moduleLoads.get(moduleId)?.then((state) => {
        if (generation !== selectGeneration || view.pendingModuleId !== moduleId) return
        if (state.workingArea.moduleId !== moduleId) return
        finishOpening()
        show(withShownPlan(withCurrentModule(state, moduleId)))
      }).catch(() => {})
    }

    view.moduleSyncing += 1
    view.selecting = true
    const turn = moduleSyncQueue.then(async () => {
      // A later choice made before this one was sent replaces it: only the latest is saved.
      if (generation !== selectGeneration) return
      try {
        const state = await ask({ event: 'select_module', moduleId })
        confirmedState = state
        hooks.report?.({ event: 'module_opened', moduleId })
        if (generation === selectGeneration) show(state)
      }
      catch {
        // A failure the student has already moved on from is left to the later choice.
        if (generation !== selectGeneration) return
        finishOpening()
        view.workingMode = modeBeforeSelect
        show(withShownPlan(confirmedState ?? current))
        view.selectError = 'That module could not be opened.'
      }
    })
    moduleSyncQueue = turn
    try {
      await turn
    }
    finally {
      view.moduleSyncing -= 1
      if (view.moduleSyncing === 0) view.selecting = false
      if (generation === selectGeneration) finishOpening()
      reviewRuns()
    }
  }

  // Runs one turn under the lock that module, exercise, quiz and plan turns share.
  async function selectTurn(turn: () => Promise<void>, failed: (refusal: string | null) => void) {
    view.selecting = true
    view.selectError = ''
    try {
      await turn()
    }
    catch (error) {
      failed(error instanceof Refused ? error.message : null)
    }
    finally {
      view.selecting = false
      view.selectingExerciseId = ''
      view.answering = null
      reviewRuns()
    }
  }

  async function selectExercise(exerciseId: string) {
    if (!view.workspace || busy() || view.workspace.workingArea.exercise.id === exerciseId) return
    hooks.onAction?.('select_exercise')
    view.selectingExerciseId = exerciseId
    await selectTurn(async () => show(await ask({ event: 'select_exercise', exerciseId })), () => {
      view.selectError = 'That exercise could not be opened.'
    })
  }

  async function answerQuiz(answer: QuizSelection) {
    // A quiz turn replaces the whole workspace, so it holds the same lock as a
    // module or exercise select: a stale answer must not land on a newer view.
    if (!view.workspace || busy()) return
    const { moduleId, quiz } = view.workspace.workingArea
    // A question answered right is locked; one answered only wrongly may be retried.
    const question = quiz.find(item => item.id === answer.questionId)
    if (!question || (answer.practice ? !question.canPractise : question.result !== null)) return
    const attempt = answer.practice
      ? { practiceEventId: retries.quiz.idFor([moduleId, answer.questionId, answer.choice]) }
      : { firstAnswer: true as const }

    hooks.onAction?.('quiz_answer')
    view.answering = answer
    await selectTurn(async () => {
      try {
        const shown = await stream({ event: 'quiz_answer', moduleId, questionId: answer.questionId, choice: answer.choice, ...attempt })
        if (!shown) throw new Error('The Quiz turn returned no state.')
        if (answer.practice) retries.quiz.settle()
      }
      finally {
        view.submissionStage = null
        view.streamingTeacher = ''
      }
    }, () => {
      view.selectError = answer.practice ? 'That answer could not be marked. Choose it again to retry.' : 'That answer could not be marked.'
    })
  }

  // Asks for the workspace again once the student's reports have settled, so the study
  // suggestion follows the new log.
  function refreshSoon() {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => void refresh(), refreshQuietMs)
  }

  // The workspace open redraw: it introduces the module only while its conversation is empty,
  // and otherwise only redraws. A redraw that arrives after the student has acted again is dropped.
  async function refresh() {
    if (!view.workspace) return
    if (busy()) {
      refreshSoon()
      return
    }
    const asked = version
    try {
      const state = await ask({ event: 'open' })
      if (asked !== version || busy()) return
      if (state.workingArea.moduleId !== view.workspace?.workingArea.moduleId) return
      show(state)
    }
    catch {
      // The suggestion is advice: a missed redraw leaves the workspace as it was.
    }
  }

  // Dismisses the study suggestion on screen. A dismissal that is not saved leaves it up and
  // answers false.
  async function dismissSuggestion(): Promise<boolean> {
    const suggestion = view.workspace?.studySuggestion
    if (!suggestion || view.suggestionBusy) return false
    view.suggestionBusy = true
    view.suggestionError = ''
    try {
      show(await ask({ event: 'dismiss_study_suggestion', key: suggestion.key }))
      return true
    }
    catch {
      view.suggestionError = 'That could not be saved. Try again.'
      return false
    }
    finally {
      view.suggestionBusy = false
    }
  }

  // After three quiet minutes in Practice mode the Teacher may check in. The server
  // allows one check-in per quiet period, so asking again is harmless.
  async function checkIn() {
    if (busy()) return
    view.sending = true
    try {
      await stream({ event: 'idle' })
    }
    catch {
      // A missed check-in is not worth an error: the student is simply left to work.
    }
    finally {
      view.sending = false
      view.streamingTeacher = ''
      reviewRuns()
    }
  }

  // A turn the Teacher answers in words. False when it failed.
  async function askTeacher(event: TurnRequestEvent, failure: string, stage: SubmissionStage | null = null): Promise<boolean> {
    view.sending = true
    view.sendError = ''
    if (view.selectError === teacherPausedReason) view.selectError = ''
    view.streamingTeacher = ''
    view.submissionStage = stage
    let shown = false
    try {
      shown = await stream(event)
    }
    catch (error) {
      view.streamingTeacher = ''
      if (error instanceof Refused) failure = error.message
    }
    if (!shown) view.sendError = failure
    view.sending = false
    view.submissionStage = null
    return shown
  }

  // `work` is read once the message may be sent: the student's draft and their last run.
  async function sendMessage(text: string, quote: Quote | null, work: () => { draft: string | null, run: RunOutput | null }): Promise<boolean> {
    if (!view.workspace || busy()) return false
    const { moduleId, exercise } = view.workspace.workingArea
    hooks.onAction?.('message')
    const shown = await askTeacher({
      event: 'message',
      clientMessageId: retries.message.idFor([moduleId, exercise.id, text, quote]),
      moduleId,
      exerciseId: exercise.id,
      text,
      ...(quote ? { quote } : {}),
      ...work(),
    }, 'That message could not be sent.')
    if (shown) retries.message.settle()
    reviewRuns()
    return shown
  }

  async function submitCode(submission: { code: string, results: PracticeTestResult[] }) {
    if (!view.workspace || busy()) return
    const { moduleId, exercise } = view.workspace.workingArea
    hooks.onAction?.('submission')
    const shown = await askTeacher({
      event: 'submission',
      attemptId: retries.submission.idFor([moduleId, exercise.id, submission.code]),
      moduleId,
      exerciseId: exercise.id,
      code: submission.code,
      results: submission.results,
    }, 'That submission could not be sent. Press Submit again to retry.', 'testing')
    if (shown) retries.submission.settle()
    reviewRuns()
  }

  // A Run that went wrong is reviewed by the Teacher once no other turn is open; any other Run,
  // and one whose exercise is no longer on screen, is only reported.
  function runFinished(run: FinishedRun) {
    const eventId = crypto.randomUUID()
    if (run.outcome !== 'error' && run.outcome !== 'failed') {
      hooks.report?.(runActivity(run, eventId))
      return
    }
    runReviews.push({ run, eventId })
    reviewRuns()
  }

  function reviewRuns() {
    while (!busy()) {
      const pending = runReviews.shift()
      if (!pending) return
      const { run, eventId } = pending
      const activity = runActivity(run, eventId)
      const area = view.workspace?.workingArea
      if (area?.moduleId === run.moduleId && area.exercise.id === run.exerciseId) {
        void askTeacher({ ...activity, errorType: run.errorType, errorMessage: run.errorMessage }, 'The Teacher agent could not review that Run.')
          .then((shown) => {
            if (!shown) hooks.report?.(activity)
            reviewRuns()
          })
        return
      }
      hooks.report?.(activity)
    }
  }

  // Sent only after the editor's own pause and throttle rules (ADR 0022). It carries
  // the hash and the live draft for the Co-learner's in-memory analysis; the server
  // keeps only the hash, and a refused snapshot changes nothing in the workspace.
  async function sendSnapshot(snapshot: EditorSnapshot, code: string) {
    try {
      await ask({ event: 'editor_snapshot', ...snapshot, code })
    }
    catch {
      // An observation is never worth an error in front of the student.
    }
  }

  return {
    show, prefetchModule, warmModules, selectModule, selectExercise, answerQuiz, askDailyPlan,
    refreshSoon, dismissSuggestion, checkIn, sendMessage, submitCode, runFinished, sendSnapshot,
  }
}

function runActivity(run: FinishedRun, eventId: string) {
  return {
    event: 'run_finished' as const,
    moduleId: run.moduleId,
    exerciseId: run.exerciseId,
    outcome: run.outcome,
    errorType: run.outcome === 'error' ? run.errorType : null,
    eventId,
  }
}

function withCurrentModule(state: RedrawState, moduleId: string): RedrawState {
  return {
    ...state,
    courseRoadmap: state.courseRoadmap.map(module => (
      module.current === (module.id === moduleId)
        ? module
        : { ...module, current: module.id === moduleId }
    )),
  }
}

// One id for the same request until it is settled, so the server stores a retry once.
function retryId() {
  let pending: { key: string, id: string } | null = null
  return {
    idFor(request: readonly unknown[]): string {
      const key = JSON.stringify(request)
      if (pending?.key !== key) pending = { key, id: crypto.randomUUID() }
      return pending.id
    },
    settle() {
      pending = null
    },
  }
}
