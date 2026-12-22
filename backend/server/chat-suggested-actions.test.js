/**
 * Chat project-aware context + suggestedActions parsing (no Firebase).
 * Run: node --test backend/server/chat-suggested-actions.test.js
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildProjectAwareInstructions,
  buildWorkspaceContext,
  parseChatResponseWithActions
} = require('./living-ai-refinement-service');
const { SPEC_CHAT_INSTRUCTIONS } = require('./spec-chat-prompts');

describe('chat suggestedActions + workspace context', () => {
  const specData = {
    title: 'RelayDesk',
    overview: 'Shared inbox for indie SaaS',
    architecture: 'Express + Postgres',
    requirements: [{ id: 'r1', title: 'Macros', description: 'Saved replies' }],
    tasks: [{ id: 't1', title: 'Ship inbox', status: 'todo' }]
  };

  test('workspace context is stable JSON-shaped for prompt caching', () => {
    const a = buildWorkspaceContext(specData);
    const b = buildWorkspaceContext(specData);
    assert.equal(a, b);
    assert.match(a, /RelayDesk/);
    assert.match(a, /Macros/);
    assert.match(a, /Ship inbox/);
  });

  test('project-aware instructions append workspace after base chat instructions', () => {
    const instructions = buildProjectAwareInstructions(specData, SPEC_CHAT_INSTRUCTIONS);
    assert.ok(instructions.includes(SPEC_CHAT_INSTRUCTIONS.slice(0, 40)));
    assert.match(instructions, /suggestedActions/);
    assert.match(instructions, /add_requirement/);
    assert.match(instructions, /update_section/);
    assert.match(instructions, /add_task/);
    assert.match(instructions, /PROJECT WORKSPACE CONTEXT/);
  });

  test('parseChatResponseWithActions keeps plain string replies backwards-compatible', () => {
    const parsed = parseChatResponseWithActions('Just a normal reply');
    assert.equal(parsed.reply, 'Just a normal reply');
    assert.deepEqual(parsed.suggestedActions, []);
  });

  test('parseChatResponseWithActions extracts actions from fenced JSON', () => {
    const raw = `\`\`\`json
{
  "reply": "I can add that requirement.",
  "suggestedActions": [
    {
      "id": "sa1",
      "type": "add_requirement",
      "title": "Add SLA lite",
      "summary": "Track first-response SLA",
      "payload": { "title": "SLA lite", "description": "Timers" }
    },
    {
      "id": "sa2",
      "type": "add_task",
      "title": "Implement timers",
      "summary": "Backend job",
      "payload": { "title": "Implement timers", "status": "todo" }
    }
  ]
}
\`\`\``;
    const parsed = parseChatResponseWithActions(raw);
    assert.equal(parsed.reply, 'I can add that requirement.');
    assert.equal(parsed.suggestedActions.length, 2);
    assert.equal(parsed.suggestedActions[0].type, 'add_requirement');
    assert.equal(parsed.suggestedActions[1].type, 'add_task');
  });
});
