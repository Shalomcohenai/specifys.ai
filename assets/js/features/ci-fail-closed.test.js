import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('production build and backend deploy fail when tests or Vite fail', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8'));
  const ci = await readFile(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const deploy = await readFile(new URL('../../../.github/workflows/deploy-backend.yml', import.meta.url), 'utf8');

  assert.equal(pkg.scripts['build:vercel'].includes('|| true'), false);
  assert.match(pkg.scripts['build:vercel'], /npm run build:vite && bundle exec jekyll build/);
  assert.doesNotMatch(ci, /continue-on-error/);
  assert.doesNotMatch(ci, /\|\| echo/);
  assert.match(ci, /node --test backend\/server\/\*\.test\.js/);
  assert.match(deploy, /node --test server\/\*\.test\.js/);
  assert.doesNotMatch(deploy, /\|\| echo/);
});
