<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import UnavailableNotice from '~/components/UnavailableNotice.vue'
import type { ReviewMistakeRecord, ReviewNamedTarget, StaffReview } from '#shared/staff-review'
import CoLearnerRunsTable from '~/components/review/CoLearnerRunsTable.vue'
import ConversationList from '~/components/review/ConversationList.vue'
import CourseProgressSection from '~/components/review/CourseProgressSection.vue'
import DailyPlanCard from '~/components/review/DailyPlanCard.vue'
import InterviewsSection from '~/components/review/InterviewsSection.vue'
import LatestActivityTable from '~/components/review/LatestActivityTable.vue'
import LearningPlanCard from '~/components/review/LearningPlanCard.vue'
import ReviewNavbar from '~/components/review/ReviewNavbar.vue'
import { lecturerBack } from '~/lecturer/place'
import { hintUseText } from '~/review/pattern-text'
import { reviewSections, sectionInView } from '~/review/review-navigation'
import { timeText } from '~/staff/time-text'

definePageMeta({ middleware: 'signed-in' })

const route = useRoute()
const studentNumber = String(route.params.studentNumber)
useHead({ title: `Review ${studentNumber}` })

// Opening the page is what writes the staff access log, so it is read once on
// the server, and again from the browser only when the reader asks to try again.
const { data, error, status, refresh } = useFetch<StaffReview>('/api/staff/review', {
  key: `staff-review-${studentNumber}`,
  query: { studentNumber },
  getCachedData: () => undefined,
  lazy: true,
})

const refused = computed(() => error.value?.statusCode === 403 || error.value?.statusCode === 401)
const missing = computed(() => error.value?.statusCode === 404)
const unavailable = computed(() => Boolean(error.value) && !refused.value && !missing.value)

const administrator = useProductOwner()
// While the navbar's phone menu is open, the page under it is inert.
const menuOpen = ref(false)
// A lecturer goes back to the place on the lecturer page the review was opened from; the links to
// this review's other pages keep that place, so Back from them returns here and then there.
const fromQuery = useCarriedFrom()
const back = computed(() => administrator.value
  ? { to: '/admin/students', label: 'Back to students' }
  : lecturerBack(route.query.from))

// The submissions start collapsed. A link to one of them (from a Mistake record or a Co-learner
// run) opens the section first, so the browser can scroll to it.
const submissionsOpen = ref(false)
function openLinkedSubmission() {
  if (!window.location.hash.startsWith('#submission-')) return
  submissionsOpen.value = true
  const target = window.location.hash.slice(1)
  nextTick(() => document.getElementById(target)?.scrollIntoView())
}
// The record can load after the page opens, so the linked submission is opened
// once the record is on screen rather than on mount.
let linkOpened = false
function openLinkOnce() {
  if (linkOpened || !data.value) return
  linkOpened = true
  openLinkedSubmission()
}
onMounted(() => {
  openLinkOnce()
  window.addEventListener('hashchange', openLinkedSubmission)
})
watch(data, () => nextTick(openLinkOnce))
onBeforeUnmount(() => window.removeEventListener('hashchange', openLinkedSubmission))

function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return minutes === 0 ? `${seconds}s` : `${minutes}m ${seconds % 60}s`
}

function targetText(targets: readonly ReviewNamedTarget[]): string {
  return targets.map(target => target.title).join(', ')
}

// Each source's name, and the words of the link to its evidence.
const mistakeSources: Record<ReviewMistakeRecord['source'], { name: string, link: string }> = {
  submission: { name: 'Submission', link: 'Open the submission' },
  run: { name: 'Run', link: 'Open the run' },
  quiz_answer: { name: 'Quiz answer', link: 'Open the answer' },
  student_message: { name: 'Chat message', link: 'Open the message' },
  snapshot: { name: 'Editor snapshot', link: 'Open the snapshot (code not kept)' },
}

function mistakeTarget(record: ReviewMistakeRecord): string {
  return record.exerciseId ?? (record.questionId ? `question ${record.questionId}` : '')
}

