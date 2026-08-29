import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(__dirname, 'measurements')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })

async function measure(url, name) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)

  const result = await page.evaluate(() => {
    const body = document.body
    const header = document.querySelector('.site-header')
    const logo = document.querySelector('.site-header__logo')
    const nav = document.querySelector('.site-header__navigation')
    const control = document.querySelector('.site-header__control')
    const layoutControl = document.querySelector('.layout-control')
    const toggle = document.querySelector('.layout-toggle-group')
    const backgrounds = Array.from(
      document.querySelectorAll('.site-bg'),
    ).map((el) => getComputedStyle(el).opacity)
    const cards = Array.from(document.querySelectorAll('.thumbnail')).map(
      (card) => {
        const frame = card.querySelector('.thumb_image')
        const title = card.querySelector('.title')
        const tags = card.querySelector('.tags')
        const rect = card.getBoundingClientRect()
        const frameRect = frame?.getBoundingClientRect()
        return {
          rect: {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          },
          frameRect: frameRect
            ? {
                x: frameRect.x,
                y: frameRect.y,
                width: frameRect.width,
                height: frameRect.height,
              }
            : null,
          title: title
            ? {
                fontFamily: getComputedStyle(title).fontFamily,
                fontSize: getComputedStyle(title).fontSize,
                fontWeight: getComputedStyle(title).fontWeight,
                lineHeight: getComputedStyle(title).lineHeight,
                color: getComputedStyle(title).color,
                opacity: getComputedStyle(title).opacity,
              }
            : null,
          tagsOpacity: tags ? getComputedStyle(tags).opacity : null,
        }
      },
    )
    const galleryImages = Array.from(
      document.querySelectorAll('.project-gallery img'),
    ).map((img) => {
      const rect = img.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    })
    const galleryTitle = document.querySelector('.gallery-title h1')
    const gradient = document.querySelector('.background_gradient')
    const grid8 = document.querySelector('[grid-col="8"]')
    const grid4 = document.querySelector('[grid-col="4"]')

    const metric = (selector) => {
      const el = document.querySelector(selector)
      if (!el) return null
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      return {
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
        color: style.color,
        backgroundColor: style.backgroundColor,
        opacity: style.opacity,
      }
    }

    return {
      body: metric('body'),
      header: metric('.site-header'),
      logo: metric('.site-header__logo'),
      nav: metric('.site-header__navigation'),
      control: metric('.site-header__control'),
      layoutControl: metric('.layout-control'),
      toggle: metric('.layout-toggle-group'),
      backgrounds,
      cards,
      galleryImages,
      galleryTitle: metric('.gallery-title h1'),
      gradient: metric('.background_gradient'),
      grid8: metric('[grid-col="8"]'),
      grid4: metric('[grid-col="4"]'),
    }
  })

  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(result, null, 2))
  console.log(`measured ${name}`)
  await context.close()
}

await measure('http://127.0.0.1:4173/index.html', 'mockup-home')
await measure('http://127.0.0.1:3000/', 'real-home')
await measure('http://127.0.0.1:4173/gallery.html', 'mockup-project')
await measure('http://127.0.0.1:3000/projects/sample-major-league-soccer-2023', 'real-project')
await measure('http://127.0.0.1:4173/contact.html', 'mockup-contact')
await measure('http://127.0.0.1:3000/contact', 'real-contact')

await browser.close()
