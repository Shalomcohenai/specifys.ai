'use strict';

/**
 * Sprint 13 Track A — optional app naming + consistent rename across a Spec 2.0 doc.
 */

const { mapStrings, cleanString } = require('./english-language');

const DOMAIN_NAME_HINTS = Object.freeze([
  [/barber|salon|haircut|hairstyl/i, 'SalonBook'],
  [/yoga|pilates|studio class/i, 'FlowBook'],
  [/invoice|billing|freelancer pay/i, 'Ledgerly'],
  [/habit|streak|check-?in/i, 'PulseHabit'],
  [/crm|pipeline|deal board/i, 'PipelineHQ'],
  [/ticket|support desk|helpdesk/i, 'TicketFlow'],
  [/loyalty|rewards|stamps/i, 'StampLocal'],
  [/course|lesson|tutor/i, 'LessonLane'],
  [/monitor|uptime|alert|ops/i, 'PulseOps'],
  [/appointment|booking|schedul/i, 'BookEasy'],
  [/ai agent|copilot|llm/i, 'AgentDesk']
]);

function titleCaseWords(value) {
  return cleanString(value)
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function significantWords(text) {
  const stop = new Set([
    'a',
    'an',
    'the',
    'and',
    'or',
    'for',
    'to',
    'of',
    'in',
    'on',
    'with',
    'without',
    'from',
    'by',
    'who',
    'that',
    'which',
    'app',
    'application',
    'platform',
    'tool',
    'product',
    'service',
    'help',
    'helps',
    'let',
    'lets',
    'users',
    'user',
    'people',
    'small',
    'simple',
    'easy'
  ]);
  return cleanString(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stop.has(w));
}

/**
 * Suggest a short, sensible English product name from the idea.
 * Deterministic — no LLM required (keeps English-only paths fast).
 */
function suggestAppName(ideaSummary, targetUsers = '') {
  const idea = cleanString(ideaSummary);
  const users = cleanString(targetUsers);
  const hay = `${idea} ${users}`;

  for (const [pattern, name] of DOMAIN_NAME_HINTS) {
    if (pattern.test(hay)) return name;
  }

  const words = significantWords(idea);
  if (words.length >= 2) {
    const a = titleCaseWords(words[0]).replace(/\s+/g, '');
    const b = titleCaseWords(words[1]).replace(/\s+/g, '');
    const combo = `${a}${b}`.slice(0, 24);
    if (combo.length >= 4) return combo;
  }
  if (words.length === 1) {
    const one = titleCaseWords(words[0]).replace(/\s+/g, '');
    return `${one}App`.slice(0, 24);
  }

  const userWord = significantWords(users)[0];
  if (userWord) {
    return `${titleCaseWords(userWord).replace(/\s+/g, '')}Hub`.slice(0, 24);
  }
  return 'LaunchPad';
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rename the app consistently across display strings in a Spec.
 * Keeps SCR-/REQ-/TASK- ids and routes intact (string walker skips id/route keys).
 *
 * @param {object} spec
 * @param {string} newName
 * @returns {{ specV2: object, previousName: string, nameSuggested: false }}
 */
function renameAppInSpec(spec, newName) {
  const nextName = cleanString(newName);
  if (!nextName) {
    const err = new Error('Please provide a new app name.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  if (nextName.length > 80) {
    const err = new Error('App name must be 80 characters or fewer.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const previousName = cleanString(spec?.title || spec?.overview?.appName, 'Untitled App');
  if (previousName === nextName) {
    return {
      specV2: {
        ...spec,
        updatedAt: new Date().toISOString(),
        metadata: {
          ...(spec.metadata && typeof spec.metadata === 'object' ? spec.metadata : {}),
          nameSuggested: false
        }
      },
      previousName,
      nameSuggested: false
    };
  }

  const pattern = new RegExp(`\\b${escapeRegExp(previousName)}\\b`, 'g');
  const replaced = mapStrings(spec, (text, path) => {
    if (!text) return text;
    // Do not rewrite preserved original input blobs if present.
    if (path.startsWith('metadata.originalInput') || path.startsWith('originalInput')) {
      return text;
    }
    return text.replace(pattern, nextName);
  });

  const overview = {
    ...(replaced.overview && typeof replaced.overview === 'object' ? replaced.overview : {}),
    appName: nextName
  };
  const metadata = {
    ...(replaced.metadata && typeof replaced.metadata === 'object' ? replaced.metadata : {}),
    nameSuggested: false,
    renamedAt: new Date().toISOString(),
    previousName
  };

  const version = (Number(spec?.version) || 1) + 1;
  return {
    specV2: {
      ...replaced,
      title: nextName,
      overview,
      metadata,
      version,
      updatedAt: new Date().toISOString()
    },
    previousName,
    nameSuggested: false
  };
}

module.exports = {
  suggestAppName,
  renameAppInSpec,
  DOMAIN_NAME_HINTS
};
