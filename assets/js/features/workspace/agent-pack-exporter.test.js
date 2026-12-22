import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import {
  AGENTS_MD_TOKEN_BUDGET,
  AGENT_PACK_FILES,
  estimateTokens,
  parseSection,
  normalizeWorkspace,
  extractRequirements,
  extractTasks,
  enforceTokenBudget,
  buildAgentsMd,
  buildClaudeMd,
  buildPrdMd,
  buildTasksMd,
  buildFileMap,
  buildTaskPrompt,
  crc32,
  buildZipUint8Array,
  buildZipBlob,
  exportAgentPack
} from './agent-pack-exporter.js';

const liveSpec = {
  id: 'spec-live-1',
  title: 'RelayDesk',
  overview: {
    shortTitle: 'RelayDesk',
    ideaSummary: 'Shared support inbox for indie SaaS teams.',
    problemStatement: 'Email chaos across Gmail and Slack.',
    valueProposition: 'Flat-price shared inbox with macros and SLA lite.',
    targetAudience: {
      ageRange: '25-45',
      sector: 'B2B SaaS',
      interests: ['bootstrapping', 'support'],
      needs: ['shared inbox']
    },
    coreFeaturesOverview: ['Shared inbox', 'Macros', 'SLA lite'],
    nonGoals: ['Full workforce WFM', 'CSAT enterprise suite'],
    personas: [
      {
        name: 'Maya',
        role: 'Founder',
        goals: ['Answer same day'],
        pains: ['Lost emails'],
        jtbd: 'One place to reply'
      }
    ],
    epics: [
      {
        name: 'Inbox',
        description: 'Team mailbox',
        stories: [
          {
            title: 'View open threads',
            description: 'As Maya, I see open threads by urgency.',
            acceptanceCriteria: [
              'Open and Pending threads appear',
              'SLA badge shows on breach'
            ]
          },
          {
            title: 'Assign thread',
            description: 'As Maya, I assign a thread to a teammate.',
            acceptanceCriteria: ['Assignee is visible on list and detail']
          }
        ]
      }
    ],
    screenDescriptions: {
      screens: [
        { name: 'Inbox', description: 'Thread list', uiComponents: ['List'] },
        { name: 'Thread', description: 'Conversation', uiComponents: ['Editor'] }
      ]
    }
  },
  technical: {
    techStack: {
      frontend: 'React',
      backend: 'Node/Express',
      database: 'Postgres',
      storage: 'S3',
      authentication: 'Magic link'
    },
    apiDesign: {
      endpoints: [
        { method: 'GET', path: '/api/threads', description: 'List threads' },
        { method: 'POST', path: '/api/threads/:id/assign', description: 'Assign' }
      ]
    },
    databaseSchema: {
      tables: [{ name: 'threads', purpose: 'Support threads', fields: [], relationships: '' }]
    }
  }
};

const legacySpec = {
  title: 'Legacy App',
  overview: JSON.stringify({
    shortTitle: 'Legacy App',
    ideaSummary: 'A legacy JSON-stringified overview.',
    problemStatement: 'Old format still in Firestore.',
    valueProposition: 'Still exportable.',
    coreFeaturesOverview: ['Login', 'Dashboard', 'Export'],
    personas: [{ name: 'Alex', role: 'User', goals: ['Finish work'], pains: ['Friction'], jtbd: 'Get work done' }],
    epics: [
      {
        name: 'Auth',
        description: 'Sign in',
        stories: [
          {
            title: 'Email login',
            description: 'As Alex, I sign in with email.',
            acceptanceCriteria: ['Valid email signs in', 'Invalid email shows error']
          }
        ]
      }
    ]
  }),
  technical: JSON.stringify({
    techStack: {
      frontend: 'Vue',
      backend: 'Firebase',
      database: 'Firestore',
      storage: 'Firebase Storage',
      authentication: 'Firebase Auth'
    }
  })
};

test('extractRequirements prefers living workspace requirements arrays', () => {
  const living = normalizeWorkspace({
    title: 'Live',
    requirements: [
      {
        id: 'REQ-007',
        title: 'Living req',
        description: 'From Hub',
        acceptanceCriteria: ['A'],
        epic: 'Core'
      }
    ],
    overview: {
      epics: [
        {
          name: 'Inbox',
          stories: [{ title: 'Should be ignored', description: 'x', acceptanceCriteria: ['y'] }]
        }
      ]
    }
  });
  const reqs = extractRequirements(living);
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].id, 'REQ-007');
  assert.equal(reqs[0].title, 'Living req');
});

test('extractTasks prefers living workspace tasks arrays', () => {
  const living = normalizeWorkspace({
    title: 'Live',
    requirements: [{ id: 'REQ-001', title: 'R', description: 'd', acceptanceCriteria: [] }],
    tasks: [
      {
        id: 'TASK-009',
        title: 'Living task',
        description: 'Do it',
        requirementId: 'REQ-001',
        acceptanceCriteria: ['Done']
      }
    ]
  });
  const tasks = extractTasks(living, extractRequirements(living));
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].id, 'TASK-009');
  assert.deepEqual(tasks[0].requirementIds, ['REQ-001']);
});

