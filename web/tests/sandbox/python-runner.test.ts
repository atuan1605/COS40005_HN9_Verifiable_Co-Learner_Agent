import { afterAll, describe, expect, it } from 'vitest'
import { RunStopped, type PythonRunner } from '../../app/python/runner'
import { pythonCourse, studyModule } from '../../server/course'
import { createPythonRunner } from '../../server/python/node-runner'

const loops = studyModule(pythonCourse, 'loops')
if (!loops) throw new Error('Module 5 is missing.')
const sumOfAList = loops.exercises[0]

const accumulatorReset = [
  'def total(ds):',
  '    s = 0',
  '    for x in ds:',
  '        s = 0',
  '        s = s + x',
  '    return s',
].join('\n')

describe('python runner', () => {
  // One Python for the file: starting it is what these tests spend their time on. A stopped
  // runner starts a new one by itself.
  const runner: PythonRunner = createPythonRunner()

  afterAll(() => {
    runner.stop()
  })

  it('returns printed stdout', async () => {
    const run = runner.run('print("hello")\n')

    await expect(run.result).resolves.toEqual({
      stdout: 'hello\n',
      stderr: '',
      error: null,
    })
  }, 120_000)

  it('refuses a library outside the approved list and names it', async () => {
    const run = runner.run('import os\nprint("ran")\n')

    await expect(run.result).resolves.toEqual({
      stdout: '',
      stderr: '',
      error: { message: 'The library os is not allowed.', line: 1 },
    })
  }, 120_000)

  it('refuses an unapproved library when checking tests and names it', async () => {
    const check = runner.runTests('import socket\n', [{
      name: 'connected',
      expression: 'True',
      expected: 'True',
    }])

    await expect(check.result).resolves.toEqual({
      results: [{
        name: 'connected',
        passed: false,
        expected: 'True',
        actual: 'The library socket is not allowed.',
      }],
    })
  }, 120_000)

  it('runs an approved library', async () => {
    const run = runner.run('import math\nprint(math.floor(2.9))\n')

    await expect(run.result).resolves.toEqual({
      stdout: '2\n',
      stderr: '',
      error: null,
    })
  }, 120_000)

  it('returns the line of a runtime error', async () => {
    const run = runner.run([
      'print("before")',
      'bad = 1 / 0',
      'print("after")',
    ].join('\n'))

    await expect(run.result).resolves.toEqual({
      stdout: 'before\n',
      stderr: '',
      error: {
        message: 'ZeroDivisionError: division by zero',
        line: 2,
      },
    })
  }, 120_000)

  it('returns the line of a syntax error', async () => {
    const run = runner.run([
      'print("before")',
      'def =',
      'print("after")',
    ].join('\n'))

    await expect(run.result).resolves.toEqual({
      stdout: '',
      stderr: '',
      error: {
        message: 'SyntaxError: invalid syntax',
        line: 2,
      },
    })
  }, 120_000)

  it('stops a running program and runs again', async () => {
    const hanging = runner.run('while True:\n    pass\n')
    expect(hanging.started).toBeInstanceOf(Promise)
    await hanging.started
    runner.stop()

    await expect(hanging.result).rejects.toBeInstanceOf(RunStopped)

    const again = runner.run('print("again")')
    await expect(again.result).resolves.toEqual({
      stdout: 'again\n',
      stderr: '',
      error: null,
    })
  }, 120_000)

  it('passes every exercise when the reference solution is submitted', async () => {
    for (const module of pythonCourse.studyModules) {
      for (const exercise of module.exercises) {
        const check = runner.runTests(exercise.referenceSolution, exercise.tests)
        const report = await check.result
        expect(report.results, `${module.id} ${exercise.id}`).toEqual(
          exercise.tests.map(test => ({
            name: test.name,
            passed: true,
            expected: test.expected,
            actual: test.expected,
          })),
        )
      }
    }
  }, 120_000)

  it('fails the sum tests when the total is reset inside the loop', async () => {
    const check = runner.runTests(accumulatorReset, sumOfAList.tests)

    await expect(check.result).resolves.toEqual({
      results: [
        { name: 'three numbers', passed: false, expected: '6', actual: '3' },
        { name: 'one number', passed: true, expected: '10', actual: '10' },
        { name: 'empty list', passed: true, expected: '0', actual: '0' },
      ],
    })
  }, 120_000)
})
