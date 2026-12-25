#!/usr/bin/env node
/**
 * Generates crisp SEO & social preview imagery from the live Monolith Aperture assets:
 *  - web/static/assets/og-cover.png (1200x630 Open Graph / Twitter summary_large_image)
 *  - web/static/assets/apple-touch-icon.png (180x180 iOS home-screen icon)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const W = 1200;
const H = 630;

const scenePath = path.resolve('web/static/assets/layers/s1-scene-3840.webp');
const midPath = path.resolve('web/static/assets/layers/s1-mid-3840.webp');
const faviconPath = path.resolve('web/static/assets/favicon.svg');
const outOg = path.resolve('web/static/assets/og-cover.png');
const outTouch = path.resolve('web/static/assets/apple-touch-icon.png');

// 1. Resize background architectural plate to 1200x630
const bgBuf = await sharp(scenePath)
  .resize(W, H, { fit: 'cover', position: 'centre' })
  .toBuffer();

// 2. Resize Monolith Aperture midground sculpture and position cleanly on the right half
const midBuf = await sharp(midPath)
  .resize(1120, H, { fit: 'cover', position: 'centre' })
  .toBuffer();

// 3. Typographic + Monolith Aperture SVG overlay with clean left scrim for WCAG AAA legibility
const overlaySvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="leftScrim" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0b0e16" stop-opacity="0.94" />
      <stop offset="52%" stop-color="#0d111a" stop-opacity="0.82" />
      <stop offset="82%" stop-color="#0d111a" stop-opacity="0.22" />
      <stop offset="100%" stop-color="#0d111a" stop-opacity="0.08" />
    </linearGradient>
    <linearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="68%" stop-color="#0b0e16" stop-opacity="0" />
      <stop offset="100%" stop-color="#0b0e16" stop-opacity="0.72" />
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#leftScrim)" />
  <rect width="${W}" height="${H}" fill="url(#bottomFade)" />

  <!-- Subtle architectural border frame -->
  <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="12" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1" />

  <!-- Brand Mark + Wordmark -->
  <g transform="translate(72, 76)">
    <rect width="40" height="40" rx="9" fill="#10131a" stroke="#ffffff" stroke-opacity="0.16" />
    <g transform="translate(4, 4)">
      <path d="M16 5L26.5 27H21.4L16 15.2L10.6 27H5.5L16 5Z" fill="#f3f5f8" />
      <path d="M16 19.6L19.2 27H12.8L16 19.6Z" fill="#3b82f6" />
    </g>
    <text x="54" y="27" fill="#f3f5f8" font-family="system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="4.2">ALACRANIUM</text>
  </g>

  <!-- Main Headline -->
  <text x="72" y="242" fill="#f8fafc" font-family="system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="54" font-weight="700" letter-spacing="-1.2">Engineering Studio</text>
  <text x="72" y="306" fill="#f8fafc" font-family="system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="54" font-weight="700" letter-spacing="-1.2">&amp; Live Systems</text>

  <!-- Subtitle -->
  <text x="72" y="366" fill="#cbd5e1" font-family="system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="400">Self-hosted Go &amp; Effect TS software, real-time MCP</text>
  <text x="72" y="398" fill="#cbd5e1" font-family="system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif" font-size="22" font-weight="400">developer tools, and fast web re-architectures.</text>

  <!-- Bottom architectural metadata strip -->
  <line x1="72" y1="510" x2="620" y2="510" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1" />
  <text x="72" y="550" fill="#60a5fa" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="18" font-weight="600">alacranium.com</text>
  <text x="268" y="550" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16">Go · Datastar SSE · Effect TS · Coolify · Pulumi</text>
</svg>
`;

await sharp(bgBuf)
  .composite([
    { input: midBuf, left: 260, top: 0 },
    { input: Buffer.from(overlaySvg), left: 0, top: 0 },
  ])
  .png({ compressionLevel: 9, palette: false })
  .toFile(outOg);

// 4. Apple Touch Icon (180x180 opaque PNG with Monolith Aperture)
const touchSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180" fill="none">
  <rect width="180" height="180" fill="#10131a"/>
  <g transform="translate(26, 26) scale(4)">
    <path d="M16 5L26.5 27H21.4L16 15.2L10.6 27H5.5L16 5Z" fill="#f3f5f8"/>
    <path d="M16 19.6L19.2 27H12.8L16 19.6Z" fill="#3b82f6"/>
  </g>
</svg>`;

await sharp(Buffer.from(touchSvg))
  .png({ compressionLevel: 9 })
  .toFile(outTouch);

const [ogStat, touchStat] = await Promise.all([fs.stat(outOg), fs.stat(outTouch)]);
console.log(`Generated ${outOg} (${Math.round(ogStat.size / 1024)} KB)`);
console.log(`Generated ${outTouch} (${Math.round(touchStat.size / 1024)} KB)`);
