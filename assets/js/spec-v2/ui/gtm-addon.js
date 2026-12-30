/**
 * Launch & Marketing plan — visual, actionable dashboard for non-technical founders.
 * (Module id kept as gtm-addon for import/test compatibility.)
 */

import { el, escapeHtml } from './dom.js?v=20261228c';

const CHANNEL_BUCKETS = [
  {
    id: 'organic',
    title: 'Organic / Content',
    hint: 'Write, post, and publish so the right people find you',
    match:
      /content|seo|geo|linkedin|twitter|blog|organic|founder|narrative|write|publish|instagram|tiktok|reel|thread|builds?-in-public/i
  },
  {
    id: 'communities',
    title: 'Communities',
    hint: 'Show up where your buyers already hang out',
    match:
      /community|communities|indie|product hunt|discord|slack|reddit|forum|hackers|whatsapp|facebook group|buy\/sell|hacker news/i
  },
  {
    id: 'partners',
    title: 'Partnerships / Ads',
    hint: 'Borrow trust — partners, coaches, and paid reach',
    match:
      /partner|ads?|coach|accelerator|paid|sponsor|affiliate|instructor|influencer|newsletter|intro|pilot rollout|warm contact/i
  }
];

const CHANNEL_STARTERS = Object.freeze({
  organic: 'Publish one short post this week that shows the core happy path',
  communities: 'Join one community where your buyers hang out and offer a free pilot',
  partners: 'Ask 3 warm contacts for intros or a co-marketing shoutout'
});

/**
 * @param {string[]} channels
 */
export function bucketChannels(channels = []) {
  const lists = {
    organic: [],
    communities: [],
    partners: []
  };
  const used = new Set();
  for (const raw of channels) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const hit = CHANNEL_BUCKETS.find((b) => b.match.test(text));
    const id = hit?.id || 'organic';
    lists[id].push(text);
    used.add(text.toLowerCase());
  }

  // Fill empty buckets with unused channel text only — never duplicate WhatsApp / same line.
  const fillEmpty = (id, preferredIndex) => {
    if (lists[id].length) return;
    const preferred = String(channels[preferredIndex] || '').trim();
    if (preferred && !used.has(preferred.toLowerCase())) {
      lists[id].push(preferred);
      used.add(preferred.toLowerCase());
      return;
    }
    const unused = channels
      .map((c) => String(c || '').trim())
      .find((c) => c && !used.has(c.toLowerCase()));
    if (unused) {
      lists[id].push(unused);
      used.add(unused.toLowerCase());
      return;
    }
    lists[id].push(CHANNEL_STARTERS[id]);
  };

  fillEmpty('organic', 0);
  fillEmpty('communities', 1);
  fillEmpty('partners', 2);

  return CHANNEL_BUCKETS.map((b) => ({
    ...b,
    actions: lists[b.id].slice(0, 3)
  }));
}

/**
 * Rewrite overly technical checklist copy into founder-friendly language.
 * @param {string} text
 */
export function founderFriendlyChecklistCopy(text) {
  const raw = String(text || '').trim();
  if (!raw) return raw;
  if (/Publish API token docs on \/pages\/spec-v2\.html example/i.test(raw)) {
    return 'Share your live interactive spec link with your first 5 beta testers for feedback';
  }
  if (/Ship public lead-form token docs/i.test(raw)) {
    return 'Share a simple signup link so early customers can try the product';
  }
  return raw;
}

/**
 * Stable checklist item id — prefers canonical item.id, else deterministic phase key/slug.
 * @param {object|string} item
 * @param {number} phaseIndex
 * @param {number} itemIndex
 */
export function checklistItemId(item, phaseIndex, itemIndex) {
  if (item && typeof item === 'object') {
    const explicit = String(item.id || '').trim();
    if (explicit) return explicit;
    const label = String(item.label || item.title || item.text || '').trim();
    if (label) {
      const slug = label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      if (slug) return `phase-${phaseIndex}-${slug}`;
    }
  }
  return `phase-${phaseIndex}-${itemIndex}`;
}

/**
 * Normalize one checklist row into { id, label, done }.
 * @param {object|string} raw
 * @param {number} phaseIndex
 * @param {number} itemIndex
 */
