import { teacherPausedReason } from '../../shared/interview'
import { RequestError, SignInRequiredError } from '../request-error'

export { SignInRequiredError }

export class UnknownExerciseError extends RequestError {
  readonly statusCode = 400

  constructor() {
    super('That exercise is not part of this module.')
    this.name = 'UnknownExerciseError'
  }
}

export class InterviewInProgressError extends RequestError {
  readonly statusCode = 409

  constructor() {
    super(teacherPausedReason)
    this.name = 'InterviewInProgressError'
  }
}
