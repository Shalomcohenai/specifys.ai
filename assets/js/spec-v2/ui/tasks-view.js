import { el, escapeHtml } from './dom.js?v=20261228c';
import { buildWorkspaceUrl } from './nav-links.js?v=20261228c';
import { renderCodeBadgeHtml } from './spec-codes.js?v=20261230c';

/**
 * @param {object} task
 */
export function buildAgentBriefClipboardText(task) {
  const reqs = (task.requirementIds || []).join(', ') || '—';
  return [
    `# ${task.id} · ${task.title}`,
    '',
    task.description || '',
    '',
    `Requirements: ${reqs}`,
    '',
    '## Agent brief',
    task.agentBrief || task.agentPrompt || ''
  ].join('\n');
}

/**
 * @param {Array<object>} tasks
 * @param {{selectedId?: string|null, workspaceHref?: string, specId?: string|null}} [opts]
 */
export function renderTasksHtml(tasks = [], opts = {}) {
  const workspaceHref =
    opts.workspaceHref ||
    buildWorkspaceUrl(opts.specId || null, globalThis.location?.search || '');

  const columns = [
    { key: 'todo', label: 'To do' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'done', label: 'Done' }
  ];

  const boards = columns
    .map((col) => {
      const cards = tasks
        .filter((t) => t.status === col.key)
        .map((task) => {
          const selected = task.id === opts.selectedId ? ' is-selected' : '';
          const pills = (task.requirementIds || [])
            .map((id) =>
              el(
                'button',
                {
                  type: 'button',
                  class: 's2-req-chip',
                  'data-entity-type': 'requirement',
                  'data-entity-id': id,
                  'data-action': 'select-requirement'
                },
                renderCodeBadgeHtml(id)
              )
            )
            .join('');

          return el(
            'article',
            {
              class: `s2-task-card${selected}`,
              'data-entity-type': 'task',
              'data-entity-id': task.id,
              'data-action': 'select-task',
              tabindex: '0',
              role: 'button'
            },
            [
              el('div', { class: 's2-task-card-head' }, [
                renderCodeBadgeHtml(task.id),
                task.estimate
                  ? el('span', { class: 's2-pill s2-pill-muted', 'data-testid': 'task-estimate' }, escapeHtml(task.estimate))
                  : '',
                el(
                  'span',
                  { class: `s2-status s2-status-${escapeHtml(task.status)}` },
                  escapeHtml(col.label)
                )
              ]),
              el('h3', { class: 's2-entity-name' }, escapeHtml(task.title)),
              el('p', {}, escapeHtml(task.description || '')),
              el('div', { class: 's2-wf-chips' }, pills),
              el('div', { class: 's2-task-actions' }, [
                el(
                  'a',
                  {
                    class: 's2-btn s2-btn-primary',
                    href: workspaceHref,
                    'data-action': 'open-control-plane',
                    'data-testid': 'open-control-plane'
                  },
                  'Open in Workspace'
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    class: 's2-btn s2-btn-ghost',
                    'data-action': 'copy-agent-brief',
                    'data-task-id': task.id
                  },
                  'Copy Agent Brief'
                )
              ])
            ]
          );
        })
        .join('');

      return el('div', { class: 's2-task-column', 'data-status': col.key }, [
        el('h3', { class: 's2-task-column-title' }, escapeHtml(col.label)),
        el('div', { class: 's2-task-column-body' }, cards || el('p', { class: 's2-muted' }, 'Nothing here yet'))
      ]);
    })
    .join('');

  return el('section', { class: 's2-tasks' }, [
    el('header', { class: 's2-section-header' }, [
      el('p', { class: 's2-kicker' }, 'Build Plan'),
      el('h2', { class: 's2-section-title' }, 'Step-by-step build order'),
      el(
        'p',
        { class: 's2-section-sub' },
        'Open Workspace to build, or copy a short brief for your coding tools.'
      )
    ]),
    el('div', { class: 's2-task-board' }, boards)
  ]);
}
