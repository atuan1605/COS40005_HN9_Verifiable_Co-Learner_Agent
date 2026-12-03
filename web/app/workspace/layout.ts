import type { PhoneStudyPanel } from './phone-panel'

export const workspaceLayouts = [
  { id: 'study', name: 'Study' },
  { id: 'mindmap', name: 'Progress map' },
  { id: 'weak-spots', name: 'Weak spots' },
] as const

export type WorkspaceLayoutId = (typeof workspaceLayouts)[number]['id']

export const workspaceLayoutCookie = 'workspace-layout'

export const workspaceLayoutCookieOptions = {
  path: '/',
  sameSite: 'lax' as const,
  maxAge: 60 * 60 * 24 * 400,
}

export function workspaceLayoutFrom(value: unknown): WorkspaceLayoutId | null {
  const raw = Array.isArray(value) ? value[0] : value
  // Cookies and links saved under the old names still open the right layout.
  const id = raw === 'map' || raw === 'roadmap' ? 'mindmap' : raw === 'ide' ? 'study' : raw
  return workspaceLayouts.find(layout => layout.id === id)?.id ?? null
}

export function resolveWorkspaceLayout(requested: unknown, remembered: unknown): WorkspaceLayoutId {
  return workspaceLayoutFrom(requested) ?? workspaceLayoutFrom(remembered) ?? 'study'
}

// The phone top bar's first line names what the work panel shows (the Syllabus or the
// module, else the course); its second line names the Workspace layout and opens the switcher.
export function phoneTopBar(view: {
  layout: WorkspaceLayoutId
  syllabusOpen: boolean
  phonePanel: PhoneStudyPanel
  moduleName?: string
  course: string
}): { title: string, layoutName: string } {
  const layoutName = workspaceLayouts.find(option => option.id === view.layout)?.name ?? 'Study'
  const title = view.layout === 'study' && view.syllabusOpen && view.phonePanel === 'working'
    ? 'Syllabus'
    : view.moduleName || view.course
  return { title, layoutName }
}

// In the study layout the course roadmap and conversation columns can be dragged
// wider or narrower on large screens. The widths live only in memory for the
// session: they are not saved or logged, and signing out restores the defaults.
export const studyPanelBounds = {
  roadmap: { initial: 220, min: 180, max: 480 },
  conversation: { initial: 360, min: 280, max: 640 },
} as const

export type StudyPanel = keyof typeof studyPanelBounds

export function clampStudyPanelWidth(panel: StudyPanel, value: number): number {
  const { initial, min, max } = studyPanelBounds[panel]
  if (!Number.isFinite(value)) return initial
  return Math.round(Math.min(max, Math.max(min, value)))
}

export function initialStudyPanelWidths(): Record<StudyPanel, number> {
  return { roadmap: studyPanelBounds.roadmap.initial, conversation: studyPanelBounds.conversation.initial }
}
