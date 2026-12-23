import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as sass from 'sass';

test('header uses single-row flex layout and compiles the mobile drawer from Sass', async () => {
  const scss = await readFile(new URL('../../../assets/css/layout/_header.scss', import.meta.url), 'utf8');
  assert.match(scss, /\.header-inner\s*\{[^}]*display:\s*flex/s);
  assert.match(scss, /\.header-inner\s*\{[^}]*flex-wrap:\s*nowrap/s);
  assert.doesNotMatch(scss, /\.header-center\s*\{[^}]*position:\s*absolute/s);
  assert.match(scss, /\.auth-label-short\s*\{[^}]*display:\s*inline/s);
  assert.match(scss, /\.header-menu-toggle\s*\{[^}]*min-width:\s*44px/s);
  assert.match(scss, /\.brand-lockup\s*\{/s);
  assert.doesNotMatch(scss, /50%\s*-\s*78px/);
  assert.match(scss, /\.header-nav-cta\s*\{[^}]*color:\s*#FFFFFF/s);
  assert.doesNotMatch(scss, /#FF6B35|#B33A00|#F97316/);

  const scssPath = fileURLToPath(new URL('../../../assets/css/main.scss', import.meta.url));
  const compiled = sass.compile(scssPath, {
    style: 'expanded',
    loadPaths: [path.dirname(scssPath)],
    silenceDeprecations: ['import']
  }).css;
  assert.match(compiled, /\.header-menu-toggle\s*\{[^}]*min-width:\s*44px/s);
  assert.match(compiled, /\.thematic-header\.nav-open \.header-nav\s*\{[^}]*display:\s*flex/s);
  assert.match(compiled, /\.auth-label-short\s*\{[^}]*display:\s*inline/s);
  assert.match(compiled, /\.brand-lockup\s*\{/s);
  assert.doesNotMatch(compiled, /\.header-center\s*\{[^}]*position:\s*absolute/s);
  assert.doesNotMatch(compiled, /50%\s*-\s*78px/);
  assert.match(compiled, /\.header-nav-cta[^{]*\{[^}]*color:\s*#FFFFFF/s);
});
