<script setup lang="ts">
import PageLoading from '~/components/PageLoading.vue'
import AdminDialog from '~/components/admin/AdminDialog.vue'
import AdminLoadFailed from '~/components/admin/AdminLoadFailed.vue'
import AdminPageTitle from '~/components/admin/AdminPageTitle.vue'
import AdminTabs from '~/components/admin/AdminTabs.vue'
import FixedRuleList from '~/components/admin/FixedRuleList.vue'
import VerifyShieldSwitch from '~/components/admin/VerifyShieldSwitch.vue'
import { messageFrom, refusedRead } from '~/admin/message'
import { adjustableRules, fixedRules, ruleTabs } from '~/admin/verify-shield-rules'
import type { AdminVerifyShieldRules, AdminVerifyShieldRulesRequest } from '#shared/admin'
import { hintSteps, type SwitchableRuleId } from '#shared/verify-shield-rules'

definePageMeta({ layout: 'admin', middleware: 'signed-in' })
useHead({ title: 'VerifyShield' })

const requestFetch = useRequestFetch()
const { data, error, refresh } = useAsyncData(
  'admin-verify-shield-rules',
  () => requestFetch<AdminVerifyShieldRules>('/api/admin/verify-shield-rules', { method: 'POST', body: { event: 'read' } satisfies AdminVerifyShieldRulesRequest }),
  { lazy: true },
)
const { data: settings, error: settingsError, refresh: refreshSettings } = useAdminSettings()
const refused = computed(() => refusedRead(error.value))

const tab = ref<typeof ruleTabs[number]['id']>('moves')
const toast = useToast()
const saving = ref(false)
const saveError = ref('')

const isOn = (id: SwitchableRuleId) => !data.value?.disabledRules.includes(id)
const adjusted = computed(() => data.value !== undefined && (data.value.disabledRules.length > 0 || data.value.hintStep !== 1))

async function save(body: AdminVerifyShieldRulesRequest): Promise<boolean> {
  if (saving.value) return false
  saveError.value = ''
  saving.value = true
  try {
    data.value = await $fetch<AdminVerifyShieldRules>('/api/admin/verify-shield-rules', { method: 'POST', body })
    toast.add({ title: 'Rules saved', color: 'success' })
    return true
  }
  catch (caught) {
    saveError.value = messageFrom(caught, 'The rules could not be saved.')
    toast.add({ title: saveError.value, color: 'error' })
    return false
  }
  finally {
    saving.value = false
  }
}

const confirm = ref<InstanceType<typeof AdminDialog> | null>(null)
const turningOff = ref<typeof adjustableRules[number] | null>(null)

function toggle(rule: typeof adjustableRules[number]) {
  if (saving.value) return
  if (!isOn(rule.id)) return void save({ event: 'rule', ruleId: rule.id, enabled: true })
  saveError.value = ''
  turningOff.value = rule
  confirm.value?.open()
}

