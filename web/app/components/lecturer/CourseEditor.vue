<script setup lang="ts">
import { messageFrom } from '../../admin/message'
import type { CourseSpec } from '../../../server/course'
import type { MaterialBlock } from '#shared/turn'
import type { ExtraMaterialStatus, ExtraMaterialStatuses } from '#shared/lecturer'
import { materialSearch } from '~/lecturer/material-search'
import { coursePreview } from '#shared/course-preview'
import { shrinkImage } from '../../utils/shrink-image'
import CoursePreviewPanel from './CoursePreviewPanel.vue'
import PdfViewer from '../workspace/PdfViewer.vue'
import CourseOutline from './CourseOutline.vue'
import SyllabusEditor from './SyllabusEditor.vue'
import SyllabusPanel from '../workspace/SyllabusPanel.vue'
import AssistantPanel from './AssistantPanel.vue'
import CourseChat from './CourseChat.vue'
import ChangeMarks from './ChangeMarks.vue'
import CourseIssuesList from './CourseIssuesList.vue'
import type { AssistantReply, AssistantScan, VerifiedIssue } from '#shared/assistant'
import { useAssistantPanel } from '~/lecturer/assistant-panel'
import { changeMarks, nameClass, rowMarks, same } from '~/lecturer/change-marks'
import { publishVerdict } from '~/lecturer/course-checks'
import { useCourseChat } from '~/lecturer/course-chat'
import { useCourseIssues, type CheckedCourse, type ShownSuggestion } from '~/lecturer/course-issues'
import { removeBlock, restoreBlock, useUndoOffer, type RemovedBlock } from '~/lecturer/block-undo'
import { editorSteps, itemLabel, moveItem, newBlock, newBlocks, panelOutOfView, placeholderImageUrl, renamePart, stepGaps, stepOfItem, totalGaps, type EditorStep } from '~/lecturer/course-editor'

type Editable<T> = T extends readonly (infer Item)[]
  ? Editable<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Editable<T[Key]> }
    : T

// The Course editor: an outline of the course on the left, and on the right the course details
// or one module, edited a step at a time (Details, Materials, Quiz, Exercises, Hints). Back and
// Next walk the steps and then on to the next module, so the whole course can be edited in order.
// The panel's Edit | Preview switch shows the chosen module as a student meets it instead, built
// from the draft being edited, so the preview always matches what is on screen, unsaved changes
// included; from the course details it shows the Syllabus. The outline chooses the module in both views; on a phone it is a sheet behind a
// Select module button, so the panel sits right under it.
// Change marks compare the draft with the published course, and the Assistant panel holds the
// Course issues; Publish runs the fixed checks first and stops on any (ADR 0030).
const props = defineProps<{ courseId: string }>()

const spec = ref<Editable<CourseSpec> | null>(null)
// The module open on the right; empty for the course details.
const moduleId = ref('')
const step = ref<EditorStep>('details')
const view = ref<'edit' | 'preview'>('edit')
const views = [
  { key: 'edit', label: 'Edit', icon: 'i-lucide-pencil' },
  { key: 'preview', label: 'Preview', icon: 'i-lucide-eye' },
] as const
const message = ref('')
const errorMessage = ref('')
const busy = ref(false)
const hasDraft = ref(false)
const lastSaved = ref<Date | null>(null)

// What was last loaded or saved, so the editor knows when there are edits to lose.
const savedSnapshot = ref('')
const current = computed(() => spec.value === null ? '' : JSON.stringify(spec.value))
const dirty = computed(() => spec.value !== null && current.value !== savedSnapshot.value)

const selectedIndex = computed(() => spec.value?.modules.findIndex(module => module.id === moduleId.value) ?? -1)
const selected = computed(() => spec.value?.modules[selectedIndex.value] ?? null)
const steps = computed(() => selected.value?.content ? editorSteps : editorSteps.slice(0, 1))
const gaps = computed(() => selected.value && spec.value ? stepGaps(selected.value, spec.value.parts) : null)

// The published course, to mark how the draft differs from it.
const published = shallowRef<CourseSpec | null>(null)
const marks = computed(() => spec.value && published.value ? changeMarks(spec.value as CourseSpec, published.value) : { course: null, modules: {} })

const assistant = useAssistantPanel()
const dock = useAssistantDock()
const issues = useCourseIssues(
  () => spec.value as unknown as CheckedCourse | null,
  async () => (await import('~/python/browser-runner')).createPythonRunner(),
  ({ outline, module }, signal) => $fetch<AssistantScan>('/api/lecturer/assistant', { method: 'POST', body: { action: 'scan', courseId: props.courseId, outline, module }, signal }),
)
// Held here, not in the panel, which is gone while closed.
const chat = useCourseChat({
  courseId: props.courseId,
  modules: () => (spec.value as unknown as CheckedCourse | null)?.modules ?? [],
  openId: () => moduleId.value,
  send: (request, signal) => $fetch<AssistantReply>('/api/lecturer/assistant', { method: 'POST', body: request, signal }),
  checkSolution: issues.checkSolution,
})
const suggestedModules = computed(() => new Set(issues.suggestions.value.map(suggestion => suggestion.moduleId)))
const issueModules = computed(() => new Set(issues.issues.value.map(issue => issue.moduleId)))

// The outline in course order, with a part heading wherever the part changes.
const outline = computed(() => (spec.value?.modules ?? []).map((module, index, modules) => ({
  module,
  number: index + 1,
  heading: index === 0 || modules[index - 1]!.part !== module.part ? module.part : null,
  gaps: totalGaps(module, spec.value!.parts),
  orphan: !spec.value!.parts.includes(module.part),
  change: marks.value.modules[module.id] ?? null,
  issue: issueModules.value.has(module.id),
  suggestion: suggestedModules.value.has(module.id),
})))
// The open module's marks, or the course details', for the phone's module picker.
const openMarks = computed(() => ({
  change: selected.value ? marks.value.modules[selected.value.id] ?? null : marks.value.course,
  issue: selected.value ? issueModules.value.has(selected.value.id) : false,
  suggestion: selected.value ? suggestedModules.value.has(selected.value.id) : false,
}))
const modulesInPart = (part: string) => spec.value?.modules.filter(module => module.part === part).length ?? 0

onMounted(load)

async function load(): Promise<boolean> {
  errorMessage.value = ''
  try {
    const draft = await $fetch<CourseSpec | null>(`/api/lecturer/spec?courseId=${props.courseId}&draft=1`, { responseType: 'json' })
    hasDraft.value = draft !== null
    published.value = await $fetch<CourseSpec>(`/api/lecturer/spec?courseId=${props.courseId}`, { responseType: 'json' })
    // A publish reads back what is on screen: keeping it keeps the blocks that suggestions follow.
    const loaded = draft ?? published.value
    if (!spec.value || !same(spec.value, loaded)) spec.value = structuredClone(loaded) as Editable<CourseSpec>
    savedSnapshot.value = JSON.stringify(spec.value)
    if (moduleId.value && !spec.value.modules.some(module => module.id === moduleId.value)) moduleId.value = ''
    if (!moduleId.value) moduleId.value = spec.value.modules[0]?.id ?? ''
    if (!spec.value.extraMaterials?.some(file => file.url === viewing.value)) viewing.value = spec.value.extraMaterials?.[0]?.url ?? ''
    statusChecks = 0
    checkSearch()
    return true
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? `The course could not be loaded: ${error.message}` : 'The course could not be loaded.'
    return false
  }
}

