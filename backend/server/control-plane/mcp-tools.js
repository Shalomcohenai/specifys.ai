'use strict';

const { TOOL_SCOPES } = require('./constants');
const { hasRequiredScopes } = require('./utils');

const TOOL_DEFINITIONS = Object.freeze([
  {
    name: 'workspace_list_projects',
    description: 'List Specifys projects (specs) owned by the authenticated token user.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'workspace_get_control_plane',
    description: 'Get the full control-plane workspace state for a spec (requirements, tasks, proposals, drift).',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string', description: 'Specification ID' }
      },
      required: ['specId'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_get_requirements',
    description: 'Get structured requirements for a spec.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        status: { type: 'string', description: 'Optional status filter' }
      },
      required: ['specId'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_get_tasks',
    description: 'Get tasks for a spec, optionally filtered by status or requirementId.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        status: { type: 'string' },
        requirementId: { type: 'string' }
      },
      required: ['specId'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_get_next_task',
    description: 'Get the next actionable task (todo, then in_progress) for a spec.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        requirementId: { type: 'string' }
      },
      required: ['specId'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_update_task_status',
    description: 'Update a task status (todo | in_progress | done). Audited + versioned.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        taskId: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
        note: { type: 'string' }
      },
      required: ['specId', 'taskId', 'status'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_log_dev_note',
    description: 'Append an agent/dev note to a task. Audited + versioned.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        taskId: { type: 'string' },
        note: { type: 'string' }
      },
      required: ['specId', 'taskId', 'note'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_propose_requirement_change',
    description:
      'Propose a change to a requirement. Creates a pending proposal only — NEVER auto-overwrites approved requirements.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        requirementId: { type: 'string' },
        proposedTitle: { type: 'string' },
        proposedDescription: { type: 'string' },
        proposedAcceptanceCriteria: {
          type: 'array',
          items: { type: 'string' }
        },
        reason: { type: 'string' }
      },
      required: ['specId', 'requirementId'],
      additionalProperties: false
    }
  },
  {
    name: 'workspace_report_drift',
    description: 'Log an open drift alert against a requirement or workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        specId: { type: 'string' },
        requirementId: { type: 'string' },
        severity: { type: 'string' },
        reason: { type: 'string' },
        source: { type: 'string' }
      },
      required: ['specId', 'reason'],
      additionalProperties: false
    }
  }
]);

/**
 * @param {object} deps
 * @param {ReturnType<import('./workspace-service').createWorkspaceService>} deps.workspace
 */
function createMcpToolRunner(deps) {
  const workspace = deps.workspace;

  function assertToolScopes(scopes, toolName) {
    const required = TOOL_SCOPES[toolName];
    if (!required) {
      const err = new Error(`Unknown tool: ${toolName}`);
      err.statusCode = 400;
      throw err;
    }
    if (!hasRequiredScopes(scopes, required)) {
      const err = new Error(`Insufficient scopes for tool ${toolName}`);
      err.statusCode = 403;
      err.code = 'INSUFFICIENT_PERMISSIONS';
      throw err;
    }
  }

  function textResult(payload, isError = false) {
    return {
      content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2) }],
      isError: Boolean(isError)
    };
  }

  async function callTool(toolName, args, { userId, scopes }) {
    assertToolScopes(scopes, toolName);
    const a = args && typeof args === 'object' ? args : {};

    switch (toolName) {
      case 'workspace_list_projects': {
        const projects = await workspace.listProjectsForUser(userId);
        return textResult({ projects });
      }
      case 'workspace_get_control_plane': {
        if (!a.specId) throw Object.assign(new Error('specId is required'), { statusCode: 400 });
        const { workspace: state, migrated } = await workspace.getWorkspace(a.specId, userId);
        return textResult({ specId: a.specId, migrated, workspace: state });
      }
      case 'workspace_get_requirements': {
        if (!a.specId) throw Object.assign(new Error('specId is required'), { statusCode: 400 });
        const { workspace: state } = await workspace.getWorkspace(a.specId, userId);
        let requirements = state.requirements || [];
        if (a.status) {
          requirements = requirements.filter((r) => r.status === a.status);
        }
        return textResult({ specId: a.specId, requirements });
      }
      case 'workspace_get_tasks': {
        if (!a.specId) throw Object.assign(new Error('specId is required'), { statusCode: 400 });
        const { workspace: state } = await workspace.getWorkspace(a.specId, userId);
        let tasks = state.tasks || [];
        if (a.status) tasks = tasks.filter((t) => t.status === a.status);
        if (a.requirementId) tasks = tasks.filter((t) => t.requirementId === a.requirementId);
        return textResult({ specId: a.specId, tasks });
      }
      case 'workspace_get_next_task': {
        if (!a.specId) throw Object.assign(new Error('specId is required'), { statusCode: 400 });
        const { workspace: state } = await workspace.getWorkspace(a.specId, userId);
        let tasks = state.tasks || [];
        if (a.requirementId) tasks = tasks.filter((t) => t.requirementId === a.requirementId);
        const next =
          tasks.find((t) => t.status === 'in_progress') ||
          tasks.find((t) => t.status === 'todo') ||
          null;
        return textResult({ specId: a.specId, task: next });
      }
      case 'workspace_update_task_status': {
        if (!a.specId || !a.taskId || !a.status) {
          throw Object.assign(new Error('specId, taskId, and status are required'), { statusCode: 400 });
        }
        const result = await workspace.updateTaskStatus(a.specId, userId, a.taskId, a.status, {
          note: a.note
        });
        return textResult({
          specId: a.specId,
          task: result.task,
          version: result.workspace.version,
          snapshotId: result.snapshot?.id
        });
      }
      case 'workspace_log_dev_note': {
        if (!a.specId || !a.taskId || !a.note) {
          throw Object.assign(new Error('specId, taskId, and note are required'), { statusCode: 400 });
        }
        const result = await workspace.logDevNote(a.specId, userId, a.taskId, a.note);
        return textResult({
          specId: a.specId,
          task: result.task,
          version: result.workspace.version
        });
      }
      case 'workspace_propose_requirement_change': {
        if (!a.specId || !a.requirementId) {
          throw Object.assign(new Error('specId and requirementId are required'), { statusCode: 400 });
        }
        const result = await workspace.proposeRequirementChange(a.specId, userId, a, 'mcp');
        return textResult({
          specId: a.specId,
          proposal: result.proposal,
          requirementUnchanged: result.requirementUnchanged,
          version: result.workspace.version,
          note: 'Proposal is pending. Approved requirements are never auto-overwritten.'
        });
      }
      case 'workspace_report_drift': {
        if (!a.specId || !a.reason) {
          throw Object.assign(new Error('specId and reason are required'), { statusCode: 400 });
        }
        const result = await workspace.reportDrift(a.specId, userId, a, a.source || 'mcp');
        return textResult({
          specId: a.specId,
          alert: result.alert,
          version: result.workspace.version
        });
      }
      default: {
        const err = new Error(`Unknown tool: ${toolName}`);
        err.statusCode = 400;
        throw err;
      }
    }
  }

  return {
    listTools: () => TOOL_DEFINITIONS.map((t) => ({ ...t })),
    callTool,
    assertToolScopes,
    TOOL_SCOPES
  };
}

module.exports = {
  TOOL_DEFINITIONS,
  createMcpToolRunner
};
