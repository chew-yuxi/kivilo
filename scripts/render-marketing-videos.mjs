import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { chromium } from '@playwright/test'

const FPS = 60
const CONCURRENCY = 3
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

function kiviloLogoSvg(size = 86) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" fill="none">
    <rect width="100" height="100" rx="26" fill="#DB2777" />
    <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z" />
    <path fill-rule="evenodd" clip-rule="evenodd" fill="#FFFFFF" d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z" />
  </svg>`
}

function starSvg(id, size = 24, fill = '#FFFFFF') {
  return `<svg id="${id}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" style="position:absolute;pointer-events:none;">
    <path d="M12 0 L14.4 9.6 L24 12 L14.4 14.4 L12 24 L9.6 14.4 L0 12 L9.6 9.6 Z" />
  </svg>`
}

async function buildClips() {
  const [heroCondoUri, sideboardUri, livingBeforeUri, livingAfterUri, repairsScreenUri] = await Promise.all([
    dataUri(path.resolve('marketing/public/art/hero-condo-architecture.jpg')),
    dataUri(path.resolve('marketing/public/art/sideboard-inspect.jpg')),
    dataUri(path.resolve('marketing/public/staging/living-before.jpg')),
    dataUri(path.resolve('marketing/public/staging/living-after.jpg')),
    dataUri(path.resolve('marketing/public/guides/repairs-deposits.jpg')),
  ])

  return [
    // 0. Hero: Singapore condo architectural breath + sunlight sweep (1440x810, 8.0s 60fps loop)
    {
      slug: 'hero-tenancy',
      width: 1440,
      height: 810,
      duration: 8.0,
      posterFrame: 120,
      bg: '#141118',
      styles: `
        .bgWrap { position: absolute; inset: -3%; width: 106%; height: 106%; will-change: transform; }
        .bgImg { width: 100%; height: 100%; object-fit: cover; display: block; filter: brightness(.9) contrast(1.04); }
        .sunSweep { position: absolute; inset: 0; background: linear-gradient(115deg, rgba(255,214,165,0) 20%, rgba(255,222,179,.16) 46%, rgba(255,214,165,0) 72%); mix-blend-mode: screen; pointer-events: none; }
        .vignette { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 44%, rgba(20,17,24,.30) 0%, rgba(20,17,24,.68) 85%); pointer-events: none; }
      `,
      bodyHtml: `
        <div id="bgWrap" class="bgWrap"><img class="bgImg" src="${heroCondoUri}" alt="" /></div>
        <div id="sunSweep" class="sunSweep"></div>
        <div class="vignette"></div>
      `,
      renderFnBody: `
        const th = (t / 8.0) * Math.PI * 2;
        const sc = 1.028 + 0.026 * Math.sin(th - 1.57);
        const tx = Math.sin(th) * 14;
        const ty = Math.cos(th) * 6;
        document.getElementById('bgWrap').style.transform = \`translate3d(\${tx.toFixed(2)}px, \${ty.toFixed(2)}px, 0) scale(\${sc.toFixed(4)})\`;
        document.getElementById('sunSweep').style.transform = \`translate3d(\${(Math.sin(th) * 160).toFixed(1)}px, 0, 0)\`;
        document.getElementById('sunSweep').style.opacity = (0.45 + 0.35 * Math.cos(th)).toFixed(3);
      `,
    },

    // 1. Repairs: Phantom "Need help? / Sure!" speech choreography on bare #16141C
    {
      slug: 'repairs-mediation',
      width: 600,
      height: 800,
      duration: 4.2,
      posterFrame: 110,
      bg: '#16141C',
      styles: `
        .b1 { position: absolute; left: 42px; top: 306px; display: inline-flex; align-items: center; gap: 14px; background: #FFFDF8; color: #16141C; padding: 18px 26px 18px 18px; border-radius: 999px; font-size: 27px; font-weight: 600; letter-spacing: -0.02em; box-shadow: 0 22px 48px rgba(0,0,0,.35); }
        .avatar { width: 54px; height: 54px; border-radius: 999px; object-fit: cover; border: 2px solid rgba(22,20,28,.12); flex-shrink: 0; }
        .b2 { position: absolute; right: 44px; top: 432px; background: #DB2777; color: #FFFFFF; padding: 20px 30px; border-radius: 999px; font-size: 27px; font-weight: 600; letter-spacing: -0.02em; box-shadow: 0 22px 48px rgba(219,39,119,.32); }
        .b3 { position: absolute; left: 42px; top: 558px; display: inline-flex; align-items: center; gap: 14px; background: #DCFCE7; color: #14532D; padding: 20px 30px 20px 22px; border-radius: 999px; font-size: 28px; font-weight: 650; letter-spacing: -0.02em; box-shadow: 0 22px 48px rgba(0,0,0,.32); }
        .chk { width: 38px; height: 38px; border-radius: 999px; background: #16A34A; color: #FFFFFF; display: grid; place-items: center; font-size: 21px; font-weight: 800; }
      `,
      bodyHtml: `
        <div id="b1" class="b1"><img class="avatar" src="${livingAfterUri}" alt="" /><span>Aircon is dripping</span></div>
        <div id="b2" class="b2">Quote shared: S$120</div>
        <div id="b3" class="b3"><span class="chk">✓</span><span>Approved!</span></div>
        ${starSvg('s1', 26, '#F9A8D4')}
        ${starSvg('s2', 18, '#DCFCE7')}
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.55, 0.6));
        const p1 = easeOutBack(seg(t, 0.0, 0.3)) * (1 - ret * 0.25);
        const p2 = easeOutBack(seg(t, 0.35, 0.45)) * (1 - ret);
        const p3 = easeOutBack(seg(t, 0.85, 0.45)) * (1 - ret);

        document.getElementById('b1').style.transform = \`translate3d(\${lerp(-18, 0, p1)}px, 0, 0) scale(\${lerp(0.94, 1, p1)})\`;
        document.getElementById('b2').style.opacity = clamp(seg(t, 0.35, 0.2) * (1 - ret));
        document.getElementById('b2').style.transform = \`translate3d(\${lerp(34, 0, p2)}px, \${lerp(18, 0, p2)}px, 0) scale(\${lerp(0.68, 1, p2)})\`;
        document.getElementById('b3').style.opacity = clamp(seg(t, 0.85, 0.2) * (1 - ret));
        document.getElementById('b3').style.transform = \`translate3d(\${lerp(-30, 0, p3)}px, \${lerp(22, 0, p3)}px, 0) scale(\${lerp(0.66, 1, p3)})\`;

        const sp = clamp(seg(t, 1.05, 0.35)) * (1 - ret);
        const s1 = document.getElementById('s1');
        s1.style.left = '350px'; s1.style.top = '544px';
        s1.style.opacity = sp;
        s1.style.transform = \`scale(\${lerp(0.4, 1.1, sp)}) rotate(\${lerp(-20, 18, sp)}deg)\`;
        const s2 = document.getElementById('s2');
        s2.style.left = '510px'; s2.style.top = '412px';
        s2.style.opacity = sp * 0.9;
        s2.style.transform = \`scale(\${lerp(0.4, 1.0, sp)}) rotate(\${lerp(15, -20, sp)}deg)\`;
      `,
    },

    // 2. Repairs: Phantom $134 Prediction Tickets energy directly on warm stone #ECEAE3
    {
      slug: 'repairs-cap',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 138,
      bg: '#ECEAE3',
      styles: `
        .ticket { position: absolute; padding: 14px 28px; border-radius: 12px; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; box-shadow: 0 14px 32px rgba(20,17,24,.10); }
        .tDark { background: #16141C; color: #FFFFFF; }
        .tPink { background: #DB2777; color: #FFFFFF; }
        .tGreen { background: #22C55E; color: #FFFFFF; }
        .heroNum { position: absolute; left: 0; right: 0; top: 430px; text-align: center; }
        .big { font-size: 112px; font-weight: 600; line-height: 0.95; letter-spacing: -0.05em; color: #141118; font-variant-numeric: tabular-nums; }
        .sub { margin-top: 12px; font-size: 24px; font-weight: 550; color: #52525B; }
        .chkBadge { position: absolute; left: 266px; top: 344px; width: 68px; height: 68px; border-radius: 999px; background: #DB2777; color: #FFFFFF; display: grid; place-items: center; font-size: 32px; font-weight: 800; box-shadow: 0 12px 28px rgba(219,39,119,.28); }
      `,
      bodyHtml: `
        <div id="tk1" class="ticket tDark" style="left:58px;top:314px;">Tenant S$200</div>
        <div id="tk2" class="ticket tPink" style="right:52px;top:356px;">Landlord S$60</div>
        <div id="tk3" class="ticket tGreen" style="left:168px;top:670px;">Minor cap met ✓</div>
        <div id="chk" class="chkBadge">✓</div>
        <div id="hero" class="heroNum">
          <div id="big" class="big">S$200</div>
          <div class="sub">Agreed clause limit</div>
        </div>
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutBack(seg(t, 0.25, 0.85)) * (1 - ret * 0.82);
        const n = Math.round(lerp(120, 200, clamp(p)));
        document.getElementById('big').textContent = 'S$' + n;
        document.getElementById('tk1').style.transform = \`translate3d(\${lerp(24, 0, p)}px, \${lerp(24, 0, p)}px, 0) rotate(\${lerp(-2, -11, p)}deg)\`;
        document.getElementById('tk2').style.transform = \`translate3d(\${lerp(-24, 0, p)}px, \${lerp(28, 0, p)}px, 0) rotate(\${lerp(3, 12, p)}deg)\`;
        document.getElementById('tk3').style.transform = \`translate3d(0, \${lerp(-18, 0, p)}px, 0) rotate(\${lerp(0, -4, p)}deg) scale(\${lerp(0.9, 1, p)})\`;
        document.getElementById('chk').style.transform = \`scale(\${lerp(0.75, 1.06, clamp(seg(t, 0.9, 0.45))) * (1 - ret * 0.15)})\`;
      `,
    },

    // 3. Repairs: Real Kivilo #28-02 property screen inside cropped dark iPhone (#F9DCEB)
    {
      slug: 'repairs-log',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 112,
      bg: '#F9DCEB',
      styles: `
        .phone { position: absolute; left: 46px; right: 46px; top: 288px; bottom: -36px; background: #0D0C10; border-radius: 54px 54px 0 0; padding: 14px 14px 0; box-shadow: 0 30px 70px rgba(20,17,24,.28); border: 2px solid #2A2532; }
        .screen { position: relative; width: 100%; height: 100%; border-radius: 40px 40px 0 0; overflow: hidden; background: #F7F5FA; }
        .appImg { position: absolute; left: -892px; top: -46px; width: 1707px; height: 1081px; max-width: none; display: block; will-change: transform; }
        .island { position: absolute; left: 42px; right: 42px; top: 18px; padding: 12px 18px; border-radius: 999px; background: rgba(18,16,22,.92); backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,.16); color: #FFFFFF; font-size: 17px; font-weight: 600; display: flex; align-items: center; gap: 11px; box-shadow: 0 14px 30px rgba(0,0,0,.32); z-index: 3; }
        .dot { width: 26px; height: 26px; border-radius: 999px; background: #22C55E; color: #0D0C10; display: grid; place-items: center; font-size: 14px; font-weight: 800; flex-shrink: 0; }
      `,
      bodyHtml: `
        <div id="phone" class="phone">
          <div class="screen">
            <img id="appImg" class="appImg" src="${repairsScreenUri}" alt="" />
            <div id="island" class="island"><span id="dot" class="dot">✓</span><span id="txt">Saved to #28-02 record</span></div>
          </div>
          ${starSvg('st1', 26, '#FFFFFF')}
          ${starSvg('st2', 20, '#FFFFFF')}
        </div>
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        const lift = easeOutCubic(seg(t, 0.0, 0.45)) * (1 - ret * 0.2);
        document.getElementById('phone').style.transform = \`translate3d(0, \${lerp(18, 0, lift)}px, 0)\`;

        const scrollP = easeInOutCubic(seg(t, 0.25, 1.35)) * (1 - ret * 0.85);
        document.getElementById('appImg').style.transform = \`translate3d(0, \${lerp(0, -142, scrollP)}px, 0)\`;

        const pillP = easeOutBack(seg(t, 0.2, 0.5)) * (1 - ret * 0.65);
        document.getElementById('island').style.transform = \`scale(\${lerp(0.88, 1, pillP)})\`;
        const isSaving = t > 0.2 && t < 0.85;
        document.getElementById('txt').textContent = isSaving ? 'Logging aircon quote...' : 'Saved to #28-02 record';
        document.getElementById('dot').style.background = isSaving ? '#F472B6' : '#22C55E';

        const sp = clamp(seg(t, 0.9, 0.4)) * (1 - ret);
        const s1 = document.getElementById('st1');
        s1.style.right = '22px'; s1.style.top = '16px';
        s1.style.opacity = sp; s1.style.transform = \`scale(\${lerp(0.3, 1, sp)}) rotate(\${lerp(-25, 20, sp)}deg)\`;
        const s2 = document.getElementById('st2');
        s2.style.left = '24px'; s2.style.top = '112px';
        s2.style.opacity = sp * 0.85; s2.style.transform = \`scale(\${lerp(0.3, 1, sp)})\`;
      `,
    },

    // 4. Repairs: Phantom Send/Receive luminous gradient mesh + frosted 3D glass tiles (#261729)
    {
      slug: 'repairs-appliances',
      width: 600,
      height: 800,
      duration: 4.4,
      posterFrame: 110,
      bg: '#261729',
      styles: `
        .mesh { position: absolute; inset: 0; background: radial-gradient(circle at 75% 75%, rgba(219,39,119,.72) 0%, rgba(123,43,85,.45) 42%, rgba(38,23,41,0) 75%), radial-gradient(circle at 22% 52%, rgba(217,139,180,.55) 0%, rgba(38,23,41,0) 60%); }
        .glass { position: absolute; width: 340px; padding: 24px 26px; border-radius: 26px; background: rgba(255,255,255,.15); backdrop-filter: blur(22px); border: 1px solid rgba(255,255,255,.28); color: #FFFFFF; box-shadow: 0 24px 50px rgba(0,0,0,.28); }
        .glass small { display: block; font-size: 14px; font-weight: 650; text-transform: uppercase; letter-spacing: .06em; color: #F9A8D4; }
        .glass strong { display: block; font-size: 28px; font-weight: 600; margin-top: 4px; letter-spacing: -0.02em; }
        .glass span { display: block; margin-top: 6px; font-size: 17px; color: #F4F4F5; }
        .coin { position: absolute; right: 54px; bottom: 84px; width: 156px; height: 156px; border-radius: 999px; background: #FCE7F3; border: 7px solid #DB2777; color: #16141C; display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: 0 24px 52px rgba(0,0,0,.35); }
        .coinNum { font-size: 64px; font-weight: 800; line-height: .95; letter-spacing: -0.05em; }
        .coinLbl { font-size: 14px; font-weight: 700; text-transform: uppercase; color: #9D174D; margin-top: 4px; }
      `,
      bodyHtml: `
        <div id="mesh" class="mesh"></div>
        <div id="g1" class="glass" style="left:72px;top:308px;"><small>Appliance 01</small><strong>Mitsubishi Aircon</strong><span>1 fix in 12 months</span></div>
        <div id="g2" class="glass" style="left:46px;top:468px;"><small>Threshold alert</small><strong>LG Washer Dryer</strong><span>Landlord notified</span></div>
        <div id="coin" class="coin"><span class="coinNum">4x</span><span class="coinLbl">in 12m</span></div>
        ${starSvg('sp1', 26, '#FDE047')}
        ${starSvg('sp2', 18, '#FFFFFF')}
      `,
      renderFnBody: `
        const th = (t / 4.4) * Math.PI * 2;
        document.getElementById('mesh').style.transform = \`translate3d(\${Math.sin(th)*18}px, \${Math.cos(th)*14}px, 0) scale(\${1 + 0.06*Math.sin(th)})\`;
        document.getElementById('g1').style.transform = \`translate3d(0, \${Math.sin(th)*8}px, 0) rotate(\${-4 + Math.sin(th)*1.5}deg)\`;
        document.getElementById('g2').style.transform = \`translate3d(0, \${Math.cos(th)*9}px, 0) rotate(\${-2 + Math.cos(th)*1.5}deg)\`;
        document.getElementById('coin').style.transform = \`translate3d(0, \${Math.sin(th+1.2)*10}px, 0) rotate(\${8 + Math.sin(th)*6}deg)\`;
        const s1 = document.getElementById('sp1');
        s1.style.left = '432px'; s1.style.top = '454px';
        s1.style.opacity = (0.45 + 0.55 * Math.abs(Math.sin(th))).toFixed(2);
        s1.style.transform = \`scale(\${(0.75 + 0.3 * Math.sin(th)).toFixed(2)}) rotate(\${(t * 45).toFixed(1)}deg)\`;
        const s2 = document.getElementById('sp2');
        s2.style.left = '60px'; s2.style.top = '658px';
        s2.style.opacity = (0.4 + 0.55 * Math.abs(Math.cos(th))).toFixed(2);
      `,
    },

    // 5. Handover: Full-bleed edge-to-edge sideboard scuff + animated marker circle + arrow
    {
      slug: 'handover-markup',
      width: 600,
      height: 800,
      duration: 4.2,
      posterFrame: 146,
      bg: '#16141C',
      styles: `
        .wrap { position: absolute; left: 0; right: 0; top: 256px; bottom: 0; overflow: hidden; }
        svg { width: 100%; height: 100%; display: block; }
        .topFade { position: absolute; left: 0; right: 0; top: 0; height: 92px; background: linear-gradient(180deg, #16141C 0%, rgba(22,20,28,0) 100%); pointer-events: none; }
        .toast { position: absolute; bottom: 26px; left: 26px; padding: 12px 20px; border-radius: 999px; background: rgba(22,20,28,.88); backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,.18); color: #FFFFFF; font-size: 17px; font-weight: 600; display: inline-flex; align-items: center; gap: 10px; box-shadow: 0 14px 32px rgba(0,0,0,.35); }
        .chk { width: 24px; height: 24px; border-radius: 999px; background: #22C55E; color: #16141C; display: grid; place-items: center; font-size: 14px; font-weight: 800; }
      `,
      bodyHtml: `
        <div class="wrap">
          <svg viewBox="0 0 600 544">
            <image href="${sideboardUri}" x="-185" y="0" width="816" height="544" />
            <circle id="ring" cx="460" cy="406" r="64" fill="none" stroke="#FFFFFF" stroke-width="11" stroke-linecap="round" transform="rotate(-85 460 406)" />
            <circle id="ringPink" cx="460" cy="406" r="64" fill="none" stroke="#DB2777" stroke-width="7" stroke-linecap="round" transform="rotate(-85 460 406)" />
            <g id="arrow" stroke-linecap="round" stroke-linejoin="round" fill="none">
              <path d="M312 300 L388 358" stroke="#FFFFFF" stroke-width="10" />
              <path d="M384 334 L394 362 L364 361" stroke="#FFFFFF" stroke-width="10" />
              <path d="M312 300 L388 358" stroke="#DB2777" stroke-width="6" />
              <path d="M384 334 L394 362 L364 361" stroke="#DB2777" stroke-width="6" />
            </g>
          </svg>
          <div class="topFade"></div>
          <div id="toast" class="toast"><span class="chk">✓</span><span>Original kept clean</span></div>
        </div>
      `,
      renderFnBody: `
        const circ = 2 * Math.PI * 64;
        const ret = easeInOutCubic(seg(t, 3.55, 0.6));
        const drawP = easeInOutCubic(seg(t, 0.15, 1.05)) * (1 - ret * 0.72);
        const offset = circ * (1 - clamp(0.28 + drawP * 0.72));
        for (const id of ['ring', 'ringPink']) {
          const el = document.getElementById(id);
          el.style.strokeDasharray = circ;
          el.style.strokeDashoffset = offset;
        }
        const arrP = easeOutBack(seg(t, 1.1, 0.5)) * (1 - ret);
        document.getElementById('arrow').style.opacity = clamp(0.2 + arrP * 0.8);
        document.getElementById('toast').style.transform = \`translate3d(0, \${lerp(12, 0, easeOutBack(seg(t, 1.4, 0.5)) * (1 - ret))}px, 0)\`;
      `,
    },

    // 6. Handover: Overlapping date tiles -> giant bold S$0 deposit proof on #F3F0E8
    {
      slug: 'handover-baseline',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 110,
      bg: '#F3F0E8',
      styles: `
        .pillA { position: absolute; left: 54px; top: 306px; padding: 15px 26px; border-radius: 999px; background: #FFFFFF; color: #16141C; font-size: 22px; font-weight: 650; box-shadow: 0 14px 30px rgba(20,17,24,.08); }
        .pillB { position: absolute; right: 54px; top: 306px; padding: 15px 26px; border-radius: 999px; background: #16141C; color: #FFFFFF; font-size: 22px; font-weight: 650; box-shadow: 0 14px 30px rgba(20,17,24,.12); }
        .center { position: absolute; left: 0; right: 0; top: 416px; text-align: center; }
        .big { font-size: 132px; font-weight: 650; line-height: 0.92; letter-spacing: -0.055em; color: #141118; }
        .sub { margin-top: 10px; font-size: 25px; font-weight: 550; color: #52525B; }
        .tagGreen { position: absolute; left: 138px; top: 672px; padding: 14px 26px; border-radius: 999px; background: #DCFCE7; color: #14532D; font-size: 22px; font-weight: 700; box-shadow: 0 14px 30px rgba(20,83,45,.10); }
      `,
      bodyHtml: `
        <div id="pa" class="pillA">Move-in Mar 25</div>
        <div id="pb" class="pillB">Check-out Mar 26</div>
        <div id="ctr" class="center">
          <div class="big">S$0</div>
          <div class="sub">Proposed deposit deduction</div>
        </div>
        <div id="tg" class="tagGreen">✓ Scuff already noted Day 1</div>
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutBack(seg(t, 0.08, 0.52)) * (1 - ret * 0.78);
        const b = easeOutBack(seg(t, 0.45, 0.45)) * (1 - ret * 0.78);
        document.getElementById('pa').style.transform = \`translate3d(\${lerp(-22, 16, p)}px, 0, 0) rotate(\${lerp(0, -4, p)}deg)\`;
        document.getElementById('pb').style.transform = \`translate3d(\${lerp(22, -16, p)}px, 0, 0) rotate(\${lerp(0, 4, p)}deg)\`;
        document.getElementById('ctr').style.transform = \`scale(\${lerp(0.9, 1, clamp(b))})\`;
        document.getElementById('tg').style.transform = \`translate3d(0, \${lerp(18, 0, b)}px, 0) scale(\${lerp(0.9, 1, b)})\`;
      `,
    },

    // 7. Handover: Kivilo authentic room pin pills on tilted floor plan (#FADCEB)
    {
      slug: 'handover-floorplan',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 112,
      bg: '#FADCEB',
      styles: `
        svg { position: absolute; left: 40px; top: 300px; width: 520px; height: 420px; overflow: visible; }
        .badge { position: absolute; left: 146px; bottom: 54px; padding: 13px 26px; border-radius: 999px; background: #16141C; color: #FFFFFF; font-size: 20px; font-weight: 600; display: inline-flex; align-items: center; gap: 10px; box-shadow: 0 18px 36px rgba(22,20,28,.22); }
        .dot { width: 11px; height: 11px; border-radius: 999px; background: #4ADE80; }
      `,
      bodyHtml: `
        <svg viewBox="0 0 520 420" fill="none">
          <g id="plan" transform="rotate(-3 260 200)">
            <rect x="24" y="38" width="472" height="304" rx="30" fill="#FFFDF9" stroke="#F0B8D4" stroke-width="4" />
            <line x1="252" y1="38" x2="252" y2="342" stroke="#E9DCE4" stroke-width="4" />
            <line x1="252" y1="190" x2="496" y2="190" stroke="#E9DCE4" stroke-width="4" />
            <g id="pin1" transform="translate(138 188)">
              <rect x="-86" y="-24" width="172" height="48" rx="24" fill="#FFFFFF" stroke="#16A34A" stroke-width="3" />
              <path d="M-64 1 L-58 7 L-47 -6" stroke="#16A34A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
              <text x="-34" y="6" font-size="18" font-weight="700" fill="#14532D">Living room</text>
            </g>
            <g id="pin2" transform="translate(374 114)">
              <rect x="-98" y="-24" width="196" height="48" rx="24" fill="#FFFFFF" stroke="#DB2777" stroke-width="3" />
              <text x="-80" y="6" font-size="17" font-weight="700" fill="#9D174D">Master bed</text>
              <circle cx="70" cy="0" r="14" fill="#DB2777" />
              <text x="65" y="5" font-size="15" font-weight="800" fill="#FFFFFF">3</text>
            </g>
            <g id="pin3" transform="translate(374 266)">
              <rect x="-78" y="-24" width="156" height="48" rx="24" fill="#FFFFFF" stroke="#16A34A" stroke-width="3" />
              <path d="M-56 1 L-50 7 L-39 -6" stroke="#16A34A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
              <text x="-26" y="6" font-size="18" font-weight="700" fill="#14532D">Kitchen</text>
            </g>
          </g>
        </svg>
        <div class="badge"><span class="dot"></span><span id="txt">3 of 3 rooms pinned &amp; checked</span></div>
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        const p1 = easeOutBack(seg(t, 0.05, 0.35)) * (1 - ret * 0.65);
        const p2 = easeOutBack(seg(t, 0.35, 0.38)) * (1 - ret);
        const p3 = easeOutBack(seg(t, 0.68, 0.38)) * (1 - ret);
        for (const [id, x, y, val] of [
          ['pin1', 138, 188, p1],
          ['pin2', 374, 114, p2],
          ['pin3', 374, 266, p3],
        ]) {
          const el = document.getElementById(id);
          const s = lerp(0.55, 1, val);
          el.setAttribute('transform', \`translate(\${x} \${(y - (1 - clamp(val)) * 28).toFixed(1)}) scale(\${s.toFixed(3)})\`);
          el.setAttribute('opacity', String(lerp(0.2, 1, val)));
        }
        const n = p3 > 0.55 ? 3 : p2 > 0.55 ? 2 : 1;
        document.getElementById('txt').textContent = \`\${n} of 3 rooms pinned & checked\`;
      `,
    },

    // 8. Staging: Full-bleed edge-to-edge live apartment wipe (#16141C)
    {
      slug: 'staging-wipe',
      width: 600,
      height: 800,
      duration: 4.4,
      posterFrame: 170,
      bg: '#16141C',
      styles: `
        .wrap { position: absolute; left: 0; right: 0; top: 256px; bottom: 0; overflow: hidden; }
        .wrap img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
        .afterLayer { position: absolute; inset: 0; overflow: hidden; }
        .topFade { position: absolute; left: 0; right: 0; top: 0; height: 90px; background: linear-gradient(180deg, #16141C 0%, rgba(22,20,28,0) 100%); pointer-events: none; }
        .handle { position: absolute; top: 0; bottom: 0; width: 3px; background: #FFFFFF; box-shadow: 0 0 22px rgba(0,0,0,.55); }
        .knob { position: absolute; top: 52%; left: 50%; transform: translate(-50%, -50%); width: 46px; height: 46px; border-radius: 999px; background: #FFFFFF; color: #16141C; display: grid; place-items: center; font-size: 18px; font-weight: 800; box-shadow: 0 10px 26px rgba(0,0,0,.4); }
        .lblLeft { position: absolute; top: 38px; left: 26px; padding: 8px 16px; border-radius: 999px; background: rgba(22,20,28,.82); color: #FFFFFF; font-size: 15px; font-weight: 600; }
        .lblRight { position: absolute; top: 38px; right: 26px; padding: 8px 16px; border-radius: 999px; background: rgba(255,255,255,.94); color: #16141C; font-size: 15px; font-weight: 650; }
        .bottom { position: absolute; bottom: 26px; left: 26px; padding: 9px 18px; border-radius: 999px; background: rgba(22,20,28,.88); border: 1px solid rgba(255,255,255,.18); color: #FCE7F3; font-size: 15px; font-weight: 600; }
      `,
      bodyHtml: `
        <div class="wrap">
          <img src="${livingBeforeUri}" alt="" />
          <div id="after" class="afterLayer"><img src="${livingAfterUri}" alt="" /></div>
          <div class="topFade"></div>
          <div id="handle" class="handle"><div class="knob">↔</div></div>
          <div class="lblLeft">Original</div>
          <div class="lblRight">Modern Condo</div>
          <div class="bottom">Windows &amp; scale locked</div>
        </div>
      `,
      renderFnBody: `
        const pct = 50 + 34 * Math.sin((t / 4.4) * Math.PI * 2);
        document.getElementById('after').style.clipPath = \`inset(0 0 0 \${pct}%)\`;
        document.getElementById('handle').style.left = pct + '%';
      `,
    },

    // 9. Staging: Phantom "Traders/Apps/Tokens" radial burst around central Kivilo mark (#18141E)
    {
      slug: 'staging-batch',
      width: 600,
      height: 800,
      duration: 4.2,
      posterFrame: 132,
      bg: '#18141E',
      styles: `
        .geo { position: absolute; pointer-events: none; }
        .center { position: absolute; left: 247px; top: 472px; filter: drop-shadow(0 22px 44px rgba(219,39,119,.32)); }
        .pill { position: absolute; padding: 15px 24px; border-radius: 999px; background: #FFFDF8; color: #16141C; font-size: 22px; font-weight: 650; letter-spacing: -0.02em; box-shadow: 0 18px 40px rgba(0,0,0,.38); white-space: nowrap; }
        .pillPink { background: #DB2777; color: #FFFFFF; }
      `,
      bodyHtml: `
        <svg class="geo" viewBox="0 0 600 800" width="600" height="800" fill="none">
          <ellipse id="elBlue" cx="176" cy="670" rx="116" ry="52" fill="#3B82F6" transform="rotate(-38 176 670)" />
          <ellipse id="elRose" cx="424" cy="596" rx="54" ry="28" fill="#F9A8D4" transform="rotate(28 424 596)" />
          <circle id="elGold" cx="152" cy="518" r="36" fill="#FACC15" />
          <path id="bolt" d="M312 310 L356 320 L330 374 L360 384 L298 446 L316 392 L286 382 Z" fill="#FACC15" />
        </svg>
        <div id="logo" class="center">${kiviloLogoSvg(106)}</div>
        <div id="p1" class="pill" style="left:70px;top:418px;">30 photos</div>
        <div id="p2" class="pill" style="right:62px;top:372px;">Modern Condo</div>
        <div id="p3" class="pill pillPink" style="right:68px;top:636px;">Free HDR</div>
        <div id="p4" class="pill" style="left:66px;top:628px;">Japandi</div>
        ${starSvg('sb1', 26, '#A78BFA')}
        ${starSvg('sb2', 20, '#FFFFFF')}
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.55, 0.6));
        const b = easeOutBack(seg(t, 0.25, 0.85)) * (1 - ret * 0.78);
        document.getElementById('logo').style.transform = \`scale(\${lerp(0.88, 1.06, b)})\`;
        document.getElementById('p1').style.transform = \`translate3d(\${lerp(36, 0, b)}px, \${lerp(24, 0, b)}px, 0) rotate(\${lerp(-4, -14, b)}deg)\`;
        document.getElementById('p2').style.transform = \`translate3d(\${lerp(-36, 0, b)}px, \${lerp(24, 0, b)}px, 0) rotate(\${lerp(4, 12, b)}deg)\`;
        document.getElementById('p3').style.transform = \`translate3d(\${lerp(-32, 0, b)}px, \${lerp(-24, 0, b)}px, 0) rotate(\${lerp(-2, -10, b)}deg)\`;
        document.getElementById('p4').style.transform = \`translate3d(\${lerp(28, 0, b)}px, \${lerp(-20, 0, b)}px, 0) rotate(\${lerp(3, 14, b)}deg)\`;

        const s1 = document.getElementById('sb1');
        s1.style.left = '92px'; s1.style.top = '344px';
        s1.style.opacity = b; s1.style.transform = \`scale(\${lerp(0.5, 1.1, b)}) rotate(\${lerp(0, 30, b)}deg)\`;
        const s2 = document.getElementById('sb2');
        s2.style.right = '86px'; s2.style.top = '520px';
        s2.style.opacity = b; s2.style.transform = \`scale(\${lerp(0.5, 1, b)})\`;
      `,
    },

    // 10. Staging: Direct on warm buttercream #FCF7B8 with bold kinetic metrics & floating pills
    {
      slug: 'staging-links',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 136,
      bg: '#FCF7B8',
      styles: `
        .nums { position: absolute; left: 48px; right: 48px; top: 326px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .big { font-size: 96px; font-weight: 650; line-height: .95; letter-spacing: -0.055em; color: #16141C; font-variant-numeric: tabular-nums; }
        .bigPink { color: #DB2777; }
        .lbl { margin-top: 8px; font-size: 20px; font-weight: 600; color: #52525B; }
        .pill { position: absolute; padding: 15px 26px; border-radius: 999px; background: #FFFFFF; color: #16141C; font-size: 21px; font-weight: 650; box-shadow: 0 16px 34px rgba(22,20,28,.08); }
      `,
      bodyHtml: `
        <div class="nums">
          <div><div id="v" class="big">212</div><div class="lbl">Listing views</div></div>
          <div><div id="inq" class="big bigPink">13</div><div class="lbl">Enquiries</div></div>
        </div>
        <div id="s1" class="pill" style="left:50px;top:548px;">PropertyGuru</div>
        <div id="s2" class="pill" style="right:60px;top:534px;">99.co</div>
        <div id="s3" class="pill" style="left:118px;top:646px;">WhatsApp</div>
        <div id="s4" class="pill" style="right:62px;top:648px;background:#16141C;color:#FFF;">5 min MRT</div>
      `,
      renderFnBody: `
        const th = (t / 4.0) * Math.PI * 2;
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutCubic(seg(t, 0.15, 1.4)) * (1 - ret * 0.72);
        document.getElementById('v').textContent = String(Math.round(lerp(144, 212, p)));
        document.getElementById('inq').textContent = String(Math.round(lerp(5, 13, p)));
        document.getElementById('s1').style.transform = \`translate3d(0, \${Math.sin(th)*7}px, 0) rotate(-4deg)\`;
        document.getElementById('s2').style.transform = \`translate3d(0, \${Math.sin(th+1.6)*7}px, 0) rotate(6deg)\`;
        document.getElementById('s3').style.transform = \`translate3d(0, \${Math.sin(th+3.1)*7}px, 0) rotate(3deg)\`;
        document.getElementById('s4').style.transform = \`translate3d(0, \${Math.sin(th+4.7)*7}px, 0) rotate(-3deg)\`;
      `,
    },

    // 11. Trust: Calligraphic dual signatures + rotating pink rosette directly on warm ivory #FFFDF7
    {
      slug: 'trust-sha256',
      width: 600,
      height: 800,
      duration: 4.2,
      posterFrame: 152,
      bg: '#FFFDF7',
      styles: `
        .sigs { position: absolute; left: 42px; right: 42px; top: 320px; display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
        .sigBlock { background: #F4EFE6; border-radius: 26px; padding: 26px 20px 18px; }
        .sigBlock svg { width: 100%; height: 92px; display: block; }
        .sigBlock span { display: block; margin-top: 10px; font-size: 16px; font-weight: 650; color: #52525B; }
        .rosette { position: absolute; left: 238px; top: 534px; width: 124px; height: 124px; }
        .sealPill { position: absolute; left: 108px; right: 108px; bottom: 52px; padding: 15px 22px; border-radius: 999px; background: #16141C; color: #FFFFFF; font-size: 18px; font-weight: 650; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 18px 36px rgba(22,20,28,.16); }
        .hash { color: #F9A8D4; font-family: ui-monospace, Menlo, monospace; font-size: 15px; }
      `,
      bodyHtml: `
        <div class="sigs">
          <div class="sigBlock">
            <svg viewBox="0 0 180 80" fill="none">
              <path id="sigA" d="M16 56 C28 24, 46 14, 52 44 C56 64, 76 26, 92 36 C106 44, 128 28, 164 38" stroke="#16141C" stroke-width="6.5" stroke-linecap="round" />
            </svg>
            <span>Landlord</span>
          </div>
          <div class="sigBlock">
            <svg viewBox="0 0 180 80" fill="none">
              <path id="sigB" d="M18 36 C48 16, 68 58, 88 36 C104 18, 126 52, 162 28" stroke="#16141C" stroke-width="6.5" stroke-linecap="round" />
            </svg>
            <span>Tenant</span>
          </div>
        </div>
        <svg id="ros" class="rosette" viewBox="0 0 100 100" fill="none">
          <circle cx="50" cy="50" r="44" fill="#DB2777" />
          <path d="M33 51 L45 63 L69 37" stroke="#FFF" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <div id="pill" class="sealPill"><span>SHA-256 verified</span><span class="hash">e4a9...7c2f</span></div>
      `,
      renderFnBody: `
        const len = 280;
        const ret = easeInOutCubic(seg(t, 3.55, 0.6));
        const pA = easeInOutCubic(seg(t, 0.08, 0.85)) * (1 - ret * 0.72);
        const pB = easeInOutCubic(seg(t, 0.85, 0.85)) * (1 - ret * 0.78);
        const sA = document.getElementById('sigA');
        const sB = document.getElementById('sigB');
        sA.style.strokeDasharray = len;
        sA.style.strokeDashoffset = len * (1 - clamp(0.28 + pA * 0.72));
        sB.style.strokeDasharray = len;
        sB.style.strokeDashoffset = len * (1 - clamp(0.22 + pB * 0.78));
        const rP = easeOutBack(seg(t, 1.55, 0.55)) * (1 - ret * 0.82);
        document.getElementById('ros').style.transform = \`scale(\${lerp(0.75, 1.05, rP)}) rotate(\${lerp(-14, 6, rP)}deg)\`;
        document.getElementById('pill').style.transform = \`translate3d(0, \${lerp(12, 0, rP)}px, 0)\`;
      `,
    },

    // 12. Trust: Signal waves blooming + floating queue pills on buttercream #FCF9BE
    {
      slug: 'trust-offline',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 110,
      bg: '#FCF9BE',
      styles: `
        svg.waves { position: absolute; left: 196px; top: 288px; width: 208px; height: 140px; }
        .row { position: absolute; left: 48px; right: 48px; padding: 20px 26px; border-radius: 999px; background: #FFFFFF; display: flex; align-items: center; justify-content: space-between; font-size: 22px; font-weight: 650; color: #16141C; box-shadow: 0 14px 30px rgba(22,20,28,.07); }
        .pill { padding: 7px 16px; border-radius: 999px; font-size: 16px; font-weight: 700; }
      `,
      bodyHtml: `
        <svg class="waves" viewBox="0 0 200 130" fill="none">
          <circle cx="100" cy="108" r="14" fill="#16A34A" />
          <path id="w1" d="M68 84 A44 44 0 0 1 132 84" stroke="#16A34A" stroke-width="11" stroke-linecap="round" />
          <path id="w2" d="M44 60 A78 78 0 0 1 156 60" stroke="#16A34A" stroke-width="11" stroke-linecap="round" />
          <path id="w3" d="M20 36 A112 112 0 0 1 180 36" stroke="#16A34A" stroke-width="11" stroke-linecap="round" />
        </svg>
        <div class="row" style="top:450px;"><span>Living wide</span><span id="p1" class="pill">Queued</span></div>
        <div class="row" style="top:548px;"><span>Scuff detail</span><span id="p2" class="pill">Queued</span></div>
        <div class="row" style="top:646px;"><span>Meter reading</span><span id="p3" class="pill">Queued</span></div>
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        for (const [id, st] of [['w1', 0.05], ['w2', 0.25], ['w3', 0.45]]) {
          const p = clamp(seg(t, st, 0.3)) * (1 - ret * 0.65);
          document.getElementById(id).style.opacity = (0.2 + p * 0.8).toFixed(2);
        }
        for (const [id, st] of [['p1', 0.25], ['p2', 0.55], ['p3', 0.85]]) {
          const done = clamp(seg(t, st, 0.3)) * (1 - ret) > 0.55;
          const el = document.getElementById(id);
          el.textContent = done ? '✓ Synced' : 'On phone';
          el.style.background = done ? '#DCFCE7' : '#FEF3C7';
          el.style.color = done ? '#14532D' : '#92400E';
        }
      `,
    },

    // 13. Trust: Phantom breathing gradient mesh + frosted 3D timeline pills (#2A192D)
    {
      slug: 'trust-timeline',
      width: 600,
      height: 800,
      duration: 4.4,
      posterFrame: 112,
      bg: '#2A192D',
      styles: `
        .mesh { position: absolute; inset: 0; background: radial-gradient(circle at 26% 74%, rgba(219,39,119,.65) 0%, rgba(42,25,45,0) 60%), radial-gradient(circle at 78% 42%, rgba(244,198,219,.45) 0%, rgba(42,25,45,0) 58%); }
        .item { position: absolute; left: 48px; right: 48px; padding: 20px 26px; border-radius: 26px; background: rgba(255,255,255,.15); backdrop-filter: blur(22px); border: 1px solid rgba(255,255,255,.26); color: #FFFFFF; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 20px 44px rgba(0,0,0,.26); }
        .item strong { display: block; font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
        .item small { display: block; margin-top: 3px; font-size: 16px; color: #FCE7F3; }
        .date { padding: 8px 16px; border-radius: 999px; background: #FFFDF8; color: #16141C; font-size: 16px; font-weight: 700; white-space: nowrap; }
      `,
      bodyHtml: `
        <div id="mesh" class="mesh"></div>
        <div id="t1" class="item" style="top:312px;"><div><strong>Check-in signed</strong><small>Day 1 proof locked</small></div><span class="date">Mar 25</span></div>
        <div id="t2" class="item" style="top:454px;"><div><strong>Aircon fixed</strong><small>S$120 under minor cap</small></div><span class="date">Jul 25</span></div>
        <div id="t3" class="item" style="top:596px;"><div><strong>Lease renewed</strong><small>Same history carries on</small></div><span class="date">Mar 26</span></div>
        ${starSvg('ts1', 24, '#FCE7F3')}
      `,
      renderFnBody: `
        const th = (t / 4.4) * Math.PI * 2;
        document.getElementById('mesh').style.transform = \`translate3d(\${Math.sin(th)*18}px, \${Math.cos(th)*14}px, 0) scale(\${1 + 0.05*Math.sin(th)})\`;
        document.getElementById('t1').style.transform = \`translate3d(0, \${Math.sin(th)*6}px, 0) rotate(\${-2 + Math.sin(th)*1.2}deg)\`;
        document.getElementById('t2').style.transform = \`translate3d(0, \${Math.sin(th+1.9)*7}px, 0) rotate(\${2 + Math.cos(th)*1.2}deg)\`;
        document.getElementById('t3').style.transform = \`translate3d(0, \${Math.sin(th+3.8)*6}px, 0) rotate(\${-1.5 + Math.sin(th+1)*1.2}deg)\`;
        const s = document.getElementById('ts1');
        s.style.right = '56px'; s.style.top = '286px';
        s.style.opacity = (0.45 + 0.55 * Math.abs(Math.cos(th))).toFixed(2);
      `,
    },

    // 14. Trust: Tactile mint Bin rescue folder springing draft upward (#DFF5E8)
    {
      slug: 'trust-bin',
      width: 600,
      height: 800,
      duration: 4.0,
      posterFrame: 138,
      bg: '#DFF5E8',
      styles: `
        .scope { position: absolute; left: 104px; top: 302px; padding: 11px 22px; border-radius: 999px; background: #16141C; color: #FFFFFF; font-size: 18px; font-weight: 600; }
        .card { position: absolute; left: 56px; right: 56px; top: 414px; background: #FFFFFF; border-radius: 30px; padding: 28px; box-shadow: 0 24px 52px rgba(20,83,45,.15); }
        .card strong { display: block; font-size: 27px; font-weight: 650; color: #16141C; letter-spacing: -0.02em; }
        .card span { display: block; margin-top: 8px; font-size: 18px; color: #52525B; }
        .badge { display: inline-flex; margin-top: 20px; padding: 10px 20px; border-radius: 999px; background: #DCFCE7; color: #14532D; font-size: 18px; font-weight: 700; }
        .pocket { position: absolute; left: 32px; right: 32px; bottom: -24px; height: 132px; border-radius: 36px 36px 0 0; background: #BDE5CE; border-top: 2px solid #9BD4B4; display: flex; align-items: center; justify-content: center; font-size: 19px; font-weight: 700; color: #14532D; }
      `,
      bodyHtml: `
        <div class="scope">Team &amp; Personal scopes separate</div>
        <div id="card" class="card">
          <strong>Master bedroom draft</strong>
          <span>3 photos &amp; written condition notes</span>
          <div id="badge" class="badge">✓ Restored cleanly</div>
        </div>
        <div class="pocket">30-day Bin restore</div>
        ${starSvg('tb1', 24, '#16A34A')}
      `,
      renderFnBody: `
        const ret = easeInOutCubic(seg(t, 3.35, 0.6));
        const p = easeOutBack(seg(t, 0.25, 0.85)) * (1 - ret * 0.82);
        document.getElementById('card').style.transform = \`translate3d(0, \${lerp(42, -16, p)}px, 0) rotate(\${lerp(3, -3, p)}deg)\`;
        const bp = easeOutBack(seg(t, 0.95, 0.5)) * (1 - ret);
        document.getElementById('badge').style.transform = \`scale(\${lerp(0.88, 1.04, bp)})\`;
        const s = document.getElementById('tb1');
        s.style.right = '72px'; s.style.top = '368px';
        s.style.opacity = bp; s.style.transform = \`scale(\${lerp(0.4, 1.1, bp)})\`;
      `,
    },
  ]
}

