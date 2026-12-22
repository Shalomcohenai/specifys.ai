/**
 * Change Impact Preview + Refine Section API client.
 * Graceful fallback when endpoints return 404 / unavailable (before backend PR merges).
 *
 * ## API contracts
 *
 * ### POST /api/specs/:id/impact-preview
 * Request:
 * {
 *   "targetType": "requirement" | "section",
 *   "targetId": "REQ-001" | "overview" | "architecture" | ...,
 *   "proposedChange": {
 *     "title"?: string,
 *     "description"?: string,
 *     "acceptanceCriteria"?: string[],
 *     "content"?: string,
 *     "instruction"?: string
 *   },
 *   "context"?: {
 *     "requirements"?: object[],
 *     "sectionKey"?: string
 *   }
 * }
 * Success (200):
 * {
 *   "ok": true,
 *   "preview": {
 *     "summary": string,
 *     "impacts": [
 *       {
 *         "artifact": "requirement" | "task" | "architecture" | "overview" | "technical" | "design" | "prompts",
 *         "id"?: string,
 *         "changeType": "modify" | "add" | "remove" | "risk",
 *         "detail": string
 *       }
 *     ],
 *     "riskLevel": "low" | "medium" | "high",
 *     "suggestedFollowUps"?: string[]
 *   }
 * }
 *
 * ### POST /api/specs/:id/refine-section
 * Request:
 * {
 *   "targetType": "requirement" | "section",
 *   "targetId": string,
 *   "instruction": string,
 *   "current": {
 *     "title"?: string,
 *     "description"?: string,
 *     "acceptanceCriteria"?: string[],
 *     "content"?: string,
 *     "status"?: string,
 *     "priority"?: string
 *   },
 *   "applyMode"?: "preview" | "apply"
 * }
 * Success (200):
 * {
 *   "ok": true,
 *   "refined": {
 *     "title"?: string,
 *     "description"?: string,
 *     "acceptanceCriteria"?: string[],
 *     "content"?: string,
 *     "status"?: string,
 *     "priority"?: string
 *   },
 *   "impactPreview"?: { ...same shape as impact-preview.preview },
 *   "applied": boolean
 * }
 */

export const IMPACT_PREVIEW_PATH = (specId) =>
  `/api/specs/${encodeURIComponent(specId)}/impact-preview`;
export const REFINE_SECTION_PATH = (specId) =>
  `/api/specs/${encodeURIComponent(specId)}/refine-section`;

/**
 * @param {object} body
 * @returns {object}
 */
export function buildImpactPreviewRequest(body = {}) {
  return {
    targetType: body.targetType === 'section' ? 'section' : 'requirement',
    targetId: String(body.targetId || ''),
    proposedChange: {
      title: body.proposedChange?.title,
      description: body.proposedChange?.description,
      acceptanceCriteria: body.proposedChange?.acceptanceCriteria,
      content: body.proposedChange?.content,
      instruction: body.proposedChange?.instruction
    },
    context: body.context || undefined
  };
}

/**
 * @param {object} body
 * @returns {object}
 */
export function buildRefineSectionRequest(body = {}) {
  return {
    targetType: body.targetType === 'section' ? 'section' : 'requirement',
    targetId: String(body.targetId || ''),
    instruction: String(body.instruction || '').trim(),
    current: {
      title: body.current?.title,
      description: body.current?.description,
      acceptanceCriteria: body.current?.acceptanceCriteria,
      content: body.current?.content,
      status: body.current?.status,
      priority: body.current?.priority
    },
    applyMode: body.applyMode === 'apply' ? 'apply' : 'preview'
  };
}

/**
 * Local heuristic preview used when the API is unavailable.
 * @param {object} request
 * @returns {object}
 */
export function buildLocalImpactPreview(request = {}) {
  const targetId = request.targetId || 'target';
  const instruction = request.proposedChange?.instruction || '';
  const impacts = [
    {
      artifact: request.targetType === 'section' ? request.targetId || 'overview' : 'requirement',
      id: targetId,
      changeType: 'modify',
      detail: `Proposed update to ${targetId}${instruction ? `: “${instruction.slice(0, 120)}”` : ''}.`
    },
    {
      artifact: 'task',
      changeType: 'risk',
      detail: 'Linked Dev Tasks may need retargeting after this change.'
    },
    {
      artifact: 'architecture',
      changeType: 'risk',
      detail: 'Architecture notes should be reviewed if behavior or data flow changes.'
    }
  ];
  return {
    summary:
      'Backend impact preview is unavailable. Showing a local heuristic preview so you can still review likely ripple effects.',
    impacts,
    riskLevel: 'medium',
    suggestedFollowUps: [
      'Review linked Dev Tasks after applying the change',
      'Re-check Architecture and acceptance criteria',
      'Save a History snapshot before applying'
    ],
    fallback: true
  };
}

/**
 * Local refine used when the API is unavailable.
 * @param {object} request
 * @returns {object}
 */
