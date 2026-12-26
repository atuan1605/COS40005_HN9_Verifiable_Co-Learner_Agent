<script setup lang="ts">
import ColorModeToggle from '~/components/ColorModeToggle.vue'
import type { StudentResponse } from '../../server/student'
import { departments, type Department } from '#shared/department'
import BusySpinner from '~/components/BusySpinner.vue'
import PageLoading from '~/components/PageLoading.vue'
import LecturerHeader from '~/components/lecturer/LecturerHeader.vue'
import { noFilters } from '~/lecturer/student-filters'
import { staffRole } from '~/staff/landing'

definePageMeta({
  middleware: ['signed-in', 'staff-landing'],
})

class PictureRejectedError extends Error {}

const profile = ref<StudentResponse['profile'] | null>(null)
const displayName = ref('')
// Empty until a department is chosen, which shows the placeholder.
const department = ref<Department | ''>('')
const errorMessage = ref('')
const saved = ref('')
const busy = ref(false)
const uploading = ref(false)
// Which part of the page the last message belongs to, so it shows under it.
const messageFor = ref<'picture' | 'name' | 'department'>('name')
const editorObservation = ref(false)
const observationBusy = ref(false)
const observationError = ref('')
const teacherCheckIns = ref(true)
const checkInsBusy = ref(false)
const checkInsError = ref('')

const navbarPicture = useState<string | null>('student-picture-url', () => null)

const requestFetch = useRequestFetch()
const { data: loaded, error: loadError } = useAsyncData(
  'student-profile',
  async () => {
    const [student, role] = await Promise.all([
      requestFetch<StudentResponse>('/api/student', { method: 'POST', body: { event: 'open' } }),
      staffRole(url => requestFetch(url as '/api/staff-role')),
    ])
    return { profile: student.profile, lecturer: role.lecturer }
  },
  { lazy: true },
)
// A lecturer's account has the same name and picture, but none of the student's settings.
const lecturer = computed(() => loaded.value?.lecturer === true)
const menuOpen = ref(false)
watch(loaded, (value) => {
  if (!value) return
  profile.value = value.profile
  displayName.value = value.profile.displayName
  department.value = value.profile.department ?? ''
  editorObservation.value = value.profile.editorObservation
  teacherCheckIns.value = value.profile.teacherCheckIns
}, { immediate: true })

useHead({ title: 'Profile' })

// Save stays off until there is a different, non-empty name to send.
const nameChanged = computed(() => {
  const next = displayName.value.trim()
  return next.length > 0 && next !== profile.value?.displayName
})

const departmentChanged = computed(() => department.value !== '' && department.value !== profile.value?.department)

// A new edit makes the last "Saved." stale.
watch(displayName, () => {
  if (messageFor.value === 'name') saved.value = ''
})
watch(department, () => {
  if (messageFor.value === 'department') saved.value = ''
})

const endSession = useSignOut()
const signingOut = ref(false)

async function signOut() {
  signingOut.value = true
  try {
    await endSession()
  }
  finally {
    signingOut.value = false
  }
}

async function saveName() {
  busy.value = true
  messageFor.value = 'name'
  errorMessage.value = ''
  saved.value = ''
  try {
    const next = await $fetch<StudentResponse>('/api/student', {
      method: 'POST',
      body: { event: 'profile_changed', displayName: displayName.value },
    })
    profile.value = next.profile
    saved.value = 'Saved.'
  }
  catch (error) {
    errorMessage.value = messageOf(error)
  }
  finally {
    busy.value = false
  }
}

async function saveDepartment() {
  busy.value = true
  messageFor.value = 'department'
  errorMessage.value = ''
  saved.value = ''
  try {
    const next = await $fetch<StudentResponse>('/api/student', {
      method: 'POST',
      body: { event: 'profile_changed', department: department.value },
    })
    profile.value = next.profile
    saved.value = 'Saved.'
  }
  catch (error) {
    errorMessage.value = messageOf(error)
  }
  finally {
    busy.value = false
  }
}

