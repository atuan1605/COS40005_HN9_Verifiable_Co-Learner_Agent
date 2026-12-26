<script setup lang="ts">
import ColorModeToggle from '~/components/ColorModeToggle.vue'
import ConversationPanel from '~/components/workspace/ConversationPanel.vue'
import CourseRoadmap from '~/components/workspace/CourseRoadmap.vue'
import WeakSpotsBoard from '~/components/workspace/WeakSpotsBoard.vue'
import MindmapNotes, { type NoteDraft } from '~/components/workspace/MindmapNotes.vue'
import { shrinkImage } from '~/utils/shrink-image'
import MindmapCanvas from '~/components/workspace/MindmapCanvas.vue'
import WorkingArea from '~/components/workspace/WorkingArea.vue'
import StudySuggestionToast from '~/components/workspace/StudySuggestionToast.vue'
import SyllabusPanel from '~/components/workspace/SyllabusPanel.vue'
import ExtraMaterialsPanel from '~/components/workspace/ExtraMaterialsPanel.vue'
import InterviewPanel from '~/components/workspace/InterviewPanel.vue'
import CampusStep from '~/components/workspace/CampusStep.vue'
import WorkspaceLoading from '~/components/workspace/WorkspaceLoading.vue'
import BusySpinner from '~/components/BusySpinner.vue'
import type { Campus } from '#shared/campus'
import type { StudentInterviewView } from '#shared/interview'
import type { DailyPlanStepView, DailyPlanView, FinishedRun, StudySuggestionView, Quote, RedrawState, RunOutput, TurnRequestEvent } from '#shared/turn'
import { sessionStudentId, studentIdFromAuth } from '#shared/student-id'
import { createDraftStore } from '~/drafts/store'
import type { EditorSnapshot } from '~/drafts/editor-snapshot'
import { type Arrangement, type Point } from '~/mindmap/arrangement'
import { recordStudentActivity } from '~/activity/record'
import { clampStudyPanelWidth, initialStudyPanelWidths, resolveWorkspaceLayout, studyPanelBounds, type StudyPanel, workspaceLayoutCookie, workspaceLayoutCookieOptions, workspaceLayoutFrom, workspaceLayouts, type WorkspaceLayoutId } from '~/workspace/layout'
import { type PhonePanelEvent, phoneMediaQuery, phonePanelAfter } from '~/workspace/phone-panel'
import { askButtonPlace, type Box, type SelectionEdges } from '~/workspace/ask-button'
import { tabAfterKey } from '~/workspace/panel-tabs'
import { createInterviewClient, emptyInterviewState, interviewUrl, pausedReason, teacherPaused } from '~/workspace/interview'
import { createTurnClient, emptyTurnView, moduleChangeBlocked as moduleChangeBlockedIn, type StudentAction } from '~/turn/turn-client'

definePageMeta({
  middleware: ['signed-in', 'staff-landing', 'workspace-layout'],
})

const menuOpen = ref(false)

// The quick Sign out in the header and the phone menu; the profile page keeps its own.
const endSession = useSignOut()
const signingOut = ref(false)

async function signOut() {
  signingOut.value = true
  try {
    await endSession()
  }
  finally {
    signingOut.value = false
  }
}

const route = useRoute()
const rememberedLayout = useCookie<string | null>(workspaceLayoutCookie, workspaceLayoutCookieOptions)
const layout = computed(() => resolveWorkspaceLayout(route.query.layout, rememberedLayout.value))

function layoutTarget(id: WorkspaceLayoutId) {
  return { path: '/', query: { ...route.query, layout: id } }
}

watchEffect(() => {
  const requested = workspaceLayoutFrom(route.query.layout)
  if (requested) rememberedLayout.value = requested
})

watch(layout, (value, previous) => {
  if (previous && value !== previous) void reportActivity({ event: 'layout_switched', layout: value })
})

// Lazy, so opening the workspace from another page shows its frame at once and
// fills it when /turn answers; the server still renders it with the state.
const { data, error } = useFetch<RedrawState>('/turn', {
  method: 'POST',
  body: { event: 'open' } satisfies TurnRequestEvent,
  lazy: true,
})

// A report of the student's activity that does not redraw the workspace. Afterwards the
// page asks for the workspace again, so the study suggestion follows the new log.
function reportActivity(body: Record<string, unknown>): Promise<void> {
  return recordStudentActivity(body).then(() => {
    if (import.meta.client) turns.refreshSoon()
  })
}

// The page shows what the turn client keeps here and never writes a turn's result itself.
const view = reactive(emptyTurnView())
const {
  workspace, latestTrace, workingMode, selecting, sending, openingModule, pendingModuleId, pendingModuleName,
  selectingModuleId, selectingExerciseId, answering, dailyPlanFailed, suggestionBusy, submissionStage, streamingTeacher,
  selectError, sendError, suggestionError,
} = toRefs(view)
const moduleChangeBlocked = computed(() => moduleChangeBlockedIn(view))
const toast = useToast()
const turns = createTurnClient(view, {
  // The Interview began elsewhere: reading it pauses the Conversation here too.
  onTeacherPaused: () => void interviews.read(),
  onAction: onStudentAction,
  report: body => void reportActivity(body),
  onAnalysing: () => toast.add({ title: 'The co-learner agent is working...', duration: 3000 }),
  painted: nextPaint,
  async stageShown() {
    if (document.visibilityState !== 'visible') return
    await Promise.race([nextPaint().then(nextPaint), new Promise(resolve => setTimeout(resolve, 50))])
  },
})

