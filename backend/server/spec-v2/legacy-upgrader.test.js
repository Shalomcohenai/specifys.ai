'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { upgradeLegacySpecToV2, parseSection } = require('./legacy-upgrader');
const { validateSpecV2, REQ_ID_RE, SCR_ID_RE, API_ID_RE, TASK_ID_RE } = require('./schema');
const { buildLegacySpec } = require('./test-helpers');

describe('parseSection', () => {
  test('handles objects, envelopes, JSON strings, and junk', () => {
    assert.deepEqual(parseSection({ vision: 'x' }), { vision: 'x' });
    assert.deepEqual(parseSection({ overview: { shortTitle: 'A' } }, 'overview'), {
      shortTitle: 'A'
    });
    assert.equal(parseSection(JSON.stringify({ technical: { a: 1 } }), 'technical').a, 1);
    assert.equal(parseSection(''), null);
    assert.equal(parseSection(null), null);
    assert.equal(parseSection('not-json').__rawMarkdown, 'not-json');
  });
});

describe('upgradeLegacySpecToV2', () => {
  test('upgrades a rich legacy object into a valid specV2', () => {
    const legacy = buildLegacySpec();
    const frozen = structuredClone(legacy);
    const v2 = upgradeLegacySpecToV2(legacy);

    assert.deepEqual(legacy, frozen, 'must not mutate input');
    const result = validateSpecV2(v2);
    assert.equal(result.valid, true, JSON.stringify(result.errors, null, 2));

    assert.equal(v2.schemaVersion, '2.0');
    assert.equal(v2.defaultView, 'brief-screen-map');
    assert.ok(v2.brief.vision.includes('task planner') || v2.brief.vision.length > 0);
    assert.ok(v2.requirements.length >= 2);
    assert.ok(v2.requirements.every((r) => REQ_ID_RE.test(r.id)));
    assert.ok(v2.screens.length >= 2);
    assert.ok(v2.screens.every((s) => SCR_ID_RE.test(s.id)));
    assert.ok(v2.screens.every((s) => s.wireframe && Array.isArray(s.wireframe.components)));
    assert.ok(v2.apiContract.endpoints.length >= 2);
    assert.ok(v2.apiContract.endpoints.every((e) => API_ID_RE.test(e.id)));
    assert.ok(v2.tasks.length >= 1);
    assert.ok(v2.tasks.every((t) => TASK_ID_RE.test(t.id)));
    assert.ok(Array.isArray(v2.architecture.nodes));
    assert.ok(Array.isArray(v2.architecture.dataModels));
    assert.ok(v2.architecture.dataModels.some((m) => m.name === 'boards'));
  });

  test('handles JSON-stringified legacy sections', () => {
    const rich = buildLegacySpec();
    const legacy = {
      userId: 'user-a',
      title: 'Stringified',
      overview: JSON.stringify({ overview: rich.overview }),
      technical: JSON.stringify({ technical: rich.technical }),
      market: JSON.stringify({ market: rich.market }),
      design: JSON.stringify({ design: rich.design }),
      architecture: JSON.stringify({ architecture: rich.architecture }),
      visibility: JSON.stringify({ visibility: rich.visibility }),
      prompts: JSON.stringify(rich.prompts)
    };

    const v2 = upgradeLegacySpecToV2(legacy);
    const result = validateSpecV2(v2);
    assert.equal(result.valid, true, JSON.stringify(result.errors, null, 2));
    assert.ok(v2.requirements.length >= 1);
    assert.ok(v2.screens.length >= 1);
    assert.ok(v2.goToMarket);
    assert.ok(v2.goToMarket.market);
    assert.ok(v2.goToMarket.seoGeo);
  });

  test('preserves Market + Visibility inside goToMarket', () => {
    const legacy = buildLegacySpec();
    const v2 = upgradeLegacySpecToV2(legacy);
    assert.ok(v2.goToMarket);
    assert.equal(v2.goToMarket.market.industryOverview.trends, 'AI planning tools rising');
    assert.equal(v2.goToMarket.seoGeo.strategySummary, 'GEO + SEO foundation');
    assert.ok(v2.goToMarket.generatedAt);
  });

  test('sets goToMarket null when market and visibility absent', () => {
    const v2 = upgradeLegacySpecToV2({
      title: 'Minimal',
      overview: {
        shortTitle: 'Mini',
        ideaSummary: 'Tiny product',
        problemStatement: 'Need focus',
        valueProposition: 'Less',
        coreFeaturesOverview: ['One feature'],
        targetAudience: { ageRange: '', sector: '', interests: [], needs: [] },
        screenDescriptions: { screens: [], navigationStructure: '' },
        detailedUserFlow: { steps: ['a', 'b', 'c'] },
        userJourneySummary: '',
        complexityScore: { architecture: 1, integrations: 1, functionality: 1, userSystem: 1 },
        suggestionsIdeaSummary: { toInclude: [], notToInclude: [] },
        suggestionsCoreFeatures: { toInclude: [], notToInclude: [] }
      }
    });
    assert.equal(validateSpecV2(v2).valid, true);
    assert.equal(v2.goToMarket, null);
    assert.ok(v2.requirements.length >= 1);
  });

  test('partial/minimal legacy still yields valid empty-ish specV2', () => {
    const v2 = upgradeLegacySpecToV2({ userId: 'u', title: 'Empty-ish' });
    const result = validateSpecV2(v2);
    assert.equal(result.valid, true, JSON.stringify(result.errors, null, 2));
    assert.equal(v2.brief.vision, 'Empty-ish');
    assert.ok(Array.isArray(v2.tasks));
    assert.ok(v2.tasks.length >= 1);
  });

  test('cross-references between REQ/SCR/API/TASK are consistent', () => {
    const v2 = upgradeLegacySpecToV2(buildLegacySpec());
    assert.equal(validateSpecV2(v2).valid, true);

    for (const req of v2.requirements) {
      for (const sid of req.linkedScreenIds) {
        assert.ok(v2.screens.some((s) => s.id === sid));
      }
      for (const aid of req.linkedApiIds) {
        assert.ok(v2.apiContract.endpoints.some((e) => e.id === aid));
      }
      for (const tid of req.linkedTaskIds) {
        assert.ok(v2.tasks.some((t) => t.id === tid));
      }
    }

    for (const screen of v2.screens) {
      for (const next of screen.userFlowNextIds) {
        assert.ok(v2.screens.some((s) => s.id === next));
      }
    }
  });

  test('architecture markdown string sections are handled', () => {
    const v2 = upgradeLegacySpecToV2({
      title: 'Markdown Arch',
      overview: buildLegacySpec().overview,
      technical: buildLegacySpec().technical,
      architecture: '## Architecture\n\nClient talks to API.'
    });
    assert.equal(validateSpecV2(v2).valid, true);
    assert.ok(v2.architecture.nodes.some((n) => n.id === 'arch-context'));
  });
});
