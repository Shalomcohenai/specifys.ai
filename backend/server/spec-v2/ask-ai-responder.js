'use strict';

/**
 * Sprint 8 Wave 1 — read-only Ask AI responder.
 * Sprint 10 Track 1 — grounded answers reference screens, REQ/TASK ids,
 * dataModels, endpoints, integrations, outOfScope, and gtm channels.
 * Sprint 11 Track 1 — every answer (LLM + deterministic) cites concrete Spec
 * identifiers; freelancer estimates, technical risks, and build order are
 * broken down from the live Spec payload.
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

function collectDataModels(spec) {
  if (Array.isArray(spec?.dataModels) && spec.dataModels.length) return spec.dataModels;
  if (Array.isArray(spec?.architecture?.dataModels)) return spec.architecture.dataModels;
  return [];
}

function collectEndpoints(spec) {
  if (Array.isArray(spec?.apis) && spec.apis.length) return spec.apis;
  if (Array.isArray(spec?.architecture?.endpoints) && spec.architecture.endpoints.length) {
    return spec.architecture.endpoints;
  }
  if (Array.isArray(spec?.apiContract?.endpoints)) return spec.apiContract.endpoints;
  return [];
}

function screenRef(screen) {
  const id = cleanString(screen?.id);
  const name = cleanString(screen?.name);
  if (id && name) return `${id} (${name})`;
  return id || name || 'a planned screen';
}

function reqRef(req) {
  const id = cleanString(req?.id);
  const title = cleanString(req?.title);
  if (id && title) return `${id} (${title})`;
  return id || title || 'a requirement';
}

function taskRef(task) {
  const id = cleanString(task?.id);
  const title = cleanString(task?.title);
  if (id && title) return `${id} (${title})`;
  return id || title || 'a build task';
}

function modelRef(model) {
  const name = cleanString(model?.name);
  const fields = Array.isArray(model?.fields)
    ? model.fields
        .map((f) => (typeof f === 'string' ? f : f?.name))
        .filter(Boolean)
        .slice(0, 4)
        .join(', ')
    : '';
  if (!name) return '';
  return fields ? `${name} [${fields}]` : name;
}

function integrationNames(spec, externalNodes = []) {
  const integrations = Array.isArray(spec?.integrations) ? spec.integrations : [];
  const names = [
    ...listNames(integrations, (i) => i.name || i.service || i.label),
    ...listNames(externalNodes, (n) => n.label)
  ];
  return [...new Set(names)];
}

/**
 * Count how many concrete Spec identifiers an answer cites.
 * Used to reject generic LLM fallbacks that ignore the Spec.
 */
function countGroundingHits(answer, spec) {
  if (!spec || typeof spec !== 'object') return 0;
  const text = String(answer || '');
  if (!text) return 0;

  const hits = new Set();
  const idMatches = text.match(/\b(?:SCR|REQ|TASK|API|INT)-\d{3}\b/gi) || [];
  for (const id of idMatches) hits.add(id.toUpperCase());

  for (const screen of Array.isArray(spec.screens) ? spec.screens : []) {
    if (screen?.id && text.includes(screen.id)) hits.add(screen.id);
    if (screen?.name && new RegExp(`\\b${escapeRegExp(screen.name)}\\b`, 'i').test(text)) {
      hits.add(`screen:${screen.name}`);
    }
  }
  for (const req of Array.isArray(spec.requirements) ? spec.requirements : []) {
    if (req?.id && text.includes(req.id)) hits.add(req.id);
  }
  for (const task of Array.isArray(spec.tasks) ? spec.tasks : []) {
    if (task?.id && text.includes(task.id)) hits.add(task.id);
  }
  for (const model of collectDataModels(spec)) {
    if (model?.name && new RegExp(`\\b${escapeRegExp(model.name)}\\b`).test(text)) {
      hits.add(`model:${model.name}`);
    }
  }
  for (const ep of collectEndpoints(spec)) {
    if (ep?.path && text.includes(ep.path)) hits.add(`ep:${ep.path}`);
    if (ep?.id && text.includes(ep.id)) hits.add(ep.id);
  }
  for (const name of integrationNames(spec)) {
    if (name && new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(text)) {
      hits.add(`int:${name}`);
    }
  }
  return hits.size;
}

