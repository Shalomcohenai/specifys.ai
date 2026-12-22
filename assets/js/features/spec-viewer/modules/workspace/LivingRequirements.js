/**
 * Living Requirements — parse legacy/enriched overview into REQ-001… and CRUD helpers.
 * Non-destructive: parsing alone never mutates the original spec content.
 */

export const REQUIREMENT_STATUSES = Object.freeze(['Draft', 'Approved', 'In Progress', 'Done']);
export const REQUIREMENT_PRIORITIES = Object.freeze(['Low', 'Medium', 'High', 'Critical']);

const REQ_ID_RE = /^REQ-(\d+)$/i;

/**
 * @param {unknown} overview
 * @returns {object|null}
 */
export function parseOverviewObject(overview) {
  if (overview == null) return null;
  if (typeof overview === 'object' && !Array.isArray(overview)) {
    return overview.data && typeof overview.data === 'object' ? overview.data : overview;
  }
  if (typeof overview !== 'string') return null;
  const trimmed = overview.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    }
  } catch {
    /* plain text */
  }
  return null;
}

/**
 * @param {number} index 1-based
 * @returns {string}
 */
export function formatRequirementId(index) {
  return `REQ-${String(index).padStart(3, '0')}`;
}

/**
 * @param {Array<{id?: string}>} requirements
 * @returns {string}
 */
export function nextRequirementId(requirements = []) {
  let max = 0;
  for (const req of requirements) {
    const match = REQ_ID_RE.exec(String(req?.id || ''));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return formatRequirementId(max + 1);
}

/**
 * @param {Partial<object>} partial
 * @param {string} id
 * @returns {object}
 */
export function normalizeRequirement(partial = {}, id = 'REQ-001') {
  const status = REQUIREMENT_STATUSES.includes(partial.status) ? partial.status : 'Draft';
  const priority = REQUIREMENT_PRIORITIES.includes(partial.priority) ? partial.priority : 'Medium';
  const acceptanceCriteria = Array.isArray(partial.acceptanceCriteria)
    ? partial.acceptanceCriteria.map((c) => String(c).trim()).filter(Boolean)
    : [];
  return {
    id,
    title: String(partial.title || 'Untitled requirement').trim() || 'Untitled requirement',
    description: String(partial.description || '').trim(),
    status,
    priority,
    acceptanceCriteria,
    source: partial.source || 'manual',
    sourceRef: partial.sourceRef || null
  };
}

/**
 * Prefer structured arrays on the spec; otherwise derive from overview epics/features/text.
 * Existing structured requirements are returned as-is (normalized).
 *
 * @param {object} spec
 * @returns {{ requirements: object[], derived: boolean }}
 */
export function parseLivingRequirements(spec = {}) {
  if (Array.isArray(spec.requirements) && spec.requirements.length > 0) {
    return {
      requirements: spec.requirements.map((r, i) =>
        normalizeRequirement(r, r?.id || formatRequirementId(i + 1))
      ),
      derived: false
    };
  }

  const overview = parseOverviewObject(spec.overview);
  if (!overview) {
    const textReqs = parsePlainTextRequirements(
      typeof spec.overview === 'string' ? spec.overview : ''
    );
    return { requirements: textReqs, derived: textReqs.length > 0 };
  }

  const fromEpics = requirementsFromEpics(overview.epics);
  if (fromEpics.length > 0) {
    return { requirements: fromEpics, derived: true };
  }

  const fromFeatures = requirementsFromFeatures(overview.coreFeaturesOverview);
  if (fromFeatures.length > 0) {
    return { requirements: fromFeatures, derived: true };
  }

  if (overview.problemStatement || overview.ideaSummary || overview.valueProposition) {
    const seed = [];
    if (overview.problemStatement) {
      seed.push(
        normalizeRequirement(
          {
            title: 'Problem statement',
            description: String(overview.problemStatement),
            status: 'Draft',
            priority: 'High',
            source: 'legacy-text',
            sourceRef: 'problemStatement'
          },
          formatRequirementId(1)
        )
      );
    }
    if (overview.valueProposition) {
      seed.push(
        normalizeRequirement(
          {
            title: 'Value proposition',
            description: String(overview.valueProposition),
            status: 'Draft',
            priority: 'Medium',
            source: 'legacy-text',
            sourceRef: 'valueProposition'
          },
          formatRequirementId(seed.length + 1)
        )
      );
    }
    return { requirements: seed, derived: seed.length > 0 };
  }

  return { requirements: [], derived: false };
}

/**
 * @param {unknown} epics
 * @returns {object[]}
 */
export function requirementsFromEpics(epics) {
  if (!Array.isArray(epics)) return [];
  const out = [];
  for (const epic of epics) {
    const stories = Array.isArray(epic?.stories) ? epic.stories : [];
    if (stories.length === 0 && (epic?.name || epic?.title)) {
      out.push(
        normalizeRequirement(
          {
            title: epic.name || epic.title,
            description: epic.description || '',
            acceptanceCriteria: Array.isArray(epic.acceptanceCriteria) ? epic.acceptanceCriteria : [],
            status: 'Draft',
            priority: 'Medium',
            source: 'epic',
            sourceRef: epic.name || epic.title
          },
          formatRequirementId(out.length + 1)
        )
      );
      continue;
    }
    for (const story of stories) {
      out.push(
        normalizeRequirement(
          {
            title: story.title || story.name || 'Story',
            description: story.description || '',
            acceptanceCriteria: Array.isArray(story.acceptanceCriteria)
              ? story.acceptanceCriteria
              : [],
            status: 'Draft',
            priority: 'Medium',
            source: 'epic',
            sourceRef: epic.name || epic.title || null
          },
          formatRequirementId(out.length + 1)
        )
      );
    }
  }
  return out;
}

/**
 * @param {unknown} features
 * @returns {object[]}
 */
export function requirementsFromFeatures(features) {
  if (!Array.isArray(features)) return [];
  return features
    .map((feature, i) => {
      if (typeof feature === 'string') {
        const [titlePart, ...rest] = feature.split(':');
        return normalizeRequirement(
          {
            title: (titlePart || feature).trim(),
            description: rest.join(':').trim() || feature.trim(),
            source: 'feature',
            sourceRef: `coreFeaturesOverview[${i}]`
          },
          formatRequirementId(i + 1)
        );
      }
      if (feature && typeof feature === 'object') {
        return normalizeRequirement(
          {
            title: feature.title || feature.name || `Feature ${i + 1}`,
            description: feature.description || '',
            acceptanceCriteria: feature.acceptanceCriteria || [],
            source: 'feature',
            sourceRef: `coreFeaturesOverview[${i}]`
          },
          formatRequirementId(i + 1)
        );
      }
      return null;
    })
    .filter(Boolean);
}

/**
 * Best-effort parse of plain-text overview into requirements (bullets / numbered).
 * @param {string} text
 * @returns {object[]}
 */
export function parsePlainTextRequirements(text) {
  if (!text || typeof text !== 'string') return [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const bulletLines = lines.filter((l) => /^([-*=•]|\d+[.)])\s+/.test(l));
  const source = bulletLines.length >= 2 ? bulletLines : [];
  if (source.length === 0) return [];
  return source.map((line, i) => {
    const cleaned = line.replace(/^([-*=•]|\d+[.)])\s+/, '').trim();
    return normalizeRequirement(
      {
        title: cleaned.slice(0, 80),
        description: cleaned,
        source: 'legacy-text',
        sourceRef: `line:${i + 1}`
      },
      formatRequirementId(i + 1)
    );
  });
}