const outcomes: Record<string, string> = { passed: 'Passed', failed: 'Failed', refused: 'Not checked' }
const signalTitles: Record<string, string> = {
  large_paste_then_pass: 'A large paste came before a pass',
  pass_without_run: 'A pass with no run before it',
}

// The prompts table shows a page at a time, so a long history stays short.
const signalsPerPage = 5
const signalPage = ref(1)
const signalPageCount = computed(() => Math.max(1, Math.ceil((data.value?.signals.length ?? 0) / signalsPerPage)))
const pagedSignals = computed(() => (data.value?.signals ?? []).slice((signalPage.value - 1) * signalsPerPage, signalPage.value * signalsPerPage))

const checkInCount = computed(() => {
  const checkIns = data.value?.checkIns
  return checkIns ? checkIns.delivered + checkIns.silent + checkIns.stale : 0
})
const usefulnessText = computed(() => `${Math.round((data.value?.checkIns.usefulnessRate ?? 0) * 100)}%`)

// A signal's event link turns the activity table to the page holding the event.
const activityTable = useTemplateRef<InstanceType<typeof LatestActivityTable>>('activityTable')

// The pinned row of section links marks the section being read. Headings are
// measured on scroll; the row's own offset comes from CSS, not from script.
const sections = computed(() => data.value ? reviewSections({ mastery: Boolean(data.value.mastery) }) : [])
const sectionLinks = useTemplateRef<HTMLElement>('sectionLinks')
const currentSection = ref<string | null>(null)
let chosenSection: string | null = null
let frame = 0
function updateCurrentSection() {
  frame = 0
  const row = sectionLinks.value
  if (!row) return
  // A heading a jump has just landed sits 0.75rem below the row; count it as reached.
  const line = row.getBoundingClientRect().bottom + 16
  const headings = sections.value.map(section => ({
    id: section.id,
    top: document.getElementById(section.id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
  }))
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
  currentSection.value = sectionInView(headings, line, atEnd ? { end: { viewportHeight: window.innerHeight, chosen: chosenSection } } : {})
}
function scheduleUpdate() {
  if (!frame) frame = requestAnimationFrame(updateCurrentSection)
}
function chooseSection(id: string) {
  chosenSection = id
  currentSection.value = id
}
// The current link stays in view inside the row, which scrolls sideways on phones.
watch(currentSection, () => nextTick(() => {
  const row = sectionLinks.value
  const link = row?.querySelector<HTMLElement>('[aria-current]')
  if (!row || !link) return
  if (link.offsetLeft < row.scrollLeft || link.offsetLeft + link.offsetWidth > row.scrollLeft + row.clientWidth)
    row.scrollLeft = link.offsetLeft - 16
}))
onMounted(() => {
  window.addEventListener('scroll', scheduleUpdate, { passive: true })
  window.addEventListener('resize', scheduleUpdate, { passive: true })
  scheduleUpdate()
})
watch(data, () => nextTick(scheduleUpdate))
onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleUpdate)
  window.removeEventListener('resize', scheduleUpdate)
  if (frame) cancelAnimationFrame(frame)
})

// Following an evidence link from a Review signal, Mistake record or Co-learner run
// remembers its row, and "Back to the record" returns there. Following any other
// link forgets it.
const recordRow = shallowRef<HTMLElement | null>(null)
function rememberRecord(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const link = (event.target as Element | null)?.closest('a[href]')
  if (!link) return
  recordRow.value = link.closest('td.evidence')?.closest('tr') ?? null
}
function backToRecord() {
  const row = recordRow.value
  recordRow.value = null
  if (!row?.isConnected) return
  if (!row.hasAttribute('tabindex')) row.setAttribute('tabindex', '-1')
  row.focus({ preventScroll: true })
  row.scrollIntoView({ block: 'center' })
}
</script>