function normalizeChecklistItem(raw, phaseIndex, itemIndex) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const label = founderFriendlyChecklistCopy(
      raw.label || raw.title || raw.text || raw.goal || raw.tactic || ''
    );
    return {
      id: checklistItemId(raw, phaseIndex, itemIndex),
      label: label || `Checklist item ${itemIndex + 1}`,
      done: Boolean(raw.done)
    };
  }
  const label = founderFriendlyChecklistCopy(raw);
  return {
    id: checklistItemId(null, phaseIndex, itemIndex),
    label: label || `Checklist item ${itemIndex + 1}`,
    done: false
  };
}

/**
 * Map launch phases into Pre-Launch → Launch Day → First 100 Users.
 * Prefers structured `launchChecklist` rows (with stable ids + done) when provided.
 * @param {Array<object>} launchPlan
 * @param {{ launchChecklist?: Array<object> }} [opts]
 */
export function normalizeLaunchChecklist(launchPlan = [], opts = {}) {
  const labels = ['Pre-Launch', 'Launch Day', 'First 100 Users'];
  const structured = Array.isArray(opts.launchChecklist) ? opts.launchChecklist : null;

  // Founder / persisted checklist rows: group by phase order.
  if (structured && structured.length && structured.every((row) => row && typeof row === 'object')) {
    const phaseNames = [];
    for (const row of structured) {
      const phase = String(row.phase || 'Custom');
      if (!phaseNames.includes(phase)) phaseNames.push(phase);
    }
    while (phaseNames.length < 3) phaseNames.push(labels[phaseNames.length]);
    return labels.map((label, index) => {
      const phaseName = phaseNames[index] || label;
      const rows = structured.filter((row) => String(row.phase || 'Custom') === phaseName);
      const items = rows.map((row, i) => normalizeChecklistItem(row, index, i));
      if (!items.length) {
        items.push(
          normalizeChecklistItem(
            index === 0
              ? 'Finalize positioning and demo assets'
              : index === 1
                ? 'Announce launch to your warm audience'
                : 'Onboard early users and collect feedback',
            index,
            0
          )
        );
      }
      return { id: `phase-${index}`, label, items: items.slice(0, 6) };
    });
  }

  const phases = Array.isArray(launchPlan) ? launchPlan : [];
  return labels.map((label, index) => {
    const phase = phases[index] || {};
    const rawItems = [
      ...(Array.isArray(phase.goals) ? phase.goals : []),
      ...(Array.isArray(phase.tactics) ? phase.tactics : [])
    ].filter(Boolean);
    if (!rawItems.length) {
      rawItems.push(
        index === 0
          ? 'Finalize positioning and demo assets'
          : index === 1
            ? 'Announce launch to your warm audience'
            : 'Onboard early users and collect feedback'
      );
    }
    const items = rawItems.slice(0, 6).map((raw, i) => normalizeChecklistItem(raw, index, i));
    return {
      id: `phase-${index}`,
      label,
      items
    };
  });
}

/**
 * @param {object|null|undefined} goToMarket
 * @param {{
 *   busy?: boolean,
 *   source?: string|null,
 *   checked?: Record<string, boolean>
 * }} [opts]
 */
