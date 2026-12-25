import { defaultRuleSettings, type VerifyShieldRuleSettings } from '../../shared/verify-shield-rules'

export interface VerifyShieldRuleStore {
  // The defaults when nothing was saved. It throws when the settings cannot be read, so a save
  // never builds on settings it did not see.
  read(): Promise<VerifyShieldRuleSettings>
  save(settings: VerifyShieldRuleSettings): Promise<void>
}

export function createMemoryVerifyShieldRuleStore(initial: VerifyShieldRuleSettings = defaultRuleSettings): VerifyShieldRuleStore {
  let current = initial
  return {
    async read() {
      return current
    },
    async save(settings) {
      current = settings
    },
  }
}

// The settings a turn is ruled with. Unreadable settings leave every rule on.
export async function ruleSettingsForTurn(store: VerifyShieldRuleStore): Promise<VerifyShieldRuleSettings> {
  try {
    return await store.read()
  }
  catch (error) {
    console.error('The VerifyShield rule settings could not be read, so every rule is on.', error)
    return defaultRuleSettings
  }
}