async function confirmOff() {
  if (turningOff.value && await save({ event: 'rule', ruleId: turningOff.value.id, enabled: false })) await confirm.value?.close()
}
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
    <AdminPageTitle title="VerifyShield">
      <VerifyShieldSwitch
        :on="settings?.verifyShieldOn ?? true"
        :unavailable="!settings || Boolean(settingsError)"
        @saved="refreshSettings()"
      />
    </AdminPageTitle>

    <AdminTabs
      v-model="tab"
      :tabs="ruleTabs"
      label="Rule groups"
    />

    <div
      v-for="group in ruleTabs"
      v-show="tab === group.id"
      :id="`${group.id}-panel`"
      :key="group.id"
      role="tabpanel"
      :aria-labelledby="`${group.id}-tab`"
      class="flex min-w-0 flex-col gap-6"
    >
      <div
        v-if="group.id === 'moves'"
        class="overflow-hidden rounded-xl border border-default bg-default shadow-xs"
      >
        <div class="flex min-h-14 items-center justify-between gap-4 border-b border-default px-4 py-1 md:px-6">
          <h2 class="text-sm font-semibold text-highlighted">
            Adjustable
          </h2>
          <button
            v-if="adjusted"
            type="button"
            class="admin-button secondary"
            :disabled="saving"
            @click="save({ event: 'reset' })"
          >
            Reset
          </button>
        </div>
        <ul class="divide-y divide-default">
          <li
            v-for="rule in adjustableRules"
            :key="rule.id"
            class="flex flex-col gap-2 px-4 py-3 md:px-6"
          >
            <div class="flex items-center justify-between gap-4">
              <div class="min-w-0">
                <p
                  :id="`rule-${rule.id}`"
                  class="text-sm font-medium text-highlighted"
                >
                  {{ rule.name }}
                </p>
                <p class="text-sm text-muted">
                  {{ rule.effect }}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="isOn(rule.id)"
                :aria-labelledby="`rule-${rule.id}`"
                :aria-disabled="saving"
                class="group inline-flex h-11 w-11 shrink-0 items-center outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                @click="toggle(rule)"
              >
                <span
                  class="inline-flex h-6 w-11 items-center rounded-full transition-colors group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-brand-500"
                  :class="isOn(rule.id) ? 'bg-emerald-600' : 'bg-ink-300'"
                >
                  <span
                    class="inline-block size-5 rounded-full bg-paper shadow-sm transition-transform"
                    :class="isOn(rule.id) ? 'translate-x-5.5' : 'translate-x-0.5'"
                  />
                </span>
              </button>
            </div>
            <fieldset
              v-if="rule.id === 'hint_ladder' && isOn(rule.id)"
              :aria-busy="saving"
              class="flex flex-wrap items-center gap-x-4 text-sm text-default"
            >
              <legend class="sr-only">
                Rungs per hint
              </legend>
              <label
                v-for="step in hintSteps"
                :key="step"
                class="flex min-h-11 cursor-pointer items-center gap-2"
              >
                <input
                  type="radio"
                  name="hint-step"
                  class="accent-accent"
                  :value="step"
                  :checked="data.hintStep === step"
                  @click.prevent="data.hintStep !== step && save({ event: 'hintStep', hintStep: step })"
                >
                {{ step === 1 ? '1 rung' : `${step} rungs` }}
              </label>
            </fieldset>
          </li>
        </ul>
      </div>

      <details
        v-if="group.id === 'moves'"
        class="group overflow-hidden rounded-xl border border-default bg-default shadow-xs"
      >
        <summary class="flex min-h-14 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-highlighted md:px-6">
          <UIcon
            name="i-lucide-chevron-right"
            class="size-4 transition-transform group-open:rotate-90"
            aria-hidden="true"
          />
          Fixed
          <span class="font-normal text-muted">{{ fixedRules.moves.length }}</span>
        </summary>
        <FixedRuleList
          :rules="fixedRules.moves"
          class="border-t border-default"
        />
      </details>
      <div
        v-else
        class="overflow-hidden rounded-xl border border-default bg-default shadow-xs"
      >
        <FixedRuleList :rules="fixedRules[group.id]" />
      </div>
    </div>

    <AdminDialog
      ref="confirm"
      :title="`Turn off “${turningOff?.name ?? ''}”?`"
      :busy="saving"
      @closed="saveError = ''"
    >
      <p class="text-sm text-default">
        Applies to every student from their next turn.
      </p>
      <p
        v-if="saveError"
        role="alert"
        class="text-sm text-rose-700"
      >
        {{ saveError }}
      </p>
      <template #actions>
        <button
          type="button"
          autofocus
          class="admin-button secondary"
          :disabled="saving"
          @click="confirm?.close()"
        >
          Keep it on
        </button>
        <button
          type="button"
          class="admin-button danger"
          :disabled="saving"
          @click="confirmOff"
        >
          Turn it off
        </button>
      </template>
    </AdminDialog>
  </section>
  <PageLoading
    v-else
    label="Opening VerifyShield"
  />
</template>
