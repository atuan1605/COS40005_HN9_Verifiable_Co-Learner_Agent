// The Course outline a student can browse: every part and module of the course
// with its goals and how much it holds. It carries no quiz questions, tests or
// solutions, so a closed module can be listed without giving anything away.
export interface CourseOutlineModule {
  id: string
  number: number
  name: string
  summary: string
  available: boolean
  exerciseCount: number
  quizCount: number
}

export interface CourseOutline {
  title: string
  masteryPercent: number
  parts: readonly { name: string, modules: readonly CourseOutlineModule[] }[]
}
