import { expect, test } from '@playwright/test'

test.describe('Build menu visual smoke', () => {
  test('expands categories and scrolls options into view', async ({ page }, testInfo) => {
    await page.goto('/visual-tests/build-panel')

    const buildPanel = page.getByText('Pick a tool or category').locator('..')
    await expect(buildPanel).toBeVisible()

    await testInfo.attach('build-menu-initial', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    const doorsTile = page.getByTestId('build-category-doors')
    await expect(doorsTile).toBeVisible()

    await doorsTile.click()
    await expect(page.getByTestId('expanded-build-category')).toContainText('Doors')
    await expect(page.getByRole('heading', { name: 'Doors' })).toBeInViewport()
    await expect(page.getByRole('button', { name: 'Hinged' })).toBeVisible()

    await testInfo.attach('build-menu-doors-expanded', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })

    const columnsTile = page.getByTestId('build-category-columns')
    await columnsTile.click()
    await expect(page.getByTestId('expanded-build-category')).toContainText('Columns')
    await expect(page.getByRole('heading', { name: 'Columns' })).toBeInViewport()

    await testInfo.attach('build-menu-columns-expanded', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })
  })
})
