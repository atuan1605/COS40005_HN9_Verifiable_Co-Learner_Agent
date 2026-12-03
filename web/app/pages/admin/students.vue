<script setup lang="ts">
import BusySpinner from '~/components/BusySpinner.vue'
import PageLoading from '~/components/PageLoading.vue'
import AdminHeader from '~/components/admin/AdminHeader.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { matchesSearch, usePager } from '~/admin/pager'
import { messageFrom } from '~/admin/message'
import { campuses, isCampus } from '#shared/campus'
import { isStudentNumber, studentNumberRule } from '#shared/student-number'
import type { AdminPayload } from '~/admin/decisions'

definePageMeta({
  middleware: 'signed-in',
})

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'product-owner-students',
  () => requestFetch<AdminPayload>('/api/admin', { method: 'POST', body: { event: 'students' } }),
  { lazy: true },
)

const drafts = reactive<Record<string, string>>({})
const saving = ref<string | null>(null)
// The student the delete dialog is asking about; null while it is closed.
const pendingDelete = ref<{ id: string, displayName: string } | null>(null)
const deleteDialog = ref<HTMLDialogElement | null>(null)
const changeError = ref('')
const notice = ref('')
const inputClass = 'min-h-11 rounded-sm px-[13px] py-[9px] text-base/6 md:min-h-0 md:text-sm/5'

useHead({ title: 'Students' })

// Search and campus narrow the list as they change; they read nothing new.
const search = ref('')
const campusFilter = ref<'' | 'none' | (typeof campuses)[number]>('')
const students = computed(() => (data.value?.students ?? []).filter(student =>
  (!campusFilter.value
    || (campusFilter.value === 'none' ? student.campus === null : student.campus === campusFilter.value))
  && matchesSearch(search.value, [student.displayName, student.studentNumber, student.email])))
const { page, pageSize, total, pageCount, pageRows: pageStudents } = usePager(students, { resetOn: [search, campusFilter] })

const refused = computed(() => error.value?.statusCode === 403)
const unavailable = computed(() => Boolean(error.value) && !refused.value)

function validNumber(value: string): boolean {
  return isStudentNumber(value.trim())
}

async function changeCampus(studentId: string, campus: string) {
  if (saving.value || !isCampus(campus)) return
  changeError.value = ''
  notice.value = ''
  saving.value = studentId
  try {
    await $fetch('/api/admin', { method: 'POST', body: { event: 'campus', studentId, campus } })
    await refresh()
    notice.value = 'Campus changed.'
  }
  catch (caught) {
    changeError.value = messageFrom(caught, 'The campus could not be changed.')
  }
  finally {
    saving.value = null
  }
}

async function askDelete(student: { id: string, displayName: string }) {
  if (saving.value) return
  changeError.value = ''
  notice.value = ''
  pendingDelete.value = { id: student.id, displayName: student.displayName }
  await nextTick()
  if (deleteDialog.value && !deleteDialog.value.open) deleteDialog.value.showModal()
}

function closeDeleteDialog() {
  // A delete in flight finishes either way, so the dialog stays until it does.
  if (saving.value) return
  void animateDeleteDialogClosed()
}

// Plays the closing animation, then closes the dialog. With reduced motion there is
// no animation to wait for, so the dialog closes at once.
async function animateDeleteDialogClosed() {
  const dialog = deleteDialog.value
  if (!dialog?.open || dialog.classList.contains('is-closing')) return
  dialog.classList.add('is-closing')
  await Promise.allSettled(dialog.getAnimations().map(animation => animation.finished))
  dialog.classList.remove('is-closing')
  dialog.close()
}

function onDeleteDialogClick(event: MouseEvent) {
  if (event.target === deleteDialog.value) closeDeleteDialog()
}

async function confirmDelete() {
  const target = pendingDelete.value
  if (!target || saving.value) return
  changeError.value = ''
  saving.value = target.id
  try {
    await $fetch('/api/admin', { method: 'POST', body: { event: 'deleteStudent', studentId: target.id } })
    await refresh()
    notice.value = `${target.displayName} and every record of theirs were deleted.`
  }
  catch (caught) {
    changeError.value = messageFrom(caught, 'The student could not be deleted.')
  }
  finally {
    saving.value = null
    void animateDeleteDialogClosed()
  }
}

