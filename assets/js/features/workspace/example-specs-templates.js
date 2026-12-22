/**
 * Mount Interactive Workspace Templates on /pages/example-specs.html
 * without changing existing SEO copy, static example cards, or URLs.
 */

import { mountWorkspaceTemplateGallery } from './workspace-templates.js';

function boot() {
  const host = document.getElementById('workspace-template-gallery');
  if (!host) return;

  mountWorkspaceTemplateGallery(host, {
    onClone: () => {
      // Payload already stored by cloneTemplateIntoWorkspace.
      // Send signed-out users through auth; signed-in users to Profile to materialize.
      const user = window.auth?.currentUser;
      if (user) {
        window.location.assign('/pages/profile.html?fromTemplate=1');
      } else {
        window.location.assign(
          `/pages/auth.html?redirect=${encodeURIComponent('/pages/profile.html?fromTemplate=1')}`
        );
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
