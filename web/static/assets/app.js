import { COPY, PROJECTS, ARCH_NODES, WORST_CASE_PROJECTS } from './data.js';

const params = new URLSearchParams(window.location.search);
const IS_SCREENSHOT = params.get('screenshot') === '1';
const FORCED_REDUCED = params.get('reducedMotion') === '1';
const DEV_DATA_MODE = params.get('data');

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

let currentLang =
  window.location.pathname === '/es' ||
  window.location.pathname.startsWith('/es/') ||
  params.get('lang') === 'es'
    ? 'es'
    : 'en';
let currentFilter = 'all';
let currentNode = 'clients';
let currentDataFixture = DEV_DATA_MODE || 'demo';
let activeProjectId = PROJECTS[0]?.id || null;
let contactToken = '';

// Pulse (Umami v3.5.1) behavioral telemetry state (best-effort, zero PII)
const SESSION_STARTED_AT = Date.now();
const pendingTelemetry = [];
const seenSections = new Set();
const viewedProjects = new Set();
let maxSectionSeen = 'hero';
let telemetryFlushTimer = null;
let engagementFlushed = false;
let contactFormStarted = false;
let contactFormSubmitted = false;

function isReducedMotion() {
  return FORCED_REDUCED || reducedMotionQuery.matches;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ==========================================================================
   1. Pulse Telemetry (Best-Effort Umami Queue)
   ========================================================================== */

function flushTelemetryQueue() {
  if (!window.umami || typeof window.umami.track !== 'function') return false;
  while (pendingTelemetry.length > 0) {
    const [name, props] = pendingTelemetry.shift();
    try {
      window.umami.track(name, props);
    } catch {
      // Never interrupt UX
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
    if (pendingTelemetry.length < 30) pendingTelemetry.push([eventName, props]);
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
    // Never interrupt UX
  }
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
    max_section: maxSectionSeen,
    engaged_sec: engagedSec,
    projects_viewed: viewedProjects.size,
    lang: currentLang,
  });
}

function initTelemetry() {
  if (IS_SCREENSHOT) return;
  trackEvent('session-env', {
    lang: currentLang,
    theme: document.documentElement.dataset.theme || 'light',
    viewport: viewportClass(),
    reduced_motion: isReducedMotion() ? 'true' : 'false',
    pointer: finePointerQuery.matches ? 'fine' : 'coarse',
  });

  if ('IntersectionObserver' in window) {
    const order = { hero: 1, portfolio: 2, architecture: 3, craft: 4, footer: 5 };
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.id || 'footer';
          if (seenSections.has(id)) continue;
          seenSections.add(id);
          if ((order[id] || 0) >= (order[maxSectionSeen] || 0)) maxSectionSeen = id;
          trackEvent('section-view', { section: id, viewport: viewportClass() });
          obs.unobserve(entry.target);
        }
      },
      { threshold: 0.2 }
    );
    for (const sel of ['#hero', '#portfolio', '#architecture', '#craft', '.site-footer']) {
      const el = document.querySelector(sel);
      if (el) obs.observe(el);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sendEngagementSummary();
  });
  window.addEventListener('pagehide', sendEngagementSummary);
}

/* ==========================================================================
   2. Blueprint Wipe Reveal & Subtle 2.5D Workbench Pointer Depth
   ========================================================================== */

function initBlueprintWipes() {
  const nodes = Array.from(document.querySelectorAll('.bp-wipe'));
  if (IS_SCREENSHOT || isReducedMotion() || !('IntersectionObserver' in window)) {
    nodes.forEach((el) => el.classList.add('is-in'));
    return;
  }

  // Immediate staggered choreography for hero elements above the fold
  const heroNodes = Array.from(document.querySelectorAll('#hero .bp-wipe'));
  heroNodes.forEach((el, i) => {
    setTimeout(() => el.classList.add('is-in'), 80 + i * 120);
  });

  const rest = nodes.filter((el) => !heroNodes.includes(el));
  const obs = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        obs.unobserve(entry.target);
      }
    },
    { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
  );
  rest.forEach((el) => obs.observe(el));
}

