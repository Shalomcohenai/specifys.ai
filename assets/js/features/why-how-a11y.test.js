import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function visibleNameContained(html) {
  const buttons = html.match(/<a\b[^>]*class="[^"]*\b(?:btn|how-btn)\b[^"]*"[^>]*>[\s\S]*?<\/a>/g) || [];
  const misses = [];
  for (const tag of buttons) {
    const label = tag.match(/aria-label="([^"]*)"/);
    if (!label) continue;
    const text = tag.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const name = label[1].toLowerCase();
    if (!name.includes(text)) misses.push({ text, name });
  }
  return misses;
}

test('why and how cards are real lists and names include the visible text', async () => {
  const why = await readFile(new URL('../../../pages/why.html', import.meta.url), 'utf8');
  const how = await readFile(new URL('../../../pages/how.html', import.meta.url), 'utf8');
  const whyCss = await readFile(new URL('../../css/pages/why.css', import.meta.url), 'utf8');
  const howCss = await readFile(new URL('../../css/how-v2.css', import.meta.url), 'utf8');

  assert.doesNotMatch(why, /<article[^>]*\brole="listitem"/);
  assert.doesNotMatch(how, /<article[^>]*\brole="listitem"/);
  assert.match(why, /<ul class="spec-cards-showcase-orange"/);
  assert.match(how, /class="how-v2"/);
  assert.match(how, /class="how-pipeline"/);
  assert.match(how, /class="how-faq__list"/);
  assert.match(how, /<\/div>\s*$/);
  assert.doesNotMatch(why, /aria-label="Current question"/);
  assert.match(why, /class="prompt-animation-container"[^>]*role="status"/);
  assert.match(why, /class="mermaid-diagram"[^>]*role="img"/);
  assert.match(whyCss, /\.spec-cards-showcase-orange\s*\{[^}]*list-style:\s*none/s);
  assert.match(howCss, /\.how-pipeline\s*\{[^}]*list-style:\s*none/s);
  assert.match(howCss, /\.how-shell\s*\{[^}]*margin-inline:\s*auto/s);
  assert.match(howCss, /max-width:\s*var\(--shell-max\)|--shell-max:\s*1180px/);
  assert.deepEqual(visibleNameContained(why), []);
  assert.deepEqual(visibleNameContained(how), []);
});
