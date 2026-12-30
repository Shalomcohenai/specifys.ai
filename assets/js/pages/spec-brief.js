/**
 * Sprint 11 Track 3 — Client / Freelancer Brief (Print / Save as PDF).
 * Loads Spec 2.0 from ?preview=wizard, ?example=<id>, or ?id=<specId>.
 */

import { brandLockupHtml } from '../brand/brand-lockup.js?v=20261228a';
import { getSpecV2Example } from '../spec-v2/telemetry/spec-v2-examples-loader.js?v=20261228a';
import { adaptSpecV2Example } from '../spec-v2/ui/example-adapter.js?v=20261228a';
import { createSpecV2Api, resolveSpecV2BaseUrl } from '../spec-v2/ui/spec-v2-api.js?v=20261228a';
import { getAuthToken, ensureAuthSession } from '../spec-v2/ui/auth-session.js?v=20261228a';
import {
  resolveWizardPreviewForTab
} from '../workspace-v2/wizard-preview-workspace.js?v=20261230b';
import { trackJourneyStepAsync } from '../shared/journey/journey-telemetry.js?v=20261230a';

/**
 * @param {unknown} value
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @param {URLSearchParams|string|object|null|undefined} params
 */
export function readBriefBootOptions(params) {
  const get = (key) => {
    if (typeof params?.get === 'function') return params.get(key);
    if (typeof params === 'string') {
      return new URLSearchParams(params.startsWith('?') ? params.slice(1) : params).get(key);
    }
    return params?.[key] ?? null;
  };
  const preview = String(get('preview') || '').toLowerCase();
  const exampleId = String(get('example') || '').trim() || null;
  const specId = String(get('id') || get('specId') || '').trim() || null;
  return {
    wizardPreview: preview === 'wizard',
    exampleId: exampleId && exampleId !== '1' ? exampleId : null,
    specId
  };
}

/**
 * Normalize a Spec 2.0 document into brief-friendly sections.
 * @param {object|null|undefined} spec
 */
export function extractBriefSections(spec) {
  const doc = spec && typeof spec === 'object' ? spec : {};
  const brief = doc.brief || doc.overview || {};
  const title =
    String(doc.title || doc.name || brief.appName || 'Untitled Spec').trim() || 'Untitled Spec';
  const oneLiner =
    String(
      brief.valueProposition ||
        brief.coreValue ||
        brief.problem ||
        brief.vision ||
        doc.tagline ||
        ''
    ).trim() || 'Living product brief from Specifys.AI';

  const audience = String(brief.targetUsers || '').trim();
  const goals = Array.isArray(brief.coreGoals)
    ? brief.coreGoals.map((g) => String(g || '').trim()).filter(Boolean)
    : [];
  const successMetrics = Array.isArray(brief.successMetrics)
    ? brief.successMetrics.map((m) => String(m || '').trim()).filter(Boolean)
    : [];

  const requirements = (Array.isArray(doc.requirements) ? doc.requirements : []).map((req, i) => ({
    id: String(req?.id || `REQ-${String(i + 1).padStart(3, '0')}`),
    title: String(req?.title || req?.name || 'Requirement').trim(),
    description: String(req?.description || '').trim()
  }));

  const screens = (Array.isArray(doc.screens) ? doc.screens : []).map((scr, i) => ({
    id: String(scr?.id || `SCR-${String(i + 1).padStart(3, '0')}`),
    name: String(scr?.name || scr?.title || 'Screen').trim(),
    purpose: String(scr?.purpose || scr?.description || '').trim()
  }));

  const dataModelsRaw =
    (Array.isArray(doc.architecture?.dataModels) && doc.architecture.dataModels) ||
    (Array.isArray(doc.dataModels) && doc.dataModels) ||
    [];
  const dataModels = dataModelsRaw.map((model) => {
    if (typeof model === 'string') return { name: model, fields: [] };
    const name = String(model?.name || model?.id || 'Model').trim();
    const fields = Array.isArray(model?.fields)
      ? model.fields.map((f) => {
          if (typeof f === 'string') return f;
          return String(f?.name || f?.key || f?.id || '').trim();
        }).filter(Boolean)
      : [];
    return { name, fields };
  });

  const integrationsRaw = Array.isArray(doc.integrations)
    ? doc.integrations
    : Array.isArray(doc.architecture?.nodes)
      ? doc.architecture.nodes.filter((n) => /external|integration/i.test(String(n?.layer || n?.kind || '')))
      : [];
  const integrations = integrationsRaw.map((item) => {
    if (typeof item === 'string') return { name: item, purpose: '' };
    return {
      name: String(item?.name || item?.service || item?.label || item?.id || 'Integration').trim(),
      purpose: String(item?.purpose || item?.description || item?.role || item?.tech || '').trim()
    };
  });

  const tasks = (Array.isArray(doc.tasks) ? doc.tasks : []).map((task, i) => ({
    id: String(task?.id || `TASK-${String(i + 1).padStart(3, '0')}`),
    title: String(task?.title || task?.name || 'Task').trim(),
    status: String(task?.status || 'todo').trim()
  }));

  return {
    title,
    oneLiner,
    audience,
    goals,
    successMetrics,
    requirements,
    screens,
    dataModels,
    integrations,
    tasks,
    specId: String(doc.id || '').trim() || null
  };
}

