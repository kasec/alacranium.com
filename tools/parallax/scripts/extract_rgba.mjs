#!/usr/bin/env node
/**
 * High-precision chroma-key RGBA extractor for foreground 2.5D parallax plates.
 * Removes solid magenta (#FF00FF) or green (#00FF00) studio backdrops with
 * smooth anti-aliased alpha feathering, edge despill, and flood-fill protection
 * so interior specular highlights stay 100% opaque.
 *
 * Usage:
 *   node extract_rgba.mjs --src raw.png --out rgba.png --key magenta|green [--tolerance 58] [--feather 36]
 */
import path from 'node:path';
import process from 'node:process';
import sharp from 'sharp';

function parseArgs(argv) {
  const args = { key: 'magenta', tolerance: 62, feather: 42 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--src') args.src = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--key') args.key = argv[++i];
    else if (a === '--tolerance') args.tolerance = Number(argv[++i]);
    else if (a === '--feather') args.feather = Number(argv[++i]);
  }
  if (!args.src || !args.out) {
    console.error('Usage: node extract_rgba.mjs --src <in> --out <out> [--key magenta|green]');
    process.exit(1);
  }
  return args;
}

function keyScore(r, g, b, mode) {
  if (mode === 'green') {
    // Excess green over max(R, B)
    const dom = g - Math.max(r, b);
    const dist = Math.hypot(r, 255 - g, b);
    return { dom, dist };
  }
  // Default: magenta (#FF00FF) — high R & B, low G
  const minRB = Math.min(r, b);
  const dom = minRB - g;
  const dist = Math.hypot(255 - r, g, 255 - b);
  return { dom, dist };
}

async function main() {
  const args = parseArgs(process.argv);
  const { data, info } = await sharp(args.src)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const total = width * height;
  const out = Buffer.from(data);

  // Sample border key color from corners/edges that look strongly like the chroma key
  let sumR = 0, sumG = 0, sumB = 0, count = 0;
  for (let x = 0; x < width; x++) {
    for (const y of [0, 1, height - 2, height - 1]) {
      const i = (y * width + x) * 4;
      const { dom } = keyScore(out[i], out[i + 1], out[i + 2], args.key);
      if (dom > 60) {
        sumR += out[i]; sumG += out[i + 1]; sumB += out[i + 2]; count++;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (const x of [0, 1, width - 2, width - 1]) {
      const i = (y * width + x) * 4;
      const { dom } = keyScore(out[i], out[i + 1], out[i + 2], args.key);
      if (dom > 60) {
        sumR += out[i]; sumG += out[i + 1]; sumB += out[i + 2]; count++;
      }
    }
  }

  const refR = count > 20 ? sumR / count : (args.key === 'green' ? 0 : 255);
  const refG = count > 20 ? sumG / count : (args.key === 'green' ? 255 : 0);
  const refB = count > 20 ? sumB / count : (args.key === 'green' ? 0 : 255);

  // Compute per-pixel chroma distance & dominance
  const isBgCandidate = new Uint8Array(total);
  const alphaFloat = new Float32Array(total);
  const tol = args.tolerance;
  const fth = args.feather;

  for (let p = 0; p < total; p++) {
    const i = p * 4;
    const r = out[i], g = out[i + 1], b = out[i + 2];
    const dist = Math.hypot(r - refR, g - refG, b - refB);
    const { dom } = keyScore(r, g, b, args.key);

    if (dom > 28 && dist < tol + fth * 1.4) {
      isBgCandidate[p] = 1;
      if (dist <= tol && dom > 65) {
        alphaFloat[p] = 0;
      } else {
        // Smooth ramp for anti-aliased silhouette fringes
        const tDist = Math.max(0, Math.min(1, (dist - tol) / fth));
        const tDom = Math.max(0, Math.min(1, (78 - dom) / 50));
        alphaFloat[p] = Math.max(tDist, tDom);
      }
    } else {
      alphaFloat[p] = 1;
    }
  }

  // BFS flood-fill from image border (and any clear transparent seed patches)
  // so chroma-like regions enclosed inside dark shadows aren't accidentally punched out,
  // while open windows/apertures (like inside an archway) ARE keyed when strongly chroma!
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qh = 0, qt = 0;

  const enqueue = (p) => {
    if (!visited[p] && isBgCandidate[p]) {
      visited[p] = 1;
      queue[qt++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + (width - 1));
  }
  // Also seed strong interior chroma holes (e.g., through trusses/apertures)
  for (let p = 0; p < total; p++) {
    if (isBgCandidate[p] && alphaFloat[p] === 0) {
      enqueue(p);
    }
  }

  while (qh < qt) {
    const p = queue[qh++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) enqueue(p - 1);
    if (x + 1 < width) enqueue(p + 1);
    if (y > 0) enqueue(p - width);
    if (y + 1 < height) enqueue(p + width);
  }

  // Apply alpha + despill fringe colors
  for (let p = 0; p < total; p++) {
    const i = p * 4;
    if (!visited[p]) {
      out[i + 3] = 255;
      continue;
    }
    const a = alphaFloat[p];
    if (a <= 0.02) {
      out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 0;
    } else {
      let r = out[i], g = out[i + 1], b = out[i + 2];
      // Despill key color from semi-transparent edge pixels
      if (args.key === 'green') {
        const cap = Math.max(r, b);
        if (g > cap) g = Math.round(cap * 0.92 + g * 0.08);
      } else {
        // Magenta despill: clamp R and B spill down toward luminance near G
        const spill = Math.min(r, b) - g;
        if (spill > 0) {
          r = Math.max(0, Math.round(r - spill * 0.85));
          b = Math.max(0, Math.round(b - spill * 0.85));
        }
      }
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }

  await sharp(out, { raw: { width, height, channels: 4 } })
    .png()
    .toFile(args.out);

  console.log(`Extracted RGBA -> ${path.basename(args.out)} (${width}x${height}, key=${args.key}, refRGB=${Math.round(refR)},${Math.round(refG)},${Math.round(refB)})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
