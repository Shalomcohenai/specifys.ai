/**
 * Copy-to-clipboard helpers for IDE × Remote MCP landing pages.
 */
(function () {
  'use strict';

  function getSourceText(button) {
    var targetId = button.getAttribute('data-copy-target');
    if (targetId) {
      var el = document.getElementById(targetId);
      if (el) return (el.textContent || '').trim();
    }
    var block = button.closest('.ide-code-block');
    if (!block) return '';
    var code = block.querySelector('code');
    return code ? (code.textContent || '').trim() : '';
  }

  async function copyText(text) {
    if (!text) return false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function markCopied(button) {
    var original = button.getAttribute('data-label') || button.textContent || 'Copy';
    button.setAttribute('data-label', original);
    button.setAttribute('data-copied', 'true');
    button.textContent = 'Copied';
    window.setTimeout(function () {
      button.removeAttribute('data-copied');
      button.textContent = button.getAttribute('data-label') || 'Copy';
    }, 1600);
  }

  document.addEventListener('click', function (event) {
    var button = event.target.closest('.ide-copy-btn');
    if (!button) return;
    event.preventDefault();
    var text = getSourceText(button);
    copyText(text).then(function (ok) {
      if (ok) markCopied(button);
    }).catch(function () { /* ignore */ });
  });
})();
