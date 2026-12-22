'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { generateSpecV2Core } = require('../spec-v2-ai');
const { validateSpecV2 } = require('./schema');
const {
  canonicalizeGeneratedSpecV2,
  shapeGoToMarketAddon,
  canonicalizeWireframeForScreen
} = require('./canonicalize-generated');

describe('canonicalizeGeneratedSpecV2', () => {
  test('adapts offline AI core output into a valid specV2 document', async () => {
    const generated = await generateSpecV2Core({
      idea: 'A shared packing list for trips',
      title: 'PackTogether',
      offline: true
    });
    const doc = canonicalizeGeneratedSpecV2(generated);
    const validation = validateSpecV2(doc);
    assert.equal(validation.valid, true, JSON.stringify(validation.errors));
    assert.equal(doc.schemaVersion, '2.0');
    assert.equal(doc.version, 1);
    assert.equal(doc.defaultView, 'brief-screen-map');
    assert.ok(doc.brief.vision);
    assert.equal(typeof doc.brief.targetUsers, 'string');
    assert.ok(doc.requirements.every((r) => r.status === 'draft'));
    assert.ok(doc.screens.every((s) => Array.isArray(s.linkedReqIds)));
    assert.ok(doc.tasks.every((t) => t.status === 'todo'));
    assert.ok(doc.tasks.every((t) => typeof t.agentBriefSeed === 'string'));
    assert.equal(doc.goToMarket, null);
  });

  test('shapeGoToMarketAddon nests market + seoGeo with generatedAt', () => {
    const shaped = shapeGoToMarketAddon(
      {
        positioning: 'Clear specs',
        icp: 'Builders',
        competitorWedges: ['Lean'],
        messagingAngles: ['Ship fast'],
        launchChannels: ['X'],
        geoSeoPlan: {
          primaryKeywords: ['ai specs'],
          geoTargets: ['US'],
          contentPillars: ['Guides']
        },
        mode: 'fallback',
        source: 'heuristic'
      },
      { includeMarket: true, includeSeoGeo: true }
    );
    assert.ok(shaped.generatedAt);
    assert.equal(shaped.market.positioning, 'Clear specs');
    assert.deepEqual(shaped.seoGeo.primaryKeywords, ['ai specs']);
    assert.equal(shaped.mode, 'fallback');
  });

  test('canonicalizeWireframeForScreen ensures layout/components/states', () => {
    const wf = canonicalizeWireframeForScreen({
      layout: 'split',
      components: [{ id: 'a', type: 'button' }],
      linkedRequirementIds: ['REQ-001']
    });
    assert.equal(wf.layout, 'split');
    assert.equal(wf.components.length, 1);
    assert.ok(Array.isArray(wf.states));
    assert.ok(wf.states.length >= 1);
  });
});
