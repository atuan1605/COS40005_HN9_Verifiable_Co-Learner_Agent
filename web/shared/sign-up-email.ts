export const signUpEmailRule = 'Enter a valid email address, like name@example.com.'

// Any address with one @, a name before it and a dotted domain after it can sign
// up; there is no longer a domain restriction.
export function isSignUpEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}
