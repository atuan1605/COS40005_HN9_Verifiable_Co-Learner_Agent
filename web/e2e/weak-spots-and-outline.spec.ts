import { expect, test, type Page } from '@playwright/test'
import { demoAccounts } from '../server/auth/demo-accounts'
import { resetDemoAccounts } from './reset-demo-accounts'

// The live workspace is the seam: the Weak spots layout and the Course outline
// page, at phone and desktop widths.

const anAccount = demoAccounts.find(account => account.displayName === 'An')
const widths = [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 900 }]

test.beforeAll(resetDemoAccounts)
test.afterAll(resetDemoAccounts)

for (const size of widths) {
  test(`opens the Weak spots layout from the switcher on ${size.name}`, async ({ page }) => {
    await signIn(page, size)
    await page.getByRole('navigation', { name: 'Workspace layout' }).getByRole('link', { name: 'Weak spots', exact: true }).click()

    await expect(page).toHaveURL(/[?&]layout=weak-spots(?:&|$)/)
    await expect(page.getByRole('heading', { name: 'Weak spots', level: 2 })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Working area', exact: true })).toBeHidden()
    await expectNoSidewaysScroll(page)

    await page.getByRole('navigation', { name: 'Workspace layout' }).getByRole('link', { name: 'Study', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Weak spots', level: 2 })).toHaveCount(0)
  })

  test(`lists every module on the Course outline on ${size.name}`, async ({ page }) => {
    await signIn(page, size)
    await page.getByRole('link', { name: 'Course outline', exact: true }).click()

    await expect(page).toHaveURL(/\/course-outline$/)
    await expect(page.getByRole('heading', { name: 'Course outline', level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: /^1\. Getting Started/, level: 3 })).toBeVisible()
    await expect(page.getByText(/\d+ quiz questions? · \d+ exercises?/).first()).toBeVisible()
    await expectNoSidewaysScroll(page)
  })
}

async function signIn(page: Page, size: { width: number, height: number }) {
  if (!anAccount) throw new Error('Demo account An is missing.')
  await page.setViewportSize({ width: size.width, height: size.height })
  await page.goto('/sign-in')
  await page.waitForFunction(() => Boolean((document.querySelector('#__nuxt') as (HTMLElement & { __vue_app__?: object }) | null)?.__vue_app__))
  await page.getByLabel('Email').fill(anAccount.email)
  await page.getByLabel('Password').fill(anAccount.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Workspace layout' })).toBeVisible({ timeout: 60_000 })
}

async function expectNoSidewaysScroll(page: Page) {
  const measured = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(measured.scrollWidth).toBe(measured.clientWidth)
}
