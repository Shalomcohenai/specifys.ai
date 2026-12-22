'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  generateScreenWireframe,
  sanitizeWireframe,
  looksLikeHtml
} = require('./wireframe-generator');

const requirements = [
  {
    id: 'REQ-001',
    title: 'Inbox',
    description: 'List tickets',
    priority: 'must'
  },
  {
    id: 'REQ-002',
    title: 'Auth',
    description: 'Login',
    priority: 'must'
  }
];

const screen = {
  id: 'SCR-001',
  name: 'Inbox',
  purpose: 'Triage tickets',
  route: '/inbox',
  requirementIds: ['REQ-001']
};

describe('wireframe HTML guards', () => {
  test('looksLikeHtml detects markup', () => {
    assert.equal(looksLikeHtml('<div>hi</div>'), true);
    assert.equal(looksLikeHtml('button'), false);
  });

  test('sanitizeWireframe strips HTML components and labels', () => {
    const cleaned = sanitizeWireframe({
      layout: '<section>',
      components: [
        { id: 'ok', type: 'button', label: 'Save', requirementIds: ['REQ-001'] },
        { id: 'bad', type: '<div>', label: '<span>x</span>', requirementIds: ['REQ-001'] }
      ],
      states: [{ name: 'default', description: 'ok', visibleComponentIds: ['ok'] }]
    });
    assert.equal(cleaned.layout, 'single-column');
    assert.equal(cleaned.components.length, 1);
    assert.equal(cleaned.components[0].id, 'ok');
  });
});

describe('generateScreenWireframe offline', () => {
  test('returns structured tree with mode fallback and valid REQ links', async () => {
    const wf = await generateScreenWireframe({
      screen,
      requirements,
      brief: { title: 'RelayDesk' },
      offline: true
    });
    assert.equal(wf.mode, 'fallback');
    assert.equal(wf.screenId, 'SCR-001');
    assert.ok(Array.isArray(wf.components));
    assert.ok(wf.components.length >= 1);
    for (const c of wf.components) {
      assert.equal(typeof c.type, 'string');
      assert.equal(looksLikeHtml(c.type), false);
      assert.equal(looksLikeHtml(c.label), false);
      assert.ok(c.requirementIds.every((id) => id === 'REQ-001' || id === 'REQ-002'));
    }
    assert.ok(wf.linkedRequirementIds.includes('REQ-001'));
    assert.ok(Array.isArray(wf.states));
  });

  test('filters hallucinated REQ ids from AI output', async () => {
    const wf = await generateScreenWireframe({
      screen,
      requirements,
      responsesCreate: async (body) => {
        assert.equal(body.model, 'gpt-5-mini');
        assert.equal(body.text.format.type, 'json_schema');
        assert.equal(body.text.format.strict, true);
        assert.equal(body.text.format.name, 'spec_v2_screen_wireframe');
        return {
          output_text: JSON.stringify({
            screenId: 'SCR-001',
            layout: 'sidebar-main',
            viewport: 'desktop',
            components: [
              {
                id: 'cmp-1',
                type: 'list',
                label: 'Tickets',
                propsJson: '{}',
                children: [],
                requirementIds: ['REQ-001', 'REQ-999', 'HALLUC'],
                interactiveAction: 'open'
              },
              {
                id: 'cmp-html',
                type: 'div',
                label: '<b>bad</b>',
                propsJson: '{}',
                children: [],
                requirementIds: ['REQ-001'],
                interactiveAction: ''
              }
            ],
            states: [
              {
                name: 'default',
                description: 'ok',
                visibleComponentIds: ['cmp-1']
              }
            ],
            linkedRequirementIds: ['REQ-001', 'REQ-404']
          })
        };
      }
    });

    assert.equal(wf.mode, 'ai');
    assert.equal(wf.model, 'gpt-5-mini');
    assert.deepEqual(wf.linkedRequirementIds, ['REQ-001']);
    const list = wf.components.find((c) => c.id === 'cmp-1');
    assert.ok(list);
    assert.deepEqual(list.requirementIds, ['REQ-001']);
    assert.equal(
      wf.components.some((c) => looksLikeHtml(c.label)),
      false
    );
  });

  test('preserves existing valid wireframe structure in offline mode', async () => {
    const wf = await generateScreenWireframe({
      screen,
      requirements,
      offline: true,
      existingWireframe: {
        layout: 'split',
        viewport: 'mobile',
        components: [
          {
            id: 'cmp-a',
            type: 'header',
            label: 'Header',
            requirementIds: ['REQ-001']
          }
        ]
      }
    });
    assert.equal(wf.layout, 'split');
    assert.ok(wf.components.some((c) => c.id === 'cmp-a'));
  });
});
