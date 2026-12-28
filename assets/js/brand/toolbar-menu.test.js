import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toolbarMenuHtml,
  templatePickerHtml,
  TOOLBAR_ICONS,
  bindToolbarMenus
} from './toolbar-menu.js';

test('toolbarMenuHtml renders accessible Tools menu with title + subtitle items', () => {
  const html = toolbarMenuHtml({
    id: 'tools-menu',
    label: 'Tools',
    testId: 'tools-menu-toggle',
    items: [
      {
        title: 'Drift Scan',
        subtitle: 'Compare code against spec and flag mismatches',
        icon: TOOLBAR_ICONS.scan,
        testId: 'run-drift-scan',
        attrs: { 'data-drift-scan': true }
      },
      {
        title: 'Compile Agent Prompt',
        subtitle: 'Generate a ready-to-run prompt for Cursor or Claude',
        icon: TOOLBAR_ICONS.compile,
        testId: 'compile-agent-prompt-menu',
        attrs: { 'data-compile-prompt': 'TASK-001' }
      }
    ]
  });

  assert.match(html, /data-testid="tools-menu"/);
  assert.match(html, /data-testid="tools-menu-toggle"/);
  assert.match(html, /aria-haspopup="menu"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /role="menu"/);
  assert.match(html, /role="menuitem"/);
  assert.match(html, /<span class="tb-menu__title">Drift Scan<\/span>/);
  assert.match(html, /Compare code against spec and flag mismatches/);
  assert.match(html, /data-testid="run-drift-scan"/);
  assert.match(html, /data-drift-scan/);
  assert.match(html, /Compile Agent Prompt/);
  assert.match(html, /Generate a ready-to-run prompt for Cursor or Claude/);
});

test('toolbarMenuHtml supports anchor items with href', () => {
  const html = toolbarMenuHtml({
    id: 'export-menu',
    label: 'Export / Sync',
    items: [
      {
        title: 'Spec 2.0 View',
        subtitle: 'Open the visual Spec 2.0 for this project',
        tag: 'a',
        href: '/pages/spec-v2.html?id=x',
        testId: 'spec-v2-view-link',
        attrs: { class: 'tb-menu__item' }
      }
    ]
  });
  assert.match(html, /href="\/pages\/spec-v2\.html\?id=x"/);
  assert.match(html, /data-testid="spec-v2-view-link"/);
  assert.match(html, /Export \/ Sync/);
});

test('toolbarMenuHtml renders optional Pro callout footer', () => {
  const html = toolbarMenuHtml({
    id: 'export-menu',
    label: 'Export / Sync',
    items: [
      {
        title: 'Client / Freelancer Brief (PDF)',
        subtitle: 'Printable brief',
        tag: 'a',
        href: '/pages/spec-brief.html?example=loyalcart',
        testId: 'export-client-brief'
      }
    ],
    callout: {
      text: 'Want unlimited specs & ongoing AI updates? Pro is $1.99/mo',
      href: '/pages/pricing.html',
      cta: 'Upgrade to Pro — $1.99/mo',
      testId: 'export-pro-callout',
      ctaTestId: 'export-pro-cta'
    }
  });
  assert.match(html, /export-pro-callout/);
  assert.match(html, /export-pro-cta/);
  assert.match(html, /\$1\.99\/mo/);
  assert.match(html, /data-pro-cta="1"/);
});

test('templatePickerHtml keeps per-item test ids for existing switcher tests', () => {
  const html = templatePickerHtml({
    id: 'ws-templates',
    label: 'Template',
    activeLabel: 'LaunchPad',
    testId: 'template-switcher',
    items: [
      {
        id: 'template-saas-mvp',
        title: 'LaunchPad',
        active: true,
        attrs: {
          'data-load-template': 'template-saas-mvp',
          'data-testid': 'template-saas-mvp'
        }
      }
    ]
  });
  assert.match(html, /data-testid="template-switcher"/);
  assert.match(html, /data-testid="template-saas-mvp"/);
  assert.match(html, /data-load-template="template-saas-mvp"/);
  assert.match(html, /is-active/);
  assert.match(html, /LaunchPad/);
});

test('bindToolbarMenus returns closeAll/destroy API', () => {
  const listeners = [];
  const root = {
    __tbMenuBound: null,
    ownerDocument: {
      addEventListener(type, fn, opts) {
        listeners.push(['doc', type, fn, opts]);
      },
      removeEventListener(type, fn, opts) {
        const i = listeners.findIndex(
          (l) => l[0] === 'doc' && l[1] === type && l[2] === fn
        );
        if (i >= 0) listeners.splice(i, 1);
      },
      activeElement: null
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    contains() {
      return true;
    },
    addEventListener(type, fn, opts) {
      listeners.push(['root', type, fn, opts]);
    },
    removeEventListener(type, fn, opts) {
      const i = listeners.findIndex(
        (l) => l[0] === 'root' && l[1] === type && l[2] === fn
      );
      if (i >= 0) listeners.splice(i, 1);
    }
  };

  const api = bindToolbarMenus(root);
  assert.equal(typeof api.closeAll, 'function');
  assert.equal(typeof api.destroy, 'function');
  assert.ok(listeners.some((l) => l[0] === 'root' && l[1] === 'click'));
  assert.ok(listeners.some((l) => l[0] === 'doc' && l[1] === 'keydown'));
  api.destroy();
  assert.equal(listeners.length, 0);
});
