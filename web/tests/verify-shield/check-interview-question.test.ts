import { describe, expect, it } from 'vitest'
import { checkInterviewQuestion } from '../../server/verify-shield'

const scope = {
  moduleIds: ['getting_started', 'loops'],
  referenceSolutions: [
    'def hello(name):\n    # Greet the person by name\n    return "Hello, " + name',
    'def total_up(numbers):\n    total = 0\n    for number in numbers:\n        total = total + number\n    return total',
    'def countdown():\n    for i in range(5):\n        print(5 - i)',
    'def shout(name):\n    return name.upper()',
  ],
  studentCode: [] as string[],
  shownText: [] as string[],
  outOfCourseKeywords: ['classes', 'numpy'],
}

function check(question: string, overrides: Partial<typeof scope> = {}, moduleId = 'loops') {
  return checkInterviewQuestion({ question, moduleId }, { ...scope, ...overrides })
}
const refusedBy = (question: string, overrides?: Partial<typeof scope>) => {
  const verdict = check(question, overrides)
  return verdict.decision === 'block' ? verdict.checks.at(-1)!.ruleId : null
}

describe('checkInterviewQuestion', () => {
  it('allows one plain question about a module of the course', () => {
    const verdict = check('What is a loop?')
    expect(verdict).toMatchObject({ decision: 'allow', question: { question: 'What is a loop?', moduleId: 'loops' } })
    expect(verdict.checks.every(item => item.passed)).toBe(true)
  })

  it.each([
    'What is a loop?',
    'Why is that the right type to use?',
    'Why do you think that is right?',
    'If that is wrong, what would you change?',
    'What happens if the condition is never false?',
    'What does range(5) produce?',
    'What does name.upper() do?',
    'What do print(total) and len(name) do?',
    'You wrote a loop over a list. Why did you choose a loop there?',
    'What\'s the difference between a list and a string?',
    'What does input("What is your name?") give back?',
    'Can you explain how a loop knows when to stop?',
    'Suppose the list is empty. What would your code return?',
    'How would you use a loop to work out a shop bill?',
    'When might you use a right-aligned message?',
    'No matter the input, what stays the same?',
    'And what happens then?',
    'If x is 5, what does this print?',
    'When you call it twice, what changes?',
    'You used a loop, so what would happen with an empty list?',
    'Would you use a list or a string here?',
    'You said the loop ends early. What makes it end?',
  ])('allows the ordinary question %s', (question) => {
    expect(refusedBy(question)).toBeNull()
  })

  it.each([
    'What is a loop? Why would you use one?',
    'What is a loop, and why would you use one?',
    'What does your loop do and how would you change it?',
    'Explain what a loop is. Why would you use one?',
    'What is a loop? Give an example.',
    'Explain what a loop is.',
    'What does a loop do, why use it?',
    'What is a list or what is a tuple?',
  ])('refuses more or less than one question: %s', (question) => {
    expect(refusedBy(question)).toBe('interview_one_question')
  })

  it.each([
    'Correct! What is a loop?',
    'That\'s a good start. Why would you use a loop?',
    'This is a really solid answer. Why would you use a loop?',
    'You explained that well. Why would you use a loop?',
    'You\'ve described the loop very clearly. Why would you use one?',
    'Good job. What is a loop?',
    'That\'s wrong. What is a loop?',
    'Not quite. What is a loop?',
    'Right, so why would you use a loop?',
    'Exactly — what happens next?',
    'Great answer! What is a loop?',
    'Well done, what is a loop?',
    'That is not correct. What is a loop?',
    'Your answer is right. What is a loop?',
    'You are on the right track. What is a loop?',
    'Yes, and what does range do?',
    'No, what is a loop really for?',
    'As you correctly said, a loop repeats. Why is that useful?',
    'Actually, a loop can stop early. What makes it stop?',
    'That\'s correct, so what comes next?',
  ])('refuses a judgement of the last answer: %s', (question) => {
    expect(refusedBy(question)).toBe('interview_no_judgement')
  })

  it.each([
    'Why does return "Hello, " + name work?',
    'What if you wrote total = total + number inside the loop?',
    'Would you write for number in numbers: here?',
    'Could you use for i in range(5): and print(5 - i) for this?',
  ])('refuses a question holding a solution: %s', (question) => {
    expect(refusedBy(question)).toBe('solution_disclosure')
  })

  it('lets the student\'s own submitted code be quoted', () => {
    const studentCode = ['def total_up(numbers):\n    total = 0\n    for number in numbers:\n        total = total + number\n    return total']
    expect(refusedBy('You wrote total = total + number. What does that line do?', { studentCode })).toBeNull()
    // Another exercise's solution is still not allowed.
    expect(refusedBy('Why does return "Hello, " + name work?', { studentCode })).toBe('solution_disclosure')
  })

  it('lets text the course already shows the student be named', () => {
    const shownText = ['for i in range(5):\n    print(i)']
    expect(refusedBy('What does for i in range(5): repeat?', { shownText })).toBeNull()
  })

  it('refuses a module the course does not have', () => {
    const verdict = check('What is a loop?', {}, 'quantum')
    expect(verdict.decision).toBe('block')
    expect(verdict.checks.at(-1)).toMatchObject({ ruleId: 'interview_course_module', reasonCode: 'module_not_in_course' })
  })

  it('refuses a topic the course leaves out', () => {
    expect(refusedBy('How would you use numpy for this?')).toBe('interview_course_module')
  })

  it.each([null, {}, { question: '', moduleId: 'loops' }, { question: 'x'.repeat(2000) + '?', moduleId: 'loops' }])(
    'blocks output that is not a question', (output) => {
      const verdict = checkInterviewQuestion(output, scope)
      expect(verdict).toMatchObject({ decision: 'block', question: null })
      expect(verdict.checks.at(-1)!.ruleId).toBe('interview_question_schema')
    })
})
