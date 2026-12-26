import { createClient } from '@supabase/supabase-js'
import type { Department } from '../../shared/department'
import type { ProfileStore, StoredProfile } from './profile-store'

export function createSupabaseProfileStore(options: { url: string, secretKey: string }): ProfileStore {
  const supabase = createClient(options.url, options.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  async function readRow(studentId: string): Promise<StoredProfile> {
    const result = await supabase.from('students')
      .select('display_name, student_number, campus, department, picture_path, editor_observation, teacher_check_ins')
      .eq('id', studentId)
      .maybeSingle()
    if (result.error) throw new Error(result.error.message)
    if (!result.data) throw new Error('That student has no profile.')
    return {
      displayName: result.data.display_name,
      studentNumber: result.data.student_number,
      campus: result.data.campus,
      department: result.data.department,
      picturePath: result.data.picture_path,
      editorObservation: result.data.editor_observation,
      teacherCheckIns: result.data.teacher_check_ins,
    }
  }

  return {
    read: readRow,
    async chooseCampus(studentId, campus) {
      const result = await supabase.rpc('choose_student_campus', { target: studentId, new_campus: campus })
      if (result.error) throw new Error(result.error.message)
      return result.data === 'chosen' ? 'chosen' : 'already-chosen'
    },
    async save(studentId, change) {
      const patch: { display_name?: string, picture_path?: string | null, editor_observation?: boolean, teacher_check_ins?: boolean, department?: Department } = {}
      if (change.displayName !== undefined) patch.display_name = change.displayName
      if (change.picturePath !== undefined) patch.picture_path = change.picturePath
      if (change.editorObservation !== undefined) patch.editor_observation = change.editorObservation
      if (change.teacherCheckIns !== undefined) patch.teacher_check_ins = change.teacherCheckIns
      if (change.department !== undefined) patch.department = change.department
      const result = await supabase.from('students').update(patch).eq('id', studentId)
      if (result.error) throw new Error(result.error.message)
      return readRow(studentId)
    },
  }
}
