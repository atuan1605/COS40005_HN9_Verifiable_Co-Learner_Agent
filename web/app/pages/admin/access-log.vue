<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminHeader from '~/components/admin/AdminHeader.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import TablePager from '~/components/admin/TablePager.vue'
import { matchesSearch, usePager } from '~/admin/pager'
import type { AdminPayload } from '~/admin/decisions'
import type { StaffAccessEntry } from '#shared/staff-review'

definePageMeta({ middleware: 'signed-in' })
useHead({ title: 'Access log' })

const requestFetch = useRequestFetch()
const { data, error } = useAsyncData(
  'product-owner-staff-access',
  () => requestFetch<AdminPayload>('/api/admin', { method: 'POST', body: { event: 'staffAccessLog' } }),
  { lazy: true },
)

const refused = computed(() => error.value?.statusCode === 403)
const unavailable = computed(() => Boolean(error.value) && !refused.value)

const dateTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })
function openedText(entry: StaffAccessEntry): string {
  if (entry.opened === 'student_conversation') return `Opened conversation: ${entry.moduleName}`
  if (entry.opened === 'knowledge_tracing') return `Opened Knowledge Tracing: ${entry.moduleName}`
  return "A student's work"
}
const roleLabels: Record<string, string> = { administrator: 'Administrator', lecturer: 'Lecturer' }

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
  <div class="flex min-h-dvh flex-col bg-muted">
    <AdminHeader />
    <main class="phone-safe-bottom mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-4 md:p-8">
      <p v-if="refused" role="alert" class="max-w-sm text-sm text-default">
        This page is for the administrator.
      </p>
      <p v-else-if="unavailable" role="alert" class="max-w-sm text-sm text-default">
        This page is unavailable right now.
      </p>
      <section v-else-if="data" class="page-enter flex min-w-0 flex-col gap-6">
        <AdminPageTitle
          title="Staff access log"
          description="Every time a lecturer or an administrator opened a student's records, newest first."
        />
        <p v-if="!data.staffAccess.length" class="text-sm text-muted">
          Nobody has opened a student's records yet.
        </p>
        <div v-else class="overflow-hidden rounded-xl border border-default bg-default shadow-xs">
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
              <select v-model="role" name="role">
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
              <select v-model="opened" name="opened">
                <option value="">
                  Anything
                </option>
                <option value="student_review">
                  A student's work
                </option>
                <option value="student_conversation">
                  A conversation
                </option>
                <option value="knowledge_tracing">
                  Knowledge Tracing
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
          <p v-if="!entries.length" class="px-4 py-12 text-center text-sm text-muted">
            No openings match these filters.
          </p>
          <div v-else class="overflow-x-auto">
            <table class="admin-table stack">
              <caption class="sr-only">
                Openings of student records by staff
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    When (UTC)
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
                <tr v-for="entry in pageEntries" :key="entry.id">
                  <td class="lead whitespace-nowrap max-md:self-center max-md:text-xs max-md:text-muted" data-label="When (UTC)">
                    <time :datetime="entry.time">{{ dateTime.format(new Date(entry.time)) }}</time>
                  </td>
                  <td class="wide [overflow-wrap:anywhere] max-md:order-1" data-label="Who">
                    {{ entry.actorEmail }}
                    <span class="admin-badge plain ml-1 bg-ink-100 text-ink-600">{{ roleLabels[entry.actorRole] }}</span>
                  </td>
                  <td class="lead end num whitespace-nowrap text-highlighted" data-label="Student">
                    {{ entry.studentNumber ?? 'Deleted student' }}
                  </td>
                  <td class="wide max-md:order-2" data-label="Opened">
                    {{ openedText(entry) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <PageLoading v-else label="Opening the access log" />
    </main>
  </div>
</template>
