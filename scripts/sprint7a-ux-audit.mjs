#!/usr/bin/env node
/**
 * Sprint 7A Playwright audit — marketing pages × viewports
 */
import { chromium } from '@playwright/test';
import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(__dirname, '..', '_site');
const PORT = 4177;

const PAGES = [
  '/',
  '/pages/how.html',
  '/pages/example-specs.html',
  '/pages/pricing.html',
  '/pages/mcp.html',
  '/pages/integrations.html',
  '/pages/ToolPicker.html',
  '/pages/demo-spec.html',
  '/blog/',
  '/academy.html',
  '/pages/privacy.html',
  '/pages/terms.html',
];

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '390x844', width: 390, height: 844 },
];

const LEGACY_HEX = ['#FF6B35', '#B33A00', '#9A3412', '#8F2E00', '#ff6b35', '#b33a00', '#9a3412', '#8f2e00'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath.endsWith('/')) urlPath += 'index.html';
      let filePath = join(ROOT, urlPath);
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        const alt = join(ROOT, urlPath.replace(/^\//, ''), 'index.html');
        if (existsSync(alt)) filePath = alt;
      }
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

function rectsOverlap(a, b, pad = 1) {
  return !(
    a.right <= b.left + pad ||
    a.left >= b.right - pad ||
    a.bottom <= b.top + pad ||
    a.top >= b.bottom - pad
  );
}

async function auditPage(page, path, viewport) {
  const result = {
    path,
    viewport: viewport.name,
    overflow: false,
    scrollWidth: 0,
    innerWidth: viewport.width,
    headerOverlaps: 0,
    bodyOverlaps: 0,
    legacyColors: [],
    howH1Visible: null,
    check2Present: null,
    appStructureDup: null,
    errors: [],
  };

  try {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(600);

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    result.scrollWidth = metrics.scrollWidth;
    result.innerWidth = metrics.innerWidth;
    result.overflow = metrics.scrollWidth > metrics.innerWidth + 1;

    // Header / logo / CTA / nav overlap detection
    const headerInfo = await page.evaluate(() => {
      const header = document.querySelector('.thematic-header');
      if (!header) return { missing: true, overlaps: 0 };
      const logo = header.querySelector('.logo');
      const navLinks = Array.from(header.querySelectorAll('.header-nav a, .header-nav-link'));
      const cta = header.querySelector('.header-nav-cta');
      const auth = header.querySelector('.auth-buttons, .auth-btn, .user-info');
      const items = [logo, cta, auth, ...navLinks].filter(Boolean);
      // Drop nested pairs (e.g. auth-buttons wrapping auth-btn)
      const flat = items.filter((el, idx, arr) => !arr.some((other, j) => j !== idx && other.contains(el)));
      const rects = flat.map((el) => {
        const r = el.getBoundingClientRect();
        return { el: el.className || el.tagName, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height };
      }).filter((r) => r.w > 0 && r.h > 0);

      let overlaps = 0;
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          if (!(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1)) {
            overlaps += 1;
          }
        }
      }
      return { missing: false, overlaps, navCount: navLinks.length };
    });
    result.headerOverlaps = headerInfo.overlaps || 0;

    // Body text overlap (sample headings vs fixed header)
    if (path.includes('how.html')) {
      result.howH1Visible = await page.evaluate(() => {
        const h1 = document.querySelector('.how-page h1, h1');
        const header = document.querySelector('.thematic-header');
        if (!h1 || !header) return false;
        const hr = header.getBoundingClientRect();
        const r = h1.getBoundingClientRect();
        return r.top >= hr.bottom - 1 && r.bottom > hr.bottom && r.height > 0;
      });
    }

    if (path === '/blog/') {
      result.check2Present = await page.evaluate(() => {
        const text = document.body.innerText || '';
        return /\bcheck2\b/i.test(text);
      });
    }

    if (path === '/academy.html') {
      try {
        await page.waitForSelector('.category-card h3', { timeout: 12000 });
      } catch (_) {
        // Count whatever rendered; a missing grid is reported below.
      }
      result.appStructureDup = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('.category-card h3, .category-card h2'));
        const titles = cards.map((c) => (c.textContent || '').trim().toLowerCase());
        return titles.filter((t) => t === 'app structure').length;
      });
    }

    // Legacy colors in computed styles of key elements
    const legacy = await page.evaluate((hexes) => {
      const found = new Set();
      const nodes = Array.from(document.querySelectorAll('body *')).slice(0, 800);
      for (const el of nodes) {
        const cs = getComputedStyle(el);
        for (const prop of ['color', 'backgroundColor', 'borderColor', 'outlineColor']) {
          const val = cs[prop];
          if (!val || val === 'rgba(0, 0, 0, 0)' || val === 'transparent') continue;
          // Convert rgb to hex roughly for known oranges
          const m = val.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
          if (!m) continue;
          const r = Number(m[1]);
          const g = Number(m[2]);
          const b = Number(m[3]);
          const toHex = (n) => n.toString(16).padStart(2, '0');
          const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
          for (const target of hexes) {
            if (hex === target.toUpperCase()) found.add(target.toUpperCase());
          }
        }
      }
      // Also scan stylesheets text for banned hex literals
      for (const sheet of Array.from(document.styleSheets)) {
        let rules;
        try { rules = sheet.cssRules; } catch (_) { continue; }
        if (!rules) continue;
        for (const rule of Array.from(rules)) {
          const text = String(rule.cssText || '');
          for (const target of hexes) {
            if (text.toLowerCase().includes(target.toLowerCase())) found.add(target.toUpperCase());
          }
        }
      }
      return Array.from(found);
    }, LEGACY_HEX);
    result.legacyColors = legacy;

  } catch (err) {
    result.errors.push(String(err && err.message ? err.message : err));
  }

  return result;
}

