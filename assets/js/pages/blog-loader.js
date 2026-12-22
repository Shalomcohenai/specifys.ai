// Blog Loader - Loads blog posts from Firebase API
(function() {
  'use strict';

  const API_BASE_URL = typeof window.getApiBaseUrl === "function"
    ? window.getApiBaseUrl()
    : (window.getApiBaseUrl ? window.getApiBaseUrl() : (window.API_BASE_URL || window.BACKEND_URL || ''));

  function normalizeToken(value) {
    return String(value || '').trim().toLowerCase();
  }

  function isCheck2TestPost(post) {
    const title = normalizeToken(post && post.title);
    const slug = normalizeToken(post && post.slug);
    const description = String((post && post.description) || '').trim();
    const titleLooksLikeTest = title === 'check2' || title.indexOf('check2') !== -1;
    const slugLooksLikeTest = slug === 'check2' || slug.indexOf('check2') !== -1;
    if (titleLooksLikeTest || slugLooksLikeTest) {
      return true;
    }
    // Keep empty-description posts unless they match the check2 test post.
    if (!description && (title === 'check2' || slug === 'check2')) {
      return true;
    }
    return false;
  }

  function stripHtml(value) {
    return String(value || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[#*_`>~-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function firstMeaningfulParagraph(content) {
    const raw = String(content || '').replace(/\r\n/g, '\n');
    const blocks = raw.split(/\n\s*\n/);
    for (let i = 0; i < blocks.length; i++) {
      let block = blocks[i].trim();
      if (!block) continue;
      block = block.replace(/^#{1,6}\s+/, '');
      const text = stripHtml(block);
      if (!text) continue;
      if (/^introduction\.?$/i.test(text)) continue;
      if (text.length < 24) continue;
      return text;
    }
    const fallback = stripHtml(raw).replace(/^introduction\.?\s*/i, '').trim();
    return fallback;
  }

  function resolveExcerpt(post) {
    const description = String((post && post.description) || '').trim();
    if (description && description.toLowerCase() !== 'introduction') {
      return description;
    }
    return firstMeaningfulParagraph(post && post.content) || description;
  }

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
      const posts = (data.posts || []).filter(function(post) {
        return !isCheck2TestPost(post);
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
        
        const description = resolveExcerpt(post);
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

  // Load posts when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadBlogPosts);
  } else {
    loadBlogPosts();
  }
})();
