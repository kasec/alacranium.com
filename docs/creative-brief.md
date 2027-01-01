# Creative Brief — Alacranium Website Redesign (`alacranium.com`)

> Generated via `$creative-director` visual discovery on [Designobo (`discover-alacranium`)](https://design.alacranium.com/?project=discover-alacranium).

---

## 1. Objective & Context
- **What we're redesigning:** `alacranium.com` (repo: `/Users/galfan/Developer/alacranium-landing`) — bilingual (EN / ES) engineering studio landing page, live-systems portfolio showcase, motion/hero choreography, and brand mark.
- **Audience & Positioning:** Software engineering studio based in **Durango, Mexico (`24.02°N 104.65°W`)** serving businesses across Northern Mexico and global remote teams. Builds self-hosted Go & Effect TS software, real-time MCP AI dev tools (Designobo), offline-first PWAs (Ganado SINIIGA), and WCAG 2.1 AA performance re-architectures.
- **Tone & Mood:** **Tactile, obsessive, warm, engineered, unmistakably handcrafted** — like an indie architecture workshop crossed with a Swedish/Japanese precision hardware studio.
- **Target Medium & Constraints:** Single-binary Go (`net/http` + `embed.FS`) + modern vanilla HTML/CSS/ES6 (zero heavy JS frameworks), bilingual EN/ES, WCAG 2.1 AA contrast, `0px` horizontal overflow across desktop (`1280px+`) and mobile (`390px`), existing SEO / Schema.org / `llms.txt` / Umami telemetry preserved.

---

## 2. Chosen Design Direction & Vocabulary
- **Winning Archetype:** **Precision Instrument Lab on a Warm Drafting Grid** (*Drafting-Paper Editorial × Industrial Hardware Instrument × Swiss Exposed Grid* — winning prototype: `probe-b-industrial-lab.html`).
- **Guiding Principles:**
  1. **Dual-Theme Warmth First (Light & Dark Parity):** Warm Drafting Paper in Light Mode ↔ Warm Volcanic Charcoal in Dark Mode, both layered with a crisp `28px` architectural hairline grid — never cold blue/slate dark SaaS.
  2. **Show Living Systems Immediately:** Retire the 5-chapter 4K scroll-jacked parallax tunnel. Put the editorial-industrial hero, telemetry rail, and interactive **Split-Pane Systems Workbench** (with live pure-HTML/SVG miniature demos) front and center with native browser scroll.
  3. **Tactile Mechanical Feedback:** Every switch, tab, and CTA behaves like a machined physical instrument (spring-loaded theme/language switches, `4px` chamfered controls, hairline telemetry readouts, and tactile workbench tabs).
  4. **Iconic Industrial Brand Stamp:** Replace the generic blue triangle "A" with the **Element Tile `[Al] 24`** chamfered periodic badge (`24` = Durango 24°N latitude, signal-orange 45° corner bevel, uppercase tracked `ALACRANIUM` monospace lockup).

---

## 3. Concrete Visual, Brand & Motion Specifications

### 3.1 Dual-Theme `oklch()` Color System (`light-dark()`)
Use `color-scheme: light dark` with explicit user toggle (`data-theme="light" | "dark"`):

| Token | Light Mode (Warm Drafting Paper) | Dark Mode (Volcanic Charcoal) | Role |
|---|---|---|---|
| `--surface-page` | `oklch(0.958 0.011 85)` (`#f5f2eb`) | `oklch(0.19 0.006 70)` (`#151412`) | Page canvas + `28px` hairline grid |
| `--surface-raised` | `oklch(0.995 0 none)` (`#ffffff`) | `oklch(0.225 0.007 70)` (`#1d1b18`) | Workbench shell, cards, modals |
| `--surface-subtle` | `oklch(0.932 0.012 85)` (`#ede9df`) | `oklch(0.26 0.008 70)` (`#25221e`) | Demo well, switch track, telemetry wells |
| `--ink-primary` | `oklch(0.195 0.007 65)` (`#171513`) | `oklch(0.95 0.012 82)` (`#f4efe6`) | Headlines, primary text, active rows |
| `--ink-muted` | `oklch(0.45 0.012 68)` (`#5c564f`) | `oklch(0.70 0.014 78)` (`#a69e92`) | Supporting copy, unit labels, metadata |
| `--border-hairline` | `color-mix(in oklch, var(--ink-primary) 14%, transparent)` | `color-mix(in oklch, var(--ink-primary) 13%, transparent)` | Grid lines, cell dividers |
| `--border-strong` | `color-mix(in oklch, var(--ink-primary) 28%, transparent)` | `color-mix(in oklch, var(--ink-primary) 26%, transparent)` | Workbench frame, button outlines |
| `--accent` | `oklch(0.58 0.195 39)` (`#d9480f`) | `oklch(0.67 0.21 38)` (`#ff5a1f`) | Signal Desert Orange — primary CTA, corner bevel, active telemetry |
| `--live` | `oklch(0.52 0.15 148)` (`#15803d`) | `oklch(0.79 0.17 148)` (`#4ade80`) | Live production status indicators |

### 3.2 Brand Mark (`Element Tile [Al] 24`)
- **Primary SVG Mark:** Chamfered 45° square (`viewBox="0 0 64 64"`), `3.4px` crisp stroke in `currentColor`, signal-orange top-right corner bevel triangle (`M48 8H56V16L48 8Z`), tiny `24` index in top-left (`JetBrains Mono`), bold `Al` element letters below.
- **16×16 Favicon Variant:** Simplified outer chamfered frame + crisp `Al` + signal-orange corner bevel (omit tiny `24` index at `<= 20px` for sharp legibility).
- **Wordmark Lockup:** `[Al] 24` mark + `ALACRANIUM` in `JetBrains Mono` (`600`, uppercase, `letter-spacing: 0.16em`).

### 3.3 Typography Pairing & Geometry
- **Display Headlines:** Bold tight Grotesque (`Inter` / `Space Grotesk`, `700`, `letter-spacing: -0.04em`, fluid `clamp(2.4rem, 5.2vw, 4.35rem)`) paired with **`Instrument Serif` italic** in `--accent` for the key emotional phrase (*"Engineered to run live."*).
- **Body Copy:** `Inter` (`400`/`500`, `clamp(0.98rem, 1.3vw, 1.12rem)`, comfortable `1.5` line height).
- **Technical Metadata / Unit Codes / Telemetry / CTAs:** `JetBrains Mono` (`400`/`600`, uppercase tracked `0.05em–0.08em`, `font-variant-numeric: tabular-nums`).
- **Corner Geometry:** Crisp chamfered / precision radius (`4px` buttons, `6px` workbench frame, `7px` telemetry cells).

### 3.4 Signature Components
1. **Header Bar:** `[Al] 24 ALACRANIUM` lockup · spring-loaded `EN / ES` language switch · spring-loaded `☀️ / 🌙` Light/Dark theme switch · uppercase `START A PROJECT →` button. *(Keep `/llms.txt` and `/llms-full.txt` cleanly discoverable via `<head>` `<link rel="alternate">` and a quiet footer link — no `HUMAN ↔ AGENT` mode toggle in the UI.)*
2. **Hero + Telemetry Rail:** Eyebrow (`MODEL AL-2026 · 24.02°N 104.65°W · 10 SERVICES ON 1 SERVER`), headline, concise value prop, primary & secondary CTAs, followed by a 4-column exposed hairline Telemetry Rail (`SYSTEMS LIVE ● 09/09`, `CORE RUNTIME Go · Effect TS`, `LOCATION Durango · MX`, `ACCESSIBILITY WCAG 2.1 AA`).
3. **Split-Pane Systems Workbench (Portfolio):**
   - Left rail: Numbered manifest (`01 Designobo` through `09 Streaming Lab`, filterable by `All / Flagship / Re-Arch`, keyboard `↑/↓` navigable).
   - Right stage: Live inspection deck featuring a **pure-HTML/CSS/SVG animated mini-demo** tailored to the selected app (Designobo MCP cursor sync, AutosScan SVG fusebox, Bubble League isometric grid, Ganado SINIIGA scanner, Kaiboard keystroke heatmap, POS SQLite receipt, TV Azteca 10ft EPG), 3 verified hardware-style metric boxes, stack readout, and direct launch link. On mobile (`< 780px`), stacks cleanly with zero horizontal overflow.

### 3.5 Motion & Choreography Specs
- **Entrance Staging (Blueprint Wipe):** Pure CSS `clip-path: inset(0 0 100% 0)` → `inset(-4%)` with `420ms–520ms cubic-bezier(0.16, 1, 0.3, 1)` staggered by `140ms` across hero/section beats (under ~1.2s total; never blocks interaction).
- **Tactile Controls (Spring Hardware):** `cubic-bezier(0.34, 1.56, 0.64, 1)` (`280ms–320ms`) on the Light/Dark theme switch, `EN / ES` language switch, workbench tab switches, and pressable button `:active` (`scale(0.95)`).
- **Subtle 2.5D Depth:** Gentle pointer-driven perspective tilt (`±4.5deg`, gated behind `@media (hover: hover) and (pointer: fine)`) on the workbench inspection stage.
- **Accessibility:** Wrap all movement/wipes/tilt inside `@media (prefers-reduced-motion: no-preference)`; under `reduce`, fall back to instant state changes / opacity-only transitions. Animate strictly compositor properties (`transform`, `opacity`, `clip-path`).

---

## 4. Curated Outside References

| Reference | Source URL | What to Borrow | What to Ignore |
|---|---|---|---|
| **Zed** | https://zed.dev | Warm drafting-paper surface, hairline grid, editorial serif + technical mono contrast | Light-only focus (we add full Volcanic Charcoal dark mode) |
| **Teenage Engineering** | https://teenage.engineering | Tactile machined controls, numbered model codes (`AL-2026`), hardware telemetry readouts, signal-orange accent | Overly cryptic nav copy (keep ours clear in EN & ES) |
| **Basement Studio** | https://basement.studio | Exposed 1px hairline grids, bold confidence, crisp hover inversions | Pure stark black-only minimalism and the `HUMAN \| MACHINE` toggle |
| **Motion** | https://motion.dev | Crisp architectural staging & choreographed section reveals | Heavy JS animation library runtime (do it in pure CSS + tiny ES6) |
| **Logobook (Hexagon/Geo)** | https://www.logobook.com/shape/hexagon/ | Crisp 1-color monochrome geometric badge discipline | Complex multi-line emblems that break at 16px |

---

## 5. Explicit Anti-Patterns (Do NOT Do)
- **No generic dark SaaS / Linear clones:** Never use cold blue-slate dark backgrounds, glowing purple/blue gradients, or glossy glassmorphism.
- **No 5-chapter scroll-jacked parallax:** Do not trap visitors in a long scroll tunnel before they can inspect live systems.
- **No `HUMAN ↔ AGENT (llms.txt)` UI toggle:** Keep `/llms.txt` and `/llms-full.txt` as quiet semantic links (`<head>` + footer), not a hero mode switch.
- **No plain text-only portfolio accordions or walls of identical text cards:** Every featured system must feel tangible with a live visual miniature + verified metrics.
- **No sterile, flat ease-out-only switches:** Preserve mechanical spring character on tactile switches & subtle 2.5D workbench depth.
- **No text-only wordmark without an emblem:** Keep the `[Al] 24` industrial badge across navbar, favicon, OG cover, and manifest.

---

## 6. Ready-to-Paste Execution Prompt

### Prompt A — For Implementing the Redesign in `/Users/galfan/Developer/alacranium-landing`
> Read `docs/creative-brief.md` and implement the **Precision Instrument Lab on a Warm Drafting Grid** redesign for `alacranium.com` in `/Users/galfan/Developer/alacranium-landing`.
>
> Requirements:
> 1. Replace the 5-chapter 4K parallax stage with the immediate Blueprint-Wipe (`clip-path`) Hero + 4-column Telemetry Rail, keeping the header clean (`[Al] 24 ALACRANIUM`, spring-loaded `EN / ES` and `☀️ / 🌙` toggles, `START A PROJECT →` — no `HUMAN ↔ AGENT` toggle), while preserving all existing bilingual EN/ES routes (`/` and `/es`), Schema.org JSON-LD, `/llms.txt`, `/llms-full.txt`, Umami telemetry hooks, and anti-bot contact modal.
> 2. Implement full **Light (Warm Drafting Paper `#f5f2eb`) & Dark (Volcanic Charcoal `#151412`)** mode using `oklch()` + `light-dark()` + persisted user toggle, with Signal Desert Orange (`#d9480f` / `#ff5a1f`), `Inter` + `Instrument Serif` italic accent + `JetBrains Mono`, and `28px` drafting-grid background.
> 3. Replace the header logo, `favicon.svg`, and `apple-touch-icon` with the chamfered **Element Tile `[Al] 24`** brand mark + uppercase tracked `ALACRANIUM` monospace wordmark.
> 4. Rebuild `#portfolio` as the **Split-Pane Systems Workbench** (`All / Flagship / Re-Arch` filters, numbered `01`–`10` manifest on the left with keyboard `↑/↓` support, and a right-hand inspection deck featuring a custom pure-HTML/CSS/SVG live mini-demo per app, 3 verified metric boxes, subtle 2.5D pointer tilt, and direct live launch links — stacking cleanly with `0px` overflow on mobile `< 780px`).
> 5. Keep all transitions compositor-only (`clip-path`, `transform`, `opacity`), use spring curves (`cubic-bezier(0.34, 1.56, 0.64, 1)`) on tactile switches/buttons, guard hover & tilt with `@media (hover: hover) and (pointer: fine)`, respect `prefers-reduced-motion: reduce`, verify WCAG 2.1 AA contrast in both Light and Dark modes, and ensure `go test -race -count=1 ./...` passes cleanly.
