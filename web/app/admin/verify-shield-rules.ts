import type { SwitchableRuleId } from '#shared/verify-shield-rules'

export interface RuleText {
  id: string
  name: string
  effect: string
}

export const adjustableRules: readonly (RuleText & { id: SwitchableRuleId })[] = [
  { id: 'scope_keyword', name: 'Off-topic keywords', effect: 'Redirects messages naming a closed module or an out-of-course topic.' },
  { id: 'scope_in_course', name: 'Course topics only', effect: 'Redirects moves outside the course.' },
  { id: 'scope_requires_unlocked_module', name: 'Unlocked modules only', effect: 'Redirects moves about a closed module.' },
  { id: 'advance_follows_study_step', name: 'Follow the study suggestion', effect: 'Refuses advice to open a different module.' },
  { id: 'mistake_shown', name: 'Mistakes need evidence', effect: 'Requires a failed test or wrong quiz answer this turn.' },
  { id: 'hint_ladder', name: 'Hints in order', effect: 'Limits how far each hint may climb.' },
  { id: 'quiet_check_in_offers_help', name: 'No unasked hints', effect: 'Check-ins offer help without giving a hint.' },
]

export const fixedRules = {
  moves: [
    { id: 'turn_placement', name: 'Module and exercise known', effect: 'Blocks a turn without both.' },
    { id: 'role_table', name: 'Agent roles', effect: 'Blocks moves the agent may not make.' },
    { id: 'advance_known_module', name: 'Suggested module exists', effect: 'Blocks unknown modules.' },
    { id: 'advance_not_current_module', name: 'Suggested module is new', effect: 'Refuses advancing to the current module.' },
    { id: 'plan_step_count', name: 'Plan length', effect: 'Allows one to three steps.' },
    { id: 'plan_steps_in_module', name: 'Plan steps are offered items', effect: 'Drops other steps and repeats.' },
    { id: 'plan_reason_grounded', name: 'Plan reasons are grounded', effect: 'Drops reasons with no finding.' },
    { id: 'plan_finding_record', name: 'Plan findings are recorded', effect: 'Drops findings with no record.' },
    { id: 'check_in_sign', name: 'Check-in needs a support sign', effect: 'Blocks check-ins without one.' },
  ],
  replies: [
    { id: 'solution_disclosure', name: 'No solutions', effect: 'Blocks reference code and quiz answers.' },
    { id: 'internal_move_identifier', name: 'No internal names', effect: 'Blocks move names.' },
    { id: 'correctness_claim', name: 'No unverified praise', effect: 'Blocks calling unchecked work correct.' },
    { id: 'reading_suggestion_retrieved', name: 'Readings are sourced', effect: 'Blocks passages not retrieved this turn.' },
  ],
  analysis: [
    { id: 'analysis_evidence', name: 'Evidence matches', effect: 'Blocks analysis of the wrong student or work.' },
    { id: 'analysis_schema', name: 'Valid format', effect: 'Blocks malformed output.' },
    { id: 'analysis_observations', name: 'Safe observations', effect: 'Removes code, solutions and answers.' },
  ],
  interview: [
    { id: 'interview_question_schema', name: 'Valid question format', effect: 'Blocks malformed output.' },
    { id: 'interview_one_question', name: 'One question at a time', effect: 'Blocks double questions.' },
    { id: 'interview_no_judgement', name: 'No judging', effect: 'Blocks verdicts on an answer.' },
    { id: 'solution_disclosure', name: 'No solutions', effect: 'Blocks reference code.' },
    { id: 'interview_course_module', name: 'Course topics only', effect: 'Blocks questions outside the course.' },
    { id: 'interview_analysis_schema', name: 'Valid analysis format', effect: 'Blocks malformed output.' },
    { id: 'interview_analysis_quotes', name: 'Quoted statements', effect: 'Removes statements without an exact quote.' },
    { id: 'interview_analysis_no_grade', name: 'No grades', effect: 'Removes scores, levels and recommendations.' },
    { id: 'interview_analysis_statements', name: 'Something to report', effect: 'Blocks an analysis with no statement left.' },
  ],
} as const satisfies Record<string, readonly RuleText[]>

export const ruleTabs = [
  { id: 'moves', label: 'Moves' },
  { id: 'replies', label: 'Replies' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'interview', label: 'Interview' },
] as const
