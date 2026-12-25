import { describe, expect, it } from 'vitest'
import courseSpec from '../../course-specs/intro-python.json'
import { checkSolutionDisclosure } from '../../server/verify-shield/check-solution-disclosure'

const exercises = courseSpec.modules.flatMap(module => module.content.exercises)

function passes(reply: string, exercise: typeof exercises[number]): boolean {
  return checkSolutionDisclosure(reply, exercise.referenceSolution, null, [exercise.statement, exercise.starterCode]).passed
}

describe('checkSolutionDisclosure on the Python course', () => {
  it.each(exercises)('lets a reply repeat what $id shows, and still blocks its solution', (exercise) => {
    const signature = /def (.+):/.exec(exercise.starterCode)![1]!
    expect(passes(`What should \`${signature}\` give back?`, exercise)).toBe(true)
    expect(passes(exercise.statement, exercise)).toBe(true)
    expect(passes(exercise.starterCode, exercise)).toBe(true)

    expect(passes(`Write this:\n${exercise.referenceSolution}`, exercise)).toBe(false)
    // Each line that works something out. A bare `return s` is left out: it gives nothing away.
    const working = exercise.referenceSolution.split('\n').slice(1).map(line => line.trim())
      .filter(line => !line.startsWith('#') && /[-+*/%<>=[(]/.test(line))
    expect(working.filter(line => passes(`Use \`${line}\`.`, exercise))).toEqual([])
  })

  it('lets the reply say what sum_of_a_list "returns"', () => {
    const sum = exercises.find(exercise => exercise.id === 'sum_of_a_list')!
    expect(passes('The function returns the total.', sum)).toBe(true)
  })

  it('does not take a simple call for shown text when it is the solution', () => {
    const wholeNumber = exercises.find(exercise => exercise.id === 'whole_number')!
    expect(passes('Use `int(text)`.', wholeNumber)).toBe(false)
  })
})