// The switch moves only once the server has saved the new setting.
async function toggleObservation() {
  if (observationBusy.value) return
  const next = !editorObservation.value
  observationBusy.value = true
  observationError.value = ''
  try {
    const updated = await $fetch<StudentResponse>('/api/student', {
      method: 'POST',
      body: { event: 'profile_changed', editorObservation: next },
    })
    profile.value = updated.profile
    editorObservation.value = updated.profile.editorObservation
  }
  catch (error) {
    observationError.value = messageOf(error)
  }
  finally {
    observationBusy.value = false
  }
}

async function toggleCheckIns() {
  if (checkInsBusy.value) return
  const next = !teacherCheckIns.value
  checkInsBusy.value = true
  checkInsError.value = ''
  try {
    const updated = await $fetch<StudentResponse>('/api/student', {
      method: 'POST',
      body: { event: 'profile_changed', teacherCheckIns: next },
    })
    profile.value = updated.profile
    teacherCheckIns.value = updated.profile.teacherCheckIns
  }
  catch (error) {
    checkInsError.value = messageOf(error)
  }
  finally {
    checkInsBusy.value = false
  }
}

const pictureTypes = ['image/jpeg', 'image/png', 'image/webp']
const pictureLimit = 2 * 1024 * 1024

// The checks here mirror the server's, so a picture it would refuse never leaves
// this page. Re-encoding can bring a large source under the limit, which hides
// it from the server but not from the student who picked it.
function pictureProblem(file: File): string {
  if (!pictureTypes.includes(file.type)) return 'Use a JPEG, PNG or WebP picture.'
  if (file.size > pictureLimit) return 'The picture must be 2 MB or smaller.'
  return ''
}

function messageOf(error: unknown): string {
  if (typeof error === 'object' && error && 'statusMessage' in error && typeof error.statusMessage === 'string') {
    return error.statusMessage
  }
  if (error instanceof PictureRejectedError) return error.message
  return 'The profile could not be saved.'
}

function squarePicture(file: File): Promise<{ contentType: string, base64: string }> {
  const contentType = file.type
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const size = Math.min(image.width, image.height)
      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 512
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('The picture could not be cropped.'))
        return
      }
      context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 512, 512)
      const url = canvas.toDataURL(contentType, 0.9)
      resolve({ contentType, base64: url.slice(url.indexOf(',') + 1) })
    }
    image.onerror = () => reject(new PictureRejectedError('Use a JPEG, PNG or WebP picture.'))
    image.src = URL.createObjectURL(file)
  })
}

const pictureInput = useTemplateRef<HTMLInputElement>('pictureInput')

// A refused picture stays out of the input, so picking the same file again
// still counts as a change and shows the reason.
function onPicture() {
  const input = pictureInput.value
  const file = input?.files?.[0]
  if (!input || !file) return
  messageFor.value = 'picture'
  const problem = pictureProblem(file)
  if (problem) {
    input.value = ''
    errorMessage.value = problem
    return
  }
  errorMessage.value = ''
  void sendPicture(file)
}

