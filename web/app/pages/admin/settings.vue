<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminNotice from '~/components/admin/AdminNotice.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import VerifyShieldSwitch from '~/components/admin/VerifyShieldSwitch.vue'
import AsyncCoLearnerSwitch from '~/components/admin/AsyncCoLearnerSwitch.vue'
import LearningEventQueuePanel from '~/components/admin/LearningEventQueuePanel.vue'
import { messageFrom, refusedRead } from '~/admin/message'
import type { AdminSettingsRequest, ModelSettingsForm } from '#shared/admin'
import type { ConnectionCheck, ConnectionReport, ModelMode } from '#shared/model-settings'

definePageMeta({
  layout: 'admin',
  middleware: 'signed-in',
})

const provider = ref<'real'>('real')
const apiKey = ref('')
const baseUrl = ref('')
const modelName = ref('')
const mode = ref<ModelMode>('shared')
const teacherModelName = ref('')
const coLearnerModelName = ref('')
const interviewerModelName = ref('')
const assistantModelName = ref('')
const saving = ref(false)
const saveError = ref('')
const savedNotice = ref('')
const testing = ref(false)
const testError = ref('')
const report = ref<ConnectionReport | null>(null)

// The frame's banner shares this read, so its Turn on refreshes it too. The form is filled again
// only when the saved model settings changed, so a VerifyShield switch keeps unsaved edits.
const { data, error, refresh } = useAdminSettings()

let filledFrom = ''
watch(data, (payload) => {
  if (!payload) return
  const saved = JSON.stringify(payload.model)
  if (saved === filledFrom) return
  filledFrom = saved
  provider.value = payload.model.provider
  baseUrl.value = payload.model.baseUrl
  modelName.value = payload.model.modelName
  mode.value = payload.model.mode ?? 'shared'
  teacherModelName.value = payload.model.teacherModelName ?? payload.model.modelName
  coLearnerModelName.value = payload.model.coLearnerModelName ?? payload.model.modelName
  interviewerModelName.value = payload.model.interviewerModelName ?? payload.model.modelName
  assistantModelName.value = payload.model.assistantModelName ?? ''
}, { immediate: true })

const refused = computed(() => refusedRead(error.value))
const inputClass = 'min-h-11 rounded-md px-3 py-2 text-base/6 md:min-h-0 md:text-sm/5'
const labelClass = 'flex flex-col gap-1.5 text-xs font-medium text-muted'

// The provider as the form holds it, sent as it is for a save and for a connection test alike.
const separateModels = computed(() => mode.value === 'perAgent')
const modelFields = computed<ModelSettingsForm>(() => ({
  provider: provider.value,
  apiKey: apiKey.value,
  baseUrl: baseUrl.value,
  modelName: modelName.value,
  mode: separateModels.value ? 'perAgent' : 'shared',
  ...(separateModels.value ? {
    teacherModelName: teacherModelName.value,
    coLearnerModelName: coLearnerModelName.value,
    interviewerModelName: interviewerModelName.value,
    assistantModelName: assistantModelName.value,
  } : {}),
}))

useHead({ title: 'Settings' })
const toast = useToast()

async function save() {
  saveError.value = ''
  savedNotice.value = ''
  saving.value = true
  try {
    await $fetch('/api/admin/settings', { method: 'POST', body: { event: 'save', ...modelFields.value } satisfies AdminSettingsRequest })
    apiKey.value = ''
    await refresh()
    savedNotice.value = 'Saved. The next turn uses these settings.'
    toast.add({ title: 'LLM settings saved', description: 'The next turn uses them.', color: 'success' })
  }
  catch (caught) {
    saveError.value = messageFrom(caught, 'The settings could not be saved.')
    toast.add({ title: saveError.value, color: 'error' })
  }
  finally {
    saving.value = false
  }
}

// An answer is only worth showing for as long as the settings it was given for are on the form.
watch(modelFields, () => {
  report.value = null
  testError.value = ''
})

async function testConnection() {
  testError.value = ''
  report.value = null
  testing.value = true
  const fields = modelFields.value
  try {
    const result = await $fetch<ConnectionReport>('/api/admin/connection-test', { method: 'POST', body: fields })
    if (fields === modelFields.value) report.value = result
  }
  catch (caught) {
    if (fields === modelFields.value) testError.value = messageFrom(caught, 'The connection could not be tested.')
  }
  finally {
    testing.value = false
  }
}