function isWellGrounded(answer, spec) {
  return countGroundingHits(answer, spec) >= 2;
}

function estimatePhaseCost(screenCount, modelCount, integrationCount) {
  const complexity = screenCount + modelCount * 0.5 + integrationCount * 1.5;
  const weeksLow = Math.max(4, Math.round(complexity * 0.55));
  const weeksHigh = Math.max(weeksLow + 2, Math.round(complexity * 0.95));
  const costLow = Math.round((weeksLow * 2200) / 500) * 500;
  const costHigh = Math.round((weeksHigh * 3200) / 500) * 500;
  return { weeksLow, weeksHigh, costLow, costHigh };
}

function answerFreelancerEstimate(ctx) {
  const {
    title,
    screens,
    requirements,
    tasks,
    dataModels,
    integrations,
    endpoints,
    outOfScope,
    followUps
  } = ctx;

  const orderedTasks = [...tasks]
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .slice(0, 8);
  const { weeksLow, weeksHigh, costLow, costHigh } = estimatePhaseCost(
    screens.length,
    dataModels.length,
    integrations.length
  );

  const screenLines = screens
    .slice(0, 6)
    .map((s, i) => `  ${i + 1}. ${screenRef(s)}`)
    .join('\n');
  const modelLines = dataModels
    .slice(0, 6)
    .map((m) => `  - ${modelRef(m)}`)
    .filter(Boolean)
    .join('\n');
  const integLine = integrations.length
    ? integrations.map((n) => `- ${n}`).join('\n')
    : '- None listed yet';
  const taskLines = orderedTasks.map((t, i) => `  ${i + 1}. ${taskRef(t)}`).join('\n');
  const reqLines = requirements
    .slice(0, 6)
    .map((r) => `  - ${reqRef(r)}`)
    .join('\n');
  const epHint = endpoints
    .slice(0, 4)
    .map((ep) => `${ep.method || 'GET'} ${ep.path}`)
    .join(', ');

  const phase1Screens = screens.slice(0, 2).map(screenRef).join(', ') || 'core auth screens';
  const phase2Screens = screens.slice(2, 4).map(screenRef).join(', ') || 'core workflow screens';
  const phase3Screens = screens.slice(4, 6).map(screenRef).join(', ') || 'checkout / polish screens';
  const earlyModels = dataModels
    .slice(0, 3)
    .map((m) => m.name)
    .filter(Boolean)
    .join(', ');
  const laterModels = dataModels
    .slice(3, 6)
    .map((m) => m.name)
    .filter(Boolean)
    .join(', ');

  const answer = [
    `Freelancer MVP estimate for ${title}, grounded in this Spec (not a generic guess):`,
    '',
    'Scope from the Spec:',
    screenLines ? `Screens:\n${screenLines}` : 'Screens: none listed yet',
    reqLines ? `Requirements:\n${reqLines}` : null,
    modelLines ? `Data models:\n${modelLines}` : null,
    `Integrations:\n${integLine}`,
    epHint ? `Sample endpoints: ${epHint}` : null,
    taskLines ? `Build tasks:\n${taskLines}` : null,
    '',
    'Realistic phase breakdown (solo senior freelancer):',
    `1. Foundation (week 1–2): ship ${phase1Screens}` +
      (earlyModels ? ` on ${earlyModels}` : '') +
      ` — auth, empty states, and the first ${requirements[0] ? reqRef(requirements[0]) : 'must-have'}.`,
    `2. Core product (week 3–5): deliver ${phase2Screens}` +
      (laterModels ? ` with ${laterModels}` : '') +
      ` and wire the primary APIs.`,
    `3. Integrations & edge cases (week 5–${Math.min(weeksHigh - 1, 7)}): connect ${
      integrations.slice(0, 3).join(', ') || 'listed third-party services'
    }; harden bookings/concurrency, payments, and messaging where the Spec calls for them.`,
    `4. Launch polish (final 1–2 weeks): finish remaining tasks (${
      orderedTasks
        .slice(-2)
        .map((t) => t.id)
        .filter(Boolean)
        .join(', ') || 'TASK tail'
    }), QA the ${screens.length} screens, and cut anything in out-of-scope.`,
    '',
    `Ballpark: ${weeksLow}–${weeksHigh} weeks · roughly $${costLow.toLocaleString()}–$${costHigh.toLocaleString()} ` +
      `(rate and design ownership move this a lot).`,
    outOfScope.length
      ? `Do not price these out-of-scope items: ${outOfScope.slice(0, 3).join('; ')}.`
      : null
  ]
    .filter((line) => line != null)
    .join('\n');

  return { answer, suggestedFollowUps: followUps, source: 'spec-grounded' };
}

