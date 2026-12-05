import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

// Render the social card directly so it stays independent of page breakpoints.
const livingBefore = await readFile(new URL('../public/staging/living-before.jpg', import.meta.url))
const livingAfter = await readFile(new URL('../public/staging/living-after.jpg', import.meta.url))
const output = fileURLToPath(new URL('../public/opengraph-image.png', import.meta.url))
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.setContent(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #fff;
    color: #111114; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
    -webkit-font-smoothing: antialiased; display: grid; grid-template-columns: 540px 1fr; align-items: center; padding: 48px 54px; gap: 38px; }
  .copy { display: flex; flex-direction: column; justify-content: center; }
  .wordmark { display: flex; align-items: center; gap: 14px; font-size: 48px; font-weight: 850;
    letter-spacing: -3px; line-height: 1; color: #111114; }
  h1 { margin: 40px 0 0; font-size: 62px; line-height: 1.06; letter-spacing: -2.2px; font-weight: 750; color: #111114; }
  h1 span { display: block; }
  .sub { margin: 24px 0 0; font-size: 24px; line-height: 1.45; color: #52525b; font-weight: 500; }
  .stage { background: #0B0B0E; border-radius: 24px; padding: 14px; box-shadow: 0 24px 54px rgba(17,17,20,.16); border: 1px solid rgba(17,17,20,.12); }
  .frame { position: relative; width: 100%; aspect-ratio: 4 / 3; border-radius: 16px; overflow: hidden; background: #141416; }
  .frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .before { clip-path: inset(0 50% 0 0); }
  .divider { position: absolute; top: 0; bottom: 0; left: 50%; width: 3px; background: #fff; box-shadow: 0 0 12px rgba(0,0,0,.45); }
  .handle { position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); width: 38px; height: 38px; border-radius: 999px; background: #fff; color: #111114; display: grid; place-items: center; font-size: 16px; font-weight: 700; box-shadow: 0 4px 16px rgba(0,0,0,.35); }
  .badge { position: absolute; top: 14px; padding: 6px 12px; border-radius: 999px; font-size: 15px; font-weight: 650; letter-spacing: -.1px; }
  .badgeLeft { left: 14px; background: rgba(11,11,14,.84); color: #fff; border: 1px solid rgba(255,255,255,.16); }
  .badgeRight { right: 14px; background: #DB2777; color: #fff; }
  .proof { display: flex; justify-content: space-between; align-items: center; padding: 12px 6px 2px; color: #D4D4D8; font-size: 15px; font-weight: 550; }
  .proof strong { color: #FFFFFF; font-weight: 650; }
</style></head><body>
  <div class="copy">
    <div class="wordmark">
      <svg width="46" height="46" viewBox="0 0 100 100" fill="none" aria-hidden="true">
        <rect width="100" height="100" rx="26" fill="#DB2777" />
        <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z" />
        <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z" />
      </svg>
      <span>kivilo</span>
    </div>
    <h1><span>Stage every room.</span><span>Sign every handover.</span></h1>
    <p class="sub">Virtual staging and signed tenancy reports for Singapore agents.</p>
  </div>
  <div class="stage">
    <div class="frame">
      <img src="data:image/jpeg;base64,${livingAfter.toString('base64')}" alt="Virtually staged Singapore living room">
      <img class="before" src="data:image/jpeg;base64,${livingBefore.toString('base64')}" alt="Original cluttered Singapore living room">
      <div class="divider"></div>
      <div class="handle">&lt;&gt;</div>
      <span class="badge badgeLeft">Original</span>
      <span class="badge badgeRight">Virtually staged</span>
    </div>
    <div class="proof">
      <span><strong>Windows pixel-locked</strong></span>
      <span><strong>100 credits/mo on Pro</strong></span>
    </div>
  </div>
</body></html>`)
  await page.evaluate(async () => {
    await Promise.all(Array.from(document.images).map(img => img.decode()))
  })
  await page.screenshot({ path: output })
  console.log(output)
} finally {
  await browser.close()
}
