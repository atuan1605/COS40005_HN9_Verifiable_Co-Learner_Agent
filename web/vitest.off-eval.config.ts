import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['off-eval/off-eval.test.ts', 'off-eval/proactive-detection.test.ts', 'off-eval/interviewer.test.ts'],
    testTimeout: 30_000,
  },
})
