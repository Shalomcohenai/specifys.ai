const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

describe('openai-model-config', () => {
  const original = { ...process.env };

  beforeEach(() => {
    delete process.env.OPENAI_AUX_MODEL;
    delete process.env.OPENAI_CHAT_MODEL;
    delete process.env.OPENAI_SPEC_GENERATION_MODEL;
    delete process.env.OPENAI_EMAIL_DRAFT_MODEL;
    // Fresh require each time so env is re-read (module is pure functions — no cache of env)
    delete require.cache[require.resolve('./openai-model-config')];
  });

  afterEach(() => {
    process.env = { ...original };
    delete require.cache[require.resolve('./openai-model-config')];
  });

  test('defaults aux/chat to gpt-5-mini (not gpt-4o-mini)', () => {
    const cfg = require('./openai-model-config');
    assert.equal(cfg.DEFAULT_AUX_MODEL, 'gpt-5-mini');
    assert.equal(cfg.DEFAULT_CHAT_MODEL, 'gpt-5-mini');
    assert.equal(cfg.resolveAuxModel(), 'gpt-5-mini');
    assert.equal(cfg.resolveChatModel(), 'gpt-5-mini');
    assert.equal(cfg.LEGACY_AUX_MODEL, 'gpt-4o-mini');
  });

  test('defaults spec model to gpt-5.6-luna', () => {
    const cfg = require('./openai-model-config');
    assert.equal(cfg.resolveSpecModel(), 'gpt-5.6-luna');
  });

  test('OPENAI_AUX_MODEL overrides aux and chat when chat unset', () => {
    process.env.OPENAI_AUX_MODEL = 'gpt-5.6-luna';
    const cfg = require('./openai-model-config');
    assert.equal(cfg.resolveAuxModel(), 'gpt-5.6-luna');
    assert.equal(cfg.resolveChatModel(), 'gpt-5.6-luna');
  });

  test('OPENAI_CHAT_MODEL wins over OPENAI_AUX_MODEL for chat', () => {
    process.env.OPENAI_AUX_MODEL = 'gpt-5.6-luna';
    process.env.OPENAI_CHAT_MODEL = 'gpt-5-mini';
    const cfg = require('./openai-model-config');
    assert.equal(cfg.resolveChatModel(), 'gpt-5-mini');
    assert.equal(cfg.resolveAuxModel(), 'gpt-5.6-luna');
  });

  test('explicit override argument wins over env', () => {
    process.env.OPENAI_AUX_MODEL = 'env-model';
    const cfg = require('./openai-model-config');
    assert.equal(cfg.resolveAuxModel('explicit-model'), 'explicit-model');
  });

  test('email draft falls back to aux default', () => {
    const cfg = require('./openai-model-config');
    assert.equal(cfg.resolveEmailDraftModel(), 'gpt-5-mini');
    process.env.OPENAI_EMAIL_DRAFT_MODEL = 'custom-email';
    assert.equal(cfg.resolveEmailDraftModel(), 'custom-email');
  });
});