// What the page does around the student's own turns: the practice clock and the phone panels.
function onStudentAction(action: StudentAction) {
  if (action !== 'quiz_answer') markPracticeActivity()
  if (action === 'quiz_answer') applyPhonePanel('quiz-answered')
  if (action === 'submission') applyPhonePanel('submission-sent')
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

function chooseMode(mode: 'learn' | 'practice') {
  if (mode === workingMode.value) return
  workingMode.value = mode
  void reportActivity({ event: 'mode_switched', mode })
}

const practiceQuietMs = 3 * 60 * 1000
let quietTimer: ReturnType<typeof setTimeout> | undefined
let practiceQuiet = false
let practiceRunning = false
let quietPlace: { moduleId: string, exerciseId: string } | null = null

function clearQuietTimer() {
  if (quietTimer === undefined) return
  clearTimeout(quietTimer)
  quietTimer = undefined
}

function practicePlace(): { moduleId: string, exerciseId: string } | null {
  const area = workspace.value?.workingArea
  if (!area || workingMode.value !== 'practice') return null
  return { moduleId: area.moduleId, exerciseId: area.exercise.id }
}

function recordReturn() {
  if (!practiceQuiet || !quietPlace) return
  practiceQuiet = false
  const place = quietPlace
  quietPlace = null
  void reportActivity({ event: 'returned', moduleId: place.moduleId, exerciseId: place.exerciseId })
}

function armQuietTimer() {
  clearQuietTimer()
  if (practiceRunning) return
  quietTimer = setTimeout(() => {
    quietTimer = undefined
    const place = practicePlace()
    if (!place) return
    practiceQuiet = true
    quietPlace = place
    void reportActivity({ event: 'went_idle', moduleId: place.moduleId, exerciseId: place.exerciseId })
    if (!teacherPause.value) void turns.checkIn()
  }, practiceQuietMs)
}

function markPracticeActivity() {
  if (!import.meta.client) return
  if (!practicePlace()) return
  recordReturn()
  armQuietTimer()
}

function onPracticeRunning(running: boolean) {
  practiceRunning = running
  if (running) clearQuietTimer()
  else markPracticeActivity()
}

function leavePractice() {
  recordReturn()
  practiceRunning = false
  clearQuietTimer()
}

watch(workingMode, (mode, previous) => {
  if (!import.meta.client) return
  if (mode === 'practice') markPracticeActivity()
  else if (previous === 'practice') leavePractice()
})

onBeforeUnmount(() => {
  clearQuietTimer()
})
const studentId = ref('')
// A course page (the Syllabus, the Extra Materials or the Interview) takes the middle column until a module
// is chosen; it is only a view, so no turn is sent.
const coursePage = ref<'syllabus' | 'extras' | 'interview' | null>(null)
const coursePageNames = { syllabus: 'Syllabus', extras: 'Extra Materials', interview: 'Interview' }
// The Interview is held here: the Conversation pauses with it, and typed text outlives the panel.
const interview = reactive(emptyInterviewState())
const interviews = createInterviewClient(interview, body => $fetch<StudentInterviewView>(interviewUrl, { method: 'POST', body }))
const teacherPause = computed(() => teacherPaused(interview.view) ? pausedReason : '')

// The reason shown beside the work goes once the Interview has ended.
watch(teacherPause, (paused) => {
  if (!paused && selectError.value === pausedReason) selectError.value = ''
})

// Another tab or the lecturer may have started or ended it while this one was away.
function readInterviewOnReturn() {
  if (document.visibilityState === 'visible') void interviews.read()
}
// The file and page the Extra Materials open at, when a reading suggestion card asked.
const extrasTarget = ref<{ url: string, page: number | null } | null>(null)
// Shared with the profile page, so a new picture shows here at once.
const portraitUrl = useState<string | null>('student-picture-url', () => null)
// Unknown until the profile opens; null means the student has not chosen one yet.
const campus = ref<Campus | null | undefined>(undefined)
// Off until the profile says otherwise (ADR 0022). The workspace sends snapshots only when on.
const editorObservation = ref(false)
interface NoteItem {
  id: string
  text: string
  colour: string
  x: number
  y: number
  imageUrl: string | null
}
interface NoteLink {
  id: string
  fromNoteId: string
  target: { kind: 'module', moduleId: string } | { kind: 'note', noteId: string }
}
interface MindmapState {
  mindmap: {
    notes: NoteItem[]
    links: NoteLink[]
    positions: { moduleId: string, x: number, y: number }[]
  }
}
const notes = ref<NoteItem[]>([])
const noteLinks = ref<NoteLink[]>([])
const modulePositions = ref<MindmapState['mindmap']['positions']>()
const arrangementError = ref('')
const selectedNoteId = ref('')
const addingNote = ref(false)
const noteError = ref('')
const noteSaved = ref('')
// The Notes panel floats over the map and starts folded to its button, so the map shows whole.
const mindmapPanelOpen = ref(false)
const reopenPanelButton = ref<{ $el: HTMLElement } | null>(null)
const closePanelButton = ref<{ $el: HTMLElement } | null>(null)
async function setMindmapPanelOpen(open: boolean) {
  mindmapPanelOpen.value = open
  await nextTick()
  // Focus follows the panel, so a keyboard user is never left on a removed button.
  const target = open ? closePanelButton.value : reopenPanelButton.value
  target?.$el?.focus()
}
let noteSavedTimer: ReturnType<typeof setTimeout> | undefined

function showNoteSaved(message: string) {
  clearTimeout(noteSavedTimer)
  noteSaved.value = message
  noteSavedTimer = setTimeout(() => {
    noteSaved.value = ''
  }, 4000)
}
const noteModules = computed(() => (workspace.value?.courseRoadmap ?? []).map(module => ({
  id: module.id,
  name: module.name,
})))

function applyMindmap(state: MindmapState) {
  notes.value = state.mindmap.notes.map(note => ({
    id: note.id,
    text: note.text,
    colour: note.colour,
    x: note.x,
    y: note.y,
    imageUrl: note.imageUrl ?? null,
  }))
  noteLinks.value = state.mindmap.links
}

const canvasNotes = computed(() => notes.value.flatMap((note) => {
  const link = noteLinks.value.find(item => item.fromNoteId === note.id && item.target.kind === 'module')
  const target = link?.target
  if (!target || target.kind !== 'module') return []
  const title = note.text.split('\n')[0]?.trim() || 'Note'
  return [{
    id: note.id,
    title,
    colour: note.colour,
    x: note.x,
    y: note.y,
    moduleId: target.moduleId,
    moduleName: noteModules.value.find(module => module.id === target.moduleId)?.name ?? target.moduleId,
  }]
}))
const noteToNoteLinks = computed(() => noteLinks.value.flatMap((link) => {
  const target = link.target
  return target.kind === 'note' ? [{ id: link.id, fromNoteId: link.fromNoteId, toNoteId: target.noteId }] : []
}))
const incomingQuote = ref<Quote | null>(null)
const askButton = ref<{ selection: SelectionEdges, viewport: Box, text: string, source: 'agent' | 'materials', image: boolean } | null>(null)
// The computer's Ask button is measured once shown, so its place uses its real size.
const askButtonEl = ref<HTMLElement | null>(null)
const askButtonSize = ref<Box>({ width: 0, height: 0 })
const askButtonPosition = computed(() => askButton.value && askButtonPlace(askButton.value.selection, askButtonSize.value, askButton.value.viewport))
watch(askButtonEl, (element) => {
  if (element) askButtonSize.value = { width: element.offsetWidth, height: element.offsetHeight }
})
// On a phone the Ask bar rises above Practice's pinned Run and Submit bar while it shows.
const askBarLift = ref(0)
const submissionProgress = computed(() => {
  if (submissionStage.value === 'testing') return 'Running tests…'
  if (submissionStage.value === 'analysing') return 'Co-learner agent is talking to Teacher agent…'
  if (submissionStage.value === 'checking') return 'Teacher agent is checking…'
  return ''
})
const liveDraft = ref<string | null>(null)
const latestRun = ref<RunOutput | null>(null)
const workingAreaExpanded = ref(true)
// Session-only column widths: never saved or logged, reset on sign-out.
const studyPanelWidths = useState('study-panel-widths', initialStudyPanelWidths)
// On a laptop the burger folds the course roadmap away; kept for the session like the widths.
const roadmapCollapsed = useState('study-roadmap-collapsed', () => false)
let panelDrag: { panel: StudyPanel, startX: number, startWidth: number } | null = null

function setPanelWidth(panel: StudyPanel, value: number) {
  studyPanelWidths.value = { ...studyPanelWidths.value, [panel]: clampStudyPanelWidth(panel, value) }
}

function startPanelResize(panel: StudyPanel, event: PointerEvent) {
  panelDrag = { panel, startX: event.clientX, startWidth: studyPanelWidths.value[panel] }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function movePanelResize(event: PointerEvent) {
  if (!panelDrag) return
  // The roadmap grows rightwards; the conversation, on the right edge, grows leftwards.
  const moved = event.clientX - panelDrag.startX
  setPanelWidth(panelDrag.panel, panelDrag.startWidth + (panelDrag.panel === 'roadmap' ? moved : -moved))
}

function endPanelResize() {
  panelDrag = null
}

function nudgePanelWidth(panel: StudyPanel, event: KeyboardEvent) {
  const step = (event.shiftKey ? 40 : 10) * (panel === 'roadmap' ? 1 : -1)
  const width = studyPanelWidths.value[panel]
  if (event.key === 'ArrowLeft') setPanelWidth(panel, width - step)
  else if (event.key === 'ArrowRight') setPanelWidth(panel, width + step)
  else return
  event.preventDefault()
}

const panelHandles = computed(() => [
  { panel: 'roadmap' as const, label: 'Resize course roadmap', left: 'var(--roadmap-width)' },
  { panel: 'conversation' as const, label: 'Resize conversation', left: 'calc(100% - var(--conversation-width))' },
].filter(handle => !(handle.panel === 'roadmap' && roadmapCollapsed.value)))
const mindmapPanelChrome = 'md:overflow-hidden md:rounded-2xl md:bg-paper md:shadow-[0_0_0_1px_var(--color-ink-200),0px_12px_36px_-6px_rgba(15,23,42,0.12),0px_4px_12px_-2px_rgba(15,23,42,0.04)]'
const phonePanels = computed(() => layout.value === 'mindmap'
  ? [
      { id: 'roadmap' as const, name: 'Progress map', short: 'Map' },
      { id: 'notes' as const, name: 'Notes List', short: 'Notes' },
    ]
  : [
      { id: 'working' as const, name: 'Working area', short: 'Work' },
      { id: 'conversation' as const, name: 'Teacher agent conversation', short: 'Chat' },
    ])
const phonePanel = ref<(typeof phonePanels.value)[number]['id']>('working')

watch(layout, (value) => {
  if (value === 'mindmap' && (phonePanel.value === 'working' || phonePanel.value === 'conversation')) phonePanel.value = 'roadmap'
  if (value === 'study' && (phonePanel.value === 'notes' || phonePanel.value === 'roadmap')) phonePanel.value = 'working'
  selectedMindmapModuleId.value = ''
})
// The "Teacher replied" notice under the phone panel tabs.
const replyNoticeRaised = ref(false)
const isPhone = ref(false)

// The phone panel rules decide what Study shows after an event; the page only
// applies the result. The Mindmap panels are not theirs to switch.
function applyPhonePanel(event: PhonePanelEvent) {
  const panel = phonePanel.value
  if (panel !== 'working' && panel !== 'conversation') return
  const next = phonePanelAfter({ isPhone: isPhone.value, panel, noticeRaised: replyNoticeRaised.value }, event)
  phonePanel.value = next.panel
  replyNoticeRaised.value = next.noticeRaised
}

function choosePanel(panel: (typeof phonePanels.value)[number]['id']) {
  if (panel === 'conversation') applyPhonePanel('conversation-opened')
  else phonePanel.value = panel
}

// On phones Study's Learn and Practice sit in the panel tabs beside Chat, the
// way a coding site puts the problem, the editor and the discussion side by side.
// The Progress map has no tabs: its notes open as a sheet from the map.
type PhoneTab = { key: string, name: string, short: string, icon: 'learn' | 'practice' | 'conversation', selected: boolean, choose: () => void }
const phoneTabs = computed<PhoneTab[]>(() => {
  // While the Syllabus fills the work panel, neither Learn nor Practice is the one shown.
  const onWork = phonePanel.value === 'working' && !coursePage.value
  const mode = (next: 'learn' | 'practice') => () => {
    coursePage.value = null
    choosePanel('working')
    chooseMode(next)
  }
  return [
    { key: 'learn', name: 'Learn', short: 'Learn', icon: 'learn', selected: onWork && workingMode.value === 'learn', choose: mode('learn') },
    { key: 'practice', name: 'Practice', short: 'Practice', icon: 'practice', selected: onWork && workingMode.value === 'practice', choose: mode('practice') },
    { key: 'conversation', name: 'Teacher agent conversation', short: 'Chat', icon: 'conversation', selected: phonePanel.value === 'conversation', choose: () => choosePanel('conversation') },
  ]
})

// Opening a module from the Weak spots layout goes back to Study on that module.
async function openWeakSpotModule(moduleId: string) {
  phonePanel.value = 'working'
  await navigateTo(layoutTarget('study'))
  await selectModule(moduleId)
}

async function openInLearn() {
  chooseMode('learn')
  phonePanel.value = 'working'
  if (layout.value === 'mindmap') await navigateTo(layoutTarget('study'))
}

const currentModuleName = computed(() => workspace.value?.workingArea.moduleName)

// The phone top bar names what the work panel shows: the Syllabus, the module, or the layout.
const phoneTitle = computed(() => {
  const layoutName = workspaceLayouts.find(option => option.id === layout.value)?.name
  if (layout.value !== 'study') return layoutName
  if (coursePage.value && phonePanel.value === 'working') return coursePageNames[coursePage.value]
  return pendingModuleName.value || currentModuleName.value || layoutName
})

// On phones the course modules live in the menu drawer, and the top bar steps
// to the previous or next module the student can open.
const openModules = computed(() => workspace.value?.courseRoadmap.filter(module => module.state !== 'closed') ?? [])
const adjacentModules = computed(() => {
  const index = openModules.value.findIndex(module => module.current)
  return {
    previous: index > 0 ? openModules.value[index - 1] : undefined,
    next: index >= 0 ? openModules.value[index + 1] : undefined,
  }
})

async function chooseModuleFromMenu(moduleId: string) {
  menuOpen.value = false
  phonePanel.value = 'working'
  if (layout.value !== 'study') await navigateTo(layoutTarget('study'))
  await selectModule(moduleId)
}

function openSyllabusFromMenu() {
  menuOpen.value = false
  openSyllabus()
  if (layout.value !== 'study') void navigateTo(layoutTarget('study'))
}
function openExtrasFromMenu() {
  menuOpen.value = false
  openExtras()
  if (layout.value !== 'study') void navigateTo(layoutTarget('study'))
}
function openInterviewFromMenu() {
  menuOpen.value = false
  openInterview()
  if (layout.value !== 'study') void navigateTo(layoutTarget('study'))
}
const selectedMindmapModuleId = ref('')
const selectedMindmapModule = computed(() => workspace.value?.courseRoadmap
  .find(module => module.id === selectedMindmapModuleId.value))
// The Notes panel shows the notes of the module last tapped on the map, or else
// the module being studied.
const notesModuleId = computed(() => selectedMindmapModuleId.value || workspace.value?.workingArea.moduleId || '')
const notesModuleName = computed(() => noteModules.value.find(module => module.id === notesModuleId.value)?.name ?? currentModuleName.value)

async function selectMindmapModule(moduleId: string) {
  if (moduleChangeBlocked.value) return
  selectError.value = ''
  selectedMindmapModuleId.value = moduleId
  // On a wider screen the panel floats beside the map, so opening it on a module
  // costs no layout. On a phone the notes are a sheet over most of the map, so a
  // tap only switches module; the Notes button then opens that module's notes.
  if (!isPhone.value) {
    mindmapPanelOpen.value = true
    choosePanel('notes')
  }
  await selectModule(moduleId)
}

// On phones the notes are a sheet over the map, opened from its Notes button.
function openMindmapNotes() {
  choosePanel('notes')
  void setMindmapPanelOpen(true)
}

function selectMindmapNote(noteId: string) {
  selectedNoteId.value = noteId
  mindmapPanelOpen.value = true
  choosePanel('notes')
}

function studyFrame(panel: 'working' | 'conversation') {
  const place = panel === 'working'
    ? 'md:col-start-1 md:row-start-2 lg:col-start-2 lg:row-start-1'
    : 'md:col-start-2 md:row-start-2 lg:col-start-3 lg:row-start-1'
  const display = phonePanel.value === panel ? 'flex' : 'max-md:hidden md:flex'
  // Only after the first switch, so the page's first panel doesn't slide in.
  const slide = phonePanelSwitched.value ? (panel === 'working' ? 'panel-from-left' : 'panel-from-right') : ''
  return ['h-full min-h-0 min-w-0 flex-col overflow-hidden', place, display, slide]
}

const phonePanelSwitched = ref(false)
watch(phonePanel, () => {
  phonePanelSwitched.value = true
})

// The phone tabs' underline is one bar that slides to the selected tab.
const phoneTabIndex = computed(() => phoneTabs.value.findIndex(tab => tab.selected))

// Learn and Practice both show the working panel; the Conversation has its own.
const phoneTabPanelId = (key: string) => key === 'conversation' ? 'phone-panel-conversation' : 'phone-panel-working'
const workingTabKey = computed(() => workingMode.value === 'practice' ? 'practice' : 'learn')
const phoneTabList = ref<HTMLElement | null>(null)

// Arrow keys move between the panel tabs, and the tab they reach opens.
function onPhoneTabKeydown(event: KeyboardEvent) {
  const next = tabAfterKey(event.key, phoneTabIndex.value, phoneTabs.value.length)
  if (next === null) return
  event.preventDefault()
  const tab = phoneTabs.value[next]
  if (!tab) return
  tab.choose()
  phoneTabList.value?.querySelector<HTMLElement>(`#phone-tab-${tab.key}`)?.focus()
}

watch(streamingTeacher, (teacher) => {
  if (teacher) applyPhonePanel('teacher-replied')
})

watch(() => workspace.value?.conversation, (messages, previous) => {
  if (!messages || !previous || messages.length <= previous.length) return
  const added = messages.slice(previous.length)
  if (added.some(message => message.author === 'teacher')) applyPhonePanel('teacher-replied')
})

let phoneMedia: MediaQueryList | undefined

function syncPhone() {
  isPhone.value = phoneMedia?.matches ?? false
}

onMounted(() => {
  phoneMedia = window.matchMedia(phoneMediaQuery)
  syncPhone()
  phoneMedia.addEventListener('change', syncPhone)
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('click', onImageClick)
  turns.warmModules()
  void loadPortrait()
  void interviews.read()
  document.addEventListener('visibilitychange', readInterviewOnReturn)
})

onBeforeUnmount(() => {
  clearTimeout(noteSavedTimer)
  phoneMedia?.removeEventListener('change', syncPhone)
  document.removeEventListener('selectionchange', onSelectionChange)
  document.removeEventListener('click', onImageClick)
  document.removeEventListener('visibilitychange', readInterviewOnReturn)
})

type ArrangementChange =
  | { event: 'mindmap_moved', kind: 'module', id: string, x: number, y: number }
  | { event: 'import_arrangement', positions: MindmapState['mindmap']['positions'] }
  | { event: 'reset_arrangement' }

let arrangementQueue = Promise.resolve()
let arrangementVersion = 0
let savedPositions: MindmapState['mindmap']['positions'] = []

function changeArrangement(body: ArrangementChange, errorMessage: string) {
  const version = ++arrangementVersion
  arrangementError.value = ''
  arrangementQueue = arrangementQueue.then(async () => {
    try {
      const state = await $fetch<MindmapState>('/api/student', { method: 'POST', body })
      savedPositions = state.mindmap.positions
    }
    catch {
      arrangementError.value = errorMessage
    }
    if (version === arrangementVersion) modulePositions.value = [...savedPositions]
  })
}

function onMindmapMoved(moduleId: string, point: Point) {
  modulePositions.value = [
    ...(modulePositions.value ?? []).filter(position => position.moduleId !== moduleId),
    { moduleId, ...point },
  ]
  changeArrangement({ event: 'mindmap_moved', kind: 'module', id: moduleId, ...point }, 'Could not save the module position. Try moving it again.')
}

let arrangementChecked = false
function importLocalArrangement(arrangement: Arrangement) {
  if (arrangementChecked || !modulePositions.value || modulePositions.value.length > 0) return
  const positions = Object.entries(arrangement).map(([moduleId, point]) => ({ moduleId, ...point }))
  if (positions.length === 0) return
  arrangementChecked = true
  changeArrangement({ event: 'import_arrangement', positions }, 'Could not import the old arrangement. Reload to try again.')
}

function resetMindmapArrangement() {
  changeArrangement({ event: 'reset_arrangement' }, 'Could not reset the arrangement. Try again.')
}

async function saveNote(draft: NoteDraft) {
  if (addingNote.value) return
  if (!draft.title.trim() || (!draft.id && !draft.target)) {
    noteError.value = 'A note needs a title and a link to a module or another note.'
    return
  }
  addingNote.value = true
  noteError.value = ''
  noteSaved.value = ''
  const text = draft.body.trim() ? `${draft.title.trim()}\n${draft.body}` : draft.title.trim()
  try {
    let noteId = draft.id ?? ''
    if (!noteId) {
      const previous = new Set(notes.value.map(note => note.id))
      // A new note's image goes with it, so the save is one request.
      const image = draft.image ? await shrunk(draft.image, 'The note was not saved.') : undefined
      const created = await $fetch<MindmapState>('/api/student', {
        method: 'POST',
        body: {
          event: 'note_created',
          text,
          colour: draft.colour,
          x: 48,
          y: 48,
          target: draft.target,
          ...(image ? { image } : {}),
        },
      })
      applyMindmap(created)
      noteId = created.mindmap.notes.find(note => !previous.has(note.id))?.id ?? ''
    }
    else {
      applyMindmap(await $fetch<MindmapState>('/api/student', {
        method: 'POST',
        body: {
          event: 'note_changed',
          noteId,
          text,
          colour: draft.colour,
        },
      }))
      // A note linked only to other notes may stay that way.
      if (draft.moduleId) await moveModuleLink(noteId, draft.moduleId)
    }
    if (!noteId) throw new Error('The note was not saved.')
    selectedNoteId.value = noteId
    if (draft.id && draft.image !== undefined) await saveNoteImage(noteId, draft.image)
    showNoteSaved('Note saved.')
  }
  catch (error) {
    noteError.value = error instanceof NoteImageError ? error.message : 'The note could not be saved. Try again.'
  }
  finally {
    addingNote.value = false
  }
}

class NoteImageError extends Error {}

// The image is shrunk in the browser to about 1024 px WebP before it is sent.
async function shrunk(file: File, failure: string): Promise<Awaited<ReturnType<typeof shrinkImage>>> {
  try {
    return await shrinkImage(file)
  }
  catch (error) {
    throw new NoteImageError(`${failure} ${error instanceof Error ? error.message : ''}`.trim())
  }
}

async function saveNoteImage(noteId: string, file: File | null) {
  const image = file ? await shrunk(file, 'The note was saved, but not its image.') : null
  try {
    applyMindmap(await $fetch<MindmapState>('/api/student', {
      method: 'POST',
      body: { event: 'note_image_changed', noteId, image },
    }))
  }
  catch {
    throw new NoteImageError('The note was saved, but not its image. Try again.')
  }
}

// Link the new module first, then drop the old one, so the note is never
// left without a link.
async function moveModuleLink(noteId: string, moduleId: string) {
  const linked = noteLinks.value.some(item =>
    item.fromNoteId === noteId && item.target.kind === 'module' && item.target.moduleId === moduleId)
  if (!linked) {
    applyMindmap(await $fetch<MindmapState>('/api/student', {
      method: 'POST',
      body: { event: 'note_linked', noteId, target: { kind: 'module', moduleId } },
    }))
  }
  for (const link of noteLinks.value.filter(item => item.fromNoteId === noteId && item.target.kind === 'module')) {
    if (link.target.kind === 'module' && link.target.moduleId !== moduleId) {
      applyMindmap(await $fetch<MindmapState>('/api/student', {
        method: 'POST',
        body: { event: 'note_unlinked', linkId: link.id },
      }))
    }
  }
}

function onNoteMoved(noteId: string, point: { x: number, y: number }) {
  notes.value = notes.value.map(note => note.id === noteId ? { ...note, x: point.x, y: point.y } : note)
  void $fetch('/api/student', {
    method: 'POST',
    body: { event: 'mindmap_moved', kind: 'note', id: noteId, x: point.x, y: point.y },
  }).catch(() => {
    noteError.value = 'The note could not be moved. Try again.'
  })
}

async function deleteNote(noteId: string) {
  noteError.value = ''
  try {
    const state = await $fetch<MindmapState>('/api/student', {
      method: 'POST',
      body: { event: 'note_deleted', noteId },
    })
    applyMindmap(state)
    if (selectedNoteId.value === noteId) selectedNoteId.value = ''
  }
  catch {
    noteError.value = 'The note could not be deleted. Try again.'
  }
}

async function linkNotes(noteId: string, targetNoteId: string) {
  noteError.value = ''
  try {
    applyMindmap(await $fetch<MindmapState>('/api/student', {
      method: 'POST',
      body: { event: 'note_linked', noteId, target: { kind: 'note', noteId: targetNoteId } },
    }))
  }
  catch {
    noteError.value = 'The notes could not be linked. Try again.'
  }
}

async function unlinkNotes(linkId: string) {
  noteError.value = ''
  const link = noteLinks.value.find(item => item.id === linkId)
  if (link && noteLinks.value.filter(item => item.fromNoteId === link.fromNoteId).length <= 1) {
    noteError.value = 'A note keeps at least one link. Link it elsewhere first, or delete the note.'
    return
  }
  try {
    applyMindmap(await $fetch<MindmapState>('/api/student', {
      method: 'POST',
      body: { event: 'note_unlinked', linkId },
    }))
  }
  catch {
    noteError.value = 'The link could not be removed. Try again.'
  }
}

async function loadPortrait() {
  try {
    const state = await $fetch<MindmapState & { profile: { pictureUrl: string | null, campus: Campus | null, editorObservation: boolean } }>('/api/student', {
      method: 'POST',
      body: { event: 'open' },
    })
    portraitUrl.value = state.profile.pictureUrl
    campus.value = state.profile.campus
    editorObservation.value = state.profile.editorObservation
    savedPositions = state.mindmap.positions
    modulePositions.value = savedPositions
    applyMindmap(state)
  }
  catch {
    portraitUrl.value = null
    editorObservation.value = false
    arrangementError.value = 'Could not load the arrangement. Reload to try again.'
  }
}

// The first state /turn answers with opens the workspace, whether it came with the
// server's page or arrived after a link from another page.
let opened = false
function openWorkspace(state: RedrawState | null | undefined) {
  if (opened || !state) return
  opened = true
  turns.show(state)
  if (import.meta.client) {
    void reportActivity({
      event: 'module_opened',
      moduleId: state.workingArea.moduleId,
    })
  }
}
openWorkspace(data.value)
// Arriving after mount, the state also starts the module warm-up that mount skipped.
watch(data, (state) => {
  openWorkspace(state)
  if (import.meta.client) turns.warmModules()
})

if (import.meta.server) {
  const event = useRequestEvent()
  studentId.value = (event && await sessionStudentId(event)) || ''
}
else {
  void studentIdFromAuth(useNuxtApp().$supabase).then((id) => { studentId.value = id ?? '' })
}

function openSyllabus() {
  coursePage.value = 'syllabus'
  phonePanel.value = 'working'
}

function openExtras() {
  extrasTarget.value = null
  coursePage.value = 'extras'
  phonePanel.value = 'working'
}

function openInterview() {
  coursePage.value = 'interview'
  phonePanel.value = 'working'
}

// The card is in the Conversation, so on a phone this also leaves it for the work panel.
function openReading(url: string, page: number | null) {
  openExtras()
  extrasTarget.value = { url, page }
}

async function selectModule(moduleId: string) {
  coursePage.value = null
  await turns.selectModule(moduleId)
}

// Closing and following both dismiss this episode first. Following then moves the student with
// the controls they already have.
async function closeSuggestion(follow: boolean) {
  const suggestion = workspace.value?.studySuggestion
  if (await turns.dismissSuggestion() && follow && suggestion) await followSuggestion(suggestion)
}

// Opens the module unless it is already on screen. False when it could not be opened.
async function openModule(moduleId: string): Promise<boolean> {
  if (workspace.value?.workingArea.moduleId !== moduleId) await selectModule(moduleId)
  return workspace.value?.workingArea.moduleId === moduleId
}

async function openExercise(exerciseId: string) {
  await turns.selectExercise(exerciseId)
  chooseMode('practice')
}

async function followSuggestion(suggestion: StudySuggestionView) {
  const action = suggestion.action
  if (action.kind === 'study') {
    await navigateTo(layoutTarget('study'))
    phonePanel.value = 'working'
  }
  if (!await openModule(action.moduleId)) return
  if (action.kind === 'learn') {
    chooseMode('learn')
    return
  }
  await openExercise(action.exerciseId)
}

const dailyPlan = computed<DailyPlanView>(() => workspace.value?.dailyPlan ?? { status: 'unavailable' })
const workingArea = ref<InstanceType<typeof WorkingArea> | null>(null)
const quizTarget = ref('')

async function openPlanStep(step: DailyPlanStepView) {
  quizTarget.value = ''
  if (step.kind === 'review_mistakes') {
    await navigateTo(layoutTarget('weak-spots'))
    return
  }
  if (!await openModule(step.moduleId)) return
  if (step.kind === 'exercise') return openExercise(step.ref)
  chooseMode('learn')
  if (step.kind === 'quiz') quizTarget.value = step.ref
  else workingArea.value?.scrollToTop()
}

function onRun(result: RunOutput | null) {
  latestRun.value = result
}

function onDraft(code: string) {
  liveDraft.value = code
  markPracticeActivity()
}

function onSnapshot(snapshot: EditorSnapshot) {
  void turns.sendSnapshot(snapshot, liveDraft.value ?? '')
}

function onPasted(characters: number) {
  const exerciseId = workspace.value?.workingArea.exercise.id
  if (!exerciseId || characters < 1) return
  void reportActivity({ event: 'pasted', exerciseId, characters })
  markPracticeActivity()
}

function onRunFinished(run: FinishedRun) {
  if (!run.exerciseId) return
  void reportActivity({ event: 'code_run', exerciseId: run.exerciseId })
  turns.runFinished(run)
}

function onSelectionChange() {
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed || selection.toString().trim() === '') {
    // A tapped image is not a text selection, so an empty one leaves its button.
    if (!askButton.value?.image) askButton.value = null
    return
  }
  const node = selection.anchorNode
  const element = node instanceof Element ? node : node?.parentElement
  const source = element?.closest('[data-quote-source]')?.getAttribute('data-quote-source')
  if (source !== 'agent' && source !== 'materials') {
    askButton.value = null
    return
  }
  showAskButton(selection.getRangeAt(0).getBoundingClientRect(), selection.toString().trim(), source, false)
}

// A tap on a materials image offers the same Ask button. The Teacher reads text
// only, so the Quote carries the image's description.
function onImageClick(event: MouseEvent) {
  const image = event.target instanceof Element ? event.target.closest('[data-quote-image]') : null
  if (!image) {
    if (askButton.value?.image) askButton.value = null
    return
  }
  document.getSelection()?.removeAllRanges()
  const alt = image.getAttribute('data-quote-image') || 'no description'
  showAskButton(image.getBoundingClientRect(), `Image: ${alt}`, 'materials', true)
}

function showAskButton(rect: DOMRect, text: string, source: 'agent' | 'materials', image: boolean) {
  // On a phone the Ask bar is pinned at the bottom instead, so only its lift is used.
  const actions = document.querySelector('[data-practice-actions]')?.getBoundingClientRect()
  askBarLift.value = actions && actions.height > 0 && actions.top < window.innerHeight ? window.innerHeight - actions.top : 0
  askButton.value = {
    selection: { top: rect.top, bottom: rect.bottom, left: rect.left },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    text,
    source,
    image,
  }
}

async function askQuote() {
  const ask = askButton.value
  const moduleId = workspace.value?.workingArea.moduleId
  if (!ask || !moduleId) return
  incomingQuote.value = { text: ask.text, source: ask.source, moduleId }
  askButton.value = null
  document.getSelection()?.removeAllRanges()
  // The Conversation lives in Study, so a Quote asked from another layout goes there.
  if (layout.value !== 'study') await navigateTo(layoutTarget('study'))
  applyPhonePanel('quote-asked')
}

// A keyboard click (no pointer press) asks; a pointer already asked on its press.
function onAskClick(event: MouseEvent) {
  if (event.detail === 0) void askQuote()
}

async function sendMessage(text: string, quote: Quote | null) {
  const exerciseId = workspace.value?.workingArea.exercise.id
  const sent = await turns.sendMessage(text, quote, () => ({
    draft: liveDraft.value ?? (studentId.value && exerciseId ? createDraftStore(localStorage, studentId.value).read(exerciseId) : null),
    run: latestRun.value,
  }))
  if (sent) incomingQuote.value = null
}

useHead({
  title: computed(() => workspace.value?.workingArea.moduleName ?? 'Workspace'),
})

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(word => word.length > 0)
  const first = words[0]
  if (!first) return ''
  if (words.length === 1) return Array.from(first).slice(0, 2).join('')
  return words.slice(0, 2).map(word => Array.from(word)[0] ?? '').join('')
}
</script>

