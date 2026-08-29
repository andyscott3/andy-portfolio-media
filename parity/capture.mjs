import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(__dirname, 'screens')

const MOCKUP = 'http://127.0.0.1:4173'
const REAL = 'http://localhost:3000'

const cases = [
  {
    name: 'desktop-1440-home-drift',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'drift' },
    real: { url: `${REAL}/`, mode: 'drift' },
  },
  {
    name: 'desktop-1440-home-columns',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'columns' },
    real: { url: `${REAL}/`, mode: 'columns' },
  },
  {
    name: 'desktop-1440-home-order',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'order' },
    real: { url: `${REAL}/`, mode: 'order' },
  },
  {
    name: 'desktop-1440-home-hover-first',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/index.html`, hover: '.thumbnail' },
    real: { url: `${REAL}/`, hover: '.portfolio-card' },
  },
  {
    name: 'desktop-1440-home-hover-second',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/index.html`, hoverIndex: 1 },
    real: { url: `${REAL}/`, hoverIndex: 1, cardSelector: '.portfolio-card' },
  },
  {
    name: 'desktop-1440-contact-overlay',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/index.html`, contact: true },
    real: { url: `${REAL}/`, contact: true, contactSelector: '.site-header__contact' },
  },
  {
    name: 'desktop-1440-project-gallery',
    viewport: { width: 1440, height: 900 },
    mockup: { url: `${MOCKUP}/gallery.html` },
    real: { url: `${REAL}/projects/major-league-soccer-2023` },
  },
  {
    name: 'desktop-1280-home-drift',
    viewport: { width: 1280, height: 800 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'drift' },
    real: { url: `${REAL}/`, mode: 'drift' },
  },
  {
    name: 'desktop-1280-home-columns',
    viewport: { width: 1280, height: 800 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'columns' },
    real: { url: `${REAL}/`, mode: 'columns' },
  },
  {
    name: 'desktop-1280-home-order',
    viewport: { width: 1280, height: 800 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'order' },
    real: { url: `${REAL}/`, mode: 'order' },
  },
  {
    name: 'desktop-1280-project-gallery',
    viewport: { width: 1280, height: 800 },
    mockup: { url: `${MOCKUP}/gallery.html` },
    real: { url: `${REAL}/projects/matt-byrd` },
  },
  {
    name: 'phone-390-home',
    viewport: { width: 390, height: 844 },
    mockup: { url: `${MOCKUP}/index.html`, mode: 'drift' },
    real: { url: `${REAL}/`, mode: 'drift' },
  },
  {
    name: 'phone-390-project',
    viewport: { width: 390, height: 844 },
    mockup: { url: `${MOCKUP}/gallery.html` },
    real: { url: `${REAL}/projects/brand-portraits` },
  },
]

async function prepare(page, spec) {
  await page.goto(spec.url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  if (spec.mode) {
    await page
      .locator(`[data-layout-mode="${spec.mode}"]`)
      .first()
      .click({ force: true })
    await page.waitForTimeout(400)
  }
  if (spec.hover) {
    await page.locator(spec.hover).first().hover({ force: true })
    await page.waitForTimeout(1200)
  }
  if (spec.hoverIndex !== undefined) {
    const cards = page.locator(spec.cardSelector || '.thumbnail')
    await cards.nth(spec.hoverIndex).hover({ force: true })
    await page.waitForTimeout(1200)
  }
  if (spec.contact) {
    await page.locator(spec.contactSelector || '.site-header__control').first().click({ force: true })
    await page.waitForTimeout(900)
  }
}

fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })

for (const testCase of cases) {
  for (const side of ['mockup', 'real']) {
    const spec = testCase[side]
    const context = await browser.newContext({
      viewport: testCase.viewport,
      reducedMotion: 'reduce',
      deviceScaleFactor: 1,
    })
    const page = await context.newPage()
    await prepare(page, spec)
    const file = path.join(OUT, `${testCase.name}-${side}.png`)
    await page.screenshot({ path: file })
    await context.close()
    console.log(`captured ${file}`)
  }
}

await browser.close()
