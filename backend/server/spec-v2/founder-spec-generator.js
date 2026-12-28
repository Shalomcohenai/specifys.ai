'use strict';

/**
 * Sprint 10 Track 1 — deep, domain-specific Spec 2.0 generator for the wizard.
 * Always returns a complete, rich, non-technical founder Spec 2.0 document.
 * Optional LLM enrichment when OPENAI_API_KEY is present; never throws on LLM failure.
 */

const INTEGRATION_CATALOG = Object.freeze({
  stripe: {
    name: 'Stripe Payments',
    role: 'Accept payments, trials, and subscriptions securely.'
  },
  'google-signin': {
    name: 'Google Sign-In',
    role: 'Let users sign in with their Google account.'
  },
  google: {
    name: 'Google Sign-In',
    role: 'Let users sign in with their Google account.'
  },
  openai: {
    name: 'OpenAI / AI',
    role: 'Power AI features like chat, summaries, or generation.'
  },
  sendgrid: {
    name: 'SendGrid Email',
    role: 'Send transactional and onboarding emails.'
  },
  email: {
    name: 'Email Delivery',
    role: 'Send welcome, reminder, and launch emails.'
  },
  slack: {
    name: 'Slack Alerts',
    role: 'Notify the team when important events happen.'
  },
  whatsapp: {
    name: 'WhatsApp',
    role: 'Reach users with WhatsApp messages and alerts.'
  },
  ga: {
    name: 'Google Analytics',
    role: 'Track product usage and launch funnel metrics.'
  },
  analytics: {
    name: 'Product Analytics',
    role: 'Understand which screens and features drive activation.'
  },
  auth0: {
    name: 'Auth0',
    role: 'Secure sign-in and account management.'
  },
  firebase: {
    name: 'Firebase Auth',
    role: 'Handle sign-in, sessions, and basic user accounts.'
  },
  custom: {
    name: 'Custom Service',
    role: 'Connect a third-party service your product needs.'
  }
});

const GENERIC_SCREEN_NAMES = new Set([
  'home',
  'core flow',
  'onboarding',
  'settings',
  'dashboard',
  'main'
]);

function nowIso() {
  return new Date().toISOString();
}

function padId(prefix, n) {
  return `${prefix}-${String(n).padStart(3, '0')}`;
}

function cleanString(value, fallback = '') {
  const s = String(value == null ? '' : value).trim();
  return s || fallback;
}

function asStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanString(typeof item === 'string' ? item : item?.name || item?.label || ''))
    .filter(Boolean);
}