function initWorkbenchTilt() {
  const detail = document.getElementById('workbench-detail');
  if (!detail || !finePointerQuery.matches || isReducedMotion() || IS_SCREENSHOT) return;
  detail.addEventListener('pointermove', (e) => {
    if (isReducedMotion()) return;
    const r = detail.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    detail.style.transform = `perspective(1000px) rotateY(${(x * 3.8).toFixed(2)}deg) rotateX(${(-y * 3.8).toFixed(2)}deg)`;
  });
  detail.addEventListener('pointerleave', () => {
    detail.style.transform = '';
  });
}

/* ==========================================================================
   3. Live Pure-HTML/SVG Miniature Demos (All 10 Systems)
   ========================================================================== */

function renderMiniDemo(id) {
  switch (id) {
    case 'designobo':
      return `
        <div class="md-canvas">
          <div class="md-card"><strong>MCP / SSE</strong><span>save_screen()</span><span style="color:var(--live)">● 42ms sync</span></div>
          <div class="md-card"><strong>creative-board.html</strong><span>★ Favorite</span><span>"drafting grid"</span></div>
          <div class="md-cursor"></div>
        </div>`;
    case 'kaiboard':
      return `
        <div class="md-keys">
          <span>A</span><span class="hit">L</span><span>A</span><span>C</span>
          <span class="hit">R</span><span>A</span><span>N</span><span>I</span>
          <div class="md-keys-meta">96 WPM · 99.4% ACCURACY · 0 KB JS FRAMEWORK</div>
        </div>`;
    case 'bubble-league':
      return `
        <div class="md-arena">
          ${Array.from({ length: 18 }, (_, i) => `<span class="md-cell${[4, 5, 10, 13, 14].includes(i) ? ' active' : ''}"></span>`).join('')}
        </div>`;
    case 'ganado-app':
      return `
        <div class="md-tag">
          <span>MX · SINIIGA OFFLINE OCR</span>
          <strong>10 0482 9173</strong>
          <div class="md-scan"></div>
        </div>`;
    case 'punto-de-venta':
      return `
        <div class="md-pos">
          <div><span>01 · Cafe Grano 500g</span><strong>$240.00</strong></div>
          <div><span>02 · Molino Acero</span><strong>$890.00</strong></div>
          <div class="md-pos-total"><span>SQLITE TX · EFFECT TS</span><strong>$1,130.00</strong></div>
        </div>`;
    case 'pulse-telemetry':
      return `
        <div class="md-pulse">
          <div style="display:flex;justify-content:space-between;color:var(--ink-muted);"><span>PULSE.ALACRANIUM.COM</span><span style="color:var(--live)">● UMAMI 3.5</span></div>
          <div class="md-bars">
            ${[28, 42, 36, 58, 72, 64, 96, 80, 68, 86]
              .map((h, i) => `<span class="md-bar${i === 6 || i === 9 ? ' peak' : ''}" style="block-size:${h}%"></span>`)
              .join('')}
          </div>
        </div>`;
    case 'autos-scan':
      return `
        <div class="md-fuse">
          <div class="md-fuse-grid">
            ${Array.from({ length: 15 }, (_, i) => `<span class="md-f${[1, 7, 11, 14].includes(i) ? ' hot' : ''}">F${i + 1}</span>`).join('')}
          </div>
          <div style="font-family:var(--font-mono);font-size:0.625rem;color:var(--accent);">INTERACTIVE SVG FUSEBOX · RELAY #08 (15A)</div>
        </div>`;
    case 'azteca-rearch':
      return `
        <div class="md-epg">
          <div class="md-epg-row"><span class="md-epg-ch">CH 01</span><span class="md-epg-bar live">Azteca Uno · 10ft Leanback Live</span></div>
          <div class="md-epg-row"><span class="md-epg-ch">CH 07</span><span class="md-epg-bar">Azteca 7 · 24h EPG Window</span></div>
          <div class="md-epg-row"><span class="md-epg-ch">CH 40</span><span class="md-epg-bar">ADN 40 · Zero 250-Script Waterfall</span></div>
        </div>`;
    case 'streaming-lab':
      return `
        <div class="md-epg">
          <div class="md-epg-row"><span class="md-epg-ch">HLS</span><span class="md-epg-bar live">master.m3u8 · Low-Latency Proxy</span></div>
          <div class="md-epg-row"><span class="md-epg-ch">DASH</span><span class="md-epg-bar">ClearKey MPEG-DASH · Go 1.24 SSE</span></div>
        </div>`;
    case 'izzi-tv-flow':
      return `
        <div class="md-epg">
          <div class="md-epg-row"><span class="md-epg-ch">STEP 1</span><span class="md-epg-bar live">Next.js RSC + Contentful Live Parse</span></div>
          <div class="md-epg-row"><span class="md-epg-ch">STEP 2</span><span class="md-epg-bar">60s TTL Cache · singleflight · Honest 502</span></div>
        </div>`;
    default:
      return `
        <div class="md-canvas">
          <div class="md-card"><strong>LIVE RUNTIME</strong><span>Go / Effect TS</span></div>
          <div class="md-card"><strong>WCAG 2.1 AA</strong><span>Verified</span></div>
        </div>`;
  }
}

