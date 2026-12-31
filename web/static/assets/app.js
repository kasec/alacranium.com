import { COPY, PROJECTS, ARCH_NODES, WORST_CASE_PROJECTS } from './data.js';

const params = new URLSearchParams(window.location.search);
const IS_SCREENSHOT = params.get('screenshot') === '1';
const FORCED_P = params.has('p') ? clamp01(Number(params.get('p'))) : null;
const FORCED_REDUCED = params.get('reducedMotion') === '1';
const DEV_DATA_MODE = params.get('data'); // ?data=worst enables /break-ui dev-only toggle

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

let currentLang = (window.location.pathname === '/es' || window.location.pathname.startsWith('/es/') || params.get('lang') === 'es') ? 'es' : 'en';
let currentFilter = 'all';
let currentNode = 'clients';
let currentDataFixture = DEV_DATA_MODE || 'demo'; // demo | worst | one | empty
let activeProjectId = null;
let contactToken = '';

// Robust Pulse (Umami v3.5.1) behavioral & funnel telemetry state
const SESSION_STARTED_AT = Date.now();
const pendingTelemetry = [];
const seenChapters = new Set();
const seenSections = new Set();
const viewedProjects = new Set();
let maxChapterSeen = 0;
let maxSectionSeen = 'stage';
let telemetryFlushTimer = null;
let engagementFlushed = false;
let contactFormStarted = false;
let contactFormSubmitted = false;

const CHAPTER_NAMES = {
  1: 'cover',
  2: 'products',
  3: 'speed',
  4: 'craft',
  5: 'closing',
};

function flushTelemetryQueue() {
  if (!window.umami || typeof window.umami.track !== 'function') return false;
  while (pendingTelemetry.length > 0) {
    const [name, props] = pendingTelemetry.shift();
    try {
      window.umami.track(name, props);
    } catch {
      // Telemetry is strictly best-effort and never interrupts UX
    }
  }
  return true;
}

function trackEvent(eventName, props = {}) {
  if (IS_SCREENSHOT) return;
  try {
    if (window.umami && typeof window.umami.track === 'function') {
      flushTelemetryQueue();
      window.umami.track(eventName, props);
      return;
    }
    if (pendingTelemetry.length < 30) {
      pendingTelemetry.push([eventName, props]);
    }
    if (!telemetryFlushTimer) {
      let attempts = 0;
      telemetryFlushTimer = setInterval(() => {
        attempts += 1;
        if (flushTelemetryQueue() || attempts >= 40) {
          clearInterval(telemetryFlushTimer);
          telemetryFlushTimer = null;
        }
      }, 250);
    }
  } catch {
    // Telemetry is strictly best-effort and never interrupts UX
  }
}

function recordChapterView(chapterNum) {
  if (IS_SCREENSHOT || seenChapters.has(chapterNum)) return;
  seenChapters.add(chapterNum);
  if (chapterNum > maxChapterSeen) maxChapterSeen = chapterNum;
  trackEvent('chapter-view', {
    chapter: String(chapterNum),
    name: CHAPTER_NAMES[chapterNum] || String(chapterNum),
  });
}

function viewportClass() {
  const w = window.innerWidth || 1280;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function sendEngagementSummary() {
  if (IS_SCREENSHOT || engagementFlushed) return;
  engagementFlushed = true;
  const engagedSec = Math.min(3600, Math.max(0, Math.round((Date.now() - SESSION_STARTED_AT) / 1000)));
  trackEvent('engagement-summary', {
    max_chapter: String(maxChapterSeen || 1),
    max_section: maxSectionSeen,
    engaged_sec: engagedSec,
    projects_viewed: viewedProjects.size,
    lang: currentLang,
  });
}

function initRobustTelemetry() {
  if (IS_SCREENSHOT) return;

  // 1. Session environment snapshot (once per visit, zero PII)
  trackEvent('session-env', {
    lang: currentLang,
    theme: document.documentElement.dataset.theme || 'dark',
    viewport: viewportClass(),
    reduced_motion: isReducedMotion() ? 'true' : 'false',
    pointer: finePointerQuery.matches ? 'fine' : 'coarse',
  });

  // 2. Section reach milestones via IntersectionObserver
  if ('IntersectionObserver' in window) {
    const sectionOrder = { portfolio: 1, architecture: 2, craft: 3, footer: 4 };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.id || 'footer';
          if (seenSections.has(id)) continue;
          seenSections.add(id);
          if ((sectionOrder[id] || 0) >= (sectionOrder[maxSectionSeen] || 0)) {
            maxSectionSeen = id;
          }
          trackEvent('section-view', { section: id, viewport: viewportClass() });
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.2 }
    );
    for (const sel of ['#portfolio', '#architecture', '#craft', '.site-footer']) {
      const el = document.querySelector(sel);
      if (el) observer.observe(el);
    }
  }

  // 3. Delegated outbound link & key CTA click attribution
  document.addEventListener('click', (e) => {
    const link = e.target?.closest?.('a[href]');
    if (!link) return;
    const rawHref = link.getAttribute('href') || '';
    if (rawHref.startsWith('#')) {
      if (link.id === 'brand-home' || link.classList.contains('stage-primary-btn') || link.classList.contains('header-cta')) {
        trackEvent('cta-click', {
          target: rawHref,
          source: link.id || (link.classList.contains('stage-primary-btn') ? 'stage-beat5' : 'header-nav'),
        });
      }
      return;
    }
    try {
      const url = new URL(link.href, window.location.origin);
      if (url.origin !== window.location.origin) {
        const source = link.id === 'project-dialog-link'
          ? 'dialog'
          : (link.id === 'project-dialog-repo' ? 'dialog-repo' : (link.classList.contains('project-repo-link') ? 'card-repo' : 'card'));
        trackEvent('outbound-click', {
          host: url.hostname,
          source,
        });
      }
    } catch {
      // Ignore malformed hrefs
    }
  });

  // 4. Engagement summary on tab hide / page exit
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      sendEngagementSummary();
    }
  });
  window.addEventListener('pagehide', sendEngagementSummary);
}

