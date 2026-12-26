import test from 'node:test';
import assert from 'node:assert/strict';

import { escapeHtml, escapeAttr, el, setHtmlIfChanged } from './dom.js';

test('setHtmlIfChanged keeps existing nodes when markup is unchanged', () => {
  let writes = 0;
  let html = '';
  const container = {
    get innerHTML() {
      return html;
    },
    set innerHTML(value) {
      writes += 1;
      html = value;
    }
  };
  assert.equal(setHtmlIfChanged(container, '<div data-testid="banner">x</div>'), true);
  assert.equal(setHtmlIfChanged(container, '<div data-testid="banner">x</div>'), false);
  assert.equal(writes, 1);
  assert.equal(setHtmlIfChanged(container, ''), true);
  assert.equal(writes, 2);
  assert.equal(setHtmlIfChanged(null, 'x'), false);
});

test('escapeHtml neutralizes XSS payloads', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(escapeHtml('"onclick='), '&quot;onclick=');
  assert.equal(escapeHtml("a'b"), 'a&#39;b');
});

test('escapeAttr also escapes backticks', () => {
  assert.equal(escapeAttr('`xss`'), '&#96;xss&#96;');
});

test('el builds void and nested tags with escaped attributes', () => {
  assert.equal(el('input', { type: 'text', value: '<x>', disabled: true }), '<input type="text" value="&lt;x&gt;" disabled />');
  assert.equal(
    el('button', { 'data-id': 'REQ-001', class: 'chip' }, 'REQ-001'),
    '<button data-id="REQ-001" class="chip">REQ-001</button>'
  );
  assert.equal(el('div', {}, ['a', 'b']), '<div>ab</div>');
});
