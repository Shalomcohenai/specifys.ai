/**
 * Homepage boot — live subsystem breakdown animation + interactive demo mount.
 */

import { mountInteractiveDemo } from './interactive-demo.js';

const STAGE_MS = 6000;
const STAGE_COUNT = 4;

const STAGE_DETAILS = Object.freeze({
  1: Object.freeze({
    coverage: 86,
    tasks: Object.freeze([
      Object.freeze({ id: 'REQ-001', title: 'Define offline habit logging rules', status: 'Approved' }),
      Object.freeze({ id: 'REQ-002', title: 'Map streak recovery edge cases', status: 'Approved' }),
      Object.freeze({ id: 'REQ-003', title: 'Set sync conflict acceptance criteria', status: 'Active' })
    ]),
    highlights: Object.freeze([
      'Every requirement gets a stable REQ ID',
      'Edge cases caught before coding starts',
      'Acceptance criteria compiled directly for AI agents'
    ])
  }),
  2: Object.freeze({
    coverage: 88,
    tasks: Object.freeze([
      Object.freeze({ id: 'SCR-001', title: 'Onboarding & permissions wireframe', status: 'Linked to REQ-001' }),
      Object.freeze({ id: 'SCR-002', title: 'Today habit checklist view', status: 'Linked to REQ-003' }),
      Object.freeze({ id: 'SCR-003', title: 'Conflict resolution modal', status: 'Linked to REQ-003' })
    ]),
    highlights: Object.freeze([
      'Every screen maps to one or more REQ IDs',
      'Wireframes stay clickable and agent-readable',
      'UI flows validated before any implementation'
    ])
  }),
  3: Object.freeze({
    coverage: 91,
    tasks: Object.freeze([
      Object.freeze({ id: 'DB-001', title: 'Local SQLite habit log schema', status: 'Ready' }),
      Object.freeze({ id: 'API-002', title: 'Idempotent sync queue endpoint', status: 'Ready' }),
      Object.freeze({ id: 'AUTH-003', title: 'Device token refresh flow', status: 'Verified' })
    ]),
    highlights: Object.freeze([
      'Schema and endpoints named before coding',
      'Offline conflict rules pinned in the plan',
      'Auth and sync contracts stay agent-visible'
    ])
  }),
  4: Object.freeze({
    coverage: 94,
    tasks: Object.freeze([
      Object.freeze({ id: 'TASK-003', title: 'Implement local-first sync queue', status: 'In progress' }),
      Object.freeze({ id: 'TASK-005', title: 'Wire SCR-002 conflict banner', status: 'Queued' }),
      Object.freeze({ id: 'DRIFT-002', title: 'Change Proposal #2: update REQ-003', status: 'Needs review' })
    ]),
    highlights: Object.freeze([
      'Every task traces REQ → SCR → TASK',
      'Coverage meter shows what is still missing',
      'Drift opens a Change Proposal instead of silent drift'
    ])
  })
});

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function statusTone(status) {
  const key = String(status || '').toLowerCase();
  if (key.includes('progress') || key.includes('active') || key.includes('review')) return 'info';
  if (key.includes('queued') || key.includes('linked')) return 'muted';
  return 'ok';
}

function clearTimers(controller) {
  controller.timers.forEach((id) => window.clearTimeout(id));
  controller.timers = [];
  if (controller.intervalId) {
    window.clearInterval(controller.intervalId);
    controller.intervalId = null;
  }
}

function renderStageDetail(root, stage) {
  const detail = STAGE_DETAILS[stage] || STAGE_DETAILS[1];
  const tasksEl = root.querySelector('[data-bd-tasks]');
  const highlightsEl = root.querySelector('[data-bd-highlights]');
  const panel = root.querySelector('[data-bd-detail]');

  if (tasksEl) {
    tasksEl.innerHTML = detail.tasks
      .map(
        (task) => `<li class="hv-bd-task">
          <code class="hv-bd-task__id">${escapeHtml(task.id)}</code>
          <span class="hv-bd-task__title">${escapeHtml(task.title)}</span>
          <span class="hv-bd-task__status hv-bd-task__status--${statusTone(task.status)}">${escapeHtml(task.status)}</span>
        </li>`
      )
      .join('');
  }

  if (highlightsEl) {
    highlightsEl.innerHTML = detail.highlights
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join('');
  }

  if (panel) {
    panel.classList.remove('is-updating');
    // Force reflow so the enter animation retriggers when stage changes.
    void panel.offsetWidth;
    panel.classList.add('is-updating');
  }
}

