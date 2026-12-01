import { expect, test, type Page } from '@playwright/test'
import { demoAccounts, lecturerAccount, productOwnerAccount } from '../server/auth/demo-accounts'
import { adminClient, resetDemoAccounts, studentNumberOf } from './reset-demo-accounts'

// A student's conversation as staff read it: one collapsed row on the review, a
// read-only page of its own, the way back, and the entry in the access log.

const an = demoAccounts[0]
const moduleName = 'Getting Started with Programming and Python'
const question = 'How do I print a greeting?'
const savedMaiMessage = 'I used to get stuck on that line too.'

test.beforeAll(async () => {
  await resetDemoAccounts()
})

test.afterAll(async () => {
  await resetDemoAccounts()
})

test('opens a conversation from the review, returns, and shows in the access log', async ({ page, browser, baseURL }) => {
  await signIn(page, an)
  await expect(page.getByRole('heading', { name: moduleName })).toBeVisible({ timeout: 60_000 })
  const turn = await page.request.post('/turn', { data: { event: 'message', text: question } })
  expect(turn.ok()).toBe(true)
  await turn.text()

  const studentNumber = await studentNumberOf(an.email)
  await seedFormerAssistantMessage(studentNumber)
  await page.reload()
  const studentConversation = page.getByRole('region', { name: 'Conversation' })
  await expect(studentConversation.getByText(savedMaiMessage, { exact: true })).toBeVisible()
  await expect(studentConversation.getByText('(former assistant)', { exact: true })).toBeVisible()
  await expect(studentConversation.locator('[data-portrait="deskmate"]')).toHaveCount(0)

  const lecturer = await (await browser.newContext({ baseURL })).newPage()
  await signIn(lecturer, lecturerAccount)
  await lecturer.goto(`/review/${studentNumber}`)
  await waitForApp(lecturer)

  const list = lecturer.getByTestId('review-conversations')
  const row = list.getByRole('link', { name: moduleName })
  await expect(row).toContainText('messages')
  await expect(list).not.toContainText(question)
  await row.click()

  await expect(lecturer).toHaveURL(new RegExp(`/review/${studentNumber}/conversations/getting_started$`))
  await expect(lecturer.getByRole('heading', { name: moduleName })).toBeVisible()
  const conversation = lecturer.getByTestId('review-conversation')
  await expect(conversation.locator('[data-author="student"]')).toContainText(question)
  await expect(conversation.locator('[data-author="teacher"]').first()).toContainText('Teacher')
  const formerAssistant = conversation.locator('[data-author="deskmate"]')
  await expect(formerAssistant).toContainText(savedMaiMessage)
  await expect(formerAssistant.getByText('(former assistant)', { exact: true })).toBeVisible()
  await expect(formerAssistant.locator('img')).toHaveCount(0)
  await expect(lecturer.getByRole('textbox')).toHaveCount(0)

  await lecturer.setViewportSize({ width: 390, height: 844 })
  await lecturer.getByRole('link', { name: 'Back to the review' }).click()
  await expect(lecturer).toHaveURL(new RegExp(`/review/${studentNumber}$`))
  await expect(lecturer.getByTestId('review-conversations')).toBeVisible()
  await lecturer.context().close()

  const administrator = await (await browser.newContext({ baseURL })).newPage()
  await signIn(administrator, productOwnerAccount)
  await administrator.goto('/admin/access-log')
  await expect(administrator.getByRole('cell', { name: `Opened conversation: ${moduleName}` }).first()).toBeVisible()
  await administrator.context().close()
})

async function seedFormerAssistantMessage(studentNumber: string) {
  const admin = adminClient()
  const student = await admin.from('students').select('id').eq('student_number', studentNumber).single()
  if (student.error) throw new Error(student.error.message)
  const conversation = await admin.from('conversations').select('id')
    .eq('student_id', student.data.id).eq('course_id', 'intro_python').eq('module_id', 'getting_started').single()
  if (conversation.error) throw new Error(conversation.error.message)
  const message = await admin.from('messages').select('exercise_id')
    .eq('conversation_id', conversation.data.id).eq('author', 'student').eq('text', question).single()
  if (message.error) throw new Error(message.error.message)
  const inserted = await admin.from('messages').insert({
    conversation_id: conversation.data.id,
    author: 'deskmate',
    approved_move: 'share_confusion',
    text: savedMaiMessage,
    exercise_id: message.data.exercise_id,
  })
  if (inserted.error) throw new Error(inserted.error.message)
}

async function signIn(page: Page, account: { email: string, password: string }) {
  await page.goto('/sign-in')
  await waitForApp(page)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).not.toHaveURL(/\/sign-in$/)
  await waitForApp(page)
}

async function waitForApp(page: Page) {
  await page.waitForFunction(() => {
    const root = document.querySelector('#__nuxt') as (HTMLElement & { __vue_app__?: object }) | null
    return Boolean(root?.__vue_app__)
  })
}
