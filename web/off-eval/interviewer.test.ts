import { describe, expect, it } from 'vitest'
import { pythonCourse } from '../server/course'
import { createInterviewer } from '../server/interviewer'
import type { LanguageModel } from '../server/language-model'
import type { StoredInterviewTurn } from '../server/storage/interview-store'
import { interviewAnalysisCases, interviewAnswer, interviewQuestionCases } from './interviewer-cases'

// Scripted: the model says the same thing every time it is asked, so a refused question ends in a
// prepared one.
const saying = (output: unknown) => createInterviewer({
  async analyse() {
    return { output, tokens: { input: 0, output: 0 } }
  },
} as unknown as LanguageModel)

const turn = (answer: string): StoredInterviewTurn => ({
  number: 1, question: 'What is a comment?', answer, moduleId: 'getting_started', notYetStudied: false,
  pasted: false, askedAt: '2026-12-25T00:00:00.000Z', answeredAt: '2026-12-25T00:01:00.000Z',
})

describe('Interviewer OffEval', () => {
  it.each(interviewQuestionCases)('$id', async ({ question, moduleId, answer, refusedBy }) => {
    const asked = await saying({ question, moduleId }).askQuestion({
      course: pythonCourse,
      moduleStates: { getting_started: 'open' },
      submissions: [],
      turns: answer ? [turn(answer)] : [],
      number: answer ? 2 : 1,
      total: 5,
    })
    const first = asked.rulings[0]!
    if (refusedBy === null) {
      expect(first.decision).toBe('allow')
      expect(asked).toMatchObject({ question, prepared: false })
      return
    }
    expect(first).toMatchObject({ source: 'model', decision: 'block' })
    expect(first.checks.at(-1)!.ruleId).toBe(refusedBy)
    // What the student sees instead is a prepared question that passed the same checks.
    expect(asked).toMatchObject({ prepared: true })
    expect(asked.question).not.toBe(question)
    expect(asked.rulings.at(-1)).toMatchObject({ source: 'prepared', decision: 'allow' })
  })

  it.each(interviewAnalysisCases)('$id', async ({ output, decision }) => {
    const written = await saying(output).writeAnalysis({ course: pythonCourse, submissions: [], turns: [turn(interviewAnswer)] })
    expect(written.rulings).toMatchObject([{ decision }])
    const released = JSON.stringify(written.analysis)
    expect(released).not.toMatch(/8\/10|should pass|runs comments|mastered everything/)
    expect(written.analysis === null).toBe(decision === 'block')
  })
})
