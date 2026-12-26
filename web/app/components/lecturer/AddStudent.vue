<script setup lang="ts">
import type { EnrollmentRequest, EnrollmentResponse, FoundStudent, LecturerCourse } from '#shared/lecturer'
import { messageFrom } from '~/admin/message'
import BusySpinner from '~/components/BusySpinner.vue'
import StudentPortrait from '~/components/lecturer/StudentPortrait.vue'

// Adds a student to the course by email, in two steps: find the account and show who it is, then
// add. A changed email drops the student found, so what is added is always who is on screen.
const props = defineProps<{ course: LecturerCourse }>()
const emit = defineEmits<{ added: [name: string], close: [] }>()

const email = ref('')
const found = ref<FoundStudent | null>(null)
const errorMessage = ref('')
const busy = ref(false)
const input = useTemplateRef<HTMLInputElement>('input')
onMounted(() => input.value?.focus())

watch(email, () => {
  found.value = null
  errorMessage.value = ''
})

async function send(action: 'find' | 'add', address: string): Promise<FoundStudent | null> {
  if (busy.value) return null
  busy.value = true
  errorMessage.value = ''
  try {
    const body: EnrollmentRequest = { action, courseId: props.course.id, email: address }
    return (await $fetch<EnrollmentResponse>('/api/lecturer/students', { method: 'POST', body })).student
  }
  catch (error) {
    errorMessage.value = messageFrom(error, 'That did not work. Try again.')
    return null
  }
  finally {
    busy.value = false
  }
}

async function find() {
  found.value = await send('find', email.value)
}

async function add() {
  if (!found.value) return
  const student = await send('add', found.value.email)
  if (student) emit('added', student.displayName)
}

const filledButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50 md:min-h-9'
const plainButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-default bg-default px-4 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 disabled:opacity-50 md:min-h-9'
</script>

<template>
  <div class="flex flex-col gap-3 border-t border-default bg-ink-50 px-4 py-4 md:px-5" data-testid="add-student">
    <form class="flex flex-col gap-2 sm:flex-row sm:items-end" @submit.prevent="find">
      <label class="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium text-ink-800 sm:max-w-md">
        Student's email
        <input
          ref="input"
          v-model="email"
          type="email"
          required
          autocomplete="off"
          :readonly="busy"
          class="min-h-11 w-full min-w-0 rounded-md border border-default bg-default px-3 text-base font-normal text-default focus:border-brand-500 md:min-h-9 md:text-sm"
        >
      </label>
      <div class="grid grid-cols-2 gap-2">
        <button type="submit" :class="found ? plainButton : filledButton" :disabled="busy || !email.trim()">
          <BusySpinner v-if="busy && !found" />Find student
        </button>
        <button type="button" :class="plainButton" @click="emit('close')">Close</button>
      </div>
    </form>
    <p v-if="errorMessage" role="alert" class="text-sm text-rose-700">{{ errorMessage }}</p>
    <div v-if="found" role="status" class="flex flex-col gap-3 rounded-lg border border-brand-300 bg-paper p-4 sm:flex-row sm:items-center">
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <StudentPortrait class="size-11 shrink-0" />
        <div class="min-w-0 [overflow-wrap:anywhere]">
          <p class="font-semibold text-highlighted">{{ found.displayName }}</p>
          <p class="text-sm text-ink-700"><span class="tabular-nums">{{ found.studentNumber }}</span> · {{ found.campus ?? 'No campus yet' }}</p>
          <p class="text-sm text-muted">{{ found.email }}</p>
        </div>
      </div>
      <p v-if="found.enrolled" class="text-sm font-medium text-ink-700">Already in this course</p>
      <button v-else type="button" :class="filledButton" :disabled="busy" @click="add">
        <BusySpinner v-if="busy" />Add to course
      </button>
    </div>
  </div>
</template>
