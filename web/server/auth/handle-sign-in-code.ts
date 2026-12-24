import { isSignUpEmail, signUpEmailRule } from '../../shared/sign-up-email'
import { RequestError } from '../request-error'

export class SignInCodeError extends RequestError {
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'SignInCodeError'
  }
}

export interface SignInCodeRequest {
  body: unknown
  // Asks the auth service to email a 6-digit code; it creates the account on first use.
  sendCode: (email: string) => Promise<void>
}

// A malformed address is refused before any code is sent, so
// no one waits for an email that will never arrive.
export async function handleSignInCode(request: SignInCodeRequest): Promise<void> {
  const email = typeof request.body === 'object' && request.body !== null && 'email' in request.body && typeof request.body.email === 'string'
    ? request.body.email.trim().toLowerCase()
    : null
  if (email === null) throw new SignInCodeError('The email is missing.')
  if (!isSignUpEmail(email)) throw new SignInCodeError(signUpEmailRule)
  await request.sendCode(email)
}
