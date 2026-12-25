#!/usr/bin/env node
/**
 * Renders the 4K RGBA midground sculpture for Scene 1 (s1-mid):
 * A monumental brushed-titanium & honed-obsidian architectural Monolith Aperture
 * prism (matching Option A brand geometry) rising cleanly from the lower-center-right
 * terrace plinth of s1-scene, overlapping the lower edge of the Z-sandwiched
 * "ALACRANIUM" display title for unmistakable frame-one 2.5D depth.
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
      <feTurbulence type="fractalNoise" baseFrequency="0.018 0.48" numOctaves="2" seed="31" result="noise"/>
      <feColorMatrix type="saturate" values="0" in="noise" result="mono"/>
      <feComponentTransfer in="mono" result="soft">
        <feFuncA type="linear" slope="0.16"/>
      </feComponentTransfer>
      <feBlend mode="soft-light" in="SourceGraphic" in2="soft" result="blended"/>
      <feComposite in="blended" in2="SourceAlpha" operator="in"/>
    </filter>

    <filter id="dropShadow" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="-14" dy="20" stdDeviation="22" flood-color="#05080e" flood-opacity="0.58"/>
    </filter>

    <linearGradient id="tiLightFace" x1="0" y1="0" x2="0.85" y2="1">
      <stop offset="0%" stop-color="#c6d7ee"/>
      <stop offset="30%" stop-color="#768ca8"/>
      <stop offset="72%" stop-color="#2e3b50"/>
      <stop offset="100%" stop-color="#141b27"/>
    </linearGradient>

    <linearGradient id="tiMidFace" x1="0" y1="0" x2="1" y2="0.9">
      <stop offset="0%" stop-color="#8da2be"/>
      <stop offset="38%" stop-color="#45566f"/>
      <stop offset="82%" stop-color="#1d2636"/>
      <stop offset="100%" stop-color="#0f141e"/>
    </linearGradient>

    <linearGradient id="tiShadowFace" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#253143"/>
      <stop offset="55%" stop-color="#131a26"/>
      <stop offset="100%" stop-color="#0a0e16"/>
    </linearGradient>

    <linearGradient id="cobaltCore" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="#73a6ff"/>
      <stop offset="45%" stop-color="#336fe8"/>
      <stop offset="100%" stop-color="#193b88"/>
    </linearGradient>

    <linearGradient id="cobaltEdge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#9cc2ff"/>
      <stop offset="55%" stop-color="#4882f2"/>
      <stop offset="100%" stop-color="#1f428e"/>
    </linearGradient>

    <linearGradient id="plinthTop" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#18202c"/>
      <stop offset="36%" stop-color="#5d728e"/>
      <stop offset="56%" stop-color="#92a7c4"/>
      <stop offset="84%" stop-color="#2a364a"/>
      <stop offset="100%" stop-color="#121822"/>
    </linearGradient>
  </defs>

  <g filter="url(#dropShadow)">
    <!-- Grounded honed basalt & brushed titanium plinth bleeding cleanly off the bottom edge -->
    <path d="M 1180 2160 L 1340 1836 L 3060 1836 L 3220 2160 Z" fill="url(#tiShadowFace)" filter="url(#metalGrain)"/>
    <path d="M 1340 1836 L 3060 1836 L 3040 1874 L 1360 1874 Z" fill="url(#plinthTop)" filter="url(#metalGrain)"/>
    <line x1="1420" y1="1874" x2="2980" y2="1874" stroke="url(#cobaltEdge)" stroke-width="4" opacity="0.72"/>

    <!-- Monumental Architectural Monolith Aperture Prism (apex at y=605 overlaps lower ALACRANIUM letters) -->
    <!-- Left Inclined Brushed-Titanium Leg (light-catching front bevel + inner shadow reveal) -->
    <g filter="url(#metalGrain)">
      <polygon points="2200,605 2200,970 1810,1850 1560,1850" fill="url(#tiLightFace)"/>
      <polygon points="2200,970 2200,1115 1898,1850 1810,1850" fill="url(#tiShadowFace)"/>
      <!-- Crisp chamfered spine highlight -->
      <line x1="2200" y1="605" x2="1560" y2="1850" stroke="#c8daf2" stroke-width="5" opacity="0.78"/>
    </g>

    <!-- Right Inclined Brushed-Titanium Leg (faceted mid-tone outer plane + dark architectural side) -->
    <g filter="url(#metalGrain)">
      <polygon points="2200,605 2840,1850 2590,1850 2200,970" fill="url(#tiMidFace)"/>
      <polygon points="2200,605 2925,1850 2840,1850" fill="url(#tiShadowFace)"/>
      <!-- Inner aperture edge highlight -->
      <line x1="2200" y1="970" x2="2590" y2="1850" stroke="#7d96b8" stroke-width="4" opacity="0.55"/>
    </g>

    <!-- Precision Cobalt Structural Keystone Core centered inside the lower aperture -->
    <g filter="url(#metalGrain)">
      <polygon points="2200,1365 2415,1850 1985,1850" fill="url(#cobaltCore)"/>
      <polygon points="2200,1365 2200,1850 1985,1850" fill="url(#cobaltEdge)" opacity="0.55"/>
      <polygon points="2200,1365 2415,1850 2200,1850" fill="#102963" opacity="0.45"/>
      <!-- Precision architectural apex edge -->
      <polyline points="1985,1850 2200,1365 2415,1850" fill="none" stroke="#9ec4ff" stroke-width="4" opacity="0.85"/>
    </g>
  </g>
</svg>
`;

async function main() {
  await fs.mkdir(path.dirname(OUT_RAW), { recursive: true });
  await sharp(Buffer.from(svg), { density: 72 })
    .resize(W, H)
    .png()
    .toFile(OUT_RAW);
  console.log('Rendered Monolith Aperture s1-mid_raw.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
