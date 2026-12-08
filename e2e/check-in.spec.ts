import { test, expect } from '@playwright/test'
import { signIn, freshEmail, scribble, FIXTURES } from './helpers'
import { pdfPageTexts } from '../src/lib/report-pdf/pdf-text'

/// The whole check-in, as an agent does it on a phone: create the deal, capture one
/// room, write its inventory, review, confirm a second room has nothing to record, send
/// for signature, both parties sign, share the report. Then the two things the product promises on top: a report link works
/// without a session and dies on revoke, and another agent cannot see any of it.
test('check-in from capture to countersigned report', async ({ page, browser }) => {
  await signIn(page, freshEmail('agent'))

  // Create the deal.
  await page.getByRole('link', { name: 'New check-in' }).first().click()
  await page.getByRole('textbox', { name: 'Address (required)' }).fill('2 Marina Boulevard')
  await page.getByLabel('Unit').fill('#28-05')
  await page.getByLabel('Postal code').fill('018987')
  await page.getByLabel('Fully furnished', { exact: true }).check()
  await page.getByLabel('Landlord (required)').fill('Tan Wei Ming')
  await page.getByLabel('Tenant (required)').fill('Priya Raman')
  await page.getByLabel('Deposit (SGD)').fill('13600')
  await page.getByRole('button', { name: 'Create and start capturing' }).click()
  await expect(page).toHaveURL(/\/inspections\/c[a-z0-9]{20,}$/)
  await expect(page.getByRole('heading', { name: 'Check-in', exact: true })).toBeVisible()
  const inspectionUrl = page.url()

  // Capture the kitchen: a label photo and a wall, through the offline
  // queue and a signed upload URL, exactly as the phone does it. The photo is on
  // screen from the phone's own copy before the upload has finished, and its note is
  // typed against it afterwards.
  await page.getByRole('button', { name: 'Kitchen' }).click()
  await page.getByRole('link', { name: 'Start with Kitchen' }).click()
  await expect(page).toHaveURL(/\/rooms\/c[a-z0-9]{20,}\/capture$/)
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FIXTURES.photo)
  await page.getByRole('button', { name: /^Photo 1/ }).click()
  await page.getByRole('textbox', { name: 'Note' }).fill('Fridge rating plate')
  await page.getByRole('button', { name: 'Save note' }).click()
  await expect(page.getByRole('button', { name: 'Photo 1: Fridge rating plate' })).toBeVisible()

  // Circle the damage. The ring is stored as geometry over an untouched original, so
  // the assertion that matters is not that it saved but that it lands on the same part
  // of the picture later, at a different size, in the landlord's report.
  await page.getByRole('button', { name: /^Photo 1/ }).click()
  await page.getByRole('button', { name: 'Mark up' }).click()
  // The <img> fills the media area and the picture is letterboxed inside it, exactly as
  // the overlay is, so the drag has to target the picture rather than the element box.
  const shotBox = (await page.locator('dialog img').boundingBox())!
  const scale = Math.min(shotBox.width / 640, shotBox.height / 480)
  const picture = {
    w: 640 * scale,
    h: 480 * scale,
    x: shotBox.x + (shotBox.width - 640 * scale) / 2,
    y: shotBox.y + (shotBox.height - 480 * scale) / 2,
  }
  await page.mouse.move(picture.x + picture.w * 0.25, picture.y + picture.h * 0.25)
  await page.mouse.down()
  await page.mouse.move(picture.x + picture.w * 0.6, picture.y + picture.h * 0.6, { steps: 10 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Save marks' }).click()
  await expect(page.getByRole('button', { name: /^Photo 1.*marked/ })).toBeVisible()

  // A second, portrait photo. It is the taller item in the review strip's grid row,
  // which is what makes a stretched overlay observable there.
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FIXTURES.portrait)
  await expect(page.getByRole('button', { name: /^Photo 2/ })).toBeVisible()

  // Done waits for the room's uploads, then opens the room's inventory, which the
  // inspector writes against the evidence, starting from the standard kitchen rows.
  await page.getByRole('button', { name: 'Review room' }).click()
  await expect(page).toHaveURL(/\/rooms\/c[a-z0-9]{20,}$/)
  await expect(page.getByText('11 items', { exact: true })).toBeVisible()
  await expect(page.locator('[data-item-row] > button', { hasText: 'Walls' })).toBeVisible()
  await expect(page.locator('[data-item-row] > button', { hasText: 'Cooker hood' })).toBeVisible()

  // The evidence strip becomes a two-column grid from sm up, where a row is as tall as
  // its tallest item. That is the one surface where the overlay can stretch away from
  // its photograph, and the phone viewport this suite runs at never reaches it.
  await page.setViewportSize({ width: 1100, height: 900 })
  const strip = page.locator('svg[data-marks="1"]')
  await expect(strip).toBeVisible()
  const stripPhoto = (await page.locator('div:has(> svg[data-marks="1"]) > img').boundingBox())!
  const stripRing = (await strip.locator('path').first().boundingBox())!
  expect((stripRing.x + stripRing.width / 2 - stripPhoto.x) / stripPhoto.width).toBeCloseTo(0.425, 2)
  expect((stripRing.y + stripRing.height / 2 - stripPhoto.y) / stripPhoto.height).toBeCloseTo(
    0.425,
    2,
  )
  await page.setViewportSize({ width: 412, height: 915 })

  // Two items, typed by hand. Each new line arrives as "New item" at the bottom and is
  // renamed in place.
  await page.getByRole('button', { name: '+ Add an item' }).click()
  await expect(page.locator('[data-item-row] > button', { hasText: 'New item' })).toBeVisible()
  const fridge = page.getByRole('textbox', { name: 'Item name' })
  await expect(fridge).toHaveValue('')
  await fridge.fill('Refrigerator')
  await fridge.blur()
  await expect(page.locator('[data-item-row] > button', { hasText: 'Refrigerator' })).toBeVisible()
  const serial = page.getByPlaceholder('Make / model / serial').last()
  await serial.fill('SAMSUNG RF48A4000S9/SS SERIAL 0KM74BDT200341N')
  await serial.blur()
  await expect(
    page.locator('[data-item-row] > button', { hasText: 'SAMSUNG RF48A4000S9/SS SERIAL 0KM74BDT200341N' }),
  ).toBeVisible()
  // Which photo shows the fridge, so the report can point at it from the line.
  const fridgePhoto = page.getByRole('button', { name: 'Photo 1', exact: true })
  await fridgePhoto.click()
  await expect(fridgePhoto).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '+ Add an item' }).click()
  await expect(page.locator('[data-item-row] > button', { hasText: 'New item' })).toBeVisible()
  const worktop = page.getByRole('textbox', { name: 'Item name' })
  await expect(worktop).toHaveValue('')
  await worktop.fill('Quartz worktop')
  await worktop.blur()
  await expect(page.locator('[data-item-row] > button', { hasText: 'Quartz worktop' })).toBeVisible()
  await expect(page.getByText('13 items', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Mark room reviewed' }).click()
  await expect(page).toHaveURL(inspectionUrl)
  await expect(page.getByText('Reviewed', { exact: true })).toBeVisible()

  // A balcony with nothing in it worth recording. Its standard rows go like any line,
  // and an empty room is reviewed only once the inspector says so in so many words.
  await page.getByRole('button', { name: 'Balcony' }).click()
  await page.getByRole('link', { name: 'Start with Balcony' }).click()
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FIXTURES.photo)
  await expect(page.getByRole('button', { name: /^Photo 1/ })).toBeVisible()
  await page.getByRole('button', { name: 'Review room' }).click()
  await expect(page).toHaveURL(/\/rooms\/c[a-z0-9]{20,}$/)
  // Each line opens to be edited, and Remove is inside it.
  const lines = page.locator('[data-item-row] > button[aria-expanded]')
  await expect(lines).toHaveCount(5)
  for (let left = 4; left >= 0; left--) {
    await lines.first().click()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await page.getByRole('button', { name: /^Remove / }).click()
    await expect(lines).toHaveCount(left)
  }
  await expect(
    page.getByText('Add an item, or confirm there is nothing to record in this room.'),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark room reviewed' })).toBeDisabled()
  await page.getByRole('button', { name: 'Nothing to record' }).click()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page).toHaveURL(inspectionUrl)
  await expect(page.getByText('Reviewed', { exact: true })).toHaveCount(2)

  // Freeze the report and collect both signatures.
  await page.getByRole('button', { name: 'Send for signature' }).click()
  await expect(page.getByText('Send this report for signatures?')).toBeVisible()
  await page.getByRole('button', { name: 'Send for signature' }).click()
  await expect(page.getByText('Awaiting signatures')).toBeVisible()
  await expect(page.getByText('Quartz worktop')).toBeVisible()

  // The property list shows the address at its stage, and its page opens the report.
  await page.getByRole('link', { name: 'Properties', exact: true }).click()
  await page.getByRole('link', { name: 'Awaiting signatures', exact: true }).click()
  await page.getByRole('link', { name: /2 Marina Boulevard/ }).click()
  await expect(page.getByRole('heading', { name: /2 Marina Boulevard/ })).toBeVisible()
  await expect(page.getByText('Check-in awaiting signatures')).toBeVisible()
  await page.getByRole('link', { name: /^Check-in/ }).click()
  await expect(page).toHaveURL(inspectionUrl)

  // Landlord first, then tenant. A signed pad is replaced by its receipt, so the
  // first remaining canvas is always the next party.
  for (const party of ['Tan Wei Ming', 'Priya Raman']) {
    await scribble(page, page.locator('canvas').first())
    await page.getByRole('button', { name: 'Sign', exact: true }).first().click()
    await expect(page.getByText(party).locator('..').getByText(/^Signed /)).toBeVisible()
  }
  await expect(page.getByText('Completed', { exact: true })).toBeVisible()

  // Share: the link is the credential, so it must open with no session at all.
  await page.getByRole('button', { name: 'Create report link' }).click()
  const link = await page.locator('code').filter({ hasText: '/reports/' }).textContent()
  expect(link).toMatch(/\/reports\/[A-Za-z0-9_-]{40,}$/)

  const outsider = await browser.newContext({ viewport: { width: 412, height: 915 } })
  const report = await outsider.newPage()
  const requestedImages: string[] = []
  report.on('request', (request) => {
    if (request.resourceType() === 'image') requestedImages.push(request.url())
  })
  await report.goto(link!)
  await expect(report.getByText('Kivilo condition report')).toBeVisible()
  await expect(report.getByText('#28-05')).toBeVisible()
  await expect(report.getByText('Quartz worktop')).toBeVisible()
  await expect(report.getByText('SAMSUNG RF48A4000S9/SS SERIAL 0KM74BDT200341N')).toBeVisible()
  await expect(report.getByRole('link', { name: /^\d+\.1$/ })).toHaveCount(1)
  await expect(report.getByText('Nothing recorded in this room.')).toBeVisible()
  await expect(report.getByRole('button', { name: 'Install app' })).toHaveCount(0)

  // The preview is the small upright copy. Loading a report must not fetch its
  // originals until the reader opens one; that link still works without a session.
  const originalLink = report.getByRole('link', { name: /^Open original photo \d+\.1 / }).first()
  const preview = originalLink.locator('img')
  await preview.scrollIntoViewIfNeeded()
  await expect(preview).toHaveAttribute('src', /\.poster\.webp\?/)
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  const originalUrl = (await originalLink.getAttribute('href'))!
  expect(originalUrl).not.toContain('.poster.')
  expect(requestedImages).not.toContain(originalUrl)
  const originalPageReady = report.waitForEvent('popup')
  await originalLink.click()
  const originalPage = await originalPageReady
  await expect(originalPage).toHaveURL(originalUrl)
  await expect.poll(() => originalPage.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(640)
  await originalPage.close()

  // The mark survived to the document both parties argue over, and it is still pointing
  // at the same 42.5 percent of the photo it was drawn against on the phone. This is the
  // failure that would otherwise be invisible until a landlord noticed.
  await expect(report.getByText('1 area marked')).toBeVisible()
  const overlay = report.locator('svg[data-marks="1"]')
  await expect(overlay).toBeVisible()
  const reportBox = (await report.locator('figure img').first().boundingBox())!
  const ringBox = (await overlay.locator('path').first().boundingBox())!
  expect((ringBox.x + ringBox.width / 2 - reportBox.x) / reportBox.width).toBeCloseTo(0.425, 2)
  expect((ringBox.y + ringBox.height / 2 - reportBox.y) / reportBox.height).toBeCloseTo(0.425, 2)

  // And under print, which is where an absolutely positioned overlay most often comes
  // adrift. This document exists to be printed and argued over.
  await report.emulateMedia({ media: 'print' })
  const printedBox = (await report.locator('figure img').first().boundingBox())!
  const printedRing = (await overlay.locator('path').first().boundingBox())!
  expect((printedRing.x + printedRing.width / 2 - printedBox.x) / printedBox.width).toBeCloseTo(
    0.425,
    2,
  )
  expect((printedRing.y + printedRing.height / 2 - printedBox.y) / printedBox.height).toBeCloseTo(
    0.425,
    2,
  )
  await report.emulateMedia({ media: 'screen' })

  // The same report as a file, still with no session: drawn on the server, headed and
  // numbered on every page, and carrying nowhere the token that reached it.
  const pdf = await report.request.get(`${link}/pdf`)
  expect(pdf.status()).toBe(200)
  expect(pdf.headers()['content-type']).toBe('application/pdf')
  const pages = await pdfPageTexts(await pdf.body())
  pages.forEach((text, index) => expect(text).toContain(`Page ${index + 1} of ${pages.length}`))
  const document = pages.join(' ')
  expect(document).toContain('#28-05')
  expect(document).toContain('Quartz worktop')
  expect(document).toContain('SAMSUNG RF48A4000S9/SS SERIAL 0KM74BDT200341N')
  expect(document).toContain('Nothing recorded in this room.')
  expect(document).not.toContain(link!.split('/reports/')[1])

  await page.getByRole('button', { name: 'Revoke' }).click()
  await expect(page.getByRole('button', { name: 'Create report link' })).toBeVisible()
  const revoked = await report.goto(link!)
  expect(revoked!.status()).toBe(404)
  expect((await report.request.get(`${link}/pdf`)).status()).toBe(404)

  // The agent keeps their own copy with no share link alive at all: the document is
  // drawn from the database, not by quietly minting a link.
  const inspectionId = new URL(inspectionUrl, page.url()).pathname.split('/').pop()!
  const own = await page.request.post(`/api/v1/inspections/${inspectionId}/pdf`)
  expect(own.status()).toBe(200)
  const ownPdf = await page.request.get((await own.json() as { url: string }).url)
  expect(ownPdf.headers()['content-type']).toBe('application/pdf')
  expect((await ownPdf.body()).subarray(0, 5).toString()).toBe('%PDF-')
  await outsider.close()

  // End of tenancy. Walking the kitchen again, the inspector has its signed photos and
  // lines one tap away while capturing and while writing the inventory, where each
  // copied row also says what it was at check-in.
  // Sharing and PDF requests left the agent on this hydrated inspection page.
  await expect(page).toHaveURL(inspectionUrl)
  await page.getByRole('button', { name: 'Start check-out' }).click()
  await expect(page.getByRole('heading', { name: 'Check-out', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Start with Kitchen' }).click()
  await expect(page).toHaveURL(/\/rooms\/c[a-z0-9]{20,}\/capture$/)
  const capturePanel = page.locator('details', { hasText: 'At check-in' })
  await expect(capturePanel).not.toHaveAttribute('open')
  await capturePanel.locator('summary').click()
  await expect(capturePanel.getByText('Quartz worktop')).toBeVisible()

  await page.goto(page.url().replace(/\/capture$/, ''))
  const reviewPanel = page.locator('details', { hasText: 'At check-in' })
  await expect(reviewPanel).not.toHaveAttribute('open')
  await reviewPanel.locator('summary').click()
  await expect(reviewPanel.getByText('SAMSUNG RF48A4000S9/SS SERIAL 0KM74BDT200341N')).toBeVisible()
  // Only the two photos stamped at review, and the ring still on the 42.5 percent of
  // the picture it was drawn against.
  await expect(reviewPanel.getByRole('img', { name: 'Check-in photo' })).toHaveCount(2)
  await expect(reviewPanel.getByText('Fridge rating plate')).toBeVisible()
  const panelImage = reviewPanel.locator('div:has(> svg[data-marks="1"]) > img')
  // Opening the reference first signs its links, then loads its images. The caption
  // arrives with the links, before an auto-width photo has its intrinsic dimensions.
  await expect.poll(() => panelImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await expect(panelImage).toBeVisible()
  const panelPhoto = (await panelImage.boundingBox())!
  const panelRing = (await reviewPanel.locator('svg[data-marks="1"] path').first().boundingBox())!
  expect((panelRing.x + panelRing.width / 2 - panelPhoto.x) / panelPhoto.width).toBeCloseTo(0.425, 2)
  expect((panelRing.y + panelRing.height / 2 - panelPhoto.y) / panelPhoto.height).toBeCloseTo(
    0.425,
    2,
  )
  // Nothing has changed yet, so every copied line is folded away behind one row, and
  // each still says what it was at check-in once opened.
  await expect(page.getByText('none changed since check-in', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: /13 lines as at check-in/ }).click()
  await page.locator('[data-item-row] > button', { hasText: 'Quartz worktop' }).click()
  await expect(page.getByText(/^At check-in: /)).toHaveCount(1)
  // The photo linked to the fridge at check-in sits beside its line, and no other.
  await page.locator('[data-item-row] > button', { hasText: 'Refrigerator' }).click()
  await expect(page.getByRole('img', { name: 'Check-in photo of this item' })).toHaveCount(1)

  // Authorization lives in the data layer: a second agent sees nothing of this deal.
  const other = await browser.newContext()
  const otherPage = await other.newPage()
  await signIn(otherPage, freshEmail('other'))
  await expect(otherPage.getByText('Nothing here yet')).toBeVisible()
  const denied = await otherPage.goto(inspectionUrl)
  expect(denied!.status()).toBe(404)
  expect((await otherPage.request.post(`/api/v1/inspections/${inspectionId}/pdf`)).status()).toBe(404)
  await other.close()
})
