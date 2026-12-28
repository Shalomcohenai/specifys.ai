/**
 * Read-only Ask AI panel — answers grounded in the loaded Spec 2.0 document.
 * Never mutates the spec.
 */

import { el, escapeHtml } from './dom.js?v=20261228c';

export const ASK_AI_STARTERS = Object.freeze([
  {
    id: 'mvp-scope',
    label: 'Estimate MVP scope & timeline for a freelancer'
  },
  {
    id: 'tech-risk',
    label: 'What is the biggest technical risk in this plan?'
  },
  {
    id: 'first-screen',
    label: 'Which screen should we build first?'
  },
  {
    id: 'ask-dev',
    label: 'What should I ask a developer before hiring them?'
  }
]);

/**
 * Inline Markdown on already-escaped text: **bold** and `code`.
 * @param {string} escapedText
 * @returns {string}
 */
export function formatAskAiInline(escapedText) {
  // Splitting on code spans first keeps ** inside `code` literal.
  return String(escapedText ?? '')
    .split(/(`[^`]+`)/)
    .map((part, index) =>
      index % 2 === 1
        ? `<code class="s2-ask-md-code">${part.slice(1, -1)}</code>`
        : part
    )
    .join('')
    .replace(/(<code class="s2-ask-md-code">.*?<\/code>)|\*\*(?=\S)(.*?\S)\*\*/g, (match, code, bold) =>
      code ? match : `<strong>${bold}</strong>`
    );
}

const HEADING_RE = /^(#{1,6})\s+(.+)$/;

/**
 * @param {string} line
 * @returns {{ indent: number, ordered: boolean, start: number, text: string } | null}
 */
function parseListItem(line) {
  const match = /^(\s*)(?:[-*•]|(\d{1,9})[.)])\s+(.+)$/.exec(line);
  if (!match) return null;
  return {
    indent: match[1].replace(/\t/g, '    ').length,
    ordered: match[2] !== undefined,
    start: Number(match[2] || 1),
    text: match[3].trim()
  };
}

/**
 * Consume one list, including nested lists and blank lines between items, so
 * numbering never restarts part-way through an answer.
 * @param {string[]} lines
 * @param {number} from
 * @returns {{ html: string, next: number }}
 */
function renderList(lines, from) {
  const first = parseListItem(lines[from]);
  const items = [];
  let i = from;

  while (i < lines.length) {
    let peek = i;
    while (peek < lines.length && !lines[peek].trim()) peek += 1;
    if (peek >= lines.length) break;

    const item = parseListItem(lines[peek]);
    if (item) {
      if (item.indent < first.indent) break;
      const sameLevel = item.indent <= first.indent + 1;
      if (sameLevel && item.ordered === first.ordered) {
        items.push(formatAskAiInline(item.text));
        i = peek + 1;
        continue;
      }
      // Models often leave sub-bullets unindented under a numbered item.
      const unindentedChild = sameLevel && first.ordered && peek === i;
      if (sameLevel && !unindentedChild) break;
      const nested = renderList(lines, peek);
      items[items.length - 1] += nested.html;
      i = nested.next;
      continue;
    }

    const isContinuation = /^\s{2,}\S/.test(lines[peek]) && !HEADING_RE.test(lines[peek].trim());
    if (!isContinuation) break;
    items[items.length - 1] += `<br />${formatAskAiInline(lines[peek].trim())}`;
    i = peek + 1;
  }

  const tag = first.ordered ? 'ol' : 'ul';
  const start = first.ordered && first.start !== 1 ? ` start="${first.start}"` : '';
  return {
    html: `<${tag} class="s2-ask-md-list"${start}>${items.map((it) => `<li>${it}</li>`).join('')}</${tag}>`,
    next: i
  };
}

/**
 * XSS-safe Markdown → HTML for Ask AI answer bubbles.
 * Escapes HTML first, then formats headings, **bold**, inline `code`,
 * numbered/bulleted lists, and paragraphs. Links are deliberately unsupported.
 * @param {unknown} raw
 * @returns {string}
 */
export function formatAskAiMarkdown(raw) {
  const lines = escapeHtml(raw).split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const heading = HEADING_RE.exec(trimmed);
    if (heading) {
      const level = heading[1].length <= 2 ? 2 : 3;
      blocks.push(`<h${level} class="s2-ask-md-h${level}">${formatAskAiInline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }

    if (parseListItem(lines[i])) {
      const list = renderList(lines, i);
      blocks.push(list.html);
      i = list.next;
      continue;
    }

    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !HEADING_RE.test(lines[i].trim()) &&
      !parseListItem(lines[i])
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push(`<p class="s2-ask-md-p">${formatAskAiInline(para.join(' '))}</p>`);
  }

  return blocks.join('');
}