async function save(event: 'save' | 'publish' | 'discard') {
  if (!spec.value || busy.value) return
  if (event === 'discard' && !confirm('Discard the draft? Every unpublished edit is lost and the editor goes back to the published course.')) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    if (event === 'publish' && !await passesChecks()) return
    // Publishing sends what is on screen: save it first, so unsaved edits are never lost.
    if (event !== 'discard') {
      const sent = JSON.stringify(spec.value)
      await $fetch('/api/lecturer/spec', { method: 'POST', body: { event: 'save', spec: spec.value } })
      hasDraft.value = true
      savedSnapshot.value = sent
      lastSaved.value = new Date()
      message.value = 'Draft saved.'
    }
    if (event !== 'save') await $fetch('/api/lecturer/spec', { method: 'POST', body: { event } })
    // The message states what the server did; a failed reload adds its own error beside it.
    message.value = event === 'publish' ? 'Published. Students now see this version.' : event === 'discard' ? 'Draft discarded.' : 'Draft saved.'
    if (event !== 'save') await load()
    if (event === 'discard') replacedDraft()
  }
  catch (error) {
    errorMessage.value = messageFrom(error, 'The draft could not be saved.')
  }
  finally {
    busy.value = false
  }
}

const checkingToPublish = ref(false)

// Runs the fixed checks over the whole draft, scanned or not, then asks to publish. No model is
// asked.
async function passesChecks(): Promise<boolean> {
  const checked = current.value
  checkingToPublish.value = true
  const report = await issues.scan(spec.value!.modules.map(module => module.id)).finally(() => { checkingToPublish.value = false })
  if (!report) {
    message.value = 'Not published: the check was cancelled.'
    return false
  }
  const verdict = publishVerdict(report)
  if (!verdict.allowed) {
    assistant.tab.value = 'issues'
    dock.collapsed.value = false
    assistant.sheetOpen.value = true
    errorMessage.value = `Not published: fix what is listed under Issues first (${report.issues.length}).`
    return false
  }
  if (current.value !== checked) {
    errorMessage.value = 'The course changed while it was being checked. Press Publish again.'
    return false
  }
  return confirm(`${verdict.warning ? `${verdict.warning} ` : ''}Publish this course? Students see the new version straight away.`)
}

function scan(whole: boolean) {
  const ids = whole ? spec.value!.modules.map(module => module.id) : [moduleId.value]
  issues.scan(ids, { suggest: true }).catch(() => { errorMessage.value = 'The course could not be checked.' })
}

function openIssue(issue: VerifiedIssue | ShownSuggestion) {
  view.value = 'edit'
  openModule(issue.moduleId, stepOfItem(issue.item.kind))
}

// Sends the question in the chat, or leaves it in the box while another is being answered.
function ask(question: string) {
  assistant.tab.value = 'chat'
  if (chat.asking.value === null) chat.send(question)
  else chat.input.value ||= question
}

function suggestFix(issue: VerifiedIssue | ShownSuggestion) {
  openIssue(issue)
  const item = 'rule' in issue ? '' : `${itemLabel(spec.value!.modules.find(module => module.id === issue.moduleId)!, issue.item)}: `
  ask(`Suggest a fix for this. ${item}${issue.text}`)
}

function askAgain(id: string, question: string) {
  const module = spec.value?.modules.find(candidate => candidate.id === id)
  if (id && !module) return
  openModule(id, step.value)
  if (!module?.content) step.value = 'details'
  ask(question)
}

// Discarding or importing replaces the draft: its issues go, and the chat's edits no longer
// apply. Publishing keeps what was on screen, and so keeps both.
function replacedDraft() {
  issues.reset()
  chat.newDraft()
}

const importInput = useTemplateRef<HTMLInputElement>('importInput')

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (dirty.value && !confirm('Importing replaces the draft, and your unsaved edits are lost. Import anyway?')) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    await $fetch('/api/lecturer/spec', { method: 'POST', body: await file.text() })
    message.value = 'Imported into the draft.'
    await load()
    replacedDraft()
  }
  catch (error) {
    errorMessage.value = messageFrom(error, 'That file is not a course spec.')
  }
  finally {
    busy.value = false
  }
}

function download(href: string) {
  const link = document.createElement('a')
  link.href = href
  link.download = `${props.courseId}.json`
  link.click()
}

const moreActions = computed(() => [
  [
    { label: 'Import JSON into the draft', icon: 'i-lucide-upload', onSelect: () => importInput.value?.click() },
    { label: 'Export published', icon: 'i-lucide-download', onSelect: () => download(`/api/lecturer/spec?courseId=${props.courseId}`) },
    ...(hasDraft.value
      ? [{ label: 'Export draft', icon: 'i-lucide-file-down', onSelect: () => download(`/api/lecturer/spec?courseId=${props.courseId}&draft=1&download=1`) }]
      : []),
  ],
  [
    { label: 'Discard draft', icon: 'i-lucide-trash-2', color: 'error' as const, disabled: !hasDraft.value && !dirty.value, onSelect: () => save('discard') },
  ],
])

// Leaving with unsaved edits asks first: another tab of the lecturer page, another page, or
// closing the browser tab.
const leaveQuestion = 'You have unsaved edits in the Course editor. Leave without saving them?'
onBeforeRouteUpdate(() => !dirty.value || confirm(leaveQuestion))
onBeforeRouteLeave(() => !dirty.value || confirm(leaveQuestion))
function beforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value) return
  event.preventDefault()
}
// Ctrl or Cmd and S saves the draft, as in most editors.
function onKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    save('save')
  }
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  window.removeEventListener('keydown', onKey)
})

const status = computed(() => {
  if (dirty.value) return { label: 'Unsaved changes', class: 'bg-amber-100 text-amber-900' }
  if (hasDraft.value) return { label: 'Draft saved, not published', class: 'bg-brand-100 text-brand-800' }
  return { label: 'Published', class: 'bg-emerald-100 text-emerald-800' }
})
const savedTime = new Intl.DateTimeFormat('en', { timeStyle: 'short' })

// ---- Walking the course

// Choosing a module or step brings the panel's top into view when it is hidden, above under the
// pinned header and save bar, or below the screen.
// The panel's scroll margin, set in CSS, is how much the pinned bars cover.
const panelTop = useTemplateRef<HTMLElement>('panelTop')
function scrollToPanel() {
  nextTick(() => {
    const top = panelTop.value
    if (!top) return
    const clearance = Number.parseFloat(getComputedStyle(top).scrollMarginTop) || 0
    if (!panelOutOfView(top.getBoundingClientRect().top, clearance, window.innerHeight)) return
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    top.scrollIntoView({ block: 'start', behavior: instant ? 'instant' : 'smooth' })
  })
}

function openModule(id: string, at: EditorStep = 'details') {
  moduleId.value = id
  step.value = at
  scrollToPanel()
}

// The phone's outline sheet; choosing from it, or adding a module, closes it on the panel.
const outlineOpen = ref(false)
function chooseFromOutline(id: string, hasContent: boolean) {
  outlineOpen.value = false
  openModule(id, hasContent ? step.value : 'details')
}
function addFromOutline() {
  outlineOpen.value = false
  addModule()
}

function showView(key: 'edit' | 'preview') {
  view.value = key
  scrollToPanel()
}

// The chosen module as a student meets it, from the draft as it stands. Built only while shown.
const previewModule = computed(() => {
  if (view.value !== 'preview' || !spec.value || !selected.value) return null
  return coursePreview(spec.value as CourseSpec, true).modules[selectedIndex.value] ?? null
})

// The Syllabus as a student meets it, from the same draft.
const syllabusModules = computed(() => (spec.value?.modules ?? []).map(({ id, name, part, summary, content }) => ({ id, name, part, summary, available: content !== undefined })))

