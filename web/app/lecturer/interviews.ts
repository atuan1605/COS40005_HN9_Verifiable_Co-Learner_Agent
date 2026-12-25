import { shallowRef } from 'vue'
import type { LecturerInterviewRequest, LecturerInterviewStudent, LecturerInterviewView } from '#shared/interview'

// The Interview locks on the lecturer's Students tab. The states come from the server's clock;
// the page only counts its minutes down.

// The student's state now: a Start window that has run out on screen reads as missed.
function stateAt(student: LecturerInterviewStudent, serverNow: number) {
  if (student.state === 'unlocked' && student.startBy && Date.parse(student.startBy) <= serverNow) return 'missed'
  return student.state
}

export function interviewStateText(student: LecturerInterviewStudent, serverNow: number): string {
  const state = stateAt(student, serverNow)
  const text = state === 'unlocked'
    ? `Unlocked, ${Math.ceil((Date.parse(student.startBy!) - serverNow) / 60_000)} min left`
    : { locked: 'Locked', in_progress: 'In progress', missed: 'Missed' }[state]
  return student.finished ? `${text} · ${student.finished} finished` : text
}

export function interviewAction(student: LecturerInterviewStudent, serverNow: number): 'lock' | 'unlock' {
  const state = stateAt(student, serverNow)
  return state === 'unlocked' || state === 'in_progress' ? 'lock' : 'unlock'
}

// A number field's value when it is a whole number inside the limits, otherwise null.
export function wholeNumberIn(value: number | string, { min, max }: { min: number, max: number }): number | null {
  const number = value === '' ? Number.NaN : Number(value)
  return Number.isInteger(number) && number >= min && number <= max ? number : null
}

export interface LecturerInterviewsApi {
  read: () => Promise<LecturerInterviewView>
  change: (request: LecturerInterviewRequest) => Promise<LecturerInterviewView>
}

// A lock that would end Interviews waits here until the lecturer says so.
export interface PendingLock {
  studentNumbers: string[] | 'all'
  // The students in the middle of an Interview.
  ending: string[]
}

export function createLecturerInterviews(api: LecturerInterviewsApi, clock: () => number = Date.now) {
  const view = shallowRef<LecturerInterviewView | null>(null)
  const loadFailed = shallowRef(false)
  const changeFailed = shallowRef(false)
  const busy = shallowRef(false)
  const pendingLock = shallowRef<PendingLock | null>(null)
  // How far the server's clock is ahead of this one.
  let ahead = 0

  function take(next: LecturerInterviewView) {
    ahead = Date.parse(next.now) - clock()
    view.value = next
    loadFailed.value = false
  }

  async function load() {
    try {
      take(await api.read())
    }
    catch {
      loadFailed.value = true
    }
  }

  // One request at a time; false when it failed or another was under way.
  async function run(work: () => Promise<void>): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    changeFailed.value = false
    try {
      await work()
      return true
    }
    catch {
      changeFailed.value = true
      return false
    }
    finally {
      busy.value = false
    }
  }

  const change = (request: LecturerInterviewRequest) => run(async () => take(await api.change(request)))

  // Reads first, so a student who has started since the page read them is not ended unasked.
  const lock = (studentNumbers: string[] | 'all') => run(async () => {
    pendingLock.value = null
    const fresh = await api.read()
    take(fresh)
    const ending = fresh.students
      .filter(student => student.state === 'in_progress'
        && (studentNumbers === 'all' || studentNumbers.includes(student.studentNumber)))
      .map(student => student.studentNumber)
    if (ending.length) pendingLock.value = { studentNumbers, ending }
    else take(await api.change({ action: 'lock', studentNumbers }))
  })

  async function confirmLock() {
    const pending = pendingLock.value
    if (!pending) return
    if (await change({ action: 'lock', studentNumbers: pending.studentNumbers })) pendingLock.value = null
  }

  function cancelLock() {
    pendingLock.value = null
  }

  return {
    view, loadFailed, changeFailed, busy, pendingLock,
    serverNow: () => clock() + ahead,
    load, change, lock, confirmLock, cancelLock,
  }
}

export type LecturerInterviews = ReturnType<typeof createLecturerInterviews>
