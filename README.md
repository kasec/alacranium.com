# Alacranium Landing Page (`alacranium.com`)

Bilingual (EN / ES) engineering studio landing page for **Alacranium**, built as a self-contained single-binary **Go (`net/http` + `embed.FS`) + modern HTML/CSS/ES6** application combining a **5-chapter 4K multi-plane 2.5D parallax experience** with an **interactive portfolio explorer, infrastructure topology inspector, and native `<dialog>` case-study & inquiry sheets**.

## Multi-Stage Skills Workflow

Built across six coordinated stages combining four skill systems:

1. **Org Discovery & Grounding (`deep-research` + `research-visuals`)** - Audited all live `*.alacranium.com` flagship products, performance re-architectures (`*-rev-eng`), and shared VPS infrastructure.
2. **Visual Direction & Shot Plan (`gemini-frontend-design` + `nano-banana-parallax`)** - Obsidian basalt & brushed-titanium architectural aesthetic, 2 font families (`Space Grotesk` + `Plus Jakarta Sans`), strict 3-size body scale, zero decorative badges/eyebrows, and 5-scene Shot & Sightline Plan.
3. **4K Multi-Plane Asset Pipeline (`nano-banana-parallax`)** - Five 4K (`3840x2160`) base plates (`z-scene`), ten alpha-cleaned RGBA `z-mid` & `z-near` depth planes (including a Z-sandwiched cover sculpture), and four solid-spine physical transition wipes (`wipe-column`, `wipe-beam`, `wipe-door-left`, `wipe-door-right`).
4. **Modern CSS & Stage Engineering (`good-css` + `nano-banana-parallax`)** - Logical properties, `oklch()` + `light-dark()` + `color-scheme`, `.content-grid` breakouts, `subgrid` card alignment, CSS anchor-positioned sliding tab indicator, native `<dialog>` `@starting-style` transitions, `field-sizing: content`, and reversible scroll state with <= 6 active 4K textures.
5. **Motion, Choreography & Mobile Native (`aiforui.dev`: `/animate`, `/choreograph`, `/mobile-native`, `/emil-design-eng`)** - Custom `ease-out` curves (`cubic-bezier(0.23, 1, 0.32, 1)`), `120ms` `:active` scale press feedback, `@media (hover: hover) and (pointer: fine)` gating, `font-size: max(16px, 1rem)` inputs, safe-area insets, and bottom-sheet mobile dialogs.
6. **Stress Testing & Pixel-Contrast QA (`qa_capture.mjs` + `/break-ui`, `/fix-layout-shift`, `/review-animations`)** - Multi-viewport Playwright captures (`1440x900`, `1366x768`, `390x844`, `320x700`, `prefers-reduced-motion: reduce`), automated WCAG 2.1 pixel-contrast verification, throttled Slow 4G CLS verification, and dev-only `?data=worst` worst-case fixture toggle.

## Local Development

```bash
go test -race -count=1 ./...
PORT=8080 go run ./cmd/server
# Open http://localhost:8080
# Dev-only /break-ui stress toggle: http://localhost:8080/?data=worst#portfolio
```

Hot-reload static files from disk during editing without recompiling:

```bash
PORT=8080 ALACRANIUM_STATIC_DIR=./web/static go run ./cmd/server
```

## Production Deployment (Coolify + Pulumi on `billar-vps-server`)

1. Push to `main` so `.github/workflows/deploy.yml` verifies, builds, and publishes `ghcr.io/kasec/alacranium.com:latest`.
2. Provision Coolify resources via SSH loopback tunnel:
   ```bash
   cd infra
   npm install
   pulumi package add terraform-provider coolify-terraform/coolify
   pulumi login --local
   pulumi stack select prod --create
   # With SSH tunnel to 127.0.0.1:18000 and COOLIFY_TOKEN exported:
   COOLIFY_ENDPOINT="http://127.0.0.1:18000" PULUMI_CONFIG_PASSPHRASE="" pulumi up --stack prod --yes
   ```
3. Point Cloudflare Tunnel public hostname `alacranium.com` -> `http://127.0.0.1:80`.
4. Optional: set `alacranium-landing-infra:umamiWebsiteId` in Pulumi config to enable non-blocking `pulse.alacranium.com` telemetry.
