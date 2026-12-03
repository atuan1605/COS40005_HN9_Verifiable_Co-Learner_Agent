export type ResearchCoverage = 'sufficient' | 'partial' | 'insufficient' | 'conflicting'
export type ResearchStopReason = 'sufficient' | 'insufficient' | 'conflicting' | 'budget' | 'timeout' | 'invalid' | 'failed'

// Public audit metadata, never the model's private reasoning or source text.
export interface ResearchTrace {
  route: 'standard' | 'agentic'
  stopReason: ResearchStopReason
  coverage: ResearchCoverage
  failureStage?: 'search' | 'assessment'
  rounds: number
  searchQueries: number
  toolCalls: number
  assessments: number
  steps: ({ kind: 'search', round: number, query: string, passageIds: string[] }
    | { kind: 'module', round: number, moduleId: string }
    | { kind: 'assessment', round: number, coverage: ResearchCoverage, supportingPassageIds: string[], conflictingPassageIds: string[], supportingModuleIds: string[], next: 'finish' | 'search' | 'module' })[]
}

export interface ResearchSupport {
  route: ResearchTrace['route']
  coverage: ResearchCoverage
  stopReason: ResearchStopReason
  moduleContents: readonly { id: string, title: string, text: string }[]
}