/**
 * @param {object[]} requirements
 * @param {object} partial
 * @returns {object[]}
 */
export function addRequirement(requirements, partial = {}) {
  const list = Array.isArray(requirements) ? [...requirements] : [];
  const id = nextRequirementId(list);
  list.push(normalizeRequirement(partial, id));
  return list;
}

/**
 * @param {object[]} requirements
 * @param {string} id
 * @param {object} patch
 * @returns {object[]}
 */
export function updateRequirement(requirements, id, patch = {}) {
  return (requirements || []).map((req) => {
    if (req.id !== id) return req;
    return normalizeRequirement({ ...req, ...patch, id: req.id }, req.id);
  });
}

/**
 * @param {object[]} requirements
 * @param {string} id
 * @returns {object[]}
 */
export function removeRequirement(requirements, id) {
  return (requirements || []).filter((req) => req.id !== id);
}

/**
 * First meaningful edit upgrades the workspace without discarding original content.
 * @param {object} workspace
 * @param {object} spec
 * @returns {object}
 */
export function upgradeWorkspaceOnFirstEdit(workspace, spec = {}) {
  if (workspace?.upgradedAt) return workspace;
  return {
    ...workspace,
    upgradedAt: new Date().toISOString(),
    legacySnapshot: workspace?.legacySnapshot || {
      overview: spec.overview ?? null,
      technical: spec.technical ?? null,
      market: spec.market ?? null,
      design: spec.design ?? null,
      architecture: spec.architecture ?? null,
      prompts: spec.prompts ?? null,
      title: spec.title ?? null
    }
  };
}
