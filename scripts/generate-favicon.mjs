#!/usr/bin/env node
/**
 * generate-favicon.mjs
 *
 * Rebuilds the favicon set from the Specifys.AI geometric brand mark
 * (Emerald-Teal stacked-spec bars on a rounded square).
 *
 * Outputs (relative to repo root):
 *   /favicon.svg
 *   /favicon.ico
 *   /assets/images/icon-192.png
 *   /assets/images/icon-512.png
 *   /assets/images/apple-touch-icon.png
 *   /assets/images/favicon-32.png
 *   /assets/images/favicon-16.png
 *
 * Run from the repo root:
 *   node scripts/generate-favicon.mjs
 */

import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

const TEAL = '#0F7A6C';
const WHITE = '#FFFFFF';
const SOFT = '#ECFDF5';
const MINT = '#D1FAE5';

function buildIconSvg({ widthAttr = 512 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${widthAttr}" height="${widthAttr}" preserveAspectRatio="xMidYMid meet">
  <rect width="32" height="32" rx="8" fill="${TEAL}"/>
  <rect x="7" y="8" width="18" height="3.5" rx="1.5" fill="${WHITE}"/>
  <rect x="7" y="14.25" width="14" height="3.5" rx="1.5" fill="${SOFT}"/>
  <rect x="7" y="20.5" width="10" height="3.5" rx="1.5" fill="${MINT}"/>
</svg>`;
}

function rasterize(svg, size) {
  const resvg = new Resvg(svg, {
    background: 'rgba(0, 0, 0, 0)',
    fitTo: { mode: 'width', value: size },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'Helvetica'
    }
  });
  return resvg.render().asPng();
}

async function writeAndLog(path, buffer, label) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buffer);
  console.log(`✔ ${label.padEnd(28)} ${(buffer.length / 1024).toFixed(1).padStart(8)} KB → ${path.replace(REPO_ROOT + '/', '')}`);
}

async function main() {
  console.log('Generating Specifys.AI teal brand favicon assets…\n');

  const svgString = buildIconSvg({ widthAttr: 32 });
  await writeAndLog(resolve(REPO_ROOT, 'favicon.svg'), Buffer.from(svgString, 'utf8'), 'favicon.svg (vector)');

  const sourceForRaster = buildIconSvg({ widthAttr: 1024 });

  const sizes = [
    { size: 16, out: 'assets/images/favicon-16.png', label: 'favicon-16.png' },
    { size: 32, out: 'assets/images/favicon-32.png', label: 'favicon-32.png' },
    { size: 48, out: 'assets/images/favicon-48.png', label: 'favicon-48.png' },
    { size: 64, out: 'assets/images/favicon-64.png', label: 'favicon-64.png' },
    { size: 180, out: 'assets/images/apple-touch-icon.png', label: 'apple-touch-icon.png (180×180)' },
    { size: 192, out: 'assets/images/icon-192.png', label: 'icon-192.png (PWA)' },
    { size: 512, out: 'assets/images/icon-512.png', label: 'icon-512.png (PWA)' }
  ];

  const pngBuffers = {};
  for (const { size, out, label } of sizes) {
    const buf = rasterize(sourceForRaster, size);
    pngBuffers[size] = buf;
    await writeAndLog(resolve(REPO_ROOT, out), buf, label);
  }

  const icoBuffer = await pngToIco([
    pngBuffers[16],
    pngBuffers[32],
    pngBuffers[48],
    pngBuffers[64]
  ]);
  await writeAndLog(resolve(REPO_ROOT, 'favicon.ico'), icoBuffer, 'favicon.ico (multi-res)');

  console.log('\nDone. Hard-refresh the browser to flush the cached old favicon.');
}

main().catch((err) => {
  console.error('Favicon generation failed:', err);
  process.exit(1);
});
