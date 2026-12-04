// Load test of the deployed Learning event queue and Co-learner worker (Spec 08, #537).
// Run from web/ with `pnpm benchmark:load`; see benchmark/README.md for the variables it needs.
// It sends real events to the deployed queue, so the worker calls the model and costs money.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { createSqsEventQueue } from '../../server/co-learner/sqs-event-queue'
import { defaultCourseId } from '../../server/course/course'
import { planLoadEvents, type LoadSource } from './plan'
import { summariseLoad, type QueueSample, type TeacherProbe } from './summary'

if (existsSync('.env')) process.loadEnvFile('.env')

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Set ${name} to run the load test.`)
  return value
}

// A whole number above zero, or the run stops before sending anything.
function count(name: string, fallback: number): number {
  const value = Number(process.env[name]?.trim() || fallback)
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a whole number above 0.`)
  return value
}

function price(name: string, fallback: number): number {
  const value = Number(process.env[name]?.trim() || fallback)
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a price of 0 or more.`)
  return value
}

const settings = {
  baseUrl: required('LOAD_TEST_BASE_URL').replace(/\/$/, ''),
  // Students whose stored failed Submissions and messages are analysed again by the worker.
  studentIds: required('LOAD_TEST_STUDENT_IDS').split(',').map(id => id.trim()).filter(Boolean),
  // A different student whose Teacher turns are timed: the queue's events are unrelated to them.
  probeEmail: required('LOAD_TEST_PROBE_EMAIL'),
  probePassword: required('LOAD_TEST_PROBE_PASSWORD'),
  copies: count('LOAD_TEST_COPIES', 3),
  sourcesPerStudent: count('LOAD_TEST_SOURCES_PER_STUDENT', 10),
  probes: count('LOAD_TEST_PROBES', 5),
  seed: count('LOAD_TEST_SEED', 537),
  drainTimeoutMs: count('LOAD_TEST_DRAIN_TIMEOUT_SECONDS', 900) * 1000,
  price: {
    inputPerMillionUsd: price('LOAD_TEST_INPUT_USD_PER_MILLION', 0.27),
    outputPerMillionUsd: price('LOAD_TEST_OUTPUT_USD_PER_MILLION', 1.1),
  },
  supabaseUrl: required('NUXT_PUBLIC_SUPABASE_URL'),
  publishableKey: required('NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  secretKey: required('NUXT_SUPABASE_SECRET_KEY'),
}

const supabase = createClient(settings.supabaseUrl, settings.secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
const queue = createSqsEventQueue({
  region: process.env.NUXT_SANDBOX_REGION ?? 'ap-southeast-2',
  queueUrl: required('NUXT_LEARNING_EVENT_QUEUE_URL'),
  deadLetterQueueUrl: required('NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_URL'),
  deadLetterQueueArn: required('NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_ARN'),
})

// The stored failed Submissions and student messages of the load students, newest first.
async function loadSources(): Promise<LoadSource[]> {
  const sources: LoadSource[] = []
  for (const studentId of settings.studentIds) {
    const submissions = await supabase.from('submissions')
      .select('id, module_id, exercise_id, created_at')
      .eq('student_id', studentId).eq('course_id', defaultCourseId).eq('outcome', 'failed')
      .order('created_at', { ascending: false }).limit(settings.sourcesPerStudent)
    if (submissions.error) throw new Error(submissions.error.message)
    const messages = await supabase.from('messages')
      .select('id, exercise_id, created_at, conversations!inner(student_id, course_id, module_id)')
      .eq('author', 'student')
      .eq('conversations.student_id', studentId).eq('conversations.course_id', defaultCourseId)
      .order('created_at', { ascending: false }).limit(settings.sourcesPerStudent)
    if (messages.error) throw new Error(messages.error.message)
    for (const row of submissions.data ?? []) {
      sources.push({ kind: 'evidence', studentId, courseId: defaultCourseId, moduleId: row.module_id, exerciseId: row.exercise_id, evidenceRef: row.id, createdAt: row.created_at })
    }
    for (const row of messages.data ?? []) {
      const conversation = (Array.isArray(row.conversations) ? row.conversations[0] : row.conversations) as { module_id: string } | undefined
      if (!conversation || !row.exercise_id) continue
      sources.push({ kind: 'message', studentId, courseId: defaultCourseId, moduleId: conversation.module_id, exerciseId: row.exercise_id, evidenceRef: row.id, createdAt: row.created_at })
    }
  }
  return withoutRuns(sources)
}

const runSource = (source: LoadSource) => source.kind === 'evidence' ? 'submission' : 'student_message'

// Only sources the Co-learner has not analysed yet: an analysed one is refused as a duplicate, so
// it would measure nothing but the model calls duplicates still make.
async function withoutRuns(sources: LoadSource[]): Promise<LoadSource[]> {
  const analysed = await supabase.from('co_learner_runs').select('student_id, source, evidence_ref')
    .in('student_id', settings.studentIds).eq('course_id', defaultCourseId)
    .in('evidence_ref', sources.map(source => source.evidenceRef))
  if (analysed.error) throw new Error(analysed.error.message)
  const seen = new Set((analysed.data ?? []).map(row => `${row.student_id}/${row.source}/${row.evidence_ref}`))
  return sources.filter(source => !seen.has(`${source.studentId}/${runSource(source)}/${source.evidenceRef}`))
}

// The probe student's session cookies, in the form the deployed server reads (@supabase/ssr).
async function probeCookies(): Promise<string> {
  const jar = new Map<string, string>()
  const client = createServerClient(settings.supabaseUrl, settings.publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value)
          else jar.delete(name)
        }
      },
    },
  })
  const { error } = await client.auth.signInWithPassword({ email: settings.probeEmail, password: settings.probePassword })
  if (error) throw new Error(`The probe student could not sign in: ${error.message}`)
  return [...jar].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ')
}

// One Teacher turn, timed from the request to the end of its stream.
async function timedTurn(cookie: string, text: string): Promise<number> {
  const started = performance.now()
  const response = await fetch(`${settings.baseUrl}/turn`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/x-ndjson', cookie },
    body: JSON.stringify({ event: 'message', text }),
  })
  if (!response.ok) throw new Error(`The probe turn failed with ${response.status}.`)
  await response.text()
  return Math.round(performance.now() - started)
}

async function main() {
  const sources = await loadSources()
  if (!sources.length) throw new Error('The load students have no unanalysed failed Submissions or messages left to analyse.')
  const events = planLoadEvents(sources, { copies: settings.copies, seed: settings.seed, now: new Date() })
  const cookie = await probeCookies()
  const probes: TeacherProbe[] = []
  const samples: QueueSample[] = []
  const depthNow = async () => (await queue.stats()).depth

  console.log(`Timing ${settings.probes} Teacher turns with the queue idle.`)
  for (let index = 0; index < settings.probes; index++) {
    probes.push({ phase: 'idle', ms: await timedTurn(cookie, `Load test probe ${index + 1}: what should I try next?`), depth: await depthNow() })
  }

  console.log(`Sending ${events.length} Learning events (${sources.length} sources × ${settings.copies}).`)
  const deadBefore = (await queue.stats()).deadLetters
  const startedAt = Date.now()
  await Promise.all(events.map(event => queue.send(event)))

  // The loaded turns are timed straight after the send, while the queue holds the events, so a
  // fast drain cannot leave them unmeasured.
  for (let index = 0; index < settings.probes; index++) {
    const depth = await depthNow()
    probes.push({ phase: 'loaded', ms: await timedTurn(cookie, `Load test probe under load ${index + 1}: what should I try next?`), depth })
  }

  let drainedAt = startedAt
  while (true) {
    // Depth counts in-flight events too, so zero means the worker has finished them.
    const stats = await queue.stats()
    samples.push({ at: Date.now() - startedAt, depth: stats.depth, oldestAgeSeconds: stats.oldestAgeSeconds })
    if (stats.depth === 0) {
      drainedAt = Date.now()
      break
    }
    if (Date.now() - startedAt > settings.drainTimeoutMs) throw new Error('The queue did not drain in time; is the worker running?')
    await new Promise(resolve => setTimeout(resolve, 5_000))
  }

  // The runs the worker recorded for the sent events. Duplicates record none, so their model calls
  // are not in the cost; see the README.
  const runs = await supabase.from('co_learner_runs').select('input_tokens, output_tokens')
    .in('turn_id', events.map(event => event.turnId))
  if (runs.error) throw new Error(runs.error.message)
  const deadLetters = (await queue.stats()).deadLetters - deadBefore

  const summary = summariseLoad({
    startedAt,
    drainedAt,
    sent: events.length,
    queue: samples,
    runs: (runs.data ?? []).map(run => ({ inputTokens: run.input_tokens, outputTokens: run.output_tokens })),
    probes,
    price: settings.price,
  })
  const report = { ranAt: new Date(startedAt).toISOString(), sources: sources.length, copies: settings.copies, deadLetters, summary, samples, probes }
  mkdirSync('benchmark/results', { recursive: true })
  writeFileSync('benchmark/results/load-latest.json', `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync('benchmark/results/load-latest.md', markdown(report))
  console.log(markdown(report))
  // Events the worker could not process, or a Teacher slowed by unrelated events, fail the run.
  if (deadLetters > 0 || summary.teacher.independentOfDepth !== true) process.exitCode = 1
}

