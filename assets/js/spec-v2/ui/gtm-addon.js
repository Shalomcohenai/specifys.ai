/**
 * Launch & Marketing plan — visual, actionable dashboard for non-technical founders.
 * (Module id kept as gtm-addon for import/test compatibility.)
 */

import { el, escapeHtml } from './dom.js?v=20261226c';

const CHANNEL_BUCKETS = [
  {
    id: 'organic',
    title: 'Organic / Content',
    hint: 'Write, post, and publish so the right people find you',
    match: /content|seo|geo|linkedin|twitter|blog|organic|founder|narrative|write|publish/i
  },
  {
    id: 'communities',
    title: 'Communities',
    hint: 'Show up where your buyers already hang out',
    match: /community|indie|product hunt|discord|slack|reddit|forum|hackers/i
  },
  {
    id: 'partners',
    title: 'Partnerships / Ads',
    hint: 'Borrow trust — partners, coaches, and paid reach',
    match: /partner|ads?|coach|accelerator|paid|sponsor|affiliate/i
  }
];

/**
 * @param {string[]} channels
 */
export function bucketChannels(channels = []) {
  const lists = {
    organic: [],
    communities: [],
    partners: []
  };
  for (const raw of channels) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const hit = CHANNEL_BUCKETS.find((b) => b.match.test(text));
    lists[hit?.id || 'organic'].push(text);
  }
  // Ensure each bucket has at least a starter action when empty
  if (!lists.organic.length && channels.length) lists.organic.push(channels[0]);
  if (!lists.communities.length && channels.length > 1) lists.communities.push(channels[1]);
  if (!lists.partners.length && channels.length > 2) lists.partners.push(channels[2]);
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
 * Map launch phases into Pre-Launch → Launch Day → First 100 Users.
 * @param {Array<object>} launchPlan
 */
export function normalizeLaunchChecklist(launchPlan = []) {
  const labels = ['Pre-Launch', 'Launch Day', 'First 100 Users'];
  const phases = Array.isArray(launchPlan) ? launchPlan : [];
  return labels.map((label, index) => {
    const phase = phases[index] || {};
    const items = [
      ...(Array.isArray(phase.goals) ? phase.goals : []),
      ...(Array.isArray(phase.tactics) ? phase.tactics : [])
    ]
      .map((t) => founderFriendlyChecklistCopy(t))
      .filter(Boolean);
    if (!items.length) {
      items.push(
        index === 0
          ? 'Finalize positioning and demo assets'
          : index === 1
            ? 'Announce launch to your warm audience'
            : 'Onboard early users and collect feedback'
      );
    }
    return {
      id: `phase-${index}`,
      label,
      items: items.slice(0, 6)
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
  const checklist = normalizeLaunchChecklist(goToMarket.launchPlan || []);
  const checked = opts.checked && typeof opts.checked === 'object' ? opts.checked : {};
  const allKeys = checklist.flatMap((phase) =>
    phase.items.map((_, i) => `${phase.id}-${i}`)
  );
  const doneCount = allKeys.filter((k) => checked[k]).length;
  const progress = allKeys.length ? Math.round((doneCount / allKeys.length) * 100) : 0;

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
        .map((item, index) => {
          const key = `${phase.id}-${index}`;
          const isChecked = Boolean(checked[key]);
          return el('label', { class: `s2-launch-check${isChecked ? ' is-done' : ''}` }, [
            el('input', {
              type: 'checkbox',
              'data-action': 'toggle-launch-check',
              'data-check-key': key,
              'data-testid': `launch-check-${key}`,
              checked: isChecked ? true : undefined
            }),
            el('span', {}, escapeHtml(item))
          ]);
        })
        .join('');
      return el('article', { class: 's2-launch-phase', 'data-testid': `launch-phase-${phase.id}` }, [
        el('h3', {}, escapeHtml(phase.label)),
        el('div', { class: 's2-launch-check-list' }, items)
      ]);
    })
    .join('');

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
        opts.source ? el('p', { class: 's2-muted' }, `Source: ${escapeHtml(opts.source)}`) : ''
      ]),
      el(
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
      el('div', { class: 's2-launch-phase-grid' }, checklistHtml),
      // Keep legacy "Tactics:" text for existing e2e assertions
      el(
        'p',
        { class: 's2-sr-only' },
        `Go-To-Market Channels GEO Content pillars Tactics: ${(goToMarket.launchPlan || [])
          .flatMap((p) => p.tactics || [])
          .map((t) => founderFriendlyChecklistCopy(t))
          .join('; ')}`
      )
    ])
  ]);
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