async function fetchContactToken() {
  try {
    const res = await fetch('/api/contact/token', { cache: 'no-store' });
    if (!res.ok) return '';
    const data = await res.json();
    contactToken = data.token || '';
    return contactToken;
  } catch {
    return '';
  }
}

// Scroll & pointer state for reversible 2.5D parallax
let targetP = FORCED_P ?? 0;
let renderedP = targetP;
let stageOffsetPx = 0;
let ptrTargetX = 0;
let ptrTargetY = 0;
let ptrX = 0;
let ptrY = 0;
let rafId = null;

// DOM references
const loaderEl = document.getElementById('stage-loader');
const headerEl = document.getElementById('site-header');
const trackEl = document.getElementById('parallax-track');
const stageEl = document.getElementById('parallax-stage');
const coverTitleEl = document.getElementById('cover-title-plane');

const scenes = [1, 2, 3, 4, 5].map((n) => ({
  id: n,
  root: document.getElementById(`scene-${n}`),
  bg: document.getElementById(`s${n}-scene`),
  mid: document.getElementById(`s${n}-mid`),
  near: document.getElementById(`s${n}-near`),
  beat: document.getElementById(`beat-${n}`),
}));

const wipes = {
  column: document.getElementById('wipe-column'),
  beam: document.getElementById('wipe-beam'),
  doorLeft: document.getElementById('wipe-door-left'),
  doorRight: document.getElementById('wipe-door-right'),
};

// Transition windows matching qa_capture.mjs --transitions
const T12 = { start: 0.14, end: 0.20 };
const T23 = { start: 0.36, end: 0.42 };
const T34 = { start: 0.58, end: 0.64 };
const T45 = { start: 0.80, end: 0.86 };

