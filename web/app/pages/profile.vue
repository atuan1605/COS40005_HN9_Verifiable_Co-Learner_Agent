<script setup lang="ts">
import type { StudentResponse } from '../../server/student'
import BusySpinner from '~/components/BusySpinner.vue'
import PageLoading from '~/components/PageLoading.vue'

definePageMeta({
  middleware: ['signed-in', 'staff-landing'],
})

class PictureRejectedError extends Error {}

const profile = ref<StudentResponse['profile'] | null>(null)
const displayName = ref('')
const errorMessage = ref('')
const saved = ref('')
const busy = ref(false)
const uploading = ref(false)
// Which part of the page the last message belongs to, so it shows under it.
const messageFor = ref<'picture' | 'name'>('name')

const navbarPicture = useState<string | null>('student-picture-url', () => null)

const requestFetch = useRequestFetch()
const { data: loaded, error: loadError } = useAsyncData(
  'student-profile',
  () => requestFetch<StudentResponse>('/api/student', { method: 'POST', body: { event: 'open' } }),
  { lazy: true },
)
watch(loaded, (value) => {
  if (!value) return
  profile.value = value.profile
  displayName.value = value.profile.displayName
}, { immediate: true })

useHead({ title: 'Profile' })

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
  <div class="flex min-h-dvh flex-col bg-muted">
    <main class="phone-safe mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 md:px-8 md:py-10">
      <div>
        <UButton
          to="/"
          icon="i-lucide-arrow-left"
          class="min-h-11 rounded-sm border border-ink-300 bg-paper px-4 py-2.5 text-sm font-medium text-ink-900 shadow-xs hover:bg-ink-50 active:bg-ink-100 md:min-h-0"
        >
          Back to Study
        </UButton>
      </div>
      <p v-if="loadError && !profile" role="alert" class="text-sm text-default">
        Your profile could not be opened right now.
      </p>
      <PageLoading v-else-if="!profile" label="Opening your profile" />
      <template v-else>
        <div class="page-enter flex flex-col gap-1">
          <h1 class="text-2xl font-semibold tracking-tight text-highlighted">
            Profile
          </h1>
          <p class="max-w-prose text-sm text-muted">
            Your name and picture show in the workspace navbar.
          </p>
        </div>

        <section
          aria-labelledby="profile-picture-heading"
          class="page-enter flex flex-col gap-5 rounded-xl border border-default bg-default p-4 shadow-xs sm:flex-row sm:items-center md:p-6"
        >
          <div class="relative size-24 shrink-0">
            <img
              :src="profile.pictureUrl ?? '/portraits/student.png'"
              alt=""
              class="size-24 rounded-lg border border-ink-200 object-cover transition-opacity"
              :class="uploading ? 'opacity-50' : ''"
              data-profile-picture
            >
            <div
              v-if="uploading"
              class="absolute inset-0 grid place-items-center rounded-lg text-ink-700"
              data-picture-uploading
            >
              <BusySpinner class="size-6" />
            </div>
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-3">
            <div class="flex min-w-0 flex-col gap-0.5">
              <h2 id="profile-picture-heading" class="truncate text-lg font-semibold tracking-tight text-highlighted">
                {{ profile.displayName }}
              </h2>
              <p class="truncate text-sm text-muted">{{ profile.email }}</p>
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <!-- The browser's own file button is drawn in the browser's language, so the
                   input is hidden and this label is the visible English button. -->
              <label
                class="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-sm border border-ink-300 bg-paper px-4 text-sm font-medium text-ink-900 shadow-xs transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600 active:translate-y-px md:min-h-9"
                :class="busy ? 'pointer-events-none opacity-60' : 'hover:bg-ink-50'"
              >
                <BusySpinner v-if="uploading" />
                <UIcon v-else name="i-lucide-image-up" class="size-4 text-ink-500" />
                {{ uploading ? 'Uploading…' : 'Upload picture' }}
                <input ref="pictureInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="busy" @change="onPicture">
              </label>
              <p class="text-xs leading-4 text-muted">
                JPEG, PNG or WebP, 2 MB or smaller. Cropped to a square.
              </p>
            </div>
            <p v-if="uploading" role="status" class="sr-only">Uploading your picture</p>
            <p v-if="messageFor === 'picture' && saved" role="status" class="text-sm text-emerald-700">{{ saved }}</p>
            <p v-if="messageFor === 'picture' && errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
          </div>
        </section>

        <div class="page-enter grid divide-y divide-default overflow-hidden rounded-xl border border-default bg-default shadow-xs md:grid-cols-2 md:divide-x md:divide-y-0">
          <form class="flex flex-col gap-4 p-4 md:p-6" @submit.prevent="saveName">
            <h2 class="text-lg font-semibold tracking-tight text-highlighted">
              Display name
            </h2>
            <label class="flex flex-col gap-1.5 text-xs font-medium leading-4 text-default">
              <span>Name</span>
              <input
                v-model="displayName"
                name="displayName"
                required
                autocomplete="name"
                class="min-h-11 rounded-sm border border-ink-300 bg-paper px-3 text-sm font-normal text-ink-900 hover:border-ink-400 md:min-h-9"
              >
            </label>
            <div class="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                class="inline-flex min-h-11 items-center gap-2 rounded-sm bg-accent px-4 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover disabled:opacity-60 md:min-h-9"
                :disabled="busy"
              >
                <BusySpinner v-if="busy && !uploading" />
                Save name
              </button>
              <p v-if="messageFor === 'name' && saved" role="status" class="text-sm text-emerald-700">{{ saved }}</p>
            </div>
            <p v-if="messageFor === 'name' && errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
          </form>

          <section aria-labelledby="profile-account-heading" class="flex flex-col gap-4 p-4 md:p-6">
            <div class="flex flex-col gap-1">
              <h2 id="profile-account-heading" class="text-lg font-semibold tracking-tight text-highlighted">
                Account
              </h2>
              <p class="text-xs leading-4 text-muted">
                These come from your sign-up and cannot be changed here.
              </p>
            </div>
            <dl class="flex flex-col divide-y divide-default text-sm">
              <div class="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
                <dt class="text-muted">Email</dt>
                <dd class="min-w-0 truncate text-ink-900">{{ profile.email }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-4 py-2.5">
                <dt class="text-muted">Student number</dt>
                <dd class="font-mono text-ink-900">{{ profile.studentNumber }}</dd>
              </div>
              <div class="flex items-baseline justify-between gap-4 py-2.5 last:pb-0">
                <dt class="text-muted">Campus</dt>
                <dd class="text-ink-900" data-profile-campus>{{ profile.campus ?? 'Not chosen yet' }}</dd>
              </div>
            </dl>
          </section>
        </div>
      </template>
    </main>
  </div>
</template>
