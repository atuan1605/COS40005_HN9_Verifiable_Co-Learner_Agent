// An error whose status and words the caller is meant to see. Every route answers one with that
// status (see api-route.ts); any other error is a fault, and its words stay on the server.

export abstract class RequestError extends Error {
  abstract readonly statusCode: number

  // What the caller reads. Overridden where the message holds more than they should.
  get publicMessage(): string {
    return this.message
  }

  // Sent beside the message, when there is something a page can list.
  get data(): unknown {
    return undefined
  }
}

export class SignInRequiredError extends RequestError {
  readonly statusCode = 401

  constructor() {
    super('Sign in required')
    this.name = 'SignInRequiredError'
  }
}

// A student studies only the courses they are enrolled in; their lecturer can take them off one.
export class NotEnrolledError extends RequestError {
  readonly statusCode = 403

  constructor() {
    super('You are not enrolled in this course. Contact your lecturer.')
    this.name = 'NotEnrolledError'
  }
}

// How a route answers an error, or null when it is not the caller's to read. Only a RequestError:
// a model provider's error has a status code too, and its words must not leave the server.
export function httpErrorOf(error: unknown): { statusCode: number, statusMessage: string, data?: unknown } | null {
  if (!(error instanceof RequestError)) return null
  const data = error.data
  return { statusCode: error.statusCode, statusMessage: error.publicMessage, ...(data === undefined ? {} : { data }) }
}
