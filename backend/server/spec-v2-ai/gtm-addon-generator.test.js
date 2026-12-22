'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { generateGoToMarketAddon } = require('./gtm-addon-generator');
const { generateSpecV2Core } = require('./core-generator');

const sampleSpec = {
  brief: {
    title: 'RelayDesk',
    summary: 'Support desk for indie SaaS',
    problem: 'Ticket chaos',
    targetUsers: ['founders'],
    goals: ['triage'],
    nonGoals: ['CRM'],
    successMetrics: ['speed']
  },
  requirements: [{ id: 'REQ-001', title: 'Inbox' }]
};

describe('generateGoToMarketAddon', () => {
  test('offline returns market + geoSeoPlan by default', async () => {
    const gtm = await generateGoToMarketAddon({
      specV2: sampleSpec,
      offline: true
    });
    assert.equal(gtm.mode, 'fallback');
    assert.ok(gtm.positioning);
    assert.ok(gtm.icp);
    assert.ok(gtm.competitorWedges.length >= 1);
    assert.ok(gtm.messagingAngles.length >= 1);
    assert.ok(gtm.launchChannels.length >= 1);
    assert.ok(gtm.geoSeoPlan);
    assert.ok(Array.isArray(gtm.geoSeoPlan.primaryKeywords));
  });

  test('includeMarket:false clears market sections', async () => {
    const gtm = await generateGoToMarketAddon({
      specV2: sampleSpec,
      includeMarket: false,
      includeSeoGeo: true,
      offline: true
    });
    assert.equal(gtm.positioning, null);
    assert.equal(gtm.icp, null);
    assert.deepEqual(gtm.competitorWedges, []);
    assert.deepEqual(gtm.messagingAngles, []);
    assert.deepEqual(gtm.launchChannels, []);
    assert.ok(gtm.geoSeoPlan);
  });

  test('includeSeoGeo:false sets geoSeoPlan to null', async () => {
    const gtm = await generateGoToMarketAddon({
      specV2: sampleSpec,
      includeMarket: true,
      includeSeoGeo: false,
      offline: true
    });
    assert.ok(gtm.positioning);
    assert.equal(gtm.geoSeoPlan, null);
  });

  test('both flags false returns empty/null addon without calling model', async () => {
    let called = false;
    const gtm = await generateGoToMarketAddon({
      specV2: sampleSpec,
      includeMarket: false,
      includeSeoGeo: false,
      responsesCreate: async () => {
        called = true;
        return { output_text: '{}' };
      }
    });
    assert.equal(called, false);
    assert.equal(gtm.positioning, null);
    assert.equal(gtm.geoSeoPlan, null);
    assert.equal(gtm.skipped, true);
  });

  test('mocked Responses API uses gpt-5-mini and structured outputs', async () => {
    let captured = null;
    const gtm = await generateGoToMarketAddon({
      specV2: sampleSpec,
      responsesCreate: async (body) => {
        captured = body;
        return {
          output_text: JSON.stringify({
            positioning: 'Fast triage',
            icp: 'Indie founders',
            competitorWedges: ['Leaner'],
            messagingAngles: ['Ship specs'],
            launchChannels: ['PH'],
            geoSeoPlan: {
              primaryKeywords: ['support desk'],
              geoTargets: ['US'],
              contentPillars: ['Triage']
            }
          })
        };
      }
    });
    assert.equal(gtm.mode, 'ai');
    assert.equal(gtm.positioning, 'Fast triage');
    assert.ok(captured);
    assert.equal(captured.model, 'gpt-5-mini');
    assert.equal(captured.text.format.type, 'json_schema');
    assert.equal(captured.text.format.strict, true);
    assert.equal(captured.text.format.name, 'spec_v2_gtm_addon');
  });

  test('applyIncludeFlags after AI still respects includeSeoGeo:false', async () => {
    const gtm = await generateGoToMarketAddon({
      specV2: sampleSpec,
      includeSeoGeo: false,
      responsesCreate: async () => ({
        output_text: JSON.stringify({
          positioning: 'X',
          icp: 'Y',
          competitorWedges: ['a'],
          messagingAngles: ['b'],
          launchChannels: ['c'],
          geoSeoPlan: {
            primaryKeywords: ['k'],
            geoTargets: ['US'],
            contentPillars: ['p']
          }
        })
      })
    });
    assert.equal(gtm.geoSeoPlan, null);
    assert.equal(gtm.positioning, 'X');
  });
});

describe('GTM is never invoked by core-generator', () => {
  test('core-generator source does not require gtm-addon-generator', () => {
    const corePath = path.join(__dirname, 'core-generator.js');
    const src = fs.readFileSync(corePath, 'utf8');
    assert.equal(src.includes('gtm-addon-generator'), false);
    assert.equal(src.includes('generateGoToMarketAddon'), false);
  });

  test('generateSpecV2Core offline result has no gtm payload', async () => {
    const spec = await generateSpecV2Core({
      idea: 'A calendar for freelancers',
      offline: true
    });
    assert.equal(spec.gtm, undefined);
  });
});
