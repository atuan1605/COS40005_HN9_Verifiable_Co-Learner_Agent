// Metadata identifying the records read for one student's Learning context.
// Implementations bind the read to the server's student and course.
export interface LearningStateSourceStore {
  read: (studentId: string, courseId: string) => Promise<unknown>
}
