import { describe, expect, it } from 'vitest'
import { researchFindingsFor } from '../server/agents'
import { planningBrief } from '../server/co-learner'

const moduleId = 'getting_started'
const moduleName = 'Getting started'

const passage = {
  passageId: 'p1',
  documentTitle: 'The Python Handbook',
  section: 'Printing text',
  page: 14,
}

const revisedPassage = {
  passageId: 'p2',
  documentTitle: 'The Python Handbook',
  section: 'Order of execution',
  page: null,
}

function briefPassageFindings(passages: readonly typeof passage[]) {
  const brief = planningBrief(
    { studentId: 'someone', courseId: 'intro_python', moduleId, exercise: { id: 'say_hello' } },
    {
      modules: [{ id: moduleId, name: moduleName, exercises: [], quiz: [] }],
      weakSpots: [],
      quizAnswers: [],
      masteries: [],
      masteryThreshold: 0.8,
      approaches: [],
      passages: passages.map(item => ({ moduleId, passage: item })),
    },
  )
  return brief.findings.filter(finding => finding.record.startsWith('passage:'))
}

describe('research findings a plan decision keeps', () => {
  it('states each passage exactly as the Planning brief does, plus where it is', () => {
    const findings = researchFindingsFor([{ moduleId, moduleName, passage }])

    expect(findings.findings).toEqual(briefPassageFindings([passage]).map(finding => ({
      ...finding,
      documentTitle: passage.documentTitle,
      section: passage.section,
      page: passage.page,
    })))
    expect(findings.findings).toEqual([{
      id: 'passage:getting_started:passage:p1',
      record: 'passage:p1',
      moduleId,
      text: 'A concept question in Getting started was answered from \u00a7Printing text of The Python Handbook, p. 14.',
      documentTitle: 'The Python Handbook',
      section: 'Printing text',
      page: 14,
    }])
  })

  it('keeps one finding per passage and leaves out the page when the passage has none', () => {
    const findings = researchFindingsFor([
      { moduleId, moduleName, passage: revisedPassage },
      { moduleId, moduleName, passage: revisedPassage },
    ])

    expect(findings.findings).toHaveLength(1)
    expect(findings.findings[0]).toMatchObject({
      id: 'passage:getting_started:passage:p2',
      record: 'passage:p2',
      text: 'A concept question in Getting started was answered from \u00a7Order of execution of The Python Handbook.',
      page: null,
    })
  })

  it('states no findings when the server chose no passage', () => {
    expect(researchFindingsFor([])).toEqual({ findings: [] })
  })
})
