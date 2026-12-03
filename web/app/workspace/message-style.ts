// How a message looks, by author: shared by the student's conversation panel and the
// staff conversation page, so staff read a conversation as the student saw it.

export const bubbleClass = {
  student: 'rounded-2xl rounded-tr-sm bg-self px-4 py-3 text-on-self',
  teacher: 'rounded-2xl rounded-tl-sm border border-ink-200 bg-paper px-4 py-3 text-ink-900 shadow-xs',
} as const

export const portraitSrc = {
  student: '/portraits/student.png',
  teacher: '/portraits/teacher.png',
} as const

export const portraitClass = {
  student: 'border-ink-300 bg-ink-100 shadow-[-2px_2px_0_0_var(--color-ink-400)]',
  teacher: 'border-brand-200 bg-brand-50 shadow-[2px_2px_0_0_var(--color-brand-300)]',
} as const

export const nameClass = {
  student: 'text-on-self',
  teacher: 'text-ink-900',
} as const

// The role and time beside the name: quiet, but still readable on each bubble.
export const metaClass = {
  student: 'text-on-self/75',
  teacher: 'text-ink-500',
} as const

// A system message: a centred pill, not a bubble.
export const eventClass = 'rounded-full bg-ink-100 px-3 py-1 text-center text-xs text-ink-600'