function openStep(key: EditorStep) {
  step.value = key
  scrollToPanel()
}

// Where Back and Next lead from here: the step before or after, or across into the module
// before or after, with the course details before the first module.
const previous = computed(() => {
  if (!selected.value) return null
  const at = steps.value.findIndex(item => item.key === step.value)
  if (at > 0) return { label: steps.value[at - 1]!.label, go: () => openStep(steps.value[at - 1]!.key) }
  const before = spec.value!.modules[selectedIndex.value - 1]
  if (before) return { label: before.name, go: () => openModule(before.id, before.content ? 'hints' : 'details') }
  return { label: 'Course, syllabus and files', go: () => openModule('') }
})
const next = computed(() => {
  if (!spec.value) return null
  if (!selected.value) {
    const first = spec.value.modules[0]
    return first ? { label: first.name, go: () => openModule(first.id) } : null
  }
  const at = steps.value.findIndex(item => item.key === step.value)
  if (at < steps.value.length - 1) return { label: steps.value[at + 1]!.label, go: () => openStep(steps.value[at + 1]!.key) }
  const after = spec.value.modules[selectedIndex.value + 1]
  return after ? { label: after.name, go: () => openModule(after.id) } : null
})

// ---- Course details

function addPart() {
  spec.value?.parts.push(`Part ${spec.value.parts.length + 1}`)
}

function writePartName(index: number, event: Event) {
  const name = (event.target as HTMLInputElement).value.trim()
  if (!spec.value || !name) return
  if (spec.value.parts.some((part, other) => other !== index && part === name)) {
    errorMessage.value = `There is already a part called "${name}".`
    ;(event.target as HTMLInputElement).value = spec.value.parts[index]!
    return
  }
  renamePart(spec.value.parts, spec.value.modules, index, name)
}

function movePart(index: number, delta: number) {
  if (spec.value) spec.value.parts = moveItem(spec.value.parts, index, delta)
}

function removePart(index: number) {
  spec.value?.parts.splice(index, 1)
}

// ---- Modules

function addModule() {
  if (!spec.value) return
  const part = selected.value?.part ?? spec.value.parts.at(-1) ?? 'New part'
  if (!spec.value.parts.includes(part)) spec.value.parts.push(part)
  const id = `module_${crypto.randomUUID().slice(0, 8)}`
  const at = selectedIndex.value >= 0 ? selectedIndex.value + 1 : spec.value.modules.length
  spec.value.modules.splice(at, 0, { id, name: 'New module', part, summary: '', keywords: [] })
  openModule(id)
}

function moveModule(delta: number) {
  if (spec.value && selectedIndex.value >= 0) spec.value.modules = moveItem(spec.value.modules, selectedIndex.value, delta)
}

function removeModule() {
  if (!spec.value || !selected.value) return
  if (!confirm(`Remove "${selected.value.name}" from the course? This is part of the draft until you publish.`)) return
  const index = selectedIndex.value
  spec.value.modules.splice(index, 1)
  const neighbour = spec.value.modules[index] ?? spec.value.modules[index - 1]
  openModule(neighbour?.id ?? '')
}

// ---- Materials

const blockKinds = [
  { type: 'text', label: 'Text', icon: 'i-lucide-text' },
  { type: 'code', label: 'Code', icon: 'i-lucide-code' },
  { type: 'image', label: 'Image', icon: 'i-lucide-image' },
  { type: 'video', label: 'Video', icon: 'i-lucide-video' },
] as const
const blockKind = (type: MaterialBlock['type']) => blockKinds.find(kind => kind.type === type)!

function addBlock(type: MaterialBlock['type']) {
  const content = selected.value?.content
  if (!content) return
  content.materials.push(newBlock(type))
}

function moveBlock(index: number, delta: number) {
  const content = selected.value?.content
  if (content) content.materials = moveItem(content.materials, index, delta)
}

// Removing a block happens at once, with an Undo offer where it was. Undo puts it back in
// place; the offer ends after ten seconds or at the next edit.
const undo = useUndoOffer<RemovedBlock>(() => current.value)
const undoId = useId()
const blockId = (index: number) => `${undoId}-block-${index}`
// Where the Undo offer shows in the open module's materials, or -1 when it belongs elsewhere.
const undoAt = computed(() => {
  const removed = undo.offer.value
  const materials = selected.value?.content?.materials
  if (!removed || !materials || step.value !== 'materials' || removed.moduleId !== selected.value?.id) return -1
  return Math.min(removed.index, materials.length)
})

function removeMaterial(index: number) {
  const module = selected.value
  if (!module?.content) return
  const removed = removeBlock(module.content.materials, index, module.id)
  if (!removed) return
  undo.open(removed)
  nextTick(() => document.getElementById(undoId)?.focus())
}

function undoRemoval() {
  const removed = undo.take()
  const materials = spec.value?.modules.find(module => module.id === removed?.moduleId)?.content?.materials
  if (!removed || !materials) return
  restoreBlock(materials, removed)
  nextTick(() => document.getElementById(blockId(Math.min(removed.index, materials.length - 1)))?.focus())
}

async function uploadImage(event: Event, block: Extract<MaterialBlock, { type: 'image' }>) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    const image = await shrinkImage(file)
    const { url } = await $fetch<{ url: string }>('/api/lecturer/image', { method: 'POST', body: { courseId: props.courseId, image } })
    block.url = url
    // The starter is not a description: empty it, so saving asks for a real one.
    if (block.alt === newBlocks.image.alt) block.alt = ''
    message.value = 'Image uploaded. Describe it for students who cannot see it, then save.'
  }
  catch (error) {
    errorMessage.value = messageFrom(error, 'The image could not be uploaded.')
  }
  finally {
    busy.value = false
  }
}

// ---- Extra Materials

// The PDF open in the editor's viewer, or '' for none. The first file opens with the course.
const viewing = ref('')

async function uploadMaterial(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !spec.value) return
  errorMessage.value = ''
  message.value = ''
  if (file.type !== 'application/pdf' || file.size > 4 * 1024 * 1024) {
    errorMessage.value = 'Use a PDF of 4 MB or smaller.'
    return
  }
  busy.value = true
  try {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    const { url } = await $fetch<{ url: string }>('/api/lecturer/image', { method: 'POST', body: { courseId: props.courseId, image: { contentType: file.type, base64 } } })
    spec.value.extraMaterials = [...spec.value.extraMaterials ?? [], { title: file.name.replace(/\.pdf$/i, ''), url }]
    viewing.value = url
    message.value = 'File uploaded. Save the draft, then publish for students to see it.'
  }
  catch (error) {
    errorMessage.value = messageFrom(error, 'The file could not be uploaded.')
  }
  finally {
    busy.value = false
  }
}

function removeExtraMaterial(index: number) {
  spec.value?.extraMaterials?.splice(index, 1)
}

// ---- Whether the Teacher can search each published file

const searchStatus = ref<ExtraMaterialStatus[] | null>(null)
// The file being sent for another try.
const retrying = ref('')
// A file is indexed after the reply to Publish, so a file not indexed yet is asked about again
// for a few minutes.
let statusChecks = 0
let statusTimer: ReturnType<typeof setTimeout> | undefined
let closed = false

