/**
 * Cache-bust graph checks for Spec Viewer / Workspace pages.
 * Rule: every local module and stylesheet import carries a ?v= stamp, and the
 * same file is never loaded under two different versions on one page.
 */
import fs from 'node:fs';
import path from 'node:path';

const STAMPED_EXT = /\.(js|mjs|css|json)$/i;

function stripQueryHash(spec) {
  return String(spec || '').split('#')[0].split('?')[0];
}

function versionStamp(spec) {
  const q = String(spec || '').split('#')[0].split('?')[1] || '';
  const match = q.match(/(?:^|&)v=([^&]+)/);
  return match ? match[1] : '';
}

function isLocalSpec(spec) {
  if (!spec || /^(https?:|data:|blob:|mailto:)/i.test(spec)) return false;
  return spec.startsWith('/') || spec.startsWith('./') || spec.startsWith('../');
}

function resolveLocal(fromFile, spec) {
  const bare = stripQueryHash(spec);
  if (bare.startsWith('/')) return bare.replace(/^\//, '');
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), bare));
}

function collectHtmlSpecs(html) {
  const specs = [];
  const hrefRe = /<link\b[^>]*\brel=['"]stylesheet['"][^>]*>/gi;
  for (const tag of html.match(hrefRe) || []) {
    const href = tag.match(/\bhref=['"]([^'"]+)['"]/i);
    if (href) specs.push(href[1]);
  }
  const importRe = /(?:from\s+['"]|import\s*\(\s*['"]|import\s+['"])([^'"]+)['"]/g;
  for (const m of html.matchAll(importRe)) specs.push(m[1]);
  return specs;
}

function collectJsSpecs(src) {
  const specs = [];
  const importRe = /(?:from\s+['"]|import\s*\(\s*['"]|import\s+['"])([^'"]+)['"]/g;
  for (const m of src.matchAll(importRe)) specs.push(m[1]);
  return specs;
}

function collectCssSpecs(src) {
  const specs = [];
  const importRe = /@import\s+(?:url\()?['"]?([^'")\s]+)['"]?\)?/g;
  for (const m of src.matchAll(importRe)) specs.push(m[1]);
  return specs;
}

/**
 * @param {string} pagePath repo-relative HTML page
 * @returns {{ missing: string[], splits: Array<{ file: string, versions: string[] }>, files: string[] }}
 */
export function inspectPageAssetGraph(pagePath) {
  const html = fs.readFileSync(pagePath, 'utf8');
  /** @type {Map<string, Set<string>>} */
  const versions = new Map();
  const missing = [];
  const queued = new Set();
  const queue = [];

  function consider(fromFile, spec) {
    if (!isLocalSpec(spec)) return;
    const resolved = resolveLocal(fromFile, spec);
    if (!STAMPED_EXT.test(resolved)) return;
    const stamp = versionStamp(spec);
    if (!stamp) missing.push(`${fromFile} -> ${spec}`);
    if (!versions.has(resolved)) versions.set(resolved, new Set());
    versions.get(resolved).add(stamp || '(none)');
    const key = `${resolved}?${stamp}`;
    if (!queued.has(key)) {
      queued.add(key);
      queue.push(resolved);
    }
  }

  for (const spec of collectHtmlSpecs(html)) consider(pagePath, spec);

  const visited = new Set();
  while (queue.length) {
    const file = queue.shift();
    if (visited.has(file)) continue;
    visited.add(file);
    if (!fs.existsSync(file)) {
      missing.push(`missing file ${file}`);
      continue;
    }
    const src = fs.readFileSync(file, 'utf8');
    const specs = file.endsWith('.css')
      ? collectCssSpecs(src)
      : file.endsWith('.json')
        ? []
        : collectJsSpecs(src);
    for (const spec of specs) consider(file, spec);
  }

  const splits = [];
  for (const [file, vers] of versions) {
    if (vers.size > 1) splits.push({ file, versions: [...vers].sort() });
  }
  return { missing, splits, files: [...versions.keys()].sort() };
}

/**
 * @param {import('@playwright/test').Expect} expect
 * @param {string[]} pagePaths
 */
export function assertPagesUseSingleStampedVersions(expect, pagePaths) {
  for (const pagePath of pagePaths) {
    const report = inspectPageAssetGraph(pagePath);
    expect(report.missing, `${pagePath} unstamped imports:\n${report.missing.join('\n')}`).toEqual(
      []
    );
    expect(
      report.splits,
      `${pagePath} loaded under multiple versions: ${JSON.stringify(report.splits)}`
    ).toEqual([]);
    expect(report.files.length).toBeGreaterThan(0);
  }
}
