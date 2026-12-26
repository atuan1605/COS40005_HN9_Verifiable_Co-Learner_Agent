import { waitUntil } from '@vercel/functions'
import { sessionStudentId } from '../../shared/student-id'
import { createRequestClient } from '../../shared/supabase-server'
import { apiRoute, modelSettingsFrom } from '../api-route'
import { defaultCourseId } from '../course'
import { NotEnrolledError, SignInRequiredError } from '../request-error'
import { createSupabaseEnrollmentStore } from '../storage/supabase-enrollment-store'
import { afterResponse } from '../turn/after-response'
import { createProductionTurn } from '../turn/production-turn'
import { startTurn } from '../turn/start-turn'
import { flagOnUnlessOff } from '../turn/turn-environment'

export default apiRoute(async (event, { config, connection }) => {
  const studentId = await sessionStudentId(event)
  if (!studentId) throw new SignInRequiredError()
  if (!(await createSupabaseEnrollmentStore(connection).isEnrolled(defaultCourseId, studentId))) throw new NotEnrolledError()

  const source = createProductionTurn({
    connection,
    // The student's conversation is read through their own sign-in, not the secret key.
    reader: createRequestClient(event, config.public.supabaseUrl, config.public.supabasePublishableKey),
    model: modelSettingsFrom(config),
    verifyShield: config.verifyShield,
    sandbox: {
      functionName: config.sandboxFunction,
      region: config.sandboxRegion,
      image: config.sandboxImage,
    },
    learningEventQueue: {
      sandboxRegion: config.sandboxRegion,
      learningEventQueueUrl: config.learningEventQueueUrl,
      learningEventDeadLetterQueueUrl: config.learningEventDeadLetterQueueUrl,
      learningEventDeadLetterQueueArn: config.learningEventDeadLetterQueueArn,
    },
    deferAfterReply(work) {
      waitUntil(afterResponse(event.node.res, work).catch(() => {
        console.error('Could not finish background Co-learner analysis.')
      }))
    },
    settings: {
      // Editor snapshots are refused unless the student turned observation on and
      // the server flag is on (ADR 0022).
      editorSnapshotsOn: flagOnUnlessOff(config.editorSnapshots),
      // Off stops every Teacher check-in, whatever a student chose.
      teacherCheckInsOn: flagOnUnlessOff(config.teacherCheckIns),
      agenticResearch: ['on', 'true', '1'].includes(String(config.agenticResearch).trim().toLowerCase()) ? {} : undefined,
    },
  })

  const turn = await startTurn({
    sessionStudentId: studentId,
    body: await readBody(event),
    acceptsStream: getHeader(event, 'accept')?.includes('application/x-ndjson') === true,
  }, source)
  if (!turn.events) return turn.state

  setResponseHeader(event, 'content-type', 'application/x-ndjson; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-cache, no-transform')
  setResponseHeader(event, 'x-accel-buffering', 'no')
  const encoder = new TextEncoder()
  const events = turn.events
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await events.next()
        if (next.done) {
          controller.close()
          return
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`))
      }
      catch (error) {
        controller.error(error)
      }
    },
  })
  return sendStream(event, stream)
})
