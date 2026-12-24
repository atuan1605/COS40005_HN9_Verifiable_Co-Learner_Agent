import { describe, expect, it } from 'vitest'
import { createFakeAgents } from '../support/fake-agents'
import { createAgents } from '../../server/agents'
import type { LanguageModel } from '../../server/language-model'
import { createMemoryConversationStore } from '../../server/storage/conversation-store'
import { createMemoryQuizAnswerStore } from '../../server/storage/quiz-answer-store'
import { handleTurn } from '../support/memory-turn'

const signedInStudent = '6f1b0c1e-1111-4111-8111-111111111111'

// Module 1's quiz. print-text has a wrong choice (0) with the lecturer's feedback;
// comment-line and program-steps are left unanswered throughout.
const answeredPrompt = 'Which line displays the literal word Hello?'
const unansweredPrompts = ['Which line is a comment Python skips?', 'What is a program?']

function memoryStore() {
  return createMemoryConversationStore({ [signedInStudent]: 'An' })
}

function quizAnswer(questionId: string, choice: number) {
  return {
    sessionStudentId: signedInStudent,
    body: { event: 'quiz_answer' as const, moduleId: 'getting_started', questionId, choice },
  }
}

describe('a wrong quiz answer brings the Teacher in', () => {
  it('brings the teacher in on a wrong answer and stays quiet on a right one', async () => {
    const wrong = createFakeAgents({
      proposal: { type: 'explain_concept', scope: 'getting_started' },
      text: 'Look again at the quotes.',
    })
    await handleTurn(quizAnswer('print-text', 0), memoryStore(), wrong, { quizAnswers: createMemoryQuizAnswerStore() })
    expect(wrong.exchanges.filter(exchange => exchange.agent === 'teacher').map(exchange => exchange.phase))
      .toEqual(['propose', 'render'])

    const right = createFakeAgents({
      proposal: { type: 'explain_concept', scope: 'getting_started' },
      text: 'This should never be spoken.',
    })
    await handleTurn(quizAnswer('print-text', 1), memoryStore(), right, { quizAnswers: createMemoryQuizAnswerStore() })
    expect(right.exchanges).toHaveLength(0)
  })

  it('gives the teacher only answered questions, with explanations and the feedback on the chosen answer', async () => {
    const agents = createFakeAgents({ proposal: null })
    await handleTurn(quizAnswer('print-text', 0), memoryStore(), agents, { quizAnswers: createMemoryQuizAnswerStore() })

    const propose = agents.exchanges.find(exchange => exchange.agent === 'teacher' && exchange.phase === 'propose')
    expect(propose?.context.quizAnswer).toEqual({
      questionId: 'print-text',
      prompt: answeredPrompt,
      choice: 0,
      chosenAnswer: 'print(Hello)',
      correctIndex: 1,
      correct: false,
      explanation: 'Quotes make Hello literal text. print() displays that text.',
      feedback: 'The words are missing their quotes, so Python looks for a variable instead of using the text. Put the text between quotes.',
    })
  })

  it('never puts an unanswered question in the Teacher prompt', async () => {
    const prompts: string[] = []
    const languageModel: LanguageModel = {
      async proposeMove(_instructions, prompt) {
        prompts.push(prompt)
        return null
      },
      async proposeWithTools(instructions, prompt, schema) {
        return { proposal: await this.proposeMove(instructions, prompt, schema), ended: 'proposed' }
      },
      async* streamReply(_instructions, prompt) {
        prompts.push(prompt)
      },
    }
    await handleTurn(quizAnswer('print-text', 0), memoryStore(), createAgents(languageModel), { quizAnswers: createMemoryQuizAnswerStore() })

    expect(prompts.length).toBeGreaterThan(0)
    for (const prompt of prompts) {
      expect(prompt).toContain(answeredPrompt)
      for (const unanswered of unansweredPrompts) {
        expect(prompt).not.toContain(unanswered)
      }
    }
  })
})
