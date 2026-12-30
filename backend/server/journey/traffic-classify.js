'use strict';

/**
 * Sprint 12 Track A — conservative traffic classification.
 *
 * Rules (documented + unit-tested):
 * 1. internal wins over bot when both match
 * 2. Never drop events — only classify
 * 3. When unsure, classify as human
 * 4. Do not classify by country
 * 5. navigator.webdriver alone is sufficient for suspected_bot
 * 6. Other weak automation signals still need two independent hits
 */

const { isAdminEmail } = require('../admin-config');

const INTERNAL_EMAIL_DOMAINS = Object.freeze(['mail.grokbot.com']);

const KNOWN_BOT_UA =
  /bot|crawl|spider|slurp|facebookexternalhit|bingpreview|linkedinbot|twitterbot|embedly|quora link preview|showyoubot|outbrain|pinterest\/0\.|redditbot|applebot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic|chatgpt|ccbot|google-extended|amazonbot|yandexbot|duckduckbot|baiduspider|sogou|exabot|facebot|ia_archiver/i;

const AUTOMATION_UA =
  /headless|phantomjs|selenium|webdriver|puppeteer|playwright|cypress|nightmare|jsdom|cheerio|httpclient|python-requests|go-http-client|java\/|okhttp|curl\/|wget\/|libwww|scrapy|axios\/|node-fetch|undici/i;

/**
 * @param {string|null|undefined} email
 * @returns {boolean}
 */
function isInternalEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (isAdminEmail(normalized)) return true;
  const at = normalized.lastIndexOf('@');
  if (at < 0) return false;
  const domain = normalized.slice(at + 1);
  return INTERNAL_EMAIL_DOMAINS.includes(domain);
}

/**
 * @param {string|null|undefined} host
 * @returns {boolean}
 */
function isInternalHost(host) {
  const h = String(host || '')
    .trim()
    .toLowerCase()
    .split(':')[0];
  if (!h) return false;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0') return true;
  if (h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.test') || h.endsWith('.lan')) {
    return true;
  }
  // Vercel / preview / staging hosts
  if (h.endsWith('.vercel.app') || h.endsWith('.now.sh')) return true;
  if (h.includes('preview') && (h.includes('specifys') || h.endsWith('.onrender.com'))) return true;
  return false;
}

/**
 * Conservative bot detection from user-agent and automation signals.
 * @param {{
 *   userAgent?: string|null,
 *   automationSignals?: {
 *     webdriver?: boolean,
 *     headlessHint?: boolean,
 *     missingLanguage?: boolean,
 *     zeroScreen?: boolean
 *   }|null
 * }} input
 * @returns {{ suspected: boolean, reason: string|null }}
 */
function detectSuspectedBot(input = {}) {
  const ua = String(input.userAgent || '');
  if (!ua.trim()) {
    // Empty UA is suspicious but not definitive alone — treat as bot only with another signal.
    const signals = input.automationSignals || {};
    if (signals.webdriver || signals.headlessHint || signals.zeroScreen) {
      return { suspected: true, reason: 'empty_ua_with_automation' };
    }
    return { suspected: false, reason: null };
  }

  if (KNOWN_BOT_UA.test(ua)) {
    return { suspected: true, reason: 'known_bot_ua' };
  }
  if (AUTOMATION_UA.test(ua)) {
    return { suspected: true, reason: 'automation_ua' };
  }

  const signals = input.automationSignals || {};
  // A real visitor browser does not set navigator.webdriver.
  if (signals.webdriver) {
    return { suspected: true, reason: 'webdriver' };
  }
  // Other weak signals still need two independent hits when UA looks human.
  let score = 0;
  if (signals.headlessHint) score += 1;
  if (signals.missingLanguage) score += 1;
  if (signals.zeroScreen) score += 1;
  if (score >= 2) {
    return { suspected: true, reason: 'automation_signals' };
  }

  return { suspected: false, reason: null };
}

/**
 * Decide trafficClass for a journey event.
 * @param {{
 *   clientInternal?: boolean,
 *   email?: string|null,
 *   host?: string|null,
 *   pageHost?: string|null,
 *   userAgent?: string|null,
 *   automationSignals?: object|null,
 *   lemonTestMode?: boolean
 * }} input
 * @returns {{ trafficClass: 'human'|'suspected_bot'|'internal', classReason: string }}
 */
function classifyTraffic(input = {}) {
  if (input.lemonTestMode) {
    return { trafficClass: 'internal', classReason: 'lemon_test_mode' };
  }
  if (input.clientInternal === true) {
    return { trafficClass: 'internal', classReason: 'client_internal_flag' };
  }
  if (isInternalEmail(input.email)) {
    return { trafficClass: 'internal', classReason: 'internal_account' };
  }
  if (isInternalHost(input.host) || isInternalHost(input.pageHost)) {
    return { trafficClass: 'internal', classReason: 'internal_host' };
  }

  const bot = detectSuspectedBot({
    userAgent: input.userAgent,
    automationSignals: input.automationSignals
  });
  if (bot.suspected) {
    return { trafficClass: 'suspected_bot', classReason: bot.reason || 'suspected_bot' };
  }

  return { trafficClass: 'human', classReason: 'default' };
}

module.exports = {
  INTERNAL_EMAIL_DOMAINS,
  isInternalEmail,
  isInternalHost,
  detectSuspectedBot,
  classifyTraffic
};
