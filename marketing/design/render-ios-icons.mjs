import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(path.resolve('package.json'))
const { chromium } = require('@playwright/test')

const iconDir = path.resolve('mobile/ios/Runner/Assets.xcassets/AppIcon.appiconset')
const launchDir = path.resolve('mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset')

const appIcons = [
  ['Icon-App-20x20@1x.png', 20],
  ['Icon-App-20x20@2x.png', 40],
  ['Icon-App-20x20@3x.png', 60],
  ['Icon-App-29x29@1x.png', 29],
  ['Icon-App-29x29@2x.png', 58],
  ['Icon-App-29x29@3x.png', 87],
  ['Icon-App-40x40@1x.png', 40],
  ['Icon-App-40x40@2x.png', 80],
  ['Icon-App-40x40@3x.png', 120],
  ['Icon-App-60x60@2x.png', 120],
  ['Icon-App-60x60@3x.png', 180],
  ['Icon-App-76x76@1x.png', 76],
  ['Icon-App-76x76@2x.png', 152],
  ['Icon-App-83.5x83.5@2x.png', 167],
  ['Icon-App-1024x1024@1x.png', 1024],
]

const launchImages = [
  ['LaunchImage.png', 72],
  ['LaunchImage@2x.png', 144],
  ['LaunchImage@3x.png', 216],
]

const openDoorSvg = (size, rounded = false) => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" fill="none" aria-hidden="true">
  <rect width="100" height="100"${rounded ? ' rx="26"' : ''} fill="#DB2777" />
  <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z" />
  <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z" />
</svg>`

const tmpPaths = []
const browser = await chromium.launch()
try {
  // 1. Render Open Door AppIcons across exact pixel sizes (unique sizes first)
  const sizeCache = new Map()
  for (const [, size] of appIcons) {
    if (sizeCache.has(size)) continue
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;overflow:hidden;background:#DB2777">${openDoorSvg(size, false)}</body></html>`)
    const tmp = path.join(iconDir, `.tmp-${size}.png`)
    await page.screenshot({ path: tmp, omitBackground: false })
    await page.close()
    sizeCache.set(size, tmp)
    tmpPaths.push(tmp)
  }

  // Flatten each AppIcon PNG to strict 24-bit opaque RGB (PNG colorType === 2) via Pillow.
  const jobs = appIcons.map(([name, size]) => ({
    src: sizeCache.get(size),
    dst: path.join(iconDir, name),
    size,
  }))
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

  // 2. Render rounded Open Door LaunchImage assets (72, 144, 216) on transparent background
  for (const [name, size] of launchImages) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent">${openDoorSvg(size, true)}</body></html>`)
    await page.screenshot({ path: path.join(launchDir, name), omitBackground: true })
    await page.close()
  }
} finally {
  await browser.close()
}

// Strict IHDR validation
for (const [name, expected] of appIcons) {
  const b = fs.readFileSync(path.join(iconDir, name))
  const w = b.readUInt32BE(16)
  const h = b.readUInt32BE(20)
  const colorType = b[25]
  if (w !== expected || h !== expected || colorType !== 2) {
    throw new Error(`Invalid AppIcon ${name}: ${w}x${h}, colorType=${colorType}`)
  }
}
for (const [name, expected] of launchImages) {
  const b = fs.readFileSync(path.join(launchDir, name))
  const w = b.readUInt32BE(16)
  const h = b.readUInt32BE(20)
  if (w !== expected || h !== expected) {
    throw new Error(`Invalid LaunchImage ${name}: ${w}x${h}`)
  }
}

console.log(JSON.stringify({ appIcons: appIcons.length, launchImages: launchImages.length, verifiedOpaqueRgb: true }, null, 2))
