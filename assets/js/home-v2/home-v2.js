/**
 * Homepage v2 boot — interactive demo mount only.
 */

import { mountInteractiveDemo } from './interactive-demo.js';

function boot() {
  const demoRoot = document.getElementById('home-v2-demo');
  if (demoRoot) {
    mountInteractiveDemo(demoRoot);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
