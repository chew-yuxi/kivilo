import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(path.resolve('package.json'))
const { chromium } = require('@playwright/test')

const resDir = path.resolve('mobile/android/app/src/main/res')
const qaOut = path.resolve(
  '/Users/liguro/.gemini/antigravity-cli/brain/b5756635-44b6-49d9-a001-46a884aecf9a/scratch/android-icons-qa.png',
)

const mipmaps = [
  ['mipmap-mdpi/ic_launcher.png', 48],
  ['mipmap-hdpi/ic_launcher.png', 72],
  ['mipmap-xhdpi/ic_launcher.png', 96],
  ['mipmap-xxhdpi/ic_launcher.png', 144],
  ['mipmap-xxxhdpi/ic_launcher.png', 192],
]

const FRAME_PATH =
  'M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z'
const DOOR_PATH =
  'M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z'

const openDoorPaths = (fill = '#FFFFFF') =>
  `<path fill-rule="evenodd" clip-rule="evenodd" fill="${fill}" d="${FRAME_PATH}" />` +
  `<path fill-rule="evenodd" clip-rule="evenodd" fill="${fill}" d="${DOOR_PATH}" />`

const fullBleedSvg = size =>
  `<svg width="${size}" height="${size}" viewBox="0 0 100 100" fill="none" aria-hidden="true">` +
  `<rect width="100" height="100" fill="#DB2777" />` +
  `${openDoorPaths('#FFFFFF')}</svg>`

const adaptiveTileSvg = ({ displaySize, bg, fg, clipId, clipShape }) =>
  `<svg width="${displaySize}" height="${displaySize}" viewBox="18 18 72 72" fill="none" aria-hidden="true">` +
  `<defs><clipPath id="${clipId}">${clipShape}</clipPath></defs>` +
  `<g clip-path="url(#${clipId})">` +
  `<rect x="18" y="18" width="72" height="72" fill="${bg}" />` +
  `<g transform="translate(21 21) scale(0.66)">${openDoorPaths(fg)}</g>` +
  `</g></svg>`

const notificationBarSvg = () =>
  `<svg width="240" height="56" viewBox="0 0 240 56" fill="none" aria-hidden="true">` +
  `<rect width="240" height="56" rx="14" fill="#18181B" />` +
  `<text x="20" y="34" fill="#F4F4F5" font-family="ui-sans-serif,system-ui,sans-serif" font-size="14" font-weight="600">9:41</text>` +
  `<g transform="translate(68 16) scale(1)">` +
  `<g transform="translate(-1 -1) scale(0.26)">${openDoorPaths('#FFFFFF')}</g>` +
  `</g>` +
  `<rect x="104" y="21" width="96" height="14" rx="7" fill="#27272A" />` +
  `</svg>`

fs.mkdirSync(path.dirname(qaOut), { recursive: true })

