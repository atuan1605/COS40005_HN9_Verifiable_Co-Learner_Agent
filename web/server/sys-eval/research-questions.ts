// The five research questions, each asked with Standard and with Agentic research. The offline
// comparison adds what its scripted search and assessor answer (off-eval/research/compare.ts).
import type { Passage } from '../passage-search'

export type QuestionKind = 'simple' | 'multi-part' | 'prerequisite-gap' | 'conflicting' | 'insufficient-evidence'

export interface ResearchQuestion {
  id: string
  kind: QuestionKind
  question: string
  moduleName: string
  moduleIds: string[]
  modules: readonly { id: string, title: string, text: string }[]
  passages: readonly Passage[]
  // The passages the Teacher should be handed.
  expected: readonly string[]
}

export function passage(id: string, moduleId: string, text: string): Passage {
  return {
    id, documentId: `doc-${id}`, documentTitle: `${moduleId} notes`, courseId: 'python',
    section: id, page: 1, text, score: 0,
  }
}

export const researchQuestions: readonly ResearchQuestion[] = [
  {
    id: 'simple-return',
    kind: 'simple',
    question: 'Why does a function return a value?',
    moduleName: 'Functions',
    moduleIds: ['functions'],
    modules: [],
    passages: [passage('p-return', 'functions', 'A function returns a value to the code that called it.')],
    expected: ['p-return'],
  },
  {
    id: 'multi-part-loop-index',
    kind: 'multi-part',
    question: 'How do loops and indices work together?',
    moduleName: 'Loops',
    moduleIds: ['loops'],
    modules: [],
    passages: [
      passage('p-loop', 'loops', 'A loop repeats a block of work.'),
      passage('p-index', 'loops', 'An index identifies one value in a list.'),
    ],
    expected: ['p-loop', 'p-index'],
  },
  {
    id: 'prerequisite-counter',
    kind: 'prerequisite-gap',
    question: 'Why does this loop need a counter?',
    moduleName: 'Loops',
    moduleIds: ['loops', 'variables'],
    modules: [{ id: 'variables', title: 'Variables', text: 'A counter is a variable whose value changes each pass.' }],
    passages: [passage('p-repeat', 'loops', 'A loop repeats a block of work.')],
    expected: [],
  },
  {
    id: 'conflicting-output',
    kind: 'conflicting',
    question: 'Does this program print before or after it reads input?',
    moduleName: 'Programs',
    moduleIds: ['programs'],
    modules: [],
    passages: [
      passage('p-before', 'programs', 'A program prints before it reads input.'),
      passage('p-after', 'programs', 'A program reads input before it prints.'),
    ],
    expected: ['p-before', 'p-after'],
  },
  {
    id: 'insufficient-ordering',
    kind: 'insufficient-evidence',
    question: 'What is the exact print order of this program?',
    moduleName: 'Programs',
    moduleIds: ['programs'],
    modules: [],
    passages: [passage('p-vague', 'programs', 'Programs are read top to bottom in most cases.')],
    expected: [],
  },
]
