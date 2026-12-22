'use strict';

/**
 * MCP v2 JSON-RPC 2.0 Streamable HTTP tests.
 * Run: node --test backend/server/control-plane/mcp-v2.test.js
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createControlPlaneRouter, createTokensService } = require('./index');
const { TOOL_DEFINITIONS } = require('./mcp-tools');
const { createMemoryDb, authAs, withServer, request } = require('./test-helpers');

const UID = 'mcp-user';
const SPEC = 'spec-mcp';

async function rpc(base, token, method, params, id = 1) {
  return request(base, 'POST', '/api/v2/mcp', {
    token,
    body: { jsonrpc: '2.0', id, method, params }
  });
}

describe('control-plane MCP v2', () => {
  let db;
  let router;
  let readToken;
  let writeToken;
  let proposeToken;

  beforeEach(async () => {
    db = createMemoryDb({
      [`specs/${SPEC}`]: {
        userId: UID,
        title: 'MCP Spec',
        requirements: [
          {
            id: 'REQ-001',
            title: 'Auth',
            description: 'Secure login',
            acceptanceCriteria: ['Works'],
            status: 'approved'
          },
          {
            id: 'REQ-002',
            title: 'Draft feature',
            description: 'WIP',
            status: 'draft'
          }
        ],
        tasks: [
          { id: 'TASK-001', title: 'Build auth', status: 'todo', requirementId: 'REQ-001' },
          { id: 'TASK-002', title: 'Polish', status: 'in_progress', requirementId: 'REQ-001' }
        ]
      },
      [`specs/other`]: { userId: 'someone-else', title: 'Other' }
    });

    const tokens = createTokensService({ db });
    readToken = await tokens.createToken(UID, {
      name: 'Read',
      scopes: ['spec:read']
    });
    writeToken = await tokens.createToken(UID, {
      name: 'Write',
      scopes: ['spec:read', 'tasks:write']
    });
    proposeToken = await tokens.createToken(UID, {
      name: 'Propose',
      scopes: ['spec:read', 'spec:propose']
    });

    router = createControlPlaneRouter({
      db,
      authMiddleware: authAs(UID),
      tokens
    });
  });

  test('GET returns server capabilities; SSE sets event-stream without compression buffer headers', async () => {
    await withServer(router, async (base) => {
      const info = await request(base, 'GET', '/api/v2/mcp', { token: readToken.token });
      assert.equal(info.status, 200);
      assert.equal(info.json.ok, true);
      assert.ok(info.json.serverInfo.name);
      assert.ok(info.json.protocolVersion);

      const res = await fetch(`${base}/api/v2/mcp`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${readToken.token}`,
          Accept: 'text/event-stream'
        }
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
      assert.equal(res.headers.get('x-accel-buffering'), 'no');
      // Read first chunk then cancel
      const reader = res.body.getReader();
      const { value } = await reader.read();
      const text = new TextDecoder().decode(value);
      assert.match(text, /event: message/);
      await reader.cancel();
    });
  });

  test('initialize, ping, tools/list, notifications/initialized', async () => {
    await withServer(router, async (base) => {
      const init = await rpc(base, readToken.token, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test', version: '1.0' }
      });
      assert.equal(init.status, 200);
      assert.equal(init.json.result.serverInfo.name, 'specifys-control-plane');
      assert.ok(init.json.result.capabilities.tools);

      const ping = await rpc(base, readToken.token, 'ping', {}, 2);
      assert.equal(ping.status, 200);
      assert.deepEqual(ping.json.result, {});

      const list = await rpc(base, readToken.token, 'tools/list', {}, 3);
      assert.equal(list.status, 200);
      assert.equal(list.json.result.tools.length, TOOL_DEFINITIONS.length);
      const names = list.json.result.tools.map((t) => t.name);
      assert.ok(names.includes('workspace_list_projects'));
      assert.ok(names.includes('workspace_propose_requirement_change'));

      const notif = await request(base, 'POST', '/api/v2/mcp', {
        token: readToken.token,
        body: { jsonrpc: '2.0', method: 'notifications/initialized' }
      });
      assert.equal(notif.status, 202);
    });
  });

  test('all 9 tools succeed with appropriate scopes', async () => {
    await withServer(router, async (base) => {
      // Read tools
      const projects = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_list_projects',
        arguments: {}
      });
      assert.equal(projects.status, 200);
      assert.equal(projects.json.result.isError, false);
      assert.match(projects.json.result.content[0].text, /spec-mcp/);

      const plane = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_get_control_plane',
        arguments: { specId: SPEC }
      });
      assert.equal(plane.status, 200);
      assert.match(plane.json.result.content[0].text, /REQ-001/);

      const reqs = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_get_requirements',
        arguments: { specId: SPEC, status: 'approved' }
      });
      assert.match(reqs.json.result.content[0].text, /REQ-001/);

      const tasks = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_get_tasks',
        arguments: { specId: SPEC }
      });
      assert.match(tasks.json.result.content[0].text, /TASK-001/);

      const next = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_get_next_task',
        arguments: { specId: SPEC }
      });
      // Prefer in_progress
      assert.match(next.json.result.content[0].text, /TASK-002/);

      // Write tools
      const upd = await rpc(base, writeToken.token, 'tools/call', {
        name: 'workspace_update_task_status',
        arguments: { specId: SPEC, taskId: 'TASK-001', status: 'done', note: 'shipped' }
      });
      assert.equal(upd.json.result.isError, false);
      assert.match(upd.json.result.content[0].text, /"status": "done"/);

      const note = await rpc(base, writeToken.token, 'tools/call', {
        name: 'workspace_log_dev_note',
        arguments: { specId: SPEC, taskId: 'TASK-002', note: 'halfway' }
      });
      assert.equal(note.json.result.isError, false);

      const propose = await rpc(base, proposeToken.token, 'tools/call', {
        name: 'workspace_propose_requirement_change',
        arguments: {
          specId: SPEC,
          requirementId: 'REQ-001',
          proposedTitle: 'Auth v2',
          proposedDescription: 'Should not apply yet',
          reason: 'agent suggestion'
        }
      });
      assert.equal(propose.json.result.isError, false);
      const proposeBody = JSON.parse(propose.json.result.content[0].text);
      assert.equal(proposeBody.proposal.status, 'pending');
      assert.equal(proposeBody.requirementUnchanged.title, 'Auth');
      assert.equal(proposeBody.requirementUnchanged.status, 'approved');

      // Verify requirement was NOT overwritten
      const plane2 = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_get_requirements',
        arguments: { specId: SPEC }
      });
      const reqPayload = JSON.parse(plane2.json.result.content[0].text);
      const approved = reqPayload.requirements.find((r) => r.id === 'REQ-001');
      assert.equal(approved.title, 'Auth');
      assert.notEqual(approved.title, 'Auth v2');

      const drift = await rpc(base, proposeToken.token, 'tools/call', {
        name: 'workspace_report_drift',
        arguments: {
          specId: SPEC,
          requirementId: 'REQ-002',
          severity: 'high',
          reason: 'Code diverged from draft'
        }
      });
      assert.equal(drift.json.result.isError, false);
      assert.match(drift.json.result.content[0].text, /"status": "open"/);

      // Version snapshots exist for write-backs
      const versions = [...db._store.keys()].filter((k) => k.startsWith(`specs/${SPEC}/versions/`));
      assert.ok(versions.length >= 3);
    });
  });

  test('scope rejection for write tools with read-only token', async () => {
    await withServer(router, async (base) => {
      const res = await rpc(base, readToken.token, 'tools/call', {
        name: 'workspace_update_task_status',
        arguments: { specId: SPEC, taskId: 'TASK-001', status: 'done' }
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.error.code, -32003);
      assert.match(res.json.error.message, /Insufficient scopes/i);
    });
  });

  test('unauthenticated MCP rejected', async () => {
    await withServer(router, async (base) => {
      const res = await request(base, 'POST', '/api/v2/mcp', {
        body: { jsonrpc: '2.0', id: 1, method: 'ping' }
      });
      assert.equal(res.status, 401);
    });
  });
});
