import { expect, test } from '@playwright/test'

const layoutButtonName = (mode: 'columns' | 'order' | 'drift') =>
  `${mode === 'order' ? 'Row' : mode === 'columns' ? 'Columns' : 'Drift'} layout`

test.describe('Frontend', () => {
  test('homepage prioritizes only visible covers and emits responsive sources', async ({ page }) => {
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' })

    const cards = page.locator('.portfolio-card')
    expect(await cards.count()).toBeGreaterThanOrEqual(3)

    const covers = cards.locator('.portfolio-card__frame img:first-child')
    expect(await covers.count()).toBeGreaterThanOrEqual(3)
    await expect(covers.nth(0)).toHaveAttribute('loading', 'eager')
    await expect(covers.nth(1)).toHaveAttribute('loading', 'eager')
    await expect(covers.nth(2)).toHaveAttribute('loading', 'lazy')

    expect(await page.locator('img[loading="eager"]').count()).toBeLessThanOrEqual(2)
    await expect(covers.nth(0)).toHaveAttribute(
      'srcset',
      /\/(?:_next\/image\?url=|api\/media-image\?file=)/,
    )
    await expect
      .poll(() => covers.nth(0).evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)
  })

  test('homepage cover frames retain portrait and landscape source ratios', async ({ page }) => {
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' })

    const frames = page.locator('.portfolio-card__frame')
    for (const index of [0, 1]) {
      const frame = frames.nth(index)
      const image = frame.locator('img').first()
      await expect
        .poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0)
      const ratios = await frame.evaluate((node) => {
        const image = node.querySelector('img') as HTMLImageElement
        const rect = node.getBoundingClientRect()
        return {
          frame: rect.width / rect.height,
          source: image.naturalWidth / image.naturalHeight,
        }
      })
      expect(ratios.frame).toBeCloseTo(ratios.source, 2)
    }
  })

  test('homepage modes preserve each main thumbnail ratio', async ({ page }) => {
    await page.goto('http://localhost:3000', { waitUntil: 'domcontentloaded' })

    await expect(page).toHaveTitle(/Andy J\. Scott/)
    expect(await page.locator('.portfolio-card').count()).toBeGreaterThanOrEqual(3)

    const frame = page.locator('.portfolio-card__frame').first()
    const activeImageSource = () =>
      frame.locator('img').evaluateAll(
        (images) =>
          images.find((image) => Number.parseFloat(getComputedStyle(image).opacity) > 0.5)?.getAttribute('src') ??
          null,
      )
    const initialRatio = await frame.evaluate((node) => {
      const rect = node.getBoundingClientRect()
      return rect.width / rect.height
    })
    const mainImage = await activeImageSource()
    await frame.hover({ position: { x: 200, y: 250 } })
    const mainBackground = await page
      .locator('.ambient-background.is-visible img')
      .getAttribute('src')
    const frameBox = await frame.boundingBox()
    expect(frameBox).not.toBeNull()
    await page.mouse.move(
      frameBox!.x + frameBox!.width * 0.75,
      frameBox!.y + frameBox!.height * 0.75,
    )
    await expect.poll(activeImageSource).not.toBe(mainImage)
    await expect(page.locator('.ambient-background.is-visible img')).toHaveAttribute(
      'src',
      mainBackground!,
    )

    for (const mode of ['columns', 'order', 'drift'] as const) {
      const button = page.getByRole('button', { name: layoutButtonName(mode) })
      await button.hover()
      await page.waitForTimeout(1050)
      const before = await frame.boundingBox()
      await button.click()
      const immediate = await frame.boundingBox()
      await expect(page.locator('.portfolio-grid')).toHaveAttribute('data-layout', mode)
      expect(before).not.toBeNull()
      expect(immediate).not.toBeNull()
      expect(
        Math.hypot(immediate!.x - before!.x, immediate!.y - before!.y),
      ).toBeLessThan(1)
      await page.waitForTimeout(3065)
      const landedFrame = await frame.boundingBox()
      const restingTransform = await page.locator('.portfolio-card').first().evaluate(
        (node) => getComputedStyle(node).transform,
      )
      expect(restingTransform).not.toBe('none')
      if (mode === 'drift') {
        await page.waitForTimeout(120)
        const settledFrame = await frame.boundingBox()
        const compositorState = await page.locator('.portfolio-card').first().evaluate(
          (node) => getComputedStyle(node).willChange,
        )
        expect(settledFrame).toEqual(landedFrame)
        expect(compositorState).toBe('transform')
      }
      const ratio = await frame.evaluate((node) => {
        const rect = node.getBoundingClientRect()
        return rect.width / rect.height
      })
      expect(Math.abs(ratio - initialRatio)).toBeLessThan(0.01)

      const alignment = await frame.evaluate((node) => {
        const frameRect = node.getBoundingClientRect()
        const imageRect = node.querySelector('img')!.getBoundingClientRect()
        return {
          x: imageRect.x - frameRect.x,
          y: imageRect.y - frameRect.y,
          width: imageRect.width - frameRect.width,
          height: imageRect.height - frameRect.height,
        }
      })
      expect(Math.abs(alignment.x)).toBeLessThan(0.5)
      expect(Math.abs(alignment.y)).toBeLessThan(0.5)
      expect(Math.abs(alignment.width)).toBeLessThan(0.5)
      expect(Math.abs(alignment.height)).toBeLessThan(0.5)
    }
  })

  test('contact overlay opens and closes without navigation', async ({ page }) => {
    await page.goto('http://localhost:3000')
    await page.getByRole('link', { name: 'Contact' }).click()
    await expect(page.locator('.contact-overlay')).toHaveClass(/is-open/)
    await page.getByRole('button', { name: 'Close contact information' }).click()
    await expect(page.locator('.contact-overlay')).not.toHaveClass(/is-open/)
    await expect(page).toHaveURL('http://localhost:3000/')
  })

  test('rapid project hovers queue only the latest background', async ({ page }) => {
    await page.goto('http://localhost:3000')
    const frames = page.locator('.portfolio-card__frame')

    await frames.nth(0).hover({ position: { x: 2, y: 2 } })
    const firstBackground = await page
      .locator('.ambient-background.is-visible img')
      .getAttribute('src')
    expect(firstBackground).toBeTruthy()

    await frames.nth(1).hover({ position: { x: 2, y: 2 } })
    await frames.nth(2).hover({ position: { x: 2, y: 2 } })
    const latestCover = await frames.nth(2).locator('img').first().getAttribute('src')

    await page.waitForTimeout(1000)
    await expect(page.locator('.ambient-background.is-visible img')).toHaveAttribute(
      'src',
      firstBackground!,
    )

    await page.waitForTimeout(5200)
    await expect(page.locator('.ambient-background.is-visible img')).toHaveAttribute(
      'src',
      latestCover!,
    )
  })

  test('re-hovering the same project does not restart or shift its background', async ({ page }) => {
    await page.goto('http://localhost:3000')
    const frame = page.locator('.portfolio-card__frame').first()

    await frame.hover({ position: { x: 2, y: 2 } })
    const firstState = await page.locator('.ambient-background').evaluateAll((layers) =>
      layers.map((layer) => ({
        active: layer.classList.contains('is-visible'),
        src: layer.querySelector('img')?.getAttribute('src') ?? null,
      })),
    )

    await page.mouse.move(0, 0)
    await frame.hover({ position: { x: 2, y: 2 } })
    await page.waitForTimeout(100)

    const secondState = await page.locator('.ambient-background').evaluateAll((layers) =>
      layers.map((layer) => ({
        active: layer.classList.contains('is-visible'),
        src: layer.querySelector('img')?.getAttribute('src') ?? null,
      })),
    )

    expect(secondState).toEqual(firstState)
  })

  test('header links use the mockup stroke timing', async ({ page }) => {
    await page.goto('http://localhost:3000')
    const portfolio = page.getByRole('link', { name: 'Portfolio' })

    await portfolio.hover()
    await page.waitForTimeout(1020)
    expect(await portfolio.evaluate((node) => parseFloat(node.style.webkitTextStrokeWidth))).toBeCloseTo(0.9, 1)

    await page.mouse.move(700, 700)
    await page.waitForTimeout(1020)
    expect(await portfolio.evaluate((node) => parseFloat(node.style.webkitTextStrokeWidth))).toBeCloseTo(0, 1)
  })

  test('hover grows the complete photo frame from its final raster size', async ({ page }) => {
    await page.goto('http://localhost:3000')
    const shell = page.locator('.portfolio-card__frame-shell').first()
    const frame = page.locator('.portfolio-card__frame').first()
    const before = await shell.boundingBox()
    expect(before).not.toBeNull()

    await frame.hover({ position: { x: before!.width / 2, y: before!.height / 2 } })
    await page.waitForTimeout(1050)

    const after = await frame.boundingBox()
    expect(after).not.toBeNull()
    expect(after!.width / before!.width).toBeCloseTo(1.04, 2)
    expect(after!.height / before!.height).toBeCloseTo(1.04, 2)
    expect(after!.x + after!.width / 2).toBeCloseTo(before!.x + before!.width / 2, 1)
    expect(after!.y + after!.height / 2).toBeCloseTo(before!.y + before!.height / 2, 1)
    await expect(frame).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  })

  test('drift landing has no cleanup-frame movement or layer teardown', async ({ page }) => {
    for (const sourceMode of ['columns', 'order'] as const) {
      await page.goto('http://localhost:3000')
      await page.getByRole('button', { name: layoutButtonName(sourceMode) }).click()
      await page.waitForTimeout(3065)
      await page.getByRole('button', { name: layoutButtonName('drift') }).click()
      await page.waitForTimeout(3065)

      const landed = await page.locator('.portfolio-card').evaluateAll((cards) =>
        cards.map((card) => {
          const frame = card.querySelector('.portfolio-card__frame')!
          const rect = frame.getBoundingClientRect()
          return {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            transform: getComputedStyle(card).transform,
            willChange: getComputedStyle(card).willChange,
          }
        }),
      )

      await page.waitForTimeout(180)

      const settled = await page.locator('.portfolio-card').evaluateAll((cards) =>
        cards.map((card) => {
          const frame = card.querySelector('.portfolio-card__frame')!
          const rect = frame.getBoundingClientRect()
          return {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            transform: getComputedStyle(card).transform,
            willChange: getComputedStyle(card).willChange,
          }
        }),
      )

      settled.forEach((card, index) => {
        // Browsers may report the last composited frame as 0.99999 before
        // normalizing it to the identity matrix. Guard against perceptible
        // movement rather than failing on a hundredth of a CSS pixel.
        expect(card.x).toBeCloseTo(landed[index].x, 1)
        expect(card.y).toBeCloseTo(landed[index].y, 1)
        expect(card.width).toBeCloseTo(landed[index].width, 1)
        expect(card.height).toBeCloseTo(landed[index].height, 1)
        expect(card.willChange).toBe('transform')
      })
    }
  })

  test('interrupted layout transitions preserve the current visual position', async ({ page }) => {
    await page.goto('http://localhost:3000')

    for (const mode of ['columns', 'order', 'drift'] as const) {
      if (mode !== 'columns') await page.waitForTimeout(600)
      await page.evaluate((nextMode) => {
        const button = document.querySelector<HTMLButtonElement>(
          `[data-layout-mode="${nextMode}"]`,
        )!
        button.addEventListener(
          'click',
          () => {
            ;(window as typeof window & { __flipBefore?: unknown }).__flipBefore = Array.from(
              document.querySelectorAll('.portfolio-card__frame'),
            ).map((frame) => {
              const rect = frame.getBoundingClientRect()
              return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
            })
          },
          { capture: true, once: true },
        )
      }, mode)

      await page.getByRole('button', { name: layoutButtonName(mode) }).click()

      const before = await page.evaluate(
        () =>
          (window as typeof window & {
            __flipBefore: Array<{ x: number; y: number; width: number; height: number }>
          }).__flipBefore,
      )
      const immediate = await page.locator('.portfolio-card__frame').evaluateAll((frames) =>
        frames.map((frame) => {
          const rect = frame.getBoundingClientRect()
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
        }),
      )

      immediate.forEach((rect, index) => {
        expect(Math.hypot(rect.x - before[index].x, rect.y - before[index].y)).toBeLessThan(1)
        expect(Math.abs(rect.width - before[index].width)).toBeLessThan(1)
        expect(Math.abs(rect.height - before[index].height)).toBeLessThan(1)
      })
    }

    await page.waitForTimeout(3200)
    expect(
      await page.locator('.portfolio-card').evaluateAll((cards) =>
        cards.every((card) => getComputedStyle(card).willChange === 'transform'),
      ),
    ).toBe(true)
  })
})