async function sendPicture(file: File) {
  busy.value = true
  messageFor.value = 'picture'
  uploading.value = true
  saved.value = ''
  try {
    const picture = await squarePicture(file)
    const next = await $fetch<StudentResponse>('/api/student', {
      method: 'POST',
      body: { event: 'profile_changed', picture },
    })
    profile.value = next.profile
    navbarPicture.value = next.profile.pictureUrl ?? null
    saved.value = 'Picture saved.'
  }
  catch (error) {
    errorMessage.value = messageOf(error)
  }
  finally {
    busy.value = false
    uploading.value = false
  }
}
</script>
<template>
  <div class="flex min-h-dvh flex-col bg-muted" :class="lecturer ? 'lecturer-page' : ''">
    <LecturerHeader v-if="lecturer" :tab="null" :filters="noFilters" @menu="menuOpen = $event" />
    <main
      :inert="menuOpen"
      class="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 md:px-8 md:py-10"
      :class="lecturer ? 'phone-safe-bottom px-4 pt-6' : 'phone-safe'"
    >
      <div v-if="!lecturer" class="flex items-center justify-between gap-2">
        <NuxtLink
          to="/"
          class="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-medium text-ink-600 hover:bg-ink-100 hover:text-ink-900 md:min-h-8"
        >
          <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
          Back to Study
        </NuxtLink>
        <ColorModeToggle />
      </div>
      <p v-if="loadError && !profile" role="alert" class="text-sm text-default">
        Your profile could not be opened right now.
      </p>
      <PageLoading v-else-if="!profile" label="Opening your profile" />
      <template v-else>
        <!-- Who you are, and the picture that shows in the navbar. -->
        <section aria-labelledby="profile-heading" class="page-enter flex flex-col items-center gap-4 text-center sm:flex-row sm:gap-6 sm:text-left">
          <!-- The picture itself is a second way to the same file input. -->
          <label
            for="profile-picture-input"
            class="group relative size-24 shrink-0 cursor-pointer rounded-full focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600"
            :class="busy ? 'pointer-events-none' : ''"
          >
            <span class="sr-only">Change picture</span>
            <img
              :src="profile.pictureUrl ?? '/portraits/student.png'"
              alt=""
              class="size-24 rounded-full object-cover shadow-sm ring-4 ring-paper transition-opacity"
              :class="uploading ? 'opacity-50' : ''"
              data-profile-picture
            >
            <span
              v-if="uploading"
              class="absolute inset-0 grid place-items-center rounded-full text-ink-700"
              data-picture-uploading
            >
              <BusySpinner class="size-6" />
            </span>
            <span
              v-else
              class="absolute inset-0 grid place-items-center rounded-full bg-ink-900/50 text-paper dark:bg-paper/70 dark:text-ink-900 opacity-0 transition-opacity group-hover:opacity-100"
              aria-hidden="true"
            >
              <UIcon name="i-lucide-camera" class="size-6" />
            </span>
          </label>
          <div class="flex w-full min-w-0 flex-1 flex-col items-center gap-3 sm:items-start">
            <div class="flex w-full min-w-0 flex-col gap-1">
              <h1 id="profile-heading" class="truncate text-2xl font-semibold tracking-tight text-ink-900">
                {{ profile.displayName }}
              </h1>
              <p class="truncate text-sm text-ink-500">{{ profile.email }}</p>
            </div>
            <div class="flex flex-col items-center gap-2 sm:flex-row sm:flex-wrap sm:gap-x-4">
              <!-- The browser's own file button is drawn in the browser's language, so the
                   input is hidden and this label is the visible English button. -->
              <label
                class="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-md border border-ink-300 bg-paper px-3 text-sm font-medium text-ink-900 shadow-xs transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600 active:translate-y-px md:min-h-9"
                :class="busy ? 'pointer-events-none opacity-60' : 'hover:bg-ink-50'"
              >
                <BusySpinner v-if="uploading" />
                <UIcon v-else name="i-lucide-image-up" class="size-4 text-ink-500" aria-hidden="true" />
                {{ uploading ? 'Uploading…' : 'Change picture' }}
                <input id="profile-picture-input" ref="pictureInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="busy" @change="onPicture">
              </label>
              <p class="text-xs text-ink-500">
                JPEG, PNG or WebP, up to 2 MB. Cropped to a square.
              </p>
            </div>
            <p v-if="uploading" role="status" class="sr-only">Uploading your picture</p>
            <p v-if="messageFor === 'picture' && saved" role="status" class="flex items-center gap-1 text-sm text-emerald-700">
              <UIcon name="i-lucide-check" class="size-4" aria-hidden="true" />{{ saved }}
            </p>
            <p v-if="messageFor === 'picture' && errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
          </div>
        </section>

        <div class="page-enter flex flex-col divide-y divide-ink-200 overflow-hidden rounded-xl border border-ink-200 bg-paper shadow-xs">
          <form class="grid gap-4 p-4 md:grid-cols-[12rem_1fr] md:gap-8 md:p-6" @submit.prevent="saveName">
            <div class="flex flex-col gap-1">
              <h2 class="text-base font-semibold text-ink-900">
                <label for="profile-display-name">Display name</label>
              </h2>
              <p class="text-xs leading-4 text-ink-500">{{ lecturer ? 'Shown to your students on the Help page.' : 'Shown in the workspace navbar.' }}</p>
            </div>
            <div class="flex min-w-0 flex-col gap-2">
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  id="profile-display-name"
                  v-model="displayName"
                  name="displayName"
                  required
                  autocomplete="name"
                  class="min-h-11 min-w-0 flex-1 rounded-md border border-ink-300 bg-paper px-3 text-sm text-ink-900 hover:border-ink-400 focus:outline-2 focus:outline-offset-0 focus:outline-brand-500 md:min-h-9"
                >
                <button
                  type="submit"
                  class="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
                  :disabled="busy || !nameChanged"
                >
                  <BusySpinner v-if="busy && messageFor === 'name'" />
                  Save
                </button>
              </div>
              <p v-if="messageFor === 'name' && saved" role="status" class="flex items-center gap-1 text-sm text-emerald-700">
                <UIcon name="i-lucide-check" class="size-4" aria-hidden="true" />{{ saved }}
              </p>
              <p v-if="messageFor === 'name' && errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
            </div>
          </form>

          <form v-if="lecturer" class="grid gap-4 p-4 md:grid-cols-[12rem_1fr] md:gap-8 md:p-6" @submit.prevent="saveDepartment">
            <div class="flex flex-col gap-1">
              <h2 class="text-base font-semibold text-ink-900">
                <label for="profile-department">Department</label>
              </h2>
              <p class="text-xs leading-4 text-ink-500">Shown to your students beside your name.</p>
            </div>
            <div class="flex min-w-0 flex-col gap-2">
              <div class="flex flex-col gap-2 sm:flex-row">
                <select
                  id="profile-department"
                  v-model="department"
                  name="department"
                  required
                  class="min-h-11 min-w-0 flex-1 rounded-md border border-ink-300 bg-paper px-3 text-sm text-ink-900 hover:border-ink-400 focus:outline-2 focus:outline-offset-0 focus:outline-brand-500 md:min-h-9"
                >
                  <option value="" disabled>Choose a department</option>
                  <option v-for="name in departments" :key="name" :value="name">{{ name }}</option>
                </select>
                <button
                  type="submit"
                  class="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 md:min-h-9"
                  :disabled="busy || !departmentChanged"
                >
                  <BusySpinner v-if="busy && messageFor === 'department'" />
                  Save
                </button>
              </div>
              <p v-if="messageFor === 'department' && saved" role="status" class="flex items-center gap-1 text-sm text-emerald-700">
                <UIcon name="i-lucide-check" class="size-4" aria-hidden="true" />{{ saved }}
              </p>
              <p v-if="messageFor === 'department' && errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
            </div>
          </form>

          <section v-if="!lecturer" aria-labelledby="profile-observation-heading" class="grid gap-4 p-4 md:grid-cols-[12rem_1fr] md:gap-8 md:p-6">
            <div class="flex flex-col gap-1">
              <h2 id="profile-observation-heading" class="text-base font-semibold text-ink-900">
                Editor observation
              </h2>
              <p class="text-xs leading-4 text-ink-500">
                Let the Co-learner agent see your work while you code.
              </p>
            </div>
            <div class="flex min-w-0 flex-col gap-2">
              <div class="flex min-h-11 items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  :aria-checked="editorObservation"
                  :aria-busy="observationBusy"
                  :disabled="observationBusy"
                  aria-label="Editor observation"
                  class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
                  :class="editorObservation ? 'bg-emerald-600' : 'bg-ink-300'"
                  @click="toggleObservation"
                >
                  <span
                    class="inline-block size-5 rounded-full bg-paper shadow-sm transition-transform"
                    :class="editorObservation ? 'translate-x-5.5' : 'translate-x-0.5'"
                  />
                </button>
                <span class="flex items-center gap-2 text-sm">
                  <span class="font-medium text-ink-900">{{ editorObservation ? 'On' : 'Off' }}</span>
                  <BusySpinner v-if="observationBusy" class="text-brand-600" />
                </span>
              </div>
              <p class="text-xs leading-4 text-ink-500">
                While this is on, your draft code is sent after a pause in typing and analysed by the Co-learner agent.
              </p>
              <p v-if="observationError" role="alert" class="text-sm text-rose-700">{{ observationError }}</p>
            </div>
          </section>

          <section v-if="!lecturer" aria-labelledby="profile-check-ins-heading" class="grid gap-4 p-4 md:grid-cols-[12rem_1fr] md:gap-8 md:p-6">
            <div class="flex flex-col gap-1">
              <h2 id="profile-check-ins-heading" class="text-base font-semibold text-ink-900">
                Teacher agent check-ins
              </h2>
              <p class="text-xs leading-4 text-ink-500">
                Let the Teacher agent offer help when you go quiet.
              </p>
            </div>
            <div class="flex min-w-0 flex-col gap-2">
              <div class="flex min-h-11 items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  :aria-checked="teacherCheckIns"
                  :aria-busy="checkInsBusy"
                  :disabled="checkInsBusy"
                  aria-label="Teacher agent check-ins"
                  class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
                  :class="teacherCheckIns ? 'bg-emerald-600' : 'bg-ink-300'"
                  @click="toggleCheckIns"
                >
                  <span
                    class="inline-block size-5 rounded-full bg-paper shadow-sm transition-transform"
                    :class="teacherCheckIns ? 'translate-x-5.5' : 'translate-x-0.5'"
                  />
                </button>
                <span class="flex items-center gap-2 text-sm">
                  <span class="font-medium text-ink-900">{{ teacherCheckIns ? 'On' : 'Off' }}</span>
                  <BusySpinner v-if="checkInsBusy" class="text-brand-600" />
                </span>
              </div>
              <p class="text-xs leading-4 text-ink-500">
                While this is on, the Teacher agent may check in once after three quiet minutes in Practice mode.
              </p>
              <p v-if="checkInsError" role="alert" class="text-sm text-rose-700">{{ checkInsError }}</p>
            </div>
          </section>

          <section aria-labelledby="profile-account-heading" class="grid gap-4 p-4 md:grid-cols-[12rem_1fr] md:gap-8 md:p-6">
            <div class="flex flex-col gap-1">
              <h2 id="profile-account-heading" class="text-base font-semibold text-ink-900">
                Account
              </h2>
              <p class="text-xs leading-4 text-ink-500">
                {{ lecturer ? 'Your sign-in address. It can\'t be changed here.' : 'Set at sign-up. These can\'t be changed here.' }}
              </p>
            </div>
            <dl class="flex min-w-0 flex-col gap-4 text-sm">
              <div class="flex min-w-0 flex-col gap-1">
                <dt class="text-xs font-medium text-ink-500">Email</dt>
                <dd class="truncate text-ink-900">{{ profile.email }}</dd>
              </div>
              <div v-if="!lecturer" class="flex flex-col gap-1">
                <dt class="text-xs font-medium text-ink-500">Student number</dt>
                <dd class="font-mono text-ink-900">{{ profile.studentNumber }}</dd>
              </div>
              <div v-if="!lecturer" class="flex flex-col gap-1">
                <dt class="text-xs font-medium text-ink-500">Campus</dt>
                <dd :class="profile.campus ? 'text-ink-900' : 'text-ink-500 italic'" data-profile-campus>{{ profile.campus ?? 'Not chosen yet' }}</dd>
              </div>
            </dl>
          </section>
        </div>

        <section aria-labelledby="profile-sign-out-heading" class="page-enter flex flex-col gap-4 rounded-xl border border-ink-200 bg-paper p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between md:p-6">
          <div class="flex flex-col gap-1">
            <h2 id="profile-sign-out-heading" class="text-base font-semibold text-ink-900">
              Sign out
            </h2>
            <p class="text-xs leading-4 text-ink-500">
              End your session on this device.{{ lecturer ? '' : ' Your progress stays saved.' }}
            </p>
          </div>
          <button
            type="button"
            class="inline-flex min-h-11 w-fit shrink-0 items-center gap-2 rounded-md border border-ink-300 bg-paper px-4 text-sm font-medium text-ink-900 shadow-xs hover:bg-ink-50 active:translate-y-px disabled:opacity-60 md:min-h-9"
            :disabled="signingOut"
            data-profile-sign-out
            @click="signOut"
          >
            <BusySpinner v-if="signingOut" />
            <UIcon v-else name="i-lucide-log-out" class="size-4 text-ink-500" aria-hidden="true" />
            Sign out
          </button>
        </section>
      </template>
    </main>
  </div>
</template>
