import { describe, expect, it } from 'vitest'
import { pythonCourse } from '../../server/course'

const { modules: courseModules, studyModules } = pythonCourse

describe('study module content', () => {
  it('covers every available course module and nothing else', () => {
    const available = courseModules.filter(module => module.available).map(module => module.id)
    expect(studyModules.map(module => module.id)).toEqual(available)
  })

  it('uses each answer position across the course', () => {
    const positions = studyModules.flatMap(module => module.quiz.map(question => question.correctIndex))
    for (const position of [0, 1, 2, 3]) {
      expect(positions.filter(index => index === position).length).toBeGreaterThanOrEqual(3)
    }
  })

  for (const module of studyModules) {
    describe(module.id, () => {
      it('has no name of its own', () => {
        expect(module).not.toHaveProperty('name')
      })

      it('has a quiz of three questions with four choices each', () => {
        expect(module.quiz).toHaveLength(3)
        for (const question of module.quiz) {
          expect(question.id).not.toBe('')
          expect(question.prompt).not.toBe('')
          expect(question.choices).toHaveLength(4)
          for (const choice of question.choices) expect(choice).not.toBe('')
        }
      })

      it('has unique question ids', () => {
        const ids = module.quiz.map(question => question.id)
        expect(new Set(ids).size).toBe(ids.length)
      })

      it('points each question at a real correct choice, with an explanation', () => {
        for (const question of module.quiz) {
          expect(Number.isInteger(question.correctIndex)).toBe(true)
          expect(question.correctIndex).toBeGreaterThanOrEqual(0)
          expect(question.correctIndex).toBeLessThan(4)
          expect(question.explanation).not.toBe('')
        }
      })

      it('writes feedback only for wrong choices', () => {
        for (const question of module.quiz) {
          for (const index of Object.keys(question.choiceFeedback ?? {})) {
            expect(['0', '1', '2', '3']).toContain(index)
            expect(Number(index)).not.toBe(question.correctIndex)
          }
        }
      })
    })
  }
})