/* ==========================================================================
   4. Split-Pane Systems Workbench
   ========================================================================== */

function getSourceProjects() {
  if (currentDataFixture === 'worst') return WORST_CASE_PROJECTS;
  if (currentDataFixture === 'one') return PROJECTS.slice(0, 1);
  if (currentDataFixture === 'empty') return [];
  return PROJECTS;
}

function getFilteredProjects() {
  const list = getSourceProjects();
  if (currentFilter === 'all') return list;
  return list.filter((p) => p.category === currentFilter);
}

function renderWorkbench(animateSwap = false) {
  const dict = COPY[currentLang];
  const filtered = getFilteredProjects();
  const shell = document.getElementById('workbench-shell');
  const emptyEl = document.getElementById('workbench-empty');
  const listEl = document.getElementById('workbench-list');
  const countEl = document.getElementById('portfolio-count');

  if (countEl) {
    countEl.textContent =
      filtered.length === 1
        ? dict.countOne
        : dict.countMany.replace('{n}', String(filtered.length));
  }

  if (filtered.length === 0) {
    if (shell) shell.hidden = true;
    if (emptyEl) emptyEl.hidden = false;
    return;
  }

  if (shell) shell.hidden = false;
  if (emptyEl) emptyEl.hidden = true;

  if (!filtered.some((p) => p.id === activeProjectId)) {
    activeProjectId = filtered[0].id;
  }

  listEl.innerHTML = '';
  filtered.forEach((proj, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const isActive = proj.id === activeProjectId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wb-row' + (isActive ? ' active' : '');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(isActive));
    btn.dataset.projectId = proj.id;
    btn.innerHTML = `
      <span class="wb-row-l">
        <span class="wb-num">${num}</span>
        <span class="wb-name">${escapeHtml(proj.name)}</span>
      </span>
      <span class="wb-tag">${escapeHtml(proj.unitTag || (proj.category === 'rearch' ? 'RE-ARCH' : 'LIVE'))}</span>
    `;
    btn.addEventListener('click', () => {
      if (activeProjectId === proj.id) return;
      activeProjectId = proj.id;
      viewedProjects.add(proj.id);
      trackEvent('project-select', { id: proj.id, category: proj.category });
      renderWorkbench(true);
    });
    listEl.appendChild(btn);
  });

  const activeIdx = Math.max(0, filtered.findIndex((p) => p.id === activeProjectId));
  const proj = filtered[activeIdx];
  const loc = proj[currentLang] || proj.en;
  const detail = document.getElementById('workbench-detail');

  const applyDetail = () => {
    const num = String(activeIdx + 1).padStart(2, '0');
    const unitTag = proj.unitTag || (proj.category === 'rearch' ? 'RE-ARCH' : 'FLAGSHIP');
    document.getElementById('wb-unit-code').textContent = `UNIT ${num} · ${unitTag}`;
    document.getElementById('wb-domain').textContent = `● ${proj.domain}`;
    document.getElementById('wb-title').textContent = proj.name;
    document.getElementById('wb-role').textContent = loc.role;
    document.getElementById('wb-summary').textContent = loc.summary;
    document.getElementById('wb-demo').innerHTML = renderMiniDemo(proj.id);

    const metrics = proj.metrics || [
      ['RUNTIME', proj.stack[0] || 'Go'],
      ['STATUS', proj.url ? dict.cardLive : dict.cardLocal],
      ['STACK', `${proj.stack.length} layers`],
    ];
    document.getElementById('wb-metrics').innerHTML = metrics
      .map(
        ([label, val]) =>
          `<div class="wb-metric-cell"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(val)}</dd></div>`
      )
      .join('');

    document.getElementById('wb-highlights').innerHTML = (loc.highlights || [])
      .slice(0, 3)
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join('');

    document.getElementById('wb-stack').innerHTML = (proj.stack || [])
      .map((s) => `<span class="stack-chip">${escapeHtml(s)}</span>`)
      .join('');

    const repoLink = document.getElementById('wb-repo-link');
    if (proj.repoUrl) {
      repoLink.href = proj.repoUrl;
      repoLink.hidden = false;
    } else {
      repoLink.hidden = true;
    }

    const liveLink = document.getElementById('wb-live-link');
    if (proj.url) {
      liveLink.href = proj.url;
      liveLink.textContent = `${dict.dialogVisit} ↗`;
      liveLink.hidden = false;
    } else {
      liveLink.hidden = true;
    }
  };

  if (animateSwap && detail && !isReducedMotion()) {
    detail.classList.add('is-swapping');
    setTimeout(() => {
      applyDetail();
      detail.classList.remove('is-swapping');
    }, 85);
  } else {
    applyDetail();
  }
}

