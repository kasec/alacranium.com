#!/usr/bin/env node
/**
 * Renders the 4K RGBA midground sculpture for Scene 1 (s1-mid):
 * An articulated brushed-titanium & honed-obsidian architectural scorpion tail arch
 * rising from the lower-center-right titanium beam of s1-scene, designed to
 * overlap the lower edge of the monumental Z-sandwiched "ALACRANIUM" cover title.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const W = 3840;
const H = 2160;
const OUT_RAW = path.resolve('tools/parallax/work/s1-mid_raw.png');

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <filter id="metalGrain" x="0%" y="0%" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.02 0.45" numOctaves="2" seed="17" result="noise"/>
      <feColorMatrix type="saturate" values="0" in="noise" result="mono"/>
      <feComponentTransfer in="mono" result="soft">
        <feFuncA type="linear" slope="0.15"/>
      </feComponentTransfer>
      <feBlend mode="soft-light" in="SourceGraphic" in2="soft" result="blended"/>
      <feComposite in="blended" in2="SourceAlpha" operator="in"/>
    </filter>

    <filter id="dropShadow" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="-12" dy="18" stdDeviation="20" flood-color="#05080e" flood-opacity="0.55"/>
    </filter>

    <linearGradient id="tiBody" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#9bb0cc"/>
      <stop offset="22%" stop-color="#586c87"/>
      <stop offset="52%" stop-color="#273345"/>
      <stop offset="82%" stop-color="#141a24"/>
      <stop offset="100%" stop-color="#0c1018"/>
    </linearGradient>

    <linearGradient id="tiFacetLight" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="#c3d4eb"/>
      <stop offset="35%" stop-color="#6c829f"/>
      <stop offset="78%" stop-color="#2c394d"/>
      <stop offset="100%" stop-color="#151d29"/>
    </linearGradient>

    <linearGradient id="tiDarkSide" x1="0" y1="0" x2="1" y2="0.8">
      <stop offset="0%" stop-color="#1f2938"/>
      <stop offset="55%" stop-color="#111722"/>
      <stop offset="100%" stop-color="#090d14"/>
    </linearGradient>

    <linearGradient id="cobaltSeam" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#8bb8ff"/>
      <stop offset="50%" stop-color="#4d84f5"/>
      <stop offset="100%" stop-color="#244794"/>
    </linearGradient>

    <linearGradient id="plinthTop" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1d2533"/>
      <stop offset="35%" stop-color="#5a6d87"/>
      <stop offset="55%" stop-color="#8b9fb8"/>
      <stop offset="85%" stop-color="#2b3648"/>
      <stop offset="100%" stop-color="#131924"/>
    </linearGradient>
  </defs>

  <g filter="url(#dropShadow)">
    <!-- Grounded obsidian & titanium plinth bleeding off bottom-right & lower-center-right -->
    <path d="M 1520 2160 L 1660 1835 L 3140 1835 L 3280 2160 Z" fill="url(#tiDarkSide)" filter="url(#metalGrain)"/>
    <path d="M 1660 1835 L 3140 1835 L 3120 1872 L 1680 1872 Z" fill="url(#plinthTop)" filter="url(#metalGrain)"/>
    <line x1="1720" y1="1872" x2="3080" y2="1872" stroke="url(#cobaltSeam)" stroke-width="4" opacity="0.75"/>

    <!-- Articulated Sculptural Scorpion Tail Arch rising up into lower-center-right (overlaps lower ALACRANIUM letters) -->
    <!-- Base Anchor Segment 1 -->
    <g filter="url(#metalGrain)">
      <path d="M 2180 1850 L 2560 1850 L 2665 1590 L 2310 1565 Z" fill="url(#tiBody)"/>
      <path d="M 2180 1850 L 2310 1565 L 2435 1580 L 2325 1850 Z" fill="url(#tiFacetLight)"/>
      <path d="M 2560 1850 L 2665 1590 L 2580 1605 L 2480 1850 Z" fill="url(#tiDarkSide)"/>
      <path d="M 2310 1565 L 2665 1590" stroke="url(#cobaltSeam)" stroke-width="7" stroke-linecap="round"/>
    </g>

    <!-- Segment 2 (curving up and inward) -->
    <g filter="url(#metalGrain)">
      <path d="M 2335 1538 L 2668 1562 L 2715 1300 L 2395 1295 Z" fill="url(#tiBody)"/>
      <path d="M 2335 1538 L 2395 1295 L 2510 1300 L 2450 1546 Z" fill="url(#tiFacetLight)"/>
      <path d="M 2668 1562 L 2715 1300 L 2630 1306 L 2588 1556 Z" fill="url(#tiDarkSide)"/>
      <path d="M 2395 1295 L 2715 1300" stroke="url(#cobaltSeam)" stroke-width="6.5" stroke-linecap="round"/>
    </g>

    <!-- Segment 3 (rising past lower letter baseline, cresting toward left) -->
    <g filter="url(#metalGrain)">
      <path d="M 2410 1268 L 2705 1274 L 2650 1030 L 2378 1066 Z" fill="url(#tiBody)"/>
      <path d="M 2410 1268 L 2378 1066 L 2482 1054 L 2512 1270 Z" fill="url(#tiFacetLight)"/>
      <path d="M 2705 1274 L 2650 1030 L 2576 1044 L 2624 1272 Z" fill="url(#tiDarkSide)"/>
      <path d="M 2378 1066 L 2650 1030" stroke="url(#cobaltSeam)" stroke-width="6" stroke-linecap="round"/>
    </g>

    <!-- Segment 4 (arching over left-ward toward the letters) -->
    <g filter="url(#metalGrain)">
      <path d="M 2372 1040 L 2628 1006 L 2492 812 L 2262 885 Z" fill="url(#tiBody)"/>
      <path d="M 2372 1040 L 2262 885 L 2354 855 L 2456 1028 Z" fill="url(#tiFacetLight)"/>
      <path d="M 2628 1006 L 2492 812 L 2425 836 L 2548 1016 Z" fill="url(#tiDarkSide)"/>
      <path d="M 2262 885 L 2492 812" stroke="url(#cobaltSeam)" stroke-width="5.5" stroke-linecap="round"/>
    </g>

    <!-- Segment 5 (tightening arc crest) -->
    <g filter="url(#metalGrain)">
      <path d="M 2246 864 L 2462 794 L 2274 684 L 2104 792 Z" fill="url(#tiBody)"/>
      <path d="M 2246 864 L 2104 792 L 2180 742 L 2318 840 Z" fill="url(#tiFacetLight)"/>
      <path d="M 2104 792 L 2274 684" stroke="url(#cobaltSeam)" stroke-width="5" stroke-linecap="round"/>
    </g>

    <!-- Segment 6 — Sculpted Precision Stinger Apex (pointed clean architectural blade) -->
    <g filter="url(#metalGrain)">
      <path d="M 2092 778 L 2248 674 C 2138 625, 1995 654, 1882 768 C 1978 730, 2052 742, 2092 778 Z" fill="url(#tiFacetLight)"/>
      <path d="M 2248 674 C 2145 642, 2020 676, 1882 768 C 2010 704, 2116 692, 2188 714 Z" fill="url(#tiBody)"/>
      <path d="M 1882 768 C 1998 672, 2128 638, 2248 674" fill="none" stroke="url(#cobaltSeam)" stroke-width="4.5" stroke-linecap="round"/>
    </g>

    <!-- Subtle mechanical pivot pins on each articulation seam -->
    <circle cx="2495" cy="1578" r="11" fill="#0d121a" stroke="#7c96ba" stroke-width="3"/>
    <circle cx="2555" cy="1298" r="10" fill="#0d121a" stroke="#7c96ba" stroke-width="3"/>
    <circle cx="2514" cy="1048" r="9.5" fill="#0d121a" stroke="#7c96ba" stroke-width="3"/>
    <circle cx="2378" cy="848" r="8.5" fill="#0d121a" stroke="#7c96ba" stroke-width="2.5"/>
    <circle cx="2188" cy="738" r="7.5" fill="#0d121a" stroke="#7c96ba" stroke-width="2.5"/>
  </g>
</svg>
`;

async function main() {
  await fs.mkdir(path.dirname(OUT_RAW), { recursive: true });
  await sharp(Buffer.from(svg), { density: 72 })
    .resize(W, H)
    .png()
    .toFile(OUT_RAW);
  console.log('Rendered s1-mid_raw.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
