/**
 * Boot profile template gallery + pending-clone consumer.
 * Relies on profile.js exposing Firebase helpers on window once ready.
 */

import {
  syncProfileTemplateGallery,
  tryConsumePendingClone
} from './profile-template-gallery.js';

function firebaseDepsFromWindow() {
  return {
    db: window.db || null,
    addDoc: window.__profileFirebase?.addDoc || null,
    collection: window.__profileFirebase?.collection || null,
    serverTimestamp: window.__profileFirebase?.serverTimestamp || null
  };
}

function bootGallery(isEmpty) {
  syncProfileTemplateGallery({
    isEmpty: !!isEmpty,
    firebase: firebaseDepsFromWindow()
  });
}

function onWorkspaceRendered(event) {
  const detail = event?.detail || {};
  bootGallery(detail.workspaceEmpty === true || detail.isEmpty === true);
}

async function onAuthReady() {
  const deps = firebaseDepsFromWindow();
  if (!deps.db || !deps.addDoc) return;
  await tryConsumePendingClone(deps);
}

window.addEventListener('profile:workspace-rendered', onWorkspaceRendered);
window.addEventListener('firebase-ready', () => {
  onAuthReady();
});

// Profile may finish loading workspace after firebase-ready.
window.addEventListener('profile:workspace-ready', () => {
  onAuthReady();
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    // Hidden until profile reports empty; keep host present for a11y.
    bootGallery(false);
  });
} else {
  bootGallery(false);
}

export { bootGallery, syncProfileTemplateGallery, tryConsumePendingClone };