function setFilter(filter) {
  currentFilter = filter;
  document.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.setAttribute('aria-selected', String(tab.dataset.filter === filter));
  });
  trackEvent('portfolio-filter', { filter });
  renderWorkbench(false);
}

/* ==========================================================================
   5. Architecture Inspector
   ========================================================================== */

function renderArchInspector(nodeKey, fromUser = false, layout = 'desktop') {
  currentNode = ARCH_NODES[nodeKey] ? nodeKey : 'clients';
  const data = ARCH_NODES[currentNode][currentLang] || ARCH_NODES[currentNode].en;

  document.querySelectorAll('.arch-node, .arch-mobile-node').forEach((el) => {
    el.setAttribute('aria-pressed', String(el.dataset.node === currentNode));
  });

  const inspector = document.getElementById('arch-inspector');
  if (inspector) {
    inspector.innerHTML = `
      <h3>${escapeHtml(data.title)}</h3>
      <p>${escapeHtml(data.summary)}</p>
      <ul>${data.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
    `;
  }
  if (fromUser) {
    trackEvent('arch-inspect', { node: currentNode, layout });
  }
}

/* ==========================================================================
   6. Native <dialog> Case Study & Contact Sheets
   ========================================================================== */

const projectDialog = document.getElementById('project-dialog');
const contactDialog = document.getElementById('contact-dialog');