async function changeNumber(studentId: string) {
  if (saving.value) return
  changeError.value = ''
  notice.value = ''
  const studentNumber = (drafts[studentId] ?? '').trim()
  if (!validNumber(studentNumber)) {
    changeError.value = studentNumberRule
    return
  }
  saving.value = studentId
  try {
    await $fetch('/api/admin', {
      method: 'POST',
      body: { event: 'studentNumber', studentId, studentNumber },
    })
    delete drafts[studentId]
    await refresh()
    notice.value = 'Student number changed.'
  }
  catch (caught) {
    changeError.value = messageFrom(caught, 'The student number could not be changed.')
  }
  finally {
    saving.value = null
  }
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-muted">
    <AdminHeader />
    <main class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <p
        v-if="refused"
        role="alert"
        class="max-w-sm text-sm text-default"
      >
        This page is for the administrator.
      </p>
      <p
        v-else-if="unavailable"
        role="alert"
        class="max-w-sm text-sm text-default"
      >
        This page is unavailable right now.
      </p>
      <template v-else-if="data">
        <section class="page-enter flex min-w-0 flex-col gap-6">
          <AdminPageTitle
            title="Students"
            description="Every student account: open their work, move them to another campus, give them a new number or delete them."
          >
            <p class="text-sm text-muted">
              <strong class="text-highlighted tabular-nums">{{ data.students.length }}</strong>
              {{ data.students.length === 1 ? 'student' : 'students' }}
            </p>
          </AdminPageTitle>
          <p
            v-if="changeError"
            role="alert"
            class="rounded-sm border border-rose-200/80 bg-rose-50 px-[13px] py-[11px] text-xs leading-[19.5px] text-rose-700"
          >
            {{ changeError }}
          </p>
          <p v-else-if="notice" role="status" class="text-sm text-default">
            {{ notice }}
          </p>
          <p v-if="!data.students.length" class="text-sm text-muted">
            No students yet.
          </p>
          <div v-else class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
            <div class="flex flex-col gap-3 border-b border-default p-4 md:flex-row md:items-end">
              <label class="admin-filter md:w-80">
                <span>Search</span>
                <input
                  v-model="search"
                  type="search"
                  name="search"
                  autocomplete="off"
                  placeholder="Name, student number or email"
                >
              </label>
              <label class="admin-filter md:w-48">
                <span>Campus</span>
                <select
                  v-model="campusFilter"
                  name="campus"
                >
                  <option value="">
                    All campuses
                  </option>
                  <option v-for="campus in campuses" :key="campus" :value="campus">
                    {{ campus }}
                  </option>
                  <option value="none">
                    No campus yet
                  </option>
                </select>
              </label>
            </div>
            <TablePager
              v-model:page="page"
              :page-size="pageSize"
              :total="total"
              :page-count="pageCount"
              label="Students pages"
              :noun="['student', 'students']"
              class="border-b border-default px-4 py-2"
            />
            <p v-if="!students.length" class="px-4 py-12 text-center text-sm text-muted">
              No students match these filters.
            </p>
            <table v-else class="admin-table stack">
              <caption class="sr-only">
                Every student
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Name
                  </th>
                  <th scope="col">
                    Student number
                  </th>
                  <th scope="col">
                    Campus
                  </th>
                  <th scope="col" class="hidden md:table-cell">
                    Email
                  </th>
                  <th scope="col">
                    New number
                  </th>
                  <th scope="col">
                    Delete
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="student in pageStudents"
                  :key="student.id"
                >
                  <td class="lead max-md:order-[-2]" data-label="Name">
                    <p class="font-medium text-highlighted [overflow-wrap:anywhere] max-md:text-base">
                      {{ student.displayName }}
                    </p>
                    <NuxtLink
                      :to="`/review/${student.studentNumber}`"
                      class="text-xs font-medium text-brand-700 underline underline-offset-4"
                      :aria-label="`Review ${student.displayName}'s work`"
                    >
                      Review work
                    </NuxtLink>
                    <p class="text-xs text-muted [overflow-wrap:anywhere] md:hidden">
                      {{ student.email }}
                    </p>
                  </td>
                  <td class="num whitespace-nowrap text-highlighted" data-label="Student number">
                    {{ student.studentNumber }}
                  </td>
                  <td data-label="Campus">
                    <select
                      :value="student.campus ?? ''"
                      :aria-label="`Campus for ${student.displayName}`"
                      :disabled="saving !== null"
                      class="min-h-11 w-full rounded-sm border border-default bg-default px-2 text-base/6 md:w-auto text-default md:min-h-0 md:py-[9px] md:text-sm/5"
                      @change="changeCampus(student.id, ($event.target as HTMLSelectElement).value)"
                    >
                      <option v-if="student.campus === null" value="" disabled>
                        No campus yet
                      </option>
                      <option v-for="campus in campuses" :key="campus" :value="campus">
                        {{ campus }}
                      </option>
                    </select>
                  </td>
                  <td class="hidden [overflow-wrap:anywhere] md:table-cell">
                    {{ student.email }}
                  </td>
                  <td class="wide" data-label="New number">
                    <form
                      class="flex items-center gap-2"
                      @submit.prevent="changeNumber(student.id)"
                    >
                      <UInput
                        v-model="drafts[student.id]"
                        type="text"
                        autocomplete="off"
                        color="neutral"
                        fixed
                        :aria-label="`New student number for ${student.displayName}`"
                        class="min-w-0 flex-1"
                        :ui="{ base: inputClass }"
                      />
                      <UButton
                        type="submit"
                        size="lg"
                        :loading="saving === student.id"
                        :disabled="saving !== null"
                        :aria-busy="saving === student.id"
                        :aria-label="`Change student number for ${student.displayName}`"
                        class="min-h-11 rounded-sm bg-accent text-on-accent px-4 py-2.5 text-sm font-medium shadow-xs hover:bg-accent-hover disabled:bg-accent md:min-h-0"
                      >
                        Change
                      </UButton>
                    </form>
                  </td>
                  <td class="lead end max-md:order-[-1] max-md:-mt-2 max-md:-mr-2" data-label="Delete">
                    <button
                      type="button"
                      :disabled="saving !== null"
                      :aria-label="`Delete ${student.displayName}`"
                      :title="`Delete ${student.displayName}`"
                      class="inline-flex size-11 items-center justify-center rounded-sm text-ink-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-ink-500 md:size-9"
                      @click="askDelete(student)"
                    >
                      <BusySpinner v-if="saving === student.id" class="text-rose-700" />
                      <svg
                        v-else
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        class="size-[18px]"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.75"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M3 6h18" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                        <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        <path d="M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="text-xs leading-4 text-muted">
            A student number is SWB followed by at least four digits and is unique across the system.
            A number that has been used before cannot be given out again.
            Deleting a student removes their account, submissions, learning plans, activity, conversations and the
            record of who opened their work. It cannot be undone, and no other student is touched.
          </p>
        </section>
      </template>
      <PageLoading v-else label="Opening students" />

      <dialog
        ref="deleteDialog"
        aria-labelledby="delete-student-title"
        aria-describedby="delete-student-body"
        class="delete-student-dialog m-auto w-[min(28rem,calc(100%-2rem))] rounded-[8px] border border-default bg-default p-0 text-default shadow-xl"
        @close="pendingDelete = null"
        @cancel.prevent="closeDeleteDialog"
        @click="onDeleteDialogClick"
      >
        <div v-if="pendingDelete" class="flex flex-col gap-3 px-4 py-4 md:px-5">
          <h2 id="delete-student-title" class="text-lg font-semibold tracking-tight text-highlighted [overflow-wrap:anywhere]">
            Delete {{ pendingDelete.displayName }}?
          </h2>
          <p id="delete-student-body" class="text-sm leading-5 text-default">
            Their account, submissions, learning plans, activity, conversations and the record of who opened their
            work will be removed. This cannot be undone.
          </p>
          <div class="flex justify-end gap-2">
            <button
              type="button"
              autofocus
              class="min-h-11 rounded-sm border border-default px-3 text-sm font-medium text-default hover:bg-elevated disabled:opacity-60 md:min-h-9"
              :disabled="saving !== null"
              @click="closeDeleteDialog"
            >
              Keep student
            </button>
            <button
              type="button"
              class="inline-flex min-h-11 items-center gap-2 rounded-sm bg-rose-700 px-3 text-sm font-medium text-on-accent hover:bg-rose-800 disabled:opacity-60 md:min-h-9"
              :disabled="saving !== null"
              @click="confirmDelete"
            >
              <BusySpinner v-if="saving !== null" class="text-on-accent" />
              Delete student
            </button>
          </div>
        </div>
      </dialog>
    </main>
  </div>
</template>

<style scoped>
.delete-student-dialog::backdrop {
  background: rgb(31 42 68 / 0.4);
}

/* Opening: the card rises slightly and settles while the backdrop fades in. */
.delete-student-dialog[open] {
  animation: delete-dialog-in 180ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
}

.delete-student-dialog[open]::backdrop {
  animation: delete-backdrop-in 180ms ease-out;
}

/* Closing: the reverse, a little quicker, so the dialog gets out of the way. */
.delete-student-dialog.is-closing {
  animation: delete-dialog-out 140ms ease-in forwards;
}

.delete-student-dialog.is-closing::backdrop {
  animation: delete-backdrop-out 140ms ease-in forwards;
}

@keyframes delete-dialog-out {
  to {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
}

@keyframes delete-backdrop-out {
  to {
    opacity: 0;
  }
}

@keyframes delete-dialog-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
}

@keyframes delete-backdrop-in {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .delete-student-dialog[open],
  .delete-student-dialog[open]::backdrop,
  .delete-student-dialog.is-closing,
  .delete-student-dialog.is-closing::backdrop {
    animation: none;
  }
}
</style>