test('estimateTokens is deterministic and scales with length', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens(null), 0);
  assert.equal(estimateTokens('abcd'), 1);
  assert.equal(estimateTokens('abcde'), 2);
  assert.equal(estimateTokens('a'.repeat(7200)), 1800);
  assert.equal(estimateTokens('hello'), estimateTokens('hello'));
});

test('parseSection handles object sections and JSON-stringified legacy sections', () => {
  assert.deepEqual(parseSection({ a: 1 }), { a: 1 });
  assert.deepEqual(parseSection(JSON.stringify({ a: 2 })), { a: 2 });
  assert.equal(parseSection('not-json'), null);
  assert.equal(parseSection(''), null);
  assert.equal(parseSection(null), null);
  assert.equal(parseSection([1, 2]), null);
});

test('normalizeWorkspace unwraps nested overview/technical payloads', () => {
  const nested = {
    overview: { overview: { shortTitle: 'Nested', ideaSummary: 'Wrapped' } },
    technical: { technical: { techStack: { frontend: 'Svelte' } } }
  };
  const ws = normalizeWorkspace(nested);
  assert.equal(ws.title, 'Nested');
  assert.equal(ws.overview.ideaSummary, 'Wrapped');
  assert.equal(ws.technical.techStack.frontend, 'Svelte');
});

test('extractRequirements assigns stable REQ-### ids from epics', () => {
  const reqs = extractRequirements(normalizeWorkspace(liveSpec));
  assert.equal(reqs.length, 2);
  assert.equal(reqs[0].id, 'REQ-001');
  assert.equal(reqs[1].id, 'REQ-002');
  assert.equal(reqs[0].title, 'View open threads');
  assert.ok(reqs[0].acceptanceCriteria.length >= 2);
});

test('legacy string sections still produce requirements and tasks', () => {
  const ws = normalizeWorkspace(legacySpec);
  assert.equal(ws.title, 'Legacy App');
  assert.equal(ws.technical.techStack.frontend, 'Vue');
  const reqs = extractRequirements(ws);
  assert.equal(reqs[0].id, 'REQ-001');
  assert.match(reqs[0].title, /Email login/);
  const tasks = extractTasks(ws, reqs);
  assert.equal(tasks[0].requirementIds[0], 'REQ-001');
});

test('buildFileMap returns all four pack files', () => {
  const files = buildFileMap(liveSpec);
  assert.deepEqual(Object.keys(files).sort(), [...AGENT_PACK_FILES].sort());
  for (const name of AGENT_PACK_FILES) {
    assert.equal(typeof files[name], 'string');
    assert.ok(files[name].length > 20, `${name} should have content`);
  }
});

test('AGENTS.md stays within the 1,800 token budget for live and legacy specs', () => {
  for (const spec of [liveSpec, legacySpec]) {
    const md = buildAgentsMd(spec);
    const tokens = estimateTokens(md);
    assert.ok(tokens <= AGENTS_MD_TOKEN_BUDGET, `tokens=${tokens}`);
    assert.match(md, /AGENTS\.md/);
    assert.match(md, /Tech stack/i);
    assert.match(md, /Constraints/i);
  }
});

test('enforceTokenBudget truncates oversized content and keeps budget', () => {
  const huge = 'word '.repeat(5000);
  assert.ok(estimateTokens(huge) > AGENTS_MD_TOKEN_BUDGET);
  const trimmed = enforceTokenBudget(huge, AGENTS_MD_TOKEN_BUDGET);
  assert.ok(estimateTokens(trimmed) <= AGENTS_MD_TOKEN_BUDGET);
  assert.match(trimmed, /truncated to meet AGENTS\.md token budget/);
});

test('buildAgentsMd enforces budget even when overview is extremely long', () => {
  const bloated = {
    ...liveSpec,
    overview: {
      ...liveSpec.overview,
      ideaSummary: 'x'.repeat(20000),
      valueProposition: 'y'.repeat(20000),
      nonGoals: Array.from({ length: 200 }, (_, i) => `Non-goal ${i} ${'z'.repeat(200)}`),
      screenDescriptions: {
        screens: Array.from({ length: 80 }, (_, i) => ({
          name: `Screen ${i} ${'n'.repeat(100)}`,
          description: 'd'.repeat(200),
          uiComponents: ['A', 'B']
        }))
      }
    },
    technical: {
      ...liveSpec.technical,
      apiDesign: {
        endpoints: Array.from({ length: 100 }, (_, i) => ({
          method: 'GET',
          path: `/api/item-${i}-${'p'.repeat(80)}`
        }))
      }
    }
  };
  const md = buildAgentsMd(bloated);
  assert.ok(estimateTokens(md) <= AGENTS_MD_TOKEN_BUDGET);
  const pack = exportAgentPack(bloated);
  assert.ok(pack.agentsTokens <= AGENTS_MD_TOKEN_BUDGET);
});

