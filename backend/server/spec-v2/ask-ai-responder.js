'use strict';

/**
 * Sprint 8 Wave 1 — read-only Ask AI responder.
 * Sprint 10 Track 1 — grounded answers reference screens, REQ/TASK ids,
 * dataModels, endpoints, integrations, outOfScope, and gtm channels.
 * HARD INVARIANT: never mutates the spec or Firestore. Answers only.
 */

function cleanString(value, fallback = '') {
  const s = String(value == null ? '' : value).trim();
  return s || fallback;
}

function listNames(items, pick) {
  return (Array.isArray(items) ? items : [])
    .map((item) => cleanString(pick(item)))
    .filter(Boolean);
}

function defaultFollowUps(spec) {
  const title = cleanString(spec?.title || spec?.overview?.appName, 'this app');
  return [
    `Explain what ${title} does in plain English`,
    'Which screens are in this plan?',
    'Which integrations does this app need?',
    'What should we build first for an MVP?',
    'What is the launch plan?'
  ];
}

function collectOutOfScope(spec) {
  const brief = spec?.brief || {};
  const overview = spec?.overview || {};
  return [
    ...(Array.isArray(brief.outOfScope) ? brief.outOfScope : []),
    ...(Array.isArray(brief.nonGoals) ? brief.nonGoals : []),
    ...(Array.isArray(brief.constraints) ? brief.constraints : []),
    ...(Array.isArray(overview.outOfScope) ? overview.outOfScope : []),
    ...(Array.isArray(overview.nonGoals) ? overview.nonGoals : [])
  ]
    .map((item) => cleanString(item))
    .filter(Boolean);
}

function collectChannels(gtm) {
  if (Array.isArray(gtm.channels) && gtm.channels.length) return gtm.channels;
  if (Array.isArray(gtm.acquisitionChannels) && gtm.acquisitionChannels.length) {
    return gtm.acquisitionChannels;
  }
  return [];
}

/**
 * Spec-grounded deterministic responder (no LLM).
 * Lists screens by name when asked — never returns only a raw count for list questions.
 *
 * @param {object|null|undefined} spec
 * @param {string} question
 * @returns {{ answer: string, suggestedFollowUps: string[], source: 'spec-grounded' }}
 */