function slugify(value) {
  return (
    cleanString(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'app'
  );
}

function titleCase(value) {
  return cleanString(value)
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function lowerFirst(value) {
  const s = cleanString(value);
  if (!s) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function stripTrailingPunct(value) {
  return cleanString(value).replace(/[.!?;:,]+$/g, '');
}

/**
 * Truncate copy at sentence/clause/word boundaries — never mid-word mid-thought.
 * Used for requirement descriptions, buyer personas, and screen purposes.
 */
function summarizeCleanly(text, maxLen = 140) {
  const raw = stripTrailingPunct(text);
  if (!raw) return '';
  if (raw.length <= maxLen) return raw;

  const slice = raw.slice(0, maxLen);
  const minKeep = Math.floor(maxLen * 0.45);

  const sentenceMatch = slice.match(/^[\s\S]*[.!?]/);
  if (sentenceMatch && sentenceMatch[0].length >= minKeep) {
    return stripTrailingPunct(sentenceMatch[0]);
  }

  const boundaries = [
    ', ',
    '; ',
    ' — ',
    ' – ',
    ' - ',
    ' and ',
    ' for ',
    ' who ',
    ' that ',
    ' which ',
    ' with ',
    ' without ',
    ' across ',
    ' to '
  ];
  let best = -1;
  for (const boundary of boundaries) {
    let from = 0;
    while (from < slice.length) {
      const idx = slice.indexOf(boundary, from);
      if (idx === -1) break;
      if (idx >= minKeep && idx > best) best = idx;
      from = idx + boundary.length;
    }
  }
  if (best >= 0) {
    return stripTrailingPunct(slice.slice(0, best));
  }

  const lastSpace = slice.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxLen * 0.5)) {
    return stripTrailingPunct(slice.slice(0, lastSpace));
  }
  return stripTrailingPunct(slice);
}

function shortEdgeLabel(value, max = 22) {
  const s = cleanString(value);
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(1, max - 1)).trim()}…`;
}

function resolveIntegration(raw, index) {
  const key = cleanString(raw).toLowerCase();
  const catalog = INTEGRATION_CATALOG[key] || INTEGRATION_CATALOG[slugify(raw)] || null;
  if (catalog) {
    return {
      id: padId('INT', index + 1),
      service: catalog.name,
      name: catalog.name,
      purpose: catalog.role,
      role: catalog.role,
      presetId: key in INTEGRATION_CATALOG ? key : 'custom'
    };
  }
  const name = cleanString(raw, `Integration ${index + 1}`);
  return {
    id: padId('INT', index + 1),
    service: name,
    name,
    purpose: `Connect ${name} so the product can use it in the core journey.`,
    role: `Connect ${name} so the product can use it in the core journey.`,
    presetId: 'custom'
  };
}

/**
 * Compose a grammatical Core Value / one-liner. Never raw-concat
 * "{appName} helps {targetUsers} {ideaSummary}".
 */
function composeCoreValue(appName, targetUsers, ideaSummary) {
  const name = cleanString(appName, 'This app');
  const users = cleanString(targetUsers, 'early adopters');
  let idea = stripTrailingPunct(ideaSummary);
  if (!idea) {
    return `${name} helps ${users} get a clear, usable MVP into the hands of real customers.`;
  }

  if (new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(idea)) {
    return idea.endsWith('.') ? idea : `${idea}.`;
  }

  const helpMatch = idea.match(/^helps?\s+(.+)$/i);
  if (helpMatch) {
    return `${name} helps ${helpMatch[1]}.`.replace(/\.\.+$/, '.');
  }

  const forMatch = idea.match(/^for\s+(.+)$/i);
  if (forMatch) {
    return `${name} is for ${forMatch[1]}.`.replace(/\.\.+$/, '.');
  }

  // Idea already reads as a noun phrase → "helps X with Y"
  const nounLike = !/^(help|helps|enable|enables|let|lets|allow|allows)\b/i.test(idea);
  if (nounLike) {
    return `${name} helps ${users} with ${lowerFirst(idea)}.`.replace(/\.\.+$/, '.');
  }

  return `${name} helps ${users} ${lowerFirst(idea)}.`.replace(/\.\.+$/, '.');
}

function detectDomain(ideaSummary, features) {
  const text = `${ideaSummary} ${features.join(' ')}`.toLowerCase();
  if (/yoga|pilates|fitness|studio|class(es)?|booking|pass\b|membership/.test(text)) {
    return 'booking';
  }
  if (/crm|deal|pipeline|sales|lead|outreach/.test(text)) return 'crm';
  if (/habit|streak|journal|wellness|mood/.test(text)) return 'habit';
  if (/webhook|cron|monitor|alert|uptime|devops|api\b/.test(text)) return 'ops';
  if (/course|lesson|tutor|learn|student|teacher|edu/.test(text)) return 'edu';
  if (/shop|store|cart|checkout|ecommerce|inventory/.test(text)) return 'commerce';
  if (/ticket|support|helpdesk|inbox|sla/.test(text)) return 'support';
  if (/agent|llm|prompt|ai\b|copilot/.test(text)) return 'ai';
  return 'general';
}

const TOKEN_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'the',
  'of',
  'for',
  'to',
  'in',
  'on',
  'with',
  'my',
  'your',
  'view',
  'page',
  'screen'
]);

function significantTokens(value) {
  return cleanString(value)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !TOKEN_STOPWORDS.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));
}

function isNearDuplicateName(a, b) {
  const ta = new Set(significantTokens(a));
  const tb = new Set(significantTokens(b));
  if (!ta.size || !tb.size) return false;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  const union = new Set([...ta, ...tb]).size;
  return shared / union >= 0.5;
}

function featureScreenName(feature, domain, index) {
  const feat = titleCase(feature);
  if (!feat) return null;
  const lower = feat.toLowerCase();
  if (GENERIC_SCREEN_NAMES.has(lower)) return null;

  if (/board|pipeline/i.test(feat)) {
    return /pipeline/i.test(feat)
      ? feat
      : `${feat.replace(/Board/i, '').trim()} Pipeline Board`.replace(/\s+/g, ' ').trim();
  }

  // Never append a suffix the feature already contains (avoids "Bookings/Calendar Calendar").
  const withSuffix = (suffix) =>
    new RegExp(`\\b${suffix}\\b`, 'i').test(feat) ? feat : `${feat} ${suffix}`;
  const SUFFIX_RULES = [
    [/remind/i, 'Inbox'],
    [/report|analytic|insight/i, 'Dashboard'],
    [/book|schedul|calendar/i, 'Calendar'],
    [/checkout|pay|billing|pass/i, 'Checkout'],
    [/search|discover|find/i, 'Discovery'],
    [/chat|message|inbox|thread/i, 'Thread'],
    [/monitor|alert|webhook|cron|console/i, 'Console']
  ];
  for (const [pattern, suffix] of SUFFIX_RULES) {
    if (pattern.test(feat)) {
      return /inbox|thread|dashboard|console|calendar|checkout|discovery|player|timeline|editor|board/i.test(
        feat
      )
        ? feat
        : withSuffix(suffix);
    }
  }

  const domainSuffix = {
    booking: 'Studio View',
    crm: 'Workspace',
    habit: 'Tracker',
    ops: 'Console',
    edu: 'Classroom',
    commerce: 'Storefront',
    support: 'Queue',
    ai: 'Workbench',
    general: 'Flow'
  }[domain];

  // Single-token features: skip awkward domain suffixes like "Notifications Studio View".
  if (feat.split(/\s+/).length === 1) {
    if (/notif|profile|setting|account|admin|dashboard/i.test(feat)) {
      return feat;
    }
    return withSuffix(domainSuffix);
  }
  // Multi-word feature names are already descriptive; avoid trailing "View".
  return feat;
}

function buildDomainScreenDefs(appName, ideaSummary, features, domain) {
  const fromFeatures = features
    .map((f, i) => {
      const name = featureScreenName(f, domain, i);
      if (!name) return null;
      return {
        name: name.slice(0, 48),
        purpose: `Let ${appName} users complete “${f}” as part of the core journey.`,
        feature: f
      };
    })
    .filter(Boolean);

  const domainExtras = {
    booking: [
      {
        name: 'Studio Discovery & Class Search',
        purpose: 'Browse studios and classes by time, style, and availability'
      },
      {
        name: 'Class Schedule & One-Tap Booking',
        purpose: 'Pick a session and confirm a booking in one step'
      },
      {
        name: 'Monthly Pass & Checkout',
        purpose: 'Buy or renew a pass and see what it unlocks'
      },
      {
        name: 'Studio Owner Roster',
        purpose: 'Owners manage class capacity, instructors, and attendance'
      },
      {
        name: 'Member Profile & Streak',
        purpose: 'Members see upcoming bookings, passes, and attendance streak'
      }
    ],
    crm: [
      {
        name: 'Sales Workspace Setup',
        purpose: `Create the first ${appName} workspace and invite teammates`
      },
      {
        name: 'Deal Pipeline Board',
        purpose: 'Drag deals across stages and see ownership at a glance'
      },
      {
        name: 'Follow-Up Reminder Inbox',
        purpose: 'Act on stale deals and scheduled nudges before they slip'
      },
      {
        name: 'Pipeline Reports & Insights',
        purpose: 'See stage conversion and activity without spreadsheet exports'
      },
      {
        name: 'Lead Capture & Assignment',
        purpose: 'Capture inbound leads and assign clear owners'
      },
      {
        name: 'Notification Preferences',
        purpose: 'Control reminder channels and digest frequency'
      }
    ],
    habit: [
      {
        name: 'Habit Setup & Goals',
        purpose: 'Define the habits and streaks the product will track'
      },
      {
        name: 'Daily Check-In',
        purpose: 'Log today’s progress in under 30 seconds'
      },
      {
        name: 'Streak & Progress Timeline',
        purpose: 'See streaks, misses, and weekly momentum'
      },
      {
        name: 'Reminder Schedule',
        purpose: 'Choose when gentle nudges should fire'
      },
      {
        name: 'Reflection Journal',
        purpose: 'Capture short notes that explain progress'
      }
    ],
    ops: [
      {
        name: 'Monitor Onboarding',
        purpose: `Connect the first webhook or cron job into ${appName}`
      },
      {
        name: 'Live Event Console',
        purpose: 'Watch deliveries, failures, and latency in one place'
      },
      {
        name: 'Alert Rules Editor',
        purpose: 'Define who gets notified when something breaks'
      },
      {
        name: 'Incident Timeline',
        purpose: 'Replay failures and mark incidents resolved'
      },
      {
        name: 'Integration Keys Vault',
        purpose: 'Manage API keys and destination endpoints safely'
      }
    ],
    edu: [
      {
        name: 'Course Catalog',
        purpose: 'Browse courses and learning paths'
      },
      {
        name: 'Lesson Player',
        purpose: 'Complete lessons with clear progress markers'
      },
      {
        name: 'Assignment Inbox',
        purpose: 'Submit work and see instructor feedback'
      },
      {
        name: 'Progress Report',
        purpose: 'Track mastery and completion across courses'
      },
      {
        name: 'Instructor Roster',
        purpose: 'Teachers manage cohorts and materials'
      }
    ],
    commerce: [
      {
        name: 'Product Catalog Browse',
        purpose: 'Discover products with clear pricing'
      },
      {
        name: 'Cart & Checkout',
        purpose: 'Review the cart and complete payment'
      },
      {
        name: 'Order Tracking',
        purpose: 'See order status after purchase'
      },
      {
        name: 'Merchant Inventory',
        purpose: 'Owners update stock and product details'
      },
      {
        name: 'Customer Account Hub',
        purpose: 'Manage profile, addresses, and past orders'
      }
    ],
    support: [
      {
        name: 'Ticket Intake Form',
        purpose: 'Customers submit issues with the right context'
      },
      {
        name: 'Agent Queue Board',
        purpose: 'Agents triage and claim open tickets'
      },
      {
        name: 'Conversation Thread',
        purpose: 'Reply, escalate, and resolve with a clear timeline'
      },
      {
        name: 'SLA Dashboard',
        purpose: 'Watch response times and breach risk'
      },
      {
        name: 'Knowledge Snippets',
        purpose: 'Reuse answers without leaving the ticket'
      }
    ],
    ai: [
      {
        name: 'Project Brief Intake',
        purpose: 'Describe the job the AI agent should own'
      },
      {
        name: 'Agent Run Console',
        purpose: 'Watch runs, tools, and outputs as they happen'
      },
      {
        name: 'Prompt & Guardrail Editor',
        purpose: 'Tune instructions without breaking safety rules'
      },
      {
        name: 'Result Review Board',
        purpose: 'Approve, reject, or refine agent output'
      },
      {
        name: 'Usage & Cost Panel',
        purpose: 'See token spend and run volume at a glance'
      }
    ],
    general: [
      {
        name: `${appName} Command Center`,
        purpose: `Primary surface where users start the core job in ${appName}`
      },
      {
        name: 'First-Run Guided Setup',
        purpose: 'Create an account and finish setup without a blank screen'
      },
      {
        name: 'Core Journey Workspace',
        purpose: `Complete the main job: ${summarizeCleanly(ideaSummary, 120)}`
      },
      {
        name: 'Activity & Progress Feed',
        purpose: 'See recent actions and what to do next'
      },
      {
        name: 'Account & Preferences Hub',
        purpose: 'Adjust basics, notifications, and profile details'
      }
    ]
  };

  const extras = domainExtras[domain] || domainExtras.general;
  const merged = [];
  const seen = new Set();

  const pushUnique = (def) => {
    const key = cleanString(def.name).toLowerCase();
    if (!key || seen.has(key) || GENERIC_SCREEN_NAMES.has(key)) return;
    if (merged.some((m) => isNearDuplicateName(m.name, def.name))) return;
    seen.add(key);
    merged.push({
      name: def.name.slice(0, 56),
      purpose: def.purpose,
      feature: def.feature || null
    });
  };

  fromFeatures.forEach(pushUnique);
  extras.forEach(pushUnique);

  // Prefer 5–6 domain screens.
  return merged.slice(0, 6);
}

function primaryActionLabel(screenName, purpose) {
  const text = `${screenName} ${purpose}`;
  if (/book|class|session|schedule/i.test(text)) return 'Book class';
  if (/checkout|pay|pass|billing/i.test(text)) return 'Complete checkout';
  if (/pipeline|deal|lead/i.test(text)) return 'Move deal';
  if (/remind|follow-?up/i.test(text)) return 'Snooze reminder';
  if (/check-?in|habit|streak/i.test(text)) return 'Log check-in';
  if (/monitor|alert|incident|cron/i.test(text)) return 'Acknowledge alert';
  if (/ticket|support|queue/i.test(text)) return 'Claim ticket';
  if (/order|cart|product/i.test(text)) return 'Place order';
  if (/notif/i.test(text)) return 'Update preferences';
  if (/account|profile|sign.?in/i.test(text)) return 'Save profile';
  return `Open ${cleanString(screenName, 'screen')}`;
}

function sampleTableRows(screenName, purpose) {
  const text = `${screenName} ${purpose}`.toLowerCase();
  if (/deal|pipeline|crm|lead|sales/.test(text)) {
    return [
      ['Acme deal', 'Alex', 'Open'],
      ['Beta lead', 'Sam', 'New']
    ];
  }
  if (/class|studio|book|yoga|pass|fitness/.test(text)) {
    return [
      ['Sunrise Yoga', 'Maya', 'Open'],
      ['Power Flow', 'Jordan', 'Full']
    ];
  }
  if (/habit|streak|check/.test(text)) {
    return [
      ['Morning run', 'You', 'Done'],
      ['Read 20 min', 'You', 'Due']
    ];
  }
  if (/monitor|alert|incident|cron|webhook/.test(text)) {
    return [
      ['api.health', 'Pager', 'OK'],
      ['nightly-job', 'On-call', 'Fail']
    ];
  }
  if (/ticket|support|queue|inbox/.test(text)) {
    return [
      ['Billing glitch', 'Alex', 'Open'],
      ['Login help', 'Sam', 'New']
    ];
  }
  if (/order|cart|product|commerce|shop/.test(text)) {
    return [
      ['Merino Hoodie', 'Alex', 'Shipped'],
      ['Trail Bottle', 'Sam', 'New']
    ];
  }
  if (/course|lesson|student|tutor/.test(text)) {
    return [
      ['Intro Algebra', 'Casey', 'Live'],
      ['Essay Clinic', 'Riley', 'Draft']
    ];
  }
  return [
    ['First item', 'Alex', 'Open'],
    ['Second item', 'Sam', 'New']
  ];
}

function buildWireframe(screenName, purpose, reqId) {
  const slug = slugify(screenName);
  const cta = primaryActionLabel(screenName, purpose);
  const rows = sampleTableRows(screenName, purpose);
  const components = [
    {
      id: `${slug}-bar`,
      type: 'app-bar',
      label: screenName,
      requirementIds: reqId ? [reqId] : []
    },
    {
      id: `${slug}-body`,
      type: 'card',
      label: purpose.slice(0, 72),
      requirementIds: reqId ? [reqId] : []
    },
    {
      id: `${slug}-primary`,
      type: 'primary-button',
      label: cta,
      requirementIds: reqId ? [reqId] : []
    },
    {
      id: `${slug}-list`,
      type: 'table',
      label: `${screenName} list`,
      sampleRows: rows,
      requirementIds: reqId ? [reqId] : []
    }
  ];
  return {
    layout: 'app-shell',
    components,
    blocks: components,
    elements: components,
    states: {
      default: { banner: null, rows: 3, cta },
      loading: { banner: `Loading ${screenName}…`, rows: 0, cta: null },
      empty: { banner: `Nothing on ${screenName} yet — get started.`, rows: 0, cta: 'Get started' },
      error: { banner: `Could not load ${screenName}. Retry.`, rows: 0, cta: 'Retry' }
    }
  };
}

function domainNonGoals(domain, appName) {
  const map = {
    booking: [
      'Native Apple Watch app',
      'Multi-currency studio payroll',
      'Marketplace for selling merch',
      'Full accounting / tax filing suite'
    ],
    crm: [
      'Full marketing automation suite',
      'Enterprise territory management',
      'Native telephony / dialer',
      'Marketplace partner channel management'
    ],
    habit: [
      'Clinical mental-health diagnosis',
      'Wearable hardware companion app',
      'Multi-player social network',
      'Insurance billing'
    ],
    ops: [
      'Full APM replacement for every language',
      'On-prem appliance installs',
      'Custom hardware probes',
      'SOC2 audit automation'
    ],
    edu: [
      'Accredited degree programs',
      'Proctored exam hardware',
      'National curriculum compliance packs',
      'Campus access-control hardware'
    ],
    commerce: [
      'Multi-warehouse robotics',
      'In-house payment processor',
      'Brick-and-mortar POS hardware',
      'Cross-border tax engine for every country'
    ],
    support: [
      'Full call-center telephony stack',
      'Workforce management forecasting',
      'Hardware kiosk mode',
      'Legal e-discovery archive'
    ],
    ai: [
      'Training foundation models from scratch',
      'Unrestricted tool execution without approval',
      'On-device offline LLM runtime',
      'Enterprise SSO federation beyond MVP'
    ],
    general: [
      `Native mobile apps for every ${appName} screen`,
      'Multi-region active-active failover',
      'White-label reseller portal',
      'Full ERP / payroll suite'
    ]
  };
  return (map[domain] || map.general).slice(0, 4);
}

function domainSuccessMetrics(domain, launchGoal, appName) {
  const goal = cleanString(launchGoal, 'Ship a usable MVP and get the first 10 real users');
  const byDomain = {
    booking: [
      'First class booked end-to-end in under 3 minutes',
      '≥60% of trial members complete a second booking in 14 days',
      goal
    ],
    crm: [
      'Time-to-first-deal logged under 10 minutes for new workspaces',
      '≥70% of open deals have a next activity within 7 days',
      goal
    ],
    habit: [
      'Daily check-in completed by ≥50% of activated users in week one',
      'Median streak length ≥5 days among retained users',
      goal
    ],
    ops: [
      'First webhook/cron monitor live in under 10 minutes',
      'Alert acknowledged within 15 minutes for 90% of critical failures',
      goal
    ],
    edu: [
      'First lesson completed within 15 minutes of signup',
      '≥40% of learners finish module 1 in the first week',
      goal
    ],
    commerce: [
      'First paid checkout completed in a test store under 10 minutes',
      'Cart-to-paid conversion ≥20% among invited pilots',
      goal
    ],
    support: [
      'Median first response under 30 minutes for pilot tickets',
      '≥70% of tickets resolved without escalation in week one',
      goal
    ],
    ai: [
      'First successful agent run in under 10 minutes',
      '≥50% of reviewed runs accepted without major edits',
      goal
    ],
    general: [
      `First user completes the ${appName} core flow without help`,
      'At least 3 feedback conversations in the first week',
      goal
    ]
  };
  return byDomain[domain] || byDomain.general;
}

function inferDataModels(domain, features, appName) {
  const featureNouns = features
    .map((f) => titleCase(f).replace(/\b(simple|basic|easy|quick)\b/gi, '').trim())
    .filter(Boolean)
    .slice(0, 2);

  const catalogs = {
    booking: [
      {
        name: 'User',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'role', type: 'string', required: true },
          { name: 'displayName', type: 'string', required: false }
        ],
        relations: [
          { to: 'Booking', type: 'has_many', label: 'bookings' },
          { to: 'PassSubscription', type: 'has_many', label: 'passes' }
        ]
      },
      {
        name: 'ClassSession',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'studioId', type: 'string', required: true },
          { name: 'startsAt', type: 'datetime', required: true },
          { name: 'capacity', type: 'number', required: true },
          { name: 'instructorName', type: 'string', required: false }
        ],
        relations: [{ to: 'Booking', type: 'has_many', label: 'bookings' }]
      },
      {
        name: 'Booking',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'userId', type: 'string', required: true },
          { name: 'classSessionId', type: 'string', required: true },
          { name: 'status', type: 'string', required: true },
          { name: 'bookedAt', type: 'datetime', required: true }
        ],
        relations: [
          { to: 'User', type: 'belongs_to', label: 'member' },
          { to: 'ClassSession', type: 'belongs_to', label: 'session' }
        ]
      },
      {
        name: 'PassSubscription',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'userId', type: 'string', required: true },
          { name: 'planName', type: 'string', required: true },
          { name: 'renewsAt', type: 'datetime', required: false },
          { name: 'status', type: 'string', required: true }
        ],
        relations: [{ to: 'User', type: 'belongs_to', label: 'member' }]
      },
      {
        name: 'Studio',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'timezone', type: 'string', required: true },
          { name: 'ownerUserId', type: 'string', required: true }
        ],
        relations: [{ to: 'ClassSession', type: 'has_many', label: 'sessions' }]
      }
    ],
    crm: [
      {
        name: 'User',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'role', type: 'string', required: true },
          { name: 'workspaceId', type: 'string', required: true }
        ],
        relations: [{ to: 'Workspace', type: 'belongs_to', label: 'workspace' }]
      },
      {
        name: 'Workspace',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'currency', type: 'string', required: true },
          { name: 'staleDays', type: 'number', required: false }
        ],
        relations: [
          { to: 'Deal', type: 'has_many', label: 'deals' },
          { to: 'User', type: 'has_many', label: 'members' }
        ]
      },
      {
        name: 'Deal',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'stage', type: 'string', required: true },
          { name: 'ownerUserId', type: 'string', required: true },
          { name: 'amount', type: 'number', required: false },
          { name: 'nextActivityAt', type: 'datetime', required: false }
        ],
        relations: [
          { to: 'Activity', type: 'has_many', label: 'activities' },
          { to: 'User', type: 'belongs_to', label: 'owner' }
        ]
      },
      {
        name: 'Activity',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'dealId', type: 'string', required: true },
          { name: 'type', type: 'string', required: true },
          { name: 'note', type: 'string', required: false },
          { name: 'dueAt', type: 'datetime', required: false }
        ],
        relations: [{ to: 'Deal', type: 'belongs_to', label: 'deal' }]
      },
      {
        name: 'Reminder',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'dealId', type: 'string', required: true },
          { name: 'channel', type: 'string', required: true },
          { name: 'fireAt', type: 'datetime', required: true },
          { name: 'status', type: 'string', required: true }
        ],
        relations: [{ to: 'Deal', type: 'belongs_to', label: 'deal' }]
      }
    ],
    ops: [
      {
        name: 'User',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'role', type: 'string', required: true }
        ],
        relations: [{ to: 'Monitor', type: 'has_many', label: 'monitors' }]
      },
      {
        name: 'Monitor',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'targetUrl', type: 'string', required: true },
          { name: 'schedule', type: 'string', required: true },
          { name: 'status', type: 'string', required: true }
        ],
        relations: [{ to: 'DeliveryEvent', type: 'has_many', label: 'events' }]
      },
      {
        name: 'DeliveryEvent',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'monitorId', type: 'string', required: true },
          { name: 'statusCode', type: 'number', required: false },
          { name: 'latencyMs', type: 'number', required: false },
          { name: 'occurredAt', type: 'datetime', required: true }
        ],
        relations: [{ to: 'Monitor', type: 'belongs_to', label: 'monitor' }]
      },
      {
        name: 'AlertRule',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'monitorId', type: 'string', required: true },
          { name: 'channel', type: 'string', required: true },
          { name: 'threshold', type: 'string', required: true }
        ],
        relations: [{ to: 'Monitor', type: 'belongs_to', label: 'monitor' }]
      },
      {
        name: 'Incident',
        fields: [
          { name: 'id', type: 'string', required: true },
          { name: 'monitorId', type: 'string', required: true },
          { name: 'openedAt', type: 'datetime', required: true },
          { name: 'resolvedAt', type: 'datetime', required: false },
          { name: 'summary', type: 'string', required: true }
        ],
        relations: [{ to: 'Monitor', type: 'belongs_to', label: 'monitor' }]
      }
    ]
  };

  if (catalogs[domain]) return catalogs[domain].slice(0, 5);

  const primary = featureNouns[0] || `${titleCase(appName)} Record`;
  const secondary = featureNouns[1] || 'Activity';
  return [
    {
      name: 'User',
      fields: [
        { name: 'id', type: 'string', required: true },
        { name: 'email', type: 'string', required: true },
        { name: 'displayName', type: 'string', required: false },
        { name: 'role', type: 'string', required: true }
      ],
      relations: [{ to: primary.replace(/\s+/g, ''), type: 'has_many', label: 'owns' }]
    },
    {
      name: primary.replace(/\s+/g, '') || 'PrimaryRecord',
      fields: [
        { name: 'id', type: 'string', required: true },
        { name: 'title', type: 'string', required: true },
        { name: 'ownerUserId', type: 'string', required: true },
        { name: 'status', type: 'string', required: true },
        { name: 'createdAt', type: 'datetime', required: true }
      ],
      relations: [{ to: 'User', type: 'belongs_to', label: 'owner' }]
    },
    {
      name: secondary.replace(/\s+/g, '') || 'Activity',
      fields: [
        { name: 'id', type: 'string', required: true },
        { name: 'parentId', type: 'string', required: true },
        { name: 'type', type: 'string', required: true },
        { name: 'body', type: 'string', required: false },
        { name: 'createdAt', type: 'datetime', required: true }
      ],
      relations: [{ to: primary.replace(/\s+/g, ''), type: 'belongs_to', label: 'parent' }]
    },
    {
      name: 'NotificationPreference',
      fields: [
        { name: 'id', type: 'string', required: true },
        { name: 'userId', type: 'string', required: true },
        { name: 'channel', type: 'string', required: true },
        { name: 'enabled', type: 'boolean', required: true }
      ],
      relations: [{ to: 'User', type: 'belongs_to', label: 'user' }]
    },
    {
      name: 'IntegrationAccount',
      fields: [
        { name: 'id', type: 'string', required: true },
        { name: 'provider', type: 'string', required: true },
        { name: 'status', type: 'string', required: true },
        { name: 'connectedAt', type: 'datetime', required: false }
      ],
      relations: []
    }
  ];
}

function inferEndpoints(domain, dataModels, features, appName) {
  const slug = slugify(appName);
  const primary = dataModels[1]?.name || 'Record';
  const primaryPath = `/${slugify(primary)}s`;
  const featureHints = features.map((f) => slugify(f)).filter(Boolean);

  const common = [
    {
      id: 'API-001',
      method: 'POST',
      path: `/api/v1/${slug}/auth/session`,
      purpose: 'Create a signed-in session',
      summary: 'Create a signed-in session',
      auth: 'public',
      linkedReqIds: ['REQ-001'],
      requirementIds: ['REQ-001']
    },
    {
      id: 'API-002',
      method: 'GET',
      path: `/api/v1/${slug}${primaryPath}`,
      purpose: `List ${primary} records for the active workspace`,
      summary: `List ${primary} records`,
      auth: 'required',
      linkedReqIds: ['REQ-001'],
      requirementIds: ['REQ-001']
    },
    {
      id: 'API-003',
      method: 'POST',
      path: `/api/v1/${slug}${primaryPath}`,
      purpose: `Create a ${primary} in the core flow`,
      summary: `Create a ${primary}`,
      auth: 'required',
      linkedReqIds: ['REQ-002'],
      requirementIds: ['REQ-002']
    },
    {
      id: 'API-004',
      method: 'PATCH',
      path: `/api/v1/${slug}${primaryPath}/:id`,
      purpose: `Update ${primary} status or fields`,
      summary: `Update a ${primary}`,
      auth: 'required',
      linkedReqIds: ['REQ-002'],
      requirementIds: ['REQ-002']
    },
    {
      id: 'API-005',
      method: 'GET',
      path: `/api/v1/${slug}/reports/summary`,
      purpose: 'Return launch and activation metrics for founders',
      summary: 'Fetch summary metrics',
      auth: 'required',
      linkedReqIds: ['REQ-003'],
      requirementIds: ['REQ-003']
    }
  ];

  if (domain === 'booking') {
    common.push(
      {
        id: 'API-006',
        method: 'POST',
        path: `/api/v1/${slug}/bookings`,
        purpose: 'Book a class session for the signed-in member',
        summary: 'Create a booking',
        auth: 'required',
        linkedReqIds: ['REQ-002'],
        requirementIds: ['REQ-002']
      },
      {
        id: 'API-007',
        method: 'POST',
        path: `/api/v1/${slug}/passes/checkout`,
        purpose: 'Start checkout for a monthly pass',
        summary: 'Checkout a pass',
        auth: 'required',
        linkedReqIds: ['REQ-003'],
        requirementIds: ['REQ-003']
      }
    );
  } else if (domain === 'crm') {
    common.push(
      {
        id: 'API-006',
        method: 'POST',
        path: `/api/v1/${slug}/deals/:id/activities`,
        purpose: 'Log a call, note, or email on a deal',
        summary: 'Log deal activity',
        auth: 'required',
        linkedReqIds: ['REQ-002'],
        requirementIds: ['REQ-002']
      },
      {
        id: 'API-007',
        method: 'GET',
        path: `/api/v1/${slug}/reminders/due`,
        purpose: 'List follow-ups that are due now',
        summary: 'List due reminders',
        auth: 'required',
        linkedReqIds: ['REQ-003'],
        requirementIds: ['REQ-003']
      }
    );
  } else {
    const hint = featureHints[0] || 'actions';
    common.push(
      {
        id: 'API-006',
        method: 'POST',
        path: `/api/v1/${slug}/${hint}`,
        purpose: `Run the primary “${features[0] || 'core'}” action`,
        summary: `Execute ${features[0] || 'core action'}`,
        auth: 'required',
        linkedReqIds: ['REQ-001'],
        requirementIds: ['REQ-001']
      },
      {
        id: 'API-007',
        method: 'GET',
        path: `/api/v1/${slug}/notifications`,
        purpose: 'List in-app notifications for the signed-in user',
        summary: 'List notifications',
        auth: 'required',
        linkedReqIds: ['REQ-003'],
        requirementIds: ['REQ-003']
      }
    );
  }

  return common.slice(0, 7);
}

function inferComponents(appName, integrations, domain) {
  const components = [
    {
      id: 'cmp-web',
      name: `${appName} Web App`,
      role: 'Founder-facing screens and flows in the browser',
      layer: 'frontend'
    },
    {
      id: 'cmp-api',
      name: `${appName} API`,
      role: 'Auth, domain rules, and third-party orchestration',
      layer: 'backend'
    },
    {
      id: 'cmp-db',
      name: 'Primary Database',
      role: 'Stores accounts, core records, and preferences',
      layer: 'data'
    },
    {
      id: 'cmp-jobs',
      name: domain === 'ops' ? 'Monitor Workers' : 'Background Jobs',
      role: 'Reminders, digests, and async side effects',
      layer: 'backend'
    }
  ];
  integrations.slice(0, 3).forEach((integ, i) => {
    components.push({
      id: `cmp-int-${i + 1}`,
      name: integ.name,
      role: integ.role || integ.purpose,
      layer: 'integration'
    });
  });
  return components;
}

function pickAcquisitionChannels(domain, targetUsers, appName) {
  const users = cleanString(targetUsers, 'early adopters');
  // Exactly 3 channels mapped to Organic / Communities / Partnerships — never duplicate WhatsApp.
  const map = {
    booking: [
      `Instagram Reels + Stories aimed at ${users} showing a 30s class booking`,
      `Post in local fitness Facebook groups and studio Discord communities about ${appName}`,
      'Partner with 3 local instructors for a co-hosted launch week'
    ],
    crm: [
      `LinkedIn founder posts aimed at ${users} about pipeline hygiene`,
      'Product Hunt launch + indie SaaS communities with a live demo link',
      'Warm intros via freelance sales coaches for 5 pilot calls'
    ],
    habit: [
      `TikTok / Instagram short demos for ${users} showing a 20s check-in`,
      'Reddit and Discord communities where habit builders already gather',
      'Invite 20 friends to a private streak challenge in week one'
    ],
    ops: [
      `Dev Twitter / LinkedIn threads for ${users} with a failure-to-alert demo`,
      'Hacker News / Reddit Show posts with a free monitor quota',
      'Internal pilot rollout with 3 friendly engineering teams'
    ],
    edu: [
      `LinkedIn posts aimed at ${users} with a short lesson demo`,
      'Teacher Facebook groups and educator Discords with a free pilot invite',
      'Partner newsletters with tutors and course creators'
    ],
    commerce: [
      `Instagram Reels and Stories catalogs aimed at ${users}`,
      'Local creator communities and Facebook buy/sell groups with a limited drop',
      'Micro-influencer partnerships and affiliate shoutouts for launch week'
    ],
    support: [
      `LinkedIn outreach to ${users} ops/support leads`,
      'Product Hunt + support-ops Slack communities',
      'Internal pilot with one customer-success team this week'
    ],
    ai: [
      `LinkedIn / X demos for ${users} showing one agent run`,
      'Product Hunt + AI builder Discords with a waitlist CTA',
      'Warm intros to 5 operators who already buy AI tools'
    ],
    general: [
      `Share a builds-in-public post aimed at ${users}`,
      'Join one community where your buyers already hang out and offer a free pilot',
      'Ask 5 warm contacts for intros or feedback calls this week'
    ]
  };
  return (map[domain] || map.general).slice(0, 3);
}

function buildLaunchChecklist(appName, domain, targetUsers, launchGoal) {
  const users = cleanString(targetUsers, 'early adopters');
  const goal = cleanString(launchGoal, 'Get the first 10 real users');
  const items = [
    {
      id: 'gtm-1',
      phase: 'Pre-Launch',
      label: `Write a one-sentence pitch for ${appName} and list 10 ${users} to invite`,
      text: `Write a one-sentence pitch for ${appName} and list 10 ${users} to invite`,
      title: `Write a one-sentence pitch for ${appName} and list 10 ${users} to invite`,
      done: false
    },
    {
      id: 'gtm-2',
      phase: 'Pre-Launch',
      label: 'Record a 60–90s walkthrough of the core happy path',
      text: 'Record a 60–90s walkthrough of the core happy path',
      title: 'Record a 60–90s walkthrough of the core happy path',
      done: false
    },
    {
      id: 'gtm-3',
      phase: 'Pre-Launch',
      label: 'Publish a simple landing page with a clear call-to-action',
      text: 'Publish a simple landing page with a clear call-to-action',
      title: 'Publish a simple landing page with a clear call-to-action',
      done: false
    },
    {
      id: 'gtm-4',
      phase: 'Pre-Launch',
      label: `Prepare a pilot offer that supports: ${goal}`,
      text: `Prepare a pilot offer that supports: ${goal}`,
      title: `Prepare a pilot offer that supports: ${goal}`,
      done: false
    },
    {
      id: 'gtm-5',
      phase: 'Launch Day',
      label: 'Announce launch to your warm audience (email, LinkedIn, or community)',
      text: 'Announce launch to your warm audience (email, LinkedIn, or community)',
      title: 'Announce launch to your warm audience (email, LinkedIn, or community)',
      done: false
    },
    {
      id: 'gtm-6',
      phase: 'Launch Day',
      label: 'Be available to answer questions from early users the same day',
      text: 'Be available to answer questions from early users the same day',
      title: 'Be available to answer questions from early users the same day',
      done: false
    },
    {
      id: 'gtm-7',
      phase: 'Launch Day',
      label: domain === 'ops' || domain === 'ai'
        ? 'Run an internal pilot rollout with one friendly team'
        : 'Post in one community where buyers already hang out',
      text: domain === 'ops' || domain === 'ai'
        ? 'Run an internal pilot rollout with one friendly team'
        : 'Post in one community where buyers already hang out',
      title: domain === 'ops' || domain === 'ai'
        ? 'Run an internal pilot rollout with one friendly team'
        : 'Post in one community where buyers already hang out',
      done: false
    },
    {
      id: 'gtm-8',
      phase: 'First 100 Users',
      label: 'Talk to 5 users and capture what confused them',
      text: 'Talk to 5 users and capture what confused them',
      title: 'Talk to 5 users and capture what confused them',
      done: false
    },
    {
      id: 'gtm-9',
      phase: 'First 100 Users',
      label: 'Fix the #1 drop-off in the core flow based on feedback',
      text: 'Fix the #1 drop-off in the core flow based on feedback',
      title: 'Fix the #1 drop-off in the core flow based on feedback',
      done: false
    },
    {
      id: 'gtm-10',
      phase: 'First 100 Users',
      label: 'Ask happy users for an intro or a short testimonial',
      text: 'Ask happy users for an intro or a short testimonial',
      title: 'Ask happy users for an intro or a short testimonial',
      done: false
    }
  ];
  return items;
}

/**
 * Turn a feature noun/title into a natural verb phrase for requirement copy.
 * Avoids garbled lines like "lets users user Accounts" or "manage browse studios".
 */
function featureVerbPhrase(feature) {
  const feat = stripTrailingPunct(feature);
  if (!feat) return 'complete the core journey';

  // Normalize slash compounds: "Bookings/Calendar" → "bookings and calendar"
  const normalized = feat.replace(/\s*\/\s*/g, ' and ').replace(/\s+/g, ' ').trim();
  // Mid-sentence phrases should be lowercase throughout.
  const lower = normalized.toLowerCase();

  // Already starts with a natural verb — never prefix another verb.
  if (
    /^(manage|create|view|track|book|browse|pick|search|find|discover|review|open|buy|renew|send|receive|set|build|complete|share|schedule|invite|pay|connect|log|claim|submit|approve|configure|use|work|add|edit|update|delete|list|filter|sort)\b/i.test(
      normalized
    )
  ) {
    return lower;
  }

  if (/^user accounts?\b/i.test(normalized) || /^accounts?\b/i.test(normalized)) {
    return 'manage their accounts';
  }
  if (/notif/i.test(normalized)) return `receive and manage ${lower}`;
  if (/dashboard|report|insight/i.test(normalized)) return `review their ${lower}`;
  if (/book|schedul|calendar/i.test(normalized)) return `manage ${lower}`;
  if (/pipeline|deal|lead/i.test(normalized)) return `work their ${lower}`;
  if (/check-?in|habit|streak/i.test(normalized)) return `log ${lower}`;
  if (/admin|panel|settings|prefer/i.test(normalized)) return `configure ${lower}`;
  if (/assistant|chat|ai\b/i.test(normalized)) return `use ${lower}`;
  if (/checkout|pass|pay|billing|cart/i.test(normalized)) return `complete ${lower}`;
  if (/discovery|class search/i.test(normalized)) return `browse and search on ${lower}`;
  if (/invoice|billing|saas/i.test(normalized)) return `manage ${lower}`;
  if (/loyalty|reward|points/i.test(normalized)) return `earn and redeem ${lower}`;
  if (/roster|owner/i.test(normalized)) return `run ${lower}`;
  if (/workspace|setup/i.test(normalized)) return `set up ${lower}`;
  if (/lead capture|assignment/i.test(normalized)) return `capture and assign leads on ${lower}`;
  // Noun phrases: prefer "use" over "manage" to avoid "manage browse"-style doubles
  // when a leading verb was missed by the regex above.
  return `use ${lower}`;
}

function requirementDescription(feature, ideaSummary, appName, purpose) {
  const ideaBit = summarizeCleanly(ideaSummary, 120);
  // Prefer a purpose that already starts with a clean verb (domain extras).
  const purposeClean = stripTrailingPunct(purpose || '');
  if (
    purposeClean &&
    /^(browse|pick|buy|renew|create|manage|see|watch|define|connect|complete|capture|control|describe|tune|approve|submit|review|log|claim|open|ship|wire)\b/i.test(
      purposeClean
    )
  ) {
    const phrase = lowerFirst(summarizeCleanly(purposeClean, 90));
    return `${appName} lets users ${phrase} so the product delivers on: ${ideaBit}.`;
  }
  const verbPhrase = featureVerbPhrase(feature);
  return `${appName} lets users ${verbPhrase} so the product delivers on: ${ideaBit}.`;
}

function buildBuyerPersona(targetUsers, ideaSummary) {
  const users = cleanString(targetUsers, 'early adopters');
  let idea = stripTrailingPunct(ideaSummary);
  if (!idea) {
    return `${users} looking for a clearer path from idea to a usable MVP`;
  }

  // Strip audience echo so we never write
  // "Yoga students … who feel the pain of an app for yoga students …".
  const usersLower = users.toLowerCase();
  let pain = lowerFirst(idea);
  const audiencePattern = usersLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (audiencePattern && new RegExp(audiencePattern, 'i').test(pain)) {
    pain = pain
      .replace(new RegExp(`\\b${audiencePattern}\\b`, 'ig'), ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  pain = pain
    .replace(/^(an?\s+)?(app|product|tool|platform|service)\s+for\s+/i, '')
    .replace(/^(to|that|who|which)\s+/i, '')
    .replace(/^(for|of)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  pain = lowerFirst(stripTrailingPunct(pain));
  pain = summarizeCleanly(pain, 100);

  if (!pain || pain.length < 12) {
    return `${users} looking for a clearer path from idea to a usable MVP`;
  }

  // Concise, non-repetitive templates — never "who feel the pain of {users}…".
  if (/^(get|getting|book|manage|track|run|build|ship)/i.test(pain)) {
    return `${users} who need help ${pain}`;
  }
  return `${users} looking for a simpler way to handle ${pain}`;
}

function requirementAcceptance(feature, screenName) {
  return [
    `User can complete “${feature}” on ${screenName} without help`,
    `Empty, loading, and error states on ${screenName} are clear and recoverable`,
    `Success is visible after “${feature}” with a next step — no dead ends`
  ];
}

/**
 * Domain-specific, actionable Build Plan titles — never generic "Ship X for MVP".
 */
function taskTitleFor(feature, index, appName = 'the app', _domain = 'general') {
  const feat = cleanString(feature);
  const name = cleanString(appName, 'the app');
  const lower = feat.toLowerCase();

  let title;
  if (/account|sign.?up|profile|member|^user accounts?\b/i.test(lower)) {
    title = `Build member sign-up & profiles for ${name}`;
  } else if (/studio discovery|class search/i.test(lower)) {
    title = `Ship studio discovery & class search for ${name}`;
  } else if (/browse.*studio|studio.*browse/i.test(lower)) {
    title = `Ship studio browsing for ${name}`;
  } else if (/browse|search|discover|catalog/i.test(lower)) {
    title = `Ship discovery & search for ${name}`;
  } else if (/pick|session|one-?tap/i.test(lower)) {
    title = `Implement session pick & booking for ${name}`;
  } else if (/book|calendar|schedule/i.test(lower)) {
    title = `Implement booking & calendar flow for ${name}`;
  } else if (/checkout|pass|pay|billing|cart/i.test(lower)) {
    title = `Wire checkout & payments for ${name}`;
  } else if (/notif/i.test(lower)) {
    title = `Add notification preferences for ${name}`;
  } else if (/pipeline|deal|board/i.test(lower)) {
    title = `Build deal pipeline board for ${name}`;
  } else if (/remind|follow-?up/i.test(lower)) {
    title = `Wire follow-up reminder inbox for ${name}`;
  } else if (/report|insight|dashboard|analytic/i.test(lower)) {
    title = `Ship pipeline reports & insights for ${name}`;
  } else if (/invoice|billing|saas/i.test(lower)) {
    title = `Build invoicing & billing flows for ${name}`;
  } else if (/loyalty|reward|points/i.test(lower)) {
    title = `Launch loyalty rewards checkout for ${name}`;
  } else if (/monitor|alert|webhook|cron|incident/i.test(lower)) {
    title = `Wire monitoring & alerts for ${name}`;
  } else if (/workspace|setup|onboard/i.test(lower)) {
    title = `Stand up workspace setup for ${name}`;
  } else if (/lead|capture|assign/i.test(lower)) {
    title = `Add lead capture & assignment for ${name}`;
  } else if (/roster|owner|attendance/i.test(lower)) {
    title = `Build studio owner roster for ${name}`;
  } else if (/order|inventory|product/i.test(lower)) {
    title = `Ship catalog & order tracking for ${name}`;
  } else {
    const verbs = ['Build', 'Wire', 'Polish', 'Validate', 'Connect', 'Instrument', 'Harden', 'Launch'];
    const verb = verbs[index % verbs.length];
    const shortFeat = lowerFirst(feat.replace(/\s*\/\s*/g, ' & '));
    title = `${verb} ${shortFeat} for ${name}`;
  }
  return title.slice(0, 72);
}

/**
 * Build a complete Spec 2.0 JSON from wizard input (deterministic, no LLM).
 * @param {{
 *   appName: string,
 *   ideaSummary: string,
 *   targetUsers?: string,
 *   mustHaveFeatures?: string[],
 *   selectedIntegrations?: string[],
 *   launchGoal?: string
 * }} input
 */
function buildDeterministicSpecV2(input = {}) {
  const appName = cleanString(input.appName, 'Untitled App');
  const ideaSummary = cleanString(input.ideaSummary, 'A new product idea');
  const targetUsers = cleanString(
    input.targetUsers,
    'Early adopters who feel the pain described in the idea'
  );
  const launchGoal = cleanString(
    input.launchGoal,
    'Ship a usable MVP and get the first 10 real users'
  );
  const features = asStringArray(input.mustHaveFeatures);
  const featureList =
    features.length > 0
      ? features
      : [
          'Core happy-path experience',
          'Account entry and first-run guidance',
          'Progress tracking and reminders'
        ];

  const domain = detectDomain(ideaSummary, featureList);
  const selectedIntegrations = asStringArray(input.selectedIntegrations);
  const integrations =
    selectedIntegrations.length > 0
      ? selectedIntegrations.map((item, i) => resolveIntegration(item, i))
      : [resolveIntegration('email', 0), resolveIntegration('analytics', 1)];

  const oneLiner = composeCoreValue(appName, targetUsers, ideaSummary);
  const nonGoals = domainNonGoals(domain, appName);
  const successMetrics = domainSuccessMetrics(domain, launchGoal, appName);

  const screenDefs = buildDomainScreenDefs(appName, ideaSummary, featureList, domain).slice(0, 6);

  // One requirement per screen (1:1 SCR-00N ↔ REQ-00N). Never reuse REQ-005 for SCR-006.
  const requirements = screenDefs.map((screenDef, index) => {
    const id = padId('REQ', index + 1);
    const screenId = padId('SCR', index + 1);
    const taskId = padId('TASK', index + 1);
    const featureTitle =
      screenDef.feature || featureList[index] || screenDef.name || `Feature ${index + 1}`;
    const titleSource = cleanString(featureTitle);
    const title =
      titleSource.length > 72 ? `${titleSource.slice(0, 69)}…` : titleCase(titleSource);
    return {
      id,
      title,
      description: requirementDescription(
        featureTitle,
        ideaSummary,
        appName,
        screenDef.feature ? null : screenDef.purpose
      ),
      priority: index < 5 ? 'must' : 'nice',
      status: 'approved',
      state: 'ready',
      acceptanceCriteria: requirementAcceptance(featureTitle, screenDef.name),
      screenIds: [screenId],
      linkedScreenIds: [screenId],
      apiIds: [padId('API', Math.min(index + 2, 7))],
      linkedApiIds: [padId('API', Math.min(index + 2, 7))],
      taskIds: [taskId],
      linkedTaskIds: [taskId],
      notes: `Linked to screen ${screenId} and build task ${taskId}`
    };
  });

  // Ensure at least 5 requirements when the domain produced fewer screens.
  while (requirements.length < 5) {
    const index = requirements.length;
    const id = padId('REQ', index + 1);
    const screenId = padId('SCR', index + 1);
    const taskId = padId('TASK', index + 1);
    const fallbackName = `${appName} Core Flow ${index + 1}`;
    requirements.push({
      id,
      title: fallbackName,
      description: requirementDescription(fallbackName, ideaSummary, appName),
      priority: index < 3 ? 'must' : 'nice',
      status: 'approved',
      state: 'ready',
      acceptanceCriteria: requirementAcceptance(fallbackName, fallbackName),
      screenIds: [screenId],
      linkedScreenIds: [screenId],
      apiIds: [padId('API', Math.min(index + 1, 7))],
      linkedApiIds: [padId('API', Math.min(index + 1, 7))],
      taskIds: [taskId],
      linkedTaskIds: [taskId],
      notes: `Linked to screen ${screenId} and build task ${taskId}`
    });
    screenDefs.push({
      name: fallbackName,
      purpose: `Complete the core journey step for ${appName}.`,
      feature: null
    });
  }

  const screens = screenDefs.slice(0, Math.max(requirements.length, screenDefs.length)).map((def, index) => {
    const id = padId('SCR', index + 1);
    const req = requirements[index];
    const reqId = req?.id || padId('REQ', index + 1);
    const col = index % 3;
    const row = Math.floor(index / 3);
    const wireframe = buildWireframe(def.name, def.purpose, reqId);
    return {
      id,
      name: def.name,
      purpose: def.purpose,
      description: def.purpose,
      route: `/${slugify(def.name)}`,
      requirementIds: [reqId],
      linkedRequirements: [reqId],
      linkedReqIds: [reqId],
      apiIds: req?.apiIds?.slice() || [],
      taskIds: [padId('TASK', index + 1)],
      userFlowNextIds: index < screenDefs.length - 1 ? [padId('SCR', index + 2)] : [],
      position: { x: 80 + col * 280, y: 80 + row * 160 },
      wireframe
    };
  }).slice(0, 6);

  // Keep requirements aligned to the final screen list (max 6).
  while (requirements.length > screens.length) {
    requirements.pop();
  }

  const tasks = requirements.slice(0, 8).map((req, index) => {
    const screenIds = req.screenIds.slice();
    const featureTitle =
      screenDefs[index]?.feature || featureList[index] || screenDefs[index]?.name || req.title;
    return {
      id: padId('TASK', index + 1),
      title: taskTitleFor(featureTitle, index, appName, domain),
      description: `Implement “${req.title}” for the MVP of ${appName}, linked to ${screenIds.join(', ') || 'the core screens'}.`,
      status: 'todo',
      priority: index === 0 ? 'P0' : index < 3 ? 'P1' : 'P2',
      order: index + 1,
      requirementIds: [req.id],
      linkedReqIds: [req.id],
      screenIds,
      linkedScreenIds: screenIds,
      apiIds: req.apiIds?.slice() || [],
      linkedApiIds: req.apiIds?.slice() || [],
      agentBrief: `Ship the MVP slice for ${req.title}. Keep language non-technical in UI copy.`
    };
  });

  while (tasks.length < 6 && screens[tasks.length]) {
    const index = tasks.length;
    const screen = screens[index];
    const req = requirements[index] || requirements[requirements.length - 1];
    tasks.push({
      id: padId('TASK', index + 1),
      title: taskTitleFor(screen.name, index, appName, domain),
      description: `Stand up ${screen.name} wired to ${req.id}.`,
      status: 'todo',
      priority: 'P2',
      order: index + 1,
      requirementIds: [req.id],
      linkedReqIds: [req.id],
      screenIds: [screen.id],
      linkedScreenIds: [screen.id],
      apiIds: [],
      linkedApiIds: [],
      agentBrief: `Build ${screen.name} for ${appName}.`
    });
  }

  tasks.sort((a, b) => a.order - b.order);

  const dataModels = inferDataModels(domain, featureList, appName).map((model, index) => ({
    ...model,
    id: model.id || model.name || `model-${index + 1}`
  }));
  const endpoints = inferEndpoints(domain, dataModels, featureList, appName);
  const components = inferComponents(appName, integrations, domain);

  const architecture = {
    summary: `${appName} uses a web client, an API, a primary database, background jobs, and selected third-party services for the ${domain} workflow.`,
    nodes: [
      {
        id: 'node-client',
        label: `${appName} App`,
        layer: 'client',
        type: 'frontend',
        tech: 'Web app',
        description: 'Screens users see and interact with.'
      },
      {
        id: 'node-api',
        label: `${appName} API`,
        layer: 'backend',
        type: 'backend',
        tech: 'API server',
        description: 'Handles product logic and talks to services.'
      },
      {
        id: 'node-db',
        label: 'Primary Database',
        layer: 'data',
        type: 'database',
        tech: 'Database',
        description: 'Stores accounts, core records, and settings.'
      },
      {
        id: 'node-jobs',
        label: 'Background Jobs',
        layer: 'backend',
        type: 'worker',
        tech: 'Queue',
        description: 'Reminders, digests, and async side effects.'
      },
      ...integrations.map((integ) => ({
        id: `node-${slugify(integ.service)}-${integ.id.toLowerCase()}`,
        label: integ.name,
        layer: 'external',
        type: 'integration',
        tech: '3rd-party',
        description: integ.role
      }))
    ],
    edges: [
      {
        id: 'edge-client-api',
        from: 'node-client',
        to: 'node-api',
        label: shortEdgeLabel('HTTPS JSON'),
        protocol: 'HTTPS'
      },
      {
        id: 'edge-api-db',
        from: 'node-api',
        to: 'node-db',
        label: shortEdgeLabel('Read/Write'),
        protocol: 'SQL/API'
      },
      {
        id: 'edge-api-jobs',
        from: 'node-api',
        to: 'node-jobs',
        label: shortEdgeLabel('Enqueue jobs'),
        protocol: 'Queue'
      },
      ...integrations.map((integ) => ({
        id: `edge-api-${integ.id.toLowerCase()}`,
        from: 'node-api',
        to: `node-${slugify(integ.service)}-${integ.id.toLowerCase()}`,
        label: shortEdgeLabel(integ.name),
        protocol: 'HTTPS'
      }))
    ],
    dataModels,
    endpoints,
    components
  };

  const launchChecklist = buildLaunchChecklist(appName, domain, targetUsers, launchGoal);
  const channels = pickAcquisitionChannels(domain, targetUsers, appName);
  const buyerPersona = buildBuyerPersona(targetUsers, ideaSummary);

  const ts = nowIso();
  const overview = {
    appName,
    ideaSummary,
    targetUsers,
    launchGoal,
    oneLiner,
    valueProposition: oneLiner,
    mustHaveFeatures: featureList.slice(),
    nonGoals: nonGoals.slice(),
    outOfScope: nonGoals.slice(),
    successMetrics: successMetrics.slice()
  };

  const gtm = {
    source: 'generated',
    targetAudience: {
      title: targetUsers,
      buyerPersona,
      firmographics: ['Early adopters', 'Willing to try an MVP', 'Can give feedback in week one']
    },
    buyerPersona,
    oneLiner,
    hooks: [
      oneLiner,
      `Built for ${targetUsers}`,
      launchGoal,
      `Must-haves: ${featureList.slice(0, 3).join(', ')}`
    ],
    channels: channels.slice(),
    acquisitionChannels: channels.slice(),
    checklist: launchChecklist.map((c) => ({
      id: c.id,
      text: c.text,
      title: c.title,
      label: c.label,
      phase: c.phase,
      done: false
    })),
    launchChecklist,
    completedChecklistIds: []
  };

  const launchPlan = [
    {
      phase: 'Pre-Launch',
      goals: launchChecklist.filter((c) => c.phase === 'Pre-Launch').map((c) => c.label),
      tactics: launchChecklist.filter((c) => c.phase === 'Pre-Launch').map((c) => c.label)
    },
    {
      phase: 'Launch Day',
      goals: launchChecklist.filter((c) => c.phase === 'Launch Day').map((c) => c.label),
      tactics: launchChecklist.filter((c) => c.phase === 'Launch Day').map((c) => c.label)
    },
    {
      phase: 'First 100 Users',
      goals: launchChecklist.filter((c) => c.phase === 'First 100 Users').map((c) => c.label),
      tactics: launchChecklist.filter((c) => c.phase === 'First 100 Users').map((c) => c.label)
    }
  ];

  const goToMarket = {
    source: 'generated',
    generatedAt: ts,
    positioning: oneLiner,
    icp: gtm.targetAudience,
    buyerPersona,
    channels: channels.slice(),
    acquisitionChannels: channels.slice(),
    hooks: gtm.hooks.slice(),
    checklist: gtm.checklist.map((c) => ({ ...c })),
    launchChecklist: launchChecklist.map((c) => ({ ...c })),
    launchPlan,
    checklistState: {},
    completedChecklistIds: [],
    contentPillars: [
      `Stories about how ${targetUsers} solve this without ${appName}`,
      `Playbooks for the first week inside ${appName}`,
      `Before/after narratives tied to: ${summarizeCleanly(ideaSummary, 80)}`
    ],
    seoGeoKeywordThemes: [
      `${appName} for ${targetUsers}`.slice(0, 80),
      summarizeCleanly(ideaSummary, 80),
      `${domain} software for ${targetUsers}`.slice(0, 80)
    ]
  };

  const apiContract = {
    basePath: `/api/v1/${slugify(appName)}`,
    authScheme: 'Bearer JWT',
    authStrategy: 'bearer',
    endpoints: endpoints.map((ep) => ({ ...ep }))
  };

  return {
    schemaVersion: '2.0',
    version: 1,
    title: appName,
    createdAt: ts,
    updatedAt: ts,
    overview,
    brief: {
      vision: oneLiner,
      problem: ideaSummary,
      targetUsers,
      coreValue: oneLiner,
      valueProposition: oneLiner,
      coreGoals: featureList.slice(),
      successMetrics: successMetrics.slice(),
      constraints: nonGoals.slice(),
      nonGoals: nonGoals.slice(),
      outOfScope: nonGoals.slice()
    },
    requirements,
    screens,
    integrations,
    architecture,
    dataModels: dataModels.map((m) => ({ ...m })),
    apis: endpoints.map((ep) => ({ ...ep })),
    apiContract,
    tasks,
    gtm,
    goToMarket,
    checklistState: {},
    completedChecklistIds: []
  };
}

function isNonGenericScreenName(name) {
  return !GENERIC_SCREEN_NAMES.has(cleanString(name).toLowerCase());
}

/**
 * Shallow-merge LLM enrichment onto a deterministic base without dropping required sections.
 * @param {object} base
 * @param {object} enrichment
 */
function mergeEnrichment(base, enrichment) {
  if (!enrichment || typeof enrichment !== 'object') return base;
  const out = structuredClone(base);

  if (enrichment.overview && typeof enrichment.overview === 'object') {
    out.overview = { ...out.overview, ...enrichment.overview };
    if (enrichment.overview.oneLiner || enrichment.overview.valueProposition) {
      const line = cleanString(
        enrichment.overview.oneLiner || enrichment.overview.valueProposition,
        out.overview.oneLiner
      );
      out.overview.oneLiner = line;
      out.overview.valueProposition = line;
      out.brief.vision = line;
      out.brief.coreValue = line;
      out.brief.valueProposition = line;
      out.gtm.oneLiner = line;
      out.goToMarket.positioning = line;
    }
    if (Array.isArray(enrichment.overview.nonGoals) && enrichment.overview.nonGoals.length) {
      const goals = enrichment.overview.nonGoals.map((g) => cleanString(g)).filter(Boolean);
      out.overview.nonGoals = goals;
      out.overview.outOfScope = goals;
      out.brief.nonGoals = goals;
      out.brief.outOfScope = goals;
      out.brief.constraints = goals;
    }
    if (Array.isArray(enrichment.overview.successMetrics) && enrichment.overview.successMetrics.length) {
      const metrics = enrichment.overview.successMetrics.map((m) => cleanString(m)).filter(Boolean);
      out.overview.successMetrics = metrics;
      out.brief.successMetrics = metrics;
    }
  }

  if (enrichment.brief && typeof enrichment.brief === 'object') {
    if (enrichment.brief.coreValue || enrichment.brief.valueProposition) {
      const line = cleanString(
        enrichment.brief.coreValue || enrichment.brief.valueProposition,
        out.brief.coreValue
      );
      out.brief.coreValue = line;
      out.brief.valueProposition = line;
      out.brief.vision = line;
      out.overview.oneLiner = line;
      out.overview.valueProposition = line;
      out.gtm.oneLiner = line;
      out.goToMarket.positioning = line;
    }
    if (Array.isArray(enrichment.brief.nonGoals) && enrichment.brief.nonGoals.length) {
      const goals = enrichment.brief.nonGoals.map((g) => cleanString(g)).filter(Boolean);
      out.brief.nonGoals = goals;
      out.brief.outOfScope = goals;
      out.brief.constraints = goals;
      out.overview.nonGoals = goals;
      out.overview.outOfScope = goals;
    }
    if (Array.isArray(enrichment.brief.successMetrics) && enrichment.brief.successMetrics.length) {
      const metrics = enrichment.brief.successMetrics.map((m) => cleanString(m)).filter(Boolean);
      out.brief.successMetrics = metrics;
      out.overview.successMetrics = metrics;
    }
  }

  if (Array.isArray(enrichment.requirements) && enrichment.requirements.length) {
    enrichment.requirements.forEach((req, i) => {
      if (!out.requirements[i] || !req || typeof req !== 'object') return;
      if (req.title) out.requirements[i].title = cleanString(req.title, out.requirements[i].title);
      if (req.description) {
        out.requirements[i].description = cleanString(
          req.description,
          out.requirements[i].description
        );
      }
      if (Array.isArray(req.acceptanceCriteria) && req.acceptanceCriteria.length) {
        out.requirements[i].acceptanceCriteria = req.acceptanceCriteria
          .map((c) => cleanString(c))
          .filter(Boolean)
          .slice(0, 6);
      }
    });
  }

  if (Array.isArray(enrichment.screens) && enrichment.screens.length) {
    enrichment.screens.forEach((scr, i) => {
      if (!out.screens[i] || !scr || typeof scr !== 'object') return;
      if (scr.name && isNonGenericScreenName(scr.name)) {
        out.screens[i].name = cleanString(scr.name, out.screens[i].name);
      }
      if (scr.purpose || scr.description) {
        const purpose = cleanString(scr.purpose || scr.description, out.screens[i].purpose);
        out.screens[i].purpose = purpose;
        out.screens[i].description = purpose;
      }
      if (Array.isArray(scr.linkedRequirements) && scr.linkedRequirements.length) {
        out.screens[i].linkedRequirements = scr.linkedRequirements.map((id) => cleanString(id)).filter(Boolean);
        out.screens[i].requirementIds = out.screens[i].linkedRequirements.slice();
        out.screens[i].linkedReqIds = out.screens[i].linkedRequirements.slice();
      }
      if (scr.wireframe && typeof scr.wireframe === 'object') {
        const wf = scr.wireframe;
        const components = Array.isArray(wf.components)
          ? wf.components
          : Array.isArray(wf.blocks)
            ? wf.blocks
            : Array.isArray(wf.elements)
              ? wf.elements
              : null;
        if (components && components.length) {
          out.screens[i].wireframe = {
            ...out.screens[i].wireframe,
            ...wf,
            components,
            blocks: components,
            elements: components
          };
        }
      }
    });
  }

  if (Array.isArray(enrichment.tasks) && enrichment.tasks.length) {
    enrichment.tasks.forEach((task, i) => {
      if (!out.tasks[i] || !task || typeof task !== 'object') return;
      if (task.title && !/^build:\s*/i.test(String(task.title))) {
        out.tasks[i].title = cleanString(task.title, out.tasks[i].title);
      }
      if (task.description) {
        out.tasks[i].description = cleanString(task.description, out.tasks[i].description);
      }
    });
  }

  if (enrichment.architecture && typeof enrichment.architecture === 'object') {
    const arch = enrichment.architecture;
    if (Array.isArray(arch.dataModels) && arch.dataModels.length) {
      out.architecture.dataModels = arch.dataModels;
      out.dataModels = arch.dataModels.map((m) => ({ ...m }));
    }
    if (Array.isArray(arch.endpoints) && arch.endpoints.length) {
      out.architecture.endpoints = arch.endpoints;
      out.apis = arch.endpoints.map((ep) => ({ ...ep }));
      out.apiContract = {
        ...(out.apiContract || {}),
        endpoints: arch.endpoints.map((ep) => ({ ...ep }))
      };
    }
    if (Array.isArray(arch.components) && arch.components.length) {
      out.architecture.components = arch.components;
    }
    if (Array.isArray(arch.nodes) && arch.nodes.length) {
      out.architecture.nodes = arch.nodes;
    }
    if (Array.isArray(arch.edges) && arch.edges.length) {
      out.architecture.edges = arch.edges.map((e) => ({
        ...e,
        label: shortEdgeLabel(e.label || e.protocol || '')
      }));
    }
    if (arch.summary) out.architecture.summary = cleanString(arch.summary, out.architecture.summary);
  }

  if (Array.isArray(enrichment.dataModels) && enrichment.dataModels.length) {
    out.dataModels = enrichment.dataModels.map((m) => ({ ...m }));
    out.architecture.dataModels = enrichment.dataModels.map((m) => ({ ...m }));
  }

  if (enrichment.apiContract?.endpoints && Array.isArray(enrichment.apiContract.endpoints)) {
    out.apiContract = { ...(out.apiContract || {}), ...enrichment.apiContract };
    out.apis = enrichment.apiContract.endpoints.map((ep) => ({ ...ep }));
    out.architecture.endpoints = enrichment.apiContract.endpoints.map((ep) => ({ ...ep }));
  }

  const gtmIn = enrichment.gtm || enrichment.goToMarket;
  if (gtmIn && typeof gtmIn === 'object') {
    out.gtm.source = 'generated';
    out.goToMarket.source = 'generated';
    if (Array.isArray(gtmIn.hooks) && gtmIn.hooks.length) {
      out.gtm.hooks = gtmIn.hooks.map((h) => cleanString(h)).filter(Boolean).slice(0, 6);
      out.goToMarket.hooks = out.gtm.hooks.slice();
    }
    const channelSrc = gtmIn.acquisitionChannels || gtmIn.channels;
    if (Array.isArray(channelSrc) && channelSrc.length) {
      const channels = channelSrc.map((c) => cleanString(c)).filter(Boolean).slice(0, 3);
      out.gtm.acquisitionChannels = channels;
      out.gtm.channels = channels;
      out.goToMarket.acquisitionChannels = channels.slice();
      out.goToMarket.channels = channels.slice();
    }
    if (gtmIn.targetAudience && typeof gtmIn.targetAudience === 'object') {
      out.gtm.targetAudience = { ...out.gtm.targetAudience, ...gtmIn.targetAudience };
      out.goToMarket.icp = out.gtm.targetAudience;
    } else if (gtmIn.icp && typeof gtmIn.icp === 'object') {
      out.gtm.targetAudience = { ...out.gtm.targetAudience, ...gtmIn.icp };
      out.goToMarket.icp = out.gtm.targetAudience;
    }
    if (gtmIn.buyerPersona) {
      out.gtm.buyerPersona = cleanString(gtmIn.buyerPersona);
      out.goToMarket.buyerPersona = out.gtm.buyerPersona;
      if (out.gtm.targetAudience) out.gtm.targetAudience.buyerPersona = out.gtm.buyerPersona;
    }
    if (gtmIn.oneLiner) {
      out.gtm.oneLiner = cleanString(gtmIn.oneLiner, out.gtm.oneLiner);
      out.goToMarket.positioning = out.gtm.oneLiner;
    }
    const checklistSrc = gtmIn.checklist || gtmIn.launchChecklist;
    if (Array.isArray(checklistSrc) && checklistSrc.length) {
      const normalized = checklistSrc.slice(0, 10).map((item, index) => {
        if (typeof item === 'string') {
          return {
            id: `gtm-${index + 1}`,
            phase: index < 4 ? 'Pre-Launch' : index < 7 ? 'Launch Day' : 'First 100 Users',
            label: item,
            text: item,
            title: item,
            done: false
          };
        }
        const label = cleanString(item.label || item.text || item.title || item.goals?.[0], `Item ${index + 1}`);
        return {
          id: cleanString(item.id, `gtm-${index + 1}`),
          phase: cleanString(item.phase, index < 4 ? 'Pre-Launch' : index < 7 ? 'Launch Day' : 'First 100 Users'),
          label,
          text: cleanString(item.text || item.title || label),
          title: cleanString(item.title || item.text || label),
          done: false
        };
      });
      out.gtm.launchChecklist = normalized;
      out.gtm.checklist = normalized.map((c) => ({ ...c }));
      out.goToMarket.launchChecklist = normalized.map((c) => ({ ...c }));
      out.goToMarket.checklist = normalized.map((c) => ({ ...c }));
      out.goToMarket.launchPlan = [
        {
          phase: 'Pre-Launch',
          goals: normalized.filter((c) => c.phase === 'Pre-Launch').map((c) => c.label),
          tactics: normalized.filter((c) => c.phase === 'Pre-Launch').map((c) => c.label)
        },
        {
          phase: 'Launch Day',
          goals: normalized.filter((c) => c.phase === 'Launch Day').map((c) => c.label),
          tactics: normalized.filter((c) => c.phase === 'Launch Day').map((c) => c.label)
        },
        {
          phase: 'First 100 Users',
          goals: normalized.filter((c) => c.phase === 'First 100 Users').map((c) => c.label),
          tactics: normalized.filter((c) => c.phase === 'First 100 Users').map((c) => c.label)
        }
      ];
    }
  }

  // Hard guarantees after merge.
  out.gtm.source = 'generated';
  out.goToMarket.source = 'generated';
  if (!Array.isArray(out.architecture.dataModels) || !out.architecture.dataModels.length) {
    out.architecture.dataModels = out.dataModels || [];
  }
  if (!Array.isArray(out.architecture.endpoints) || !out.architecture.endpoints.length) {
    out.architecture.endpoints = out.apis || out.apiContract?.endpoints || [];
  }
  if (!Array.isArray(out.dataModels) || !out.dataModels.length) {
    out.dataModels = out.architecture.dataModels.slice();
  }
  if (!Array.isArray(out.apis) || !out.apis.length) {
    out.apis = (out.architecture.endpoints || []).slice();
  }

  out.updatedAt = nowIso();
  return out;
}

async function defaultLlmEnrich(input, baseSpec, deps = {}) {
  const apiKey = deps.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const OpenAI = deps.OpenAI || require('openai');
  const client = deps.openaiClient || new OpenAI({ apiKey });
  const model = deps.model || process.env.OPENAI_SPEC_V2_FAST_MODEL || 'gpt-4o-mini';
  const timeoutMs = Number(deps.timeoutMs || process.env.SPEC_WIZARD_LLM_TIMEOUT_MS || 14000);

  const system = [
    'You enrich a founder-friendly Spec 2.0 JSON for non-technical builders.',
    'Return ONLY compact JSON with keys as available: overview, brief, requirements, screens, tasks, architecture, gtm.',
    'Language: plain grammatical English. NEVER concatenate "{appName} helps {targetUsers} {ideaSummary}" raw — write a real sentence for oneLiner/coreValue/valueProposition.',
    'Screens: 5–6 domain-specific names (NEVER generic Home / Core Flow / Onboarding / Settings). Include purpose + linkedRequirements (REQ-xxx) + wireframe.components.',
    'Requirements: concrete titles/descriptions + 2–3 domain acceptanceCriteria each (NEVER "Users can complete: X").',
    'Tasks: concrete ordered MVP titles (NEVER "Build: X"), linked to REQ-xxx / SCR-xxx.',
    'Architecture MUST include dataModels (4–5 entities with fields), endpoints (5–7 REST with method/path/purpose/auth), components, nodes, and edges with labels ≤ 22 chars.',
    'gtm MUST set source to "generated" (never "demo"), include targetAudience, buyerPersona, oneLiner, hooks, channels (exactly 3 domain-specific first-week actions), and checklist (8–10 items with stable ids gtm-1..gtm-N and done:false).',
    'nonGoals/outOfScope must be concrete domain exclusions (never "Keep the MVP small").',
    'Do not invent IDs that break REQ-/SCR-/TASK-/API- patterns. Do not remove sections.'
  ].join(' ');

  const user = JSON.stringify({
    wizard: {
      appName: input.appName,
      ideaSummary: input.ideaSummary,
      targetUsers: input.targetUsers,
      mustHaveFeatures: input.mustHaveFeatures,
      selectedIntegrations: input.selectedIntegrations,
      launchGoal: input.launchGoal
    },
    base: {
      overview: baseSpec.overview,
      brief: {
        coreValue: baseSpec.brief?.coreValue,
        nonGoals: baseSpec.brief?.nonGoals,
        successMetrics: baseSpec.brief?.successMetrics
      },
      requirementTitles: baseSpec.requirements.map((r) => ({ id: r.id, title: r.title })),
      screenNames: baseSpec.screens.map((s) => ({ id: s.id, name: s.name })),
      taskTitles: baseSpec.tasks.map((t) => ({ id: t.id, title: t.title })),
      architecture: {
        dataModels: baseSpec.architecture?.dataModels,
        endpoints: baseSpec.architecture?.endpoints,
        components: baseSpec.architecture?.components
      },
      integrations: baseSpec.integrations.map((i) => i.name),
      gtm: baseSpec.gtm
    }
  });

  const completionPromise = client.chat.completions.create({
    model,
    temperature: 0.4,
    max_tokens: 3600,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
  });

  const timed = await Promise.race([
    completionPromise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error('LLM enrichment timed out')), timeoutMs);
    })
  ]);

  const raw = timed?.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? parsed : null;
}

/**
 * Generate a complete Spec 2.0 document, optionally enriching via LLM.
 * Never throws due to LLM failures — always returns a rich deterministic spec.
 *
 * @param {object} input wizard fields
 * @param {{ enrichWithLlm?: Function, skipLlm?: boolean }} [deps]
 * @returns {Promise<{ specV2: object, source: 'llm'|'deterministic' }>}
 */
async function generateFounderSpecV2(input, deps = {}) {
  const base = buildDeterministicSpecV2(input);
  if (deps.skipLlm) {
    return { specV2: base, source: 'deterministic' };
  }

  const enrichFn = deps.enrichWithLlm || defaultLlmEnrich;
  try {
    const enrichment = await enrichFn(input, base, deps);
    if (enrichment) {
      return { specV2: mergeEnrichment(base, enrichment), source: 'llm' };
    }
  } catch (_err) {
    // Rock-solid fallback — never 500 because the model timed out.
  }
  return { specV2: base, source: 'deterministic' };
}

module.exports = {
  INTEGRATION_CATALOG,
  buildDeterministicSpecV2,
  mergeEnrichment,
  generateFounderSpecV2,
  buildWireframe,
  padId,
  resolveIntegration,
  composeCoreValue,
  detectDomain,
  shortEdgeLabel,
  isNonGenericScreenName,
  featureVerbPhrase,
  buildBuyerPersona,
  pickAcquisitionChannels,
  featureScreenName,
  primaryActionLabel,
  sampleTableRows,
  summarizeCleanly,
  taskTitleFor
};
