import { describe, expect, it, vi } from 'vitest'
import { handleSignInCode } from '../../server/auth/handle-sign-in-code'

describe('sign-in code handler', () => {
  it('sends a code to any email, trimmed and lower-cased', async () => {
    const sendCode = vi.fn(async () => {})
    await handleSignInCode({ body: { email: '  Someone@Gmail.com ' }, sendCode })
    expect(sendCode).toHaveBeenCalledExactlyOnceWith('someone@gmail.com')
  })

  it.each([
    'an@example.com',
    '104123456@student.swin.edu.au',
    '104123456@swin.edu.au',
  ])('accepts %j whatever its domain', async (email) => {
    const sendCode = vi.fn(async () => {})
    await handleSignInCode({ body: { email }, sendCode })
    expect(sendCode).toHaveBeenCalledOnce()
  })

  it.each([
    'no-at-sign',
    'x@evil.com@example.com',
    '@example.com',
    'name@nodot',
    'two words@example.com',
    '',
  ])('refuses %j with a clear message and sends no code', async (email) => {
    const sendCode = vi.fn(async () => {})
    await expect(handleSignInCode({ body: { email }, sendCode })).rejects.toMatchObject({
      statusCode: 400,
      message: 'Enter a valid email address, like name@example.com.',
    })
    expect(sendCode).not.toHaveBeenCalled()
  })

  it.each([null, undefined, 'text', {}, { email: 7 }])('refuses a body without an email: %j', async (body) => {
    const sendCode = vi.fn(async () => {})
    await expect(handleSignInCode({ body, sendCode })).rejects.toMatchObject({ statusCode: 400 })
    expect(sendCode).not.toHaveBeenCalled()
  })
})
