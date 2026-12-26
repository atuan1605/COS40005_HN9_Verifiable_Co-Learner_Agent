<script setup lang="ts">
import type { LecturerCourse } from '#shared/lecturer'
import { interviewStateText, type LecturerInterviews } from '~/lecturer/interviews'
import { studentsMatching } from '~/lecturer/student-filters'

// Unlocks or locks the Interviews of chosen students: a list of the whole course to search by name
// or email and tick. A new search keeps who is ticked already, so a group can be gathered from
// several searches.
const props = defineProps<{
  course: LecturerCourse
  interviews: LecturerInterviews
  // The minutes an unlock gives, from the field above; null when what is typed is not valid.
  minutes: number | null
  // The server's clock now, moved on by the page's timer.
  now: number
}>()
const emit = defineEmits<{ close: [] }>()

const search = ref('')
const chosen = ref<string[]>([])
const notice = ref('')
const input = useTemplateRef<HTMLInputElement>('input')
onMounted(() => input.value?.focus())

const busy = computed(() => props.interviews.busy.value)
const states = computed(() => new Map(props.interviews.view.value?.students.map(entry => [entry.studentNumber, entry])))
const byName = computed(() => [...props.course.students].sort((a, b) => a.displayName.localeCompare(b.displayName)))
const shown = computed(() => studentsMatching(byName.value, search.value))
// Only students still in the course, whatever was ticked before.
const chosenNow = computed(() => byName.value.map(student => student.studentNumber).filter(number => chosen.value.includes(number)))
const allShownChosen = computed(() => shown.value.length > 0 && shown.value.every(student => chosen.value.includes(student.studentNumber)))

function toggleShown() {
  const numbers = shown.value.map(student => student.studentNumber)
  chosen.value = allShownChosen.value
    ? chosen.value.filter(number => !numbers.includes(number))
    : [...new Set([...chosen.value, ...numbers])]
}

async function unlock() {
  const studentNumbers = chosenNow.value
  if (!studentNumbers.length || props.minutes === null) return
  notice.value = ''
  if (!await props.interviews.change({ action: 'unlock', studentNumbers, minutes: props.minutes })) return
  // The server leaves alone a student who is in the middle of an Interview.
  const unlocked = studentNumbers.filter(number => states.value.get(number)?.state === 'unlocked').length
  notice.value = `Interview unlocked for ${unlocked} ${unlocked === 1 ? 'student' : 'students'}.`
  const skipped = studentNumbers.length - unlocked
  if (skipped) notice.value += ` ${skipped} already in an interview.`
  chosen.value = []
}

function lock() {
  notice.value = ''
  props.interviews.lock(chosenNow.value)
}

const stateText = (studentNumber: string) => {
  const entry = states.value.get(studentNumber)
  return entry ? interviewStateText(entry, props.now) : ''
}

const filledButton = 'min-h-11 whitespace-nowrap rounded-md bg-accent px-2 sm:px-4 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50'
const plainButton = 'min-h-11 whitespace-nowrap rounded-md border border-default bg-default px-2 sm:px-4 text-sm font-medium text-highlighted hover:border-brand-300 hover:bg-brand-50 disabled:opacity-50'
</script>

<template>
  <div class="mt-3 flex flex-col gap-3 rounded-lg border border-default bg-ink-50 p-3 md:p-4" data-testid="interview-picker">
    <div class="flex items-end gap-2">
      <label class="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium text-ink-800">
        Choose students to interview
        <input
          ref="input"
          v-model="search"
          type="search"
          autocomplete="off"
          placeholder="Name or email"
          class="min-h-11 w-full min-w-0 rounded-md border border-default bg-default px-3 text-base font-normal text-default focus:border-brand-500 md:text-sm"
        >
      </label>
      <button type="button" :class="plainButton" @click="emit('close')">Close</button>
    </div>

    <div class="overflow-hidden rounded-md border border-default bg-default">
      <label v-if="shown.length" class="flex min-h-11 items-center gap-3 border-b border-default px-3 text-sm font-medium text-highlighted">
        <input type="checkbox" class="size-4 shrink-0 accent-brand-600" :checked="allShownChosen" @change="toggleShown">
        {{ search.trim() ? `Select all ${shown.length} found` : `Select all ${shown.length}` }}
      </label>
      <p v-else class="px-3 py-6 text-center text-sm text-muted">No student has that name or email.</p>
      <ul class="max-h-80 divide-y divide-default overflow-y-auto overscroll-contain" aria-label="Students">
        <li v-for="student in shown" :key="student.studentNumber">
          <label class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-ink-50">
            <input v-model="chosen" type="checkbox" :value="student.studentNumber" class="size-4 shrink-0 accent-brand-600">
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium text-highlighted">{{ student.displayName }}</span>
              <span class="block truncate text-xs text-muted">{{ student.email }}</span>
            </span>
            <span class="max-w-28 shrink-0 text-right text-xs text-ink-700 sm:max-w-none" data-testid="interview-state">{{ stateText(student.studentNumber) }}</span>
          </label>
        </li>
      </ul>
    </div>

    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p class="text-sm text-ink-700" role="status">{{ notice || `${chosenNow.length} selected` }}</p>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" :class="plainButton" :disabled="busy || !chosenNow.length" @click="lock">Lock selected</button>
        <button type="button" :class="filledButton" :disabled="busy || !chosenNow.length || minutes === null" @click="unlock">Unlock selected</button>
      </div>
    </div>
  </div>
</template>