<template>
  <div class="review-page flex min-h-dvh flex-col bg-muted" @click="rememberRecord">
    <ReviewNavbar @menu="menuOpen = $event" />
    <nav
      v-if="data && !error"
      ref="sectionLinks"
      :inert="menuOpen"
      aria-label="Sections"
      class="review-section-links shrink-0 overflow-x-auto border-b border-default/80 bg-default"
    >
      <ul class="mx-auto flex w-full max-w-[90rem] items-stretch px-1 md:px-5">
        <li v-for="section in sections" :key="section.id" class="flex shrink-0">
          <a
            :href="`#${section.id}`"
            class="relative inline-flex min-h-11 items-center px-3 text-sm font-medium whitespace-nowrap transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-t-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
            :class="currentSection === section.id ? 'text-brand-700 after:bg-brand-500' : 'text-muted after:bg-transparent hover:text-highlighted hover:after:bg-ink-200'"
            :aria-current="currentSection === section.id ? 'location' : undefined"
            @click="chooseSection(section.id)"
          >{{ section.label }}</a>
        </li>
      </ul>
    </nav>
    <main :inert="menuOpen" class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <NuxtLink :to="back.to" class="-mb-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-md text-sm font-medium text-brand-700 hover:text-brand-800 md:min-h-8">
        <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
        {{ back.label }}
      </NuxtLink>
      <p v-if="refused" role="alert" class="max-w-sm text-sm text-default">
        You can only review students enrolled in a course you own.
      </p>
      <p v-else-if="missing" role="alert" class="max-w-sm text-sm text-default">
        There is no student with that number.
      </p>
      <UnavailableNotice v-else-if="unavailable" :pending="status === 'pending'" @retry="refresh()">
        This page is unavailable right now.
      </UnavailableNotice>
      <template v-else-if="data">
        <section class="page-enter flex flex-col gap-1">
          <h1 class="text-xl font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]">
            {{ data.student.displayName }}
          </h1>
          <p class="text-sm text-muted [overflow-wrap:anywhere]">
            <span class="font-mono">{{ data.student.studentNumber }}</span>
            · {{ data.student.campus ?? 'No campus yet' }}
            · {{ data.student.email }}
          </p>
        </section>

        <section aria-labelledby="signals-heading" class="flex flex-col gap-3" data-testid="review-signals">
          <h2 id="signals-heading" class="text-base font-semibold text-highlighted">
            Worth a look
          </h2>
          <p class="max-w-prose text-sm text-muted">
            These are prompts for a person to look at the work, not a finding about the student. They are worked out when this page opens and never change mastery.
          </p>
          <p v-if="!data.signals.length" class="text-sm text-muted">
            Nothing stands out.
          </p>
          <template v-else>
            <div class="overflow-x-auto rounded-lg border border-default bg-default shadow-xs">
              <table class="review-table w-full text-left text-sm">
                <thead class="border-b border-default bg-muted text-xs font-semibold tracking-wide text-muted uppercase">
                  <tr>
                    <th scope="col" class="px-3 py-2">Prompt</th>
                    <th scope="col" class="px-3 py-2">Exercise</th>
                    <th scope="col" class="px-3 py-2">Details</th>
                    <th scope="col" class="px-3 py-2">Events</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(signal, index) in pagedSignals"
                    :key="index"
                    class="border-b border-default align-top last:border-b-0"
                  >
                    <td class="lead px-3 py-2 font-medium whitespace-nowrap text-highlighted">{{ signalTitles[signal.kind] }}</td>
                    <td class="px-3 py-2 font-mono text-xs text-muted" data-label="Exercise">{{ signal.exerciseId }}</td>
                    <td class="lead px-3 py-2 text-default">{{ signal.summary }}</td>
                    <td class="evidence px-3 py-2" data-label="Events">
                      <span class="flex flex-wrap gap-x-2 text-xs max-md:inline-flex max-md:gap-x-1 max-md:align-middle">
                        <a
                          v-for="id in signal.eventIds"
                          :key="id"
                          :href="`#event-${id}`"
                          @click.exact.prevent="activityTable?.show(id)"
                          class="inline-flex items-center justify-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11 max-md:min-w-11"
                          :aria-label="`Event ${id}`"
                        >#{{ id }}</a>
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <nav v-if="signalPageCount > 1" aria-label="Prompts pages" class="flex items-center justify-end gap-3 text-sm">
              <button type="button" class="min-h-11 font-medium text-brand-700 underline-offset-4 hover:underline disabled:text-muted disabled:no-underline md:min-h-0" :disabled="signalPage === 1" @click="signalPage--">
                Previous
              </button>
              <span class="text-muted">Page {{ signalPage }} of {{ signalPageCount }}</span>
              <button type="button" class="min-h-11 font-medium text-brand-700 underline-offset-4 hover:underline disabled:text-muted disabled:no-underline md:min-h-0" :disabled="signalPage === signalPageCount" @click="signalPage++">
                Next
              </button>
            </nav>
          </template>
        </section>

        <CourseProgressSection v-if="data.mastery" :mastery="data.mastery" :student-number="studentNumber" />

        <section aria-labelledby="plan-heading" class="flex flex-col gap-3" data-testid="review-plans">
          <h2 id="plan-heading" class="text-base font-semibold text-highlighted">
            Daily plans
          </h2>
          <p v-if="!data.dailyPlans?.length" class="text-sm text-muted">
            No daily plan yet.
          </p>
          <DailyPlanCard v-for="plan in data.dailyPlans ?? []" :key="plan.day" :plan="plan" />
          <details v-if="data.plans.length" class="text-sm">
            <summary class="flex min-h-11 cursor-pointer items-center font-medium text-brand-700 md:min-h-8">
              Earlier plans ({{ data.plans.length }})
            </summary>
            <div class="flex flex-col gap-3 pt-2">
              <LearningPlanCard v-for="plan in data.plans" :key="plan.moduleId" :plan="plan" />
            </div>
          </details>
        </section>

        <section aria-labelledby="pattern-heading" class="flex flex-col gap-3" data-testid="review-pattern">
          <h2 id="pattern-heading" class="text-base font-semibold text-highlighted">
            Learning pattern
          </h2>
          <div class="grid gap-3 md:grid-cols-2">
            <div class="rounded-lg border border-default bg-default p-3 text-sm shadow-xs">
              <h3 class="mb-2 border-b border-default pb-1.5 text-xs font-semibold tracking-wide text-highlighted uppercase">Weak spots</h3>
              <p v-if="!data.learningPattern.weakSpots.length" class="text-muted">None seen.</p>
              <ul v-else class="mt-1">
                <li v-for="spot in data.learningPattern.weakSpots" :key="spot.moduleId">
                  {{ spot.moduleName }} · {{ spot.count }} open · on {{ targetText(spot.targets) }} · last {{ timeText(spot.lastSeen) }}
                </li>
              </ul>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 text-sm shadow-xs">
              <h3 class="mb-2 border-b border-default pb-1.5 text-xs font-semibold tracking-wide text-highlighted uppercase">Recurring errors</h3>
              <p v-if="!data.learningPattern.recurringErrors.length" class="text-muted">None seen.</p>
              <ul v-else class="mt-1">
                <li v-for="error in data.learningPattern.recurringErrors" :key="error.kind">
                  {{ error.kind }} · {{ error.count }}×
                </li>
              </ul>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 text-sm shadow-xs">
              <h3 class="mb-2 border-b border-default pb-1.5 text-xs font-semibold tracking-wide text-highlighted uppercase">Attempts to pass</h3>
              <p v-if="!data.learningPattern.exerciseAttempts.length" class="text-muted">No attempts yet.</p>
              <ul v-else class="mt-1">
                <li v-for="item in data.learningPattern.exerciseAttempts" :key="item.exerciseId">
                  {{ item.title }} · {{ item.attempts }} {{ item.attempts === 1 ? 'attempt' : 'attempts' }} · {{ item.passed ? 'passed' : 'not passed yet' }}
                </li>
              </ul>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 text-sm shadow-xs">
              <h3 class="mb-2 border-b border-default pb-1.5 text-xs font-semibold tracking-wide text-highlighted uppercase">Hints and materials</h3>
              <p v-if="!data.learningPattern.hintRungs.length && !data.learningPattern.materialsSeconds.length" class="text-muted">Nothing yet.</p>
              <ul class="mt-1">
                <li v-for="item in data.learningPattern.hintRungs" :key="`hint-${item.moduleId}`">
                  {{ item.moduleName }} · {{ hintUseText(item.rungs) }}
                </li>
                <li v-for="item in data.learningPattern.materialsSeconds" :key="`time-${item.moduleId}`">
                  {{ item.moduleName }} · {{ duration(item.seconds) }} on materials
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="check-ins-heading" class="flex flex-col gap-3" data-testid="review-check-ins">
          <h2 id="check-ins-heading" class="text-base font-semibold text-highlighted">
            Teacher agent check-ins
          </h2>
          <p class="max-w-prose text-sm text-muted">
            Counted from the Activity log when this page opens. A check-in is useful when the student runs, submits or sends a message within ten minutes of a delivered one; it is never stored.
          </p>
          <p v-if="!checkInCount" class="text-sm text-muted">
            No check-ins yet.
          </p>
          <dl v-else class="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs font-semibold tracking-wide text-muted uppercase">Delivered</dt>
              <dd class="mt-1 text-highlighted">{{ data.checkIns.delivered }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs font-semibold tracking-wide text-muted uppercase">Silent</dt>
              <dd class="mt-1 text-highlighted">{{ data.checkIns.silent }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs font-semibold tracking-wide text-muted uppercase">Stale</dt>
              <dd class="mt-1 text-highlighted">{{ data.checkIns.stale }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs font-semibold tracking-wide text-muted uppercase">Useful</dt>
              <dd class="mt-1 text-highlighted">{{ data.checkIns.useful }}</dd>
            </div>
            <div class="rounded-lg border border-default bg-default p-3 shadow-xs">
              <dt class="text-xs font-semibold tracking-wide text-muted uppercase">Usefulness</dt>
              <dd class="mt-1 text-highlighted">{{ usefulnessText }}</dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="mistakes-heading" class="flex flex-col gap-3" data-testid="review-mistakes">
          <h2 id="mistakes-heading" class="text-base font-semibold text-highlighted">
            Mistake records
          </h2>
          <p class="max-w-prose text-sm text-muted">
            The Co-learner agent's checked observations of failed work. They are a model's reading, not a finding, and never change mastery.
          </p>
          <p v-if="!data.mistakeRecords.length" class="text-sm text-muted">
            No Mistake records yet.
          </p>
          <div v-else class="overflow-x-auto rounded-lg border border-default bg-default shadow-xs">
            <table class="review-table w-full text-left text-sm">
              <thead class="border-b border-default bg-muted text-xs font-semibold tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" class="px-3 py-2">When</th>
                  <th scope="col" class="px-3 py-2">Source</th>
                  <th scope="col" class="px-3 py-2">Module · exercise or question</th>
                  <th scope="col" class="px-3 py-2">Observation</th>
                  <th scope="col" class="px-3 py-2">Kind</th>
                  <th scope="col" class="px-3 py-2">Confidence</th>
                  <th scope="col" class="px-3 py-2">Evidence</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="record in data.mistakeRecords" :key="record.id" class="border-b border-default align-top last:border-b-0">
                  <td class="px-3 py-2 text-xs whitespace-nowrap text-muted" data-label="When">
                    <time :datetime="record.time">{{ timeText(record.time) }}</time>
                  </td>
                  <td class="px-3 py-2 whitespace-nowrap text-default max-md:text-xs" data-label="Source">{{ mistakeSources[record.source].name }}</td>
                  <td class="px-3 py-2 text-default max-md:text-xs" data-label="Module">
                    {{ record.moduleName }}
                    <span class="block font-mono text-xs text-muted max-md:inline">{{ mistakeTarget(record) }}</span>
                  </td>
                  <td class="lead px-3 py-2 text-default [overflow-wrap:anywhere]">{{ record.observation }}</td>
                  <td class="px-3 py-2 font-mono text-xs text-muted" data-label="Kind">{{ record.errorKind }}</td>
                  <td class="px-3 py-2 text-default max-md:text-xs" data-label="Confidence">{{ record.confidence }}</td>
                  <td class="evidence px-3 py-2 text-xs whitespace-nowrap">
                    <a
                      v-if="record.evidence?.kind === 'submission'"
                      :href="`#submission-${record.evidence.submissionId}`"
                      class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
                    >{{ mistakeSources[record.source].link }}</a>
                    <a
                      v-else-if="record.evidence?.kind === 'event'"
                      :href="`#event-${record.evidence.eventId}`"
                      @click.exact.prevent="activityTable?.show(record.evidence.eventId)"
                      class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
                    >{{ mistakeSources[record.source].link }}</a>
                    <a
                      v-else-if="record.evidence?.kind === 'snapshot'"
                      :href="`#event-${record.evidence.eventId}`"
                      @click.exact.prevent="activityTable?.show(record.evidence.eventId)"
                      class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
                    >{{ mistakeSources[record.source].link }}</a>
                    <NuxtLink
                      v-else-if="record.evidence?.kind === 'message'"
                      :to="{ path: `/review/${studentNumber}/conversations/${record.evidence.moduleId}`, query: fromQuery, hash: `#message-${record.evidence.messageId}` }"
                      class="inline-flex items-center font-medium text-brand-700 underline underline-offset-4 max-md:min-h-11"
                    >{{ mistakeSources[record.source].link }}</NuxtLink>
                    <span v-else class="text-muted">Not available</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <CoLearnerRunsTable :runs="data.coLearnerRuns" :student-number="studentNumber" @show-event="activityTable?.show($event)" />

        <details
          :open="submissionsOpen"
          class="group flex flex-col gap-3"
          data-testid="review-submissions"
          @toggle="submissionsOpen = ($event.target as HTMLDetailsElement).open"
        >
          <summary class="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" class="text-xs text-muted transition-transform group-open:rotate-90">▶</span>
            <h2 id="submissions-heading" class="text-base font-semibold text-highlighted">
              Submissions
              <span class="text-sm font-normal text-muted">({{ data.submissions.length }})</span>
            </h2>
          </summary>
          <p v-if="!data.submissions.length" class="mt-3 text-sm text-muted">
            No submissions yet.
          </p>
          <article
            v-for="submission in data.submissions"
            :id="`submission-${submission.id}`"
            :key="submission.id"
            class="mt-3 rounded-lg border border-default bg-default p-3 shadow-xs"
          >
            <p class="flex flex-wrap items-baseline gap-x-3 text-sm">
              <strong class="text-highlighted">{{ outcomes[submission.outcome] }}</strong>
              <span class="text-muted">{{ submission.moduleName }} · {{ submission.exerciseTitle }}</span>
              <time :datetime="submission.time" class="text-xs text-muted">{{ timeText(submission.time) }}</time>
            </p>
            <p v-if="submission.message" class="mt-1 text-sm text-default">
              {{ submission.message }}
            </p>
            <pre class="mt-2 overflow-x-auto rounded-sm bg-muted p-3 font-mono text-xs/5 text-default">{{ submission.code }}</pre>
            <ul v-if="submission.results.length" class="mt-2 flex flex-col gap-1 text-xs">
              <li v-for="(result, index) in submission.results" :key="index" class="[overflow-wrap:anywhere]">
                <span :class="result.passed ? 'text-emerald-700' : 'text-rose-700'">{{ result.passed ? 'Passed' : 'Failed' }}</span>
                · {{ result.name }}
                <span v-if="!result.passed" class="text-muted">(expected {{ result.expected }}, got {{ result.actual }})</span>
              </li>
            </ul>
          </article>
        </details>

        <ConversationList :student-number="studentNumber" :conversations="data.conversations" />

        <InterviewsSection :student-number="studentNumber" />

        <LatestActivityTable ref="activityTable" :activity="data.activity" />
      </template>
      <PageLoading v-else label="Opening this student’s work" />
    </main>
    <button
      v-if="recordRow && !menuOpen"
      type="button"
      class="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-medium text-on-accent shadow-lg hover:bg-accent-hover md:right-8"
      @click="backToRecord"
    >
      <span aria-hidden="true">↑</span>
      Back to the record
    </button>
  </div>
</template>