function clamp01(v) {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function invLerp(a, b, v) {
  if (b === a) return 0;
  return clamp01((v - a) / (b - a));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function isReducedMotion() {
  return FORCED_REDUCED || reducedMotionQuery.matches;
}

/* ==========================================================================
   1. Reversible 4K Multi-Plane 2.5D Parallax Engine (nano-banana-parallax §4)
   ========================================================================== */

function computeScrollMetrics() {
  if (FORCED_P !== null) {
    return { p: FORCED_P, pastPx: 0 };
  }
  const rect = trackEl.getBoundingClientRect();
  const scrollable = Math.max(1, trackEl.offsetHeight - window.innerHeight);
  const scrolled = -rect.top;
  const p = clamp01(scrolled / scrollable);
  const pastPx = Math.max(0, scrolled - scrollable);
  return { p, pastPx };
}

function setSceneVisibility(scene, active, zIndex = 1, clipPath = 'none') {
  if (active) {
    scene.root.classList.add('is-active');
    scene.root.style.zIndex = String(zIndex);
    scene.root.style.clipPath = clipPath;
  } else {
    scene.root.classList.remove('is-active');
    scene.root.style.clipPath = 'none';
    scene.bg.style.filter = 'none';
    scene.mid.style.filter = 'none';
    scene.near.style.filter = 'none';
  }
}

function setWipe(el, active, tx = 0, ty = 0, scale = 1) {
  if (active) {
    el.classList.add('is-active');
    el.style.transform = `translate3d(${tx}%, ${ty}%, 0) scale(${scale})`;
  } else {
    el.classList.remove('is-active');
    el.style.transform = '';
  }
}

function applyDepthTransforms(scene, localP, config) {
  const reduced = isReducedMotion();
  const px = reduced ? 0 : ptrX;
  const py = reduced ? 0 : ptrY;

  const sBg = config.bgScale + (reduced ? 0 : localP * config.bgZoom);
  const bgTx = config.bgTx + (reduced ? 0 : localP * config.bgPanX) + px * -0.55;
  const bgTy = config.bgTy + (reduced ? 0 : localP * config.bgPanY) + py * -0.35;
  scene.bg.style.transform = `translate3d(${bgTx.toFixed(3)}%, ${bgTy.toFixed(3)}%, 0) scale(${sBg.toFixed(4)})`;

  const midTx = config.midTx + (reduced ? 0 : localP * config.midPanX) + px * 0.9;
  const midTy = config.midTy + (reduced ? 0 : localP * config.midPanY) + py * 0.55;
  const midScale = config.midScale + (reduced ? 0 : localP * config.midZoom);
  scene.mid.style.transform = `translate3d(${midTx.toFixed(3)}%, ${midTy.toFixed(3)}%, 0) scale(${midScale.toFixed(4)})`;

  const nearTx = config.nearTx + (reduced ? 0 : localP * config.nearPanX) + px * 1.95;
  const nearTy = config.nearTy + (reduced ? 0 : localP * config.nearPanY) + py * 1.1;
  const nearScale = config.nearScale + (reduced ? 0 : localP * config.nearZoom);
  scene.near.style.transform = `translate3d(${nearTx.toFixed(3)}%, ${nearTy.toFixed(3)}%, 0) scale(${nearScale.toFixed(4)})`;

  // Optional selective optical focus during extreme near pass (reset to "none" when ~0)
  if (!reduced && config.nearBlur && localP > 0.72) {
    const blurPx = ((localP - 0.72) / 0.28) * config.nearBlur;
    scene.near.style.filter = blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : 'none';
  } else {
    scene.near.style.filter = 'none';
  }
}

function setBeatState(beatEl, opacity, shiftY = 0, centered = false) {
  const visible = opacity > 0.02;
  beatEl.classList.toggle('is-visible', visible);
  beatEl.style.opacity = visible ? opacity.toFixed(3) : '0';
  const y = isReducedMotion() ? 0 : shiftY;
  if (centered) {
    beatEl.style.transform = `translate3d(-50%, ${y.toFixed(1)}px, 0)`;
  } else {
    beatEl.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
  }
}

function renderStage(p, pastPx) {
  const vh = window.innerHeight || 900;
  const stageOffscreen = pastPx >= vh + 24;

  // Header visibility: strictly hidden & inert at p = 0 per nano-banana-parallax
  const headerVisible = p > 0.035 || pastPx > 0;
  headerEl.dataset.visible = headerVisible ? 'true' : 'false';
  headerEl.dataset.surface = pastPx > 40 ? 'solid' : 'transparent';
  if (headerVisible) {
    headerEl.removeAttribute('inert');
  } else {
    headerEl.setAttribute('inert', '');
  }

  // Smooth handoff from fixed parallax stage into Part B showcase
  if (stageOffscreen) {
    stageEl.style.visibility = 'hidden';
    stageEl.style.pointerEvents = 'none';
    return;
  }
  stageEl.style.visibility = 'visible';
  stageEl.style.pointerEvents = pastPx > 10 ? 'none' : 'auto';
  stageEl.style.transform = pastPx > 0 ? `translate3d(0, ${-pastPx.toFixed(1)}px, 0)` : 'translate3d(0, 0, 0)';

  // Reset all scenes and wipes first so strictly <= 2 scenes (<= 6 textures) stay active
  for (const s of scenes) {
    setSceneVisibility(s, false);
  }
  setWipe(wipes.column, false);
  setWipe(wipes.beam, false);
  setWipe(wipes.doorLeft, false);
  setWipe(wipes.doorRight, false);

  // Scene activation & strict wipe-boundary masking (zero pre-wipe boundary flash!)
  if (p < T12.start) {
    setSceneVisibility(scenes[0], true, 1);
    recordChapterView(1);
  } else if (p < T12.end) {
    // Transition 1 -> 2: Vertical solid titanium column sweeps right-to-left
    const t = smoothstep(invLerp(T12.start, T12.end, p));
    const colTx = 72 - t * 144; // +72% -> -72%, clears 100% of frame at both ends
    const spineCenter = 50 + colTx;
    const clipLeft = Math.max(0, Math.min(100, spineCenter));
    setSceneVisibility(scenes[0], true, 1);
    setSceneVisibility(scenes[1], true, 2, `inset(0 0 0 ${clipLeft.toFixed(2)}%)`);
    setWipe(wipes.column, true, colTx, 0, 1.04);
  } else if (p < T23.start) {
    setSceneVisibility(scenes[1], true, 1);
    recordChapterView(2);
  } else if (p < T23.end) {
    // Transition 2 -> 3: Horizontal titanium beam sweeps bottom-to-top
    const t = smoothstep(invLerp(T23.start, T23.end, p));
    const beamTy = 72 - t * 144; // +72% -> -72%
    const spineCenter = 50 + beamTy;
    const clipTop = Math.max(0, Math.min(100, spineCenter));
    setSceneVisibility(scenes[1], true, 1);
    setSceneVisibility(scenes[2], true, 2, `inset(${clipTop.toFixed(2)}% 0 0 0)`);
    setWipe(wipes.beam, true, 0, beamTy, 1.04);
  } else if (p < T34.start) {
    setSceneVisibility(scenes[2], true, 1);
    recordChapterView(3);
  } else if (p < T34.end) {
    // Transition 3 -> 4: Symmetrical machined blast doors close airtight, swap behind seam, then part
    const t = invLerp(T34.start, T34.end, p);
    let doorOpen = 0;
    if (t < 0.44) {
      doorOpen = 1 - smoothstep(t / 0.44);
    } else if (t <= 0.56) {
      doorOpen = 0;
    } else {
      doorOpen = smoothstep((t - 0.56) / 0.44);
    }
    const shift = doorOpen * 54; // 54% clears viewport cleanly off left/right
    if (t < 0.5) {
      setSceneVisibility(scenes[2], true, 1);
    } else {
      setSceneVisibility(scenes[3], true, 1);
    }
    setWipe(wipes.doorLeft, true, -shift, 0, 1.02);
    setWipe(wipes.doorRight, true, shift, 0, 1.02);
  } else if (p < T45.start) {
    setSceneVisibility(scenes[3], true, 1);
    recordChapterView(4);
  } else if (p < T45.end) {
    // Transition 4 -> 5: Horizontal titanium soffit sweeps top-to-bottom revealing twilight pavilion
    const t = smoothstep(invLerp(T45.start, T45.end, p));
    const beamTy = -72 + t * 144; // -72% -> +72%
    const spineCenter = 50 + beamTy;
    const clipBottom = Math.max(0, Math.min(100, 100 - spineCenter));
    setSceneVisibility(scenes[3], true, 1);
    setSceneVisibility(scenes[4], true, 2, `inset(0 0 ${clipBottom.toFixed(2)}% 0)`);
    setWipe(wipes.beam, true, 0, beamTy, 1.04);
  } else {
    setSceneVisibility(scenes[4], true, 1);
    recordChapterView(5);
  }

  // Within-scene depth choreography (asymmetric edge-clamp keeps cut borders offscreen)
  const lp1 = invLerp(0, T12.end, p);
  if (scenes[0].root.classList.contains('is-active')) {
    applyDepthTransforms(scenes[0], lp1, {
      bgScale: 1.04, bgZoom: 0.08, bgTx: 0, bgTy: 0, bgPanX: -1.4, bgPanY: -0.8,
      midScale: 1.02, midZoom: 0.14, midTx: 0, midTy: 1.5, midPanX: 2.2, midPanY: -3.2,
      nearScale: 1.04, nearZoom: 0.18, nearTx: -1.0, nearTy: 1.0, nearPanX: -5.5, nearPanY: 2.2,
      nearBlur: 2.8,
    });
    if (coverTitleEl) {
      const titleFade = 1 - smoothstep(invLerp(0.04, 0.135, p));
      const titleShift = isReducedMotion() ? 0 : -lp1 * 72;
      coverTitleEl.style.opacity = titleFade.toFixed(3);
      coverTitleEl.style.transform = `translate3d(${(isReducedMotion() ? 0 : ptrX * 0.35).toFixed(2)}%, ${titleShift.toFixed(1)}px, 0)`;
    }
  }

  const lp2 = invLerp(T12.start, T23.end, p);
  if (scenes[1].root.classList.contains('is-active')) {
    applyDepthTransforms(scenes[1], lp2, {
      bgScale: 1.05, bgZoom: 0.06, bgTx: 0.5, bgTy: 0, bgPanX: -1.6, bgPanY: -0.5,
      midScale: 1.02, midZoom: 0.10, midTx: 2.0, midTy: 2.0, midPanX: 3.4, midPanY: 1.4,
      nearScale: 1.04, nearZoom: 0.14, nearTx: 1.5, nearTy: 0, nearPanX: 5.5, nearPanY: -1.0,
      nearBlur: 2.0,
    });
  }

  const lp3 = invLerp(T23.start, T34.end, p);
  if (scenes[2].root.classList.contains('is-active')) {
    applyDepthTransforms(scenes[2], lp3, {
      bgScale: 1.05, bgZoom: 0.06, bgTx: -0.5, bgTy: 0, bgPanX: 1.6, bgPanY: -0.6,
      midScale: 1.02, midZoom: 0.10, midTx: -2.0, midTy: 2.2, midPanX: -3.2, midPanY: 1.5,
      nearScale: 1.04, nearZoom: 0.14, nearTx: -1.5, nearTy: 0, nearPanX: -5.4, nearPanY: -1.2,
      nearBlur: 2.2,
    });
  }

  const lp4 = invLerp(T34.start, T45.end, p);
  if (scenes[3].root.classList.contains('is-active')) {
    applyDepthTransforms(scenes[3], lp4, {
      bgScale: 1.05, bgZoom: 0.07, bgTx: 0.6, bgTy: 0, bgPanX: -1.5, bgPanY: -0.7,
      midScale: 1.02, midZoom: 0.11, midTx: 2.2, midTy: 2.2, midPanX: 3.6, midPanY: 1.2,
      nearScale: 1.04, nearZoom: 0.15, nearTx: 1.5, nearTy: 0, nearPanX: 5.2, nearPanY: -1.0,
      nearBlur: 2.0,
    });
  }

  const lp5 = invLerp(T45.start, 1.0, p);
  if (scenes[4].root.classList.contains('is-active')) {
    applyDepthTransforms(scenes[4], lp5, {
      bgScale: 1.04, bgZoom: 0.07, bgTx: 0, bgTy: 0, bgPanX: 0, bgPanY: -1.0,
      midScale: 1.02, midZoom: 0.08, midTx: 0, midTy: 2.5, midPanX: 0, midPanY: 3.2,
      nearScale: 1.03, nearZoom: 0.12, nearTx: 0, nearTy: 0, nearPanX: 0, nearPanY: -1.4,
      nearBlur: 0,
    });
  }

  // Copy beat opacity windows (strictly inside each chapter's rest window)
  const b1 = 1 - smoothstep(invLerp(0.055, 0.125, p));
  setBeatState(scenes[0].beat, b1, -invLerp(0, 0.125, p) * 18, false);

  const b2In = smoothstep(invLerp(0.195, 0.22, p));
  const b2Out = 1 - smoothstep(invLerp(0.33, 0.358, p));
  setBeatState(scenes[1].beat, b2In * b2Out, (1 - b2In) * 16 - (1 - b2Out) * 14, false);

  const b3In = smoothstep(invLerp(0.415, 0.44, p));
  const b3Out = 1 - smoothstep(invLerp(0.55, 0.578, p));
  setBeatState(scenes[2].beat, b3In * b3Out, (1 - b3In) * 16 - (1 - b3Out) * 14, false);

  const b4In = smoothstep(invLerp(0.635, 0.66, p));
  const b4Out = 1 - smoothstep(invLerp(0.77, 0.798, p));
  setBeatState(scenes[3].beat, b4In * b4Out, (1 - b4In) * 16 - (1 - b4Out) * 14, false);

  const b5In = smoothstep(invLerp(0.855, 0.885, p));
  setBeatState(scenes[4].beat, b5In, (1 - b5In) * 18, true);

  if (IS_SCREENSHOT) {
    updateQATextBoxes();
  }
}

function tick() {
  const { p, pastPx } = computeScrollMetrics();
  targetP = p;
  stageOffsetPx = pastPx;

  if (IS_SCREENSHOT || isReducedMotion()) {
    renderedP = targetP;
    ptrX = 0;
    ptrY = 0;
  } else {
    renderedP += (targetP - renderedP) * 0.22;
    if (Math.abs(targetP - renderedP) < 0.00025) renderedP = targetP;
    ptrX += (ptrTargetX - ptrX) * 0.1;
    ptrY += (ptrTargetY - ptrY) * 0.1;
  }

  renderStage(renderedP, stageOffsetPx);

  const needsMore =
    !IS_SCREENSHOT &&
    (Math.abs(targetP - renderedP) > 0.00025 ||
      Math.abs(ptrTargetX - ptrX) > 0.002 ||
      Math.abs(ptrTargetY - ptrY) > 0.002);

  if (needsMore) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = null;
  }
}

function requestTick() {
  if (rafId === null) {
    rafId = requestAnimationFrame(tick);
  }
}

/* ==========================================================================
   2. Bilingual I18N, Project Explorer, Architecture Inspector & Dialogs
   ========================================================================== */

function getActiveProjects() {
  if (currentDataFixture === 'empty') return [];
  if (currentDataFixture === 'one') return [PROJECTS[0]];
  if (currentDataFixture === 'worst') return WORST_CASE_PROJECTS;
  return PROJECTS;
}

function applyLanguage(lang) {
  currentLang = lang === 'es' ? 'es' : 'en';
  document.documentElement.lang = currentLang;
  const dict = COPY[currentLang];
  document.title = dict.pageTitle;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && dict[key] !== undefined) {
      el.textContent = dict[key];
    }
  });

  document.querySelectorAll('[data-svg-i18n]').forEach((el) => {
    const key = el.getAttribute('data-svg-i18n');
    if (key && dict.svg[key] !== undefined) {
      el.textContent = dict.svg[key];
    }
  });

  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.setAttribute('aria-checked', btn.dataset.langBtn === currentLang ? 'true' : 'false');
  });

  updateThemeButtonLabel();
  renderProjects();
  renderArchInspector(currentNode);

  if (activeProjectId) {
    const dlg = document.getElementById('project-dialog');
    if (dlg && dlg.open) {
      populateProjectDialog(activeProjectId);
    }
  }
}