export function renderGtmAddonHtml(goToMarket = null, opts = {}) {
  if (!goToMarket) {
    return el('section', { class: 's2-gtm s2-gtm-empty s2-launch', 'data-testid': 'launch-marketing' }, [
      el('article', { class: 's2-gtm-card s2-launch-empty-card' }, [
        el('p', { class: 's2-kicker' }, 'Launch & Marketing'),
        el('h2', { class: 's2-section-title' }, 'Build your launch plan'),
        el(
          'p',
          { class: 's2-section-sub' },
          'Generate a clear audience, pitch, channels, and checklist for this Spec — written for founders, not marketers.'
        ),
        el(
          'button',
          {
            type: 'button',
            class: 's2-btn s2-btn-primary',
            'data-action': 'generate-gtm',
            'data-testid': 'generate-launch-plan',
            disabled: opts.busy ? true : undefined
          },
          opts.busy ? 'Generating…' : 'Generate Launch & Marketing Plan'
        )
      ])
    ]);
  }

  const icp = goToMarket.icp && typeof goToMarket.icp === 'object' ? goToMarket.icp : null;
  const channels = Array.isArray(goToMarket.channels) ? goToMarket.channels : [];
  const pillars = Array.isArray(goToMarket.geoSeo?.contentPillars)
    ? goToMarket.geoSeo.contentPillars
    : [];
  const hooks = [goToMarket.positioning, ...pillars].filter(Boolean).slice(0, 4);
  const buckets = bucketChannels(channels);
  const structuredChecklist =
    Array.isArray(opts.launchChecklist)
      ? opts.launchChecklist
      : Array.isArray(goToMarket.launchChecklist)
        ? goToMarket.launchChecklist
        : Array.isArray(goToMarket.gtm?.launchChecklist)
          ? goToMarket.gtm.launchChecklist
          : null;
  const checklist = normalizeLaunchChecklist(goToMarket.launchPlan || [], {
    launchChecklist: structuredChecklist || undefined
  });
  const checked = opts.checked && typeof opts.checked === 'object' ? opts.checked : {};
  const allItems = checklist.flatMap((phase) => phase.items);
  const doneCount = allItems.filter((item) => {
    if (checked[item.id] === true) return true;
    if (checked[item.id] === false) return false;
    return Boolean(item.done);
  }).length;
  const progress = allItems.length ? Math.round((doneCount / allItems.length) * 100) : 0;

  const audienceCard = el('article', { class: 's2-launch-card', 'data-testid': 'gtm-icp' }, [
    el('p', { class: 's2-kicker' }, 'Who It’s For'),
    el('h3', { class: 's2-launch-card__title' }, 'Target Audience'),
    icp?.title
      ? el('p', { class: 's2-launch-card__lead' }, escapeHtml(icp.title))
      : el('p', { class: 's2-muted' }, 'Audience details appear after you generate a plan.'),
    icp?.buyerPersona
      ? el('p', {}, [
          el('span', { class: 's2-kicker' }, 'Buyer persona'),
          el('span', {}, ` ${escapeHtml(icp.buyerPersona)}`)
        ])
      : '',
    Array.isArray(icp?.firmographics) && icp.firmographics.length
      ? el(
          'ul',
          { class: 's2-launch-list' },
          icp.firmographics.map((f) => el('li', {}, escapeHtml(f)))
        )
      : ''
  ]);

  const pitchCard = el('article', { class: 's2-launch-card', 'data-testid': 'launch-pitch' }, [
    el('p', { class: 's2-kicker' }, 'Core Value Pitch'),
    el('h3', { class: 's2-launch-card__title' }, 'One-Liner & Hooks'),
    el(
      'p',
      { class: 's2-launch-card__lead' },
      escapeHtml(goToMarket.positioning || 'Add a clear one-liner that says who it’s for and why it wins.')
    ),
    hooks.length
      ? el(
          'ul',
          { class: 's2-launch-list' },
          hooks.slice(1).map((h) => el('li', {}, escapeHtml(h)))
        )
      : ''
  ]);

  const channelCards = buckets
    .map((bucket) =>
      el('article', { class: 's2-launch-channel', 'data-testid': `launch-channel-${bucket.id}` }, [
        el('p', { class: 's2-kicker' }, 'Channel'),
        el('h3', {}, escapeHtml(bucket.title)),
        el('p', { class: 's2-muted' }, escapeHtml(bucket.hint)),
        el(
          'ul',
          { class: 's2-launch-list' },
          (bucket.actions.length
            ? bucket.actions
            : [`Pick one first-week action for ${bucket.title}`]
          ).map((a) => el('li', {}, escapeHtml(a)))
        )
      ])
    )
    .join('');

  const checklistHtml = checklist
    .map((phase) => {
      const items = phase.items
        .map((item) => {
          const key = item.id;
          const isChecked =
            checked[key] === true ? true : checked[key] === false ? false : Boolean(item.done);
          return el('label', { class: `s2-launch-check${isChecked ? ' is-done' : ''}` }, [
            el('input', {
              type: 'checkbox',
              'data-action': 'toggle-launch-check',
              'data-check-key': key,
              'data-item-id': key,
              'data-testid': `launch-check-${key}`,
              checked: isChecked ? true : undefined
            }),
            el('span', {}, escapeHtml(item.label || item))
          ]);
        })
        .join('');
      return el('article', { class: 's2-launch-phase', 'data-testid': `launch-phase-${phase.id}` }, [
        el('h3', {}, escapeHtml(phase.label)),
        el('div', { class: 's2-launch-check-list' }, items)
      ]);
    })
    .join('');

  const showRefresh = opts.showRefresh !== false;
  const sourceRaw = String(opts.source || '').trim();
  // Never show "Source: generated" — it adds no value for visitors.
  const sourceLine =
    sourceRaw && opts.showSource !== false && !/^generated$/i.test(sourceRaw)
      ? el('p', { class: 's2-muted', 'data-testid': 'launch-source' }, `Source: ${escapeHtml(sourceRaw)}`)
      : '';
  const refreshButton = showRefresh
    ? el(
        'button',
        {
          type: 'button',
          class: 's2-btn s2-btn-ghost',
          'data-action': 'generate-gtm',
          'data-testid': 'refresh-launch-plan',
          disabled: opts.busy ? true : undefined
        },
        opts.busy ? 'Refreshing…' : 'Refresh Plan'
      )
    : '';

  return el('section', { class: 's2-gtm s2-launch', 'data-testid': 'launch-marketing' }, [
    el('header', { class: 's2-section-header s2-section-header-row' }, [
      el('div', {}, [
        el('p', { class: 's2-kicker' }, 'Launch & Marketing'),
        el('h2', { class: 's2-section-title' }, 'Go-To-Market Plan'),
        el(
          'p',
          { class: 's2-section-sub' },
          'Audience, pitch, channels, and a checklist you can actually tick off.'
        ),
        sourceLine
      ]),
      refreshButton
    ]),
    el('div', { class: 's2-launch-hero-grid' }, [audienceCard, pitchCard]),
    el('div', { class: 's2-launch-channels' }, [
      el('header', { class: 's2-section-header' }, [
        el('h3', { class: 's2-section-title' }, 'Acquisition Channels'),
        el('p', { class: 's2-section-sub' }, 'Three places to start in week one — concrete actions, not buzzwords.')
      ]),
      el('div', { class: 's2-launch-channel-grid s2-gtm-grid' }, channelCards)
    ]),
    el('div', { class: 's2-launch-checklist', 'data-testid': 'launch-checklist' }, [
      el('header', { class: 's2-section-header s2-section-header-row' }, [
        el('div', {}, [
          el('h3', { class: 's2-section-title' }, 'Interactive Launch Checklist'),
          el('p', { class: 's2-section-sub' }, 'Pre-Launch → Launch Day → First 100 Users')
        ]),
        el('div', { class: 's2-launch-progress', 'data-testid': 'launch-progress' }, [
          el('span', { class: 's2-launch-progress__label' }, `${progress}% complete`),
          el(
            'div',
            {
              class: 's2-launch-progress__bar',
              role: 'progressbar',
              'aria-valuenow': String(progress),
              'aria-valuemin': '0',
              'aria-valuemax': '100'
            },
            el('span', { style: `width:${progress}%` }, '')
          )
        ])
      ]),
      el('div', { class: 's2-launch-phase-grid' }, checklistHtml)
    ]),
    renderLaunchDetailLists(goToMarket, pillars, checklist)
  ]);
}

