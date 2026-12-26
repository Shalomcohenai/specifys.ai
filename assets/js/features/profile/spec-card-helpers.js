/**
 * Spec 2.0 card helpers for Profile "My Specs".
 * Pure functions — safe for Node unit tests and browser import.
 */

/**
 * @param {object} data Firestore spec document (or workspace item)
 * @returns {boolean}
 */
export function isSpecV2Doc(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.isSpecV2 === true) return true;
  if (data.schemaVersion === '2.0' || data.schemaVersion === 2) return true;
  if (data.specV2 && typeof data.specV2 === 'object') return true;
  return false;
}

/**
 * @param {object} data
 * @returns {object|null}
 */
export function getSpecV2Payload(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.specV2 && typeof data.specV2 === 'object') return data.specV2;
  if (isSpecV2Doc(data) && data.overview && typeof data.overview === 'object') {
    return data;
  }
  return null;
}

/**
 * Plain-English one-liner for Spec 2.0 cards.
 * @param {object} data
 * @returns {string}
 */
export function getSpecV2Summary(data) {
  const specV2 = getSpecV2Payload(data) || {};
  const overview = specV2.overview && typeof specV2.overview === 'object' ? specV2.overview : {};
  const gtm = specV2.gtm && typeof specV2.gtm === 'object' ? specV2.gtm : {};
  const raw =
    overview.oneLiner ||
    gtm.oneLiner ||
    overview.ideaSummary ||
    data?.description ||
    specV2.title ||
    data?.title ||
    '';
  const text = String(raw).trim();
  if (!text) return 'Living Spec 2.0 ready for your AI coder.';
  return text.length > 140 ? `${text.slice(0, 137)}...` : text;
}

/**
 * @param {object} data
 * @returns {{ screens: number, integrations: number, tasks: number }}
 */
export function getSpecV2Counters(data) {
  const specV2 = getSpecV2Payload(data) || {};
  return {
    screens: Array.isArray(specV2.screens) ? specV2.screens.length : 0,
    integrations: Array.isArray(specV2.integrations) ? specV2.integrations.length : 0,
    tasks: Array.isArray(specV2.tasks) ? specV2.tasks.length : 0
  };
}

/**
 * @param {{ screens: number, integrations: number, tasks: number }} counters
 * @returns {string}
 */
export function formatSpecV2CounterLabel(counters) {
  const screens = Number(counters?.screens) || 0;
  const integrations = Number(counters?.integrations) || 0;
  const tasks = Number(counters?.tasks) || 0;
  return `${screens} Screen${screens === 1 ? '' : 's'} · ${integrations} Integration${
    integrations === 1 ? '' : 's'
  } · ${tasks} Build Task${tasks === 1 ? '' : 's'}`;
}

/**
 * Build a workspace list item for a Spec 2.0 Firestore doc.
 * @param {string} id
 * @param {object} data
 * @returns {object}
 */
export function buildSpecV2WorkspaceItem(id, data) {
  const summary = getSpecV2Summary(data);
  const counters = getSpecV2Counters(data);
  return {
    id,
    type: 'spec-v2',
    title: data.title || data.specV2?.title || data.specV2?.overview?.appName || 'Untitled Spec',
    description: summary,
    specV2: data.specV2 || null,
    schemaVersion: data.schemaVersion || '2.0',
    isSpecV2: true,
    counters,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    viewUrl: `/pages/spec-v2.html?id=${encodeURIComponent(id)}`,
    workspaceUrl: `/pages/workspace.html?id=${encodeURIComponent(id)}`
  };
}

/**
 * Spec 2.0 progress chips — teal/slate only (never yellow Documentation pills).
 * @param {object} item
 * @returns {Array<{ name: string, status: string }>}
 */
export function getSpecV2ProgressItems(item) {
  const counters = item?.counters || getSpecV2Counters(item);
  return [
    { name: 'Screens', status: counters.screens > 0 ? 'ready' : 'pending' },
    { name: 'Integrations', status: counters.integrations > 0 ? 'ready' : 'pending' },
    { name: 'Build Tasks', status: counters.tasks > 0 ? 'ready' : 'pending' }
  ];
}

/**
 * Legacy / research stage pills — Documentation uses neutral slate (never amber/yellow).
 * @returns {Array<{ name: string, status: string }>}
 */
export function getLegacyProgressItems() {
  return [
    { name: 'Analysis', status: 'ready' },
    { name: 'Research', status: 'ready' },
    { name: 'Documentation', status: 'ready' },
    { name: 'Diagrams', status: 'pending' }
  ];
}
