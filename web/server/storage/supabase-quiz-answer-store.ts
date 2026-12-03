import { createClient } from '@supabase/supabase-js'
import { byTime, quizObservation, type QuizAnswerRow, type QuizAnswerStore, type RecordedQuizAnswer } from './quiz-answer-store'

const selected = 'recorded_at, student_id, module_id, question_id, choice, correct'

// Postgres raises this on a unique-constraint violation.
const uniqueViolation = '23505'
// PostgREST answers this for a table it does not know. Until the quiz_retries
// migration is applied (the schema push runs after the deploy starts), the
// store reads no retries and writes none, rather than failing every quiz view.
const missingTable = 'PGRST205'

// Scoped to one course: it reads and writes only that course's rows.
export function createSupabaseQuizAnswerStore(options: {
  url: string
  secretKey: string
  courseId: string
}): QuizAnswerStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  async function existing(studentId: string, moduleId: string, questionId: string): Promise<QuizAnswerRow> {
    const result = await supabase
      .from('quiz_answers')
      .select(selected)
      .eq('student_id', studentId)
      .eq('course_id', options.courseId)
      .eq('module_id', moduleId)
      .eq('question_id', questionId)
      .single()
    if (result.error) throw new Error(result.error.message)
    return presentQuizAnswer(result.data)
  }

  async function allRows(table: 'quiz_answers' | 'quiz_retries', studentId: string) {
    const rows: QuizAnswerRow[] = []
    const pageSize = 500
    for (let offset = 0; ; offset += pageSize) {
      const result = await supabase.from(table).select(selected)
        .eq('student_id', studentId)
        .eq('course_id', options.courseId)
        .order('recorded_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1)
      if (result.error?.code === missingTable && table === 'quiz_retries') return rows
      if (result.error) throw new Error(result.error.message)
      rows.push(...result.data.map(presentQuizAnswer))
      if (result.data.length < pageSize) return rows
    }
  }

  return {
    async observationsForStudent(studentId) {
      const [answers, retries] = await Promise.all([allRows('quiz_answers', studentId), allRows('quiz_retries', studentId)])
      return byTime([...answers, ...retries]).map(quizObservation)
    },
    async recordRetry(retry) {
      const first = await supabase.from('quiz_answers').select('correct')
        .eq('student_id', retry.studentId).eq('course_id', options.courseId)
        .eq('module_id', retry.moduleId).eq('question_id', retry.questionId)
        .maybeSingle()
      if (first.error) throw new Error(first.error.message)
      if (!first.data || first.data.correct) return { stored: false }
      const result = await supabase.from('quiz_retries').insert({
        student_id: retry.studentId,
        course_id: options.courseId,
        module_id: retry.moduleId,
        question_id: retry.questionId,
        choice: retry.choice,
        correct: retry.correct,
        event_id: retry.eventId,
      })
      // A resent event, or a second right retry, meets a unique index: nothing more is written.
      if (result.error) {
        if (result.error.code === uniqueViolation || result.error.code === missingTable) return { stored: false }
        throw new Error(result.error.message)
      }
      return { stored: true }
    },
    async record(answer): Promise<RecordedQuizAnswer> {
      const result = await supabase
        .from('quiz_answers')
        .insert({
          student_id: answer.studentId,
          course_id: options.courseId,
          module_id: answer.moduleId,
          question_id: answer.questionId,
          choice: answer.choice,
          correct: answer.correct,
        })
        .select(selected)
        .single()
      // The unique constraint keeps only the first answer. A second one is not
      // an error: the first answer stands and comes back unchanged.
      if (result.error) {
        if (result.error.code === uniqueViolation) {
          return { row: await existing(answer.studentId, answer.moduleId, answer.questionId), stored: false }
        }
        throw new Error(result.error.message)
      }
      return { row: presentQuizAnswer(result.data), stored: true }
    },
    async forStudentModule(studentId, moduleId) {
      const result = await supabase
        .from('quiz_answers')
        .select(selected)
        .eq('student_id', studentId)
        .eq('course_id', options.courseId)
        .eq('module_id', moduleId)
        .order('recorded_at', { ascending: true })
        .order('id', { ascending: true })
      if (result.error) throw new Error(result.error.message)
      const retries = await supabase.from('quiz_retries').select(selected)
        .eq('student_id', studentId)
        .eq('course_id', options.courseId)
        .eq('module_id', moduleId)
        .order('recorded_at', { ascending: true })
        .order('id', { ascending: true })
      if (retries.error && retries.error.code !== missingTable) throw new Error(retries.error.message)
      const retryRows = retries.data ?? []
      return (result.data ?? []).map((row) => {
        const latest = retryRows.filter(item => item.question_id === row.question_id).at(-1)
        return {
          ...presentQuizAnswer(row),
          ...(latest ? { retry: { time: latest.recorded_at, choice: latest.choice, correct: latest.correct } } : {}),
        }
      })
    },
  }
}

interface QuizAnswerRecord {
  recorded_at: string
  student_id: string
  module_id: string
  question_id: string
  choice: number
  correct: boolean
}

function presentQuizAnswer(row: QuizAnswerRecord): QuizAnswerRow {
  return {
    time: row.recorded_at,
    studentId: row.student_id,
    moduleId: row.module_id,
    questionId: row.question_id,
    choice: row.choice,
    correct: row.correct,
  }
}
