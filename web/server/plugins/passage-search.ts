import { hasLocalCorpus } from '../passage-search'

export default defineNitroPlugin(async () => {
  if (import.meta.dev && !(await hasLocalCorpus())) {
    console.warn('[passage-search] No supplementary corpus. Run pnpm rag:ingest to prepare it.')
  }
})