function setStage(root, stage) {
  const next = Math.min(STAGE_COUNT, Math.max(1, Number(stage) || 1));
  root.dataset.stage = String(next);
  root.dataset.phase = String(next);

  root.querySelectorAll('[data-bd-phase]').forEach((dot) => {
    const active = Number(dot.dataset.bdPhase) === next;
    dot.classList.toggle('is-active', active);
    dot.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  root.querySelectorAll('[data-bd-sub]').forEach((sub) => {
    const active = Number(sub.dataset.bdSub) === next;
    sub.classList.toggle('is-active', active);
    sub.classList.toggle('is-lit', true);
    sub.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const coverageValue = root.querySelector('[data-bd-coverage-value]');
  const coverageBar = root.querySelector('[data-bd-coverage-bar]');
  const detail = STAGE_DETAILS[next] || STAGE_DETAILS[1];
  if (coverageValue) coverageValue.textContent = `${detail.coverage}%`;
  if (coverageBar) coverageBar.style.width = `${detail.coverage}%`;

  renderStageDetail(root, next);
}

function scheduleCycle(root, controller, startStage = 1) {
  clearTimers(controller);
  if (!controller.playing) return;

  setStage(root, startStage);

  let stage = startStage;
  controller.intervalId = window.setInterval(() => {
    if (!controller.playing) return;
    stage = stage >= STAGE_COUNT ? 1 : stage + 1;
    setStage(root, stage);
  }, STAGE_MS);
}

function showReduced(root) {
  root.classList.add('is-reduced');
  root.classList.remove('is-animating');
  setStage(root, 1);
}

function jumpToStage(root, controller, stage) {
  const next = Math.min(STAGE_COUNT, Math.max(1, Number(stage) || 1));
  setStage(root, next);
  if (controller.playing) {
    scheduleCycle(root, controller, next);
  }
}

function mountBreakdown(root) {
  if (!root) return;

  const controller = {
    playing: true,
    timers: [],
    intervalId: null
  };

  if (prefersReducedMotion()) {
    showReduced(root);
    return;
  }

  root.classList.add('is-animating');
  scheduleCycle(root, controller, 1);

  root.querySelectorAll('[data-bd-phase]').forEach((dot) => {
    dot.addEventListener('click', () => {
      jumpToStage(root, controller, Number(dot.dataset.bdPhase || 1));
    });
  });

  root.querySelectorAll('[data-bd-sub]').forEach((sub) => {
    const activate = () => jumpToStage(root, controller, Number(sub.dataset.bdSub || 1));
    sub.addEventListener('click', activate);
    sub.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate();
      }
    });
  });
}

function bindSmoothScroll() {
  document.querySelectorAll('[data-scroll-to]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const id = link.getAttribute('data-scroll-to') || link.getAttribute('href')?.replace('#', '');
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    });
  });
}

function hydrateDemo(demoRoot) {
  let mounted = false;
  const mount = () => {
    if (mounted) return;
    mounted = true;
    mountInteractiveDemo(demoRoot);
  };

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          mount();
          io.disconnect();
        }
      },
      { rootMargin: '400px 0px' }
    );
    io.observe(demoRoot);
  }

  const idle = window.requestIdleCallback || ((cb) => window.setTimeout(cb, 200));
  idle(() => mount(), { timeout: 1200 });
  window.setTimeout(mount, 1500);
}

function boot() {
  const plane = document.querySelector('[data-breakdown], [data-control-plane]');
  if (plane) mountBreakdown(plane);

  bindSmoothScroll();

  const demoRoot = document.getElementById('home-v2-demo');
  if (demoRoot) hydrateDemo(demoRoot);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