function formatCount(count) {
  const dict = COPY[currentLang];
  if (count === 1) return dict.countOne;
  return dict.countMany.replace('{n}', new Intl.NumberFormat(currentLang).format(count));
}

function renderProjects() {
  const grid = document.getElementById('project-grid');
  const countEl = document.getElementById('portfolio-count');
  const dict = COPY[currentLang];

  const source = getActiveProjects();
  const filtered = currentFilter === 'all'
    ? source
    : source.filter((p) => p.category === currentFilter);

  countEl.textContent = formatCount(filtered.length);
  grid.textContent = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'project-empty';

    const h = document.createElement('h3');
    h.textContent = dict.emptyTitle;
    const p = document.createElement('p');
    p.className = 'section-lead';
    p.textContent = dict.emptyBody;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-nav-btn';
    btn.textContent = dict.emptyReset;
    btn.addEventListener('click', () => setFilter('all'));

    empty.append(h, p, btn);
    grid.appendChild(empty);
    return;
  }

  for (const proj of filtered) {
    const loc = proj[currentLang];
    const card = document.createElement('article');
    card.className = 'project-card';

    // Row 1: Domain + live state (plain typography, zero decorative pill clutter)
    const domainRow = document.createElement('div');
    domainRow.className = 'project-domain-row';
    const domSpan = document.createElement('span');
    domSpan.className = 'project-domain';
    domSpan.textContent = proj.domain;
    const stateSpan = document.createElement('span');
    stateSpan.className = 'project-state';
    stateSpan.dataset.live = proj.url ? 'true' : 'false';
    stateSpan.textContent = proj.url ? dict.cardLive : dict.cardLocal;
    domainRow.append(domSpan, stateSpan);

    // Row 2: Clickable Title (covers entire card via ::after)
    const title = document.createElement('h3');
    title.className = 'project-title';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'project-trigger';
    trigger.textContent = proj.name;
    trigger.addEventListener('click', () => openProjectDialog(proj.id));
    title.appendChild(trigger);

    // Row 3: Clamped summary
    const summary = document.createElement('p');
    summary.className = 'project-summary';
    summary.textContent = loc.summary;

    // Row 4: Stack summary + optional external link
    const footer = document.createElement('div');
    footer.className = 'project-footer';
    const stackLine = document.createElement('span');
    stackLine.className = 'project-stack-line';
    stackLine.textContent = proj.stack.slice(0, 3).join(' / ');
    stackLine.title = proj.stack.join(' / ');
    footer.appendChild(stackLine);

    if (proj.url || proj.repoUrl) {
      const actions = document.createElement('div');
      actions.className = 'project-footer-actions';
      if (proj.repoUrl) {
        const repo = document.createElement('a');
        repo.className = 'project-ext-link project-repo-link';
        repo.href = proj.repoUrl;
        repo.target = '_blank';
        repo.rel = 'noopener noreferrer';
        repo.setAttribute('aria-label', `${proj.name} GitHub repository`);
        repo.innerHTML = `<span>${dict.dialogSource}</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11 5M6 5h5v5"/></svg>`;
        actions.appendChild(repo);
      }
      if (proj.url) {
        const ext = document.createElement('a');
        ext.className = 'project-ext-link';
        ext.href = proj.url;
        ext.target = '_blank';
        ext.rel = 'noopener noreferrer';
        ext.setAttribute('aria-label', `${proj.name} (${proj.domain})`);
        ext.innerHTML = `<span>${dict.dialogVisit}</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11 5M6 5h5v5"/></svg>`;
        actions.appendChild(ext);
      }
      footer.appendChild(actions);
    } else {
      const localHint = document.createElement('span');
      localHint.className = 'project-stack-line';
      localHint.textContent = dict.cardInspect;
      footer.appendChild(localHint);
    }

    card.append(domainRow, title, summary, footer);
    grid.appendChild(card);
  }
}

