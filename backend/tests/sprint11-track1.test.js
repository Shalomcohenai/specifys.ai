'use strict';

/**
 * Sprint 11 Track 1 — grounded Ask AI + clean wizard-generate copy (backend only).
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildDeterministicSpecV2,
  featureVerbPhrase,
  buildBuyerPersona,
  summarizeCleanly,
  taskTitleFor
} = require('../server/spec-v2/founder-spec-generator');
const {
  answerFromSpec,
  answerAskAi,
  countGroundingHits
} = require('../server/spec-v2/ask-ai-responder');

const YOGA = {
  appName: 'FlowMat',
  ideaSummary:
    'Yoga class booking and monthly studio passes for busy professionals who want drop-in yoga without membership friction across boutique studios in major cities',
  targetUsers: 'Yoga students and boutique studios',
  mustHaveFeatures: [
    'Browse studios',
    'Pick a session',
    'Bookings/Calendar',
    'User Accounts',
    'Monthly Pass & Checkout'
  ],
  selectedIntegrations: ['stripe', 'whatsapp'],
  launchGoal: 'Fill 2 studios in 30 days'
};

const SAAS_INVOICING = {
  appName: 'Ledgerly',
  ideaSummary:
    'Simple SaaS invoicing and recurring billing for freelancers who hate spreadsheet invoices and late payments from retainers',
  targetUsers: 'Independent freelancers and tiny agencies',
  mustHaveFeatures: [
    'Create invoice',
    'Recurring billing',
    'Payment tracking',
    'Client accounts',
    'Tax summary'
  ],
  selectedIntegrations: ['stripe', 'sendgrid'],
  launchGoal: 'Get 50 freelancers sending invoices in 30 days'
};

const LOYALTY = {
  appName: 'StampLocal',
  ideaSummary:
    'E-commerce loyalty stamps and rewards for neighborhood shops that want repeat buyers without a heavy POS rewrite',
  targetUsers: 'Local shop owners and their regular customers',
  mustHaveFeatures: [
    'Loyalty enrollment',
    'Earn stamps',
    'Redeem rewards',
    'Checkout boost',
    'Owner dashboard'
  ],
  selectedIntegrations: ['stripe', 'email'],
  launchGoal: 'Onboard 20 shops with active stamp cards in 45 days'
};

const DOMAINS = [
  { key: 'yoga', input: YOGA },
  { key: 'saas-invoicing', input: SAAS_INVOICING },
  { key: 'ecommerce-loyalty', input: LOYALTY }
];

function assertNoMidSentenceCutoff(text, label) {
  const s = String(text || '');
  // Truncation with ellipsis mid-token, or dangling partial words after a hard slice.
  assert.doesNotMatch(s, /\w…$/, `${label} ends with mid-word ellipsis: ${s}`);
  assert.doesNotMatch(s, /\b(ac|fricti|professiona|membershi|boutique)$/i, `${label} looks cut off: ${s}`);
}

function assertEveryScreenLinkedToOwnReq(spec) {
  assert.ok(spec.screens.length >= 5, 'expected >= 5 screens');
  for (const screen of spec.screens) {
    const m = String(screen.id || '').match(/^SCR-(\d+)$/i);
    assert.ok(m, `bad screen id ${screen.id}`);
    const n = m[1];
    const expected = `REQ-${n}`;
    const linked = screen.linkedRequirements || screen.requirementIds || screen.linkedReqIds || [];
    assert.ok(
      linked.includes(expected),
      `${screen.id} (${screen.name}) should link to ${expected}, got ${JSON.stringify(linked)}`
    );
    const req = spec.requirements.find((r) => r.id === expected);
    assert.ok(req, `missing ${expected} for ${screen.id}`);
    assert.ok(
      (req.screenIds || []).includes(screen.id),
      `${expected} should list ${screen.id}`
    );
  }
}

describe('Sprint 11 Track 1 — Ask AI grounded answers', () => {
  const spec = buildDeterministicSpecV2(YOGA);

  test('freelancer estimate cites >= 2 SCR/REQ/model/endpoint ids with phase breakdown', () => {
    const result = answerFromSpec(
      spec,
      'How much would a freelancer charge to build this MVP and how long would it take?'
    );
    assert.ok(countGroundingHits(result.answer, spec) >= 2);
    assert.match(result.answer, /SCR-\d{3}/);
    assert.match(result.answer, /REQ-\d{3}/);
    assert.match(result.answer, /User|ClassSession|Booking|PassSubscription/);
    assert.match(result.answer, /Stripe|WhatsApp/i);
    assert.match(result.answer, /week|phase|ballpark|estimate/i);
    assert.match(result.answer, /TASK-\d{3}/);
  });

  test('technical risk cites integrations, models, and screens from the Spec', () => {
    const result = answerFromSpec(spec, 'What is the biggest technical risk and edge cases?');
    assert.ok(countGroundingHits(result.answer, spec) >= 2);
    assert.match(result.answer, /SCR-\d{3}/);
    assert.match(result.answer, /Stripe|WhatsApp/i);
    assert.match(result.answer, /PassSubscription|ClassSession|Booking|User/);
    assert.match(result.answer, /concurr|webhook|auth|double-book|capacity/i);
  });

  test('build order cites REQ, SCR, and TASK ids in dependency order', () => {
    const result = answerFromSpec(spec, 'What should we build first? What is the build order?');
    assert.ok(countGroundingHits(result.answer, spec) >= 2);
    assert.match(result.answer, /REQ-001/);
    assert.match(result.answer, /SCR-001/);
    assert.match(result.answer, /TASK-001/);
    assert.match(result.answer, /REQ-002/);
    assert.match(result.answer, /SCR-002/);
  });

  test('answerAskAi stays readOnly/mutated false and grounded when LLM skipped', async () => {
    const before = JSON.stringify(spec);
    for (const question of [
      'Estimate freelancer cost and timeline for this MVP',
      'Biggest technical risks?',
      'What is the build order for MVP?'
    ]) {
      const result = await answerAskAi(spec, question, { skipLlm: true });
      assert.equal(result.readOnly, true);
      assert.equal(result.mutated, false);
      assert.equal(result.source, 'spec-grounded');
      assert.ok(countGroundingHits(result.answer, spec) >= 2, question);
    }
    assert.equal(JSON.stringify(spec), before);
  });

  test('generic LLM answers that lack Spec citations fall back to grounded responder', async () => {
    const result = await answerAskAi(spec, 'What does this app do?', {
      answerWithLlm: async () => ({
        answer: 'This helps a freelancer estimate costs for building an app.',
        suggestedFollowUps: ['Tell me more']
      })
    });
    assert.equal(result.readOnly, true);
    assert.equal(result.mutated, false);
    assert.equal(result.source, 'spec-grounded');
    assert.ok(countGroundingHits(result.answer, spec) >= 2);
    assert.match(result.answer, /SCR-\d{3}|REQ-\d{3}/);
    assert.doesNotMatch(
      result.answer,
      /^This helps a freelancer estimate costs for building an app\.?$/
    );
  });
});

describe('Sprint 11 Track 1 — wizard-generate clean copy across domains', () => {
  test('featureVerbPhrase never produces manage browse / manage pick', () => {
    assert.equal(featureVerbPhrase('Browse studios'), 'browse studios');
    assert.equal(featureVerbPhrase('Pick a session'), 'pick a session');
    assert.equal(featureVerbPhrase('Bookings/Calendar'), 'manage bookings and calendar');
    assert.equal(featureVerbPhrase('User Accounts'), 'manage their accounts');
    assert.doesNotMatch(featureVerbPhrase('Browse studios'), /manage browse/i);
    assert.doesNotMatch(featureVerbPhrase('Pick a session'), /manage pick/i);
  });

  test('summarizeCleanly ends on clause boundaries (no mid-sentence cutoffs)', () => {
    const long =
      'Yoga class booking and monthly studio passes for busy professionals who want drop-in yoga without membership friction across boutique studios in major cities';
    const short = summarizeCleanly(long, 120);
    assert.ok(short.length <= 120);
    assertNoMidSentenceCutoff(short, 'summarizeCleanly');
    assert.doesNotMatch(short, /friction ac$/i);
    assert.match(short, /yoga class booking/i);
  });

  test('buyer persona is concise and non-repetitive', () => {
    const persona = buildBuyerPersona(
      'Yoga students and boutique studios',
      'an app for yoga students and boutique studios to book classes and sell monthly passes'
    );
    assert.match(persona, /Yoga students and boutique studios/i);
    assert.doesNotMatch(persona, /yoga students and boutique studios.*yoga students and boutique studios/i);
    assert.doesNotMatch(persona, /who feel the pain of an app for yoga students/i);
    assertNoMidSentenceCutoff(persona, 'buyerPersona');
  });

  test('taskTitleFor is domain-specific (not Ship X for MVP)', () => {
    assert.match(taskTitleFor('User Accounts', 0, 'FlowMat'), /FlowMat/);
    assert.doesNotMatch(taskTitleFor('User Accounts', 0, 'FlowMat'), /for MVP$/i);
    assert.match(taskTitleFor('User Accounts', 0, 'FlowMat'), /member sign-up|profiles/i);
    assert.match(taskTitleFor('Monthly Pass & Checkout', 4, 'FlowMat'), /checkout|payment/i);
  });

  for (const { key, input } of DOMAINS) {
    test(`${key}: clean grammar, no cutoffs, 1:1 SCR↔REQ, domain task titles`, () => {
      const spec = buildDeterministicSpecV2(input);
      const blob = JSON.stringify(spec);

      assert.doesNotMatch(blob, /manage browse/i);
      assert.doesNotMatch(blob, /manage pick/i);
      assert.doesNotMatch(blob, /lets users manage browse/i);
      assert.doesNotMatch(blob, /lets users manage pick/i);

      assert.doesNotMatch(spec.gtm.buyerPersona || '', /who feel the pain of an app for/i);
      assertNoMidSentenceCutoff(spec.gtm.buyerPersona, `${key} persona`);

      for (const req of spec.requirements) {
        assert.doesNotMatch(req.description || '', /manage browse|manage pick/i);
        assertNoMidSentenceCutoff(req.description, `${key} ${req.id} description`);
        // Idea text should not end mid-token after a hard slice.
        assert.doesNotMatch(req.description || '', /friction ac\./i);
        assert.doesNotMatch(req.description || '', /professionals wh\./i);
      }

      for (const screen of spec.screens) {
        assert.doesNotMatch(screen.name, /\b(\w+)\s+\1\b/i, `duplicate word in ${screen.name}`);
        assertNoMidSentenceCutoff(screen.purpose, `${key} ${screen.id} purpose`);
      }

      assertEveryScreenLinkedToOwnReq(spec);

      assert.ok(spec.tasks.length >= 5);
      for (const task of spec.tasks) {
        assert.doesNotMatch(task.title || '', /^Ship .+ for MVP$/i);
        assert.doesNotMatch(task.title || '', / for MVP$/i);
        assert.match(task.title || '', new RegExp(input.appName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        assert.ok(
          /build|wire|ship|implement|add|stand|launch|polish|validate|connect|instrument|harden/i.test(
            task.title || ''
          ),
          `expected actionable title: ${task.title}`
        );
      }

      // Domain grounding smoke checks
      if (key === 'yoga') {
        assert.ok(spec.screens.some((s) => /studio|class|booking|pass|member/i.test(s.name)));
        assert.ok(spec.integrations.some((i) => /stripe/i.test(i.name || i.service || '')));
      }
      if (key === 'saas-invoicing') {
        assert.ok(
          spec.screens.some((s) => /invoice|billing|payment|client|tax/i.test(s.name)) ||
            spec.requirements.some((r) => /invoice|billing|payment|client|tax/i.test(r.title))
        );
      }
      if (key === 'ecommerce-loyalty') {
        assert.ok(
          spec.screens.some((s) => /loyalty|stamp|reward|checkout|owner/i.test(s.name)) ||
            spec.requirements.some((r) => /loyalty|stamp|reward|checkout|owner/i.test(r.title))
        );
      }
    });
  }
});