async function checkSearch(retry?: string) {
  clearTimeout(statusTimer)
  try {
    const { files } = retry === undefined
      ? await $fetch<ExtraMaterialStatuses>(`/api/lecturer/materials?courseId=${props.courseId}`)
      : await $fetch<ExtraMaterialStatuses>('/api/lecturer/materials', { method: 'POST', body: { courseId: props.courseId, url: retry } })
    searchStatus.value = files
    clearTimeout(statusTimer)
    if (!closed && files.some(file => file.status === 'pending') && ++statusChecks < 75) statusTimer = setTimeout(checkSearch, 4000)
  }
  catch (error) {
    // Without an answer the editor says nothing about search; only a retry the lecturer asked for is reported.
    if (retry !== undefined) errorMessage.value = messageFrom(error, 'The file could not be tried again.')
  }
}

async function retrySearch(url: string) {
  errorMessage.value = ''
  retrying.value = url
  statusChecks = 0
  await checkSearch(url)
  retrying.value = ''
}

onBeforeUnmount(() => {
  closed = true
  clearTimeout(statusTimer)
})

// ---- Feedback

type ChoiceFeedback = Partial<Record<0 | 1 | 2 | 3, string>>

// Emptying the box clears the feedback, so a saved draft never carries a blank
// value the parser would refuse.
function writeTestFeedback(test: { feedback?: string }, event: Event) {
  const value = (event.target as HTMLTextAreaElement).value
  if (value.trim() === '') delete test.feedback
  else test.feedback = value
}

function writeChoiceFeedback(question: { choiceFeedback?: ChoiceFeedback }, index: number, event: Event) {
  const value = (event.target as HTMLTextAreaElement).value
  const key = index as 0 | 1 | 2 | 3
  const feedback: ChoiceFeedback = { ...question.choiceFeedback }
  if (value.trim() === '') delete feedback[key]
  else feedback[key] = value
  if (Object.keys(feedback).length === 0) delete question.choiceFeedback
  else question.choiceFeedback = feedback
}

function choiceFeedbackFor(question: { choiceFeedback?: ChoiceFeedback }, index: number): string {
  return question.choiceFeedback?.[index as 0 | 1 | 2 | 3] ?? ''
}

const hintLabels = ['A gentle nudge', 'A clearer pointer', 'Closest to the answer']

const field = 'w-full min-w-0 rounded-md border border-default bg-default px-3 text-base/6 text-default placeholder:text-ink-400 focus:border-brand-500 md:text-sm/5'
const inputClass = `${field} min-h-11 md:min-h-9`
const areaClass = `${field} py-2`
const codeClass = `${field} py-2 font-mono bg-ink-50`
const labelClass = 'flex flex-col gap-1.5'
const labelText = 'text-sm font-medium text-ink-800'
const helpText = 'text-xs text-muted'
const iconButton = 'inline-flex size-11 items-center justify-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-highlighted disabled:pointer-events-none disabled:opacity-30 md:size-8'
const viewButton = 'inline-flex min-h-11 w-20 shrink-0 items-center justify-center gap-1.5 rounded-md border border-default text-sm font-medium text-highlighted hover:bg-ink-50 md:min-h-9'
const stepperArrow = 'flex w-11 shrink-0 items-center justify-center text-ink-700 transition-colors hover:bg-ink-50 hover:text-highlighted disabled:pointer-events-none disabled:text-ink-300 md:w-9'
const card = 'flex flex-col gap-4 rounded-xl border border-default bg-default p-4 shadow-xs md:p-5'
</script>

