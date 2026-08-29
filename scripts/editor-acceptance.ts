/**
 * Acceptance test for the visual project editor (mockup workflow).
 * Run with dev server up:  npx tsx scripts/editor-acceptance.ts
 */
import { chromium, type Frame, type Page } from '@playwright/test'

const BASE = 'http://localhost:3000'
let failures = 0

function check(name: string, ok: boolean, detail = '') {
  const mark = ok ? 'PASS' : 'FAIL'
  if (!ok) failures += 1
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const DRAG_JS = `
(function () {
  var all = document.querySelectorAll("[data-placement-id]");
  var src = all[FROM];
  var dst = all[TO];
  if (!src || !dst) return;
  var s = src.getBoundingClientRect();
  var d = dst.getBoundingClientRect();
  var sx = s.left + s.width / 2;
  var sy = s.top + Math.min(100, s.height / 2);
  var dx = d.left + d.width / 2;
  var dy = d.top + Math.min(100, d.height / 2);
  var fire = function (type, x, y) {
    window.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true,
      pointerId: 7, button: 0, clientX: x, clientY: y,
    }));
  };
  src.dispatchEvent(new PointerEvent("pointerdown", {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 7, button: 0, clientX: sx, clientY: sy,
  }));
  for (var i = 1; i <= 12; i++) {
    fire("pointermove", sx + ((dx - sx) * i) / 12, sy + ((dy - sy) * i) / 12);
  }
  fire("pointerup", dx, dy);
})();
`

async function placementIds(frame: Frame): Promise<string[]> {
  return frame.$$eval('[data-placement-id]', (elements) =>
    elements.map((element) => element.getAttribute('data-placement-id')),
  )
}

async function main() {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1720, height: 1000 } })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('dialog', (dialog) => void dialog.accept())
  page.on('request', (req) => {
    if (req.method() === 'PATCH' && req.url().includes('/api/projects/')) {
      console.log('DIAG PATCH body:', req.postData()?.slice(0, 1200))
    }
  })
  page.on('response', async (res) => {
    if (res.request().method() === 'PATCH' && res.url().includes('/api/projects/')) {
      const body = await res.text().catch(() => '')
      console.log('DIAG PATCH response', res.status(), body.slice(0, 900))
    }
  })

  // ---- login -----------------------------------------------------------------
  await page.goto(`${BASE}/admin/login`)
  await page.fill('#field-email', process.env.SMOKE_EMAIL ?? 'dev@payloadcms.com')
  await page.fill('#field-password', process.env.SMOKE_PASSWORD ?? 'test')
  await page.click('button[type="submit"]')
  await page.waitForURL('**/admin', { timeout: 20_000 })

  // ---- 1. list view titles link to the editor --------------------------------
  await page.goto(`${BASE}/admin/collections/projects`)
  await page.waitForSelector('table tbody tr', { timeout: 20_000 })
  const firstRowLink = page.locator('tbody tr').first().locator('a').first()
  const href = await firstRowLink.getAttribute('href')
  check(
    'list title links to visual editor',
    Boolean(href && href.includes('/admin/visual/projects/')),
    href ?? 'no href',
  )

  // ---- 2. record view = compact settings (no gallery wall) --------------------
  await page.goto(`${BASE}/admin/collections/projects/1`)
  await page.waitForSelector('.ved-settings', { timeout: 20_000 })
  const wallSelectors = await page
    .locator('.array-field__row, [class*="array-field"], input[name^="gallery.0.image"]')
    .count()
  check('record view has NO expanded gallery field wall', wallSelectors === 0, `${wallSelectors} array artifacts`)

  // ---- editor opens directly from the list link ----------------------------------
  await page.goto(`${BASE}/admin/collections/projects`)
  await page.waitForSelector('table tbody tr', { timeout: 20_000 })
  await firstRowLink.click()
  await page.waitForURL('**/admin/visual/projects/**', { timeout: 15_000 })
  check('opening a project lands in the visual editor', page.url().includes('/admin/visual/projects/'))
  await page.waitForSelector('.ved-shell', { timeout: 30_000 })
  await page
    .waitForFunction(
      () => {
        const frame = document.querySelector('.ved-preview__frame') as HTMLIFrameElement | null
        const win = frame?.contentWindow as (Window & { __vedGestures?: string }) | null
        return win?.__vedGestures === 'attached'
      },
      { timeout: 60_000 },
    )
    .catch(() => {})
  await page.waitForTimeout(800)

  // ---- 3. rail shows thumbnails with numbers + pair/single --------------------
  const railItems = await page.locator('.ved-item').count()
  const railThumbs = await page.locator('.ved-item__thumb img').count()
  const railStates = await page.locator('.ved-item__state').allTextContents()
  check('sequence rail renders every image as a thumbnail', railItems > 0 && railThumbs === railItems, `${railThumbs}/${railItems}`)
  check('rail shows single/paired state', railStates.every((s) => s === 'Pair' || s === 'Single'), railStates.join(','))

  // ---- 4. click first photograph: selection, not zoom --------------------------
  const previewFrame = page.frames().find((f) => f !== page.mainFrame())
  if (!previewFrame) throw new Error('preview iframe not found')

  const beforeIds = await placementIds(previewFrame)
  await previewFrame.locator('[data-placement-id]').first().click()
  await page.waitForTimeout(600)

  const lightboxCount = await previewFrame.locator('.gallery-lightbox').count()
  check('clicking an image does NOT open zoom/lightbox', lightboxCount === 0)

  const selectedAttr = await previewFrame.locator('[data-placement-selected="true"]').count()
  check('clicked image is marked selected in the page', selectedAttr === 1)

  const railSelected = await page.locator('.ved-item.is-selected').count()
  check('selection is mirrored in the sequence rail', railSelected === 1)

  const counterText = await page.locator('.ved-insp__counter span').first().textContent()
  check('inspector shows selected-image controls', Boolean(counterText?.includes('IMAGE')), counterText ?? '')

  // ---- 5. drag image 3 onto image 2 → swap --------------------------------------
  await previewFrame.evaluate(DRAG_JS.replace('FROM', '2').replace('TO', '1'))
  await page.waitForTimeout(900)
  const afterSwap = await placementIds(previewFrame)
  const parentLog2 = await page.evaluate(() => (window as unknown as { __vedLog?: string[] }).__vedLog ?? [])
  console.log('DIAG parent log:', JSON.stringify(parentLog2.slice(-6)))
  const commitLog = await page.evaluate(() => (window as unknown as { __vedCommit?: string[] }).__vedCommit ?? [])
  console.log('DIAG commits:', JSON.stringify(commitLog.slice(-4)))
  const listenerCount = await previewFrame.evaluate(() => (window as unknown as { __vedListeners?: number }).__vedListeners ?? 0)
  console.log('DIAG gesture listeners:', listenerCount)
  const readyState = await page.evaluate(() => ({ r: (window as unknown as { __vedReady?: string }).__vedReady, loads: (window as unknown as { __vedLoads?: number }).__vedLoads ?? 0 }))
  console.log('DIAG ready/loads:', JSON.stringify(readyState))
  const intentLog = await previewFrame
    .evaluate(() => (window as unknown as { __vedIntentLog?: string[] }).__vedIntentLog ?? [])
    .catch((): string[] => [])
  console.log('DIAG intent trace:', JSON.stringify(intentLog.slice(-4)))
  const swapped = JSON.stringify(afterSwap) !== JSON.stringify(beforeIds)
  check(
    'dragging image 3 onto image 2 swaps them',
    swapped,
    `${beforeIds.slice(0, 4).join(',')} → ${afterSwap.slice(0, 4).join(',')}`,
  )

  // ---- 6. undo restores ----------------------------------------------------------
  await page.locator('.ved-iconbtn[title*="Undo"]').click()
  await page.waitForTimeout(400)
  let afterUndo = await placementIds(previewFrame)
  for (let i = 0; i < 20 && JSON.stringify(afterUndo.slice(0, 4)) !== JSON.stringify(beforeIds.slice(0, 4)); i += 1) {
    await page.waitForTimeout(250)
    afterUndo = await placementIds(previewFrame)
  }
  check('undo restores the previous sequence', JSON.stringify(afterUndo.slice(0, 4)) === JSON.stringify(beforeIds.slice(0, 4)))

  // ---- 7. resize handle on selected image -----------------------------------------
  await previewFrame.locator('[data-placement-id]').first().click()
  await page.waitForTimeout(400)
  const resizeVisible = await previewFrame.locator('.vedp-resize').isVisible()
  check('corner resize handle appears on the selected image', resizeVisible)

  // ---- 8. scale slider updates immediately ------------------------------------------
  const slider = page.locator('.ved-slider input[type="range"]')
  const beforeScale = Number(await slider.inputValue())
  let targetScale = Math.round(Math.max(0.3, beforeScale - 0.25) * 100) / 100
  if (targetScale === beforeScale) targetScale = 0.8
  await slider.evaluate(
    (el, v) => {
      const input = el as HTMLInputElement
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, v)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    },
    String(targetScale),
  )
  await page.waitForTimeout(400)
  let sliderAfter = Number(await slider.inputValue())
  for (let i = 0; i < 20 && sliderAfter === beforeScale; i += 1) {
    await page.waitForTimeout(250)
    sliderAfter = Number(await slider.inputValue())
  }
  check('scale slider resizes the image', sliderAfter !== beforeScale, `slider ${beforeScale}→${sliderAfter}`)

  // ---- 9. alt text edited from the inspector ------------------------------------------
  const altInput = page.locator('.ved-input input').first()
  await altInput.fill('Acceptance test alt override')
  await page.locator('.ved-toolbar__group button', { hasText: 'Save Draft' }).click()
  await page
    .waitForFunction(
      () =>
        ['✓ Saved', 'Save failed'].includes(
          document.querySelector('.ved-savestate')?.textContent?.trim() ?? '',
        ),
      { timeout: 20_000 },
    )
    .catch(() => {})
  const savedState = await page.locator('.ved-savestate').textContent()
  await page.waitForTimeout(1200)
  const saveErrorText = await page.locator('.ved-error').textContent().catch((): null => null)
  console.log('DIAG save error text:', saveErrorText)
  check('alt override saves from the inspector', savedState?.includes('Saved') ?? false, savedState ?? saveErrorText ?? '')

  // ---- 10. exit → compact settings, no gallery wall ------------------------------------
  await page.locator('.ved-toolbar__group a', { hasText: 'Exit' }).click()
  await page.waitForURL('**settings=1**', { timeout: 15_000 })
  await page.waitForSelector('.ved-card', { timeout: 20_000 }).catch(() => {})
  const wallSelectorsAfter = await page
    .locator('.array-field__row, [class*="array-field"], input[name^="gallery.0.image"]')
    .count()
  check('settings screen has NO expanded gallery field wall', wallSelectorsAfter === 0, `${wallSelectorsAfter} array artifacts`)
  const settingsCards = await page.locator('.ved-card h2').allTextContents()
  check(
    'settings screen shows compact metadata groups',
    settingsCards.some((t) => t.includes('Project')) &&
      settingsCards.some((t) => t.includes('Publishing')) &&
      settingsCards.some((t) => t.includes('Cover')),
    settingsCards.join(' | '),
  )

  console.log(`\npage errors: ${errors.length > 0 ? errors.slice(0, 4).join(' | ') : 'none'}`)
  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)

  await browser.close()
  process.exit(failures === 0 ? 0 : 1)
}

void main().catch((error) => {
  console.error(error)
  process.exit(1)
})
