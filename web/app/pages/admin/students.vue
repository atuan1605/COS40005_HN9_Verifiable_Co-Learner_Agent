<script setup lang="ts">
import BusySpinner from '~/components/BusySpinner.vue'
import PageLoading from '~/components/PageLoading.vue'
import AdminDialog from '~/components/admin/AdminDialog.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import TablePager from '~/components/admin/TablePager.vue'
import TrashIcon from '~/components/admin/TrashIcon.vue'
import { matchesSearch, usePager } from '~/admin/pager'
import { messageFrom, refusedRead } from '~/admin/message'
import { deleteConfirmed } from '~/admin/delete-confirm'
import { campuses, isCampus, type Campus } from '#shared/campus'
import { isStudentNumber, studentNumberRule } from '#shared/student-number'
import type { AdminStudent, AdminStudents, AdminStudentsRequest } from '#shared/admin'

definePageMeta({
  layout: 'admin',
  middleware: 'signed-in',
})

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'product-owner-students',
  () => requestFetch<AdminStudents>('/api/admin/students', { method: 'POST', body: { event: 'read' } satisfies AdminStudentsRequest }),
  { lazy: true },
)

useHead({ title: 'Students' })

// Search and campus narrow the list as they change; they read nothing new.
const search = ref('')
const campusFilter = ref<'' | 'none' | Campus>('')
const students = computed(() => (data.value?.students ?? []).filter(student =>
  (!campusFilter.value
    || (campusFilter.value === 'none' ? student.campus === null : student.campus === campusFilter.value))
  && matchesSearch(search.value, [student.displayName, student.studentNumber, student.email])))
const { page, pageSize, total, pageCount, pageRows: pageStudents } = usePager(students, { resetOn: [search, campusFilter] })

const refused = computed(() => refusedRead(error.value))
const notice = ref('')
const inputClass = 'min-h-11 rounded-md px-3 py-2 text-base/6 md:min-h-0 md:text-sm/5'

// The edit dialog: a student's campus and number change only from here, and only on Save,
// so a slip of the mouse in the list changes nothing.
const editDialog = ref<InstanceType<typeof AdminDialog> | null>(null)
const editing = ref<AdminStudent | null>(null)
const editCampus = ref<'' | Campus>('')
const editNumber = ref('')
const editError = ref('')
const savingEdit = ref(false)

async function openEdit(student: AdminStudent) {
  notice.value = ''
  editing.value = student
  editCampus.value = student.campus ?? ''
  editNumber.value = ''
  editError.value = ''
  await nextTick()
  editDialog.value?.open()
}

async function saveEdit() {
  const student = editing.value
  if (!student || savingEdit.value) return
  editError.value = ''
  const studentNumber = editNumber.value.trim()
  const campus = isCampus(editCampus.value) && editCampus.value !== student.campus ? editCampus.value : null
  if (studentNumber && !isStudentNumber(studentNumber)) {
    editError.value = studentNumberRule
    return
  }
  if (!campus && !studentNumber) {
    await editDialog.value?.close()
    return
  }
  savingEdit.value = true
  const changed: string[] = []
  try {
    if (campus) {
      await $fetch('/api/admin/students', { method: 'POST', body: { event: 'campus', studentId: student.id, campus } satisfies AdminStudentsRequest })
      changed.push('campus')
    }
    if (studentNumber) {
      await $fetch('/api/admin/students', { method: 'POST', body: { event: 'studentNumber', studentId: student.id, studentNumber } satisfies AdminStudentsRequest })
      changed.push('student number')
    }
  }
  catch (caught) {
    const reason = messageFrom(caught, 'The change could not be saved.')
    // A campus saved before the number failed stays saved, so the dialog says so.
    editError.value = changed.length ? `The campus was saved, but the student number was not: ${reason}` : reason
    savingEdit.value = false
    if (changed.length) await refresh().catch(() => {})
    return
  }
  notice.value = `${student.displayName}'s ${changed.join(' and ')} changed.`
  savingEdit.value = false
  await editDialog.value?.close()
  // Every change is saved by now; a failed read only leaves the list a step behind.
  await refresh().catch(() => {})
}