<template>
  <p v-if="!spec && errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
  <PageLoading v-else-if="!spec" label="Opening the course editor" />
  <section v-else class="course-editor flex flex-col gap-6" aria-label="Course editor">
    <!-- The action bar stays in view under the header, so saving is never a scroll away. Its
         height is fixed in CSS (two rows below md, one from md), so the panel can clear it. -->
    <div class="course-editor-save-bar sticky top-(--pinned-header-height) z-20 -mx-4 -mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default bg-muted/95 px-4 py-3 backdrop-blur md:-mx-8 md:-mt-8 md:px-8">
      <div class="flex h-6 min-w-0 basis-full items-center gap-x-3 md:flex-1">
        <!-- A span, not a p: the global p { text-wrap: pretty } would undo truncate's nowrap. -->
        <span class="min-w-0 truncate text-sm font-semibold text-highlighted">{{ spec.title || 'Untitled course' }}</span>
        <span class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap" :class="status.class" role="status">
          <span class="size-1.5 rounded-full bg-current" aria-hidden="true" />
          {{ status.label }}
        </span>
        <span v-if="lastSaved && !dirty" class="hidden min-w-0 truncate text-xs text-muted sm:inline">Saved at {{ savedTime.format(lastSaved) }}</span>
      </div>
      <!-- Save draft and Publish share the row on a phone; the menu of rarer actions comes last. A
           disabled button goes plain grey, so a faded Publish doesn't still read as the main action. -->
      <div class="flex w-full items-center gap-2 md:w-auto">
        <input ref="importInput" type="file" accept="application/json,.json" class="sr-only" tabindex="-1" aria-hidden="true" @change="importFile">
        <button
          type="button"
          class="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-default bg-default px-2 text-sm font-medium whitespace-nowrap text-highlighted sm:gap-2 sm:px-3 hover:bg-ink-50 disabled:pointer-events-none disabled:border-ink-200 disabled:bg-transparent disabled:text-ink-400 md:min-h-9 md:flex-none"
          :disabled="busy || !dirty"
          title="Save draft (Ctrl+S)"
          @click="save('save')"
        >
          <UIcon name="i-lucide-save" class="size-4" aria-hidden="true" />
          Save draft
        </button>
        <button
          type="button"
          class="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md bg-accent px-2 text-sm font-medium whitespace-nowrap text-on-accent sm:gap-2 sm:px-4 shadow-xs hover:bg-accent-hover disabled:pointer-events-none disabled:bg-ink-200 disabled:text-ink-500 disabled:shadow-none md:min-h-9 md:flex-none"
          :disabled="busy || (!dirty && !hasDraft)"
          @click="save('publish')"
        >
          <UIcon name="i-lucide-send" class="size-4" aria-hidden="true" />
          Publish
        </button>
        <!-- Opens the sheet; from xl the Assistant is docked on the right instead. Icon only on a
             phone, so Save draft and Publish keep their room. -->
        <button
          type="button"
          class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border border-default bg-default px-3 text-sm font-medium text-highlighted hover:bg-ink-50 md:min-h-9 xl:hidden"
          aria-haspopup="dialog"
          :aria-expanded="assistant.sheetOpen.value"
          @click="assistant.sheetOpen.value = true"
        >
          <UIcon name="i-lucide-sparkles" class="size-4" aria-hidden="true" />
          <span class="max-sm:sr-only">Assistant</span>
        </button>
        <UDropdownMenu :items="moreActions" :content="{ align: 'end' }">
          <button type="button" :class="iconButton" class="shrink-0 border border-default bg-default" aria-label="More course actions" :disabled="busy">
            <UIcon name="i-lucide-ellipsis" class="size-5" aria-hidden="true" />
          </button>
        </UDropdownMenu>
      </div>
    </div>

    <div v-if="checkingToPublish" class="-mt-2 flex items-center justify-between gap-3">
      <p role="status" class="min-w-0 text-sm text-muted">Checking the course before publishing… {{ issues.progress.value?.done ?? 0 }} of {{ spec.modules.length }} modules done</p>
      <button type="button" class="inline-flex min-h-11 shrink-0 items-center rounded-md border border-default bg-default px-3 text-sm font-medium text-highlighted hover:bg-ink-50 md:min-h-9" @click="issues.cancel">Cancel</button>
    </div>
    <p v-if="message" role="status" class="-mt-2 text-sm text-emerald-800">{{ message }}</p>
    <p v-if="errorMessage" role="alert" class="-mt-2 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
      <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {{ errorMessage }}
    </p>

    <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <!-- On a phone the outline is a sheet behind the module picker, so the panel isn't pushed
           below a screen of module names: pick a module (or scroll to Add module), and the sheet
           closes on the editor and preview. From lg it sits beside the panel. -->
      <div class="min-w-0 lg:hidden">
        <!-- The open module: its number, its part and its name, the whole card the button that
             opens the outline. -->
        <button
          type="button"
          class="flex w-full items-center gap-3 rounded-xl border border-default bg-default p-3 text-left shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/50"
          aria-haspopup="dialog"
          :aria-label="`Select module. Open: ${selected ? `module ${selectedIndex + 1} of ${spec.modules.length}, ${selected.name || 'Untitled module'}` : 'course, syllabus and files'}${rowMarks(openMarks.change, openMarks.issue).map(mark => `. ${mark.label}`).join('')}${openMarks.suggestion && !openMarks.issue ? '. Has suggestions' : ''}`"
          @click="outlineOpen = true"
        >
          <span class="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg bg-brand-50 text-brand-800">
            <template v-if="selected">
              <span class="text-base/5 font-semibold tabular-nums">{{ selectedIndex + 1 }}</span>
              <span class="text-[0.625rem]/3 text-brand-700 tabular-nums">of {{ spec.modules.length }}</span>
            </template>
            <UIcon v-else name="i-lucide-settings-2" class="size-5" aria-hidden="true" />
          </span>
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-xs font-medium tracking-wide text-ink-500 uppercase">{{ selected ? selected.part : 'Course' }}</span>
            <span class="line-clamp-2 text-sm/5 font-semibold [overflow-wrap:anywhere]" :class="nameClass(openMarks.change, openMarks.issue) || 'text-highlighted'">{{ selected ? selected.name || 'Untitled module' : 'Course, syllabus and files' }}</span>
          </span>
          <ChangeMarks :change="openMarks.change" :issue="openMarks.issue" :suggestion="openMarks.suggestion" />
          <span class="grid size-8 shrink-0 place-items-center rounded-full border border-default text-ink-500">
            <UIcon name="i-lucide-chevron-down" class="size-4" aria-hidden="true" />
          </span>
        </button>
        <UDrawer v-model:open="outlineOpen" title="Course outline" description="Choose a module to edit or preview, or add one at the end." :ui="{ body: 'p-2' }">
          <template #body>
            <nav aria-label="Course outline">
              <CourseOutline :items="outline" :course-change="marks.course" :module-id="moduleId" :details-open="!selected" @choose="chooseFromOutline" @add="addFromOutline" />
            </nav>
          </template>
        </UDrawer>
      </div>
      <nav class="hidden rounded-xl border border-default bg-default p-2 shadow-xs lg:sticky lg:top-[calc(var(--pinned-header-height)+var(--save-bar-height)+1.25rem)] lg:block lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto" aria-label="Course outline">
        <CourseOutline :items="outline" :course-change="marks.course" :module-id="moduleId" :details-open="!selected" @choose="chooseFromOutline" @add="addFromOutline" />
      </nav>

      <div ref="panelTop" class="course-editor-panel @container flex min-w-0 flex-col gap-6">
        <!-- The switch sits on the panel it changes; on a phone it spans the width under the picker. -->
        <div class="-mt-3 flex rounded-lg border border-default bg-default p-1 shadow-xs lg:mt-0 lg:inline-flex lg:self-start" role="group" aria-label="Editor view">
          <button
            v-for="item in views"
            :key="item.key"
            type="button"
            class="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-4 text-sm transition-colors md:min-h-8 lg:flex-none"
            :class="view === item.key ? 'bg-brand-50 font-medium text-brand-800' : 'text-ink-700 hover:bg-ink-50'"
            :aria-pressed="view === item.key"
            @click="showView(item.key)"
          >
            <UIcon :name="item.icon" class="size-4" aria-hidden="true" />
            {{ item.label }}
          </button>
        </div>

        <!-- Preview: the chosen module as a student meets it -->
        <template v-if="view === 'preview' && selected">
          <header>
            <p class="text-xs font-medium tracking-wide text-ink-500 uppercase max-lg:sr-only">Preview · Module {{ selectedIndex + 1 }} of {{ spec.modules.length }} · {{ selected.part }}</p>
            <h2 class="text-xl font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere] max-lg:sr-only">{{ selected.name || 'Untitled module' }}</h2>
            <p class="mt-1 text-sm text-muted max-lg:mt-0">
              As a student sees it{{ dirty ? ', with your unsaved changes' : '' }}. Nothing here is saved, and no agent takes part.
            </p>
          </header>
          <CoursePreviewPanel v-if="previewModule" :module="previewModule" />
        </template>

        <!-- Preview: the Syllabus as a student meets it -->
        <template v-else-if="view === 'preview'">
          <p class="text-sm text-muted">
            The Syllabus as a student sees it{{ dirty ? ', with your unsaved changes' : '' }}. Its topics are the names and summaries of your modules.
          </p>
          <div class="overflow-hidden rounded-xl border border-default shadow-xs">
            <SyllabusPanel preview :course="spec.title" :description="spec.description" :modules="syllabusModules" :mastery-threshold="spec.masteryThreshold" />
          </div>
        </template>

        <!-- Course details -->
        <template v-else-if="!selected">
          <header class="max-lg:sr-only">
            <p class="text-xs font-medium tracking-wide text-ink-500 uppercase">Course</p>
            <h2 class="text-xl font-semibold tracking-tight text-highlighted">Course, syllabus and files</h2>
          </header>
          <div :class="card">
            <label :class="labelClass">
              <span :class="labelText">Course title</span>
              <input v-model="spec.title" :class="inputClass">
            </label>
          </div>
          <SyllabusEditor v-model="spec.description" :class="card" />
          <div :class="card">
            <div>
              <h3 class="text-base font-semibold text-highlighted">Extra Materials</h3>
              <p :class="helpText">PDFs students read beside the modules, up to 4 MB each. The Teacher agent can search a file after you publish it.</p>
            </div>
            <p v-if="!spec.extraMaterials?.length" class="text-sm text-muted">No files yet.</p>
            <ol v-else class="flex flex-col gap-4">
              <li v-for="(material, index) in spec.extraMaterials" :key="material.url" class="flex min-w-0 flex-col gap-2">
                <div class="flex min-w-0 items-center gap-2">
                  <input v-model="material.title" :class="inputClass" :aria-label="`File ${index + 1} title`">
                  <button type="button" :class="viewButton" :aria-label="`${viewing === material.url ? 'Hide' : 'View'} file ${index + 1}`" :aria-expanded="viewing === material.url" @click="viewing = viewing === material.url ? '' : material.url">
                    <UIcon :name="viewing === material.url ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-4" aria-hidden="true" />
                    {{ viewing === material.url ? 'Hide' : 'View' }}
                  </button>
                  <button type="button" :class="iconButton" :aria-label="`Remove file ${index + 1}`" @click="removeExtraMaterial(index)">
                    <UIcon name="i-lucide-trash-2" class="size-4" aria-hidden="true" />
                  </button>
                </div>
                <template v-for="search in [materialSearch(searchStatus, material.url)]" :key="0">
                  <div v-if="search" class="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3" role="status">
                    <p class="min-w-0 text-xs [overflow-wrap:anywhere]" :class="search.class">
                      <span class="font-medium">{{ search.text }}</span>
                      <span v-if="search.detail" class="ml-1">{{ search.detail }}</span>
                    </p>
                    <button
                      v-if="search.retry"
                      type="button"
                      class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-default bg-default px-3 text-sm font-medium text-highlighted hover:bg-ink-50 disabled:pointer-events-none disabled:opacity-50 md:min-h-8"
                      :disabled="retrying !== ''"
                      :aria-label="`Retry file ${index + 1}`"
                      @click="retrySearch(material.url)"
                    >
                      <UIcon name="i-lucide-rotate-cw" class="size-4" aria-hidden="true" />
                      Retry
                    </button>
                  </div>
                </template>
                <div v-if="viewing === material.url" class="max-h-[70dvh] min-w-0 overflow-y-auto rounded-lg bg-ink-100 p-3">
                  <PdfViewer :src="material.url" />
                </div>
              </li>
            </ol>
            <label class="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-default bg-default px-3 text-sm font-medium text-highlighted hover:bg-ink-50 focus-within:ring-2 focus-within:ring-brand-500 sm:w-auto sm:self-start md:min-h-9">
              <UIcon name="i-lucide-upload" class="size-4" aria-hidden="true" />
              Upload PDF
              <input type="file" accept="application/pdf" class="sr-only" :disabled="busy" @change="uploadMaterial">
            </label>
          </div>
          <div :class="card">
            <div>
              <h3 class="text-base font-semibold text-highlighted">Parts</h3>
              <p :class="helpText">Parts group modules on the student's roadmap. Renaming a part keeps its modules in it.</p>
            </div>
            <ol class="flex flex-col gap-2">
              <li v-for="(part, index) in spec.parts" :key="`${index}-${part}`" class="flex items-center gap-2">
                <span class="w-6 shrink-0 text-right text-sm tabular-nums text-ink-500">{{ index + 1 }}</span>
                <input :value="part" :class="inputClass" :aria-label="`Part ${index + 1} name`" @change="writePartName(index, $event)">
                <span class="hidden shrink-0 text-xs whitespace-nowrap text-muted sm:inline">{{ modulesInPart(part) }} {{ modulesInPart(part) === 1 ? 'module' : 'modules' }}</span>
                <button type="button" :class="iconButton" :disabled="index === 0" :aria-label="`Move part ${index + 1} up`" @click="movePart(index, -1)">
                  <UIcon name="i-lucide-arrow-up" class="size-4" aria-hidden="true" />
                </button>
                <button type="button" :class="iconButton" :disabled="index === spec.parts.length - 1" :aria-label="`Move part ${index + 1} down`" @click="movePart(index, 1)">
                  <UIcon name="i-lucide-arrow-down" class="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  :class="iconButton"
                  :disabled="modulesInPart(part) > 0"
                  :aria-label="`Remove part ${index + 1}`"
                  :title="modulesInPart(part) > 0 ? 'Move its modules to another part first' : 'Remove part'"
                  @click="removePart(index)"
                >
                  <UIcon name="i-lucide-trash-2" class="size-4" aria-hidden="true" />
                </button>
              </li>
            </ol>
            <button type="button" class="inline-flex min-h-11 w-fit items-center gap-2 rounded-md px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 md:min-h-9" @click="addPart">
              <UIcon name="i-lucide-plus" class="size-4" aria-hidden="true" />
              Add part
            </button>
          </div>
        </template>

        <!-- One module, a step at a time -->
        <template v-else>
          <header class="flex flex-col gap-4">
            <div class="max-lg:sr-only">
              <p class="text-xs font-medium tracking-wide text-ink-500 uppercase">Module {{ selectedIndex + 1 }} of {{ spec.modules.length }} · {{ selected.part }}</p>
              <h2 class="text-xl font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]">{{ selected.name || 'Untitled module' }}</h2>
            </div>
            <ol v-if="steps.length > 1" class="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-default bg-default p-1 shadow-xs" aria-label="Module steps">
              <li v-for="item in steps" :key="item.key" class="min-w-0">
                <button
                  type="button"
                  class="flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs whitespace-nowrap @xl:min-h-11 @xl:flex-row @xl:gap-2 @xl:px-3 @xl:text-sm md:@xl:min-h-10"
                  :class="step === item.key ? 'bg-brand-50 font-medium text-brand-800' : 'text-ink-700 hover:bg-ink-50'"
                  :aria-current="step === item.key ? 'step' : undefined"
                  @click="openStep(item.key)"
                >
                  <!-- The step's icon; a grey dot on it while the step has empty fields. -->
                  <span class="relative shrink-0">
                    <UIcon :name="item.icon" class="size-5 @xl:size-4" :class="step === item.key ? 'text-brand-700' : 'text-ink-500'" aria-hidden="true" />
                    <span v-if="gaps?.[item.key]" class="absolute -top-0.5 -right-1 size-2 rounded-full bg-ink-500 ring-2 ring-paper" aria-hidden="true" />
                  </span>
                  {{ item.label }}
                  <span v-if="gaps?.[item.key]" class="sr-only">, {{ gaps[item.key] }} empty</span>
                </button>
              </li>
            </ol>
          </header>

          <!-- Details -->
          <template v-if="step === 'details'">
            <div :class="card">
              <label :class="labelClass">
                <span :class="labelText">Module name</span>
                <input v-model="selected.name" :class="inputClass">
              </label>
              <label :class="labelClass">
                <span :class="labelText">Summary</span>
                <span :class="helpText">One line students see on the roadmap.</span>
                <textarea v-model="selected.summary" rows="2" :class="areaClass" />
              </label>
              <label :class="labelClass">
                <span :class="labelText">Part</span>
                <select v-model="selected.part" :class="inputClass">
                  <option v-if="!spec.parts.includes(selected.part)" :value="selected.part" disabled>{{ selected.part }} (not a part)</option>
                  <option v-for="part in spec.parts" :key="part" :value="part">{{ part }}</option>
                </select>
              </label>
            </div>
            <div :class="card">
              <div>
                <h3 class="text-sm font-semibold text-highlighted">Position in the course</h3>
                <p :class="helpText">Students meet modules in this order.</p>
              </div>
              <!-- Where the module sits, between the arrows that move it, and what it sits between. -->
              <div class="flex flex-col gap-2">
                <div class="flex h-11 w-full items-stretch overflow-hidden rounded-md border border-default bg-default sm:w-72 md:h-9">
                  <button type="button" :class="stepperArrow" class="border-r border-default" :disabled="selectedIndex === 0" aria-label="Move earlier" title="Move earlier" @click="moveModule(-1)">
                    <UIcon name="i-lucide-arrow-up" class="size-4" aria-hidden="true" />
                  </button>
                  <span class="flex flex-1 items-center justify-center text-sm text-ink-700 tabular-nums" aria-live="polite">
                    Module&nbsp;<span class="font-semibold text-highlighted">{{ selectedIndex + 1 }}</span>&nbsp;of {{ spec.modules.length }}
                  </span>
                  <button type="button" :class="stepperArrow" class="border-l border-default" :disabled="selectedIndex === spec.modules.length - 1" aria-label="Move later" title="Move later" @click="moveModule(1)">
                    <UIcon name="i-lucide-arrow-down" class="size-4" aria-hidden="true" />
                  </button>
                </div>
                <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
                  <dt class="text-muted">After</dt>
                  <dd class="truncate text-ink-700">{{ spec.modules[selectedIndex - 1]?.name || '— first in the course' }}</dd>
                  <dt class="text-muted">Before</dt>
                  <dd class="truncate text-ink-700">{{ spec.modules[selectedIndex + 1]?.name || '— last in the course' }}</dd>
                </dl>
              </div>
            </div>
            <!-- Removing stands apart from the module's settings, as the one action that loses work. -->
            <div class="flex flex-col gap-3 rounded-xl border border-rose-200 p-4 sm:flex-row sm:items-center sm:justify-between md:p-5">
              <div>
                <h3 class="text-sm font-semibold text-highlighted">Remove this module</h3>
                <p :class="helpText">It leaves the draft at once; students keep seeing it until you publish.</p>
              </div>
              <button type="button" class="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-rose-200 bg-default px-3 text-sm font-medium text-rose-700 hover:bg-rose-50 md:min-h-9" @click="removeModule">
                <UIcon name="i-lucide-trash-2" class="size-4" aria-hidden="true" />Remove module
              </button>
            </div>
            <p v-if="!selected.content" class="flex items-start gap-2 rounded-md border border-default bg-ink-50 px-3 py-2 text-sm text-ink-700">
              <UIcon name="i-lucide-lock" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              This module has no study content, so students see it as not available yet. Add content by importing a course spec.
            </p>
          </template>

          <!-- Materials -->
          <template v-else-if="step === 'materials' && selected.content">
            <p class="-mt-2 max-w-prose text-sm text-muted">What students read before the quiz, top to bottom.</p>
            <p v-if="!selected.content.materials.length" class="rounded-xl border border-dashed border-ink-300 px-4 py-10 text-center text-sm text-muted">No materials yet. Add the first block below.</p>
            <template v-for="(block, index) in selected.content.materials" :key="index">
              <p v-if="undoAt === index" role="status" class="flex items-center justify-between gap-3 rounded-xl border border-dashed border-ink-300 bg-ink-50 py-1 pr-1 pl-4 text-sm text-ink-700">
                Block removed.
                <button :id="undoId" type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 font-medium text-brand-700 hover:bg-brand-100 md:min-h-9" @click="undoRemoval">
                  <UIcon name="i-lucide-undo-2" class="size-4" aria-hidden="true" />
                  Undo
                </button>
              </p>
              <article :id="blockId(index)" tabindex="-1" :class="card" :aria-label="`Block ${index + 1}: ${blockKind(block.type).label}`">
                <div class="-mt-1 flex items-center gap-2">
                  <span class="grid size-7 place-items-center rounded-md bg-ink-100 text-ink-700" aria-hidden="true">
                    <UIcon :name="blockKind(block.type).icon" class="size-4" />
                  </span>
                  <p class="text-sm font-medium text-highlighted">{{ blockKind(block.type).label }}</p>
                  <span class="text-xs text-muted">Block {{ index + 1 }}</span>
                  <div class="ml-auto flex">
                    <button type="button" :class="iconButton" :disabled="index === 0" :aria-label="`Move block ${index + 1} up`" @click="moveBlock(index, -1)">
                      <UIcon name="i-lucide-arrow-up" class="size-4" aria-hidden="true" />
                    </button>
                    <button type="button" :class="iconButton" :disabled="index === selected.content.materials.length - 1" :aria-label="`Move block ${index + 1} down`" @click="moveBlock(index, 1)">
                      <UIcon name="i-lucide-arrow-down" class="size-4" aria-hidden="true" />
                    </button>
                    <button type="button" :class="iconButton" :aria-label="`Remove block ${index + 1}`" @click="removeMaterial(index)">
                      <UIcon name="i-lucide-trash-2" class="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <label v-if="block.type === 'text'" :class="labelClass">
                  <span class="sr-only">Text</span>
                  <span :class="helpText">Markdown: **bold**, `code`, lists and links.</span>
                  <textarea v-model="block.markdown" rows="6" :class="areaClass" placeholder="Write the explanation…" />
                </label>
                <label v-else-if="block.type === 'code'" :class="labelClass">
                  <span class="sr-only">Code</span>
                  <textarea v-model="block.code" rows="6" :class="codeClass" spellcheck="false" placeholder="print('Hello')" />
                </label>
                <template v-else-if="block.type === 'image'">
                  <div class="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
                    <div class="grid aspect-[4/3] place-items-center overflow-hidden rounded-md border border-default bg-ink-50">
                      <img v-if="block.url && block.url !== placeholderImageUrl" :src="block.url" :alt="block.alt" class="size-full object-contain">
                      <UIcon v-else name="i-lucide-image" class="size-8 text-ink-300" aria-hidden="true" />
                    </div>
                    <div class="flex flex-col gap-3">
                      <label :class="labelClass">
                        <span :class="labelText">Description</span>
                        <span :class="helpText">Read aloud to students who cannot see the image.</span>
                        <input v-model="block.alt" :class="inputClass">
                      </label>
                      <div class="flex flex-wrap items-end gap-2">
                        <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-default px-3 text-sm font-medium text-highlighted focus-within:outline-2 focus-within:outline-brand-600 hover:bg-ink-50 md:min-h-9" :class="busy ? 'pointer-events-none opacity-50' : ''">
                          <UIcon name="i-lucide-upload" class="size-4" aria-hidden="true" />
                          Upload image
                          <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="busy" @change="uploadImage($event, block)">
                        </label>
                        <label class="flex min-w-48 flex-1 flex-col gap-1.5">
                          <span :class="helpText">or paste an image address</span>
                          <input :value="block.url === placeholderImageUrl ? '' : block.url" :class="inputClass" placeholder="https://…" aria-label="Image address" @input="block.url = ($event.target as HTMLInputElement).value">
                        </label>
                      </div>
                    </div>
                  </div>
                </template>
                <div v-else class="grid gap-3 sm:grid-cols-2">
                  <label :class="labelClass">
                    <span :class="labelText">Video address</span>
                    <input v-model="block.url" :class="inputClass" placeholder="https://www.youtube.com/watch?v=…">
                  </label>
                  <label :class="labelClass">
                    <span :class="labelText">Title</span>
                    <input v-model="block.title" :class="inputClass">
                  </label>
                </div>
              </article>
            </template>
            <p v-if="undoAt === selected.content.materials.length" role="status" class="flex items-center justify-between gap-3 rounded-xl border border-dashed border-ink-300 bg-ink-50 py-1 pr-1 pl-4 text-sm text-ink-700">
              Block removed.
              <button :id="undoId" type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 font-medium text-brand-700 hover:bg-brand-100 md:min-h-9" @click="undoRemoval">
                <UIcon name="i-lucide-undo-2" class="size-4" aria-hidden="true" />
                Undo
              </button>
            </p>
            <!-- On a phone the label takes its own row and the four kinds share the next evenly, icon
                 over label; from sm they all sit in one row. -->
            <div class="flex flex-col gap-2 rounded-xl border border-dashed border-ink-300 p-3 sm:flex-row sm:flex-wrap sm:items-center" role="group" aria-labelledby="add-block-label">
              <span id="add-block-label" class="px-1 text-sm text-muted">Add a block</span>
              <div class="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
                <button
                  v-for="kind in blockKinds"
                  :key="kind.type"
                  type="button"
                  class="inline-flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md border border-default bg-default px-1 text-xs font-medium text-ink-800 hover:border-brand-300 hover:bg-brand-50 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm md:min-h-9"
                  @click="addBlock(kind.type)"
                >
                  <UIcon :name="kind.icon" class="size-5 shrink-0 text-ink-500 sm:size-4" aria-hidden="true" />
                  {{ kind.label }}
                </button>
              </div>
            </div>
          </template>

          <!-- Quiz -->
          <template v-else-if="step === 'quiz' && selected.content">
            <p class="-mt-2 max-w-prose text-sm text-muted">Three questions with four choices each. Pick the correct choice with its radio button.</p>
            <fieldset v-for="(question, questionIndex) in selected.content.quiz" :key="question.id" :class="card">
              <legend class="sr-only">Question {{ questionIndex + 1 }}</legend>
              <label :class="labelClass">
                <span :class="labelText">Question {{ questionIndex + 1 }}</span>
                <textarea v-model="question.prompt" rows="2" :class="areaClass" />
              </label>
              <div class="flex flex-col gap-2" role="radiogroup" :aria-label="`Correct choice for question ${questionIndex + 1}`">
                <div
                  v-for="(choice, choiceIndex) in question.choices"
                  :key="choiceIndex"
                  class="rounded-lg border p-2"
                  :class="question.correctIndex === choiceIndex ? 'border-emerald-300 bg-emerald-50' : 'border-default'"
                >
                  <div class="flex items-center gap-2">
                    <label class="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 px-1 md:min-h-9">
                      <input v-model="question.correctIndex" type="radio" :name="`correct-${question.id}`" :value="choiceIndex" class="size-4 accent-emerald-700" :aria-label="`Choice ${choiceIndex + 1} is correct`">
                      <span class="w-4 text-sm font-medium text-ink-700" aria-hidden="true">{{ 'ABCD'[choiceIndex] }}</span>
                    </label>
                    <input v-model="question.choices[choiceIndex]" :class="inputClass" :aria-label="`Choice ${choiceIndex + 1}`">
                    <span v-if="question.correctIndex === choiceIndex" class="hidden shrink-0 text-xs font-medium text-emerald-800 sm:inline">Correct</span>
                  </div>
                  <details class="group ml-9 mt-1" :open="Boolean(choiceFeedbackFor(question, choiceIndex))">
                    <summary class="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 text-xs text-ink-600 hover:text-highlighted">
                      <UIcon name="i-lucide-chevron-right" class="size-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
                      Feedback if chosen{{ choiceFeedbackFor(question, choiceIndex) ? '' : ' (optional)' }}
                    </summary>
                    <textarea :value="choiceFeedbackFor(question, choiceIndex)" rows="2" :class="`${areaClass} mt-1`" :aria-label="`Feedback for choice ${choiceIndex + 1}`" @input="writeChoiceFeedback(question, choiceIndex, $event)" />
                  </details>
                </div>
              </div>
              <label :class="labelClass">
                <span :class="labelText">Explanation</span>
                <span :class="helpText">Shown after the student answers.</span>
                <textarea v-model="question.explanation" rows="2" :class="areaClass" />
              </label>
            </fieldset>
          </template>

          <!-- Exercises -->
          <template v-else-if="step === 'exercises' && selected.content">
            <p class="-mt-2 max-w-prose text-sm text-muted">Each exercise is checked by three tests. The reference solution is for staff and is never sent to students.</p>
            <article v-for="(exercise, exerciseIndex) in selected.content.exercises" :key="exercise.id" :class="card" :aria-label="`Exercise ${exerciseIndex + 1}`">
              <label :class="labelClass">
                <span :class="labelText">Exercise {{ exerciseIndex + 1 }} title</span>
                <input v-model="exercise.title" :class="inputClass">
              </label>
              <label :class="labelClass">
                <span :class="labelText">Statement</span>
                <textarea v-model="exercise.statement" rows="4" :class="areaClass" />
              </label>
              <div class="grid gap-4 @2xl:grid-cols-2">
                <label :class="labelClass">
                  <span :class="labelText">Starter code</span>
                  <textarea v-model="exercise.starterCode" rows="6" :class="codeClass" spellcheck="false" />
                </label>
                <label :class="labelClass">
                  <span :class="labelText">Reference solution <span class="font-normal text-muted">· staff only</span></span>
                  <textarea v-model="exercise.referenceSolution" rows="6" :class="codeClass" spellcheck="false" />
                </label>
              </div>
              <div class="flex flex-col gap-2">
                <p :class="labelText">Tests</p>
                <div v-for="(test, testIndex) in exercise.tests" :key="testIndex" class="flex flex-col gap-2 rounded-lg border border-default bg-ink-50 p-3">
                  <p class="text-sm text-ink-800">
                    <span class="font-medium">{{ test.name }}</span>
                    <span class="text-muted"> checks </span><code class="rounded-sm bg-default px-1 font-mono text-xs">{{ test.expression }}</code>
                    <span class="text-muted"> is </span><code class="rounded-sm bg-default px-1 font-mono text-xs">{{ test.expected }}</code>
                  </p>
                  <label :class="labelClass">
                    <span :class="helpText">Feedback when this test fails (optional)</span>
                    <textarea :value="test.feedback ?? ''" rows="2" :class="areaClass" :aria-label="`Feedback for test ${testIndex + 1}`" @input="writeTestFeedback(test, $event)" />
                  </label>
                </div>
              </div>
            </article>
          </template>

          <!-- Hints -->
          <template v-else-if="step === 'hints' && selected.content">
            <p class="-mt-2 max-w-prose text-sm text-muted">Three hints a stuck student unlocks one at a time, each giving a little more away. The Teacher agent puts them in its own words; if it cannot, students see yours, so leave out any code from the solutions.</p>
            <div :class="card">
              <label v-for="(rung, index) in selected.content.hintLadder" :key="index" :class="labelClass">
                <span :class="labelText">Hint {{ index + 1 }} <span class="font-normal text-muted">· {{ hintLabels[index] }}</span></span>
                <textarea v-model="selected.content.hintLadder[index]" rows="3" :class="areaClass" />
              </label>
            </div>
          </template>
        </template>

        <!-- Back and Next walk the steps, then on through the modules. -->
        <div v-if="view === 'edit'" class="flex items-center justify-between gap-3 border-t border-default pt-4">
          <button
            v-if="previous"
            type="button"
            class="inline-flex min-h-11 max-w-[50%] items-center gap-2 rounded-md px-3 text-sm text-ink-700 hover:bg-ink-100 md:min-h-9"
            @click="previous.go"
          >
            <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" aria-hidden="true" />
            <span class="truncate">{{ previous.label }}</span>
          </button>
          <span v-else />
          <button
            v-if="next"
            type="button"
            class="inline-flex min-h-11 max-w-[60%] items-center gap-2 rounded-md border border-default bg-default px-4 text-sm font-medium text-highlighted shadow-xs hover:border-brand-300 hover:bg-brand-50 md:min-h-9"
            @click="next.go"
          >
            <span class="truncate">Next: {{ next.label }}</span>
            <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0" aria-hidden="true" />
          </button>
          <p v-else class="text-sm text-muted">End of the course. Save, then publish when you are ready.</p>
        </div>
      </div>

      <AssistantPanel v-model:sheet-open="assistant.sheetOpen.value" v-model:tab="assistant.tab.value" :issue-count="issues.issues.value.length">
        <template #chat>
          <CourseChat :chat="chat" :modules="spec.modules" :open-name="selected ? selected.name : null" @again="askAgain" />
        </template>
        <template #issues="{ leave }">
          <CourseIssuesList
            :modules="spec.modules"
            :issues="issues.issues.value"
            :suggestions="issues.suggestions.value"
            :missing="issues.missing.value"
            :missing-reason="messageFrom(issues.missingReason.value, '')"
            :progress="issues.progress.value"
            :unchecked="issues.unchecked.value"
            :has-checked="issues.hasChecked.value"
            :module-open="Boolean(selected)"
            :busy="busy"
            @scan="scan"
            @cancel="issues.cancel"
            @choose="(issue) => { leave(); openIssue(issue) }"
            @fix="suggestFix"
            @dismiss="issues.dismiss"
          />
        </template>
      </AssistantPanel>
    </div>
  </section>
</template>
