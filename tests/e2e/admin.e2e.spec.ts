import { test, expect, Page } from '@playwright/test'

import { login } from '../helpers/login'
import { testUser } from '../helpers/test-user'

test.describe('Admin Panel', () => {
  let page: Page
  let fixtureProjectId: string | number | undefined
  let fixtureCategoryId: string | number | undefined
  const createdProjectIds: Array<string | number> = []
  const createdCategoryIds: Array<string | number> = []
  const fixtureProjectTitle = 'Admin acceptance project'
  const fixtureCategoryName = 'Admin acceptance category'
  const fixtureSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const fixtureProjectSlug = 'admin-acceptance-project-e2e'
  const fixtureCategorySlug = 'admin-acceptance-category-e2e'
  const createdProjectTitle = `Admin created project ${fixtureSuffix}`
  const createdCategoryName = `Admin created category ${fixtureSuffix}`

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(120_000)
    const context = await browser.newContext()
    page = await context.newPage()

    await login({ page, user: testUser })

    const findFixture = async (collection: 'projects' | 'categories', slug: string) => {
      const url = new URL(`http://localhost:3000/api/${collection}`)
      url.searchParams.set('where[slug][equals]', slug)
      url.searchParams.set('limit', '1')
      const response = await page.request.get(url.toString())
      expect(response.ok()).toBe(true)
      const body = (await response.json()) as { docs?: Array<{ id: string | number }> }
      return body.docs?.[0]?.id
    }

    fixtureProjectId = await findFixture('projects', fixtureProjectSlug)
    fixtureCategoryId = await findFixture('categories', fixtureCategorySlug)
    if (fixtureProjectId === undefined || fixtureCategoryId === undefined) {
      throw new Error('E2E fixtures are missing; restart the Playwright web server to bootstrap them')
    }
  })

  test.afterAll(async ({}, testInfo) => {
    testInfo.setTimeout(120_000)
    for (const id of createdProjectIds) {
      await page.request.delete(`http://localhost:3000/api/projects/${encodeURIComponent(id)}`)
    }
    for (const id of createdCategoryIds) {
      await page.request.delete(`http://localhost:3000/api/categories/${encodeURIComponent(id)}`)
    }
  })

  test('can navigate to dashboard', async () => {
    await page.goto('http://localhost:3000/admin')
    await expect(page).toHaveURL('http://localhost:3000/admin')
    const dashboardArtifact = page.getByRole('heading', { name: 'Content', exact: true })
    await expect(dashboardArtifact).toBeVisible()
  })

  test('can navigate to list view', async () => {
    await page.goto('http://localhost:3000/admin/collections/projects')
    await expect(page).toHaveURL('http://localhost:3000/admin/collections/projects')
    const listViewArtifact = page.getByRole('heading', { name: 'Projects', exact: true })
    await expect(listViewArtifact).toBeVisible()
  })

  test('can navigate to edit view', async () => {
    await page.goto(`http://localhost:3000/admin/collections/categories/${fixtureCategoryId}`)
    await expect(page).toHaveURL(
      new RegExp(`/admin/collections/categories/${fixtureCategoryId}$`),
    )
    const editViewArtifact = page.getByRole('textbox', { name: 'Title', exact: true })
    await expect(editViewArtifact).toHaveValue(fixtureCategoryName)
  })

  test('opens homepage and projects index editors directly', async () => {
    await page.goto('http://localhost:3000/admin/visual/homepage')
    await expect(page.locator('.ved-toolbar__title')).toHaveText('Homepage')
    await expect(page.getByRole('group', { name: 'Preview device' })).toBeVisible()

    await page.goto('http://localhost:3000/admin/visual/projects-index')
    await expect(page.locator('.ved-toolbar__title')).toHaveText('Projects index')
    await expect(page.getByRole('group', { name: 'Preview device' })).toBeVisible()
  })

  test('design hub links directly to page layout editors', async () => {
    await page.goto('http://localhost:3000/admin/design')
    await expect(page.getByRole('heading', { name: 'Design' })).toBeVisible()
    await expect(page.locator('a[href="/admin/globals/homepage-layout"]')).toHaveCount(0)
    await expect(page.locator('a[href="/admin/globals/projects-index-layout"]')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Edit homepage' })).toHaveAttribute(
      'href',
      '/admin/visual/homepage',
    )
    await expect(page.getByRole('link', { name: 'Edit projects index' })).toHaveAttribute(
      'href',
      '/admin/visual/projects-index',
    )
    await expect(page.getByRole('link', { name: 'Manage categories →' })).toHaveAttribute(
      'href',
      '/admin/collections/categories',
    )
  })

  test('moves from a project list row into the visual editor and details', async () => {
    await page.goto('http://localhost:3000/admin/collections/projects')
    await expect(page).toHaveURL(/\/admin\/collections\/projects\?/)
    const projectLink = page.locator('a.ved-open-link', { hasText: fixtureProjectTitle }).first()
    await expect(projectLink).toHaveAttribute(
      'href',
      `/admin/visual/projects/${fixtureProjectId}`,
    )

    await projectLink.click()
    await expect(page).toHaveURL(new RegExp(`/admin/visual/projects/${fixtureProjectId}$`))
    await expect(page.locator('.ved-toolbar__title')).toHaveText(fixtureProjectTitle)

    await page
      .getByRole('group', { name: 'Project editor mode' })
      .getByRole('button', { name: 'Details' })
      .click()
    await expect(page).toHaveURL(
      new RegExp('/admin/visual/projects/' + fixtureProjectId + '\\?mode=details$'),
    )
    await expect(page.locator('.ved-settings')).toBeVisible()
    await expect(page.locator('.ved-settings input').first()).toHaveValue(fixtureProjectTitle)

    await page
      .getByRole('group', { name: 'Project editor mode' })
      .getByRole('button', { name: 'Gallery' })
      .click()
    await expect(page).toHaveURL(new RegExp(`/admin/visual/projects/${fixtureProjectId}$`))
    await expect(page.locator('.ved-toolbar__title')).toHaveText(fixtureProjectTitle)
  })

  test('moves from a category list row into the layout editor and details', async () => {
    await page.goto('http://localhost:3000/admin/collections/categories')
    await expect(page).toHaveURL(/\/admin\/collections\/categories\?/)
    const categoryLink = page.locator('a.ved-open-link', { hasText: fixtureCategoryName }).first()
    await expect(categoryLink).toHaveAttribute(
      'href',
      `/admin/collections/categories/${fixtureCategoryId}`,
    )

    await categoryLink.click()
    await expect(page).toHaveURL(new RegExp(`/admin/collections/categories/${fixtureCategoryId}$`))
    await expect(page.locator('.ved-settings')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      fixtureCategoryName,
    )

    const layoutLink = page
      .getByRole('navigation', { name: 'Category editor' })
      .getByRole('link', { name: 'Layout' })
    await expect(layoutLink).toHaveAttribute(
      'href',
      `/admin/visual/category/${fixtureCategoryId}`,
    )
    await layoutLink.click()
    await expect(page).toHaveURL(new RegExp(`/admin/visual/category/${fixtureCategoryId}$`))
    await expect(page.locator('.ved-toolbar__title')).toHaveText('Category layout')
  })

  test('project creation opens an editor instead of a dead-end message', async () => {
    await page.goto('http://localhost:3000/admin/collections/projects/create')
    await expect(page.getByText('Open a project from the list.')).toHaveCount(0)
    const inputs = page.locator('.ved-settings input')
    await expect(inputs.first()).toBeVisible()
    await inputs.nth(0).fill(createdProjectTitle)
    await expect(inputs.nth(1)).toHaveValue(`admin-created-project-${fixtureSuffix}`)
    await page.getByRole('button', { name: 'Create project', exact: true }).click()
    await page.waitForURL(/\/admin\/visual\/projects\/[^?]+\?mode=details$/)
    const id = page.url().match(/\/admin\/visual\/projects\/([^?]+)/)?.[1]
    if (!id) throw new Error('Created project URL did not include an ID')
    createdProjectIds.push(decodeURIComponent(id))
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      createdProjectTitle,
      { timeout: 15_000 },
    )
  })

  test('category creation opens an editor instead of a dead-end message', async () => {
    await page.goto('http://localhost:3000/admin/collections/categories/create')
    await expect(page.getByText('Open a category from the list.')).toHaveCount(0)
    const inputs = page.locator('.ved-settings input')
    await expect(inputs.first()).toBeVisible()
    await inputs.nth(0).fill(createdCategoryName)
    await expect(inputs.nth(1)).toHaveValue(`admin-created-category-${fixtureSuffix}`)
    await page.getByRole('button', { name: 'Create category', exact: true }).click()
    await page.waitForURL(/\/admin\/collections\/categories\/[^?]+$/)
    const id = page.url().match(/\/admin\/collections\/categories\/([^?]+)/)?.[1]
    if (!id) throw new Error('Created category URL did not include an ID')
    createdCategoryIds.push(decodeURIComponent(id))
    await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(
      createdCategoryName,
      { timeout: 15_000 },
    )
  })
})