/**
 * Build a grounded plain-English answer from the live spec document.
 * @param {object|null|undefined} spec
 * @param {string} question
 * @returns {{ title: string, body: string, bullets: string[] }}
 */
export function answerSpecQuestion(spec, question) {
  const q = String(question || '').trim().toLowerCase();
  const title = spec?.title || 'This app';
  const brief = spec?.brief || {};
  const screens = Array.isArray(spec?.screens) ? spec.screens : [];
  const requirements = Array.isArray(spec?.requirements) ? spec.requirements : [];
  const tasks = Array.isArray(spec?.tasks) ? spec.tasks : [];
  const integrations = Array.isArray(spec?.integrations) ? spec.integrations : [];
  const architectureNodes = Array.isArray(spec?.architecture?.nodes) ? spec.architecture.nodes : [];
  const externalNodes = architectureNodes.filter((n) =>
    /external|integration|third|stripe|openai|sendgrid|slack|auth|email|analytics/i.test(
      `${n.layer || ''} ${n.label || ''} ${n.tech || ''} ${n.description || ''}`
    )
  );

  if (!spec) {
    return {
      title: 'No spec loaded',
      body: 'Load an example app or generate a Spec first, then ask again.',
      bullets: []
    };
  }

  if (/ask a developer|before hiring|interview|hire/i.test(q)) {
    const musts = requirements.filter((r) => /must/i.test(String(r.priority || ''))).slice(0, 4);
    const intNames = [
      ...integrations.map((i) => i.name || i.label),
      ...externalNodes.map((n) => n.label)
    ].filter(Boolean);
    return {
      title: 'Questions to ask before hiring',
      body: `Use this Spec for ${title} as the interview brief. Ask candidates how they would ship the must-have goals, which screen they would build first, and how they would handle the listed integrations — without inventing scope.`,
      bullets: [
        'Can you walk me through building the first screen from this Spec?',
        musts.length
          ? `How would you verify these must-haves: ${musts.map((r) => r.id || r.title).join(', ')}?`
          : 'How do you keep builds aligned with a written Spec?',
        intNames.length
          ? `Have you shipped with ${[...new Set(intNames)].slice(0, 3).join(', ')} before?`
          : 'Which third-party services would you add only when needed?',
        'How will you demo progress against the Build Plan each week?'
      ]
    };
  }

  if (/technical risk|biggest risk|risk in this plan|risky/i.test(q)) {
    const offline = /offline|sync|conflict|queue/i.test(
      JSON.stringify({ brief, requirements: requirements.slice(0, 8), screens: screens.slice(0, 6) })
    );
    const manyIntegrations = integrations.length + externalNodes.length >= 3;
    const manyScreens = screens.length >= 6;
    const risk =
      offline
        ? 'Offline sync and conflict handling'
        : manyIntegrations
          ? 'Third-party integration reliability'
          : manyScreens
            ? 'Scope creep across too many screens'
            : 'Unclear MVP boundaries';
    return {
      title: 'Biggest technical risk',
      body: `For ${title}, the biggest risk right now looks like: ${risk}. Keep the first release tight, prove one user journey end-to-end, and delay nice-to-haves.`,
      bullets: [
        risk,
        mustsHint(requirements),
        integrations.length || externalNodes.length
          ? `Integrations in plan: ${[...new Set([...integrations.map((i) => i.name), ...externalNodes.map((n) => n.label)].filter(Boolean))].slice(0, 5).join(', ')}`
          : 'No third-party services listed yet — add only what the MVP needs',
        tasks.length
          ? `${tasks.filter((t) => !/done|complete/i.test(String(t.status || ''))).length} unfinished build tasks`
          : 'Add a Build Plan so risk stays visible'
      ].filter(Boolean)
    };
  }

  if (/which screen|first screen/i.test(q)) {
    const first = screens[0];
    const mustLinked = requirements.find((r) => /must/i.test(String(r.priority || '')));
    const linkedScreen =
      screens.find((s) =>
        (s.requirementIds || []).some((id) => id === mustLinked?.id)
      ) || first;
    const pick = linkedScreen || first;
    if (!pick) {
      return {
        title: 'First screen to build',
        body: `${title} does not list screens yet. Add the primary user journey screen first (usually sign-in or the main home action).`,
        bullets: ['Use + Add Screen for the core user action', 'Link it to a must-have feature']
      };
    }
    return {
      title: 'Build this screen first',
      body: `Start with ${pick.id || 'the first screen'} · ${pick.name || pick.title || 'primary screen'}. It anchors the core user journey for ${title}.`,
      bullets: [
        `${pick.id || 'Screen'}: ${pick.name || pick.title || 'Primary screen'}`,
        pick.purpose || pick.description || 'Primary user action lives here',
        mustLinked ? `Tied to ${mustLinked.id}: ${mustLinked.title}` : 'Keep the first release to one happy path'
      ].filter(Boolean)
    };
  }

  if (/mvp scope|timeline|freelancer|estimate|how long|weeks?/i.test(q)) {
    const must = requirements.filter((r) => /must/i.test(String(r.priority || ''))).length;
    const nice = requirements.filter((r) => /nice|should|could/i.test(String(r.priority || ''))).length;
    const screenCount = screens.length;
    const intCount = integrations.length || externalNodes.length;
    const weeksLow = Math.max(2, Math.ceil((must || requirements.length || 3) / 2) + Math.ceil(screenCount / 4));
    const weeksHigh = weeksLow + Math.max(1, Math.ceil(nice / 2) + Math.ceil(intCount / 2));
    return {
      title: 'MVP scope & freelancer timeline',
      body: `For a focused MVP of ${title}, a rough rule of thumb is ${weeksLow}–${weeksHigh} weeks for one experienced freelancer. This is based only on the number of features, screens, and integrations in this Spec, so ask for a real quote before you commit.`,
      bullets: [
        `Must-have features: ${must || requirements.length}`,
        `Screens in plan: ${screenCount || 'not listed yet'}`,
        `Integrations: ${intCount}`,
        `Build tasks: ${tasks.length}`,
        'Ship one core journey first; park nice-to-haves for v1.1'
      ]
    };
  }

  if (/integrat|3rd|third|service|stripe|slack|email/i.test(q)) {
    const names = [
      ...integrations.map((i) => i.name || i.label),
      ...externalNodes.map((n) => n.label)
    ].filter(Boolean);
    const unique = [...new Set(names)];
    if (!unique.length) {
      return {
        title: 'Integrations in this plan',
        body: `${title} does not list third-party services yet. Use + Add Integration to name the services you need (payments, sign-in, email, AI, and so on).`,
        bullets: architectureNodes.slice(0, 4).map((n) => `${n.label}${n.tech ? ` (${n.tech})` : ''}`)
      };
    }
    return {
      title: 'Integrations in this plan',
      body: `${title} connects to these services based on the current Spec:`,
      bullets: unique.map((name) => {
        const detail =
          integrations.find((i) => (i.name || i.label) === name)?.purpose ||
          externalNodes.find((n) => n.label === name)?.description ||
          '';
        return detail ? `${name} — ${detail}` : name;
      })
    };
  }

  if (/mvp|first|build first|priority|start/i.test(q)) {
    const musts = requirements.filter((r) => /must/i.test(String(r.priority || '')));
    const ordered = (musts.length ? musts : requirements).slice(0, 5);
    const earlyTasks = tasks
      .filter((t) => !/done|complete/i.test(String(t.status || '')))
      .slice(0, 4);
    return {
      title: 'Build this first (MVP)',
      body: `For an MVP of ${title}, focus on the must-have goals and the earliest unfinished build steps.`,
      bullets: [
        ...ordered.map((r) => `${r.id}: ${r.title}`),
        ...earlyTasks.map((t) => `Next task — ${t.id}: ${t.title}`)
      ].slice(0, 8)
    };
  }

  if (/how many|count|screens|features|requirements|size/i.test(q)) {
    const must = requirements.filter((r) => /must/i.test(String(r.priority || ''))).length;
    const nice = requirements.filter((r) => /nice|should|could/i.test(String(r.priority || ''))).length;
    return {
      title: 'Plan size at a glance',
      body: `${title} currently includes ${screens.length} screen${screens.length === 1 ? '' : 's'} and ${requirements.length} feature${requirements.length === 1 ? '' : 's'} (requirements).`,
      bullets: [
        `Screens: ${screens.length}${screens.length ? ` — ${screens.map((s) => s.name || s.id).slice(0, 6).join(', ')}${screens.length > 6 ? '…' : ''}` : ''}`,
        `Features: ${requirements.length}${must ? ` (${must} must-have)` : ''}${nice ? ` · ${nice} nice-to-have` : ''}`,
        `Build tasks: ${tasks.length}`,
        `Integrations: ${integrations.length || externalNodes.length}`
      ]
    };
  }

  // Default / explain
  const value = brief.valueProposition || brief.coreValue || brief.vision || '';
  const problem = brief.problem || '';
  const users = brief.targetUsers || '';
  const goals = Array.isArray(brief.coreGoals) ? brief.coreGoals.slice(0, 5) : [];
  return {
    title: `What ${title} does`,
    body: [
      value || `${title} is described in this Spec as a product plan for non-technical builders.`,
      problem ? `Problem it solves: ${problem}` : '',
      users ? `Who it’s for: ${users}` : ''
    ]
      .filter(Boolean)
      .join(' '),
    bullets: [
      ...goals.map((g) => `Goal: ${g}`),
      screens.length ? `${screens.length} screens planned` : null,
      requirements.length ? `${requirements.length} features / requirements` : null
    ].filter(Boolean)
  };
}

