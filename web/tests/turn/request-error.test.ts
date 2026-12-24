import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminRequestError } from '../../server/admin/administrator'
import { apiRoute } from '../../server/api-route'
import { InjectionSuiteInvalidError } from '../../server/cyber-security'
import { handleLecturer } from '../../server/lecturer/handle-lecturer'
import { httpErrorOf, SignInRequiredError } from '../../server/request-error'
import { SubmissionNotFoundError } from '../../server/storage/submission-store'

describe('httpErrorOf', () => {
  it.each([
    [new SignInRequiredError(), 401, 'Sign in required'],
    [new AdminRequestError('The student is missing.'), 400, 'The student is missing.'],
    [new SubmissionNotFoundError(), 404, 'That submission does not exist.'],
  ])('answers %s with its status and words', (error, statusCode, statusMessage) => {
    expect(httpErrorOf(error)).toEqual({ statusCode, statusMessage })
  })

  it('lists an invalid suite\'s problems as data, not in the message', () => {
    expect(httpErrorOf(new InjectionSuiteInvalidError(['No cases.']))).toEqual({
      statusCode: 500, statusMessage: 'The injection suite is invalid', data: { problems: ['No cases.'] },
    })
  })

  it('leaves a fault alone, even one with a status code', () => {
    expect(httpErrorOf(new Error('boom'))).toBeNull()
    expect(httpErrorOf(Object.assign(new Error('provider: key sk-123 refused'), { statusCode: 401 }))).toBeNull()
  })

  it('keeps a lecturer\'s refusal readable', async () => {
    const refused = await handleLecturer({ email: null, lecturerEmails: '', store: {} as never }).catch(error => error)

    expect(httpErrorOf(refused)).toEqual({ statusCode: 401, statusMessage: 'Sign in required' })
  })
})

describe('apiRoute', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubNitro() {
    const headers: Record<string, string> = {}
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
    vi.stubGlobal('setResponseHeader', (_event: unknown, name: string, value: string) => { headers[name] = value })
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { supabaseUrl: 'http://db' }, supabaseSecretKey: 'secret' }))
    vi.stubGlobal('createError', (fields: object) => Object.assign(new Error('http'), fields))
    return headers
  }

  it('hands the route its connection and lets nothing be cached', async () => {
    const headers = stubNitro()
    const route = apiRoute(async (_event, { connection }) => connection) as unknown as (event: unknown) => Promise<unknown>

    await expect(route({})).resolves.toEqual({ url: 'http://db', secretKey: 'secret' })
    expect(headers['Cache-Control']).toBe('private, no-store')
  })

  it('turns a refusal into its status and passes a fault on unchanged', async () => {
    stubNitro()
    const fault = new Error('boom')
    const refused = apiRoute(async () => { throw new SignInRequiredError() }) as unknown as (event: unknown) => Promise<unknown>
    const broken = apiRoute(async () => { throw fault }) as unknown as (event: unknown) => Promise<unknown>

    await expect(refused({})).rejects.toMatchObject({ statusCode: 401, statusMessage: 'Sign in required' })
    await expect(broken({})).rejects.toBe(fault)
  })
})
