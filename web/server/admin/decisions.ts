import type { AdminChain, AdminDecision, AdminDecisions } from '../../shared/admin'
import { isStudentNumber } from '../../shared/student-number'
import type { DecisionLogStore, DecisionQuery, DecisionRecord } from '../storage/decision-log'
import type { StudentDirectoryStore } from '../storage/student-directory'
import { AdminRequestError, requestFields, requireProductOwner, type AdministratorCaller } from './administrator'

export interface DecisionsRequest extends AdministratorCaller {
  decisions: DecisionLogStore
  // Absent when the student directory cannot be read.
  students?: Pick<StudentDirectoryStore, 'numbersOf' | 'idOfNumber'>
  body: unknown
}

type StudentNumbers = DecisionsRequest['students']

// The decision log and its hash chain: verified, or the first decision that no longer matches, so
// the page can name it.
export async function handleDecisions(request: DecisionsRequest): Promise<AdminDecisions> {
  requireProductOwner(request)
  const { decisions: log, students } = request
  const read = await readDecisions(log, students, decisionQuery(request.body))
  return { decisions: read.decisions, decisionFilterMessage: read.message, chain: await readChain(log, students) }
}

// The decisions the filters ask for, each with its student's Student number. A student filter in
// the Student number format is turned into that student's account ID first; one that matches
// nobody reads nothing and says so, as does one that cannot be looked up because the student
// directory is unavailable. Anything else is taken as an account ID.
async function readDecisions(
  log: DecisionLogStore,
  students: StudentNumbers,
  query: DecisionQuery,
): Promise<{ decisions: AdminDecision[], message: string | null }> {
  const asNumber = query.studentId?.toUpperCase()
  if (asNumber !== undefined && isStudentNumber(asNumber)) {
    if (!students) {
      return { decisions: [], message: 'The student directory is unavailable, so decisions cannot be found by Student number.' }
    }
    const studentId = await students.idOfNumber(asNumber)
    if (studentId === null) return { decisions: [], message: `No student has the Student number ${asNumber}.` }
    query = { ...query, studentId }
  }
  return { decisions: await withStudentNumbers(await log.list(query), students), message: null }
}

// The chain check as the log reports it, with the first broken decision's Student number looked up
// like every listed decision's. The stored row and its hash are left untouched.
async function readChain(log: DecisionLogStore, students: StudentNumbers): Promise<AdminChain> {
  const chain = await log.chain()
  if (chain.status === 'verified' || !chain.decision) return chain
  const [decision] = await withStudentNumbers([chain.decision], students)
  return { ...chain, decision: decision! }
}

// Each decision with its student's Student number, or null for a deleted student. Without the
// student directory no number is known, so none is given rather than calling everyone deleted.
async function withStudentNumbers(rows: DecisionRecord[], students: StudentNumbers): Promise<AdminDecision[]> {
  if (!students) return rows
  const numbers = rows.length > 0
    ? await students.numbersOf([...new Set(rows.map(row => row.studentId))])
    : new Map<string, string>()
  return rows.map(row => ({ ...row, studentNumber: numbers.get(row.studentId) ?? null }))
}

function decisionQuery(body: unknown): DecisionQuery {
  const { verdict, studentId } = requestFields(body)
  const query: DecisionQuery = {}
  if (verdict !== undefined && verdict !== null && verdict !== '') {
    if (verdict !== 'allow' && verdict !== 'block' && verdict !== 'downgrade' && verdict !== 'trim') {
      throw new AdminRequestError('The verdict filter is not allow, block, downgrade, or trim.')
    }
    query.verdict = verdict
  }
  if (studentId !== undefined && studentId !== null) {
    if (typeof studentId !== 'string') throw new AdminRequestError('The student filter is not text.')
    if (studentId.trim()) query.studentId = studentId.trim()
  }
  return query
}
