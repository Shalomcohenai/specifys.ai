import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as sass from 'sass';

test('teal accent tokens replace legacy orange text colors', async () => {
  const variables = await readFile(new URL('../../css/core/_variables.scss', import.meta.url), 'utf8');
  assert.match(variables, /--orange-text:\s*#0F7A6C/);
  assert.match(variables, /--primary-color:\s*#0F7A6C/);
  assert.doesNotMatch(variables, /#FF6B35/);
  assert.doesNotMatch(variables, /#9A3412/);
  const why = await readFile(new URL('../../css/pages/why.css', import.meta.url), 'utf8');
  assert.match(why, /\.section-title\s*\{[^}]*color:\s*var\(--orange-text, #0F7A6C\)/s);
  assert.match(why, /\.section-subtitle\s*\{[^}]*color:\s*var\(--orange-text, #0F7A6C\)/s);
  const compiled = sass.compile(fileURLToPath(new URL('../../css/main.scss', import.meta.url)), {
    style: 'expanded',
    silenceDeprecations: ['import']
  }).css;
  assert.match(compiled, /--orange-text:\s*#0F7A6C/);
  assert.match(compiled, /h2\s*\{[^}]*color:\s*var\(--orange-text\)/s);
  assert.match(compiled, /a\s*\{[^}]*color:\s*var\(--orange-text\)/s);
});
