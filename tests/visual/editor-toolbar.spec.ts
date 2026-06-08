import { expect, test } from '@playwright/test'

test.describe('Editor toolbar visual smoke', () => {
  test('removes the top header and keeps save controls next to preview', async ({ page }, testInfo) => {
    await page.goto('/visual-tests/editor-toolbar')

    const toolbar = page.getByTestId('editor-toolbar-right')

    await expect(page.getByTestId('editor-navbar')).toHaveCount(0)
    await expect(toolbar).toBeVisible()

    await expect(toolbar.getByRole('button', { name: 'Preview' })).toBeVisible()
    await expect(toolbar.getByTestId('editor-save-controls')).toBeVisible()
    await expect(toolbar.getByText('Saved locally')).toBeVisible()
    await expect(toolbar.getByRole('button', { name: /Save to server|Save/ })).toBeVisible()
    await expect(toolbar.getByRole('link', { name: 'Projects' })).toBeVisible()

    await testInfo.attach('editor-toolbar-save-controls', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })
  })
})
