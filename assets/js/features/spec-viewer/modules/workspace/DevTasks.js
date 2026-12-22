/**
 * Interactive Dev Tasks — board model, progress, and coding-agent prompt copy.
 */

export const TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'done']);
export const TASK_STATUS_LABELS = Object.freeze({
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done'
});

const TASK_ID_RE = /^TASK-(\d+)$/i;

/**
 * @param {number} index
 * @returns {string}
 */
export function formatTaskId(index) {
  return `TASK-${String(index).padStart(3, '0')}`;
}

/**
 * @param {Array<{id?: string}>} tasks
 * @returns {string}
 */
export function nextTaskId(tasks = []) {
  let max = 0;
  for (const task of tasks) {
    const match = TASK_ID_RE.exec(String(task?.id || ''));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return formatTaskId(max + 1);
}

/**
 * @param {Partial<object>} partial
 * @param {string} id
 * @returns {object}
 */
export function normalizeTask(partial = {}, id = 'TASK-001') {
  const status = TASK_STATUSES.includes(partial.status) ? partial.status : 'todo';
  const now = new Date().toISOString();
  return {
    id,
    title: String(partial.title || 'Untitled task').trim() || 'Untitled task',
    description: String(partial.description || '').trim(),
    status,
    priority: partial.priority || 'Medium',
    requirementId: partial.requirementId || null,
    createdAt: partial.createdAt || now,
    updatedAt: partial.updatedAt || now
  };
}

/**
 * Seed tasks from living requirements when the board is empty.
 * @param {object[]} requirements
 * @returns {object[]}
 */
export function seedTasksFromRequirements(requirements = []) {
  return (requirements || []).map((req, i) =>
    normalizeTask(
      {
        title: `Implement ${req.title}`,
        description: [
          req.description || '',
          req.acceptanceCriteria?.length
            ? `Acceptance criteria:\n- ${req.acceptanceCriteria.join('\n- ')}`
            : ''
        ]
          .filter(Boolean)
          .join('\n\n'),
        status: req.status === 'Done' ? 'done' : req.status === 'In Progress' ? 'in_progress' : 'todo',
        priority: req.priority || 'Medium',
        requirementId: req.id
      },
      formatTaskId(i + 1)
    )
  );
}

/**
 * @param {object[]} tasks
 * @param {object} partial
 * @returns {object[]}
 */
export function addTask(tasks, partial = {}) {
  const list = Array.isArray(tasks) ? [...tasks] : [];
  const id = nextTaskId(list);
  list.push(normalizeTask(partial, id));
  return list;
}

/**
 * @param {object[]} tasks
 * @param {string} id
 * @param {object} patch
 * @returns {object[]}
 */
export function updateTask(tasks, id, patch = {}) {
  const now = new Date().toISOString();
  return (tasks || []).map((task) => {
    if (task.id !== id) return task;
    return normalizeTask({ ...task, ...patch, id: task.id, updatedAt: now }, task.id);
  });
}

/**
 * @param {object[]} tasks
 * @param {string} id
 * @returns {object[]}
 */
export function toggleTaskDone(tasks, id) {
  return (tasks || []).map((task) => {
    if (task.id !== id) return task;
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    return normalizeTask(
      { ...task, status: nextStatus, updatedAt: new Date().toISOString() },
      task.id
    );
  });
}

/**
 * @param {object[]} tasks
 * @param {'all'|string} filter
 * @returns {object[]}
 */
export function filterTasks(tasks, filter = 'all') {
  if (!filter || filter === 'all') return [...(tasks || [])];
  return (tasks || []).filter((t) => t.status === filter);
}

/**
 * @param {object[]} tasks
 * @returns {{ total: number, done: number, percent: number }}
 */
export function computeTaskProgress(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : [];
  const total = list.length;
  const done = list.filter((t) => t.status === 'done').length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, percent };
}

/**
 * Build a self-contained coding-agent prompt for one task.
 * @param {object} task
 * @param {{ title?: string, requirement?: object|null }} [context]
 * @returns {string}
 */
export function buildTaskPrompt(task, context = {}) {
  if (!task) return '';
  const lines = [
    `# Coding Agent Task: ${task.id} — ${task.title}`,
    '',
    context.title ? `Project: ${context.title}` : null,
    task.requirementId ? `Linked requirement: ${task.requirementId}` : null,
    `Priority: ${task.priority || 'Medium'}`,
    `Status: ${TASK_STATUS_LABELS[task.status] || task.status}`,
    '',
    '## Objective',
    task.description || task.title,
    ''
  ].filter((line) => line != null);

  if (context.requirement) {
    lines.push('## Requirement context');
    lines.push(`Title: ${context.requirement.title}`);
    if (context.requirement.description) lines.push(context.requirement.description);
    if (context.requirement.acceptanceCriteria?.length) {
      lines.push('', 'Acceptance criteria:');
      for (const c of context.requirement.acceptanceCriteria) {
        lines.push(`- [ ] ${c}`);
      }
    }
    lines.push('');
  }

  lines.push(
    '## Instructions for the coding agent',
    '1. Read the objective and acceptance criteria carefully.',
    '2. Implement the smallest change that satisfies the criteria.',
    '3. Add or update tests when behavior changes.',
    '4. Do not expand scope beyond this task unless required for correctness.',
    '5. Summarize files changed and how to verify.',
    ''
  );

  return lines.join('\n');
}