function runFfmpeg(args) {
  execFileSync(ffmpegPath, args, { stdio: 'pipe' })
}

async function renderClip(browser, clip) {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), `kivilo-60fps-${clip.slug}-`))
  const context = await browser.newContext({ deviceScaleFactor: 1 })
  const page = await context.newPage()
  await page.setViewportSize({ width: clip.width, height: clip.height })
  const cdp = await context.newCDPSession(page)

  try {
    const html = wrapDoc(clip.width, clip.height, clip.bg, clip.styles, clip.bodyHtml, clip.renderFnBody)
    await page.setContent(html, { waitUntil: 'load' })
    const totalFrames = Math.round(clip.duration * FPS)

    for (let i = 0; i < totalFrames; i += 1) {
      await page.evaluate((t) => window.__renderAt(t), i / FPS)
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      await writeFile(path.join(tmpDir, `frame-${String(i + 1).padStart(4, '0')}.png`), Buffer.from(data, 'base64'))
    }

    const pattern = path.join(tmpDir, 'frame-%04d.png')
    const mp4Path = path.join(OUT_DIR, `${clip.slug}.mp4`)
    const webmPath = path.join(OUT_DIR, `${clip.slug}.webm`)
    const posterPath = path.join(OUT_DIR, `${clip.slug}-poster.webp`)
    const posterIdx = Math.min(totalFrames, Math.max(1, clip.posterFrame + 1))
    const posterSrc = path.join(tmpDir, `frame-${String(posterIdx).padStart(4, '0')}.png`)

    const mp4Crf = clip.slug === 'hero-tenancy' ? '28' : '24'
    const mp4Preset = clip.slug === 'hero-tenancy' ? 'slow' : 'medium'
    runFfmpeg([
      '-y', '-framerate', String(FPS), '-i', pattern,
      '-c:v', 'libx264', '-crf', mp4Crf, '-preset', mp4Preset, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an',
      mp4Path,
    ])
    runFfmpeg([
      '-y', '-framerate', String(FPS), '-i', pattern,
      '-c:v', 'libvpx-vp9', '-crf', '34', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '3', '-pix_fmt', 'yuv420p', '-an',
      webmPath,
    ])
    runFfmpeg(['-y', '-i', posterSrc, '-c:v', 'libwebp', '-quality', '86', posterPath])

    const [mp4Stat, webmStat, posterStat] = await Promise.all([stat(mp4Path), stat(webmPath), stat(posterPath)])
    const row = {
      slug: clip.slug,
      mp4KB: Math.round(mp4Stat.size / 1024),
      webmKB: Math.round(webmStat.size / 1024),
      posterKB: Math.round(posterStat.size / 1024),
    }
    console.log(`${row.slug}: mp4=${row.mp4KB}KB webm=${row.webmKB}KB poster=${row.posterKB}KB`)
    return row
  } finally {
    await context.close()
    await rm(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const filterSlugs = process.argv.slice(2)
  const allClips = await buildClips()
  const queue = filterSlugs.length > 0 ? allClips.filter((c) => filterSlugs.includes(c.slug)) : allClips
  const browser = await chromium.launch({ headless: true, args: ['--force-color-profile=srgb'] })
  const results = []

  try {
    async function worker() {
      while (queue.length > 0) {
        const clip = queue.shift()
        if (!clip) return
        results.push(await renderClip(browser, clip))
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()))
    console.table(results)
  } finally {
    await browser.close()
  }
}

await main()