function mustsHint(requirements) {
  const musts = requirements.filter((r) => /must/i.test(String(r.priority || '')));
  if (!musts.length) return 'Lock must-have features before coding starts';
  return `Protect must-haves first: ${musts
    .slice(0, 3)
    .map((r) => r.id || r.title)
    .join(', ')}`;
}

/**
 * Normalize a live API string answer (or local structured answer) for the panel.
 * @param {string|{ title?: string, body?: string, bullets?: string[] }|null|undefined} raw
 * @param {string} [question]
 * @returns {{ title: string, body: string, bullets: string[] } | null}
 */
export function normalizeAskAiAnswer(raw, question = '') {
  if (!raw) return null;
  if (typeof raw === 'object') {
    return {
      title: String(raw.title || 'Answer'),
      body: String(raw.body || ''),
      bullets: Array.isArray(raw.bullets) ? raw.bullets.map((b) => String(b)) : []
    };
  }
  const text = String(raw).trim();
  if (!text) return null;
  // Keep full Markdown (headings, lists, bold) so formatAskAiMarkdown can render it.
  return {
    title: question ? 'Answer' : 'Answer',
    body: text,
    bullets: []
  };
}

/**
 * @param {object|null} spec
 * @param {{
 *   question?: string,
 *   answer?: { title: string, body: string, bullets: string[] } | null,
 *   busy?: boolean,
 *   suggestedFollowUps?: string[],
 *   source?: string|null,
 *   readOnly?: boolean
 * }} [opts]
 */