function checkText(label: string, check: ConnectionCheck): string {
  return check.ok
    ? `${label} answered in ${check.ms} ms.`
    : `${label} failed after ${check.ms} ms: ${check.error ?? 'the provider did not answer.'}`
}
</script>

<template>
  <AdminLoadFailed
    v-if="error"
    :refused="refused"
    @retry="refresh()"
  />
  <template v-else-if="data">
    <AdminPageTitle
      class="page-enter"
      title="Settings"
      description="Switch the VerifyShield for every student, and choose the language model the agents run on."
    />
    <div class="page-enter grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section class="flex flex-col gap-4 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6">
        <div class="flex flex-col gap-1">
          <h2 class="text-lg font-semibold tracking-tight text-highlighted">
            VerifyShield
          </h2>
          <p class="text-sm text-muted">
            Applies to every student from their next turn.
          </p>
        </div>
        <VerifyShieldSwitch
          :on="data.verifyShieldOn"
          @saved="refresh()"
        />
        <p class="text-sm text-default">
          {{ data.verifyShieldOn
            ? 'A closed module or anything out of course is redirected.'
            : 'Every proposed move is allowed. The decision log still records each one.' }}
        </p>
        <div class="flex flex-col gap-1 border-t border-default pt-4">
          <h2 class="text-lg font-semibold tracking-tight text-highlighted">
            Co-learner agent analysis
          </h2>
          <p class="text-sm text-muted">
            Applies to every student from their next turn.
          </p>
        </div>
        <AsyncCoLearnerSwitch
          :on="data.asyncCoLearnerOn"
          @saved="refresh()"
        />
        <p class="text-sm text-default">
          {{ data.asyncCoLearnerOn
            ? 'Submissions and chat messages are queued and analysed by the worker. A queue that cannot be reached falls back to analysis in the turn.'
            : 'The Co-learner agent analyses inside the Teacher agent turn.' }}
        </p>
        <LearningEventQueuePanel />
      </section>

      <form
        method="post"
        class="flex w-full flex-col gap-6 rounded-xl border border-default bg-default p-4 shadow-xs md:p-6"
        @submit.prevent="save"
      >
        <div class="flex flex-col gap-1">
          <h2 class="text-lg font-semibold tracking-tight text-highlighted">
            Language model
          </h2>
          <p class="text-sm text-muted">
            {{ data.model.saved
              ? 'Saved settings are used on the next turn.'
              : 'Nothing has been saved, so the server environment is used. Saving replaces it on the next turn.' }}
          </p>
        </div>
        <div class="flex flex-col gap-4">
          <label :class="labelClass">
            <span>API key</span>
            <UInput
              v-model="apiKey"
              type="password"
              name="apiKey"
              autocomplete="off"
              color="neutral"
              fixed
              class="w-full"
              :ui="{ base: inputClass }"
            />
            <span
              v-if="data.model.apiKeyMask"
              class="font-normal"
            >
              Current key <span class="font-mono text-default">{{ data.model.apiKeyMask }}</span>. Leave this blank to keep it.
            </span>
          </label>
          <label :class="labelClass">
            <span>Base URL</span>
            <UInput
              v-model="baseUrl"
              type="url"
              name="baseUrl"
              required
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              color="neutral"
              fixed
              class="w-full"
              :ui="{ base: inputClass }"
            />
          </label>
          <fieldset class="flex flex-col gap-2">
            <legend class="mb-1.5 text-xs font-medium text-muted">
              Model selection
            </legend>
            <label class="flex min-h-11 items-center gap-2 text-sm text-default md:min-h-0">
              <input
                v-model="mode"
                type="radio"
                name="modelMode"
                value="shared"
                class="size-4"
              >
              One model for every agent
            </label>
            <label class="flex min-h-11 items-center gap-2 text-sm text-default md:min-h-0">
              <input
                v-model="mode"
                type="radio"
                name="modelMode"
                value="perAgent"
                class="size-4"
              >
              A model for each agent
            </label>
          </fieldset>
          <label
            v-if="!separateModels"
            :class="labelClass"
          >
            <span>Model name</span>
            <UInput
              v-model="modelName"
              type="text"
              name="modelName"
              required
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              color="neutral"
              fixed
              class="w-full"
              :ui="{ base: inputClass }"
            />
          </label>
          <div
            v-else
            class="grid gap-4 md:grid-cols-3"
          >
            <label :class="labelClass">
              <span>Teacher agent model name</span>
              <UInput
                v-model="teacherModelName"
                name="teacherModelName"
                required
                autocomplete="off"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                color="neutral"
                fixed
                class="w-full"
                :ui="{ base: inputClass }"
              />
            </label>
            <label :class="labelClass">
              <span>Co-learner agent model name</span>
              <UInput
                v-model="coLearnerModelName"
                name="coLearnerModelName"
                required
                autocomplete="off"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                color="neutral"
                fixed
                class="w-full"
                :ui="{ base: inputClass }"
              />
            </label>
            <label :class="labelClass">
              <span>Interviewer model name</span>
              <UInput
                v-model="interviewerModelName"
                name="interviewerModelName"
                required
                autocomplete="off"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                color="neutral"
                fixed
                class="w-full"
                :ui="{ base: inputClass }"
              />
            </label>
            <label :class="labelClass">
              <span>Assistant agent model name</span>
              <UInput
                v-model="assistantModelName"
                name="assistantModelName"
                placeholder="Same as the Teacher agent"
                autocomplete="off"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                color="neutral"
                fixed
                class="w-full"
                :ui="{ base: inputClass }"
              />
            </label>
          </div>
        </div>

        <div class="flex flex-col gap-3 rounded-lg bg-ink-50 p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p class="text-sm text-muted">
              {{ separateModels
                ? 'Every model must pass its checks before these settings can be saved.'
                : 'Checks a plain reply and a tool call before you save.' }}
            </p>
            <UButton
              type="button"
              size="lg"
              color="neutral"
              variant="outline"
              :loading="testing"
              :disabled="testing || saving"
              :aria-busy="testing"
              class="admin-button secondary"
              @click="testConnection"
            >
              Test connection
            </UButton>
          </div>
          <p
            v-if="testError"
            role="alert"
            class="text-sm text-rose-700"
          >
            {{ testError }}
          </p>
          <ul
            v-else-if="report"
            role="status"
            class="flex flex-col gap-1 text-sm"
          >
            <li :class="report.reply.ok ? 'text-emerald-700' : 'text-rose-700'">
              {{ checkText(report.coLearner ? 'Teacher agent reply' : 'Plain reply', report.reply) }}
            </li>
            <li :class="report.toolCall.ok ? 'text-emerald-700' : 'text-rose-700'">
              {{ checkText(report.coLearner ? 'Teacher agent tool call' : 'Tool call', report.toolCall) }}
            </li>
            <li
              v-if="report.coLearner"
              :class="report.coLearner.ok ? 'text-emerald-700' : 'text-rose-700'"
            >
              {{ checkText('Co-learner agent structured response', report.coLearner) }}
            </li>
            <li
              v-if="report.interviewer"
              :class="report.interviewer.ok ? 'text-emerald-700' : 'text-rose-700'"
            >
              {{ checkText('Interviewer structured response', report.interviewer) }}
            </li>
            <li
              v-if="report.assistant"
              :class="report.assistant.ok ? 'text-emerald-700' : 'text-rose-700'"
            >
              {{ checkText('Assistant agent structured response', report.assistant) }}
            </li>
          </ul>
        </div>

        <AdminNotice
          v-if="saveError"
          tone="error"
        >
          {{ saveError }}
        </AdminNotice>
        <p
          v-else-if="savedNotice"
          role="status"
          class="text-sm text-emerald-700"
        >
          {{ savedNotice }}
        </p>
        <div class="flex justify-end">
          <UButton
            type="submit"
            size="lg"
            :loading="saving"
            :disabled="saving || testing"
            :aria-busy="saving"
            class="admin-button primary"
          >
            Save
          </UButton>
        </div>
      </form>
    </div>
  </template>
  <PageLoading
    v-else
    label="Opening settings"
  />
</template>
