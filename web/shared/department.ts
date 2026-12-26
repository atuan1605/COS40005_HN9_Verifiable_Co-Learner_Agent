export const departments = ['Computer Science', 'Business', 'Media'] as const

export type Department = typeof departments[number]

export const departmentRule = 'Choose Computer Science, Business or Media.'

export function isDepartment(value: unknown): value is Department {
  return typeof value === 'string' && (departments as readonly string[]).includes(value)
}
