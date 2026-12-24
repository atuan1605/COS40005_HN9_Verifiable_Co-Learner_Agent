import type { TurnTools } from '../agent-tools'
import type { TeacherContext } from './contexts'
import type { Move } from './moves'
import type { ModelTokenUsage } from '../language-model'
import type { ResearchAssessor } from './adaptive-research'

// `Tools` is what an agent may call before it proposes; an agent with none takes no second argument.
export interface Agent<Context, Tools = void> {
  // The move this agent wants to make, or null to stay quiet.
  propose: (context: Context, tools: Tools) => Promise<Move | null>
  // The words for a move the VerifyShield has approved, as they arrive.
  render: (context: Context, move: Move) => AsyncIterable<string>
}

// The Teacher, who also proposes a first learning plan on a sign or request.
export interface Teacher extends Agent<TeacherContext, TurnTools> {
  // The reply to a Find, written from the retrieved passages of the context only, as it arrives.
  answerFind: (context: TeacherContext) => AsyncIterable<string>
  // The plan for the current module, as a propose_plan move or
  // null. The VerifyShield rules on it like any other move.
  plan: (context: TeacherContext) => Promise<Move | null>
  // The tokens the Teacher's calls used since the last take, for the Teacher run log. Absent when
  // its language model does not count them.
  takeUsage?: () => ModelTokenUsage
  // After a reply written from retrieved passages: the passage the student
  // should read, or null. The VerifyShield checks it names a passage of the
  // context. Absent on a Teacher that never suggests reading.
  suggestReading?: (context: TeacherContext, reply: string) => Promise<{ passageId: string } | null>
}

// What the turn handler calls.
export interface Agents {
  teacher: Teacher
  assessResearch?: ResearchAssessor
  // Rewrites a question that found no passage into search queries, from the
  // conversation. Absent, retrieval rewrites by rule only.
  rewriteQuery?: (message: string, moduleName: string, conversation: TeacherContext['conversation']) => Promise<string[]>
}