function setFilter(nextFilter) {
  currentFilter = nextFilter;
  document.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.setAttribute('aria-selected', tab.dataset.filter === nextFilter ? 'true' : 'false');
  });
  trackEvent('portfolio-filter', { filter: nextFilter });
  renderProjects();
}

function renderArchInspector(nodeKey, fromUser = false, layout = 'desktop') {
  currentNode = ARCH_NODES[nodeKey] ? nodeKey : 'clients';
  const data = ARCH_NODES[currentNode][currentLang];
  const panel = document.getElementById('arch-inspector');

  document.querySelectorAll('.arch-node, .arch-mobile-node').forEach((n) => {
    n.setAttribute('aria-pressed', n.dataset.node === currentNode ? 'true' : 'false');
  });
  if (fromUser) {
    trackEvent('arch-node-select', { node: currentNode, layout });
  }

  panel.textContent = '';
  const h = document.createElement('h3');
  h.textContent = data.title;
  const p = document.createElement('p');
  p.textContent = data.summary;
  const ul = document.createElement('ul');
  for (const item of data.bullets) {
    const li = document.createElement('li');
    li.textContent = item;
    ul.appendChild(li);
  }
  panel.append(h, p, ul);
}

/* ==========================================================================
   3. Native <dialog> Case Study & Contact Sheet Controllers
   ========================================================================== */

