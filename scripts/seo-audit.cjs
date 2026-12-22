#!/usr/bin/env node
/**
 * SEO audit for CI — validates sitemap, llms.txt, and page guardrails.
 * Run: node scripts/seo-audit.cjs
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CANONICAL_HOST = 'https://www.specifys-ai.com';
const errors = [];
const warnings = [];

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function extractSitemapLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

function extractStaticUrlsFromGenerator() {
  const src = read('backend/server/sitemap-generator.js');
  const block = src.match(/const staticPages = \[([\s\S]*?)\];/);
  if (!block) return [];
  return [...block[1].matchAll(/loc: `\$\{baseUrl\}([^`]+)`/g)].map((m) => `${CANONICAL_HOST}${m[1]}`);
}

function checkNoindexInSitemap() {
  const noindexPages = [
    '/pages/auth.html',
    '/pages/profile.html',
    '/pages/spec-v2.html',
    '/pages/spec-viewer.html',
    '/pages/legacy-viewer.html',
    '/pages/planning.html',
    '/pages/articles.html',
    '/academy/guide.html',
    '/academy/category.html'
  ];
  const sitemap = read('sitemap.xml');
  const locs = extractSitemapLocs(sitemap);
  for (const fragment of noindexPages) {
    if (locs.some((loc) => loc.includes(fragment))) {
      errors.push(`Sitemap contains noindex URL fragment: ${fragment}`);
    }
  }
}

function checkStaticUrlsInSitemap() {
  const staticUrls = extractStaticUrlsFromGenerator();
  const locs = new Set(extractSitemapLocs(read('sitemap.xml')));
  for (const url of staticUrls) {
    if (!locs.has(url)) {
      errors.push(`Missing from sitemap: ${url}`);
    }
  }
}

function checkLlmsCoverage() {
  const llms = read('llms.txt');
  const staticUrls = extractStaticUrlsFromGenerator();
  const hubUrls = staticUrls.filter((u) =>
    u.includes('/pages/compare') ||
    u.includes('/pages/guides') ||
    u.includes('/pages/integrations') ||
    u.includes('/pages/for-ai-assistants') ||
    u.includes('/pages/mcp.html')
  );
  for (const url of hubUrls) {
    if (!llms.includes(url.replace(CANONICAL_HOST, ''))) {
      warnings.push(`llms.txt missing link to ${url}`);
    }
  }
}

function checkSingleH1(pages) {
  for (const pagePath of pages) {
    const full = path.join(ROOT, pagePath);
    if (!fs.existsSync(full)) continue;
    const html = fs.readFileSync(full, 'utf8');
    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1Count > 1) {
      warnings.push(`${pagePath}: ${h1Count} H1 tags (prefer 1)`);
    }
  }
}

function readPostListing(fileName, postsDir) {
  const match = fileName.match(/^(\d{4})-(\d{2})-(\d{2})-(.+)\.md$/);
  if (!match) return null;
  const slug = match[4];
  const content = fs.readFileSync(path.join(postsDir, fileName), 'utf8');
  const frontEnd = content.indexOf('\n---', 3);
  const front = content.startsWith('---') && frontEnd !== -1 ? content.slice(3, frontEnd) : '';
  const dateMatch = front.match(/^date:\s*['"]?(\d{4})-(\d{2})-(\d{2})/m);
  if (!dateMatch) return null;
  const [, year, month, day] = dateMatch;
  const served = `/${year}/${month}/${day}/${slug}/`;
  const canonMatch = front.match(/^canonical_url:\s*(\S+)/m);
  const robotsMatch = front.match(/^robots:\s*(.+)$/m);
  let declared = served;
  if (canonMatch) {
    declared = canonMatch[1]
      .replace(/^https?:\/\/(?:www\.)?specifys-ai\.com/i, '')
      .trim();
    if (!declared.endsWith('/')) declared += '/';
  }
  const noindex = Boolean(robotsMatch && /noindex/i.test(robotsMatch[1]));
  return {
    served,
    noindex,
    alias: declared !== served
  };
}

function checkPostsInSitemap() {
  const postsDir = path.join(ROOT, '_posts');
  if (!fs.existsSync(postsDir)) return;
  const locs = new Set(extractSitemapLocs(read('sitemap.xml')));
  const files = fs.readdirSync(postsDir).filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f));
  let missing = 0;
  for (const file of files) {
    const listing = readPostListing(file, postsDir);
    if (!listing || listing.noindex || listing.alias) continue;
    const url = `${CANONICAL_HOST}${listing.served}`;
    if (!locs.has(url)) missing += 1;
  }
  if (missing > 0) {
    errors.push(`${missing} Jekyll posts missing from sitemap.xml — run node scripts/generate-static-sitemap.cjs`);
  }
}

function checkCanonicalHostInSitemap() {
  const locs = extractSitemapLocs(read('sitemap.xml'));
  const nonWww = locs.filter((loc) => loc.startsWith('https://specifys-ai.com'));
  if (nonWww.length) {
    errors.push(`Sitemap contains ${nonWww.length} non-www URL(s); canonical host is ${CANONICAL_HOST}/`);
  }
}

function checkIndexNowKeyFile() {
  const keyFile = path.join(ROOT, 'specifysai-indexnow-key.txt');
  if (!fs.existsSync(keyFile)) {
    warnings.push('Missing specifysai-indexnow-key.txt for IndexNow');
    return;
  }
  const key = fs.readFileSync(keyFile, 'utf8').trim();
  if (!key || key.includes('REPLACE')) {
    warnings.push('IndexNow key file contains placeholder');
  }
}

checkNoindexInSitemap();
checkStaticUrlsInSitemap();
checkLlmsCoverage();
checkPostsInSitemap();
checkCanonicalHostInSitemap();
checkIndexNowKeyFile();
checkSingleH1([
  'index.html',
  'pages/about.html',
  'pages/how.html',
  'pages/why.html',
  'pages/pricing.html',
  'pages/compare.html',
  'pages/guides/vibe-coding.html'
]);

console.log('SEO audit\n=========');
if (warnings.length) {
  console.log('\nWarnings:');
  warnings.forEach((w) => console.log(`  ⚠ ${w}`));
}
if (errors.length) {
  console.log('\nErrors:');
  errors.forEach((e) => console.log(`  ✗ ${e}`));
  process.exit(1);
}
console.log('\n✓ SEO audit passed');
if (warnings.length) process.exit(0);
