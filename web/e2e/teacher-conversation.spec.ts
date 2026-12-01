import { expect, test, type Page } from '@playwright/test'
import { demoAccounts } from '../server/auth/demo-accounts'
import { resetDemoAccounts } from './reset-demo-accounts'

// The composer sends plain text to the Teacher.

const anAccount = demoAccounts.find(account => account.displayName === 'An')

test.beforeAll(async () => {
  await resetDemoAccounts()
})

test.afterAll(async () => {
  await resetDemoAccounts()
})

test('the composer treats an old Mai mention as plain text and the Teacher answers', async ({ page }) => {
  await openWorkspace(page)
  const conversation = page.getByRole('region', { name: 'Conversation' })
  const message = conversation.getByRole('textbox', { name: 'Message' })
  const text = '@Mai Where does the total live?'

  await message.fill(text)
  await expect(conversation.getByRole('listbox')).toHaveCount(0)
  await expect(conversation.getByRole('switch', { name: 'Deskmate' })).toHaveCount(0)
  const turn = page.waitForResponse(response =>
    response.url().endsWith('/turn') && response.request().postDataJSON()?.event === 'message',
  )
  await conversation.getByRole('button', { name: 'Send', exact: true }).click()

  const response = await turn
  expect(response.ok()).toBe(true)
  expect(response.request().postDataJSON()).toMatchObject({ event: 'message', text })
  expect(response.request().postDataJSON()).not.toHaveProperty('addressedAgent')
  const rows = (await response.text()).trim().split('\n').map(line => JSON.parse(line))
  expect(new Set(rows.filter(row => row.type === 'text').map(row => row.author))).toEqual(new Set(['teacher']))
  await expect(conversation.getByText(text, { exact: true })).toBeVisible()
  await expect(conversation.locator('[data-portrait="deskmate"]')).toHaveCount(0)
})

async function openWorkspace(page: Page) {
  if (!anAccount) throw new Error('Demo account An is missing.')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/sign-in')
  await waitForApp(page)
  await page.getByLabel('Email').fill(anAccount.email)
  await page.getByLabel('Password').fill(anAccount.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Getting Started with Programming and Python' })).toBeVisible({ timeout: 60_000 })
  await waitForApp(page)
}

async function waitForApp(page: Page) {
  await page.waitForFunction(() => {
    const root = document.querySelector('#__nuxt') as (HTMLElement & { __vue_app__?: object }) | null
    return Boolean(root?.__vue_app__)
  })
}
