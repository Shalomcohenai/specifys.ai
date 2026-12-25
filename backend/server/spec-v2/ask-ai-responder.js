'use strict';

/**
 * Sprint 8 Wave 1 — read-only Ask AI responder.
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
  const gtm = spec.gtm || spec.goToMarket || {};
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
    return {
      answer: `${title} includes these screens:\n${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}`,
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

  if (/mvp|first|build first|priority|build order|what should we build/i.test(q)) {
    const musts = requirements.filter((r) => /must/i.test(String(r.priority || '')));
    const ordered = (musts.length ? musts : requirements).slice(0, 5);
    const earlyTasks = tasks
      .filter((t) => !/done|complete/i.test(String(t.status || '')))
      .slice(0, 4);
    const lines = [
      ...ordered.map((r) => `- ${r.id}: ${r.title}`),
      ...earlyTasks.map((t) => `- Next task — ${t.id}: ${t.title}`)
    ].slice(0, 8);
    return {
      answer: `For an MVP of ${title}, focus on the must-have goals and the earliest unfinished build steps:\n${lines.join('\n') || '- Add a must-have feature to get started.'}`,
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  if (/launch|gtm|marketing|go.to.market|acquisition|checklist/i.test(q)) {
    const channels = Array.isArray(gtm.acquisitionChannels)
      ? gtm.acquisitionChannels
      : Array.isArray(gtm.channels)
        ? gtm.channels
        : [];
    const checklist = Array.isArray(gtm.launchChecklist) ? gtm.launchChecklist : [];
    const oneLiner = cleanString(gtm.oneLiner || gtm.positioning || overview.oneLiner);
    const channelLines = channels
      .slice(0, 3)
      .map((c, i) => `${i + 1}. ${typeof c === 'string' ? c : c?.name || c?.channel || ''}`)
      .filter((line) => line.length > 3);
    const checkLines = checklist
      .slice(0, 6)
      .map((item) => {
        if (typeof item === 'string') return `- ${item}`;
        const label = item.label || item.phase || item.goals?.[0] || '';
        const done = item.done ? ' (done)' : '';
        return label ? `- ${label}${done}` : '';
      })
      .filter(Boolean);
    return {
      answer: [
        `Launch plan for ${title}:`,
        oneLiner ? `One-liner: ${oneLiner}` : null,
        channelLines.length ? `Acquisition channels:\n${channelLines.join('\n')}` : null,
        checkLines.length ? `Checklist:\n${checkLines.join('\n')}` : null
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
    'Answer ONLY from the provided Spec 2.0 JSON. Never invent features that are not in the Spec.',
    'Never suggest editing, overwriting, or mutating the Spec — you are read-only.',
    'Use plain English. When asked to list screens, list their names — do not answer with only a number.',
    'Return JSON: { "answer": string, "suggestedFollowUps": string[3..5] }'
  ].join(' ');

  const grounded = {
    title: spec?.title,
    overview: spec?.overview,
    brief: spec?.brief,
    screens: (spec?.screens || []).map((s) => ({
      id: s.id,
      name: s.name,
      purpose: s.purpose || s.description
    })),
    requirements: (spec?.requirements || []).map((r) => ({
      id: r.id,
      title: r.title,
      priority: r.priority
    })),
    integrations: spec?.integrations || [],
    tasks: (spec?.tasks || []).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      order: t.order
    })),
    gtm: spec?.gtm || spec?.goToMarket || null,
    architectureNodes: (spec?.architecture?.nodes || []).map((n) => ({
      id: n.id,
      label: n.label,
      layer: n.layer
    }))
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
