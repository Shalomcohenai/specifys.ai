/**
 * Boot entry for Project Workspace Hub (loaded as a classic JS module from spec-viewer.html).
 */
import { attachWorkspaceHub, syncWorkspace } from './WorkspaceHub.js';
import { attachWorkspaceIntegrations } from './workspace-integrations.js';

function boot() {
  try {
    attachWorkspaceHub();
    attachWorkspaceIntegrations();
    // Spec may load after auth; re-sync once content is visible.
    const content = document.getElementById('content');
    if (content && typeof MutationObserver === 'function') {
      const observer = new MutationObserver(() => {
        if (!content.classList.contains('hidden') && window.currentSpecData?.id) {
          syncWorkspace(window.currentSpecData);
        }
      });
      observer.observe(content, { attributes: true, attributeFilter: ['class'] });
    }
    window.addEventListener('load', () => {
      if (window.currentSpecData?.id) syncWorkspace(window.currentSpecData);
    });
  } catch (error) {
    console.warn('[workspace-boot] failed to attach workspace hub', error);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
