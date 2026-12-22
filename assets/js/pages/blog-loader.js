// Blog Loader - Loads blog posts from Firebase API
(function() {
  'use strict';

  const API_BASE_URL = typeof window.getApiBaseUrl === "function"
    ? window.getApiBaseUrl()
    : (window.getApiBaseUrl ? window.getApiBaseUrl() : (window.API_BASE_URL || window.BACKEND_URL || ''));

  async function loadBlogPosts() {
    const container = document.getElementById('blog-posts-container');
    if (!container) {
      return;
    }

    try {
      // Fetch published posts from public API (no auth required)
      const data = await window.api.get('/api/blog/public/posts?limit=50').catch((error) => {
        // Don't show error to user, just log it - legacy posts are already displayed
        return null;
      });
      
      if (!data) return;
      const posts = (data.posts || []).filter((post) => {
        const title = String(post.title || '').trim().toLowerCase();
        const slug = String(post.slug || '').trim().toLowerCase();
        // Drop Firebase dev/test posts (e.g. check2)
        if (title === 'check2' || slug === 'check2') return false;
        if (/^check\d*$/i.test(title) || /^check\d*$/i.test(slug)) return false;
        return true;
      });

      if (posts.length === 0) {
        // No new posts from Firebase, but legacy posts are already displayed
        container.style.display = 'none';
        return;
      }

      // Render new Firebase posts
      const html = posts.map(post => {
        const date = post.date ? new Date(post.date + 'T00:00:00').toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        }) : 'No date';

        const description = resolvePostSummary(post);
        const url = post.url || `/${post.date.split('-')[0]}/${post.date.split('-')[1]}/${post.date.split('-')[2]}/${post.slug}/`;

        return `
          <div class="article-preview">
            <h2 class="article-title">
              <a href="${url}">${escapeHTML(post.title || 'Untitled')}</a>
            </h2>
            <div class="article-date">
              ${date}
            </div>
            ${description ? `
              <div class="article-intro">
                ${escapeHTML(description.substring(0, 150))}${description.length > 150 ? '...' : ''}
              </div>
            ` : ''}
            <a href="${url}" class="read-more-btn" onclick="if(typeof trackButtonClick === 'function') trackButtonClick('Read Article', 'Blog', 'article_preview', {'article_title': '${escapeHTML(post.title || 'Untitled')}'}); return true;">Read More</a>
          </div>
        `;
      }).join('');

      // Append new posts to container (don't replace, just add)
      container.innerHTML = html;

    } catch (error) {
      container.innerHTML = `
        <div class="loading-placeholder" style="text-align: center; padding: 40px;">
          <p style="color: #dc3545;">Error loading blog posts. Please try again later.</p>
        </div>
      `;
    }
  }

  function escapeHTML(str) {
    if (typeof str !== 'string') return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function stripHtml(value) {
    return String(value || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function resolvePostSummary(post) {
    const candidates = [
      post.description,
      post.excerpt,
      post.summary,
      stripHtml(post.content || post.body || '')
    ];
    for (const raw of candidates) {
      const text = stripHtml(raw);
      if (!text) continue;
      const normalized = text.replace(/^#+\s*/, '').trim();
      if (!normalized) continue;
      if (/^introduction\.?$/i.test(normalized)) continue;
      if (/^introduction\b/i.test(normalized)) {
        const rest = normalized.replace(/^introduction[:.\s-]*/i, '').trim();
        if (rest.length >= 40) return rest;
        continue;
      }
      return normalized;
    }
    return '';
  }

  // Load posts when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadBlogPosts);
  } else {
    loadBlogPosts();
  }
})();