function markdown(report: { ranAt: string, sources: number, copies: number, deadLetters: number, summary: ReturnType<typeof summariseLoad> }): string {
  const { queue: q, worker, teacher, cost } = report.summary
  return [
    `# Learning event load test, ${report.ranAt}`,
    '',
    `${report.sources} sources sent ${report.copies} times each, shuffled.`,
    '',
    '| Measurement | Value |',
    '| --- | --- |',
    `| Queue depth (max) | ${q.maxDepth} |`,
    `| Oldest event age (max) | ${q.maxOldestAgeSeconds ?? 'not reported'} s |`,
    `| Worker throughput | ${worker.analysed} analyses of ${worker.sent} deliveries in ${worker.drainSeconds} s (${worker.analysesPerMinute}/min) |`,
    `| Teacher latency (median, idle → loaded) | ${teacher.idleMedianMs} ms → ${teacher.loadedMedianMs} ms at depth up to ${teacher.maxDepthDuringProbes}; ${teacher.independentOfDepth === null ? 'not measured' : teacher.independentOfDepth ? 'does not grow' : 'GROWS'} |`,
    `| Model cost | ${cost.inputTokens} in + ${cost.outputTokens} out tokens ≈ $${cost.usd} |`,
    `| Events dead-lettered by the run | ${report.deadLetters} |`,
    '',
  ].join('\n')
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message : cause)
  process.exitCode = 1
})
