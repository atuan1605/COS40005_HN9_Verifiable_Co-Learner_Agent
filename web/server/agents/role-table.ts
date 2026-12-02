import type { MoveType } from './moves'

export interface RoleTable {
  teacher: readonly MoveType[]
}

export const roleTable: RoleTable = {
  teacher: [
    'explain_concept',
    'answer_question',
    'hint_level_N',
    'explain_mistake',
    'advance_to_module',
    'stay_and_practise',
    'request_plan',
    'propose_plan',
    'revise_plan',
    'continue_plan',
  ],
}
