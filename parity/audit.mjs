import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const root = path.dirname(fileURLToPath(import.meta.url))
const output = path.join(root, 'screens')
fs.mkdirSync(output, { recursive: true })

const browser = await chromium.launch({ headless: true })
const report = { errors: [], failedResponses: [], checks: {} }

async function auditPage(viewport, name) {
  const context = await browser.newContext({
    viewport,
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  })
  const page = await context.newPage()
  page.on('console', (message) => {
    if (message.type() === 'error') report.errors.push(`${name}: ${message.text()}`)
  })
  page.on('pageerror', (error) => report.errors.push(`${name}: ${error.message}`))
  page.on('response', (response) => {
    if (response.status() >= 400) {
      report.failedResponses.push(`${name}: ${response.status()} ${response.url()}`)
    }
  })
  return { context, page }
}

{
  const { context, page } = await auditPage({ width: 1440, height: 900 }, 'desktop')
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(output, 'audit-home-drift.png') })

  report.checks.home = await page.evaluate(() => {
    const header = document.querySelector('.site-header')
    const cards = Array.from(document.querySelectorAll('.portfolio-card'))
    return {
      title: document.title,
      headerFont: header ? getComputedStyle(header.querySelector('a')).fontFamily : null,
      cards: cards.length,
      cardFrames: cards.map((card) => {
        const frame = card.querySelector('.portfolio-card__frame').getBoundingClientRect()
        const image = card.querySelector('img')
        return {
          aspect: frame.width / frame.height,
          naturalAspect: image.naturalWidth / image.naturalHeight,
          x: frame.x,
          y: frame.y,
          width: frame.width,
          height: frame.height,
        }
      }),
    }
  })

  await page.locator('[data-layout-mode="columns"]').click()
  await page.screenshot({ path: path.join(output, 'audit-home-columns.png') })
  report.checks.columns = await page.locator('.portfolio-grid').getAttribute('data-layout')

  await page.locator('[data-layout-mode="order"]').click()
  await page.screenshot({ path: path.join(output, 'audit-home-order.png') })
  report.checks.order = await page.locator('.portfolio-grid').getAttribute('data-layout')

  await page.locator('[data-layout-mode="drift"]').click()
  const frame = page.locator('.portfolio-card__frame').first()
  const before = await frame.boundingBox()
  const beforeAspect = before.width / before.height
  await frame.hover({ position: { x: before.width * 0.72, y: before.height * 0.56 } })
  await page.waitForTimeout(100)
  const after = await frame.boundingBox()
  report.checks.hover = {
    ambient: await page.locator('body').evaluate((body) => body.classList.contains('has-ambient-background')),
    backgroundVisible: await page.locator('.ambient-background.is-visible').count(),
    frameAspectBefore: beforeAspect,
    frameAspectAfter: after.width / after.height,
    titleOpacity: await page.locator('.portfolio-card__title').first().evaluate((element) => getComputedStyle(element).opacity),
  }
  await page.screenshot({ path: path.join(output, 'audit-home-hover.png') })

  await page.locator('.site-header__contact').click()
  report.checks.contactOpen = await page.locator('.contact-overlay').evaluate((element) => element.classList.contains('is-open'))
  await page.screenshot({ path: path.join(output, 'audit-contact-overlay.png') })
  await page.locator('.contact-overlay__close').click()
  report.checks.contactClosed = !(await page.locator('.contact-overlay').evaluate((element) => element.classList.contains('is-open')))

  const projectHref = await page.locator('.portfolio-card__link').first().getAttribute('href')
  await page.goto(`http://localhost:3000${projectHref}`, { waitUntil: 'networkidle' })
  report.checks.projectImages = await page.locator('.project-gallery__item img').count()
  await page.screenshot({ path: path.join(output, 'audit-project.png') })

  const adminResponse = await page.goto('http://localhost:3000/admin', { waitUntil: 'domcontentloaded' })
  report.checks.adminStatus = adminResponse?.status()
  report.checks.adminContent = (await page.locator('body').innerText()).length > 0
  await context.close()
}

{
  const { context, page } = await auditPage({ width: 390, height: 844 }, 'mobile')
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' })
  report.checks.mobile = await page.evaluate(() => ({
    bodyWidth: document.body.scrollWidth,
    viewportWidth: window.innerWidth,
    visibleTitles: Array.from(document.querySelectorAll('.portfolio-card__title')).filter(
      (title) => getComputedStyle(title).opacity !== '0',
    ).length,
    pillBottom: window.innerHeight - document.querySelector('.layout-control').getBoundingClientRect().bottom,
  }))
  await page.screenshot({ path: path.join(output, 'audit-home-mobile.png') })
  await context.close()
}

await browser.close()
console.log(JSON.stringify(report, null, 2))
