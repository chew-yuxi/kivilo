import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(path.resolve('package.json'))
const { chromium } = require('@playwright/test')

const scratchRoot = '/Users/liguro/.gemini/antigravity-cli/brain/b5756635-44b6-49d9-a001-46a884aecf9a/scratch'
const androidRawDir = path.join(scratchRoot, 'store-raw-android')
const iosRawDir = path.join(scratchRoot, 'store-raw-ios')
const ipadRawDir = path.join(scratchRoot, 'store-raw-ipad')
const heroDir = path.resolve('docs/ux/hero-storyboard-20261207')
const androidOutDir = path.resolve('mobile/store/assets/android')
const iosOutDir = path.resolve('mobile/store/assets/ios')
const ipadOutDir = path.resolve('mobile/store/assets/ios/ipad')
const boardOut = path.resolve('docs/ux/store-screenshots-20261207.png')
const ipadBoardOut = path.resolve('docs/ux/store-screenshots-ipad-20261207.png')

fs.mkdirSync(androidOutDir, { recursive: true })
fs.mkdirSync(iosOutDir, { recursive: true })
fs.mkdirSync(ipadOutDir, { recursive: true })

// Remove obsolete slide filenames from earlier style passes if any remain.
for (const oldFile of [
  path.join(androidOutDir, '01-virtual-staging.png'),
  path.join(androidOutDir, '02-portfolio-home.png'),
  path.join(iosOutDir, '01-virtual-staging.png'),
  path.join(iosOutDir, '02-portfolio-home.png'),
]) {
  if (fs.existsSync(oldFile)) fs.rmSync(oldFile)
}

function loadDataUri(absPath) {
  const buf = fs.readFileSync(absPath)
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  const mime = isPng ? 'image/png' : 'image/jpeg'
  return `data:${mime};base64,${buf.toString('base64')}`
}

const openDoorIconSvg = (size, rounded = false) => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" fill="none" aria-hidden="true">
  <rect width="100" height="100"${rounded ? ' rx="26"' : ''} fill="#DB2777" />
  <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z" />
  <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z" />