function renderProjectDialog(projectId) {
  const filtered = getFilteredProjects();
  const proj = filtered.find((p) => p.id === projectId) || PROJECTS.find((p) => p.id === projectId);
  if (!proj) return;

  activeProjectId = proj.id;
  viewedProjects.add(proj.id);
  const dict = COPY[currentLang];
  const loc = proj[currentLang] || proj.en;

  document.getElementById('project-dialog-domain').textContent = proj.domain;
  document.getElementById('project-dialog-title').textContent = proj.name;
  document.getElementById('project-dialog-body').innerHTML = `
    <div class="sheet-section">
      <h3>${escapeHtml(loc.role)}</h3>
      <p>${escapeHtml(loc.summary)}</p>
    </div>
    <div class="sheet-section">
      <h3>${escapeHtml(dict.dialogCapabilities)}</h3>
      <ul>${(loc.highlights || []).map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>
    </div>
    <div class="sheet-section">
      <h3>${escapeHtml(dict.dialogStack)}</h3>
      <div class="wb-stack">${(proj.stack || []).map((s) => `<span class="stack-chip">${escapeHtml(s)}</span>`).join('')}</div>
    </div>
    <div class="sheet-section">
      <h3>${escapeHtml(dict.dialogAccess)}</h3>
      <p>${escapeHtml(loc.access)}</p>
    </div>
  `;

  const repoEl = document.getElementById('project-dialog-repo');
  if (proj.repoUrl) {
    repoEl.href = proj.repoUrl;
    repoEl.textContent = dict.dialogSource;
    repoEl.hidden = false;
  } else {
    repoEl.hidden = true;
  }

  const linkEl = document.getElementById('project-dialog-link');
  if (proj.url) {
    linkEl.href = proj.url;
    linkEl.textContent = `${dict.dialogVisit} ↗`;
    linkEl.hidden = false;
  } else {
    linkEl.hidden = true;
  }
}

function openProjectDialog(projectId) {
  renderProjectDialog(projectId);
  if (projectDialog && !projectDialog.open) {
    projectDialog.showModal();
  }
}

function stepProjectDialog(delta) {
  const list = getFilteredProjects();
  if (list.length === 0) return;
  const idx = Math.max(0, list.findIndex((p) => p.id === activeProjectId));
  const next = list[(idx + delta + list.length) % list.length];
  activeProjectId = next.id;
  renderWorkbench(false);
  renderProjectDialog(next.id);
}

async function fetchContactToken() {
  try {
    const res = await fetch('/api/contact/token', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.token) contactToken = data.token;
  } catch {
    // Retry on submit
  }
}

function openContactDialog(source) {
  trackEvent('contact-open', { source, lang: currentLang });
  fetchContactToken();
  if (contactDialog && !contactDialog.open) {
    contactDialog.showModal();
  }
}

function wireDialogBackdropClose(dialog) {
  if (!dialog) return;
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

/* ==========================================================================
   7. Contact Form Submission (Real Server Validation + Anti-Bot Dwell Token)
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

if (contactForm) {
  contactForm.addEventListener('input', () => {
    if (!contactFormStarted) {
      contactFormStarted = true;
      trackEvent('contact-start', { lang: currentLang });
    }
  });

  contactDialog?.addEventListener('close', () => {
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
    if (!contactToken) await fetchContactToken();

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
      trackEvent('contact-validation-error', { fields: Object.keys(clientErrors).join(','), source: 'client' });
      setFieldErrors(clientErrors);
      const firstInput = contactForm.querySelector(`[name="${Object.keys(clientErrors)[0]}"]`);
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
        if (data.errors) setFieldErrors(data.errors);
        if (data.message) {
          contactStatus.textContent = data.message;
          contactStatus.dataset.tone = 'err';
        }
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
}

/* ==========================================================================
   8. Bilingual i18n & Dual-Theme (Warm Drafting Paper <-> Volcanic Charcoal)
   ========================================================================== */

function updateThemeUI() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const headerBtn = document.getElementById('header-theme-toggle');
  if (headerBtn) headerBtn.setAttribute('aria-pressed', String(isDark));

  const footerBtn = document.getElementById('theme-toggle');
  if (footerBtn) {
    footerBtn.setAttribute('aria-pressed', String(isDark));
    footerBtn.textContent = isDark ? COPY[currentLang].themeLight : COPY[currentLang].themeDark;
  }

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? '#151412' : '#f5f2eb');
  }
}

