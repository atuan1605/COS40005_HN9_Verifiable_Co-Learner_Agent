import { describe, expect, it } from 'vitest'
import { materialSearch } from '../../app/lecturer/material-search'

const statuses = [
  { url: '/ready.pdf', status: 'ready' as const, error: null },
  { url: '/failed.pdf', status: 'failed' as const, error: 'No text was found.' },
  { url: '/waiting.pdf', status: 'pending' as const, error: null },
]

describe('what the Course editor says about searching a file', () => {
  it('offers a retry, with the reason, for a published file that is not searchable', () => {
    expect(materialSearch(statuses, '/failed.pdf')).toMatchObject({ text: 'Teacher agent can\'t search this file yet.', detail: 'No text was found.', retry: true })
    expect(materialSearch(statuses, '/waiting.pdf')).toMatchObject({ text: 'Teacher agent can\'t search this file yet.', retry: true })
  })

  it('offers none for a searchable or unpublished file', () => {
    expect(materialSearch(statuses, '/ready.pdf')).toMatchObject({ text: 'The Teacher agent can search this file.', retry: false })
    expect(materialSearch(statuses, '/new.pdf')).toMatchObject({ text: 'The Teacher agent can search this file after you publish.', retry: false })
  })

  it('says nothing until the server has answered', () => {
    expect(materialSearch(null, '/ready.pdf')).toBeNull()
  })
})
