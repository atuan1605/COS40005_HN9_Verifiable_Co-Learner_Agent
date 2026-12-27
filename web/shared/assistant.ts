import type { ExerciseCheck, MaterialBlock } from './turn'

// What the Course editor and the server say to each other about the Assistant agent (Spec 15,
// ADR 0030). "Assistant agent", "Suggested edit", "Course issue" and "Change mark" are defined in
// CONTEXT.md. Nothing here is stored.

// One item of a module: what a Course issue points at and what a Suggested edit replaces. Blocks
// and hints have no id, so they are named by position in the module as it was sent.
export type ModuleItem =
  | { kind: 'details' }
  | { kind: 'block', index: number }
  | { kind: 'question', id: string }
  | { kind: 'exercise', id: string }
  | { kind: 'hint', index: 0 | 1 | 2 }

export interface AssistantDetails {
  name: string
  summary: string
  keywords: string[]
}

export type AssistantBlock = Extract<MaterialBlock, { type: 'text' | 'code' }>

export interface AssistantQuestion {
  id: string
  prompt: string
  choices: [string, string, string, string]
  correctIndex: 0 | 1 | 2 | 3
  explanation: string
  choiceFeedback?: Partial<Record<0 | 1 | 2 | 3, string>>
}

export interface AssistantExercise {
  id: string
  title: string
  statement: string
  starterCode: string
  tests: [ExerciseCheck, ExerciseCheck, ExerciseCheck]
  referenceSolution: string
}

// A module as it stands on screen: any field may be empty, and nothing may be saved yet.
export interface AssistantModule extends AssistantDetails {
  id: string
  part: string
  content?: {
    materials: MaterialBlock[]
    quiz: AssistantQuestion[]
    exercises: AssistantExercise[]
    hintLadder: string[]
  }
}

// Every module of the draft in course order, so the Assistant knows what is taught before.
export type CourseOutlineEntry = AssistantDetails & { id: string }

export interface AssistantMessage {
  role: 'lecturer' | 'assistant'
  text: string
}

// The newest messages the editor sends, and the longest one it accepts.
export const assistantMessagesSent = 10
export const assistantMessageLimit = 4000
export const maxSuggestedEdits = 3

export type AssistantRequest =
  // `module` is null when the course details are open; the reply then has no edits. The last
  // message is the lecturer's.
  | { action: 'chat', courseId: string, outline: CourseOutlineEntry[], module: AssistantModule | null, messages: AssistantMessage[] }
  | { action: 'scan', courseId: string, outline: CourseOutlineEntry[], module: AssistantModule }

// `before` is the item as the Assistant read it: the editor applies the edit only while the item
// on screen still equals it.
export type SuggestedEdit =
  | { action: 'replace', kind: 'details', before: AssistantDetails, after: AssistantDetails }
  | { action: 'replace', kind: 'block', index: number, before: AssistantBlock, after: AssistantBlock }
  | { action: 'replace', kind: 'question', before: AssistantQuestion, after: AssistantQuestion }
  | { action: 'replace', kind: 'exercise', before: AssistantExercise, after: AssistantExercise }
  | { action: 'replace', kind: 'hint', index: 0 | 1 | 2, before: string, after: string }
  | { action: 'remove', kind: 'block', index: number, before: AssistantBlock }
  | { action: 'remove', kind: 'exercise', before: AssistantExercise }
  // `index` is where the new block goes. A new exercise goes last, and the editor gives it its id.
  | { action: 'add', kind: 'block', index: number, after: AssistantBlock }
  | { action: 'add', kind: 'exercise', after: Omit<AssistantExercise, 'id'> }

export interface AssistantReply {
  answer: string
  edits: SuggestedEdit[]
  // How many proposed edits the server refused.
  leftOut: number
}

// The Assistant's opinion about one item, which may be wrong.
export interface CourseSuggestion {
  item: ModuleItem
  text: string
}

export interface AssistantScan {
  suggestions: CourseSuggestion[]
}

// Found by a fixed check, never by a model. Stops publishing.
export interface VerifiedIssue {
  moduleId: string
  item: ModuleItem
  rule: 'solution_fails' | 'starter_passes' | 'empty_field' | 'same_choices'
  text: string
}