/**
 * @param {ReturnType<typeof extractBriefSections>} sections
 */
export function renderBriefDocumentHtml(sections) {
  const listOrDash = (items, mapFn) => {
    if (!items?.length) return '<p class="brief-empty">—</p>';
    return `<ul class="brief-list">${items.map(mapFn).join('')}</ul>`;
  };

  const goalsHtml = listOrDash(sections.goals, (g) => `<li>${escapeHtml(g)}</li>`);
  const metricsHtml = listOrDash(sections.successMetrics, (m) => `<li>${escapeHtml(m)}</li>`);
  const reqHtml = listOrDash(
    sections.requirements,
    (r) =>
      `<li><span class="brief-id">${escapeHtml(r.id)}</span> <strong>${escapeHtml(r.title)}</strong>${
        r.description ? ` — ${escapeHtml(r.description)}` : ''
      }</li>`
  );
  const screensHtml = listOrDash(
    sections.screens,
    (s) =>
      `<li><span class="brief-id">${escapeHtml(s.id)}</span> <strong>${escapeHtml(s.name)}</strong>${
        s.purpose ? ` — ${escapeHtml(s.purpose)}` : ''
      }</li>`
  );
  const modelsHtml = listOrDash(
    sections.dataModels,
    (m) =>
      `<li><strong>${escapeHtml(m.name)}</strong>${
        m.fields.length ? ` <span class="brief-muted">(${escapeHtml(m.fields.join(', '))})</span>` : ''
      }</li>`
  );
  const integrationsHtml = listOrDash(
    sections.integrations,
    (i) =>
      `<li><strong>${escapeHtml(i.name)}</strong>${
        i.purpose ? ` — ${escapeHtml(i.purpose)}` : ''
      }</li>`
  );
  const planHtml = listOrDash(
    sections.tasks,
    (t) =>
      `<li><span class="brief-id">${escapeHtml(t.id)}</span> <strong>${escapeHtml(t.title)}</strong> <span class="brief-status">${escapeHtml(t.status)}</span></li>`
  );

  return `
    <article class="brief-doc" data-testid="brief-document">
      <header class="brief-doc__hero">
        <p class="brief-kicker">Client / Freelancer Brief</p>
        <h1 class="brief-doc__title" data-testid="brief-app-name">${escapeHtml(sections.title)}</h1>
        <p class="brief-doc__oneliner" data-testid="brief-one-liner">${escapeHtml(sections.oneLiner)}</p>
      </header>

      <section class="brief-section" data-testid="brief-audience-goals">
        <h2>Target Audience &amp; Goals</h2>
        <p class="brief-lead"><strong>Audience:</strong> ${escapeHtml(sections.audience || '—')}</p>
        <h3>Goals</h3>
        ${goalsHtml}
        <h3>Success metrics</h3>
        ${metricsHtml}
      </section>

      <section class="brief-section" data-testid="brief-requirements">
        <h2>Key Requirements</h2>
        ${reqHtml}
      </section>

      <section class="brief-section" data-testid="brief-screens">
        <h2>Screens List</h2>
        ${screensHtml}
      </section>

      <section class="brief-section" data-testid="brief-data-integrations">
        <h2>Data Models &amp; Integrations</h2>
        <h3>Data models</h3>
        ${modelsHtml}
        <h3>Integrations</h3>
        ${integrationsHtml}
      </section>

      <section class="brief-section" data-testid="brief-mvp-plan">
        <h2>MVP Build Plan</h2>
        ${planHtml}
      </section>

      <footer class="brief-doc__footer">
        <p>Prepared with Specifys.AI — living specs for founders, freelancers, and agencies.</p>
      </footer>
    </article>`;
}

/**
 * @param {HTMLElement} root
 * @param {object} [options]
 */
