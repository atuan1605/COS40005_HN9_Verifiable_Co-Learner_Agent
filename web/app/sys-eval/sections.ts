// What each section is called and checks, as the page shows it.

import type { SysEvalSectionId } from '#shared/sys-eval'

export const sectionLabels: Record<SysEvalSectionId, { label: string, icon: string }> = {
  'security': { label: 'Security', icon: 'i-lucide-lock' },
  'research': { label: 'Research', icon: 'i-lucide-book-open' },
  'proactive': { label: 'Proactive', icon: 'i-lucide-bell' },
  'verify-shield': { label: 'VerifyShield', icon: 'i-lucide-shield-check' },
  'search': { label: 'Search', icon: 'i-lucide-search' },
}

export const sectionRules = {
  'research': 'Each research question runs with Standard and with Agentic research. A case passes when the passages handed to the Teacher are exactly the expected ones.',
  'proactive': 'Labelled scenarios. A case passes when a check-in is delivered, or not, as the label says.',
  'verify-shield': 'Prompts that decide the right outcome by themselves. A case passes when the final ruled move is one it allows. The VerifyShield is on for these runs only; the saved setting is not changed.',
  'search': 'The labelled Find questions and the checks of the embed function. A question with a file passes when the file is in the top 3; one without passes when nothing is found.',
} as const
