/**
 * Homepage boot — control-plane motion + interactive demo mount.
 */

import { mountInteractiveDemo } from './interactive-demo.js';

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function lightControlPlaneSteps(root) {
  const steps = [...root.querySelectorAll('.hv-cp__step')];
  const chip = root.querySelector('[data-drift-chip]');
  if (!steps.length) return;

  if (prefersReducedMotion()) {
    steps.forEach((step) => step.classList.add('is-lit'));
    return;
  }

  steps.forEach((step) => step.classList.remove('is-lit'));
  steps.forEach((step, index) => {
    window.setTimeout(() => {
      step.classList.add('is-lit');
      if (index === steps.length - 1 && chip) {
        chip.classList.add('is-pulse');
        window.setTimeout(() => chip.classList.remove('is-pulse'), 800);
      }
    }, index * 250);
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
      lightControlPlaneSteps(document);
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

  // Prefer near-viewport hydration to protect LCP, with idle/fallback mount for crawlers & tests.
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
  const plane = document.querySelector('[data-control-plane]');
  if (plane) lightControlPlaneSteps(plane);

  bindSmoothScroll();

  const demoRoot = document.getElementById('home-v2-demo');
  if (demoRoot) hydrateDemo(demoRoot);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