/**
 * Headed short lists for search terms, content pillars, and tactics.
 * @param {object} goToMarket
 * @param {string[]} pillars
 */
function normalizeLaunchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Checklist item labels already cover the launch plan — hide the tactics list
 * when every tactic is already present there.
 * @param {string[]} tactics
 * @param {{ items?: { label?: string }[] }[]} checklistPhases
 */
function tacticsAlreadyInChecklist(tactics, checklistPhases = []) {
  if (!tactics.length) return true;
  const checkTexts = new Set(
    (Array.isArray(checklistPhases) ? checklistPhases : [])
      .flatMap((phase) => phase.items || [])
      .map((item) => normalizeLaunchText(item.label || item))
      .filter(Boolean)
  );
  if (!checkTexts.size) return false;
  return tactics.every((tactic) => checkTexts.has(normalizeLaunchText(tactic)));
}

function renderLaunchDetailLists(goToMarket, pillars, checklistPhases = []) {
  const queries = Array.isArray(goToMarket?.geoSeo?.primaryQueries)
    ? goToMarket.geoSeo.primaryQueries.map((q) => String(q || '').trim()).filter(Boolean)
    : [];
  const pillarItems = (Array.isArray(pillars) ? pillars : [])
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  const tactics = (Array.isArray(goToMarket?.launchPlan) ? goToMarket.launchPlan : [])
    .flatMap((phase) => (Array.isArray(phase?.tactics) ? phase.tactics : []))
    .map((t) => founderFriendlyChecklistCopy(t))
    .filter(Boolean);
  const showTactics = !tacticsAlreadyInChecklist(tactics, checklistPhases);

  const block = (title, items, testId) => {
    if (!items.length) return '';
    return el('article', { class: 's2-launch-card', 'data-testid': testId }, [
      el('h3', { class: 's2-launch-card__title' }, title),
      el(
        'ul',
        { class: 's2-launch-list' },
        items.map((item) => el('li', {}, escapeHtml(item)))
      )
    ]);
  };

  const cards = [
    block('Search terms', queries, 'launch-search-terms'),
    block('Content pillars', pillarItems, 'launch-content-pillars'),
    showTactics ? block('Launch tactics', tactics, 'launch-tactics') : ''
  ].filter(Boolean);
  if (!cards.length) return '';
  return el('div', { class: 's2-launch-detail-lists', 'data-testid': 'launch-detail-lists' }, cards);
}

