import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

// Render Google Play's 1024x500 feature graphic using the same visual system as kivilo.app.
const heroSplit = await readFile(new URL('../public/videos/hero-tenancy-poster.webp', import.meta.url))
const output = fileURLToPath(new URL('../../mobile/store/assets/android/feature-graphic.png', import.meta.url))
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 })
  await page.setContent(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    width: 1024px;
    height: 500px;
    overflow: hidden;
    background:
      radial-gradient(520px 360px at 95% 8%, rgba(219, 39, 119, 0.10), transparent 68%),
      radial-gradient(480px 340px at 5% 95%, rgba(124, 58, 237, 0.06), transparent 70%),
      #F6F5FA;
    color: #181520;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    display: grid;
    grid-template-columns: 444px 1fr;
    align-items: center;
    padding: 36px 44px;
    gap: 30px;
  }
  .copy {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .wordmark {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 40px;
    font-weight: 800;
    letter-spacing: -2px;
    line-height: 1;
    color: #181520;
  }
  h1 {
    margin: 26px 0 0;
    font-size: 46px;
    line-height: 1.05;
    letter-spacing: -1.8px;
    font-weight: 760;
    color: #181520;
  }
  h1 span {
    display: block;
  }
  .sub {
    margin: 18px 0 0;
    font-size: 19px;
    line-height: 1.42;
    color: #524E63;
    font-weight: 500;
    max-width: 416px;
  }
  .pillRow {
    margin-top: 24px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .freePill {
    display: inline-flex;
    align-items: center;
    background: #FFFFFF;
    border: 1px solid rgba(24, 21, 32, 0.10);
    border-radius: 999px;
    padding: 7px 14px;
    font-size: 14px;
    font-weight: 650;
    color: #181520;
    box-shadow: 0 2px 8px rgba(24, 21, 32, 0.05);
  }
  .sgPill {
    font-size: 14px;
    font-weight: 700;
    color: #DB2777;
  }
  .stage {
    background: #14121B;
    border-radius: 22px;
    padding: 11px;
    border: 1px solid rgba(24, 21, 32, 0.14);
    box-shadow: 0 22px 48px rgba(24, 21, 32, 0.18);
  }
  .frame {
    position: relative;
    width: 100%;
    height: 332px;
    border-radius: 14px;
    overflow: hidden;
    background: #14121B;
  }
  .frame img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 28% 50%;
    display: block;
  }
  .frame::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: 14px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    pointer-events: none;
  }
  .badge {
    position: absolute;
    top: 12px;
    padding: 5px 11px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 650;
    z-index: 2;
  }
  .badgeLeft {
    left: 12px;
    background: #DB2777;
    color: #FFFFFF;
  }
  .badgeRight {
    right: 12px;
    background: rgba(20, 18, 27, 0.78);
    color: #FFFFFF;
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .proof {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 11px 10px 3px;
    color: #F4F4F6;
    font-size: 13px;
    font-weight: 620;
  }
  .proofItem {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
</style></head><body>
  <div class="copy">
    <div class="wordmark">
      <svg width="40" height="40" viewBox="0 0 100 100" fill="none" aria-hidden="true">
        <rect width="100" height="100" rx="26" fill="#DB2777" />
        <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z" />
        <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z" />
      </svg>
      <span>kivilo</span>
    </div>
    <h1><span>Close the lease.</span><span>Let Kivilo run</span><span>the rest.</span></h1>
    <p class="sub">Virtual staging, signed handovers, and tenant repairs for Singapore agents.</p>
    <div class="pillRow">
      <span class="freePill">Free for 5 properties</span>
      <span class="sgPill">iOS &amp; Android</span>
    </div>
  </div>
  <div class="stage">
    <div class="frame">
      <img src="data:image/webp;base64,${heroSplit.toString('base64')}" alt="Kivilo split scene showing a virtually staged Singapore living room and the agent photographing the original room">
      <span class="badge badgeLeft">Virtually staged</span>
      <span class="badge badgeRight">Original</span>
    </div>
    <div class="proof">
      <span class="proofItem">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#F472B6" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3z" />
        </svg>
        <span>Virtual staging</span>
      </span>
      <span class="proofItem">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4ADE80" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="m8.5 12.2 2.4 2.4 4.8-5" />
        </svg>
        <span>Signed PDFs</span>
      </span>
      <span class="proofItem">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C4B5FD" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
        <span>Tenant repairs</span>
      </span>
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
