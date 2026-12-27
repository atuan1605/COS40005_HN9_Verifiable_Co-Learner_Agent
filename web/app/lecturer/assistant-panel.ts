import { ref } from 'vue'

// The Course editor's Assistant panel (Spec 15): whether it is open, and on which tab. It is
// closed until the lecturer presses Assistant, or Publish stops on an issue.

export type AssistantTab = 'chat' | 'issues'

// From here the panel is a third column beside the editor; below, a sheet over it.
export const assistantColumnQuery = '(min-width: 80rem)'

export function useAssistantPanel() {
  const open = ref(false)
  const tab = ref<AssistantTab>('issues')

  function toggle() {
    open.value = !open.value
  }

  function showIssues() {
    tab.value = 'issues'
    open.value = true
  }

  return { open, tab, toggle, showIssues }
}