function answerTechnicalRisk(ctx) {
  const {
    title,
    screens,
    requirements,
    tasks,
    dataModels,
    integrations,
    endpoints,
    outOfScope,
    followUps
  } = ctx;

  const risks = [];
  const integLower = integrations.map((n) => n.toLowerCase());
  const modelNames = dataModels.map((m) => cleanString(m.name)).filter(Boolean);
  const screenBlob = screens.map((s) => `${s.id} ${s.name} ${s.purpose || ''}`).join(' ');
  const bookingScreen =
    screens.find((s) => /book|calendar|session|schedule|reserv/i.test(`${s.name} ${s.purpose || ''}`)) ||
    null;
  const checkoutScreen =
    screens.find((s) => /checkout|pay|pass|billing|cart/i.test(`${s.name} ${s.purpose || ''}`)) ||
    null;
  const authScreen =
    screens.find((s) => /account|auth|sign|profile|member/i.test(`${s.name} ${s.purpose || ''}`)) ||
    screens[0] ||
    null;
  const bookingModel =
    dataModels.find((m) => /book|reserv|session|appoint/i.test(String(m.name || ''))) || null;
  const paymentModel =
    dataModels.find((m) => /pass|subscr|order|payment|invoice/i.test(String(m.name || ''))) || null;

  if (integLower.some((n) => /stripe|pay|billing|lemon/i.test(n))) {
    const payName = integrations.find((n) => /stripe|pay|billing|lemon/i.test(n)) || 'payments';
    risks.push(
      `${payName} on ${checkoutScreen ? screenRef(checkoutScreen) : 'the checkout flow'}` +
        (paymentModel ? ` against the ${paymentModel.name} model` : '') +
        ' — failed charges, renewals, webhook reconciliation, and refund edge cases.'
    );
  }
  if (
    bookingScreen ||
    /book|calendar|session|capacity|concurr/i.test(screenBlob) ||
    bookingModel
  ) {
    risks.push(
      `Booking concurrency on ${
        bookingScreen ? screenRef(bookingScreen) : 'the scheduling screens'
      }` +
        (bookingModel ? ` writing ${bookingModel.name}` : '') +
        ' — double-booking, capacity races, and timezone/cancellation edge cases.'
    );
  }
  if (integLower.some((n) => /whatsapp|twilio|sms|slack|sendgrid|email|message/i.test(n))) {
    const msg = integrations.find((n) => /whatsapp|twilio|sms|slack|sendgrid|email|message/i.test(n));
    risks.push(
      `${msg} delivery reliability for reminders/notifications tied to ` +
        `${bookingModel?.name || modelNames[0] || 'core records'} — quiet failures look like product bugs.`
    );
  }
  if (authScreen || integLower.some((n) => /auth|clerk|firebase|oauth/i.test(n))) {
    risks.push(
      `Auth & ownership on ${authScreen ? screenRef(authScreen) : 'account screens'} — ` +
        `ensure ${requirements[0] ? reqRef(requirements[0]) : 'early requirements'} cannot leak ` +
        `studio/team data across ${modelNames.slice(0, 2).join(' / ') || 'shared models'}.`
    );
  }
  if (!risks.length) {
    const topModels = modelNames.slice(0, 2).join(' and ') || 'core data models';
    risks.push(
      `Integrating ${integrations.slice(0, 2).join(' and ') || 'third-party services'} while keeping ` +
        `${topModels} consistent across ${screens.slice(0, 2).map(screenRef).join(' and ') || 'early screens'}.`
    );
    if (endpoints[0]) {
      risks.push(
        `Hardening ${endpoints[0].method || 'GET'} ${endpoints[0].path}` +
          (endpoints[1] ? ` and ${endpoints[1].method || 'GET'} ${endpoints[1].path}` : '') +
          ' before real users hit them.'
      );
    }
  }

  const mitigateTasks = [...tasks]
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .slice(0, 3)
    .map(taskRef);

  const answer = [
    `Biggest technical risks in ${title}, cited from this Spec:`,
    ...risks.slice(0, 4).map((r, i) => `${i + 1}. ${r}`),
    '',
    mitigateTasks.length
      ? `Mitigate in build order before launch: ${mitigateTasks.join('; ')}.`
      : null,
    requirements[1] ? `Keep ${reqRef(requirements[0])} and ${reqRef(requirements[1])} honest in acceptance tests.` : null,
    outOfScope.length
      ? `Stay out of: ${outOfScope.slice(0, 2).join('; ')} — that scope expands risk without helping MVP.`
      : null
  ]
    .filter(Boolean)
    .join('\n');

  return { answer, suggestedFollowUps: followUps, source: 'spec-grounded' };
}

