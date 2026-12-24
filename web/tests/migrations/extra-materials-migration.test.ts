import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const sql = readFileSync(new URL('../../../supabase/migrations/20261211010000_course_extra_materials.sql', import.meta.url), 'utf8')
const spec = JSON.parse(readFileSync(new URL('../../course-specs/intro-python.json', import.meta.url), 'utf8'))

it('adds the first two Extra Materials the bundled course spec lists', () => {
  const list = JSON.parse(/select '(\[[\s\S]*?\])'::jsonb/.exec(sql)![1]!)
  expect(list).toEqual(spec.extraMaterials.slice(0, 2))
})
