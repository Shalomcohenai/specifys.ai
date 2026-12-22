'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const api = require('./index');

describe('spec-v2-ai barrel exports', () => {
  test('exports Wave 2 wiring signatures', () => {
    assert.equal(typeof api.generateSpecV2Core, 'function');
    assert.equal(typeof api.generateScreenWireframe, 'function');
    assert.equal(typeof api.generateGoToMarketAddon, 'function');
    assert.equal(typeof api.normalizeCrossLinks, 'function');
    assert.equal(typeof api.validateCrossLinks, 'function');
    assert.equal(typeof api.createStructuredResponse, 'function');
    assert.equal(typeof api.resolveSpecV2CoreModel, 'function');
    assert.equal(typeof api.resolveSpecV2FastModel, 'function');
    assert.equal(api.SPEC_V2_CORE_MODEL, 'gpt-5.6-luna');
    assert.equal(api.SPEC_V2_FAST_MODEL, 'gpt-5-mini');
  });
});
