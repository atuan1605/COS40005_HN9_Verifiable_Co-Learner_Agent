import { ref } from 'vue'

// The Course editor's Assistant panel (Spec 15): which tab it shows, and whether its sheet is
// open where the screen is too narrow to dock it. Publish shows Issues when it stops on one.

export type AssistantTab = 'chat' | 'issues'

export function useAssistantPanel() {
  const sheetOpen = ref(false)
  const tab = ref<AssistantTab>('chat')
  return { sheetOpen, tab }
}
