/**
 * Agent Pack modal / controller helper.
 * 1-click Download ZIP + 1-click Copy per pack file + per-task prompt copy.
 *
 * Works as ESM or via window.AgentPackModal when loaded as a classic script.
 */
import * as AgentPackExporter from './agent-pack-exporter.js';

const STYLE_ID = 'agent-pack-modal-styles';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .agent-pack-overlay {
      position: fixed; inset: 0; z-index: 10050;
      background: rgba(20, 16, 12, 0.45);
      display: flex; align-items: center; justify-content: center;
      padding: 1rem;
    }
    .agent-pack-overlay[hidden] { display: none; }
    .agent-pack-dialog {
      width: min(640px, 100%);
      max-height: min(88vh, 900px);
      overflow: auto;
      background: #fffaf6;
      color: #2a2118;
      border: 1px solid #e6d5c4;
      border-radius: 14px;
      box-shadow: 0 18px 48px rgba(42, 33, 24, 0.18);
      font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    }
    .agent-pack-header, .agent-pack-footer {
      display: flex; align-items: center; justify-content: space-between;
      gap: 0.75rem; padding: 1rem 1.25rem;
      border-bottom: 1px solid #efdfd0;
    }
    .agent-pack-footer { border-bottom: 0; border-top: 1px solid #efdfd0; }
    .agent-pack-header h2 {
      margin: 0; font-size: 1.2rem; font-weight: 700; letter-spacing: -0.02em;
    }
    .agent-pack-close, .agent-pack-btn {
      appearance: none; border: 1px solid #d9c3ae; background: #fff;
      color: #2a2118; border-radius: 8px; padding: 0.45rem 0.8rem;
      font: inherit; font-size: 0.92rem; cursor: pointer;
    }
    .agent-pack-btn-primary {
      background: #e8590c; border-color: #e8590c; color: #fff;
    }
    .agent-pack-btn:hover, .agent-pack-close:hover { background: #f7ebe1; }
    .agent-pack-btn-primary:hover { background: #d94801; }
    .agent-pack-body { padding: 1rem 1.25rem 1.25rem; }
    .agent-pack-intro { margin: 0 0 1rem; color: #5c4c3c; line-height: 1.5; }
    .agent-pack-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; }
    .agent-pack-item, .agent-pack-task {
      display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
      padding: 0.7rem 0.85rem; background: #fff; border: 1px solid #efdfd0; border-radius: 10px;
    }
    .agent-pack-item-meta strong { display: block; font-size: 0.95rem; }
    .agent-pack-item-meta span, .agent-pack-task span {
      display: block; font-size: 0.8rem; color: #7a6552; margin-top: 0.15rem;
    }
    .agent-pack-section-title {
      margin: 1.25rem 0 0.55rem; font-size: 0.85rem; text-transform: uppercase;
      letter-spacing: 0.04em; color: #7a6552;
    }
    .agent-pack-status {
      min-height: 1.25rem; margin: 0.75rem 0 0; font-size: 0.88rem; color: #2f6f3e;
    }
    .agent-pack-status[data-tone="error"] { color: #a33b1f; }
  `;
  document.head.appendChild(style);
}

async function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document === 'undefined') {
    throw new Error('Clipboard unavailable');
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizeFilename(title) {
  return String(title || 'spec')
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase() || 'spec';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Create a modal controller bound to a spec getter.
 * @param {object} options
 * @param {() => object} options.getSpec
 * @param {ParentNode} [options.mount]
 * @returns {{ open: Function, close: Function, destroy: Function, el: HTMLElement }}
 */
export function createAgentPackModal(options = {}) {
  if (typeof document === 'undefined') {
    throw new Error('createAgentPackModal requires a DOM');
  }
  ensureStyles();

  const getSpec = typeof options.getSpec === 'function' ? options.getSpec : () => options.spec || {};
  const mount = options.mount || document.body;

  const overlay = document.createElement('div');
  overlay.className = 'agent-pack-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Export agent pack');
  overlay.innerHTML = `
    <div class="agent-pack-dialog">
      <div class="agent-pack-header">
        <h2>Agent pack</h2>
        <button type="button" class="agent-pack-close" data-action="close" aria-label="Close">Close</button>
      </div>
      <div class="agent-pack-body">
        <p class="agent-pack-intro">Download a coding-agent bundle (AGENTS.md, CLAUDE.md, PRD.md, tasks.md) or copy any file / task prompt in one click.</p>
        <ul class="agent-pack-list" data-file-list></ul>
        <h3 class="agent-pack-section-title">Task prompts</h3>
        <ul class="agent-pack-list" data-task-list></ul>
        <p class="agent-pack-status" data-status aria-live="polite"></p>
      </div>
      <div class="agent-pack-footer">
        <span data-token-meta></span>
        <button type="button" class="agent-pack-btn agent-pack-btn-primary" data-action="download">Download ZIP</button>
      </div>
    </div>
  `;
  mount.appendChild(overlay);

  const fileList = overlay.querySelector('[data-file-list]');
  const taskList = overlay.querySelector('[data-task-list]');
  const statusEl = overlay.querySelector('[data-status]');
  const tokenMeta = overlay.querySelector('[data-token-meta]');

  function setStatus(message, tone = 'ok') {
    statusEl.textContent = message || '';
    statusEl.dataset.tone = tone;
  }

  function render() {
    const spec = getSpec() || {};
    const pack = AgentPackExporter.exportAgentPack(spec);
    fileList.innerHTML = '';
    taskList.innerHTML = '';

    for (const name of AgentPackExporter.AGENT_PACK_FILES) {
      const li = document.createElement('li');
      li.className = 'agent-pack-item';
      li.innerHTML = `
        <div class="agent-pack-item-meta">
          <strong>${name}</strong>
          <span>${AgentPackExporter.estimateTokens(pack.files[name])} tokens</span>
        </div>
        <button type="button" class="agent-pack-btn" data-copy-file="${name}">Copy</button>
      `;
      fileList.appendChild(li);
    }

    for (const task of pack.tasks) {
      const li = document.createElement('li');
      li.className = 'agent-pack-task';
      const reqLabel = (task.requirementIds || []).map(escapeHtml).join(', ') || 'No linked REQ';
      li.innerHTML = `
        <div class="agent-pack-item-meta">
          <strong>${escapeHtml(task.id)} — ${escapeHtml(task.title)}</strong>
          <span>${reqLabel}</span>
        </div>
        <button type="button" class="agent-pack-btn" data-copy-task="${escapeHtml(task.id)}">Copy prompt</button>
      `;
      taskList.appendChild(li);
    }

    tokenMeta.textContent = `AGENTS.md ${pack.agentsTokens}/${AgentPackExporter.AGENTS_MD_TOKEN_BUDGET} tokens`;
    overlay._pack = pack;
  }

  async function onClick(event) {
    const target = event.target.closest('button');
    if (!target) {
      if (event.target === overlay) close();
      return;
    }
    const action = target.getAttribute('data-action');
    if (action === 'close') {
      close();
      return;
    }
    if (action === 'download') {
      try {
        const pack = overlay._pack || AgentPackExporter.exportAgentPack(getSpec() || {});
        const blob =
          pack.zipBlob instanceof Blob
            ? pack.zipBlob
            : new Blob([pack.zipBytes], { type: 'application/zip' });
        downloadBlob(blob, `${sanitizeFilename(pack.title)}_agent_pack.zip`);
        setStatus('ZIP downloaded');
      } catch (err) {
        setStatus(err.message || 'Download failed', 'error');
      }
      return;
    }
    const fileName = target.getAttribute('data-copy-file');
    if (fileName) {
      try {
        const pack = overlay._pack || AgentPackExporter.exportAgentPack(getSpec() || {});
        await copyText(pack.files[fileName] || '');
        setStatus(`Copied ${fileName}`);
      } catch (err) {
        setStatus(err.message || 'Copy failed', 'error');
      }
      return;
    }
    const taskId = target.getAttribute('data-copy-task');
    if (taskId) {
      try {
        const prompt = AgentPackExporter.buildTaskPrompt(getSpec() || {}, taskId);
        await copyText(prompt);
        setStatus(`Copied prompt for ${taskId}`);
      } catch (err) {
        setStatus(err.message || 'Copy failed', 'error');
      }
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && !overlay.hidden) close();
  }

  function open() {
    render();
    setStatus('');
    overlay.hidden = false;
  }

  function close() {
    overlay.hidden = true;
  }

  function destroy() {
    overlay.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKeydown);
    overlay.remove();
  }

  overlay.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);

  return { open, close, destroy, el: overlay, render };
}

/**
 * One-shot helpers for pages that do not need a persistent modal instance.
 */
export async function downloadAgentPackZip(spec) {
  const pack = AgentPackExporter.exportAgentPack(spec);
  const blob =
    pack.zipBlob instanceof Blob
      ? pack.zipBlob
      : new Blob([pack.zipBytes], { type: 'application/zip' });
  downloadBlob(blob, `${sanitizeFilename(pack.title)}_agent_pack.zip`);
  return pack;
}

export async function copyAgentPackFile(spec, fileName) {
  const files = AgentPackExporter.buildFileMap(spec);
  if (!files[fileName]) throw new Error(`Unknown pack file: ${fileName}`);
  await copyText(files[fileName]);
  return files[fileName];
}

export async function copyTaskPrompt(spec, task) {
  const prompt = AgentPackExporter.buildTaskPrompt(spec, task);
  await copyText(prompt);
  return prompt;
}

export { AgentPackExporter };

const api = {
  createAgentPackModal,
  downloadAgentPackZip,
  copyAgentPackFile,
  copyTaskPrompt,
  AgentPackExporter
};

if (typeof window !== 'undefined') {
  window.AgentPackModal = api;
}

export default api;
