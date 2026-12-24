import { RequestError, SignInRequiredError } from '../request-error'

export { SignInRequiredError }

export class UnknownExerciseError extends RequestError {
  readonly statusCode = 400

  constructor() {
    super('That exercise is not part of this module.')
    this.name = 'UnknownExerciseError'
  }
}