function answerFromSpec(spec, question) {
  const q = cleanString(question).toLowerCase();
  const followUps = defaultFollowUps(spec);

  if (!spec || typeof spec !== 'object') {
    return {
      answer:
        'Load or generate a Spec first, then ask again. I only answer from the Spec you provide — I never edit it.',
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  const title = cleanString(spec.title || spec.overview?.appName, 'This app');
  const overview = spec.overview || {};
  const brief = spec.brief || {};
  const screens = Array.isArray(spec.screens) ? spec.screens : [];
  const requirements = Array.isArray(spec.requirements) ? spec.requirements : [];
  const tasks = Array.isArray(spec.tasks) ? spec.tasks : [];
  const integrations = Array.isArray(spec.integrations) ? spec.integrations : [];
  const architectureNodes = Array.isArray(spec.architecture?.nodes)
    ? spec.architecture.nodes
    : [];
  const dataModels = Array.isArray(spec.dataModels) && spec.dataModels.length
    ? spec.dataModels
    : Array.isArray(spec.architecture?.dataModels)
      ? spec.architecture.dataModels
      : [];
  const endpoints = Array.isArray(spec.apis) && spec.apis.length
    ? spec.apis
    : Array.isArray(spec.architecture?.endpoints) && spec.architecture.endpoints.length
      ? spec.architecture.endpoints
      : Array.isArray(spec.apiContract?.endpoints)
        ? spec.apiContract.endpoints
        : [];
  const gtm = spec.gtm || spec.goToMarket || {};
  const outOfScope = collectOutOfScope(spec);
  const externalNodes = architectureNodes.filter((n) =>
    /external|integration|third|stripe|openai|sendgrid|slack|auth|email|analytics/i.test(
      `${n.layer || ''} ${n.label || ''} ${n.tech || ''} ${n.description || ''}`
    )
  );

  const wantsListScreens =
    /\b(list|which|what|show|name)\b.*\bscreens?\b|\bscreens?\b.*\b(list|are|included|in this)\b/i.test(
      q
    ) || /^screens?\??$/.test(q);

  if (wantsListScreens || (/\bscreens?\b/i.test(q) && !/how many|count|number of/i.test(q))) {
    const names = listNames(screens, (s) => s.name || s.id);
    if (!names.length) {
      return {
        answer: `${title} does not list screens yet. Use Quick-Add → Add Screen to describe the first screen in plain English.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    const lines = screens.slice(0, 8).map((s, i) => {
      const reqs = (s.linkedRequirements || s.requirementIds || s.linkedReqIds || []).join(', ');
      return `${i + 1}. ${s.name}${reqs ? ` (${reqs})` : ''}${s.purpose ? ` — ${s.purpose}` : ''}`;
    });
    return {
      answer: `${title} includes these screens:\n${lines.join('\n')}`,
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/\b(data model|entities|entity|schema|database)\b/i.test(q)) {
    if (!dataModels.length) {
      return {
        answer: `${title} does not list data models yet in this Spec. That gap is honest — regenerate or extend architecture before coding persistence.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    const lines = dataModels.map((m) => {
      const fields = Array.isArray(m.fields)
        ? m.fields
            .map((f) => (typeof f === 'string' ? f : f?.name))
            .filter(Boolean)
            .slice(0, 6)
            .join(', ')
        : '';
      return `- ${m.name}${fields ? `: ${fields}` : ''}`;
    });
    return {
      answer: `${title} models these entities:\n${lines.join('\n')}`,
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/\b(endpoint|api|rest|route)\b/i.test(q)) {
    if (!endpoints.length) {
      return {
        answer: `${title} does not list API endpoints yet in this Spec. I will not invent routes that are not written down.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    const lines = endpoints.slice(0, 8).map((ep) => {
      const purpose = ep.purpose || ep.summary || '';
      return `- ${ep.method || 'GET'} ${ep.path}${purpose ? ` — ${purpose}` : ''}`;
    });
    return {
      answer: `${title} exposes these endpoints from the Spec:\n${lines.join('\n')}`,
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/out of scope|nongoal|non-goal|not building|constraints/i.test(q)) {
    if (!outOfScope.length) {
      return {
        answer: `${title} does not list explicit out-of-scope items yet.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    return {
      answer: `${title} explicitly leaves these out of the MVP:\n${outOfScope.map((g) => `- ${g}`).join('\n')}`,
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/integrat|3rd|third|service|stripe|slack|email/i.test(q)) {
    const names = [
      ...listNames(integrations, (i) => i.name || i.service || i.label),
      ...listNames(externalNodes, (n) => n.label)
    ];
    const unique = [...new Set(names)];
    if (!unique.length) {
      return {
        answer: `${title} does not list third-party services yet. Use Quick-Add → Add Integration to name payments, sign-in, email, AI, and more.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    const lines = unique.map((name) => {
      const detail =
        integrations.find((i) => (i.name || i.service || i.label) === name)?.purpose ||
        integrations.find((i) => (i.name || i.service || i.label) === name)?.role ||
        externalNodes.find((n) => n.label === name)?.description ||
        '';
      return detail ? `- ${name} — ${detail}` : `- ${name}`;
    });
    return {
      answer: `${title} connects to these services based on the current Spec:\n${lines.join('\n')}`,
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/mvp|first|build first|priority|build order|what should we build|tasks?/i.test(q)) {
    const musts = requirements.filter((r) => /must/i.test(String(r.priority || '')));
    const orderedReqs = (musts.length ? musts : requirements).slice(0, 5);
    const earlyTasks = [...tasks]
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
      .filter((t) => !/done|complete/i.test(String(t.status || '')))
      .slice(0, 6);
    const lines = [
      ...orderedReqs.map((r) => `- ${r.id}: ${r.title}`),
      ...earlyTasks.map((t) => `- ${t.id} (order ${t.order || '?'}): ${t.title}`)
    ].slice(0, 10);
    const screenHint = listNames(screens, (s) => s.name).slice(0, 3).join(', ');
    return {
      answer: [
        `For an MVP of ${title}, follow the must-have requirements and ordered build tasks from the Spec:`,
        lines.join('\n') || '- Add a must-have feature to get started.',
        screenHint ? `Start on screens: ${screenHint}.` : null,
        dataModels.length
          ? `Persist with models: ${dataModels
              .slice(0, 4)
              .map((m) => m.name)
              .join(', ')}.`
          : null
      ]
        .filter(Boolean)
        .join('\n'),
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/launch|gtm|marketing|go.to.market|acquisition|checklist/i.test(q)) {
    const channels = collectChannels(gtm);
    const checklist = Array.isArray(gtm.launchChecklist)
      ? gtm.launchChecklist
      : Array.isArray(gtm.checklist)
        ? gtm.checklist
        : [];
    const oneLiner = cleanString(gtm.oneLiner || gtm.positioning || overview.oneLiner);
    const channelLines = channels
      .slice(0, 3)
      .map((c, i) => `${i + 1}. ${typeof c === 'string' ? c : c?.name || c?.channel || ''}`)
      .filter((line) => line.length > 3);
    const checkLines = checklist
      .slice(0, 8)
      .map((item) => {
        if (typeof item === 'string') return `- ${item}`;
        const label = item.label || item.text || item.title || item.phase || item.goals?.[0] || '';
        const done = item.done ? ' (done)' : '';
        const id = item.id ? ` [${item.id}]` : '';
        return label ? `- ${label}${id}${done}` : '';
      })
      .filter(Boolean);
    return {
      answer: [
        `Launch plan for ${title}:`,
        oneLiner ? `One-liner: ${oneLiner}` : null,
        channelLines.length ? `Acquisition channels:\n${channelLines.join('\n')}` : null,
        checkLines.length ? `Checklist:\n${checkLines.join('\n')}` : null,
        gtm.source ? `GTM source: ${gtm.source}` : null
      ]
        .filter(Boolean)
        .join('\n\n'),
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/how many|count|number of|feature count|size/i.test(q)) {
    const must = requirements.filter((r) => /must/i.test(String(r.priority || ''))).length;
    const nice = requirements.filter((r) => /nice|should|could/i.test(String(r.priority || ''))).length;
    const screenNames = listNames(screens, (s) => s.name || s.id).slice(0, 6);
    return {
      answer: [
        `${title} currently includes ${screens.length} screen${screens.length === 1 ? '' : 's'} and ${requirements.length} feature${requirements.length === 1 ? '' : 's'} (requirements).`,
        screenNames.length
          ? `Screens: ${screenNames.join(', ')}${screens.length > 6 ? '…' : ''}`
          : 'Screens: none yet',
        `Features: ${requirements.length}${must ? ` (${must} must-have)` : ''}${nice ? ` · ${nice} nice-to-have` : ''}`,
        `Build tasks: ${tasks.length}`,
        `Data models: ${dataModels.length}`,
        `API endpoints: ${endpoints.length}`,
        `Integrations: ${integrations.length || externalNodes.length}`
      ].join('\n'),
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  // Default / explain what the app does
  const value =
    overview.oneLiner ||
    overview.valueProposition ||
    brief.valueProposition ||
    brief.coreValue ||
    brief.vision ||
    '';
  const problem = overview.ideaSummary || brief.problem || '';
  const users = overview.targetUsers || brief.targetUsers || '';
  const goals = Array.isArray(brief.coreGoals)
    ? brief.coreGoals.slice(0, 5)
    : Array.isArray(overview.mustHaveFeatures)
      ? overview.mustHaveFeatures.slice(0, 5)
      : [];

  const parts = [
    `${title} is a product plan for non-technical builders.`,
    value ? `In plain English: ${value}` : null,
    problem ? `The idea: ${problem}` : null,
    users ? `Who it’s for: ${users}` : null,
    goals.length ? `Core goals:\n${goals.map((g) => `- ${g}`).join('\n')}` : null,
    screens.length
      ? `It currently plans ${screens.length} screens including ${listNames(screens, (s) => s.name).slice(0, 4).join(', ')}.`
      : null,
    requirements.length
      ? `Key requirements: ${requirements
          .slice(0, 4)
          .map((r) => `${r.id} ${r.title}`)
          .join('; ')}.`
      : null,
    outOfScope.length
      ? `Out of scope: ${outOfScope.slice(0, 3).join('; ')}.`
      : null
  ].filter(Boolean);

  return {
    answer: parts.join('\n\n'),
    suggestedFollowUps: followUps,
    source: 'spec-grounded'
  };
}

async function defaultLlmAnswer(spec, question, deps = {}) {
  const apiKey = deps.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const OpenAI = deps.OpenAI || require('openai');
  const client = deps.openaiClient || new OpenAI({ apiKey });
  const model = deps.model || process.env.OPENAI_SPEC_V2_FAST_MODEL || 'gpt-4o-mini';
  const timeoutMs = Number(deps.timeoutMs || process.env.SPEC_ASK_AI_LLM_TIMEOUT_MS || 12000);

  const system = [
    'You are a helpful, non-technical product coach for founders.',
    'Answer ONLY from the provided Spec 2.0 JSON. Never invent features, screens, APIs, or integrations that are not in the Spec.',
    'When something is missing, say clearly that it is not in the Spec instead of guessing.',
    'Ground answers in concrete Spec fields: screen names, REQ-xxx ids, TASK-xxx build order, dataModels, endpoints, integrations, outOfScope/nonGoals, and gtm channels/checklist.',
    'Never suggest editing, overwriting, or mutating the Spec — you are read-only.',
    'Use plain English. When asked to list screens, list their names — do not answer with only a number.',
    'Return JSON: { "answer": string, "suggestedFollowUps": string[3..5] }'
  ].join(' ');

  const grounded = {
    title: spec?.title,
    overview: spec?.overview,
    brief: {
      coreValue: spec?.brief?.coreValue,
      valueProposition: spec?.brief?.valueProposition,
      targetUsers: spec?.brief?.targetUsers,
      problem: spec?.brief?.problem,
      coreGoals: spec?.brief?.coreGoals,
      nonGoals: spec?.brief?.nonGoals,
      outOfScope: spec?.brief?.outOfScope,
      successMetrics: spec?.brief?.successMetrics
    },
    screens: (spec?.screens || []).map((s) => ({
      id: s.id,
      name: s.name,
      purpose: s.purpose || s.description,
      linkedRequirements: s.linkedRequirements || s.requirementIds || s.linkedReqIds || []
    })),
    requirements: (spec?.requirements || []).map((r) => ({
      id: r.id,
      title: r.title,
      priority: r.priority,
      acceptanceCriteria: r.acceptanceCriteria
    })),
    integrations: spec?.integrations || [],
    tasks: (spec?.tasks || []).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      order: t.order,
      requirementIds: t.requirementIds || t.linkedReqIds || [],
      screenIds: t.screenIds || t.linkedScreenIds || []
    })),
    dataModels: (spec?.dataModels || spec?.architecture?.dataModels || []).map((m) => ({
      name: m.name,
      fields: m.fields
    })),
    endpoints: (
      spec?.apis ||
      spec?.architecture?.endpoints ||
      spec?.apiContract?.endpoints ||
      []
    ).map((ep) => ({
      id: ep.id,
      method: ep.method,
      path: ep.path,
      purpose: ep.purpose || ep.summary,
      auth: ep.auth
    })),
    gtm: spec?.gtm || spec?.goToMarket || null,
    architectureNodes: (spec?.architecture?.nodes || []).map((n) => ({
      id: n.id,
      label: n.label,
      layer: n.layer
    })),
    architectureComponents: spec?.architecture?.components || []
  };

  const completionPromise = client.chat.completions.create({
    model,
    temperature: 0.3,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: JSON.stringify({ question, spec: grounded })
      }
    ]
  });

  const timed = await Promise.race([
    completionPromise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Ask AI LLM timed out')), timeoutMs);
    })
  ]);

  const raw = timed?.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !cleanString(parsed.answer)) return null;
  return {
    answer: cleanString(parsed.answer),
    suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
      ? parsed.suggestedFollowUps.map((s) => cleanString(s)).filter(Boolean).slice(0, 5)
      : defaultFollowUps(spec),
    source: 'llm'
  };
}

/**
 * Answer a question about a Spec. Never mutates inputs.
 *
 * @param {object|null} spec
 * @param {string} question
 * @param {{ answerWithLlm?: Function, skipLlm?: boolean }} [deps]
 * @returns {Promise<{ answer: string, readOnly: true, mutated: false, source: 'llm'|'spec-grounded', suggestedFollowUps: string[] }>}
 */
async function answerAskAi(spec, question, deps = {}) {
  const q = cleanString(question);
  if (!q) {
    return {
      answer: 'Ask a question about this Spec — for example, what the app does, which screens it includes, or what to build first.',
      readOnly: true,
      mutated: false,
      source: 'spec-grounded',
      suggestedFollowUps: defaultFollowUps(spec)
    };
  }

  if (!deps.skipLlm) {
    const llmFn = deps.answerWithLlm || defaultLlmAnswer;
    try {
      const llm = await llmFn(spec, q, deps);
      if (llm && llm.answer) {
        return {
          answer: llm.answer,
          readOnly: true,
          mutated: false,
          source: 'llm',
          suggestedFollowUps:
            llm.suggestedFollowUps?.length > 0 ? llm.suggestedFollowUps : defaultFollowUps(spec)
        };
      }
    } catch (_err) {
      // Fall through to deterministic responder.
    }
  }

  const grounded = answerFromSpec(spec, q);
  return {
    answer: grounded.answer,
    readOnly: true,
    mutated: false,
    source: 'spec-grounded',
    suggestedFollowUps: grounded.suggestedFollowUps
  };
}

module.exports = {
  answerFromSpec,
  answerAskAi,
  defaultFollowUps
};