const deleteDialog = ref<InstanceType<typeof AdminDialog> | null>(null)
// The student the delete dialog is asking about; null while it is closed.
const pendingDelete = ref<AdminStudent | null>(null)
const deleting = ref(false)
const deleteError = ref('')
// What the Administrator typed to confirm; Delete student waits until it is the Student number.
const deleteTyped = ref('')
const deleteReady = computed(() =>
  pendingDelete.value !== null && deleteConfirmed(deleteTyped.value, pendingDelete.value.studentNumber))

async function askDelete(student: AdminStudent) {
  notice.value = ''
  deleteError.value = ''
  deleteTyped.value = ''
  pendingDelete.value = student
  await nextTick()
  deleteDialog.value?.open()
}

async function confirmDelete() {
  const target = pendingDelete.value
  if (!target || deleting.value || !deleteReady.value) return
  deleteError.value = ''
  deleting.value = true
  try {
    await $fetch('/api/admin/students', { method: 'POST', body: { event: 'deleteStudent', studentId: target.id } satisfies AdminStudentsRequest })
    await refresh()
    notice.value = `${target.displayName} and every record of theirs were deleted.`
    deleting.value = false
    await deleteDialog.value?.close()
  }
  catch (caught) {
    deleteError.value = messageFrom(caught, 'The student could not be deleted.')
    deleting.value = false
  }
}
</script>