/**
 * Whether GTM should stay collapsed by default.
 * @param {object|null|undefined} goToMarket
 */
export function isGtmOptionalHidden(goToMarket) {
  return goToMarket == null;
}

/**
 * Restore Launch & Marketing checkbox state after F5 / shared reload.
 * Prefers `specV2.checklistState` (UI keys like phase-0-1), then mirrors
 * from `gtm.launchChecklist[].done` / `goToMarket.checklistState`.
 *
 * @param {object|null|undefined} spec
 * @returns {Record<string, boolean>}
 */
export function hydrateLaunchChecksFromSpec(spec) {
  /** @type {Record<string, boolean>} */
  const out = {};
  if (!spec || typeof spec !== 'object') return out;

  const applyState = (state) => {
    if (!state || typeof state !== 'object') return;
    for (const [key, value] of Object.entries(state)) {
      if (!key) continue;
      out[key] = Boolean(value);
    }
  };

  applyState(spec.checklistState);
  applyState(spec.goToMarket?.checklistState);
  applyState(spec.gtm?.checklistState);

  const checklist = Array.isArray(spec.gtm?.launchChecklist)
    ? spec.gtm.launchChecklist
    : Array.isArray(spec.goToMarket?.launchChecklist)
      ? spec.goToMarket.launchChecklist
      : [];

  // Map founder checklist rows onto UI phase keys when checklistState is sparse.
  const phases = [];
  for (const item of checklist) {
    const phase = String(item?.phase || 'Custom');
    if (!phases.includes(phase)) phases.push(phase);
  }
  const phaseCounters = Object.fromEntries(phases.map((p) => [p, 0]));
  for (const item of checklist) {
    if (!item || typeof item !== 'object') continue;
    const phase = String(item.phase || 'Custom');
    const phaseIndex = phases.indexOf(phase);
    const itemIndex = phaseCounters[phase] || 0;
    phaseCounters[phase] = itemIndex + 1;
    const phaseKey = `phase-${phaseIndex}-${itemIndex}`;
    if (item.done === true) {
      out[phaseKey] = true;
      if (item.id) out[String(item.id)] = true;
    } else if (item.done === false) {
      if (out[phaseKey] === undefined) out[phaseKey] = false;
      if (item.id && out[String(item.id)] === undefined) out[String(item.id)] = false;
    }
  }

  return out;
}