async function main() {
  if (!existsSync(ROOT)) {
    console.error('_site missing — run jekyll build first');
    process.exit(1);
  }

  const server = await startStaticServer();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const rows = [];
  for (const path of PAGES) {
    for (const vp of VIEWPORTS) {
      const row = await auditPage(page, path, vp);
      rows.push(row);
      const status = [
        row.overflow ? 'OVERFLOW' : 'ok-overflow',
        row.headerOverlaps ? `hdr-overlap:${row.headerOverlaps}` : 'ok-header',
        row.legacyColors.length ? `legacy:${row.legacyColors.join(',')}` : 'ok-colors',
        row.errors.length ? `ERR:${row.errors[0]}` : '',
      ].filter(Boolean).join(' | ');
      console.log(`${path.padEnd(28)} ${vp.name.padEnd(10)} ${status}`);
    }
  }

  await browser.close();
  server.close();

  const fails = rows.filter((r) =>
    r.overflow ||
    r.headerOverlaps > 0 ||
    r.legacyColors.length > 0 ||
    r.errors.length > 0 ||
    r.howH1Visible === false ||
    r.check2Present === true ||
    (typeof r.appStructureDup === 'number' && r.appStructureDup !== 1)
  );

  console.log('\n=== SUMMARY TABLE ===');
  console.log('| Page | Viewport | Overflow | Header overlaps | Legacy colors | Notes |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows) {
    const notes = [];
    if (r.howH1Visible === true) notes.push('how H1 visible');
    if (r.howH1Visible === false) notes.push('how H1 HIDDEN');
    if (r.check2Present === true) notes.push('check2 PRESENT');
    if (r.check2Present === false) notes.push('check2 absent');
    if (typeof r.appStructureDup === 'number') notes.push(`App Structure×${r.appStructureDup}`);
    if (r.errors.length) notes.push(r.errors[0]);
    console.log(`| ${r.path} | ${r.viewport} | ${r.overflow ? `YES (${r.scrollWidth}>${r.innerWidth})` : 'no'} | ${r.headerOverlaps} | ${r.legacyColors.join(', ') || 'none'} | ${notes.join('; ') || '—'} |`);
  }

  console.log(`\nFailures: ${fails.length}`);
  process.exit(fails.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