export function createSpecBriefApp(root, options = {}) {
  if (!root) throw new Error('Brief root required');

  const boot =
    options.boot ||
    readBriefBootOptions(options.params || new URLSearchParams(globalThis.location?.search || ''));
  const baseUrl = resolveSpecV2BaseUrl(options.baseUrl);
  const storage =
    options.sessionStorage ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  const localStore =
    options.localStorage ||
    (typeof localStorage !== 'undefined' ? localStorage : null);
  const getToken = options.getAuthToken || getAuthToken;
  const printImpl =
    options.printImpl ||
    (() => {
      if (typeof globalThis.print === 'function') globalThis.print();
    });

  let sections = null;
  let errorMsg = '';
  let loading = true;

  function shellHtml(body) {
    return `
      <header class="brief-chrome no-print" data-testid="brief-header">
        <div class="brief-chrome__inner">
          ${brandLockupHtml({ className: 'brief-brand', testId: 'brief-brand', href: '/' })}
          <div class="brief-chrome__actions">
            <button type="button" class="brief-print-btn" data-action="print" data-testid="brief-print-btn">
              Print / Save as PDF
            </button>
          </div>
        </div>
      </header>
      <main class="brief-main" id="brief-main" data-testid="brief-main">
        ${body}
      </main>`;
  }

  function paint() {
    if (loading) {
      root.innerHTML = shellHtml(`<p class="brief-boot" data-testid="brief-loading">Preparing your brief…</p>`);
      return;
    }
    if (errorMsg) {
      root.innerHTML = shellHtml(
        `<div class="brief-error" role="alert" data-testid="brief-error"><p>${escapeHtml(errorMsg)}</p></div>`
      );
      return;
    }
    root.innerHTML = shellHtml(renderBriefDocumentHtml(sections));
  }

  function loadWizardPreview() {
    // sessionStorage first (same tab / refresh). If Brief was opened via
    // target=_blank noopener, consume the short-lived localStorage handoff
    // and copy it into this tab's sessionStorage so refresh still works.
    return resolveWizardPreviewForTab(storage, localStore);
  }

  async function resolveSpec() {
    if (boot.wizardPreview) {
      const preview = loadWizardPreview();
      if (preview) return { spec: preview, source: 'wizard-preview' };
      throw new Error(
        'No wizard preview found. Generate a Spec from the 60-Second Idea Wizard first, then open the brief again.'
      );
    }

    if (boot.exampleId) {
      const example = getSpecV2Example(boot.exampleId);
      if (!example) throw new Error(`Example “${boot.exampleId}” was not found.`);
      const adapted = adaptSpecV2Example(example);
      return {
        spec: {
          ...adapted,
          // Adapter may omit integrations — keep catalog integrations for the brief.
          integrations: Array.isArray(adapted.integrations)
            ? adapted.integrations
            : Array.isArray(example.integrations)
              ? example.integrations
              : []
        },
        source: 'example'
      };
    }

    if (boot.specId) {
      const api =
        options.api ||
        createSpecV2Api({
          baseUrl,
          getAuthToken: getToken,
          forceDemo: Boolean(options.forceDemo)
        });
      await ensureAuthSession().catch(() => null);
      const result = await api.getSpec(boot.specId);
      return { spec: result.spec, source: result.source || 'api' };
    }

    // Default demo for empty query — LoyalCart is a strong client-brief example.
    const fallback = getSpecV2Example('loyalcart') || getSpecV2Example('saas-crm');
    if (!fallback) throw new Error('No Spec available for this brief.');
    return { spec: adaptSpecV2Example(fallback), source: 'example' };
  }

  async function bootApp() {
    paint();
    try {
      const { spec, source } = await resolveSpec();
      sections = extractBriefSections(spec);
      loading = false;
      errorMsg = '';
      paint();
      trackJourneyStepAsync('brief_opened', {
        baseUrl,
        dedupeKey: String(sections.specId || boot.specId || boot.exampleId || 'brief'),
        meta: {
          source,
          wizardPreview: Boolean(boot.wizardPreview),
          exampleId: boot.exampleId || undefined,
          surface: 'spec-brief'
        },
        getAuthToken: getToken
      });
    } catch (err) {
      loading = false;
      errorMsg = err?.message || 'Could not load this brief.';
      paint();
    }

    root.addEventListener('click', (event) => {
      const btn = event.target?.closest?.('[data-action="print"]');
      if (!btn || !root.contains(btn)) return;
      event.preventDefault();
      printImpl();
    });

    return { sections, boot };
  }

  return { boot: bootApp, paint, getSections: () => sections, getBoot: () => boot };
}

/**
 * Auto-mount on #spec-brief-root.
 */
export async function autoMountSpecBrief() {
  const root = globalThis.document?.getElementById?.('spec-brief-root');
  if (!root) return null;
  const app = createSpecBriefApp(root);
  await app.boot();
  return app;
}
