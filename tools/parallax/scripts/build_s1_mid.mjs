#!/usr/bin/env node
/**
 * Renders the 4K RGBA midground sculpture for Scene 1 (s1-mid):
 * A monumental brushed-titanium & honed-obsidian architectural Monolith Aperture
 * prism anchored cleanly on the right gallery axis (apex x=2820, y=520) so the
 * nocturnal left editorial column stays completely unobstructed while the prism
 * delivers dramatic 2.5D parallax depth and specular cobalt plinth reflection.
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
      <feTurbulence type="fractalNoise" baseFrequency="0.016 0.45" numOctaves="2" seed="37" result="noise"/>
      <feColorMatrix type="saturate" values="0" in="noise" result="mono"/>
      <feComponentTransfer in="mono" result="soft">
        <feFuncA type="linear" slope="0.15"/>
      </feComponentTransfer>
      <feBlend mode="soft-light" in="SourceGraphic" in2="soft" result="blended"/>
      <feComposite in="blended" in2="SourceAlpha" operator="in"/>
    </filter>

    <filter id="dropShadow" x="-12%" y="-10%" width="128%" height="125%">
      <feDropShadow dx="-20" dy="22" stdDeviation="26" flood-color="#04070e" flood-opacity="0.64"/>
    </filter>

    <linearGradient id="tiLightFace" x1="0" y1="0" x2="0.88" y2="1">
      <stop offset="0%" stop-color="#d4e3f6"/>
      <stop offset="28%" stop-color="#7f96b4"/>
      <stop offset="70%" stop-color="#303e54"/>
      <stop offset="100%" stop-color="#141c29"/>
    </linearGradient>

    <linearGradient id="tiMidFace" x1="0" y1="0" x2="1" y2="0.9">
      <stop offset="0%" stop-color="#96abc7"/>
      <stop offset="36%" stop-color="#475a75"/>
      <stop offset="80%" stop-color="#1d2738"/>
      <stop offset="100%" stop-color="#0e141f"/>
    </linearGradient>

    <linearGradient id="tiShadowFace" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#273347"/>
      <stop offset="55%" stop-color="#131a26"/>
      <stop offset="100%" stop-color="#090d15"/>
    </linearGradient>

    <linearGradient id="cobaltCore" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="#84b4ff"/>
      <stop offset="42%" stop-color="#3876f0"/>
      <stop offset="100%" stop-color="#173884"/>
    </linearGradient>

    <linearGradient id="cobaltEdge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b4d2ff"/>
      <stop offset="52%" stop-color="#4c88f6"/>
      <stop offset="100%" stop-color="#1d408b"/>
    </linearGradient>

    <linearGradient id="plinthTop" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#141c28"/>
      <stop offset="32%" stop-color="#536884"/>
      <stop offset="52%" stop-color="#8ca4c5"/>
      <stop offset="78%" stop-color="#2d3b50"/>
      <stop offset="100%" stop-color="#101620"/>
    </linearGradient>

    <radialGradient id="coreBounce" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#4f8cff" stop-opacity="0.48"/>
      <stop offset="55%" stop-color="#2563eb" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#2563eb" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <g filter="url(#dropShadow)">
    <!-- Grounded honed basalt & brushed titanium plinth anchored under right-axis prism -->
    <path d="M 1840 2160 L 2010 1844 L 3680 1844 L 3840 2160 Z" fill="url(#tiShadowFace)" filter="url(#metalGrain)"/>
    <path d="M 2010 1844 L 3680 1844 L 3662 1882 L 2028 1882 Z" fill="url(#plinthTop)" filter="url(#metalGrain)"/>
    <ellipse cx="2820" cy="1862" rx="340" ry="26" fill="url(#coreBounce)"/>
    <line x1="2080" y1="1882" x2="3610" y2="1882" stroke="url(#cobaltEdge)" stroke-width="4" opacity="0.72"/>

    <!-- Monumental Architectural Monolith Aperture Prism (apex at x=2820, y=520) -->
    <!-- Left Inclined Brushed-Titanium Leg (light-catching front bevel + inner shadow reveal) -->
    <g filter="url(#metalGrain)">
      <polygon points="2820,520 2820,910 2410,1858 2145,1858" fill="url(#tiLightFace)"/>
      <polygon points="2820,910 2820,1065 2504,1858 2410,1858" fill="url(#tiShadowFace)"/>
      <line x1="2820" y1="520" x2="2145" y2="1858" stroke="#dce9fb" stroke-width="5.5" opacity="0.82"/>
    </g>

    <!-- Right Inclined Brushed-Titanium Leg (faceted mid-tone outer plane + dark architectural side) -->
    <g filter="url(#metalGrain)">
      <polygon points="2820,520 3495,1858 3230,1858 2820,910" fill="url(#tiMidFace)"/>
      <polygon points="2820,520 3585,1858 3495,1858" fill="url(#tiShadowFace)"/>
      <line x1="2820" y1="910" x2="3230" y2="1858" stroke="#8aa4c7" stroke-width="4" opacity="0.58"/>
      <line x1="2820" y1="520" x2="2820" y2="910" stroke="#e4effe" stroke-width="3" opacity="0.52"/>
    </g>

    <!-- Precision Faceted Cobalt Structural Keystone Core centered inside the lower aperture -->
    <g filter="url(#metalGrain)">
      <polygon points="2820,1335 3050,1858 2590,1858" fill="url(#cobaltCore)"/>
      <polygon points="2820,1335 2820,1858 2590,1858" fill="url(#cobaltEdge)" opacity="0.58"/>
      <polygon points="2820,1335 3050,1858 2820,1858" fill="#0f2862" opacity="0.46"/>
      <polyline points="2590,1858 2820,1335 3050,1858" fill="none" stroke="#b3d1ff" stroke-width="4.5" opacity="0.9"/>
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
  console.log('Rendered right-anchored Monolith Aperture s1-mid_raw.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
