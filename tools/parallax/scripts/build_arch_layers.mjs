#!/usr/bin/env node
/**
 * Generates high-resolution 4K (3840x2160) architectural RGBA foreground planes
 * (z-near edge frames, grounded z-mid structures, and solid-spine transition wipes)
 * calibrated to the exact dusk obsidian basalt & brushed titanium lighting of
 * Alacranium's 4K base plates (s1..s5).
 *
 * Every output is a 4-channel RGBA PNG passed through layer_pipeline.mjs clean-rgba
 * and inspect-alpha for strict edge-bleeding and alpha-bounds verification.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const W = 3840;
const H = 2160;
const WORK = path.resolve('tools/parallax/work');
const OUT = path.resolve('web/static/assets/layers');

// Shared architectural SVG filter defs: brushed titanium grain + honed basalt texture
const DEFS = `
  <defs>
    <filter id="basaltGrain" x="0%" y="0%" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" seed="11" result="noise"/>
      <feColorMatrix type="saturate" values="0" in="noise" result="mono"/>
      <feComponentTransfer in="mono" result="soft">
        <feFuncA type="linear" slope="0.14"/>
      </feComponentTransfer>
      <feBlend mode="overlay" in="SourceGraphic" in2="soft" result="blended"/>
      <feComposite in="blended" in2="SourceAlpha" operator="in"/>
    </filter>

    <filter id="brushedMetal" x="0%" y="0%" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.015 0.55" numOctaves="2" seed="23" result="streaks"/>
      <feColorMatrix type="saturate" values="0" in="streaks" result="mono"/>
      <feComponentTransfer in="mono" result="soft">
        <feFuncA type="linear" slope="0.18"/>
      </feComponentTransfer>
      <feBlend mode="soft-light" in="SourceGraphic" in2="soft" result="blended"/>
      <feComposite in="blended" in2="SourceAlpha" operator="in"/>
    </filter>

    <linearGradient id="basaltDark" x1="0" y1="0" x2="1" y2="0.4">
      <stop offset="0%" stop-color="#0d1118"/>
      <stop offset="55%" stop-color="#151b26"/>
      <stop offset="92%" stop-color="#1e2736"/>
      <stop offset="100%" stop-color="#2c3a50"/>
    </linearGradient>

    <linearGradient id="basaltRight" x1="1" y1="0" x2="0" y2="0.4">
      <stop offset="0%" stop-color="#0b0f15"/>
      <stop offset="58%" stop-color="#141a24"/>
      <stop offset="92%" stop-color="#1f2939"/>
      <stop offset="100%" stop-color="#354661"/>
    </linearGradient>

    <linearGradient id="titaniumVert" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#141a24"/>
      <stop offset="20%" stop-color="#2b374a"/>
      <stop offset="46%" stop-color="#5c6f89"/>
      <stop offset="54%" stop-color="#8a9eb8"/>
      <stop offset="68%" stop-color="#3a4960"/>
      <stop offset="100%" stop-color="#10151e"/>
    </linearGradient>

    <linearGradient id="titaniumHoriz" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8ca0bc"/>
      <stop offset="10%" stop-color="#4e607a"/>
      <stop offset="32%" stop-color="#232d3d"/>
      <stop offset="72%" stop-color="#141a24"/>
      <stop offset="92%" stop-color="#293548"/>
      <stop offset="100%" stop-color="#0e121a"/>
    </linearGradient>

    <linearGradient id="cobaltRim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#4e80e8" stop-opacity="0.72"/>
      <stop offset="50%" stop-color="#6fa2ff" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#28488a" stop-opacity="0.08"/>
    </linearGradient>

    <linearGradient id="cobaltRimHoriz" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#3158a8" stop-opacity="0.2"/>
      <stop offset="45%" stop-color="#76a8ff" stop-opacity="0.82"/>
      <stop offset="75%" stop-color="#4676d6" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#1f3769" stop-opacity="0.15"/>
    </linearGradient>

    <linearGradient id="steelBevel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#6e829d"/>
      <stop offset="35%" stop-color="#2f3c4f"/>
      <stop offset="100%" stop-color="#0e131b"/>
    </linearGradient>

    <linearGradient id="doorLeft" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0e121a"/>
      <stop offset="72%" stop-color="#18202c"/>
      <stop offset="94%" stop-color="#253042"/>
      <stop offset="98.5%" stop-color="#6b809c"/>
      <stop offset="100%" stop-color="#10151d"/>
    </linearGradient>

    <linearGradient id="doorRight" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0%" stop-color="#0e121a"/>
      <stop offset="72%" stop-color="#18202c"/>
      <stop offset="94%" stop-color="#253042"/>
      <stop offset="98.5%" stop-color="#6b809c"/>
      <stop offset="100%" stop-color="#10151d"/>
    </linearGradient>
  </defs>
`;

const LAYERS = {
  // Scene 1 z-near: Close honed basalt pier & brushed-titanium cantilever framing left & bottom-left
  's1-near': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <!-- Outer left basalt architectural pier bleeding off top, left, bottom -->
      <path d="M 0 0 L 420 0 L 340 2160 L 0 2160 Z" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <!-- Inner titanium chamfer strip catching blue-hour sky reflection -->
      <path d="M 420 0 L 456 0 L 372 2160 L 336 2160 Z" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <path d="M 456 0 L 463 0 L 379 2160 L 372 2160 Z" fill="url(#cobaltRim)"/>
      <!-- Architectural panel seam grooves -->
      <line x1="0" y1="720" x2="395" y2="720" stroke="#080b10" stroke-width="6"/>
      <line x1="0" y1="1440" x2="365" y2="1440" stroke="#080b10" stroke-width="6"/>
      <!-- Lower-left basalt parapet shoulder bleeding off left & bottom -->
      <path d="M 0 1640 L 890 1790 L 960 2160 L 0 2160 Z" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <path d="M 0 1632 L 896 1784 L 890 1806 L 0 1656 Z" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <!-- Subtle counter-balance upper-right glass-steel soffit tip -->
      <path d="M 3460 0 L 3840 0 L 3840 1280 L 3590 1120 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 3440 0 L 3464 0 L 3596 1124 L 3574 1110 Z" fill="url(#titaniumVert)"/>
    </svg>
  `,

  // Scene 2 z-mid: Precision brushed-titanium calipers & machined prism plinth grounded off bottom-right
  's2-mid': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <!-- Grounded stepped basalt + titanium workbench foreground block (lower-right 34% height) -->
      <path d="M 2180 1760 L 3840 1580 L 3840 2160 L 2040 2160 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 2180 1756 L 3840 1574 L 3840 1614 L 2190 1792 Z" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <!-- Machined geometric titanium polyhedron resting on foreground plinth -->
      <polygon points="2740,1715 2920,1410 3145,1465 3040,1755" fill="url(#steelBevel)" filter="url(#brushedMetal)"/>
      <polygon points="2920,1410 3145,1465 3220,1695 3040,1755" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <polygon points="2740,1715 2920,1410 2825,1480 2680,1695" fill="#18202d"/>
      <!-- Precision machined architectural scale bar angled forward -->
      <polygon points="2360,1850 3420,1705 3445,1765 2390,1920" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <line x1="2360" y1="1850" x2="3420" y2="1705" stroke="url(#cobaltRimHoriz)" stroke-width="5"/>
    </svg>
  `,

  // Scene 2 z-near: Anodized drafting arm & vertical steel jamb strictly on far-right outer 16%
  's2-near': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <path d="M 3410 0 L 3840 0 L 3840 2160 L 3490 2160 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 3375 0 L 3414 0 L 3494 2160 L 3456 2160 Z" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <path d="M 3369 0 L 3375 0 L 3456 2160 L 3450 2160 Z" fill="url(#cobaltRim)"/>
      <!-- Angled overhead lamp hood bleeding off top-right -->
      <path d="M 2890 0 L 3840 0 L 3840 310 L 3110 215 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 2890 0 L 3114 218 L 3128 202 L 2920 0 Z" fill="url(#titaniumHoriz)"/>
    </svg>
  `,

  // Scene 3 z-mid: Machined wind-tunnel diagnostic bench & aluminum intake diffuser anchored bottom-left
  's3-mid': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <!-- Grounded dark slate instrument console bleeding off left & bottom -->
      <path d="M 0 1540 L 1540 1710 L 1660 2160 L 0 2160 Z" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <path d="M 0 1532 L 1548 1704 L 1534 1738 L 0 1568 Z" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <!-- Precision machined intake blade fins rising gently in lower-left -->
      <path d="M 260 1630 L 680 1445 L 1160 1520 L 1090 1735 L 220 1690 Z" fill="url(#steelBevel)" filter="url(#brushedMetal)"/>
      <path d="M 680 1445 L 1160 1520 L 1140 1548 L 675 1475 Z" fill="url(#cobaltRimHoriz)"/>
      <line x1="390" y1="1665" x2="770" y2="1488" stroke="#0d1118" stroke-width="10"/>
      <line x1="560" y1="1685" x2="925" y2="1508" stroke="#0d1118" stroke-width="10"/>
      <line x1="740" y1="1705" x2="1065" y2="1532" stroke="#0d1118" stroke-width="10"/>
    </svg>
  `,

  // Scene 3 z-near: Close-up acoustic wind-tunnel louver fins along far-left outer 18%
  's3-near': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <path d="M 0 0 L 370 0 L 295 2160 L 0 2160 Z" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <path d="M 370 0 L 404 0 L 328 2160 L 295 2160 Z" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <!-- Angled near-lens louver baffles jutting subtly from left frame -->
      <polygon points="0,280 510,360 492,430 0,380" fill="url(#basaltDark)"/>
      <polygon points="0,780 480,850 462,920 0,875" fill="url(#basaltDark)"/>
      <polygon points="0,1280 445,1345 430,1415 0,1375" fill="url(#basaltDark)"/>
      <line x1="0" y1="280" x2="510" y2="360" stroke="#4d617d" stroke-width="4"/>
      <line x1="0" y1="780" x2="480" y2="850" stroke="#4d617d" stroke-width="4"/>
      <line x1="0" y1="1280" x2="445" y2="1345" stroke="#4d617d" stroke-width="4"/>
    </svg>
  `,

  // Scene 4 z-mid: Machined dark aluminum server patch plinth & fiber conduit channel off bottom-right
  's4-mid': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <path d="M 2240 1650 L 3840 1480 L 3840 2160 L 2100 2160 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 2240 1644 L 3840 1474 L 3840 1510 L 2252 1678 Z" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <!-- Rack blade bezel grooves -->
      <rect x="2560" y="1675" width="1180" height="36" rx="4" fill="#0c1017"/>
      <rect x="2560" y="1745" width="1180" height="36" rx="4" fill="#0c1017"/>
      <rect x="2560" y="1815" width="1180" height="36" rx="4" fill="#0c1017"/>
      <line x1="2580" y1="1693" x2="3380" y2="1693" stroke="url(#cobaltRimHoriz)" stroke-width="4"/>
      <line x1="2580" y1="1763" x2="3140" y2="1763" stroke="url(#cobaltRimHoriz)" stroke-width="4"/>
    </svg>
  `,

  // Scene 4 z-near: Close server-vault glass-steel mullion frame along far right 17%
  's4-near': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <path d="M 3360 0 L 3840 0 L 3840 2160 L 3430 2160 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 3322 0 L 3362 0 L 3432 2160 L 3392 2160 Z" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <path d="M 3316 0 L 3322 0 L 3392 2160 L 3386 2160 Z" fill="url(#cobaltRim)"/>
      <line x1="3360" y1="540" x2="3840" y2="540" stroke="#080b10" stroke-width="7"/>
      <line x1="3395" y1="1380" x2="3840" y2="1380" stroke="#080b10" stroke-width="7"/>
    </svg>
  `,

  // Scene 5 z-mid: Grounded basalt terrace parapet & brushed-titanium edge rail along bottom 22%
  's5-mid': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <path d="M 0 1830 L 3840 1830 L 3840 2160 L 0 2160 Z" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <rect x="0" y="1804" width="3840" height="34" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <rect x="0" y="1802" width="3840" height="5" fill="url(#cobaltRimHoriz)"/>
      <!-- Subtle vertical stone block joints -->
      <line x1="960" y1="1838" x2="960" y2="2160" stroke="#090c12" stroke-width="6"/>
      <line x1="1920" y1="1838" x2="1920" y2="2160" stroke="#090c12" stroke-width="6"/>
      <line x1="2880" y1="1838" x2="2880" y2="2160" stroke="#090c12" stroke-width="6"/>
    </svg>
  `,

  // Scene 5 z-near: Minimalist cantilevered pavilion side piers framing outer left & right 12%
  's5-near': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <!-- Left outer pier -->
      <path d="M 0 0 L 290 0 L 245 2160 L 0 2160 Z" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <path d="M 290 0 L 318 0 L 272 2160 L 245 2160 Z" fill="url(#titaniumVert)"/>
      <!-- Right outer pier -->
      <path d="M 3550 0 L 3840 0 L 3840 2160 L 3595 2160 Z" fill="url(#basaltRight)" filter="url(#basaltGrain)"/>
      <path d="M 3522 0 L 3550 0 L 3595 2160 L 3568 2160 Z" fill="url(#titaniumVert)"/>
    </svg>
  `,

  // Transition Wipe 1->2: Full-height vertical brushed-titanium & basalt column spanning center 34%
  'wipe-column': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <rect x="1248" y="0" width="1344" height="${H}" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <rect x="1248" y="0" width="112" height="${H}" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <rect x="2480" y="0" width="112" height="${H}" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <rect x="1360" y="0" width="8" height="${H}" fill="url(#cobaltRim)"/>
      <rect x="2472" y="0" width="8" height="${H}" fill="url(#cobaltRim)"/>
      <line x1="1368" y1="540" x2="2472" y2="540" stroke="#080b10" stroke-width="6"/>
      <line x1="1368" y1="1080" x2="2472" y2="1080" stroke="#080b10" stroke-width="6"/>
      <line x1="1368" y1="1620" x2="2472" y2="1620" stroke="#080b10" stroke-width="6"/>
    </svg>
  `,

  // Transition Wipe 2->3: Pillar-free full-width horizontal brushed-titanium beam across middle 34% height
  'wipe-beam': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <rect x="0" y="700" width="${W}" height="760" fill="url(#basaltDark)" filter="url(#basaltGrain)"/>
      <rect x="0" y="700" width="${W}" height="96" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <rect x="0" y="1364" width="${W}" height="96" fill="url(#titaniumHoriz)" filter="url(#brushedMetal)"/>
      <rect x="0" y="796" width="${W}" height="6" fill="url(#cobaltRimHoriz)"/>
      <rect x="0" y="1358" width="${W}" height="6" fill="url(#cobaltRimHoriz)"/>
      <line x1="0" y1="1080" x2="${W}" y2="1080" stroke="#090c12" stroke-width="8"/>
    </svg>
  `,

  // Transition Wipe 3->4: Symmetrical machined blast doors (left & right halves, 52% each for airtight center seam)
  'wipe-door-left': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <rect x="0" y="0" width="1940" height="${H}" fill="url(#doorLeft)" filter="url(#basaltGrain)"/>
      <rect x="1840" y="0" width="100" height="${H}" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <rect x="1832" y="0" width="8" height="${H}" fill="url(#cobaltRim)"/>
      <line x1="0" y1="540" x2="1832" y2="540" stroke="#080b10" stroke-width="7"/>
      <line x1="0" y1="1080" x2="1832" y2="1080" stroke="#080b10" stroke-width="7"/>
      <line x1="0" y1="1620" x2="1832" y2="1620" stroke="#080b10" stroke-width="7"/>
    </svg>
  `,

  'wipe-door-right': `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${DEFS}
      <rect x="1900" y="0" width="1940" height="${H}" fill="url(#doorRight)" filter="url(#basaltGrain)"/>
      <rect x="1900" y="0" width="100" height="${H}" fill="url(#titaniumVert)" filter="url(#brushedMetal)"/>
      <rect x="2000" y="0" width="8" height="${H}" fill="url(#cobaltRim)"/>
      <line x1="2008" y1="540" x2="${W}" y2="540" stroke="#080b10" stroke-width="7"/>
      <line x1="2008" y1="1080" x2="${W}" y2="1080" stroke="#080b10" stroke-width="7"/>
      <line x1="2008" y1="1620" x2="${W}" y2="1620" stroke="#080b10" stroke-width="7"/>
    </svg>
  `,
};

async function main() {
  await fs.mkdir(WORK, { recursive: true });
  await fs.mkdir(OUT, { recursive: true });

  for (const [name, svg] of Object.entries(LAYERS)) {
    const rawPng = path.join(WORK, `${name}_raw.png`);
    await sharp(Buffer.from(svg), { density: 72 })
      .resize(W, H)
      .png()
      .toFile(rawPng);
    console.log(`Rendered 4K RGBA source -> ${rawPng}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