<template>
  <div class="contents">
    <AdminLoadFailed
      v-if="error"
      :refused="refused"
      @retry="refresh()"
    />
    <section
      v-else-if="data"
      class="page-enter flex min-w-0 flex-col gap-6"
    >
      <AdminPageTitle
        title="Students"
        description="Every student account: open their work, change their campus or number, or delete them."
      />
      <p
        v-if="notice"
        role="status"
        class="text-sm text-emerald-700"
      >
        {{ notice }}
      </p>
      <p
        v-if="!data.students.length"
        class="rounded-xl border border-dashed border-ink-300 px-4 py-12 text-center text-sm text-muted"
      >
        No students yet.
      </p>
      <div
        v-else
        class="overflow-hidden rounded-xl border border-default bg-default shadow-xs"
      >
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
              <option
                v-for="campus in campuses"
                :key="campus"
                :value="campus"
              >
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
        <p
          v-if="!students.length"
          class="px-4 py-12 text-center text-sm text-muted"
        >
          No students match these filters.
        </p>
        <table
          v-else
          class="admin-table stack middle"
        >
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
              <th scope="col">
                <span class="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="student in pageStudents"
              :key="student.id"
            >
              <td
                class="lead wide"
                data-label="Name"
              >
                <p class="font-medium text-highlighted [overflow-wrap:anywhere] max-md:text-base">
                  {{ student.displayName }}
                </p>
                <p class="text-xs text-muted [overflow-wrap:anywhere]">
                  {{ student.email }}
                </p>
              </td>
              <td
                class="num whitespace-nowrap text-highlighted"
                data-label="Student number"
              >
                {{ student.studentNumber }}
              </td>
              <td data-label="Campus">
                <span
                  v-if="student.campus"
                  class="text-default"
                >{{ student.campus }}</span>
                <span
                  v-else
                  class="text-amber-800"
                >No campus yet</span>
              </td>
              <td
                class="wide md:w-px"
                data-label="Actions"
              >
                <div class="flex items-center gap-2 md:justify-end">
                  <NuxtLink
                    :to="`/review/${student.studentNumber}`"
                    class="admin-button secondary"
                    :aria-label="`Review ${student.displayName}'s work`"
                  >
                    Review work
                  </NuxtLink>
                  <button
                    type="button"
                    class="admin-button secondary"
                    :aria-label="`Edit ${student.displayName}`"
                    @click="openEdit(student)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    :aria-label="`Delete ${student.displayName}`"
                    :title="`Delete ${student.displayName}`"
                    class="ml-auto inline-flex size-11 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 md:ml-0 md:size-9"
                    @click="askDelete(student)"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="max-w-prose text-xs text-muted">
        A student number is SWB followed by at least four digits, unique across the system, and never given out twice.
      </p>
    </section>
    <PageLoading
      v-else
      label="Opening students"
    />

    <AdminDialog
      ref="editDialog"
      :title="editing ? `Edit ${editing.displayName}` : 'Edit student'"
      :busy="savingEdit"
      @closed="editing = null"
    >
      <form
        id="edit-student"
        class="flex flex-col gap-4"
        @submit.prevent="saveEdit"
      >
        <label class="admin-filter">
          <span>Campus</span>
          <select
            v-model="editCampus"
            name="campus"
          >
            <option
              v-if="editing?.campus === null"
              value=""
              disabled
            >
              No campus yet
            </option>
            <option
              v-for="campus in campuses"
              :key="campus"
              :value="campus"
            >
              {{ campus }}
            </option>
          </select>
        </label>
        <label class="flex flex-col gap-1.5 text-xs font-medium text-muted">
          <span>New student number</span>
          <UInput
            v-model="editNumber"
            type="text"
            name="studentNumber"
            autocomplete="off"
            color="neutral"
            fixed
            :placeholder="editing?.studentNumber"
            :ui="{ base: inputClass }"
          />
          <span class="font-normal">Leave blank to keep {{ editing?.studentNumber }}.</span>
        </label>
        <AdminNotice
          v-if="editError"
          tone="error"
        >
          {{ editError }}
        </AdminNotice>
      </form>
      <template #actions>
        <button
          type="button"
          class="admin-button secondary"
          :disabled="savingEdit"
          @click="editDialog?.close()"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="edit-student"
          class="admin-button primary"
          :disabled="savingEdit"
        >
          <BusySpinner
            v-if="savingEdit"
            class="text-on-accent"
          />
          Save
        </button>
      </template>
    </AdminDialog>

    <AdminDialog
      ref="deleteDialog"
      :title="pendingDelete ? `Delete ${pendingDelete.displayName}?` : 'Delete student?'"
      :busy="deleting"
      @closed="pendingDelete = null"
    >
      <p class="text-sm text-default">
        Their account, submissions, learning plans, activity, conversations and the record of who opened their
        work will be removed. No other student is touched. This cannot be undone.
      </p>
      <form
        id="delete-student"
        class="flex flex-col gap-1.5"
        @submit.prevent="confirmDelete"
      >
        <label class="flex flex-col gap-1.5 text-xs font-medium text-muted">
          <span>Type {{ pendingDelete?.studentNumber }} to delete this student</span>
          <UInput
            v-model="deleteTyped"
            type="text"
            name="confirmStudentNumber"
            autocomplete="off"
            autocapitalize="characters"
            autocorrect="off"
            spellcheck="false"
            color="neutral"
            fixed
            :disabled="deleting"
            :ui="{ base: inputClass }"
          />
        </label>
      </form>
      <AdminNotice
        v-if="deleteError"
        tone="error"
      >
        {{ deleteError }}
      </AdminNotice>
      <template #actions>
        <button
          type="button"
          autofocus
          class="admin-button secondary"
          :disabled="deleting"
          @click="deleteDialog?.close()"
        >
          Keep student
        </button>
        <button
          type="submit"
          form="delete-student"
          class="admin-button danger"
          :disabled="deleting || !deleteReady"
        >
          <BusySpinner
            v-if="deleting"
            class="text-on-accent"
          />
          Delete student
        </button>
      </template>
    </AdminDialog>
  </div>
</template>
