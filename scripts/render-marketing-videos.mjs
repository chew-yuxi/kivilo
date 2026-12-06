import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { chromium } from '@playwright/test'

const FPS = 30
const OUT_DIR = path.resolve('marketing/public/videos')

function dataUri(filePath, mime = 'image/jpeg') {
  return readFile(filePath).then((buf) => `data:${mime};base64,${buf.toString('base64')}`)
}

const SHARED_RUNTIME = `
const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOutCubic = (t) => {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutBack = (t) => {
  const x = clamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const seg = (t, start, dur) => clamp((t - start) / dur);
`

function wrapDoc(width, height, bg, styles, bodyHtml, renderFnBody) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: ${bg};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .stage {
    position: relative;
    width: ${width}px;
    height: ${height}px;
    background: ${bg};
    overflow: hidden;
  }
  ${styles}
</style>
</head>
<body>
<div class="stage">${bodyHtml}</div>
<script>
${SHARED_RUNTIME}
window.__renderAt = function(t) {
  ${renderFnBody}
};
window.__renderAt(0);
</script>
</body>
</html>`
}

async function buildClips() {
  const [sideboardUri, livingBeforeUri, livingAfterUri] = await Promise.all([
    dataUri(path.resolve('marketing/public/art/sideboard-inspect.jpg')),
    dataUri(path.resolve('marketing/public/staging/living-before.jpg')),
    dataUri(path.resolve('marketing/public/staging/living-after.jpg')),
  ])

  return [
    // 0. Hero ribbons (1280x720, 8.0s exact 2pi seamless loop)
    {
      slug: 'hero-ribbons',
      width: 1280,
      height: 720,
      duration: 8.0,
      posterFrame: 45,
      bg: '#141018',
      styles: `
        svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
      `,
      bodyHtml: `
        <svg viewBox="0 0 1280 720" fill="none">
          <defs>
            <linearGradient id="planeA" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#221928" />
              <stop offset="100%" stop-color="#141018" />
            </linearGradient>
          </defs>
          <rect width="1280" height="720" fill="url(#planeA)" />
          <path id="panel1" fill="#1D1622" opacity="0.95" />
          <path id="rib1" stroke="#3B5998" stroke-width="116" stroke-linecap="round" opacity="0.72" />
          <path id="rib2" stroke="#D9B694" stroke-width="102" stroke-linecap="round" opacity="0.78" />
          <path id="rib3" stroke="#397D5E" stroke-width="92" stroke-linecap="round" opacity="0.68" />
          <path id="rib4" stroke="#DB2777" stroke-width="108" stroke-linecap="round" opacity="0.76" />
          <path id="rib5" stroke="#F4C6DB" stroke-width="46" stroke-linecap="round" opacity="0.38" />
        </svg>
      `,
      renderFnBody: `
        const th = (t / 8.0) * Math.PI * 2;
        const s1 = Math.sin(th), c1 = Math.cos(th);
        const s2 = Math.sin(th + 1.4), c2 = Math.cos(th + 1.4);
        const s3 = Math.sin(th + 2.7), c3 = Math.cos(th + 2.7);

        document.getElementById('panel1').setAttribute('d',
          \`M\${-120 + 60*c1} \${240 + 40*s1} L\${840 + 50*s2} \${-80} L1420 \${420 + 60*c2} L\${420 + 40*s1} 820 Z\`
        );
        document.getElementById('rib1').setAttribute('d',
          \`M-160 \${540 + 55*s1} C \${320 + 70*c1} \${490 - 65*s2}, \${780 + 60*s3} \${340 + 55*c2}, 1440 \${210 + 50*s1}\`
        );
        document.getElementById('rib2').setAttribute('d',
          \`M-160 \${660 + 48*c2} C \${360 + 55*s1} \${590 + 60*c3}, \${860 - 60*c1} \${560 - 50*s2}, 1440 \${470 + 60*c2}\`
        );
        document.getElementById('rib3').setAttribute('d',
          \`M\${740 + 55*s2} 840 C \${860 + 50*c1} \${520 + 45*s3}, \${1040 - 40*s1} \${300 + 55*c2}, 1360 \${-110 + 45*s2}\`
        );
        document.getElementById('rib4').setAttribute('d',
          \`M\${170 + 65*c3} -120 C \${430 + 55*s2} \${260 + 50*c1}, \${740 - 45*c2} \${500 - 45*s3}, 1420 \${640 + 48*c1}\`
        );
        document.getElementById('rib5').setAttribute('d',
          \`M-140 \${360 + 44*s3} C \${340 + 50*c2} \${380 + 48*s1}, \${820 - 40*s2} \${180 + 52*c3}, 1420 \${85 + 42*s3}\`
        );
      `,
    },

    // 1. Repairs: Mediated comms between Tenant, Agent, Landlord (bg #17141C)
    {
      slug: 'repairs-mediation',
      width: 540,
      height: 720,
      duration: 4.2,
      posterFrame: 76,
      bg: '#17141C',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 278px; display: flex; flex-direction: column; gap: 18px; }
        .bubble { border-radius: 26px; padding: 18px 22px; transform-origin: center center; box-shadow: 0 18px 40px rgba(0,0,0,.32); }
        .tenant { align-self: flex-start; width: 90%; background: #FFFDF8; color: #141118; }
        .agent { align-self: center; width: 88%; background: #DB2777; color: #FFFFFF; }
        .landlord { align-self: flex-end; width: 86%; background: #DCFCE7; color: #14532D; }
        .role { display: block; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; opacity: .72; margin-bottom: 4px; }
        .msg { font-size: 23px; font-weight: 600; line-height: 1.24; letter-spacing: -0.02em; }
        .row { display: flex; align-items: center; gap: 14px; }
        .thumb { width: 52px; height: 52px; border-radius: 14px; object-fit: cover; flex-shrink: 0; border: 1px solid rgba(17,17,20,.12); }
        .chk { width: 32px; height: 32px; border-radius: 999px; background: #16A34A; color: #fff; display: grid; place-items: center; font-size: 19px; font-weight: 800; flex-shrink: 0; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div id="b1" class="bubble tenant">
            <div class="row">
              <img class="thumb" src="${livingAfterUri}" alt="" />
              <div>
                <span class="role">Tenant reported</span>
                <div class="msg">Aircon dripping</div>
              </div>
            </div>
          </div>
          <div id="b2" class="bubble agent">
            <span class="role">Agent forwarded</span>
            <div class="msg">Quote shared: S$120</div>
          </div>
          <div id="b3" class="bubble landlord">
            <div class="row">
              <div class="chk">✓</div>
              <div>
                <span class="role">Landlord</span>
                <div class="msg">Approved in 1 tap</div>
              </div>
            </div>
          </div>
        </div>
      `,
      renderFnBody: `
        const fadeOut = 1 - easeInOutCubic(seg(t, 3.6, 0.55));
        const p1 = lerp(0.95, 1.0, easeOutBack(seg(t, 0.0, 0.35))) * lerp(1.0, 0.96, 1 - fadeOut);
        const o1 = lerp(0.92, 1.0, seg(t, 0.0, 0.25)) * lerp(1.0, 0.92, 1 - fadeOut);
        document.getElementById('b1').style.opacity = o1;
        document.getElementById('b1').style.transform = \`scale(\${p1})\`;

        const e2 = easeOutBack(seg(t, 0.65, 0.55));
        const o2 = clamp(seg(t, 0.65, 0.28)) * fadeOut;
        document.getElementById('b2').style.opacity = o2;
        document.getElementById('b2').style.transform = \`translateY(\${(1 - e2) * 28}px) scale(\${lerp(0.86, 1, e2)})\`;

        const e3 = easeOutBack(seg(t, 1.55, 0.55));
        const o3 = clamp(seg(t, 1.55, 0.28)) * fadeOut;
        document.getElementById('b3').style.opacity = o3;
        document.getElementById('b3').style.transform = \`translateY(\${(1 - e3) * 28}px) scale(\${lerp(0.86, 1, e3)})\`;
      `,
    },

    // 2. Repairs: Minor repair cap split (bg #EFECE6)
    {
      slug: 'repairs-cap',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 76,
      bg: '#EFECE6',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 272px; }
        .card { background: #FFFFFF; border-radius: 28px; padding: 28px; border: 1px solid rgba(17,17,20,.08); box-shadow: 0 18px 42px rgba(17,17,20,.06); }
        .eyebrow { font-size: 15px; font-weight: 650; color: #52525B; margin-bottom: 6px; }
        .total { font-size: 68px; font-weight: 700; line-height: 1; letter-spacing: -0.04em; color: #141118; font-variant-numeric: tabular-nums; }
        .bar { margin-top: 24px; height: 64px; border-radius: 18px; overflow: hidden; display: flex; background: #E4E1DA; }
        .tenantBar { background: #141118; color: #FFFFFF; display: flex; align-items: center; padding: 0 16px; font-size: 16px; font-weight: 650; white-space: nowrap; overflow: hidden; }
        .landlordBar { background: #DB2777; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 650; white-space: nowrap; overflow: hidden; }
        .labels { display: flex; justify-content: space-between; margin-top: 14px; font-size: 15px; font-weight: 600; color: #52525B; }
        .pill { display: inline-flex; align-items: center; gap: 8px; margin-top: 22px; padding: 9px 18px; border-radius: 999px; background: #DCFCE7; color: #14532D; font-size: 16px; font-weight: 700; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="card">
            <div class="eyebrow">Contractor bill against S$200 cap</div>
            <div id="num" class="total">S$260</div>
            <div class="bar">
              <div id="tbar" class="tenantBar">Tenant S$200</div>
              <div id="lbar" class="landlordBar">S$60</div>
            </div>
            <div class="labels">
              <span>Under cap: Tenant</span>
              <span>Balance: Landlord</span>
            </div>
            <div id="pill" class="pill">✓ Settled on sight</div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const splitP = easeInOutCubic(seg(t, 0.35, 1.05)) * (1 - reset * 0.72);
        const tw = lerp(52, 76, splitP);
        const lw = lerp(0, 24, splitP);
        document.getElementById('tbar').style.width = tw + '%';
        document.getElementById('lbar').style.width = lw + '%';
        const pillP = easeOutBack(seg(t, 1.35, 0.55)) * (1 - reset);
        document.getElementById('pill').style.opacity = clamp(0.25 + pillP * 0.75);
        document.getElementById('pill').style.transform = \`scale(\${lerp(0.92, 1, pillP)})\`;
      `,
    },

    // 3. Repairs: Logged to unit with cropped dark phone (bg #FBE8F1)
    {
      slug: 'repairs-log',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 78,
      bg: '#FBE8F1',
      styles: `
        .phone { position: absolute; left: 52px; right: 52px; top: 274px; bottom: -24px; background: #141118; border-radius: 42px 42px 0 0; padding: 14px 14px 0; box-shadow: 0 24px 60px rgba(17,17,20,.25); border: 2px solid #2D2636; }
        .screen { position: relative; width: 100%; height: 100%; border-radius: 30px 30px 0 0; overflow: hidden; background: #1F1A26; }
        .screen img { width: 100%; height: 68%; object-fit: cover; display: block; opacity: .92; }
        .toast { position: absolute; top: 18px; left: 18px; right: 18px; padding: 12px 16px; border-radius: 18px; background: rgba(20,17,24,.90); border: 1px solid rgba(255,255,255,.16); color: #fff; font-size: 16px; font-weight: 600; display: flex; align-items: center; gap: 10px; }
        .chk { width: 22px; height: 22px; border-radius: 999px; background: #22C55E; color: #141118; display: grid; place-items: center; font-size: 13px; font-weight: 800; flex-shrink: 0; }
        .meta { padding: 20px 22px; color: #fff; }
        .meta strong { display: block; font-size: 22px; font-weight: 650; letter-spacing: -0.02em; }
        .meta span { display: inline-block; margin-top: 8px; padding: 6px 12px; border-radius: 999px; background: rgba(219,39,119,.24); border: 1px solid rgba(244,198,219,.35); color: #FCE7F3; font-size: 14px; font-weight: 600; }
      `,
      bodyHtml: `
        <div class="phone">
          <div class="screen">
            <img src="${livingBeforeUri}" alt="" />
            <div id="toast" class="toast"><span class="chk">✓</span><span>Saved to #08-14 timeline</span></div>
            <div class="meta">
              <strong>Living room aircon leak</strong>
              <span>Before photo &amp; invoice attached</span>
            </div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutBack(seg(t, 0.3, 0.7)) * (1 - reset * 0.85);
        document.getElementById('toast').style.transform = \`translateY(\${lerp(-18, 0, p)}px) scale(\${lerp(0.94, 1, p)})\`;
        document.getElementById('toast').style.opacity = lerp(0.55, 1, p);
      `,
    },

    // 4. Repairs: Repeat appliance fault counter (bg #FFFFFF)
    {
      slug: 'repairs-appliances',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 80,
      bg: '#FFFFFF',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .card { background: #F7F5FA; border-radius: 28px; padding: 28px; border: 1px solid rgba(17,17,20,.08); }
        .head { display: flex; justify-content: space-between; align-items: center; }
        .title { font-size: 22px; font-weight: 650; color: #141118; }
        .serial { font-size: 14px; font-weight: 600; color: #71717A; margin-top: 3px; }
        .bigRow { display: flex; align-items: baseline; gap: 16px; margin-top: 24px; }
        .count { font-size: 86px; font-weight: 700; line-height: 0.95; letter-spacing: -0.05em; color: #141118; font-variant-numeric: tabular-nums; }
        .unit { font-size: 20px; font-weight: 550; color: #52525B; line-height: 1.25; }
        .alertPill { display: inline-flex; align-items: center; gap: 8px; margin-top: 26px; padding: 11px 20px; border-radius: 999px; background: #DB2777; color: #FFFFFF; font-size: 17px; font-weight: 650; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="card">
            <div class="head">
              <div>
                <div class="title">LG Washer Dryer</div>
                <div class="serial">Serial WM-8841-SG</div>
              </div>
            </div>
            <div class="bigRow">
              <div id="cnt" class="count">1</div>
              <div class="unit">repairs logged<br/>in 12 months</div>
            </div>
            <div id="alert" class="alertPill">Landlord alerted for review</div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.4, 0.55));
        const raw = clamp(seg(t, 0.2, 1.5)) * (1 - reset);
        const n = Math.min(4, 1 + Math.floor(raw * 3.99));
        document.getElementById('cnt').textContent = String(n);
        const aP = easeOutBack(seg(t, 1.45, 0.55)) * (1 - reset);
        document.getElementById('alert').style.opacity = lerp(0.18, 1, aP);
        document.getElementById('alert').style.transform = \`translateY(\${lerp(12, 0, aP)}px) scale(\${lerp(0.92, 1, aP)})\`;
      `,
    },

    // 5. Handover: Real sideboard scuff circle + arrow markup (bg #17141C)
    {
      slug: 'handover-markup',
      width: 540,
      height: 720,
      duration: 4.2,
      posterFrame: 84,
      bg: '#17141C',
      styles: `
        .frame { position: absolute; left: 36px; right: 36px; top: 264px; height: 414px; border-radius: 26px; overflow: hidden; border: 1px solid rgba(255,255,255,.14); background: #0C0B0F; }
        svg { width: 100%; height: 100%; display: block; }
        .toast { position: absolute; top: 16px; left: 16px; right: 16px; padding: 11px 16px; border-radius: 16px; background: rgba(20,17,24,.90); border: 1px solid rgba(255,255,255,.16); color: #fff; font-size: 16px; font-weight: 600; display: flex; align-items: center; gap: 10px; }
        .chk { width: 22px; height: 22px; border-radius: 999px; background: #22C55E; color: #141118; display: grid; place-items: center; font-size: 13px; font-weight: 800; }
      `,
      bodyHtml: `
        <div class="frame">
          <svg viewBox="0 0 468 414">
            <image href="${sideboardUri}" x="-134" y="0" width="621" height="414" />
            <circle id="ring" cx="358" cy="309" r="52" fill="none" stroke="#DB2777" stroke-width="6.5" stroke-linecap="round" transform="rotate(-85 358 309)" />
            <g id="arrow" stroke="#DB2777" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none">
              <path d="M238 228 L298 272" />
              <path d="M294 252 L302 275 L278 274" />
            </g>
          </svg>
          <div id="toast" class="toast"><span class="chk">✓</span><span>Original photo preserved intact</span></div>
        </div>
      `,
      renderFnBody: `
        const circ = 2 * Math.PI * 52;
        const reset = easeInOutCubic(seg(t, 3.55, 0.6));
        const drawP = easeInOutCubic(seg(t, 0.15, 1.1)) * (1 - reset * 0.72);
        const elRing = document.getElementById('ring');
        elRing.style.strokeDasharray = circ;
        elRing.style.strokeDashoffset = circ * (1 - clamp(0.28 + drawP * 0.72));

        const arrP = easeOutBack(seg(t, 1.15, 0.5)) * (1 - reset);
        document.getElementById('arrow').style.opacity = clamp(0.2 + arrP * 0.8);
        document.getElementById('arrow').style.transform = \`scale(\${lerp(0.9, 1, arrP)})\`;

        const tP = easeOutCubic(seg(t, 1.65, 0.5)) * (1 - reset);
        document.getElementById('toast').style.opacity = lerp(0.55, 1, tP);
        document.getElementById('toast').style.transform = \`translateY(\${lerp(-14, 0, tP)}px)\`;
      `,
    },

    // 6. Handover: S$0 deposit deduction vs move-in baseline (bg #EFECE6)
    {
      slug: 'handover-baseline',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 76,
      bg: '#EFECE6',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
        .tagA { padding: 14px 16px; border-radius: 18px; background: #FFFFFF; font-size: 16px; font-weight: 650; color: #141118; text-align: center; border: 1px solid rgba(17,17,20,.08); }
        .tagB { padding: 14px 16px; border-radius: 18px; background: #141118; font-size: 16px; font-weight: 650; color: #FFFFFF; text-align: center; }
        .card { background: #FFFFFF; border-radius: 28px; padding: 30px; text-align: center; border: 1px solid rgba(17,17,20,.08); box-shadow: 0 18px 42px rgba(17,17,20,.06); }
        .num { font-size: 86px; font-weight: 700; line-height: 0.95; letter-spacing: -0.05em; color: #141118; font-variant-numeric: tabular-nums; }
        .sub { margin-top: 10px; font-size: 19px; font-weight: 550; color: #52525B; }
        .badge { display: inline-flex; align-items: center; gap: 8px; margin-top: 20px; padding: 9px 18px; border-radius: 999px; background: #DCFCE7; color: #14532D; font-size: 16px; font-weight: 700; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="row">
            <div id="a" class="tagA">Move-in Mar 25</div>
            <div id="b" class="tagB">Check-out Mar 26</div>
          </div>
          <div class="card">
            <div class="num">S$0</div>
            <div class="sub">Proposed deposit deduction</div>
            <div id="badge" class="badge">✓ Scuff already noted Day 1</div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const slide = easeOutCubic(seg(t, 0.25, 0.9)) * (1 - reset * 0.75);
        document.getElementById('a').style.transform = \`translateX(\${lerp(-12, 0, slide)}px)\`;
        document.getElementById('b').style.transform = \`translateX(\${lerp(12, 0, slide)}px)\`;
        const bP = easeOutBack(seg(t, 1.0, 0.6)) * (1 - reset);
        document.getElementById('badge').style.opacity = lerp(0.35, 1, bP);
        document.getElementById('badge').style.transform = \`scale(\${lerp(0.9, 1, bP)})\`;
      `,
    },

    // 7. Handover: Floor plan room pinning (bg #FBE8F1)
    {
      slug: 'handover-floorplan',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 80,
      bg: '#FBE8F1',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 268px; }
        .card { background: #FFFFFF; border-radius: 28px; padding: 22px; border: 1px solid rgba(219,39,119,.16); box-shadow: 0 18px 42px rgba(17,17,20,.06); }
        svg { width: 100%; height: 290px; display: block; }
        .pill { display: inline-flex; align-items: center; gap: 8px; margin-top: 14px; padding: 8px 16px; border-radius: 999px; background: #141118; color: #FFFFFF; font-size: 15px; font-weight: 600; }
        .dot { width: 10px; height: 10px; border-radius: 999px; background: #22C55E; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="card">
            <svg viewBox="0 0 420 280" fill="none">
              <rect x="14" y="14" width="392" height="252" rx="18" fill="#FAF8FC" stroke="#D4CFE0" stroke-width="3" />
              <line x1="210" y1="14" x2="210" y2="266" stroke="#D4CFE0" stroke-width="3" />
              <line x1="210" y1="145" x2="406" y2="145" stroke="#D4CFE0" stroke-width="3" />
              <text x="42" y="54" font-size="18" font-weight="600" fill="#52525B">Living</text>
              <text x="234" y="54" font-size="18" font-weight="600" fill="#52525B">Master</text>
              <text x="234" y="182" font-size="18" font-weight="600" fill="#52525B">Kitchen</text>

              <g id="pin1" transform="translate(112 150)">
                <circle r="24" fill="#DB2777" />
                <path d="M-8 0 L-2 6 L9 -7" stroke="#FFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
              </g>
              <g id="pin2" transform="translate(308 92)">
                <circle r="24" fill="#DB2777" />
                <path d="M-8 0 L-2 6 L9 -7" stroke="#FFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
              </g>
              <g id="pin3" transform="translate(308 214)">
                <circle r="24" fill="#DB2777" />
                <path d="M-8 0 L-2 6 L9 -7" stroke="#FFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
              </g>
            </svg>
            <div class="pill"><span class="dot"></span><span id="status">3 of 3 rooms reviewed</span></div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const p1 = easeOutBack(seg(t, 0.1, 0.45)) * (1 - reset * 0.7);
        const p2 = easeOutBack(seg(t, 0.75, 0.45)) * (1 - reset);
        const p3 = easeOutBack(seg(t, 1.4, 0.45)) * (1 - reset);
        const pins = [
          ['pin1', 'translate(112 150)', p1, 0.4],
          ['pin2', 'translate(308 92)', p2, 0.12],
          ['pin3', 'translate(308 214)', p3, 0.12],
        ];
        for (const [id, tr, val, baseOp] of pins) {
          const el = document.getElementById(id);
          const s = lerp(0.65, 1, val);
          el.setAttribute('transform', \`\${tr} scale(\${s})\`);
          el.setAttribute('opacity', String(lerp(baseOp, 1, val)));
        }
        const doneCount = p3 > 0.5 ? 3 : p2 > 0.5 ? 2 : 1;
        document.getElementById('status').textContent = \`\${doneCount} of 3 rooms reviewed\`;
      `,
    },

    // 8. Staging: Animated before/after wipe reveal (bg #17141C)
    {
      slug: 'staging-wipe',
      width: 540,
      height: 720,
      duration: 4.4,
      posterFrame: 92,
      bg: '#17141C',
      styles: `
        .frame { position: absolute; left: 36px; right: 36px; top: 264px; height: 414px; border-radius: 26px; overflow: hidden; border: 1px solid rgba(255,255,255,.14); background: #0C0B0F; }
        .frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
        .afterLayer { position: absolute; inset: 0; overflow: hidden; }
        .handle { position: absolute; top: 0; bottom: 0; width: 3px; background: #FFFFFF; box-shadow: 0 0 18px rgba(0,0,0,.45); }
        .knob { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 40px; height: 40px; border-radius: 999px; background: #FFFFFF; color: #141118; display: grid; place-items: center; font-size: 16px; font-weight: 800; box-shadow: 0 6px 20px rgba(0,0,0,.35); }
        .lbl { position: absolute; top: 16px; padding: 7px 14px; border-radius: 999px; font-size: 14px; font-weight: 650; }
        .lblLeft { left: 16px; background: rgba(20,17,24,.82); color: #FFFFFF; }
        .lblRight { right: 16px; background: rgba(255,255,255,.92); color: #141118; }
        .bottom { position: absolute; bottom: 16px; left: 16px; padding: 8px 14px; border-radius: 999px; background: rgba(20,17,24,.86); border: 1px solid rgba(255,255,255,.16); color: #FCE7F3; font-size: 14px; font-weight: 600; }
      `,
      bodyHtml: `
        <div class="frame">
          <img src="${livingBeforeUri}" alt="" />
          <div id="after" class="afterLayer">
            <img src="${livingAfterUri}" alt="" />
          </div>
          <div id="handle" class="handle"><div class="knob">↔</div></div>
          <div class="lbl lblLeft">Original</div>
          <div class="lbl lblRight">Modern Condo</div>
          <div class="bottom">Windows locked</div>
        </div>
      `,
      renderFnBody: `
        const pct = 50 + 34 * Math.sin((t / 4.4) * Math.PI * 2);
        document.getElementById('after').style.clipPath = \`inset(0 0 0 \${pct}%)\`;
        document.getElementById('handle').style.left = pct + '%';
      `,
    },

    // 9. Staging: Drop & Go 30-photo batch counter (bg #EFECE6)
    {
      slug: 'staging-batch',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 78,
      bg: '#EFECE6',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .deckBack { position: absolute; left: 20px; right: 20px; top: -16px; height: 48px; border-radius: 22px; background: #E3DFD6; }
        .card { position: relative; background: #FFFFFF; border-radius: 28px; padding: 28px; border: 1px solid rgba(17,17,20,.08); box-shadow: 0 18px 42px rgba(17,17,20,.06); }
        .eyebrow { font-size: 15px; font-weight: 650; color: #52525B; }
        .big { display: flex; align-items: baseline; gap: 12px; margin-top: 8px; }
        .num { font-size: 84px; font-weight: 700; line-height: 0.95; letter-spacing: -0.05em; color: #141118; font-variant-numeric: tabular-nums; }
        .lbl { font-size: 22px; font-weight: 600; color: #52525B; }
        .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px; }
        .chip { padding: 8px 14px; border-radius: 999px; background: #F5F3F9; color: #141118; font-size: 15px; font-weight: 600; }
        .hdr { display: inline-flex; margin-top: 16px; padding: 8px 16px; border-radius: 999px; background: #DB2777; color: #FFFFFF; font-size: 15px; font-weight: 650; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div id="back" class="deckBack"></div>
          <div class="card">
            <div class="eyebrow">Drop &amp; Go batch queue</div>
            <div class="big">
              <div id="cnt" class="num">30</div>
              <div class="lbl">photos</div>
            </div>
            <div class="chips">
              <span class="chip">Modern Condo</span>
              <span class="chip">Japandi</span>
              <span class="chip">Blue Sky</span>
            </div>
            <div id="hdr" class="hdr">Unlimited free HDR included</div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutCubic(seg(t, 0.15, 1.5)) * (1 - reset * 0.8);
        const count = Math.max(12, Math.round(lerp(12, 30, p)));
        document.getElementById('cnt').textContent = String(count);
        document.getElementById('back').style.transform = \`translateY(\${lerp(8, 0, p)}px) scale(\${lerp(0.95, 1, p)})\`;
        const hP = easeOutBack(seg(t, 1.1, 0.55)) * (1 - reset);
        document.getElementById('hdr').style.transform = \`scale(\${lerp(0.92, 1, hP)})\`;
      `,
    },

    // 10. Staging: Portal link engagement (bg #FFFFFF)
    {
      slug: 'staging-links',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 76,
      bg: '#FFFFFF',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .card { background: #F7F5FA; border-radius: 28px; padding: 28px; border: 1px solid rgba(17,17,20,.08); }
        .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .num { font-size: 62px; font-weight: 700; line-height: 1; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; color: #141118; }
        .numPink { color: #DB2777; }
        .lbl { margin-top: 6px; font-size: 16px; font-weight: 600; color: #52525B; }
        .sources { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
        .src { padding: 10px 18px; border-radius: 999px; background: #FFFFFF; color: #141118; font-size: 16px; font-weight: 650; border: 1px solid rgba(17,17,20,.09); box-shadow: 0 8px 20px rgba(17,17,20,.05); }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="card">
            <div class="metrics">
              <div>
                <div id="views" class="num">212</div>
                <div class="lbl">Listing views</div>
              </div>
              <div>
                <div id="inq" class="num numPink">13</div>
                <div class="lbl">Enquiries</div>
              </div>
            </div>
            <div class="sources">
              <span id="s1" class="src">PropertyGuru</span>
              <span id="s2" class="src">99.co</span>
              <span id="s3" class="src">WhatsApp</span>
            </div>
          </div>
        </div>
      `,
      renderFnBody: `
        const th = (t / 4.0) * Math.PI * 2;
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutCubic(seg(t, 0.15, 1.4)) * (1 - reset * 0.75);
        document.getElementById('views').textContent = String(Math.round(lerp(148, 212, p)));
        document.getElementById('inq').textContent = String(Math.round(lerp(6, 13, p)));
        document.getElementById('s1').style.transform = \`translateY(\${Math.sin(th)*4}px)\`;
        document.getElementById('s2').style.transform = \`translateY(\${Math.sin(th + 2.1)*4}px)\`;
        document.getElementById('s3').style.transform = \`translateY(\${Math.sin(th + 4.2)*4}px)\`;
      `,
    },

    // 11. Trust: Dual signatures + SHA-256 verification (bg #FFFDF8)
    {
      slug: 'trust-sha256',
      width: 540,
      height: 720,
      duration: 4.2,
      posterFrame: 84,
      bg: '#FFFDF8',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .doc { background: #F5F2EB; border-radius: 28px; padding: 26px; border: 1px solid rgba(17,17,20,.08); }
        .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .sigBox { background: #FFFFFF; border-radius: 20px; padding: 18px 14px 14px; border: 1px solid rgba(17,17,20,.07); }
        .sigBox svg { width: 100%; height: 70px; display: block; }
        .sigBox span { display: block; margin-top: 8px; font-size: 14px; font-weight: 650; color: #52525B; }
        .seal { display: flex; align-items: center; justify-content: space-between; margin-top: 18px; padding: 14px 18px; border-radius: 999px; background: #141118; color: #FFFFFF; font-size: 15px; font-weight: 650; }
        .sealTag { color: #F4C6DB; font-family: ui-monospace, Menlo, monospace; font-size: 14px; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="doc">
            <div class="sigs">
              <div class="sigBox">
                <svg viewBox="0 0 180 70" fill="none">
                  <path id="sigA" d="M16 48 C28 22, 42 14, 46 38 C50 56, 68 24, 82 32 C94 38, 114 26, 158 34" stroke="#141118" stroke-width="5" stroke-linecap="round" />
                </svg>
                <span>Landlord</span>
              </div>
              <div class="sigBox">
                <svg viewBox="0 0 180 70" fill="none">
                  <path id="sigB" d="M18 32 C44 16, 64 50, 82 32 C96 18, 118 46, 156 26" stroke="#141118" stroke-width="5" stroke-linecap="round" />
                </svg>
                <span>Tenant</span>
              </div>
            </div>
            <div id="seal" class="seal">
              <span>✓ SHA-256 frozen</span>
              <span class="sealTag">e4a9...7c2f</span>
            </div>
          </div>
        </div>
      `,
      renderFnBody: `
        const len = 260;
        const reset = easeInOutCubic(seg(t, 3.55, 0.6));
        const pA = easeInOutCubic(seg(t, 0.1, 0.9)) * (1 - reset * 0.72);
        const pB = easeInOutCubic(seg(t, 0.9, 0.9)) * (1 - reset * 0.78);
        const sA = document.getElementById('sigA');
        const sB = document.getElementById('sigB');
        sA.style.strokeDasharray = len;
        sA.style.strokeDashoffset = len * (1 - clamp(0.3 + pA * 0.7));
        sB.style.strokeDasharray = len;
        sB.style.strokeDashoffset = len * (1 - clamp(0.2 + pB * 0.8));
        const sealP = easeOutBack(seg(t, 1.75, 0.55)) * (1 - reset);
        document.getElementById('seal').style.transform = \`scale(\${lerp(0.95, 1, sealP)})\`;
      `,
    },

    // 12. Trust: Offline-first capture sync cascade (bg #FCF8C2)
    {
      slug: 'trust-offline',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 80,
      bg: '#FCF8C2',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; display: grid; gap: 14px; }
        .row { display: flex; align-items: center; justify-content: space-between; padding: 20px 22px; border-radius: 22px; background: #FFFFFF; box-shadow: 0 12px 28px rgba(17,17,20,.06); font-size: 20px; font-weight: 650; color: #141118; }
        .pill { padding: 7px 14px; border-radius: 999px; font-size: 14px; font-weight: 700; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="row"><span>Living wide</span><span id="p1" class="pill">Queued</span></div>
          <div class="row"><span>Scuff detail</span><span id="p2" class="pill">Queued</span></div>
          <div class="row"><span>Meter reading</span><span id="p3" class="pill">Queued</span></div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const items = [
          ['p1', 0.35],
          ['p2', 0.95],
          ['p3', 1.55],
        ];
        for (const [id, start] of items) {
          const done = clamp(seg(t, start, 0.45)) * (1 - reset) > 0.55;
          const el = document.getElementById(id);
          if (done) {
            el.textContent = '✓ Synced';
            el.style.background = '#DCFCE7';
            el.style.color = '#14532D';
          } else {
            el.textContent = 'Saved on phone';
            el.style.background = '#FEF3C7';
            el.style.color = '#92400E';
          }
        }
      `,
    },

    // 13. Trust: Continuous unit timeline across renewals (bg #FCE6EE)
    {
      slug: 'trust-timeline',
      width: 540,
      height: 720,
      duration: 4.2,
      posterFrame: 84,
      bg: '#FCE6EE',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .rail { position: absolute; left: 26px; top: 28px; width: 4px; background: #DB2777; border-radius: 4px; }
        .list { display: grid; gap: 16px; }
        .item { position: relative; margin-left: 52px; padding: 18px 20px; border-radius: 22px; background: #FFFFFF; box-shadow: 0 12px 28px rgba(17,17,20,.05); display: flex; justify-content: space-between; align-items: center; }
        .dot { position: absolute; left: -34px; width: 16px; height: 16px; border-radius: 999px; background: #DB2777; border: 3px solid #FCE6EE; }
        .item strong { display: block; font-size: 19px; font-weight: 650; color: #141118; }
        .item span { display: block; font-size: 14px; font-weight: 600; color: #52525B; margin-top: 2px; }
        .date { padding: 5px 11px; border-radius: 999px; background: #F7F5FA; color: #141118; font-size: 13px; font-weight: 700; white-space: nowrap; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div id="rail" class="rail"></div>
          <div class="list">
            <div id="i1" class="item"><span class="dot"></span><div><strong>Check-in signed</strong><span>Baseline frozen</span></div><span class="date">Mar 25</span></div>
            <div id="i2" class="item"><span class="dot"></span><div><strong>Aircon fixed</strong><span>S$120 under cap</span></div><span class="date">Jul 25</span></div>
            <div id="i3" class="item"><span class="dot"></span><div><strong>Lease renewed</strong><span>History stays linked</span></div><span class="date">Mar 26</span></div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.55, 0.6));
        const rP = easeOutCubic(seg(t, 0.15, 1.7)) * (1 - reset * 0.7);
        document.getElementById('rail').style.height = lerp(90, 265, rP) + 'px';
        for (const [id, st, minOp] of [['i1', 0.0, 0.9], ['i2', 0.65, 0.2], ['i3', 1.35, 0.2]]) {
          const p = easeOutBack(seg(t, st, 0.55)) * (1 - reset);
          const el = document.getElementById(id);
          el.style.opacity = clamp(minOp + p * (1 - minOp));
          el.style.transform = \`translateX(\${lerp(-14, 0, p)}px)\`;
        }
      `,
    },

    // 14. Trust: Private scope + 30-day Bin restore (bg #E9F5EE)
    {
      slug: 'trust-bin',
      width: 540,
      height: 720,
      duration: 4.0,
      posterFrame: 80,
      bg: '#E9F5EE',
      styles: `
        .wrap { position: absolute; left: 36px; right: 36px; top: 274px; }
        .scopePill { display: inline-flex; padding: 8px 16px; border-radius: 999px; background: #141118; color: #FFFFFF; font-size: 14px; font-weight: 650; margin-bottom: 18px; }
        .tray { position: relative; border-radius: 28px; padding: 24px; background: rgba(255,255,255,.55); border: 2px dashed rgba(20,83,45,.25); }
        .card { background: #FFFFFF; border-radius: 22px; padding: 22px; box-shadow: 0 18px 42px rgba(20,83,45,.12); border: 1px solid rgba(20,83,45,.10); }
        .card strong { display: block; font-size: 22px; font-weight: 650; color: #141118; }
        .card span { display: block; margin-top: 6px; font-size: 15px; font-weight: 550; color: #52525B; }
        .restored { display: inline-flex; align-items: center; gap: 8px; margin-top: 16px; padding: 8px 16px; border-radius: 999px; background: #DCFCE7; color: #14532D; font-size: 15px; font-weight: 700; }
        .trayLbl { margin-top: 16px; font-size: 14px; font-weight: 650; color: #14532D; text-align: center; }
      `,
      bodyHtml: `
        <div class="wrap">
          <div class="scopePill">Team &amp; Personal records separated</div>
          <div class="tray">
            <div id="card" class="card">
              <strong>Master bedroom draft</strong>
              <span>3 photos &amp; written condition notes</span>
              <div id="badge" class="restored">✓ Restored cleanly</div>
            </div>
            <div class="trayLbl">30-day Bin protection</div>
          </div>
        </div>
      `,
      renderFnBody: `
        const reset = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutBack(seg(t, 0.35, 0.9)) * (1 - reset * 0.8);
        document.getElementById('card').style.transform = \`translateY(\${lerp(18, -8, p)}px) scale(\${lerp(0.96, 1, p)})\`;
        const bP = easeOutBack(seg(t, 1.15, 0.5)) * (1 - reset);
        document.getElementById('badge').style.opacity = lerp(0.2, 1, bP);
      `,
    },
  ]
}

function runFfmpeg(args) {
  execFileSync(ffmpegPath, args, { stdio: 'pipe' })
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const filterSlugs = process.argv.slice(2)
  const allClips = await buildClips()
  const clips = filterSlugs.length > 0 ? allClips.filter((c) => filterSlugs.includes(c.slug)) : allClips
  const browser = await chromium.launch({
    headless: true,
    args: ['--force-color-profile=srgb'],
  })

  try {
    const context = await browser.newContext({ deviceScaleFactor: 1 })
    const summary = []

    for (const clip of clips) {
      const tmpDir = await mkdtemp(path.join(os.tmpdir(), `kivilo-vid-${clip.slug}-`))
      const page = await context.newPage()
      await page.setViewportSize({ width: clip.width, height: clip.height })
      const cdp = await page.context().newCDPSession(page)

      try {
        const html = wrapDoc(
          clip.width,
          clip.height,
          clip.bg,
          clip.styles,
          clip.bodyHtml,
          clip.renderFnBody,
        )
        await page.setContent(html, { waitUntil: 'load' })
        const totalFrames = Math.round(clip.duration * FPS)

        for (let i = 0; i < totalFrames; i += 1) {
          await page.evaluate((t) => window.__renderAt(t), i / FPS)
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
          const frameFile = path.join(tmpDir, `frame-${String(i + 1).padStart(4, '0')}.png`)
          await writeFile(frameFile, Buffer.from(data, 'base64'))
        }

        const framePattern = path.join(tmpDir, 'frame-%04d.png')
        const mp4Path = path.join(OUT_DIR, `${clip.slug}.mp4`)
        const webmPath = path.join(OUT_DIR, `${clip.slug}.webm`)
        const posterPath = path.join(OUT_DIR, `${clip.slug}-poster.webp`)
        const posterFrameIdx = Math.min(totalFrames, Math.max(1, clip.posterFrame + 1))
        const posterSrc = path.join(tmpDir, `frame-${String(posterFrameIdx).padStart(4, '0')}.png`)

        runFfmpeg([
          '-y',
          '-framerate',
          String(FPS),
          '-i',
          framePattern,
          '-c:v',
          'libx264',
          '-crf',
          '24',
          '-preset',
          'medium',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-an',
          mp4Path,
        ])

        runFfmpeg([
          '-y',
          '-framerate',
          String(FPS),
          '-i',
          framePattern,
          '-c:v',
          'libvpx-vp9',
          '-crf',
          '34',
          '-b:v',
          '0',
          '-row-mt',
          '1',
          '-deadline',
          'good',
          '-cpu-used',
          '2',
          '-pix_fmt',
          'yuv420p',
          '-an',
          webmPath,
        ])

        runFfmpeg(['-y', '-i', posterSrc, '-c:v', 'libwebp', '-quality', '86', posterPath])

        const [mp4Stat, webmStat, posterStat] = await Promise.all([
          stat(mp4Path),
          stat(webmPath),
          stat(posterPath),
        ])
        summary.push({
          slug: clip.slug,
          mp4KB: Math.round(mp4Stat.size / 1024),
          webmKB: Math.round(webmStat.size / 1024),
          posterKB: Math.round(posterStat.size / 1024),
        })
        console.log(
          `${clip.slug}: mp4=${Math.round(mp4Stat.size / 1024)}KB webm=${Math.round(webmStat.size / 1024)}KB poster=${Math.round(posterStat.size / 1024)}KB`,
        )
      } finally {
        await page.close()
        await rm(tmpDir, { recursive: true, force: true })
      }
    }

    await context.close()
    console.table(summary)
  } finally {
    await browser.close()
  }
}

await main()