<template>
  <WorkspaceLoading v-if="!workspace && !error" />
  <main
    v-else-if="!workspace"
    class="phone-safe grid min-h-dvh place-items-center bg-default px-6 text-center"
  >
    <p class="max-w-sm text-sm text-balance">
      {{ error?.statusCode === 403 && error.statusMessage ? error.statusMessage : 'The workspace could not be opened.' }}
    </p>
  </main>
  <main
    v-else
    :data-layout="layout"
    :inert="campus === null"
    class="flex h-dvh min-h-0 w-full flex-col overflow-hidden bg-elevated"
  >
    <!-- Until a campus is chosen the workspace behind it cannot be reached. -->
    <Teleport v-if="campus === null" to="body">
      <CampusStep @chosen="campus = $event" />
    </Teleport>
    <header class="phone-safe-top flex h-14 shrink-0 items-center gap-1 border-b border-default bg-default md:hidden">
      <button
        type="button"
        class="-ml-2 grid size-11 shrink-0 place-items-center rounded-lg text-ink-800 hover:bg-ink-100 active:bg-ink-200"
        aria-label="Open course menu"
        aria-haspopup="dialog"
        :aria-expanded="menuOpen"
        @click="menuOpen = true"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      </button>
      <button
        type="button"
        class="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg px-1 text-left hover:bg-ink-100"
        @click="menuOpen = true"
      >
        <span class="block truncate text-base/5 font-semibold text-ink-900">{{ phoneTitle }}</span>
        <span class="block truncate text-xs text-ink-500">{{ workspace.course }}</span>
      </button>
      <div v-if="layout === 'study'" class="-mr-2 flex shrink-0 items-center">
        <button
          type="button"
          class="grid size-11 place-items-center rounded-lg text-ink-700 hover:bg-ink-100 disabled:text-ink-300 disabled:hover:bg-transparent"
          :aria-label="adjacentModules.previous ? `Previous module: ${adjacentModules.previous.name}` : 'No previous module'"
          :disabled="!adjacentModules.previous || moduleChangeBlocked"
          @click="adjacentModules.previous && selectModule(adjacentModules.previous.id)"
        >
          <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <button
          type="button"
          class="grid size-11 place-items-center rounded-lg text-ink-700 hover:bg-ink-100 disabled:text-ink-300 disabled:hover:bg-transparent"
          :aria-label="adjacentModules.next ? `Next module: ${adjacentModules.next.name}` : 'No next module'"
          :disabled="!adjacentModules.next || moduleChangeBlocked"
          @click="adjacentModules.next && selectModule(adjacentModules.next.id)"
        >
          <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </div>
    </header>
    <USlideover
      v-model:open="menuOpen"
      side="left"
      title="Course menu"
      description="Pick a module, switch view, or manage your account."
      :ui="{ content: 'w-[85vw] max-w-sm bg-paper border-r border-ink-300', header: 'sr-only', body: 'p-0 sm:p-0' }"
    >
      <template #body>
        <div class="flex h-full flex-col">
          <div class="phone-safe-top flex items-center gap-3 border-b border-ink-200 pb-3">
            <img src="/swinburne-fpt-logo.webp" alt="" width="871" height="705" class="block h-8 w-auto shrink-0">
            <p class="min-w-0 flex-1 truncate text-sm font-semibold text-highlighted">{{ workspace.course }}</p>
          </div>
          <nav aria-label="Workspace layout" class="flex gap-1 border-b border-ink-200 bg-ink-50 p-2">
            <NuxtLink
              v-for="option in workspaceLayouts"
              :key="option.id"
              :to="layoutTarget(option.id)"
              class="flex min-h-10 flex-1 items-center justify-center rounded-md px-1 text-center text-sm"
              :class="layout === option.id ? 'bg-paper font-medium text-ink-900 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_0_0_1px_rgba(15,23,42,0.04)]' : 'text-ink-600 hover:bg-ink-100'"
              :aria-current="layout === option.id ? 'page' : undefined"
              @click="menuOpen = false"
            >{{ option.name }}</NuxtLink>
          </nav>
          <div class="flex-1 overflow-y-auto overscroll-contain py-2">
            <button
              type="button"
              class="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm"
              :class="coursePage === 'syllabus' && layout === 'study' ? 'bg-brand-50 font-medium text-ink-900' : 'text-ink-700 hover:bg-ink-100'"
              @click="openSyllabusFromMenu"
            >
              <svg viewBox="0 0 24 24" class="size-5 shrink-0 text-ink-500" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></svg>
              Course syllabus
            </button>
            <button
              type="button"
              class="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm"
              :class="coursePage === 'extras' && layout === 'study' ? 'bg-brand-50 font-medium text-ink-900' : 'text-ink-700 hover:bg-ink-100'"
              @click="openExtrasFromMenu"
            >
              <UIcon name="i-lucide-folder-open" class="size-5 shrink-0 text-ink-500" aria-hidden="true" />
              Extra Materials
            </button>
            <button
              type="button"
              class="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm"
              :class="coursePage === 'interview' && layout === 'study' ? 'bg-brand-50 font-medium text-ink-900' : 'text-ink-700 hover:bg-ink-100'"
              @click="openInterviewFromMenu"
            >
              <UIcon name="i-lucide-messages-square" class="size-5 shrink-0 text-ink-500" aria-hidden="true" />
              Interview
            </button>
            <NuxtLink
              to="/courses"
              class="flex min-h-12 w-full items-center gap-3 px-4 text-sm text-ink-700 hover:bg-ink-100"
              @click="menuOpen = false"
            >
              <UIcon name="i-lucide-layout-grid" class="size-5 shrink-0 text-ink-500" aria-hidden="true" />
              My courses
            </NuxtLink>
            <NuxtLink
              to="/help"
              class="flex min-h-12 w-full items-center gap-3 px-4 text-sm text-ink-700 hover:bg-ink-100"
              @click="menuOpen = false"
            >
              <UIcon name="i-lucide-circle-help" class="size-5 shrink-0 text-ink-500" aria-hidden="true" />
              Help
            </NuxtLink>
            <ul aria-label="Course modules">
              <template v-for="(module, index) in workspace.courseRoadmap" :key="module.id">
                <li
                  v-if="index === 0 || workspace.courseRoadmap[index - 1]?.part !== module.part"
                  aria-hidden="true"
                  class="px-4 pt-4 pb-1 text-xs font-medium text-ink-500"
                >
                  {{ module.part }}
                </li>
                <li>
                  <button
                    type="button"
                    class="flex min-h-12 w-full items-center gap-3 border-l-4 py-2 pr-4 pl-3 text-left"
                    :class="[
                      module.current && !coursePage ? 'border-brand-500 bg-brand-50' : 'border-transparent',
                      module.state === 'closed' ? 'cursor-not-allowed text-ink-400' : 'text-ink-800 hover:bg-ink-100',
                    ]"
                    :disabled="module.state === 'closed' || moduleChangeBlocked"
                    :aria-current="module.current ? 'true' : undefined"
                    :aria-busy="selectingModuleId === module.id ? true : undefined"
                    @click="chooseModuleFromMenu(module.id)"
                  >
                    <span
                      v-if="module.state === 'mastered'"
                      class="grid size-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-paper"
                    >
                      <svg viewBox="0 0 24 24" class="size-3.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
                      <span class="sr-only">Mastered:</span>
                    </span>
                    <svg v-else-if="module.state === 'closed'" viewBox="0 0 24 24" class="size-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-label="Locked:" role="img"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                    <span
                      v-else
                      class="size-5 shrink-0 rounded-full"
                      :style="{ background: `conic-gradient(var(--color-brand-500) ${Math.round(module.mastery * 360)}deg, var(--color-ink-200) 0)`, mask: 'radial-gradient(circle, transparent 5.5px, #000 6px)' }"
                      aria-hidden="true"
                    />
                    <span class="min-w-0 flex-1 truncate text-sm" :class="module.current && !coursePage ? 'font-medium' : ''">{{ module.name }}</span>
                    <span v-if="module.state === 'open'" class="shrink-0 text-xs text-ink-500 tabular-nums">{{ Math.round(module.mastery * 100) }}%</span>
                  </button>
                </li>
              </template>
            </ul>
          </div>
          <div class="flex items-center gap-3 border-t border-ink-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <NuxtLink to="/profile" class="-mx-2 flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 hover:bg-ink-100" @click="menuOpen = false">
              <img
                v-if="portraitUrl"
                :src="portraitUrl"
                alt=""
                class="size-9 shrink-0 rounded-full object-cover"
              >
              <span
                v-else
                class="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink-200 text-xs font-medium text-ink-700"
                aria-hidden="true"
              >{{ initialsOf(workspace.displayName) }}</span>
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium text-ink-900">{{ workspace.displayName }}</span>
                <span class="block text-xs text-muted">Your profile</span>
              </span>
              <UIcon name="i-lucide-chevron-right" class="ml-auto size-4 shrink-0 text-ink-400" aria-hidden="true" />
            </NuxtLink>
            <ColorModeToggle />
            <button
              type="button"
              class="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-600 hover:bg-ink-100 hover:text-ink-900 disabled:opacity-60"
              aria-label="Sign out"
              :disabled="signingOut"
              data-menu-sign-out
              @click="signOut"
            >
              <BusySpinner v-if="signingOut" />
              <UIcon v-else name="i-lucide-log-out" class="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </template>
    </USlideover>
    <header class="hidden h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-ink-200 bg-paper px-6 md:grid">
      <p class="flex items-center gap-3 text-sm font-semibold text-ink-900">
        <button
          v-if="layout === 'study'"
          type="button"
          class="-ml-2 hidden size-9 items-center justify-center rounded-md text-ink-700 hover:bg-ink-100 hover:text-ink-900 lg:inline-flex"
          :aria-label="roadmapCollapsed ? 'Show course modules' : 'Hide course modules'"
          :aria-expanded="!roadmapCollapsed"
          @click="roadmapCollapsed = !roadmapCollapsed"
        >
          <UIcon name="i-lucide-menu" class="size-5" aria-hidden="true" />
        </button>
        <img
          src="/swinburne-fpt-logo.webp"
          alt=""
          width="871"
          height="705"
          class="block h-8 w-auto shrink-0"
        >
        Verifiable Co-Learner Agent
      </p>
      <nav
        class="flex items-center gap-1 rounded-lg bg-ink-100 p-1"
        aria-label="Workspace layout"
      >
        <NuxtLink
          v-for="option in workspaceLayouts"
          :key="option.id"
          v-slot="{ href, navigate }"
          custom
          :to="layoutTarget(option.id)"
        >
          <a
            :href="href ?? undefined"
            class="rounded-md px-3 py-1 text-sm"
            :class="layout === option.id ? 'bg-paper font-medium text-ink-900 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_0_0_1px_rgba(15,23,42,0.04)]' : 'text-ink-600 hover:bg-paper/60 hover:text-ink-900'"
            :aria-current="layout === option.id ? 'page' : undefined"
            @click="navigate"
          >{{ option.name }}</a>
        </NuxtLink>
      </nav>
      <div class="flex min-w-0 items-center justify-end gap-1">
        <NuxtLink
          to="/profile"
          class="flex min-w-0 items-center gap-2 rounded-md py-1 pr-1 pl-1 text-sm lg:pr-3 font-medium text-ink-700 hover:bg-ink-100 hover:text-ink-900"
        >
          <img
            v-if="portraitUrl"
            :src="portraitUrl"
            alt=""
            class="size-7 shrink-0 rounded-full object-cover"
            data-navbar-picture
          >
          <span
            v-else
            class="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink-200 text-xs font-medium text-ink-700"
            aria-hidden="true"
            data-navbar-initials
          >{{ initialsOf(workspace.displayName) }}</span>
          <span class="truncate max-lg:sr-only">{{ workspace.displayName }}</span>
          <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-ink-400 max-lg:hidden" aria-hidden="true" />
        </NuxtLink>
        <ColorModeToggle />
        <NuxtLink
          to="/courses"
          class="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-600 hover:bg-ink-100 hover:text-ink-900"
          aria-label="My courses"
          title="My courses"
        >
          <UIcon name="i-lucide-layout-grid" class="size-[18px]" aria-hidden="true" />
        </NuxtLink>
        <NuxtLink
          to="/help"
          class="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-600 hover:bg-ink-100 hover:text-ink-900"
          aria-label="Help"
          title="Help"
        >
          <UIcon name="i-lucide-circle-help" class="size-[18px]" aria-hidden="true" />
        </NuxtLink>
        <button
          type="button"
          class="group relative inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-600 hover:bg-ink-100 hover:text-ink-900 disabled:opacity-60"
          aria-label="Sign out"
          :disabled="signingOut"
          data-navbar-sign-out
          @click="signOut"
        >
          <BusySpinner v-if="signingOut" />
          <UIcon v-else name="i-lucide-log-out" class="size-[18px]" aria-hidden="true" />
          <span
            class="pointer-events-none absolute top-full right-0 z-50 mt-2 rounded-md bg-ink-950 px-2 py-1 text-xs whitespace-nowrap text-paper opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          >Sign out</span>
        </button>
      </div>
    </header>
    <div
      v-show="layout === 'study'"
      class="relative flex shrink-0 border-b border-ink-200 bg-paper px-1 md:hidden [&>button]:flex-1 [&>button]:justify-center"
      ref="phoneTabList"
      role="tablist"
      aria-label="Panels"
      @keydown="onPhoneTabKeydown"
    >
      <button
        v-for="tab in phoneTabs"
        :key="tab.key"
        type="button"
        :id="`phone-tab-${tab.key}`"
        role="tab"
        :aria-label="tab.name"
        :aria-controls="phoneTabPanelId(tab.key)"
        :tabindex="tab.selected || (phoneTabIndex < 0 && tab.key === 'learn') ? 0 : -1"
        class="relative flex min-h-11 items-center gap-1.5 px-3 text-sm transition-colors duration-200"
        :class="tab.selected ? 'font-medium text-ink-900' : 'text-ink-500'"
        :aria-selected="tab.selected"
        @click="tab.choose()"
      >
        <svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="tab.icon === 'practice'" d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
          <path v-else-if="tab.icon === 'learn'" d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5zM12 6v13.5" />
          <path v-else d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
        </svg>
        {{ tab.short }}
        <span
          v-if="tab.key === 'conversation' && replyNoticeRaised"
          class="rounded-full bg-brand-100 px-1.5 text-xs font-medium leading-5 text-brand-800"
        >New</span>
      </button>
      <span
        v-show="phoneTabIndex >= 0"
        aria-hidden="true"
        class="pointer-events-none absolute bottom-0 left-1 h-0.5 transition-transform duration-250 ease-out"
        :style="{ width: `calc((100% - 0.5rem) / ${phoneTabs.length})`, transform: `translateX(${Math.max(phoneTabIndex, 0) * 100}%)` }"
      >
        <span class="absolute inset-x-2 inset-y-0 rounded-full bg-brand-600" />
      </span>
    </div>
    <!-- The live region stays mounted so a raised notice is announced. -->
    <div
      v-show="layout === 'study'"
      class="shrink-0 md:hidden"
      aria-live="polite"
    >
      <div
        v-if="replyNoticeRaised"
        class="flex items-center justify-between gap-3 border-b border-brand-200 bg-brand-50 px-4 py-1.5 text-sm text-ink-900"
      >
        <span>The Teacher agent replied</span>
        <button
          type="button"
          class="min-h-11 rounded-lg px-3 font-medium text-brand-700 hover:bg-brand-100"
          @click="choosePanel('conversation')"
        >
          Open
        </button>
      </div>
    </div>
    <!-- On phones the Study suggestion sits in the flow under the top bar and panel tabs;
         on a computer it floats at the bottom right. -->
    <Transition name="toast" mode="out-in">
      <StudySuggestionToast
        v-if="workspace.studySuggestion && campus !== null"
        :key="workspace.studySuggestion.key"
        :suggestion="workspace.studySuggestion"
        :busy="suggestionBusy"
        :error="suggestionError"
        @close="closeSuggestion(false)"
        @follow="closeSuggestion(true)"
      />
    </Transition>
    <WeakSpotsBoard
      v-if="layout === 'weak-spots'"
      class="min-h-0 min-w-0 flex-1"
      :cards="workspace.weakSpotCards"
      :selecting-module-id="selectingModuleId"
      @open-module="openWeakSpotModule"
    />
    <div
      v-show="layout !== 'weak-spots'"
      class="min-h-0 min-w-0 flex-1"
      :class="layout === 'study'
        ? 'relative grid grid-cols-1 grid-rows-[minmax(0,1fr)] md:grid-cols-2 md:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[var(--roadmap-width)_minmax(0,1fr)_var(--conversation-width)] lg:grid-rows-[minmax(0,1fr)]'
        : 'relative grid grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden bg-ink-50 md:block'"
      :style="{ '--roadmap-width': `${roadmapCollapsed ? 0 : studyPanelWidths.roadmap}px`, '--conversation-width': `${studyPanelWidths.conversation}px` }"
    >
      <template v-if="layout === 'study'">
        <div
          v-for="handle in panelHandles"
          :key="handle.panel"
          role="separator"
          aria-orientation="vertical"
          :aria-label="handle.label"
          :aria-valuenow="studyPanelWidths[handle.panel]"
          :aria-valuemin="studyPanelBounds[handle.panel].min"
          :aria-valuemax="studyPanelBounds[handle.panel].max"
          tabindex="0"
          class="group absolute inset-y-0 z-20 hidden w-2 -translate-x-1/2 cursor-col-resize touch-none outline-none lg:block"
          :style="{ left: handle.left }"
          @pointerdown="startPanelResize(handle.panel, $event)"
          @pointermove="movePanelResize"
          @pointerup="endPanelResize"
          @pointercancel="endPanelResize"
          @dblclick="setPanelWidth(handle.panel, studyPanelBounds[handle.panel].initial)"
          @keydown="nudgePanelWidth(handle.panel, $event)"
        >
          <span class="mx-auto block h-full w-px bg-transparent transition-colors group-hover:bg-ink-300 group-focus-visible:bg-ink-500" />
        </div>
      </template>
      <MindmapCanvas
        v-if="layout === 'mindmap'"
        :modules="workspace.courseRoadmap"
        :course="workspace.course"
        :student-id="studentId"
        :mastery-threshold="workspace.masteryThreshold"
        :pending-module-id="pendingModuleId"
        :selecting-module-id="selectingModuleId"
        :positions="modulePositions"
        :save-error="arrangementError"
        :notes="canvasNotes"
        :note-links="noteToNoteLinks"
        :selected-note-id="selectedNoteId"
        :panel-open="mindmapPanelOpen"
        @select-module="selectMindmapModule"
        @clear-selection="selectedMindmapModuleId = ''"
        @prefetch-module="turns.prefetchModule"
        @moved="onMindmapMoved"
        @import-local="importLocalArrangement"
        @reset-arrangement="resetMindmapArrangement"
        @note-moved="onNoteMoved"
        @select-note="selectMindmapNote"
      />
      <CourseRoadmap
        v-else
        class="md:col-span-2 md:row-start-1 lg:col-span-1 lg:col-start-1 lg:row-start-1"
        :class="[phonePanel === 'roadmap' ? 'max-md:flex' : 'max-md:hidden', { 'lg:invisible lg:overflow-hidden': roadmapCollapsed }]"
        :course="workspace.course"
        :modules="workspace.courseRoadmap"
        :mastery-threshold="workspace.masteryThreshold"
        :progress="workspace.progress"
        :syllabus-open="coursePage === 'syllabus'"
        :extras-open="coursePage === 'extras'"
        @open-extras="openExtras"
        :interview-open="coursePage === 'interview'"
        @open-interview="openInterview"
        :pending-module-id="pendingModuleId"
        :selecting-module-id="selectingModuleId"
        @open-syllabus="openSyllabus"
        @select-module="selectModule"
        @prefetch-module="turns.prefetchModule"
      />
      <div
        v-show="layout === 'study'"
        id="phone-panel-working"
        :role="isPhone && layout === 'study' ? 'tabpanel' : undefined"
        :aria-labelledby="isPhone && layout === 'study' ? `phone-tab-${workingTabKey}` : undefined"
        :class="studyFrame('working')"
      >
        <SyllabusPanel
          v-if="coursePage === 'syllabus'"
          :course="workspace.course"
          :description="workspace.courseDescription"
          :modules="workspace.courseRoadmap"
          :mastery-threshold="workspace.masteryThreshold"
          @close="coursePage = null"
        />
        <ExtraMaterialsPanel
          v-if="coursePage === 'extras'"
          :files="workspace.courseExtraMaterials ?? []"
          :target="extrasTarget"
          @close="coursePage = null"
        />
        <InterviewPanel
          v-if="coursePage === 'interview'"
          :state="interview"
          @close="coursePage = null"
          @read="interviews.read()"
          @start="interviews.start()"
          @type="interviews.type"
          @send="interviews.send()"
          @end="interviews.end()"
        />
        <WorkingArea
          v-show="!coursePage"
          ref="workingArea"
          :area="workspace.workingArea"
          :daily-plan="dailyPlan"
          :daily-plan-failed="dailyPlanFailed"
          :quiz-target="quizTarget"
          :mode="workingMode"
          :shown="!isPhone || phonePanel === 'working'"
          :student-id="studentId"
          :selecting="selecting"
          :select-error="selectError"
          :pending-module-name="pendingModuleName"
          :submitting="sending"
          :submission-progress="submissionProgress"
          :answering="answering"
          :selecting-exercise-id="selectingExerciseId"
          :passed-exercise-ids="workspace.progress.completedExercises.map(exercise => exercise.exerciseId)"
          :expanded="workingAreaExpanded"
          :editor-observation="editorObservation"
          @update:mode="chooseMode"
          @update:expanded="workingAreaExpanded = $event"
          @select-exercise="turns.selectExercise"
          @draft="onDraft"
          @snapshot="onSnapshot"
          @run="onRun"
          @run-finished="onRunFinished"
          @pasted="onPasted"
          @active="markPracticeActivity"
          @running="onPracticeRunning"
          @submit="turns.submitCode"
          @quiz-answer="turns.answerQuiz"
          @open-step="openPlanStep"
          @retry-plan="turns.askDailyPlan"
          @quiz-target-shown="quizTarget = ''"
        />
      </div>
      <div
        :id="layout === 'study' ? 'phone-panel-conversation' : undefined"
        :role="layout === 'mindmap' ? 'complementary' : isPhone ? 'tabpanel' : undefined"
        :aria-label="layout === 'mindmap' ? 'Mindmap panel' : undefined"
        :aria-labelledby="layout === 'study' && isPhone ? 'phone-tab-conversation' : undefined"
        :class="layout === 'study' ? studyFrame('conversation') : [
          mindmapPanelChrome,
          'z-10 min-h-0 min-w-0 flex-col gap-3 overflow-hidden bg-paper p-4',
          'max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:h-[min(75%,36rem)] max-md:rounded-t-2xl max-md:border max-md:border-ink-200 max-md:pb-[max(1rem,env(safe-area-inset-bottom))]',
          'md:absolute md:top-4 md:right-4 md:max-h-[min(40rem,calc(100%-2rem))] md:w-[360px]',
          !mindmapPanelOpen ? 'hidden' : phonePanel === 'notes' ? 'flex' : 'max-md:hidden md:flex',
        ]"
      >
        <div v-if="layout === 'mindmap'" class="shrink-0 border-b border-ink-200 pb-3">
          <div class="flex items-start justify-between gap-2">
            <h2 class="min-w-0 flex-1 text-sm font-medium text-ink-900">
              {{ notesModuleName }}
            </h2>
            <UButton
              ref="closePanelButton"
              type="button"
              color="neutral"
              variant="ghost"
              class="-mt-2 -mr-2 min-h-11 min-w-11 shrink-0 justify-center rounded-sm text-lg text-ink-600 hover:text-ink-900"
              aria-label="Close the mindmap panel"
              @click="setMindmapPanelOpen(false)"
            >
              <span aria-hidden="true">×</span>
            </UButton>
          </div>
          <p v-if="selectedMindmapModule?.state === 'closed'" class="text-sm text-ink-600">
            {{ selectedMindmapModule.name }} · {{ selectedMindmapModule.closedReason }}
          </p>
          <p v-else-if="openingModule" role="status" class="text-sm text-ink-600">Opening module…</p>
          <p v-else-if="selectError && selectedMindmapModuleId" role="alert" class="text-sm text-ink-600">{{ selectError }}</p>
          <NuxtLink
            v-else
            :to="layoutTarget('study')"
            class="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 underline"
            @click="phonePanel = 'working'"
          >
            Study this module
          </NuxtLink>
        </div>
        <MindmapNotes
          v-if="layout === 'mindmap'"
          class="min-h-0 flex-1"
          :notes="notes"
          :links="noteLinks"
          :modules="noteModules"
          :selected-id="selectedNoteId"
          :default-module-id="notesModuleId"
          :saving="addingNote"
          :saved="noteSaved"
          :error="noteError"
          @select="selectedNoteId = $event"
          @save="saveNote"
          @remove="deleteNote"
          @link="linkNotes"
          @unlink="unlinkNotes"
        />
        <ConversationPanel
          v-if="layout === 'study'"
          :messages="workspace.conversation"
          :display-name="workspace.displayName"
          :portrait-url="portraitUrl"
          :incoming-quote="incomingQuote"
          :files="workspace.courseExtraMaterials"
          :trace="latestTrace"
          :notice="workspace.notice"
          :sending="sending || answering !== null"
          :send-error="sendError"
          :paused="teacherPause"
          @open-interview="openInterview"
          :streaming-teacher="streamingTeacher"
          :submission-progress="submissionProgress"
          :loading="pendingModuleName.length > 0"
          :floating="false"
          @send="sendMessage"
          @active="markPracticeActivity"
          @open-learn="openInLearn"
          @open-reading="openReading"
        />
      </div>
      <UButton
        v-if="layout === 'mindmap' && (!mindmapPanelOpen || phonePanel !== 'notes')"
        ref="reopenPanelButton"
        type="button"
        class="absolute top-4 right-4 z-10 min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent shadow-md hover:bg-accent-hover"
        :class="mindmapPanelOpen ? 'flex md:hidden' : 'flex'"
        aria-label="Open the mindmap panel"
        @click="openMindmapNotes"
      >
        Notes
      </UButton>
    </div>
    <!-- Ask about a Quote. A pointer press (mouse, touch or pen) asks before the
         tap can clear the selection, and touchstart and mousedown are cancelled too
         so iOS keeps the selection; a keyboard click covers the rest. On a phone it
         is a bar above the bottom safe area, clear of the native selection menu,
         and above Practice's Run and Submit bar while that shows. -->
    <div
      v-if="askButton && isPhone"
      class="fixed inset-x-0 z-30 px-3 pt-2"
      :class="askBarLift ? 'pb-2' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'"
      :style="{ bottom: `${askBarLift}px` }"
    >
      <button
        type="button"
        aria-label="Ask the Teacher agent about the selection"
        class="flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-4 text-base hover:bg-accent-hover font-medium text-on-accent shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        @pointerdown.prevent="askQuote"
        @touchstart.prevent
        @mousedown.prevent
        @click="onAskClick"
      >
        Ask the Teacher agent
      </button>
    </div>
    <button
      v-else-if="askButton"
      ref="askButtonEl"
      type="button"
      aria-label="Ask the Teacher agent about the selection"
      class="fixed z-30 min-h-11 rounded-full bg-accent px-3 text-sm font-medium text-on-accent shadow-md hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      :style="{ left: `${askButtonPosition?.x ?? 0}px`, top: `${askButtonPosition?.y ?? 0}px` }"
      @pointerdown.prevent="askQuote"
      @touchstart.prevent
      @mousedown.prevent
      @click="onAskClick"
    >
      Ask
    </button>
  </main>
</template>
