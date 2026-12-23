/**
 * Homepage boot — live subsystem breakdown animation + interactive demo mount.
 */

import { mountInteractiveDemo } from './interactive-demo.js';

const PHASE_MS = Object.freeze({
  1: 2500,
  2: 5000,
  3: 3000,
  4: 2500
});
const CYCLE_MS = PHASE_MS[1] + PHASE_MS[2] + PHASE_MS[3] + PHASE_MS[4];
const PROMPT_FULL = 'TASK-003 -> Implementing SCR-002 against REQ-003';

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clearTimers(controller) {
  controller.timers.forEach((id) => window.clearTimeout(id));
  controller.timers = [];
  if (controller.intervalId) {
    window.clearInterval(controller.intervalId);
    controller.intervalId = null;
  }
}

function setPhase(root, phase) {
  root.dataset.phase = String(phase);
  root.querySelectorAll('[data-bd-phase]').forEach((dot) => {
    const active = Number(dot.dataset.bdPhase) === phase;
    dot.classList.toggle('is-active', active);
    dot.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  const subs = [...root.querySelectorAll('[data-bd-sub]')];
  subs.forEach((sub) => sub.classList.remove('is-lit'));

  const coverageValue = root.querySelector('[data-bd-coverage-value]');
  const coverageBar = root.querySelector('[data-bd-coverage-bar]');
  const prompt = root.querySelector('[data-bd-prompt]');
  const promptWrap = root.querySelector('.hv-bd-ide__prompt');
  const chip = root.querySelector('[data-drift-chip]');
  const linkCodes = root.querySelectorAll('[data-bd-link]');

  linkCodes.forEach((el) => el.classList.remove('is-pulse'));
  chip?.classList.remove('is-pulse');
  promptWrap?.classList.remove('is-typing');

  if (phase >= 2) {
    const litCount = phase === 2 ? Math.min(4, Math.max(1, Number(root.dataset.subProgress || 4))) : 4;
    subs.forEach((sub, index) => {
      if (index < litCount) sub.classList.add('is-lit');
    });
  }

  if (phase >= 3) {
    if (coverageValue) coverageValue.textContent = '94%';
    if (coverageBar) coverageBar.style.width = '94%';
    if (prompt) prompt.textContent = PROMPT_FULL;
    promptWrap?.classList.add('is-typing');
  } else {
    if (coverageValue) coverageValue.textContent = '86%';
    if (coverageBar) coverageBar.style.width = '86%';
    if (prompt) prompt.textContent = PROMPT_FULL;
  }

  if (phase >= 4) {
    promptWrap?.classList.remove('is-typing');
    linkCodes.forEach((el) => el.classList.add('is-pulse'));
    chip?.classList.add('is-pulse');
  }
}

function runPhaseTwoReveal(root, controller) {
  const subs = [...root.querySelectorAll('[data-bd-sub]')];
  const step = PHASE_MS[2] / 4;
  subs.forEach((sub, index) => {
    const id = window.setTimeout(() => {
      root.dataset.subProgress = String(index + 1);
      subs.forEach((node, i) => node.classList.toggle('is-lit', i <= index));
      if (index === 3) {
        const coverageValue = root.querySelector('[data-bd-coverage-value]');
        const coverageBar = root.querySelector('[data-bd-coverage-bar]');
        if (coverageValue) coverageValue.textContent = '94%';
        if (coverageBar) coverageBar.style.width = '94%';
      }
    }, index * step);
    controller.timers.push(id);
  });
}

function scheduleCycle(root, controller, startPhase = 1) {
  clearTimers(controller);
  if (!controller.playing) return;

  let elapsed = 0;
  for (let p = 1; p < startPhase; p += 1) elapsed += PHASE_MS[p];

  const applyAt = (phase, delay) => {
    const id = window.setTimeout(() => {
      if (!controller.playing) return;
      root.dataset.subProgress = phase === 2 ? '0' : '4';
      setPhase(root, phase);
      if (phase === 2) runPhaseTwoReveal(root, controller);
    }, delay);
    controller.timers.push(id);
  };

  for (let phase = startPhase; phase <= 4; phase += 1) {
    let delay = 0;
    for (let p = startPhase; p < phase; p += 1) delay += PHASE_MS[p];
    applyAt(phase, delay);
  }

  const remaining = CYCLE_MS - elapsed;
  const loopId = window.setTimeout(() => {
    if (!controller.playing) return;
    scheduleCycle(root, controller, 1);
  }, remaining);
  controller.timers.push(loopId);
}

function showReduced(root) {
  root.classList.add('is-reduced');
  root.classList.remove('is-animating');
  root.dataset.subProgress = '4';
  setPhase(root, 4);
  const toggle = root.querySelector('[data-bd-toggle]');
  if (toggle) {
    toggle.hidden = true;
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
  root.dataset.subProgress = '0';
  setPhase(root, 1);
  scheduleCycle(root, controller, 1);

  const toggle = root.querySelector('[data-bd-toggle]');
  toggle?.addEventListener('click', () => {
    controller.playing = !controller.playing;
    toggle.textContent = controller.playing ? 'Pause' : 'Play';
    toggle.setAttribute('aria-pressed', controller.playing ? 'false' : 'true');
    toggle.setAttribute('aria-label', controller.playing ? 'Pause animation' : 'Play animation');
    if (controller.playing) {
      root.classList.add('is-animating');
      const phase = Number(root.dataset.phase || 1);
      scheduleCycle(root, controller, phase);
    } else {
      root.classList.remove('is-animating');
      clearTimers(controller);
    }
  });

  root.querySelectorAll('[data-bd-phase]').forEach((dot) => {
    dot.addEventListener('click', () => {
      const phase = Number(dot.dataset.bdPhase || 1);
      root.dataset.subProgress = phase >= 2 ? '4' : '0';
      setPhase(root, phase);
      if (phase === 2) {
        root.dataset.subProgress = '0';
        setPhase(root, 2);
        if (controller.playing) runPhaseTwoReveal(root, controller);
        else {
          root.dataset.subProgress = '4';
          root.querySelectorAll('[data-bd-sub]').forEach((sub) => sub.classList.add('is-lit'));
        }
      }
      if (controller.playing) {
        clearTimers(controller);
        scheduleCycle(root, controller, phase);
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
