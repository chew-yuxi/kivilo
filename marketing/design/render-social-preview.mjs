import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

// Render the social card directly so it stays independent of page breakpoints.
const heroSplit = await readFile(new URL('../public/videos/hero-tenancy-poster.webp', import.meta.url))
const output = fileURLToPath(new URL('../public/opengraph-image.png', import.meta.url))
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.setContent(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background:
      radial-gradient(640px 440px at 94% 8%, rgba(219, 39, 119, 0.09), transparent 68%),
      radial-gradient(560px 420px at 6% 96%, rgba(124, 58, 237, 0.05), transparent 70%),
      #F6F5FA;
    color: #181520;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    display: grid;
    grid-template-columns: 492px 1fr;
    align-items: center;
    padding: 48px 52px;
    gap: 40px;
  }
  .copy {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .wordmark {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 46px;
    font-weight: 800;
    letter-spacing: -2.4px;
    line-height: 1;
    color: #181520;
  }
  h1 {
    margin: 34px 0 0;
    font-size: 56px;
    line-height: 1.05;
    letter-spacing: -2.2px;
    font-weight: 760;
    color: #181520;
  }
  h1 span {
    display: block;
  }
  .sub {
    margin: 22px 0 0;
    font-size: 22px;
    line-height: 1.44;
    color: #524E63;
    font-weight: 500;
    max-width: 460px;
  }
  .metaRow {
    margin-top: 34px;
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .freePill {
    display: inline-flex;
    align-items: center;
    background: #FFFFFF;
    border: 1px solid rgba(24, 21, 32, 0.10);
    border-radius: 999px;
    padding: 9px 16px;
    font-size: 16px;
    font-weight: 650;
    letter-spacing: -0.2px;
    color: #181520;
    box-shadow: 0 2px 8px rgba(24, 21, 32, 0.05);
  }
  .domainLabel {
    font-size: 17px;
    font-weight: 700;
    letter-spacing: -0.2px;
    color: #DB2777;
  }
  .stage {
    background: #14121B;
    border-radius: 26px;
    padding: 14px;
    border: 1px solid rgba(24, 21, 32, 0.14);
    box-shadow: 0 28px 60px rgba(24, 21, 32, 0.18), 0 4px 14px rgba(24, 21, 32, 0.08);
  }
  .frame {
    position: relative;
    width: 100%;
    height: 422px;
    border-radius: 17px;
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
    border-radius: 17px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    pointer-events: none;
  }
  .badge {
    position: absolute;
    top: 14px;
    padding: 6px 13px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 650;
    letter-spacing: -0.1px;
    z-index: 2;
  }
  .badgeLeft {
    left: 14px;
    background: #DB2777;
    color: #FFFFFF;
    box-shadow: 0 4px 14px rgba(219, 39, 119, 0.35);
  }
  .badgeRight {
    right: 14px;
    background: rgba(20, 18, 27, 0.78);
    color: #FFFFFF;
    border: 1px solid rgba(255, 255, 255, 0.22);
    backdrop-filter: blur(8px);
  }
  .proof {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 14px 12px 4px;
    color: #F4F4F6;
    font-size: 15px;
    font-weight: 620;
    letter-spacing: -0.15px;
  }
  .proofItem {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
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
    <h1><span>Close the lease.</span><span>Let Kivilo</span><span>run the rest.</span></h1>
    <p class="sub">Virtual staging, signed handovers, and tenant repairs for Singapore agents.</p>
    <div class="metaRow">
      <span class="freePill">Free for 2 properties</span>
      <span class="domainLabel">kivilo.app</span>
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
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F472B6" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3z" />
        </svg>
        <span>Virtual staging</span>
      </span>
      <span class="proofItem">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ADE80" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="m8.5 12.2 2.4 2.4 4.8-5" />
        </svg>
        <span>Signed PDFs</span>
      </span>
      <span class="proofItem">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C4B5FD" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