const projectDialog = document.getElementById('project-dialog');
const contactDialog = document.getElementById('contact-dialog');

function populateProjectDialog(id) {
  const list = getActiveProjects();
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) return;
  const proj = list[idx];
  const loc = proj[currentLang];
  const dict = COPY[currentLang];
  activeProjectId = proj.id;

  document.getElementById('project-dialog-domain').textContent = proj.domain;
  document.getElementById('project-dialog-title').textContent = proj.name;

  const body = document.getElementById('project-dialog-body');
  body.textContent = '';

  const roleP = document.createElement('p');
  roleP.className = 'dialog-role';
  roleP.textContent = loc.role;

  const sumP = document.createElement('p');
  sumP.className = 'dialog-summary';
  sumP.textContent = loc.summary;

  const capSec = document.createElement('section');
  capSec.className = 'dialog-section';
  const capH = document.createElement('h3');
  capH.textContent = dict.dialogCapabilities;
  const capUl = document.createElement('ul');
  capUl.className = 'dialog-highlights';
  for (const line of loc.highlights) {
    const li = document.createElement('li');
    li.textContent = line;
    capUl.appendChild(li);
  }
  capSec.append(capH, capUl);

  const stackSec = document.createElement('section');
  stackSec.className = 'dialog-section';
  const stackH = document.createElement('h3');
  stackH.textContent = dict.dialogStack;
  const stackUl = document.createElement('ul');
  stackUl.className = 'dialog-stack-list';
  for (const tech of proj.stack) {
    const li = document.createElement('li');
    li.textContent = tech;
    stackUl.appendChild(li);
  }
  stackSec.append(stackH, stackUl);

  const accessSec = document.createElement('section');
  accessSec.className = 'dialog-section';
  const accessH = document.createElement('h3');
  accessH.textContent = dict.dialogAccess;
  const accessP = document.createElement('p');
  accessP.className = 'dialog-access';
  accessP.textContent = loc.access;
  accessSec.append(accessH, accessP);

  body.append(roleP, sumP, capSec, stackSec, accessSec);
  body.scrollTop = 0;

  const repoLink = document.getElementById('project-dialog-repo');
  if (repoLink) {
    if (proj.repoUrl) {
      repoLink.href = proj.repoUrl;
      repoLink.textContent = dict.dialogSource;
      repoLink.hidden = false;
    } else {
      repoLink.removeAttribute('href');
      repoLink.hidden = true;
    }
  }

  const link = document.getElementById('project-dialog-link');
  if (proj.url) {
    link.href = proj.url;
    link.textContent = dict.dialogVisit;
    link.removeAttribute('aria-disabled');
  } else {
    link.removeAttribute('href');
    link.textContent = dict.dialogPrototype;
    link.setAttribute('aria-disabled', 'true');
  }

  const prevBtn = document.getElementById('project-prev');
  const nextBtn = document.getElementById('project-next');
  const hasMultiple = list.length > 1;
  prevBtn.disabled = !hasMultiple;
  nextBtn.disabled = !hasMultiple;
}

function openProjectDialog(id) {
  populateProjectDialog(id);
  const proj = getActiveProjects().find((p) => p.id === id);
  viewedProjects.add(id);
  trackEvent('project-inspect', {
    id,
    category: proj?.category || 'unknown',
    source: 'card',
  });
  if (!projectDialog.open) {
    projectDialog.showModal();
  }
  const closeBtn = projectDialog.querySelector('.icon-close-btn');
  if (closeBtn) closeBtn.focus({ preventScroll: true });
}

function stepProjectDialog(dir) {
  const list = getActiveProjects();
  if (list.length <= 1 || !activeProjectId) return;
  const idx = list.findIndex((p) => p.id === activeProjectId);
  const nextIdx = (idx + dir + list.length) % list.length;
  const nextProj = list[nextIdx];
  populateProjectDialog(nextProj.id);
  viewedProjects.add(nextProj.id);
  trackEvent('project-inspect', {
    id: nextProj.id,
    category: nextProj.category || 'unknown',
    source: 'dialog-nav',
  });
}