export function renderAskAiHtml(spec, opts = {}) {
  const starters = ASK_AI_STARTERS.map((s) =>
    el(
      'button',
      {
        type: 'button',
        class: 's2-ask-chip',
        'data-action': 'ask-ai-starter',
        'data-starter-id': s.id,
        'data-testid': `ask-ai-starter-${s.id}`
      },
      escapeHtml(s.label)
    )
  ).join('');

  const followUps = Array.isArray(opts.suggestedFollowUps)
    ? opts.suggestedFollowUps.filter(Boolean).slice(0, 6)
    : [];
  const followUpHtml = followUps.length
    ? el('div', { class: 's2-ask-followups', 'data-testid': 'ask-ai-followups' }, [
        el('p', { class: 's2-kicker' }, 'Suggested follow-ups'),
        el(
          'div',
          { class: 's2-ask-followups__chips' },
          followUps.map((q, index) =>
            el(
              'button',
              {
                type: 'button',
                class: 's2-ask-chip s2-ask-followup-chip',
                'data-action': 'ask-ai-followup',
                'data-followup': q,
                'data-testid': `ask-ai-followup-${index}`
              },
              escapeHtml(q)
            )
          )
        )
      ])
    : '';

  const loadingHtml = opts.busy
    ? el('div', { class: 's2-ask-loading', 'data-testid': 'ask-ai-loading', role: 'status' }, [
        el('span', { class: 's2-ask-loading__dot' }, ''),
        el('span', { class: 's2-ask-loading__dot' }, ''),
        el('span', { class: 's2-ask-loading__dot' }, ''),
        el('span', { class: 's2-ask-loading__label' }, 'Thinking…')
      ])
    : '';

  const answerBodyHtml = formatAskAiMarkdown(opts.answer?.body || '');
  const answerBulletsHtml =
    Array.isArray(opts.answer?.bullets) && opts.answer.bullets.length
      ? el(
          'ul',
          { class: 's2-ask-answer__list' },
          opts.answer.bullets.map((b) => el('li', {}, formatAskAiInline(escapeHtml(b))))
        )
      : '';

  const answer = opts.answer
    ? el('article', { class: 's2-ask-answer', 'data-testid': 'ask-ai-answer' }, [
        el('div', { class: 's2-ask-answer__meta' }, [
          el('h3', { class: 's2-ask-answer__title' }, escapeHtml(opts.answer.title || 'Answer')),
          el('span', { class: 's2-ask-badge s2-ask-badge--inline', 'data-testid': 'ask-ai-readonly-badge' }, 'READ-ONLY')
        ]),
        el('div', { class: 's2-ask-answer__body', 'data-testid': 'ask-ai-answer-body' }, answerBodyHtml),
        answerBulletsHtml,
        followUpHtml
      ])
    : opts.busy
      ? loadingHtml
      : el('p', { class: 's2-muted s2-ask-placeholder', 'data-testid': 'ask-ai-placeholder' }, [
          'Pick a starter question or type your own. Answers stay read-only — they never edit this Spec.'
        ]);

  return el('section', { class: 's2-ask', 'aria-label': 'Ask AI', 'data-testid': 'ask-ai-panel' }, [
    el('div', { class: 's2-ask-banner', 'data-testid': 'ask-ai-banner', role: 'status' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'Read-Only AI Assistant'),
        el(
          'p',
          { class: 's2-ask-banner__text' },
          'Ask anything about this Spec in plain English. Asking questions here will never edit or overwrite your Spec.'
        )
      ]),
      el('span', { class: 's2-ask-badge', 'data-testid': 'ask-ai-banner-badge' }, 'READ-ONLY')
    ]),
    el('header', { class: 's2-section-header' }, [
      el('h2', { class: 's2-section-title' }, `Ask about ${escapeHtml(spec?.title || 'this Spec')}`),
      el(
        'p',
        { class: 's2-section-sub' },
        'Answers are grounded in the screens, features, integrations, and build plan currently loaded.'
      )
    ]),
    el('div', { class: 's2-ask-starters', 'data-testid': 'ask-ai-starters' }, starters),
    el(
      'form',
      {
        class: 's2-ask-form',
        'data-action': 'submit-ask-ai',
        'data-testid': 'ask-ai-form',
        novalidate: true
      },
      [
        el('label', { class: 's2-field' }, [
          el('span', {}, 'Your question'),
          el('textarea', {
            name: 'question',
            rows: '3',
            placeholder: 'e.g. What should customers do on the first screen?',
            'data-testid': 'ask-ai-input'
          }, escapeHtml(opts.question || ''))
        ]),
        el('footer', { class: 's2-ask-form__footer' }, [
          el(
            'button',
            {
              type: 'submit',
              class: 's2-btn s2-btn-primary',
              'data-testid': 'ask-ai-send',
              disabled: opts.busy ? true : undefined
            },
            opts.busy ? 'Thinking…' : 'Send'
          )
        ])
      ]
    ),
    opts.busy && opts.answer ? loadingHtml : '',
    answer
  ]);
}

/**
 * Resolve a starter chip into a full question string.
 * @param {string} starterId
 */
export function starterQuestionText(starterId) {
  return ASK_AI_STARTERS.find((s) => s.id === starterId)?.label || '';
}
