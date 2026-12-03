// Metadata identifying the records read for one student's Learning context.
// Implementations bind the read to the server's student and course.
// Each read returns a detached snapshot covering every source, not just the
// bounded/checked records exposed by advisory stores.
export interface LearningStateSourceStore {
  read: (studentId: string, courseId: string) => Promise<unknown>
}