</svg>`

const heroAssets = {
  messy: loadDataUri(path.join(heroDir, '01a-agent-snaps-messy.png')),
  staged: loadDataUri(path.join(heroDir, '01b-agent-staged-living.png')),
  roomBedroom: loadDataUri(path.join(heroDir, 'rooms/room2-bedroom-after.jpg')),
  roomKitchen: loadDataUri(path.join(heroDir, 'rooms/room3-kitchen-after.jpg')),
  roomBalcony: loadDataUri(path.join(heroDir, 'rooms/room5-balcony-after.png')),
  duskCondo: loadDataUri(path.join(heroDir, '05-closing-dusk-condo.jpg')),
  airconDrip: loadDataUri(path.join(heroDir, '02a-3d-aircon-drip.png')),
  emeraldCafe: loadDataUri(path.join(heroDir, '03a-landlord-emerald-cafe.png')),
  pingSettle: loadDataUri(path.join(heroDir, '02c-3d-ping-settle.png')),
}

function statusBarHtml(ink, scale) {
  const timeSize = Math.round(30 * scale)
  const iconH = Math.round(22 * scale)
  const topPx = Math.round(32 * scale)
  const padX = Math.round(62 * scale)
  const gap = Math.round(11 * scale)
  return `<div style="position:absolute;top:${topPx}px;left:0;right:0;padding:0 ${padX}px;display:flex;align-items:center;justify-content:space-between;color:${ink};pointer-events:none;z-index:5">
    <span style="font-size:${timeSize}px;font-weight:600;letter-spacing:-0.4px;line-height:1">9:41</span>
    <span style="display:inline-flex;align-items:center;gap:${gap}px">
      <svg height="${iconH}" viewBox="0 0 22 14" fill="currentColor" aria-hidden="true">
        <rect x="0" y="9" width="3.5" height="5" rx="1"/>
        <rect x="5.5" y="6.5" width="3.5" height="7.5" rx="1"/>
        <rect x="11" y="3.5" width="3.5" height="10.5" rx="1"/>
        <rect x="16.5" y="0" width="3.5" height="14" rx="1"/>
      </svg>
      <svg height="${iconH}" viewBox="0 0 20 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M2 5.2C6.4 1.2 13.6 1.2 18 5.2"/>
        <path d="M5.4 8.5C8 6.1 12 6.1 14.6 8.5"/>
        <circle cx="10" cy="12" r="1.4" fill="currentColor" stroke="none"/>
      </svg>
      <svg height="${iconH}" viewBox="0 0 28 14" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="23" height="12" rx="3.4" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.45"/>
        <rect x="3" y="3" width="19" height="8" rx="1.8" fill="currentColor"/>
        <path d="M25.5 4.8v4.4a2.1 2.1 0 0 0 0-4.4Z" fill="currentColor" fill-opacity="0.5"/>
      </svg>
    </span>
  </div>`
}

const slides = [
  {
    slug: '01-home-overview',
    file: '01-home-overview.png',
    line1: 'Close the lease.',
    line2: 'Let Kivilo run the rest.',
    brandLockup: true,
    darkTheme: true,
    statusBarInk: '#181520',
    canvasBg: '#121016',
    backdrop: ({ width, isIos, isIpad }) => {
      const imgTop = isIpad ? 120 : isIos ? 145 : 88
      const stageH = isIpad ? 1360 : isIos ? 1200 : 880
      const topFadeH = isIpad ? 300 : isIos ? 340 : 230
      const beamTop = isIpad ? 410 : isIos ? 375 : 228
      const beamMask = 'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,1) 14%, rgba(255,255,255,1) 100%)'
      return `
        <div style="position:absolute;top:${imgTop}px;left:0;width:${width}px;height:${stageH}px;overflow:hidden;background:#121016">
          <img src="${heroAssets.messy}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:56% 36%;display:block" alt="">
          <img src="${heroAssets.staged}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:56% 36%;clip-path:inset(0 50% 0 0);display:block" alt="">
          <div style="position:absolute;top:0;left:0;right:0;height:${topFadeH}px;background:linear-gradient(180deg, #121016 0%, rgba(18,16,22,0.58) 52%, rgba(18,16,22,0) 100%);z-index:2"></div>
          <div style="position:absolute;left:0;right:0;bottom:0;height:${isIos ? 240 : 180}px;background:linear-gradient(180deg, rgba(18,16,22,0) 0%, #121016 100%);z-index:2"></div>
        </div>
        <div style="position:absolute;top:0;left:0;right:0;height:${beamTop + 120}px;background:linear-gradient(180deg, rgba(18,16,22,0.92) 0%, rgba(18,16,22,0.48) 58%, rgba(18,16,22,0) 100%);z-index:3;pointer-events:none"></div>
        <div style="position:absolute;top:${beamTop}px;bottom:0;left:50%;width:${isIpad ? 5 : isIos ? 4 : 3}px;transform:translateX(-50%);background:#FFFFFF;box-shadow:0 0 ${isIos ? 24 : 18}px rgba(219,39,119,0.95), 0 0 8px #DB2777;-webkit-mask-image:${beamMask};mask-image:${beamMask};z-index:3;pointer-events:none"></div>
      `
    },
  },
  {
    slug: '02-virtual-staging',
    file: '02-virtual-staging.png',
    line1: 'Stage messy rooms.',
    line2: 'Keep every window real.',
    brandLockup: false,
    darkTheme: true,
    statusBarInk: '#FFFFFF',
    canvasBg: '#0C0B10',
    backdrop: ({ width, isIos, isIpad }) => {
      const stripH = isIpad ? 620 : isIos ? 700 : 470
      const gap = isIpad ? 8 : isIos ? 6 : 4
      return `
        <div style="position:absolute;top:0;left:0;width:${width}px;height:${stripH}px;overflow:hidden;background:#0C0B10">
          <div style="position:absolute;inset:0;display:grid;grid-template-columns:1fr 1fr 1fr;gap:${gap}px;filter:brightness(0.60) contrast(1.06) saturate(1.06)">
            <img src="${heroAssets.roomBedroom}" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block" alt="">
            <img src="${heroAssets.roomKitchen}" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block" alt="">
            <img src="${heroAssets.roomBalcony}" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block" alt="">
          </div>
          <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(12,11,16,0.72) 0%, rgba(12,11,16,0.22) 48%, #0C0B10 100%)"></div>
        </div>
      `
    },
  },
  {
    slug: '03-batch-staging',
    file: '03-batch-staging.png',
    line1: 'Drop up to 30 photos.',
    line2: 'Free HDR included.',
    brandLockup: false,
    darkTheme: true,
    statusBarInk: '#181520',
    canvasBg: '#171411',
    backdrop: ({ width, isIos, isIpad }) => {
      const stageH = isIpad ? 1260 : isIos ? 1240 : 880
      const scrimH = isIpad ? 400 : isIos ? 460 : 320
      return `
        <div style="position:absolute;top:0;left:0;width:${width}px;height:${stageH}px;overflow:hidden;background:#171411">
          <img src="${heroAssets.duskCondo}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 52%;display:block" alt="">
          <div style="position:absolute;top:0;left:0;right:0;height:${scrimH}px;background:linear-gradient(180deg, rgba(16,13,10,0.82) 0%, rgba(16,13,10,0.42) 55%, rgba(16,13,10,0) 100%)"></div>
          <div style="position:absolute;left:0;right:0;bottom:0;height:${isIos ? 240 : 180}px;background:linear-gradient(180deg, rgba(23,20,17,0) 0%, #171411 100%)"></div>
        </div>
      `
    },
  },
  {
    slug: '04-tenant-repairs',
    file: '04-tenant-repairs.png',
    line1: 'Track tenant repairs',
    line2: 'and agreed cost caps.',
    brandLockup: false,
    darkTheme: true,
    statusBarInk: '#181520',
    canvasBg: '#131323',
    backdrop: ({ width, isIos, isIpad }) => {
      const bandTop = isIpad ? 215 : isIos ? 320 : 190
      const bandH = isIpad ? 880 : isIos ? 800 : 570
      const mask = 'radial-gradient(ellipse 84% 72% at 54% 55%, #000000 46%, rgba(0,0,0,0) 98%)'
      return `
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, #131323 0%, #18172B 52%, #11111F 100%)"></div>
        <div style="position:absolute;top:${bandTop}px;left:0;width:${width}px;height:${bandH}px;overflow:hidden;-webkit-mask-image:${mask};mask-image:${mask}">
          <img src="${heroAssets.airconDrip}" style="width:100%;height:100%;object-fit:cover;object-position:64% 52%;display:block" alt="">
        </div>
      `
    },
  },
  {
    slug: '05-signed-handovers',
    file: '05-signed-handovers.png',
    line1: 'Compare check-out',
    line2: 'with move-in photos.',
    brandLockup: false,
    darkTheme: true,
    statusBarInk: '#181520',
    canvasBg: '#071A13',
    backdrop: ({ width, isIos, isIpad }) => {
      const imgTop = isIpad ? 120 : isIos ? 150 : 86
      const stageH = isIpad ? 1180 : isIos ? 1080 : 790
      const topFadeH = isIpad ? 260 : isIos ? 280 : 190
      return `
        <div style="position:absolute;top:${imgTop}px;left:0;width:${width}px;height:${stageH}px;overflow:hidden;background:#071A13">
          <img src="${heroAssets.emeraldCafe}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:34% 12%;display:block" alt="">
          <div style="position:absolute;top:0;left:0;right:0;height:${topFadeH}px;background:linear-gradient(180deg, #071A13 0%, rgba(7,26,19,0.55) 54%, rgba(7,26,19,0) 100%)"></div>
          <div style="position:absolute;left:0;right:0;bottom:0;height:${isIos ? 240 : 180}px;background:linear-gradient(180deg, rgba(7,26,19,0) 0%, #071A13 100%)"></div>
        </div>
        <div style="position:absolute;top:0;left:0;right:0;height:${isIpad ? 380 : isIos ? 440 : 300}px;background:linear-gradient(180deg, #071A13 0%, rgba(7,26,19,0.52) 58%, rgba(7,26,19,0) 100%)"></div>
      `
    },
  },
  {
    slug: '06-offline-capture',
    file: '06-offline-capture.png',
    line1: 'Weak lift signal?',
    line2: 'Every photo stays safe.',
    brandLockup: false,
    darkTheme: false,
    statusBarInk: '#181520',
    canvasBg: null, // populated after sampling 02c-3d-ping-settle exact corner RGBs
    backdrop: ({ width, isIos, isIpad, edgeColors }) => {
      // Natural ratio of 2752x1536 fills width edge-to-edge with zero left/right seams.
      const bandTop = isIpad ? 170 : isIos ? 290 : 176
      const bandH = Math.round(width * (1536 / 2752))
      const c = edgeColors.pingSettle
      const mask = 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 18%, rgba(0,0,0,1) 82%, rgba(0,0,0,0) 100%)'
      return `
        <div style="position:absolute;inset:0;background:linear-gradient(90deg, ${c.topLeft} 0%, ${c.topRight} 100%)"></div>
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, ${c.topCenter} 0%, ${c.midCenter} 48%, ${c.bottomCenter} 100%);opacity:0.75"></div>
        <div style="position:absolute;top:${bandTop}px;left:0;width:${width}px;height:${bandH}px;overflow:hidden;-webkit-mask-image:${mask};mask-image:${mask}">
          <img src="${heroAssets.pingSettle}" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block" alt="">
        </div>
      `
    },
  },
]

const specs = [
  {
    name: 'android',
    isIos: false,
    isIpad: false,
    rawDir: androidRawDir,
    outDir: androidOutDir,
    width: 1080,
    height: 1920,
    padTop: 62,
    padX: 56,
    lockupSize: 34,
    lockupFont: 30,
    lockupGap: 18,
    titleSize: 60,
    cardW: 936,
    radius: 56,
    scale: 936 / 1242,
    cardTops: {
      '01-home-overview': 792,
      '02-virtual-staging': 304,
      '03-batch-staging': 754,
      '04-tenant-repairs': 728,
      '05-signed-handovers': 680,
      '06-offline-capture': 638,
    },
  },
  {
    name: 'ios',
    isIos: true,
    isIpad: false,
    rawDir: iosRawDir,
    outDir: iosOutDir,
    width: 1290,
    height: 2796,
    padTop: 146,
    padX: 68,
    lockupSize: 44,
    lockupFont: 38,
    lockupGap: 24,
    titleSize: 74,
    cardW: 1122,
    radius: 72,
    scale: 1122 / 1170,
    cardTops: {
      '01-home-overview': 1126,
      '02-virtual-staging': 520,
      '03-batch-staging': 1030,
      '04-tenant-repairs': 1055,
      '05-signed-handovers': 1028,
      '06-offline-capture': 978,
    },
  },
  {
    name: 'ipad',
    isIos: true,
    isIpad: true,
    rawDir: ipadRawDir,
    outDir: ipadOutDir,
    width: 2064,
    height: 2752,
    padTop: 88,
    padX: 120,
    lockupSize: 50,
    lockupFont: 44,
    lockupGap: 24,
    titleSize: 94,
    cardW: 1760,
    radius: 64,
    scale: 1.45,
    cardTops: {
      '01-home-overview': 1170,
      '02-virtual-staging': 400,
      '03-batch-staging': 1030,
      '04-tenant-repairs': 868,
      '05-signed-handovers': 1245,
      '06-offline-capture': 1120,
    },
  },
]

async function sampleStudioEdgeColors(page, dataUri) {
  return page.evaluate(async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const avg = (cx, cy, r = 10) => {
      const x0 = Math.max(0, Math.min(c.width - r * 2, cx - r))
      const y0 = Math.max(0, Math.min(c.height - r * 2, cy - r))
      const { data } = ctx.getImageData(x0, y0, r * 2, r * 2)
      let rr = 0, gg = 0, bb = 0
      const n = data.length / 4
      for (let i = 0; i < data.length; i += 4) {
        rr += data[i]
        gg += data[i + 1]
        bb += data[i + 2]
      }
      return `rgb(${Math.round(rr / n)}, ${Math.round(gg / n)}, ${Math.round(bb / n)})`
    }
    return {
      topLeft: avg(16, 16),
      topCenter: avg(Math.floor(c.width * 0.5), 16),
      topRight: avg(c.width - 16, 16),
      midCenter: avg(Math.floor(c.width * 0.12), Math.floor(c.height * 0.5)),
      bottomCenter: avg(Math.floor(c.width * 0.5), c.height - 16),
    }
  }, dataUri)
}

function slideHtml(slide, rawDataUri, spec, edgeColors) {
  const { width, height, padTop, padX, lockupSize, lockupFont, lockupGap, titleSize, cardW, radius, scale, isIos, isIpad } = spec
  const cardTop = spec.cardTops[slide.slug]
  const cardLeft = Math.round((width - cardW) / 2)
  const textColor = slide.darkTheme ? '#FFFFFF' : '#1A1522'
  const textShadow = slide.darkTheme ? '0 2px 18px rgba(0,0,0,0.48)' : 'none'
  const titlePadTop = slide.brandLockup
    ? padTop
    : slide.slug === '06-offline-capture'
      ? padTop + (isIpad ? 0 : isIos ? 10 : -6)
      : padTop + (isIpad ? 20 : isIos ? 24 : 18)

  const lockupHtml = slide.brandLockup
    ? `<div style="display:inline-flex;align-items:center;gap:${Math.round(lockupSize * 0.34)}px;margin-bottom:${lockupGap}px">
        ${openDoorIconSvg(lockupSize, true)}
        <span style="font-size:${lockupFont}px;font-weight:780;letter-spacing:-0.9px;color:#FFFFFF;text-shadow:0 2px 12px rgba(0,0,0,0.42)">kivilo</span>
      </div>`
    : ''

  const borderRing = slide.statusBarInk === '#FFFFFF'
    ? '1px solid rgba(255,255,255,0.18)'
    : slide.darkTheme
      ? '1px solid rgba(255,255,255,0.22)'
      : '1px solid rgba(24,20,14,0.08)'

  const cardShadow = slide.darkTheme
    ? '0 28px 72px rgba(0,0,0,0.58), 0 8px 24px rgba(0,0,0,0.34)'
    : '0 24px 64px rgba(32,18,28,0.18), 0 6px 20px rgba(32,18,28,0.08)'

  return `<!doctype html><html><body style="margin:0;position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${slide.canvasBg || '#141318'};font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display','Segoe UI',Arial,sans-serif;-webkit-font-smoothing:antialiased">
    ${slide.backdrop({ width, height, isIos, isIpad, edgeColors })}
    <div style="position:relative;z-index:4;display:flex;flex-direction:column;align-items:center;padding:${titlePadTop}px ${padX}px 0;box-sizing:border-box">
      ${lockupHtml}
      <h1 style="margin:0;text-align:center;color:${textColor};font-size:${titleSize}px;font-weight:680;line-height:1.10;letter-spacing:-${(titleSize * 0.032).toFixed(1)}px;text-shadow:${textShadow}">
        <span style="display:block">${slide.line1}</span>
        <span style="display:block">${slide.line2}</span>
      </h1>
    </div>
    <div style="position:absolute;z-index:5;top:${cardTop}px;left:${cardLeft}px;width:${cardW}px;bottom:0;border-radius:${radius}px ${radius}px 0 0;overflow:hidden;background:${slide.statusBarInk === '#FFFFFF' ? '#000000' : '#FFFFFF'};box-shadow:${cardShadow};border-top:${borderRing};border-left:${borderRing};border-right:${borderRing};box-sizing:border-box">
      ${statusBarHtml(slide.statusBarInk, scale)}
      <img src="${rawDataUri}" style="width:100%;height:100%;object-fit:cover;object-position:top center;display:block" alt="">
    </div>
  </body></html>`
}

const browser = await chromium.launch()
try {
  // 1. Keep opaque 512x512 Open Door icon fresh
  const iconPage = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 })
  await iconPage.setContent(`<!doctype html><html><body style="margin:0;width:512px;height:512px;overflow:hidden;background:#DB2777">${openDoorIconSvg(512, false)}</body></html>`)
  await iconPage.screenshot({ path: path.join(androidOutDir, 'app-icon.png') })
  await iconPage.close()

  // 2. Sample exact studio background edge colors from hero 3D renders
  const samplePage = await browser.newPage({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 })
  await samplePage.setContent('<!doctype html><html><body></body></html>')
  const edgeColors = {
    aircon: await sampleStudioEdgeColors(samplePage, heroAssets.airconDrip),
    pingSettle: await sampleStudioEdgeColors(samplePage, heroAssets.pingSettle),
  }
  await samplePage.close()

  // 3. Render Android (1080x1920) & iOS (1290x2796) hero-film frames
  for (const spec of specs) {
    const page = await browser.newPage({ viewport: { width: spec.width, height: spec.height }, deviceScaleFactor: 1 })
    for (const slide of slides) {
      const rawUri = loadDataUri(path.join(spec.rawDir, slide.file))
      await page.setContent(slideHtml(slide, rawUri, spec, edgeColors))
      await page.evaluate(() => Promise.all(Array.from(document.images).map((i) => i.decode())))
      await page.screenshot({ path: path.join(spec.outDir, `${slide.slug}.png`) })
    }
    await page.close()
  }

  // 4. Render 6-up dark-matte visual QA boards (Android & iPad)
  const renderBoard = async (dir, aspect, title, outPath) => {
    const bPage = await browser.newPage({ viewport: { width: 1760, height: 1120 }, deviceScaleFactor: 1 })
    const cardsHtml = slides.map((s) => {
      const cardUri = loadDataUri(path.join(dir, `${s.slug}.png`))
      return `<div style="display:flex;flex-direction:column;gap:8px">
        <div style="font-size:13px;font-weight:650;color:#C8C4D4">${s.slug}</div>
        <img src="${cardUri}" style="width:100%;aspect-ratio:${aspect};object-fit:cover;border-radius:16px;border:1px solid rgba(255,255,255,0.12);box-shadow:0 12px 32px rgba(0,0,0,0.45)">
      </div>`
    }).join('')
    await bPage.setContent(`<!doctype html><html><body style="margin:0;background:#141318;color:#F4F2F7;font-family:-apple-system,sans-serif;padding:28px">
      <h1 style="margin:0 0 18px;font-size:22px;font-weight:650">${title}</h1>
      <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px">${cardsHtml}</div>
    </body></html>`)
    await bPage.evaluate(() => Promise.all(Array.from(document.images).map((i) => i.decode())))
    await bPage.screenshot({ path: outPath, fullPage: true })
    await bPage.close()
  }

  await renderBoard(androidOutDir, '9/16', 'Kivilo Store Screenshots (Hero-Film Multi-World Cinema Direction)', boardOut)
  await renderBoard(ipadOutDir, '3/4', 'Kivilo iPad 13" Store Screenshots (2064x2752 Hero-Film Multi-World Direction)', ipadBoardOut)

  console.log(JSON.stringify({ boardOut, ipadBoardOut, edgeColors, count: slides.length }, null, 2))
} finally {
  await browser.close()
}