test('PRD.md includes personas and REQ-### requirements with acceptance criteria', () => {
  const prd = buildPrdMd(liveSpec);
  assert.match(prd, /## Overview/);
  assert.match(prd, /Maya/);
  assert.match(prd, /REQ-001/);
  assert.match(prd, /REQ-002/);
  assert.match(prd, /Acceptance criteria/i);
  assert.match(prd, /SLA badge/);
});

test('CLAUDE.md references AGENTS.md, PRD.md, and tasks.md', () => {
  const md = buildClaudeMd(liveSpec);
  assert.match(md, /AGENTS\.md/);
  assert.match(md, /PRD\.md/);
  assert.match(md, /tasks\.md/);
});

test('tasks.md is an ordered checklist with REQ links and verification', () => {
  const md = buildTasksMd(liveSpec);
  assert.match(md, /TASK-001/);
  assert.match(md, /TASK-002/);
  assert.match(md, /REQ-001/);
  assert.match(md, /Verification/i);
  assert.match(md, /- \[ \]/);
});

test('buildTaskPrompt is self-contained with context, requirements, and verification', () => {
  const tasks = extractTasks(normalizeWorkspace(liveSpec));
  const prompt = buildTaskPrompt(liveSpec, tasks[0]);
  assert.match(prompt, /Coding task: TASK-001/);
  assert.match(prompt, /Project context/);
  assert.match(prompt, /Constraints/);
  assert.match(prompt, /REQ-001/);
  assert.match(prompt, /Acceptance criteria/i);
  assert.match(prompt, /Verification/i);
  assert.match(prompt, /Tech stack/);

  const byId = buildTaskPrompt(liveSpec, 'TASK-002');
  assert.match(byId, /TASK-002/);
  assert.match(byId, /Assign thread/);

  const custom = buildTaskPrompt(liveSpec, 'Polish empty states');
  assert.match(custom, /Polish empty states/);
});

test('crc32 matches known vector', () => {
  // CRC32("123456789") = 0xcbf43926
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('buildZipUint8Array produces a valid stored ZIP with pack files', () => {
  const files = buildFileMap(liveSpec);
  const zip = buildZipUint8Array(files);
  assert.ok(zip instanceof Uint8Array);
  assert.ok(zip.length > 100);
  // Local file header signature
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);

  const extracted = extractStoredZip(zip);
  assert.deepEqual(Object.keys(extracted).sort(), [...AGENT_PACK_FILES].sort());
  assert.equal(extracted['AGENTS.md'], files['AGENTS.md']);
  assert.equal(extracted['PRD.md'], files['PRD.md']);
});

test('buildZipBlob / exportAgentPack return downloadable artifacts', async () => {
  const pack = exportAgentPack(liveSpec);
  assert.ok(pack.agentsTokens <= AGENTS_MD_TOKEN_BUDGET);
  assert.equal(pack.title, 'RelayDesk');
  assert.ok(pack.tasks.length >= 2);
  assert.ok(pack.zipBytes.byteLength > 0);
  const blob = pack.zipBlob;
  assert.ok(blob);
  assert.equal(blob.type, 'application/zip');
  const buf = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(buf, pack.zipBytes);

  const viaHelper = buildZipBlob({ 'hello.txt': 'hi' });
  assert.equal(viaHelper.type, 'application/zip');
});

test('fallback requirements come from coreFeaturesOverview when epics are missing', () => {
  const spec = {
    title: 'Feature Only',
    overview: {
      ideaSummary: 'Minimal',
      coreFeaturesOverview: ['Alpha', 'Beta']
    }
  };
  const reqs = extractRequirements(normalizeWorkspace(spec));
  assert.equal(reqs.length, 2);
  assert.equal(reqs[0].id, 'REQ-001');
  assert.equal(reqs[0].title, 'Alpha');
});

/** Minimal stored-ZIP extractor for assertions (method 0 only). */
function extractStoredZip(bytes) {
  const out = {};
  let i = 0;
  while (i + 30 <= bytes.length) {
    const sig = bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24);
    if (sig !== 0x04034b50) break;
    const method = bytes[i + 8] | (bytes[i + 9] << 8);
    const compSize = bytes[i + 18] | (bytes[i + 19] << 8) | (bytes[i + 20] << 16) | (bytes[i + 21] << 24);
    const nameLen = bytes[i + 26] | (bytes[i + 27] << 8);
    const extraLen = bytes[i + 28] | (bytes[i + 29] << 8);
    const nameStart = i + 30;
    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + compSize);
    if (method === 0) {
      out[name] = new TextDecoder().decode(data);
    } else if (method === 8) {
      out[name] = inflateRawSync(Buffer.from(data)).toString('utf8');
    } else {
      throw new Error(`Unsupported zip method ${method}`);
    }
    i = dataStart + compSize;
  }
  return out;
}
