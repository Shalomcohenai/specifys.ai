/**
 * Mount Interactive Workspace Templates on Profile (empty/onboarding) and
 * consume pending clone payloads after auth redirect.
 */

import {
  mountWorkspaceTemplateGallery,
  loadClonePayload,
  clearClonePayload
} from './workspace-templates.js';
import {
  createSpecFromTemplate,
  seedLivingWorkspaceFromTemplate,
  consumePendingTemplateClone
} from './template-clone.js';

let _mounted = null;
let _consuming = false;

function notify(message, type = 'info') {
  if (typeof window.showNotification === 'function') {
    window.showNotification(message, type);
    return;
  }
  console.info(`[templates] ${message}`);
}

function getAuthUser() {
  return window.auth?.currentUser || null;
}

async function cloneTemplateNow(template, firebaseDeps) {
  const user = getAuthUser();
  if (!user) {
    window.location.assign(
      `/pages/auth.html?redirect=${encodeURIComponent('/pages/profile.html')}`
    );
    return null;
  }
  notify('Cloning template into your workspace…', 'info');
  const specId = await createSpecFromTemplate(template, {
    user,
    ...firebaseDeps
  });
  seedLivingWorkspaceFromTemplate(specId, template);
  clearClonePayload();
  window.location.assign(`/pages/spec-viewer.html?id=${encodeURIComponent(specId)}`);
  return specId;
}

/**
 * Show/hide + mount the gallery host for an empty workspace.
 * @param {object} [opts]
 * @param {boolean} opts.isEmpty - true when the user has zero workspace items
 * @param {object} [opts.firebase] - modular Firebase helpers from profile.js
 */
export function syncProfileTemplateGallery(opts = {}) {
  const section =
    document.getElementById('workspace-template-gallery-section') ||
    document.getElementById('workspace-template-gallery');
  const host = document.getElementById('workspace-template-gallery');
  if (!section || !host) return null;

  const isEmpty = !!opts.isEmpty;
  section.hidden = !isEmpty;

  if (!isEmpty) {
    if (_mounted?.destroy) {
      _mounted.destroy();
      _mounted = null;
    }
    return null;
  }

  if (_mounted) return _mounted;

  const firebaseDeps = opts.firebase || {};
  _mounted = mountWorkspaceTemplateGallery(host, {
    onClone: async (payload, template) => {
      try {
        await cloneTemplateNow(template || payload?.template, firebaseDeps);
      } catch (error) {
        notify(error.message || 'Could not clone template', 'error');
      }
    }
  });
  return _mounted;
}

/**
 * After login, if a clone was staged (e.g. from example-specs), materialize it.
 */
export async function tryConsumePendingClone(firebaseDeps = {}) {
  if (_consuming) return null;
  const pending = loadClonePayload();
  if (!pending?.template) return null;
  const user = getAuthUser();
  if (!user) return null;

  _consuming = true;
  try {
    notify('Finishing template clone…', 'info');
    return await consumePendingTemplateClone({
      user,
      ...firebaseDeps
    });
  } catch (error) {
    notify(error.message || 'Could not finish template clone', 'error');
    return null;
  } finally {
    _consuming = false;
  }
}

export default {
  syncProfileTemplateGallery,
  tryConsumePendingClone
};
