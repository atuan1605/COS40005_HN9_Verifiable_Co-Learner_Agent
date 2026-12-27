import { describe, expect, it } from 'vitest'
import { createCourseChecker } from '../../app/lecturer/course-checks'
import { pythonCourseSpec } from '../../server/course/python-course'
import { createPythonRunner } from '../../server/python/node-runner'
import type { AssistantModule } from '../../shared/assistant'

describe('the bundled Python course', () => {
  it('has no verified issue', async () => {
    const python = createPythonRunner()
    const checker = createCourseChecker(() => python)
    const spec = structuredClone(pythonCourseSpec) as any
    const issues = []
    let unchecked = false
    for (const module of spec.modules as AssistantModule[]) {
      const report = await checker.checkModule(module, spec.parts)
      issues.push(...report.issues)
      unchecked ||= report.unchecked
    }
    python.stop()
    expect(unchecked).toBe(false)
    expect(issues).toEqual([])
  }, 300_000)
})