export function buildLocalRefineResult(request = {}) {
  const instruction = String(request.instruction || '').trim();
  const current = request.current || {};
  const refined = {
    title: current.title,
    description: [current.description, instruction ? `Refinement note: ${instruction}` : '']
      .filter(Boolean)
      .join('\n\n'),
    acceptanceCriteria: Array.isArray(current.acceptanceCriteria)
      ? [...current.acceptanceCriteria]
      : [],
    content: current.content,
    status: current.status,
    priority: current.priority
  };
  if (instruction && Array.isArray(refined.acceptanceCriteria)) {
    refined.acceptanceCriteria = [
      ...refined.acceptanceCriteria,
      `Updated with AI refine instruction: ${instruction.slice(0, 160)}`
    ];
  }
  return {
    ok: true,
    refined,
    impactPreview: buildLocalImpactPreview({
      targetType: request.targetType,
      targetId: request.targetId,
      proposedChange: { instruction, ...refined }
    }),
    applied: false,
    fallback: true
  };
}

function isUnavailableStatus(status) {
  return status === 404 || status === 501 || status === 502 || status === 503;
}

/**
 * @param {Response} response
 * @returns {Promise<object>}
 */
async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * @param {string} specId
 * @param {object} body
 * @param {{ fetcher?: typeof fetch, api?: { post: Function } }} [deps]
 * @returns {Promise<{ ok: boolean, preview: object, fallback: boolean, status?: number, error?: string }>}
 */
export async function requestImpactPreview(specId, body, deps = {}) {
  const request = buildImpactPreviewRequest(body);
  if (!specId) {
    return {
      ok: true,
      preview: buildLocalImpactPreview(request),
      fallback: true,
      error: 'Missing spec id'
    };
  }

  try {
    let response;
    let data;
    if (deps.api && typeof deps.api.post === 'function') {
      try {
        data = await deps.api.post(IMPACT_PREVIEW_PATH(specId), request);
        return { ok: true, preview: data.preview || data, fallback: false, status: 200 };
      } catch (err) {
        const status = err?.status || err?.response?.status || err?.statusCode;
        if (isUnavailableStatus(status) || status == null) {
          return {
            ok: true,
            preview: buildLocalImpactPreview(request),
            fallback: true,
            status,
            error: err?.message || 'Impact preview unavailable'
          };
        }
        throw err;
      }
    }

    const fetcher = deps.fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!fetcher) {
      return {
        ok: true,
        preview: buildLocalImpactPreview(request),
        fallback: true,
        error: 'No fetch available'
      };
    }

    response = await fetcher(IMPACT_PREVIEW_PATH(specId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(deps.headers || {}) },
      body: JSON.stringify(request)
    });
    data = await readJsonSafe(response);
    if (!response.ok) {
      if (isUnavailableStatus(response.status)) {
        return {
          ok: true,
          preview: buildLocalImpactPreview(request),
          fallback: true,
          status: response.status,
          error: data?.error?.message || data?.message || 'Impact preview unavailable'
        };
      }
      return {
        ok: false,
        preview: buildLocalImpactPreview(request),
        fallback: true,
        status: response.status,
        error: data?.error?.message || data?.message || `HTTP ${response.status}`
      };
    }
    return {
      ok: true,
      preview: data?.preview || data,
      fallback: false,
      status: response.status
    };
  } catch (error) {
    return {
      ok: true,
      preview: buildLocalImpactPreview(request),
      fallback: true,
      error: error?.message || 'Impact preview failed'
    };
  }
}

/**
 * @param {string} specId
 * @param {object} body
 * @param {{ fetcher?: typeof fetch, api?: { post: Function } }} [deps]
 * @returns {Promise<object>}
 */
export async function requestRefineSection(specId, body, deps = {}) {
  const request = buildRefineSectionRequest(body);
  if (!request.instruction) {
    return {
      ok: false,
      refined: null,
      fallback: false,
      error: 'Instruction is required'
    };
  }
  if (!specId) {
    return { ...buildLocalRefineResult(request), error: 'Missing spec id' };
  }

  try {
    if (deps.api && typeof deps.api.post === 'function') {
      try {
        const data = await deps.api.post(REFINE_SECTION_PATH(specId), request);
        return {
          ok: true,
          refined: data.refined || data,
          impactPreview: data.impactPreview || null,
          applied: !!data.applied,
          fallback: false,
          status: 200
        };
      } catch (err) {
        const status = err?.status || err?.response?.status || err?.statusCode;
        if (isUnavailableStatus(status) || status == null) {
          return {
            ...buildLocalRefineResult(request),
            status,
            error: err?.message || 'Refine unavailable'
          };
        }
        throw err;
      }
    }

    const fetcher = deps.fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!fetcher) {
      return { ...buildLocalRefineResult(request), error: 'No fetch available' };
    }

    const response = await fetcher(REFINE_SECTION_PATH(specId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(deps.headers || {}) },
      body: JSON.stringify(request)
    });
    const data = await readJsonSafe(response);
    if (!response.ok) {
      if (isUnavailableStatus(response.status)) {
        return {
          ...buildLocalRefineResult(request),
          status: response.status,
          error: data?.error?.message || data?.message || 'Refine unavailable'
        };
      }
      return {
        ok: false,
        refined: null,
        fallback: true,
        status: response.status,
        error: data?.error?.message || data?.message || `HTTP ${response.status}`
      };
    }
    return {
      ok: true,
      refined: data?.refined || data,
      impactPreview: data?.impactPreview || null,
      applied: !!data?.applied,
      fallback: false,
      status: response.status
    };
  } catch (error) {
    return {
      ...buildLocalRefineResult(request),
      error: error?.message || 'Refine failed'
    };
  }
}
