/**
 * Adapt Workspace v2 control-plane templates into Spec 2.0 UI document shape.
 */

import { adaptSpecV2Example } from './example-adapter.js';
import { getControlPlaneTemplate } from '../../workspace-v2/telemetry/templates-loader.js';
import { canonicalizeProjectId, isWorkspaceTemplateId } from './handoff-map.js';

/**
 * @param {object} template
 * @returns {object}
 */
export function adaptWorkspaceTemplateToSpecExample(template) {
  if (!template || typeof template !== 'object') {
    throw new Error('adaptWorkspaceTemplateToSpecExample requires a template');
  }

  const overview = template.overview || {};
  const requirements = Array.isArray(template.requirements) ? template.requirements : [];
  const tasks = Array.isArray(template.tasks) ? template.tasks : [];

  const screens = [
    {
      id: 'SCR-001',
      name: 'Mission Control',
      purpose: 'Requirement coverage, drift, and IDE proposals',
      requirementIds: requirements.slice(0, 2).map((r) => r.id),
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-mc-header',
            type: 'app-bar',
            label: template.title || template.name || 'Workspace',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          },
          {
            id: 'cmp-mc-kpi',
            type: 'metrics',
            label: 'Coverage · Drift · Tasks',
            requirementIds: requirements.slice(0, 2).map((r) => r.id)
          },
          {
            id: 'cmp-mc-table',
            type: 'table',
            label: 'Requirements coverage',
            requirementIds: requirements.map((r) => r.id).slice(0, 3)
          }
        ]
      }
    },
    {
      id: 'SCR-002',
      name: 'Requirements board',
      purpose: 'Living REQ catalog with acceptance criteria',
      requirementIds: requirements.map((r) => r.id),
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-req-list',
            type: 'card',
            label: 'REQ list',
            requirementIds: requirements.slice(0, 2).map((r) => r.id)
          },
          {
            id: 'cmp-req-form',
            type: 'form',
            label: 'Acceptance criteria',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          }
        ]
      }
    },
    {
      id: 'SCR-003',
      name: 'Connect IDE',
      purpose: 'Cursor / Claude / Codex install + project rules',
      requirementIds: requirements.slice(0, 1).map((r) => r.id),
      wireframe: {
        layout: 'stack',
        components: [
          {
            id: 'cmp-ide-cta',
            type: 'button',
            label: 'Install in Cursor',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          },
          {
            id: 'cmp-ide-token',
            type: 'form',
            label: 'Scoped IDE token',
            requirementIds: requirements.slice(0, 1).map((r) => r.id)
          }
        ]
      }
    }
  ];

  const example = {
    id: template.id,
    schemaVersion: '2.0',
    title: template.title || template.name || template.id,
    tagline: template.subtitle || template.shortDesc || '',
    category: template.category || 'Control Plane',
    defaultView: 'brief_map',
    catalogKind: 'workspace-template',
    templateId: template.id,
    brief: {
      problem: overview.problem || '',
      targetUsers: overview.targetAudience || '',
      valueProposition: overview.coreValueProp || '',
      coreGoals: Array.isArray(overview.successMetrics)
        ? overview.successMetrics.slice(0, 4)
        : [],
      nonGoals: Array.isArray(overview.nonGoals) ? overview.nonGoals : [],
      successMetrics: Array.isArray(overview.successMetrics) ? overview.successMetrics : []
    },
    requirements: requirements.map((req) => ({
      id: req.id,
      title: req.title,
      description: req.description || '',
      priority: mapPriority(req.priority),
      state: req.state || req.status || 'draft',
      acceptanceCriteria: Array.isArray(req.acceptanceCriteria) ? req.acceptanceCriteria : [],
      screenIds: ['SCR-001', 'SCR-002'],
      apiIds: [],
      taskIds: tasks
        .filter((t) => (t.reqIds || t.requirementIds || []).includes(req.id))
        .map((t) => t.id)
    })),
    screens,
    architecture: {
      summary: `${template.title || template.id} control-plane architecture`,
      nodes: [
        { id: 'node-web', label: 'Web App', layer: 'frontend' },
        { id: 'node-api', label: 'API', layer: 'service' },
        { id: 'node-db', label: 'Database', layer: 'data' },
        { id: 'node-ide', label: 'IDE Agents', layer: 'integration' }
      ],
      edges: [
        { from: 'node-web', to: 'node-api', label: 'HTTPS', protocol: 'HTTPS' },
        { from: 'node-api', to: 'node-db', label: 'SQL', protocol: 'SQL' },
        { from: 'node-ide', to: 'node-api', label: 'MCP', protocol: 'MCP' }
      ],
      dataModels: [
        {
          name: 'Requirement',
          fields: ['id', 'title', 'status', 'priority', 'updatedAt'],
          relations: ['has many Task']
        },
        {
          name: 'Task',
          fields: ['id', 'title', 'status', 'requirementId', 'estimate'],
          relations: ['belongs to Requirement']
        }
      ]
    },
    apiContract: {
      basePath: `/api/v2/workspace/${template.id}`,
      authScheme: 'Bearer JWT',
      endpoints: [
        {
          id: 'API-001',
          method: 'GET',
          path: '/requirements',
          summary: 'List living requirements',
          requirementIds: requirements.slice(0, 1).map((r) => r.id),
          requestSchema: { type: 'object', properties: {} },
          responseSchema: { type: 'object', properties: { items: { type: 'array' } } }
        },
        {
          id: 'API-002',
          method: 'POST',
          path: '/public/share/:token',
          summary: 'Public read-only share fetch',
          auth: 'public',
          requirementIds: requirements.slice(0, 1).map((r) => r.id),
          requestSchema: { type: 'object', properties: {} },
          responseSchema: { type: 'object', properties: { spec: { type: 'object' } } }
        }
      ]
    },
    tasks: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description || '',
      status: task.status || 'todo',
      estimate: task.estimate || null,
      requirementIds: task.requirementIds || task.reqIds || [],
      agentPrompt: task.agentPrompt || ''
    })),
    goToMarket: null
  };

  return adaptSpecV2Example(example);
}

/**
 * @param {string|null|undefined} priority
 */
function mapPriority(priority) {
  const raw = String(priority || '').toLowerCase();
  if (raw === 'must' || raw === 'should' || raw === 'could') return raw;
  if (raw === 'p0' || raw === '0' || raw === 'high') return 'must';
  if (raw === 'p1' || raw === '1' || raw === 'medium') return 'should';
  if (raw === 'p2' || raw === '2' || raw === 'low') return 'could';
  return 'should';
}

/**
 * @param {string} id
 * @returns {object|null}
 */
export function getWorkspaceTemplateAsSpec(id) {
  const canonical = canonicalizeProjectId(id);
  if (!isWorkspaceTemplateId(canonical)) return null;
  const template = getControlPlaneTemplate(canonical);
  if (!template) return null;
  return adaptWorkspaceTemplateToSpecExample(template);
}
