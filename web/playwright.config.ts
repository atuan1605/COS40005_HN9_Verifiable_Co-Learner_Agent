import { defineConfig, devices } from '@playwright/test'

// REHEARSAL_URL points the rehearsal at a deployed site instead of its own dev
// server. The fake provider is gone, so the site answers with its real model.
const publicURL = process.env.REHEARSAL_URL?.trim().replace(/\/+$/, '')
const baseURL = publicURL || 'http://localhost:3000'

export default defineConfig({
  testDir: './e2e',
  outputDir: '../.playwright/test-results',
  timeout: 300_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  // Always starts its own app and never reuses one already on the port.
  webServer: publicURL
    ? undefined
    : {
        command: 'pnpm dev --port 3000 --strictPort --no-tui',
        url: `${baseURL}/sign-in`,
        reuseExistingServer: false,
        timeout: 120_000,
      },
})
