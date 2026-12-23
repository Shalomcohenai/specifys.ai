import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

async function read(rel) {
  return readFile(new URL('../../../' + rel, import.meta.url), 'utf8');
}

test('filled controls with white text use the accessible teal token', async () => {
  const buttons = await read('assets/css/components/buttons.css');
  const headerScss = await read('assets/css/layout/_header.scss');
  const header = await read('assets/css/main-compiled.css');
  assert.match(buttons, /\.btn-primary\s*\{[^}]*background:\s*var\(--orange-control,\s*#0F7A6C\)/s);
  assert.match(header, /--orange-control:\s*#0F7A6C/);
  assert.match(
    headerScss,
    /\.credits-container\s*\{[^}]*background:\s*var\(--primary-color,\s*#0F7A6C\)/s
  );
  assert.match(header, /\.credits-container\s*\{[^}]*background:\s*var\(--primary-color,\s*#0F7A6C\)/s);
  assert.match(buttons, /\.btn\s*\{[^}]*background:\s*var\(--orange-control,\s*#0F7A6C\)/s);
  assert.doesNotMatch(buttons, /#B33A00/);
  assert.doesNotMatch(headerScss, /#B33A00/);
});

test('brand mark and wordmark use the teal accent', async () => {
  const header = await read('assets/css/layout/_header.scss');
  assert.match(header, /\.logo-dot \{[^}]*color:\s*var\(--primary-color,\s*#0F7A6C\)/s);
  assert.match(header, /\.brand-ai \{[^}]*color:\s*var\(--primary-color,\s*#0F7A6C\)/s);
  assert.match(header, /\.brand-mark \{/s);
  const variables = await read('assets/css/core/_variables.scss');
  assert.match(variables, /--primary-color:\s*#0F7A6C/);
  assert.match(variables, /--orange-control:\s*#0F7A6C/);
  assert.doesNotMatch(header, /#FF6B35|#B33A00|#F97316/);
});
