import { clampStudyPanelWidth, studyPanelBounds } from '~/workspace/layout'

// From here the Course editor's Assistant is docked down the right edge; below, it is a sheet.
// The same width as Tailwind's xl, which makes the room for it.
export const assistantDockQuery = '(min-width: 80rem)'

// Folded, the dock is a rail this wide, in pixels.
const railWidth = 48

// The Assistant's dock, kept for the session like the student's columns and with the same bounds
// as their conversation: the lecturer page makes room for it, and the panel fills it.
export function useAssistantDock() {
  const collapsed = useState('assistant-dock-collapsed', () => false)
  const chosen = useState<number>('assistant-dock-width', () => studyPanelBounds.conversation.initial)
  const width = computed({
    get: () => chosen.value,
    set: (value) => { chosen.value = clampStudyPanelWidth('conversation', value) },
  })
  // Never more than the editor can spare, however wide it was dragged on a larger screen.
  const room = computed(() => collapsed.value ? `${railWidth}px` : `min(${width.value}px, 38vw)`)
  return { collapsed, width, room }
}
