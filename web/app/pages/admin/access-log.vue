<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { matchesSearch, usePager } from '~/admin/pager'
import { clockText, dayText } from '~/admin/time'
import type { AdminStaffAccess } from '#shared/admin'
import type { StaffAccessEntry } from '#shared/staff-review'
import { refusedRead } from '~/admin/message'

definePageMeta({ layout: 'admin', middleware: 'signed-in' })
useHead({ title: 'Staff access log' })

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'product-owner-staff-access',
  () => requestFetch<AdminStaffAccess>('/api/admin/staff-access', { method: 'POST' }),
  { lazy: true },
)

const refused = computed(() => refusedRead(error.value))

// What was opened, named the same in the table and in its filter.
const openedLabels: Record<StaffAccessEntry['opened'], string> = {
  student_review: 'Their work',
  student_conversation: 'A conversation',
  knowledge_tracing: 'Knowledge Tracing',
  interviews: 'Interviews',
}
const roleLabels: Record<StaffAccessEntry['actorRole'], string> = { administrator: 'Administrator', lecturer: 'Lecturer' }

// The filters narrow the entries already read, as they change.
const search = ref('')
const role = ref<'' | StaffAccessEntry['actorRole']>('')
const opened = ref<'' | StaffAccessEntry['opened']>('')
const entries = computed(() => (data.value?.staffAccess ?? []).filter(entry =>
  (!role.value || entry.actorRole === role.value)
  && (!opened.value || entry.opened === opened.value)
  && matchesSearch(search.value, [entry.actorEmail, entry.studentNumber, entry.moduleName])))
const { page, pageSize, total, pageCount, pageRows: pageEntries } = usePager(entries, { pageSize: 20, resetOn: [search, role, opened] })
</script>

<template>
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
      title="Staff access log"
      description="Every time a lecturer or an administrator opened a student's records, newest first. Times are UTC."
    />
    <p
      v-if="!data.staffAccess.length"
      class="rounded-xl border border-dashed border-ink-300 px-4 py-12 text-center text-sm text-muted"
    >
      Nobody has opened a student's records yet.
    </p>
    <div
      v-else
      class="overflow-hidden rounded-xl border border-default bg-default shadow-xs"
    >
      <div class="grid grid-cols-2 gap-3 border-b border-default p-4 md:flex md:items-end">
        <label class="admin-filter col-span-2 md:w-80">
          <span>Search</span>
          <input
            v-model="search"
            type="search"
            name="search"
            autocomplete="off"
            placeholder="Email, student number or module"
          >
        </label>
        <label class="admin-filter md:w-44">
          <span>Role</span>
          <select
            v-model="role"
            name="role"
          >
            <option value="">
              All roles
            </option>
            <option value="lecturer">
              Lecturer
            </option>
            <option value="administrator">
              Administrator
            </option>
          </select>
        </label>
        <label class="admin-filter md:w-48">
          <span>Opened</span>
          <select
            v-model="opened"
            name="opened"
          >
            <option value="">
              Anything
            </option>
            <option
              v-for="(label, value) in openedLabels"
              :key="value"
              :value="value"
            >
              {{ label }}
            </option>
          </select>
        </label>
      </div>
      <TablePager
        v-model:page="page"
        :page-size="pageSize"
        :total="total"
        :page-count="pageCount"
        label="Access log pages"
        :noun="['opening', 'openings']"
        class="border-b border-default px-4 py-2"
      />
      <p
        v-if="!entries.length"
        class="px-4 py-12 text-center text-sm text-muted"
      >
        No openings match these filters.
      </p>
      <div
        v-else
        class="overflow-x-auto"
      >
        <table class="admin-table stack">
          <caption class="sr-only">
            Openings of student records by staff
          </caption>
          <thead>
            <tr>
              <th scope="col">
                When
              </th>
              <th scope="col">
                Who
              </th>
              <th scope="col">
                Student
              </th>
              <th scope="col">
                Opened
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in pageEntries"
              :key="entry.id"
            >
              <td
                class="lead whitespace-nowrap max-md:self-center"
                data-label="When"
              >
                <time
                  :datetime="entry.time"
                  class="flex gap-2 md:flex-col md:gap-0"
                >
                  <span class="text-highlighted max-md:text-xs max-md:text-muted">{{ dayText(entry.time) }}</span>
                  <span class="num text-muted">{{ clockText(entry.time) }}</span>
                </time>
              </td>
              <td
                class="wide max-md:order-1"
                data-label="Who"
              >
                <span class="block text-highlighted [overflow-wrap:anywhere]">{{ entry.actorEmail }}</span>
                <span class="block text-xs text-muted">{{ roleLabels[entry.actorRole] }}</span>
              </td>
              <td
                class="lead end whitespace-nowrap"
                data-label="Student"
              >
                <NuxtLink
                  v-if="entry.studentNumber"
                  :to="`/review/${entry.studentNumber}`"
                  class="num inline-flex min-h-11 items-center text-brand-700 underline md:min-h-0 decoration-brand-200 underline-offset-4 hover:decoration-current"
                  :aria-label="`Review the work of ${entry.studentNumber}`"
                >
                  {{ entry.studentNumber }}
                </NuxtLink>
                <span
                  v-else
                  class="text-muted"
                >Deleted student</span>
              </td>
              <td
                class="wide max-md:order-2"
                data-label="Opened"
              >
                <span class="block text-highlighted">{{ openedLabels[entry.opened] }}</span>
                <span
                  v-if="entry.moduleName"
                  class="block text-xs text-muted [overflow-wrap:anywhere]"
                >{{ entry.moduleName }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
  <PageLoading
    v-else
    label="Opening the access log"
  />
</template>