function openContactDialog(source = 'cta') {
  contactFormStarted = false;
  contactFormSubmitted = false;
  trackEvent('contact-open', { source, lang: currentLang });
  contactToken = '';
  fetchContactToken();
  if (!contactDialog.open) {
    contactDialog.showModal();
  }
  const nameInput = document.getElementById('contact-name');
  if (nameInput) nameInput.focus({ preventScroll: true });
}

function wireDialogBackdropClose(dialog) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      dialog.close();
    }
  });
}

/* ==========================================================================
   4. Contact Form Submission (Real Server Validation via POST /api/contact)
   ========================================================================== */

const contactForm = document.getElementById('contact-form');
const contactStatus = document.getElementById('contact-status');
const contactSubmit = document.getElementById('contact-submit');

function setFieldErrors(errors = {}) {
  contactForm.querySelectorAll('[data-error-for]').forEach((el) => {
    const field = el.getAttribute('data-error-for');
    el.textContent = errors[field] || '';
  });
}

contactForm.addEventListener('input', () => {
  if (!contactFormStarted) {
    contactFormStarted = true;
    trackEvent('contact-start', { lang: currentLang });
  }
});

contactDialog.addEventListener('close', () => {
  if (contactFormStarted && !contactFormSubmitted) {
    trackEvent('contact-abandon', { lang: currentLang });
  }
});

contactForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const dict = COPY[currentLang];
  setFieldErrors({});
  contactStatus.textContent = '';
  contactStatus.removeAttribute('data-tone');

  const formData = new FormData(contactForm);
  if (!contactToken) {
    await fetchContactToken();
  }
  const payload = {
    name: String(formData.get('name') || '').trim(),
    email: String(formData.get('email') || '').trim(),
    project: String(formData.get('project') || ''),
    message: String(formData.get('message') || '').trim(),
    website: String(formData.get('website') || ''),
    token: contactToken,
    lang: currentLang,
  };

  const clientErrors = {};
  if (payload.name.length < 2) clientErrors.name = dict.contactErrName;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) clientErrors.email = dict.contactErrEmail;
  if (payload.message.length < 10) clientErrors.message = dict.contactErrMessage;

  if (Object.keys(clientErrors).length > 0) {
    trackEvent('contact-validation-error', {
      fields: Object.keys(clientErrors).join(','),
      source: 'client',
    });
    setFieldErrors(clientErrors);
    const firstKey = Object.keys(clientErrors)[0];
    const firstInput = contactForm.querySelector(`[name="${firstKey}"]`);
    if (firstInput) firstInput.focus({ preventScroll: true });
    return;
  }

  contactSubmit.disabled = true;
  contactSubmit.textContent = dict.contactSending;

  try {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      trackEvent('contact-submit', { scope: payload.project, status: String(res.status), lang: currentLang });
      if (data.errors) {
        trackEvent('contact-validation-error', {
          fields: Object.keys(data.errors).join(','),
          source: 'server',
        });
        setFieldErrors(data.errors);
      }
      if (data.message) {
        contactStatus.textContent = data.message;
        contactStatus.dataset.tone = 'err';
      }
      // Refresh single-use token if the previous one was rejected or consumed
      fetchContactToken();
    } else {
      contactFormSubmitted = true;
      trackEvent('contact-submit', { scope: payload.project, status: 'ok', lang: currentLang });
      contactStatus.textContent = data.message;
      contactStatus.dataset.tone = 'ok';
      contactForm.reset();
      contactToken = '';
      fetchContactToken();
    }
  } catch {
    trackEvent('contact-submit', { scope: payload.project, status: 'network', lang: currentLang });
    contactStatus.textContent = dict.contactNetworkErr;
    contactStatus.dataset.tone = 'err';
  } finally {
    contactSubmit.disabled = false;
    contactSubmit.textContent = COPY[currentLang].contactSubmit;
  }
});

/* ==========================================================================
   5. Theme Toggle (oklch + light-dark + color-scheme)
   ========================================================================== */

function updateThemeButtonLabel() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const isLight = document.documentElement.dataset.theme === 'light';
  btn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
  btn.textContent = isLight ? COPY[currentLang].themeDark : COPY[currentLang].themeLight;
}

function toggleTheme() {
  const isLight = document.documentElement.dataset.theme === 'light';
  const next = isLight ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', next === 'light' ? '#f6f7f9' : '#12151c');
  }
  updateThemeButtonLabel();
}

/* ==========================================================================
   6. Dev-Only /break-ui Toggle (?data=worst)
   ========================================================================== */

function mountBreakUIToggle() {
  if (!DEV_DATA_MODE) return;
  const bar = document.createElement('div');
  bar.className = 'break-ui-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Dev data fixture switch');

  const states = [
    { key: 'demo', label: 'Demo' },
    { key: 'worst', label: 'Worst case' },
    { key: 'one', label: 'Single' },
    { key: 'empty', label: 'Empty' },
  ];

  const buttons = [];
  for (const st of states) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'break-ui-btn';
    btn.textContent = st.label;
    btn.setAttribute('aria-pressed', currentDataFixture === st.key ? 'true' : 'false');
    btn.addEventListener('click', () => {
      currentDataFixture = st.key;
      const u = new URL(window.location.href);
      u.searchParams.set('data', st.key);
      window.history.replaceState(null, '', u);
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', states[i].key === st.key ? 'true' : 'false'));
      renderProjects();
    });
    buttons.push(btn);
    bar.appendChild(btn);
  }
  document.body.appendChild(bar);
}

/* ==========================================================================
   7. QA Hooks (nano-banana-parallax §5: ?p, ?screenshot=1, ?reducedMotion=1)
   ========================================================================== */

const colorCtx = (() => {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  return c.getContext('2d', { willReadFrequently: true });
})();

