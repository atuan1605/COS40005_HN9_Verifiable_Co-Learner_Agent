import { RequestError, SignInRequiredError } from '../request-error'

// Who the administrator is, and the one guard every administrator endpoint calls before it reads
// or changes anything.

export { SignInRequiredError }

export class ProductOwnerRequiredError extends RequestError {
  readonly statusCode = 403

  constructor() {
    super('Administrator access required')
    this.name = 'ProductOwnerRequiredError'
  }
}

// The request is not one this endpoint can act on.
export class AdminRequestError extends RequestError {
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'AdminRequestError'
  }
}

export class AdminNotFoundError extends RequestError {
  readonly statusCode = 404

  constructor() {
    super('Student not found')
    this.name = 'AdminNotFoundError'
  }
}

export interface AdministratorCaller {
  // The signed-in staff member's email, or null with no session.
  email: string | null
  // ADMIN_EMAILS, comma separated.
  adminEmails: string
}

export function requireProductOwner(caller: AdministratorCaller): string {
  const email = caller.email?.trim() ?? ''
  if (email === '') throw new SignInRequiredError()
  if (!isProductOwner(email, caller.adminEmails)) throw new ProductOwnerRequiredError()
  return email
}

export function isProductOwner(email: string, adminEmails: string): boolean {
  const allowed = adminEmails
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(entry => entry.length > 0)
  return allowed.includes(email.trim().toLowerCase())
}

// The body as an object whose fields are still unchecked; anything else has no fields.
export function requestFields(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
}
