#!/usr/bin/env node
/**
 * ui-polish-loop automated capture & telemetry script (BEFORE / AFTER).
 * Usage:
 *   node polish_audit.mjs --phase before|after --url http://127.0.0.1:8128 --out /tmp/polish-audit
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';

function parseArgs(argv) {
  const args = { phase: 'before', url: 'http://127.0.0.1:8128', out: '/tmp/alacranium-polish' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--phase') args.phase = argv[++i];
    else if (argv[i] === '--url') args.url = argv[++i];
    else if (argv[i] === '--out') args.out = argv[++i];
  }
  return args;
}

async function measureTelemetry(page) {
  return page.evaluate(() => {
    const docOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const header = document.getElementById('site-header');
    const headerRect = header ? header.getBoundingClientRect() : { height: 0 };
    const navOverflow = header ? Math.max(0, header.scrollWidth - header.clientWidth) : 0;

    // Check if any .lang-option wraps onto >1 line (e.g. "E\nN")
    const langOpts = Array.from(document.querySelectorAll('.lang-option'));
    const maxLangHeight = langOpts.reduce((m, el) => Math.max(m, el.getBoundingClientRect().height), 0);
    const langWrapped = langOpts.some((el) => el.getBoundingClientRect().height > 36);

    // Check architecture container horizontal overflow (desktop-only wide SVG on mobile)
    const archWrap = document.querySelector('.arch-diagram-wrap');
    const archOverflow = archWrap && getComputedStyle(archWrap).display !== 'none'
      ? Math.max(0, archWrap.scrollWidth - archWrap.clientWidth)
      : 0;

    const bodyUserSelect = getComputedStyle(document.body).userSelect;
    const inputs = Array.from(document.querySelectorAll('input:not([tabindex="-1"]), select, textarea'));
    const inputsUnder16 = inputs.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).length;

    // Check CSS for unwrapped :hover and transition: all / ease-in
    let unwrappedHover = 0;
    let transitionAll = 0;
    let easeInCount = 0;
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
            const tr = r.style?.transition || '';
            if (/\ball\b/.test(tr)) transitionAll++;
            if (/\bease-in\b(?!-out)/.test(tr)) easeInCount++;
          }
        }
      };
      walk(rules, false);
    }

    return {
      docOverflow,
      navOverflow,
      headerHeight: Math.round(headerRect.height),
      maxLangHeight: Math.round(maxLangHeight),
      langWrapped,
      archOverflow,
      inputsUnder16,
      bodyUserSelect,
      unwrappedHover,
      transitionAll,
      easeInCount,
    };
  });
}

async function measureCLS(browser, url, viewport, isMobile) {
  const ctx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) window.__cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(`${url}/#portfolio`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(1200);
  const cls = await page.evaluate(() => Number((window.__cls || 0).toFixed(4)));
  await ctx.close();
  return cls;
}

async function main() {
  const args = parseArgs(process.argv);
  const dir = path.join(args.out, args.phase);
  await fs.mkdir(dir, { recursive: true });

  const browser = await chromium.launch();
  const telemetry = { phase: args.phase };

  // Desktop 1280x820 (ui-polish-loop standard desktop viewport)
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${args.url}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(dir, 'desktop-cover.png') });

    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, 'desktop-dark.png') });
    telemetry.desktopDark = await measureTelemetry(page);

    await page.evaluate(() => document.getElementById('architecture').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, 'desktop-arch.png') });

    // Light mode
    await page.click('#theme-toggle');
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, 'desktop-light.png') });
    await page.click('#theme-toggle');

    // Modal (Case study dialog)
    await page.click('.project-trigger');
    await page.waitForTimeout(280);
    await page.screenshot({ path: path.join(dir, 'desktop-modal.png') });
    await page.click('#project-dialog .icon-close-btn');
    await page.waitForTimeout(220);

    // Worst-case stress test at desktop 1280x820
    await page.goto(`${args.url}/?data=worst`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, 'desktop-worst.png') });
    telemetry.desktopWorst = await measureTelemetry(page);
    telemetry.consoleErrors = errors;
    await ctx.close();
  }

  // Mobile 390x844 (ui-polish-loop standard mobile viewport)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();

    await page.goto(`${args.url}/#portfolio`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, 'mobile-portfolio.png') });
    telemetry.mobilePortfolio = await measureTelemetry(page);

    await page.evaluate(() => document.getElementById('architecture').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.click('.arch-mobile-node[data-node="coolify"]');
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(dir, 'mobile-arch.png') });
    telemetry.mobileArch = await measureTelemetry(page);

    await page.goto(`${args.url}/?data=worst`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, 'mobile-worst.png') });
    telemetry.mobileWorst = await measureTelemetry(page);

    await page.click('.project-trigger');
    await page.waitForTimeout(320);
    await page.screenshot({ path: path.join(dir, 'mobile-modal.png') });
    await ctx.close();
  }

  // Narrow Mobile 320x700 worst-case check
  {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(`${args.url}/?data=worst#portfolio`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    telemetry.mobile320Worst = await measureTelemetry(page);
    await ctx.close();
  }

  telemetry.clsDesktop = await measureCLS(browser, args.url, { width: 1280, height: 820 }, false);
  telemetry.clsMobile = await measureCLS(browser, args.url, { width: 390, height: 844 }, true);

  await browser.close();
  await fs.writeFile(path.join(dir, 'telemetry.json'), JSON.stringify(telemetry, null, 2));
  console.log(JSON.stringify(telemetry, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