const tmpPaths = []
const browser = await chromium.launch()
try {
  const jobs = []
  for (const [rel, size] of mipmaps) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(
      `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;overflow:hidden;background:#DB2777">${fullBleedSvg(size)}</body></html>`,
    )
    const tmp = path.join(resDir, `.tmp-android-${size}.png`)
    await page.screenshot({ path: tmp, omitBackground: false })
    await page.close()
    tmpPaths.push(tmp)
    jobs.push({ src: tmp, dst: path.join(resDir, rel), size })
  }

  // Flatten mipmaps to strict 24-bit opaque RGB (PNG colorType === 2) via Pillow.
  execFileSync('python3', [
    '-c',
    `import json, sys
from PIL import Image
for j in json.loads(sys.argv[1]):
    im = Image.open(j['src']).convert('RGBA')
    bg = Image.new('RGBA', (j['size'], j['size']), (219, 39, 119, 255))
    flat = Image.alpha_composite(bg, im).convert('RGB')
    flat.save(j['dst'], format='PNG', optimize=True)
`,
    JSON.stringify(jobs),
  ])

  for (const tmp of tmpPaths) {
    if (fs.existsSync(tmp)) fs.rmSync(tmp)
  }

  const legacyDataUri = `data:image/png;base64,${fs.readFileSync(path.join(resDir, 'mipmap-xxxhdpi/ic_launcher.png')).toString('base64')}`

  const qaPage = await browser.newPage({ viewport: { width: 980, height: 520 }, deviceScaleFactor: 2 })
  await qaPage.setContent(`<!doctype html>
<html>
<body style="margin:0;background:#F4F2EE;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#111827;">
  <div style="padding:28px 32px;">
    <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">Kivilo Android Open Door Icon QA</div>
    <div style="font-size:12px;color:#52525B;margin-top:4px;">Adaptive 108dp (scale 0.66 in 72dp safe zone), Material You monochrome, legacy 192px RGB, and 24dp notification bar</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:20px;">
      <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:12px;">
        ${adaptiveTileSvg({ displaySize: 132, bg: '#DB2777', fg: '#FFFFFF', clipId: 'circle', clipShape: '<circle cx="54" cy="54" r="36" />' })}
        <div style="font-size:13px;font-weight:600;">Adaptive Circle</div>
      </div>
      <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:12px;">
        ${adaptiveTileSvg({
          displaySize: 132,
          bg: '#DB2777',
          fg: '#FFFFFF',
          clipId: 'squircle',
          clipShape: '<path d="M54,18 C79.5,18 90,28.5 90,54 C90,79.5 79.5,90 54,90 C28.5,90 18,79.5 18,54 C18,28.5 28.5,18 54,18 Z" />',
        })}
        <div style="font-size:13px;font-weight:600;">Adaptive Squircle</div>
      </div>
      <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:12px;">
        ${adaptiveTileSvg({ displaySize: 132, bg: '#DB2777', fg: '#FFFFFF', clipId: 'roundsq', clipShape: '<rect x="18" y="18" width="72" height="72" rx="16" />' })}
        <div style="font-size:13px;font-weight:600;">Adaptive Rounded Square</div>
      </div>
      <div style="background:#18181B;border:1px solid #27272A;border-radius:16px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:12px;">
        <div style="display:flex;gap:14px;align-items:center;">
          ${adaptiveTileSvg({ displaySize: 108, bg: '#2B2B33', fg: '#F4F4F5', clipId: 'monodark', clipShape: '<circle cx="54" cy="54" r="36" />' })}
          ${adaptiveTileSvg({ displaySize: 108, bg: '#FCE7F3', fg: '#9D174D', clipId: 'monolight', clipShape: '<circle cx="54" cy="54" r="36" />' })}
        </div>
        <div style="font-size:13px;font-weight:600;color:#F4F4F5;">Material You Monochrome (Dark / Light)</div>
      </div>
      <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:12px;">
        <img src="${legacyDataUri}" width="132" height="132" style="border-radius:18px;display:block;" alt="Legacy xxxhdpi 192px ic_launcher.png" />
        <div style="font-size:13px;font-weight:600;">Legacy xxxhdpi 192px PNG</div>
      </div>
      <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;">
        ${notificationBarSvg()}
        <div style="font-size:13px;font-weight:600;">Notification Icon (24dp Status Bar)</div>
      </div>
    </div>
  </div>
</body>
</html>`)
  await qaPage.screenshot({ path: qaOut, omitBackground: false })
  await qaPage.close()
} finally {
  await browser.close()
}

for (const [rel, expected] of mipmaps) {
  const b = fs.readFileSync(path.join(resDir, rel))
  const w = b.readUInt32BE(16)
  const h = b.readUInt32BE(20)
  const colorType = b[25]
  if (w !== expected || h !== expected || colorType !== 2) {
    throw new Error(`Invalid mipmap ${rel}: ${w}x${h}, colorType=${colorType}`)
  }
}

console.log(JSON.stringify({ mipmaps: mipmaps.length, verifiedOpaqueRgb: true, qaOut }, null, 2))