function toggleTheme() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const next = isDark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('alacranium-theme', next);
  } catch {}
  updateThemeUI();
  trackEvent('theme-toggle', { theme: next });
}

function applyLanguage(lang) {
  currentLang = lang === 'es' ? 'es' : 'en';
  const dict = COPY[currentLang];
  document.documentElement.lang = currentLang === 'es' ? 'es-MX' : 'en';
  document.title = dict.pageTitle;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) el.textContent = dict[key];
  });

  document.querySelectorAll('[data-svg-i18n]').forEach((el) => {
    const key = el.getAttribute('data-svg-i18n');
    if (dict.svg && dict.svg[key]) el.textContent = dict.svg[key];
  });

  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.langBtn === currentLang));
  });

  updateThemeUI();
  renderWorkbench(false);
  renderArchInspector(currentNode, false);
  if (projectDialog && projectDialog.open && activeProjectId) {
    renderProjectDialog(activeProjectId);
  }
}

/* ==========================================================================
   9. Dev-Only /break-ui Toggle (?data=worst)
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

  const buttons = states.map((st) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'break-ui-btn';
    btn.textContent = st.label;
    btn.setAttribute('aria-pressed', String(currentDataFixture === st.key));
    btn.addEventListener('click', () => {
      currentDataFixture = st.key;
      const u = new URL(window.location.href);
      u.searchParams.set('data', st.key);
      window.history.replaceState(null, '', u);
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(states[i].key === st.key)));
      renderWorkbench(false);
    });
    bar.appendChild(btn);
    return btn;
  });
  document.body.appendChild(bar);
}

/* ==========================================================================
   10. Boot & Event Wiring
   ========================================================================== */

function boot() {
  applyLanguage(currentLang);
  mountBreakUIToggle();
  initBlueprintWipes();
  initWorkbenchTilt();
  initTelemetry();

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

  document.getElementById('header-theme-toggle')?.addEventListener('click', toggleTheme);
  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);

  document.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => setFilter(tab.dataset.filter));
  });

  document.getElementById('workbench-empty-reset')?.addEventListener('click', () => {
    currentDataFixture = 'demo';
    setFilter('all');
  });

  // Keyboard ↑ / ↓ support inside the Workbench manifest rail
  document.getElementById('workbench-list')?.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = getFilteredProjects();
    if (list.length === 0) return;
    const idx = Math.max(0, list.findIndex((p) => p.id === activeProjectId));
    const nextIdx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    activeProjectId = list[nextIdx].id;
    renderWorkbench(true);
    const nextBtn = document.querySelector(`.wb-row[data-project-id="${CSS.escape(activeProjectId)}"]`);
    if (nextBtn) nextBtn.focus();
  });

  document.getElementById('wb-inspect-dialog')?.addEventListener('click', () => {
    if (activeProjectId) openProjectDialog(activeProjectId);
  });

  document.getElementById('wb-live-link')?.addEventListener('click', (e) => {
    if (!activeProjectId) return;
    let host = '';
    try {
      host = new URL(e.currentTarget.href).hostname;
    } catch {}
    trackEvent('project-visit', { id: activeProjectId, host });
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

  projectDialog?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') stepProjectDialog(-1);
    if (e.key === 'ArrowRight') stepProjectDialog(1);
  });

  if (IS_SCREENSHOT) {
    document.body.id = 'screenshot-ready';
  }
}

boot();