function rgbStringToHex(cssColor) {
  if (!colorCtx) return '#f2f4f8';
  colorCtx.clearRect(0, 0, 1, 1);
  colorCtx.fillStyle = '#f2f4f8';
  colorCtx.fillStyle = cssColor;
  colorCtx.fillRect(0, 0, 1, 1);
  const [r, g, b] = colorCtx.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

function updateQATextBoxes() {
  const boxes = [];
  const candidates = document.querySelectorAll(
    '.story-beat.is-visible .cover-brand-name, .story-beat.is-visible .cover-heading, .story-beat.is-visible .cover-tagline, .story-beat.is-visible .cover-meta-domain, .story-beat.is-visible .cover-meta-stack, .story-beat.is-visible .stage-ghost-btn, .story-beat.is-visible .beat-heading, .story-beat.is-visible .beat-body, .story-beat.is-visible .stage-primary-btn, .site-header[data-visible="true"] .brand-wordmark, .site-header[data-visible="true"] .header-cta'
  );
  for (const el of candidates) {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
    boxes.push({
      label: el.className.split(' ')[0] || el.tagName.toLowerCase(),
      color: rgbStringToHex(cs.color),
      fontSize: parseFloat(cs.fontSize) || 16,
      fontWeight: parseInt(cs.fontWeight, 10) || 400,
      x0: Math.round(rect.left),
      y0: Math.round(rect.top),
      x1: Math.round(rect.right),
      y1: Math.round(rect.bottom),
    });
  }
  window.__QA_TEXT_BOXES__ = boxes;
}

/* ==========================================================================
   8. Boot Loader, Image Warm-Decoding & Event Wiring
   ========================================================================== */

function waitForImage(img) {
  return new Promise((resolve) => {
    if (!img || (img.complete && img.naturalWidth > 0)) {
      resolve();
      return;
    }
    const done = () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    img.addEventListener('load', done);
    img.addEventListener('error', done);
    setTimeout(done, 2500);
  });
}

async function boot() {
  applyLanguage(currentLang);
  mountBreakUIToggle();

  // Wire controls
  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyLanguage(btn.dataset.langBtn);
      trackEvent('lang-switch', { lang: btn.dataset.langBtn });
    });
  });
  document.getElementById('footer-lang-toggle')?.addEventListener('click', () => {
    const next = currentLang === 'en' ? 'es' : 'en';
    applyLanguage(next);
    trackEvent('lang-switch', { lang: next });
  });
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    toggleTheme();
    trackEvent('theme-toggle', { theme: document.documentElement.dataset.theme });
  });

  document.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => setFilter(tab.dataset.filter));
  });

  document.querySelectorAll('.arch-node, .arch-mobile-node').forEach((node) => {
    const layout = node.classList.contains('arch-mobile-node') ? 'mobile' : 'desktop';
    const activate = () => renderArchInspector(node.dataset.node, true, layout);
    node.addEventListener('click', activate);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  });

  document.getElementById('project-dialog-link')?.addEventListener('click', (e) => {
    if (activeProjectId) {
      let host = '';
      try {
        host = new URL(e.currentTarget.href).hostname;
      } catch {
        host = '';
      }
      trackEvent('project-visit', { id: activeProjectId, host });
    }
  });

  document.getElementById('open-contact-hero')?.addEventListener('click', () => openContactDialog('hero'));
  document.getElementById('open-contact-header')?.addEventListener('click', () => openContactDialog('header'));
  document.getElementById('open-contact-cta')?.addEventListener('click', () => openContactDialog('craft'));
  document.getElementById('project-prev')?.addEventListener('click', () => stepProjectDialog(-1));
  document.getElementById('project-next')?.addEventListener('click', () => stepProjectDialog(1));

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeDialog);
      if (target && target.open) target.close();
    });
  });

  wireDialogBackdropClose(projectDialog);
  wireDialogBackdropClose(contactDialog);

  projectDialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') stepProjectDialog(-1);
    if (e.key === 'ArrowRight') stepProjectDialog(1);
  });

  window.addEventListener('scroll', requestTick, { passive: true });
  window.addEventListener('resize', requestTick, { passive: true });

  window.addEventListener('pointermove', (e) => {
    if (!finePointerQuery.matches || isReducedMotion() || IS_SCREENSHOT) return;
    ptrTargetX = (e.clientX / window.innerWidth - 0.5) * 2;
    ptrTargetY = (e.clientY / window.innerHeight - 0.5) * 2;
    requestTick();
  }, { passive: true });

  // Deterministic QA mode (?screenshot=1)
  if (IS_SCREENSHOT) {
    loaderEl.style.display = 'none';
    const { p, pastPx } = computeScrollMetrics();
    renderedP = p;
    renderStage(p, pastPx);

    const activeImgs = Array.from(document.querySelectorAll('.scene.is-active img, .wipe-layer.is-active'));
    await Promise.all([...activeImgs.map(waitForImage), document.fonts.ready]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    renderStage(p, pastPx);
    document.body.id = 'screenshot-ready';
    return;
  }

  // Normal boot: gate strictly on Beat-0 imgs (complete && naturalWidth > 0)
  const beat0Imgs = [scenes[0].bg, scenes[0].mid, scenes[0].near];
  renderStage(renderedP, 0);
  await Promise.all(beat0Imgs.map(waitForImage));
  loaderEl.classList.add('is-ready');
  requestTick();
  initRobustTelemetry();

  // Asynchronously warm-decode offscreen 4K layers after Beat 0 boots
  const allLayers = Array.from(document.querySelectorAll('.scene:not(#scene-1) img, .wipe-layer'));
  setTimeout(() => {
    for (const img of allLayers) {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    }
  }, 300);
}

boot();