function answerBuildOrder(ctx) {
  const { title, screens, requirements, tasks, dataModels, followUps } = ctx;
  const musts = requirements.filter((r) => /must/i.test(String(r.priority || '')));
  const orderedReqs = (musts.length ? musts : requirements).slice(0, 6);
  const earlyTasks = [...tasks]
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .filter((t) => !/done|complete/i.test(String(t.status || '')))
    .slice(0, 6);

  const lines = [];
  const limit = Math.max(orderedReqs.length, earlyTasks.length, screens.length);
  for (let i = 0; i < Math.min(limit, 6); i += 1) {
    const req = orderedReqs[i];
    const screen = screens[i];
    const task = earlyTasks[i];
    const parts = [];
    if (req) parts.push(reqRef(req));
    if (screen) parts.push(screenRef(screen));
    if (task) parts.push(taskRef(task));
    if (parts.length) lines.push(`${i + 1}. ${parts.join(' → ')}`);
  }

  return {
    answer: [
      `Build order for an MVP of ${title}, in dependency order from the Spec:`,
      lines.join('\n') || '- Add a must-have feature to get started.',
      dataModels.length
        ? `Stand up persistence early for: ${dataModels
            .slice(0, 4)
            .map((m) => m.name)
            .filter(Boolean)
            .join(', ')}.`
        : null,
      screens[0] && screens[1]
        ? `Start UI on ${screenRef(screens[0])} then ${screenRef(screens[1])}.`
        : null
    ]
      .filter(Boolean)
      .join('\n'),
    suggestedFollowUps: followUps,
    source: 'spec-grounded'
  };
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
  const integrationsList = Array.isArray(spec.integrations) ? spec.integrations : [];
  const architectureNodes = Array.isArray(spec.architecture?.nodes)
    ? spec.architecture.nodes
    : [];
  const dataModels = collectDataModels(spec);
  const endpoints = collectEndpoints(spec);
  const gtm = spec.gtm || spec.goToMarket || {};
  const outOfScope = collectOutOfScope(spec);
  const externalNodes = architectureNodes.filter((n) =>
    /external|integration|third|stripe|openai|sendgrid|slack|auth|email|analytics|whatsapp/i.test(
      `${n.layer || ''} ${n.label || ''} ${n.tech || ''} ${n.description || ''}`
    )
  );
  const integrations = integrationNames(spec, externalNodes);

  const ctx = {
    title,
    screens,
    requirements,
    tasks,
    dataModels,
    endpoints,
    integrations,
    outOfScope,
    followUps
  };

  const wantsListScreens =
    /\b(list|which|what|show|name)\b.*\bscreens?\b|\bscreens?\b.*\b(list|are|included|in this)\b/i.test(
      q
    ) || /^screens?\??$/.test(q);

  if (wantsListScreens || (/\bscreens?\b/i.test(q) && !/how many|count|number of/i.test(q))) {
    if (!screens.length) {
      return {
        answer: `${title} does not list screens yet. Use Quick-Add → Add Screen to describe the first screen in plain English.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    const lines = screens.slice(0, 8).map((s, i) => {
      const reqs = (s.linkedRequirements || s.requirementIds || s.linkedReqIds || []).join(', ');
      return `${i + 1}. ${screenRef(s)}${reqs ? ` — linked ${reqs}` : ''}${
        s.purpose ? ` — ${s.purpose}` : ''
      }`;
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
      const ref = modelRef(m);
      return ref ? `- ${ref}` : null;
    }).filter(Boolean);
    const reqHint = requirements.slice(0, 2).map(reqRef).join('; ');
    return {
      answer: [
        `${title} models these entities:`,
        lines.join('\n'),
        reqHint ? `They support ${reqHint}.` : null,
        screens[0] ? `Primary UI entry: ${screenRef(screens[0])}.` : null
      ]
        .filter(Boolean)
        .join('\n'),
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
      const id = ep.id ? `${ep.id} ` : '';
      return `- ${id}${ep.method || 'GET'} ${ep.path}${purpose ? ` — ${purpose}` : ''}`;
    });
    return {
      answer: [
        `${title} exposes these endpoints from the Spec:`,
        lines.join('\n'),
        screens[0] && requirements[0]
          ? `They back ${screenRef(screens[0])} / ${reqRef(requirements[0])}.`
          : null
      ]
        .filter(Boolean)
        .join('\n'),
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

  if (/integrat|3rd|third|service|stripe|slack|email|whatsapp/i.test(q) &&
      !/\brisk|edge case|cost|freelancer|estimate|budget\b/i.test(q)) {
    if (!integrations.length) {
      return {
        answer: `${title} does not list third-party services yet. Use Quick-Add → Add Integration to name payments, sign-in, email, AI, and more.`,
        suggestedFollowUps: followUps,
        source: 'spec-grounded'
      };
    }
    const lines = integrations.map((name) => {
      const detail =
        integrationsList.find((i) => (i.name || i.service || i.label) === name)?.purpose ||
        integrationsList.find((i) => (i.name || i.service || i.label) === name)?.role ||
        externalNodes.find((n) => n.label === name)?.description ||
        '';
      return detail ? `- ${name} — ${detail}` : `- ${name}`;
    });
    return {
      answer: [
        `${title} connects to these services based on the current Spec:`,
        lines.join('\n'),
        screens.find((s) => /checkout|pay|pass/i.test(s.name || ''))
          ? `Payments likely surface on ${screenRef(
              screens.find((s) => /checkout|pay|pass/i.test(s.name || ''))
            )}.`
          : null
      ]
        .filter(Boolean)
        .join('\n'),
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  // Freelancer / cost / timeline — before generic MVP matcher.
  if (
    /\b(freelancer|contractor|agency|cost|price|budget|estimate|how much|quote|bid)\b/i.test(q) ||
    /\b(timeline|how long|weeks?|months?)\b.*\b(build|mvp|ship|develop)/i.test(q) ||
    /\b(build|mvp|ship|develop)\b.*\b(timeline|how long|weeks?|months?|cost|budget)\b/i.test(q)
  ) {
    return answerFreelancerEstimate(ctx);
  }

  if (/\b(risk|edge cases?|gotchas?|danger|hardest|technical challenge|failure mode|concurrency|race condition)\b/i.test(q)) {
    return answerTechnicalRisk(ctx);
  }

  if (/mvp|first|build first|priority|build order|what should we build|tasks?/i.test(q)) {
    return answerBuildOrder(ctx);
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
        gtm.source ? `GTM source: ${gtm.source}` : null,
        screens[0] && requirements[0]
          ? `Product proof points to market: ${screenRef(screens[0])} and ${reqRef(requirements[0])}.`
          : null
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
    const screenNames = screens.slice(0, 6).map(screenRef);
    return {
      answer: [
        `${title} currently includes ${screens.length} screen${screens.length === 1 ? '' : 's'} and ${requirements.length} feature${requirements.length === 1 ? '' : 's'} (requirements).`,
        screenNames.length
          ? `Screens: ${screenNames.join(', ')}${screens.length > 6 ? '…' : ''}`
          : 'Screens: none yet',
        `Features: ${requirements.length}${must ? ` (${must} must-have)` : ''}${nice ? ` · ${nice} nice-to-have` : ''}` +
          (requirements[0] ? ` — e.g. ${reqRef(requirements[0])}` : ''),
        `Build tasks: ${tasks.length}` + (tasks[0] ? ` — starting with ${taskRef(tasks[0])}` : ''),
        `Data models: ${dataModels.length}` +
          (dataModels[0]?.name ? ` (${dataModels.slice(0, 3).map((m) => m.name).join(', ')})` : ''),
        `API endpoints: ${endpoints.length}`,
        `Integrations: ${integrations.length}`
      ].join('\n'),
      suggestedFollowUps: followUps,
      source: 'spec-grounded'
    };
  }

  // Default / explain what the app does — always cite ≥2 concrete identifiers.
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
      ? `Planned screens include ${screens
          .slice(0, 4)
          .map(screenRef)
          .join(', ')}.`
      : null,
    requirements.length
      ? `Key requirements: ${requirements
          .slice(0, 4)
          .map(reqRef)
          .join('; ')}.`
      : null,
    dataModels.length
      ? `Core data models: ${dataModels
          .slice(0, 4)
          .map((m) => m.name)
          .filter(Boolean)
          .join(', ')}.`
      : null,
    endpoints.length
      ? `Sample API: ${endpoints
          .slice(0, 2)
          .map((ep) => `${ep.method || 'GET'} ${ep.path}`)
          .join(', ')}.`
      : null,
    integrations.length ? `Integrations: ${integrations.slice(0, 4).join(', ')}.` : null,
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
    'EVERY answer must cite at least two concrete Spec identifiers: SCR-xxx screen ids/names, REQ-xxx, TASK-xxx, dataModel names, endpoint paths, or integration names.',
    'For freelancer/cost/timeline questions: break down by the Spec’s actual screens, data models, integrations, and MVP tasks with a phased estimate — never give a generic “apps cost $X” answer.',
    'For technical risk / edge-case questions: cite actual integrations (e.g. Stripe, WhatsApp), booking/concurrency/auth risks, and the related screens/models from the Spec.',
    'For build-order questions: list REQ-xxx, SCR-xxx, and TASK-xxx in dependency order.',
    'Never suggest editing, overwriting, or mutating the Spec — you are read-only.',
    'Use plain English. When asked to list screens, list their ids and names — do not answer with only a number.',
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
      // Reject generic LLM answers that fail to cite the Spec.
      if (llm && llm.answer && isWellGrounded(llm.answer, spec)) {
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
  defaultFollowUps,
  countGroundingHits,
  isWellGrounded
};
