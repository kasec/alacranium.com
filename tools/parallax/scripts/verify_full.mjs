#!/usr/bin/env node
/**
 * Stage 6 Comprehensive Verification Suite for Alacranium Landing Page:
 *  - Part B desktop (1440x900) & mobile (390x844) screenshots (Dark, Light, Spanish, Dialogs, Worst-Case)
 *  - /break-ui stress verification (?data=worst) at 1440px, 390px, and 320px
 *  - /fix-layout-shift CLS measurement under Slow 4G + cache-disabled throttling
 *  - /mobile-native telemetry audit (docOverflow, inputsUnder16, unwrapped :hover, user-select)
 *  - Live POST /api/contact end-to-end verification
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const URL_BASE = process.argv[2] || 'http://127.0.0.1:8124';
const OUT_DIR = path.resolve('qa-captures/showcase');

async function measureTelemetry(page) {
  return page.evaluate(() => {
    const docOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const bodyUserSelect = getComputedStyle(document.body).userSelect;
    const inputs = Array.from(document.querySelectorAll('input, select, textarea'));
    const inputsUnder16 = inputs.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).length;

    // Inspect loaded stylesheets for any :hover rule NOT wrapped in @media (hover: hover)
    let unwrappedHover = 0;
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list, insideHoverMedia) => {
        for (const r of Array.from(list)) {
          if (r.type === CSSRule.MEDIA_RULE) {
            const cond = r.conditionText || r.media?.mediaText || '';
            walk(r.cssRules, insideHoverMedia || cond.includes('hover: hover'));
          } else if (r.type === CSSRule.STYLE_RULE) {
            if (r.selectorText && r.selectorText.includes(':hover') && !insideHoverMedia) {
              unwrappedHover++;
            }
          }
        }
      };
      walk(rules, false);
    }

    return { docOverflow, bodyUserSelect, inputsUnder16, unwrappedHover };
  });
}

async function measureThrottledCLS(browser, viewport, isMobile) {
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });

  await page.addInitScript(() => {
    window.__cls = 0;
    window.__shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) {
          window.__cls += e.value;
          window.__shifts.push({
            t: Math.round(e.startTime),
            value: Number(e.value.toFixed(4)),
            nodes: (e.sources || []).map((s) => s.node?.tagName + (s.node?.id ? '#' + s.node.id : '')),
          });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });

  await page.goto(`${URL_BASE}/#portfolio`, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(3000);
  const res = await page.evaluate(() => ({
    cls: Number((window.__cls || 0).toFixed(4)),
    shifts: window.__shifts || [],
  }));
  await context.close();
  return res;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const report = {};

  // 1. Desktop 1440x900 Showcase (Dark, Light, Spanish, Project Dialog, Contact Form)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(e.message));

    await page.goto(`${URL_BASE}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(450);

    // Jump to #portfolio
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-portfolio-dark.png') });
    report.desktopDark = await measureTelemetry(page);

    // Architecture section
    await page.evaluate(() => document.getElementById('architecture').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.click('.arch-node[data-node="coolify"]');
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-architecture-dark.png') });

    // Switch to Spanish & Daylight Light Mode
    await page.click('#footer-lang-toggle');
    await page.click('#theme-toggle');
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-portfolio-light-es.png') });
    report.desktopLightES = await measureTelemetry(page);

    // Switch back to Dark EN & Open Project Case Study Dialog
    await page.click('#theme-toggle');
    await page.click('#footer-lang-toggle');
    await page.click('.project-trigger');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-project-dialog.png') });
    await page.click('#project-dialog .icon-close-btn');
    await page.waitForTimeout(260);

    // Open Contact Dialog & test validation + live submit
    await page.click('#open-contact-cta');
    await page.waitForTimeout(300);
    await page.fill('#contact-name', 'Azael Alacranium');
    await page.fill('#contact-email', 'team@alacranium.com');
    await page.fill('#contact-message', 'Testing live server validation for our Go single-binary landing page.');
    await page.click('#contact-submit');
    await page.waitForTimeout(400);
    report.contactStatusText = await page.textContent('#contact-status');
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-contact-dialog.png') });
    report.consoleErrors = consoleErrors;
    await ctx.close();
  }

  // 2. Worst-Case /break-ui Stress Test at Desktop (1440px) & Narrow Mobile (320px + 390px)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${URL_BASE}/?data=worst#portfolio`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-break-ui-worst.png') });
    report.worstDesktop = await measureTelemetry(page);
    await ctx.close();
  }

  // 3. Mobile 390x844 & Narrow 320x700 (Worst-Case + Native Mobile Telemetry)
  for (const vp of [{ width: 390, height: 844, tag: '390' }, { width: 320, height: 700, tag: '320' }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(`${URL_BASE}/?data=worst#portfolio`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(300);
    if (vp.tag === '390') {
      await page.screenshot({ path: path.join(OUT_DIR, 'mobile-390-worst.png') });
      await page.click('.project-trigger');
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(OUT_DIR, 'mobile-390-dialog.png') });
      await page.click('#project-dialog .icon-close-btn');
    }
    report[`mobile_${vp.tag}_worst`] = await measureTelemetry(page);
    await ctx.close();
  }

  // 4. Slow 4G Throttled CLS Measurement (/fix-layout-shift)
  report.clsDesktop = await measureThrottledCLS(browser, { width: 1440, height: 900 }, false);
  report.clsMobile = await measureThrottledCLS(browser, { width: 390, height: 844 }, true);

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
