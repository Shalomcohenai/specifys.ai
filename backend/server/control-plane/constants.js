'use strict';

/** Valid scoped IDE token scopes. */
const VALID_SCOPES = Object.freeze([
  'spec:read',
  'tasks:write',
  'spec:propose',
  'github:sync'
]);

const TOKEN_PREFIX = 'spfy_cp_';
const TOKEN_COLLECTION = 'control_plane_tokens';
const WORKSPACE_DOC_ID = 'state';

const REQUIREMENT_STATUSES = Object.freeze([
  'draft',
  'approved',
  'in_dev',
  'done',
  'verified'
]);

const TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'done']);

const PROPOSAL_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);

const DRIFT_STATUSES = Object.freeze(['open', 'resolved']);

const MCP_PROTOCOL_VERSION = '2024-11-05';
const MCP_SERVER_NAME = 'specifys-control-plane';
const MCP_SERVER_VERSION = '2.0.0';

/** Tool name → required scopes (any-of when array of arrays, all-of when flat array). */
const TOOL_SCOPES = Object.freeze({
  workspace_list_projects: ['spec:read'],
  workspace_get_control_plane: ['spec:read'],
  workspace_get_requirements: ['spec:read'],
  workspace_get_tasks: ['spec:read'],
  workspace_get_next_task: ['spec:read'],
  workspace_update_task_status: ['tasks:write'],
  workspace_log_dev_note: ['tasks:write'],
  workspace_propose_requirement_change: ['spec:propose'],
  // either scope is sufficient
  workspace_report_drift: [['spec:propose', 'tasks:write']]
});

module.exports = {
  VALID_SCOPES,
  TOKEN_PREFIX,
  TOKEN_COLLECTION,
  WORKSPACE_DOC_ID,
  REQUIREMENT_STATUSES,
  TASK_STATUSES,
  PROPOSAL_STATUSES,
  DRIFT_STATUSES,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  TOOL_SCOPES
};
