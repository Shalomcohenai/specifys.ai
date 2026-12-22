/**
 * Analytics Tracker
 * Client-side dual-write telemetry: Firestore analytics_events + GA4.
 *
 * GA4 page_view events remain owned by ga4-wrapper.js.
 * Funnel events go through trackCanonicalEvent / helpers below.
 * Failures never throw or break user flows.
 */

(function () {
  'use strict';

  if (typeof window === 'undefined') {
    return;
  }
  if (window.__analyticsTrackerLoaded) {
    return;
  }
  window.__analyticsTrackerLoaded = true;

  const ANON_STORAGE_KEY = 'specifys_analytics_anon_id';
  const FIRST_VISIT_DAY_KEY = 'specifys_analytics_first_visit_day';
  const LANDING_VISIT_SESSION_KEY = 'specifys_landing_page_visit_sent';
  const USER_RETURNED_SESSION_KEY = 'specifys_user_returned_sent';
  const SIGNUP_STARTED_SESSION_KEY = 'specifys_signup_started_sent';

  function getApiBaseUrl() {
    try {
      if (typeof window.getApiBaseUrl === 'function') {
        const url = window.getApiBaseUrl();
        if (url && String(url).trim()) {
          return String(url).replace(/\/$/, '');
        }
      }
      const fallback = window.API_BASE_URL || window.SPECIFYS_BACKEND_URL || window.BACKEND_URL || '';
      return String(fallback).replace(/\/$/, '');
    } catch (_) {
      return '';
    }
  }

  function isDevHost() {
    try {
      const hostname = (window.location.hostname || '').toLowerCase();
      const devHosts = new Set(['', 'localhost', '127.0.0.1', '::1']);
      if (devHosts.has(hostname)) return true;
      if (hostname.endsWith('.local') || hostname.endsWith('.localhost') || hostname.endsWith('.lan')) {
        return true;
      }
      const search = window.location.search || '';
      const hash = window.location.hash || '';
      return /(?:[?&#])(debug-console|debugConsole)=(?:1|true)/i.test(`${search}${hash}`);
    } catch (e) {
      return false;
    }
  }

  function warnAnalyticsFailure(endpoint, response, networkError) {
    if (!isDevHost()) return;
    try {
      const original = window.__SPECIFYS_ORIGINAL_CONSOLE__;
      const warn = (original && original.warn) ? original.warn.bind(console) : console.warn;
      if (networkError) {
        warn('[analytics-tracker] Request failed:', endpoint, networkError.message || networkError);
        return;
      }
      if (response && !response.ok) {
        warn('[analytics-tracker] Non-OK response:', response.status, endpoint);
      }
    } catch (_) {
      /* ignore */
    }
  }

  function uuid() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    } catch (_) {
      /* fall through */
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getAnonId() {
    try {
      const existing = window.localStorage.getItem(ANON_STORAGE_KEY);
      if (existing) return existing;
      const next = uuid();
      window.localStorage.setItem(ANON_STORAGE_KEY, next);
      return next;
    } catch (e) {
      return uuid();
    }
  }

  function getUtmParams() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
      return keys.reduce((acc, key) => {
        const value = params.get(key);
        if (value) acc[key] = value;
        return acc;
      }, {});
    } catch (_) {
      return {};
    }
  }

  function sessionGet(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function sessionSet(key, value) {
    try {
      window.sessionStorage.setItem(key, value);
    } catch (_) {
      /* ignore */
    }
  }

  function localGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function localSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {
      /* ignore */
    }
  }

  function todayUtcDay() {
    try {
      return new Date().toISOString().slice(0, 10);
    } catch (_) {
      return String(Date.now());
    }
  }

  function ensureFirstVisitDay() {
    const existing = localGet(FIRST_VISIT_DAY_KEY);
    if (existing) return existing;
    const day = todayUtcDay();
    localSet(FIRST_VISIT_DAY_KEY, day);
    return day;
  }

  function daysSince(dayStr) {
    try {
      if (!dayStr) return null;
      const then = Date.parse(dayStr + 'T00:00:00Z');
      if (!Number.isFinite(then)) return null;
      const now = Date.now();
      return Math.max(0, Math.floor((now - then) / (24 * 60 * 60 * 1000)));
    } catch (_) {
      return null;
    }
  }

  async function postToAnalytics(path, body) {
    const base = getApiBaseUrl();
    if (!base) {
      warnAnalyticsFailure(path, null, new Error('API base URL is empty — is config.js loaded?'));
      return;
    }
    const endpoint = `${base}${path.startsWith('/') ? path : `/${path}`}`;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(body.headers || {}) },
        body: JSON.stringify(body.payload)
      });
      if (!response.ok) {
        warnAnalyticsFailure(endpoint, response, null);
      }
      return response;
    } catch (error) {
      warnAnalyticsFailure(endpoint, null, error);
      return null;
    }
  }

  async function getAuthHeaders() {
    try {
      if (typeof firebase === 'undefined' || !firebase.auth || !firebase.auth().currentUser) {
        return {};
      }
      const token = await firebase.auth().currentUser.getIdToken();
      return { Authorization: `Bearer ${token}` };
    } catch (_) {
      return {};
    }
  }

  async function getUserId() {
    try {
      if (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) {
        return firebase.auth().currentUser.uid;
      }
    } catch (_) {
      /* ignore */
    }
    return null;
  }

  function sendToGa4(eventName, props) {
    try {
      if (window.analytics && typeof window.analytics.event === 'function') {
        window.analytics.event(eventName, props);
        return;
      }
      if (typeof window.gtag === 'function') {
        window.gtag('event', eventName, props);
      }
    } catch (_) {
      /* never break the page */
    }
  }

  function sanitizeProps(props) {
    const out = {};
    if (!props || typeof props !== 'object') return out;
    Object.keys(props).forEach((key) => {
      const value = props[key];
      if (value === undefined || value === null || typeof value === 'function') return;
      if (typeof value === 'object') {
        try {
          out[key] = JSON.parse(JSON.stringify(value));
        } catch (_) {
          /* skip non-serializable */
        }
        return;
      }
      out[key] = value;
    });
    return out;
  }

  /**
   * Dual-write a canonical funnel / WP5 event to Firestore + GA4.
   * @param {string} eventName
   * @param {object} [properties]
   * @param {{ entityId?: string, entityType?: string, userId?: string|null }} [options]
   */
  async function trackCanonicalEvent(eventName, properties = {}, options = {}) {
    try {
      if (!eventName || typeof eventName !== 'string') return;

      const anonId = getAnonId();
      const uid = options.userId !== undefined ? options.userId : await getUserId();
      const props = sanitizeProps({
        anon_id: anonId,
        ...(uid ? { uid } : {}),
        ...properties
      });

      const entityId = options.entityId || props.spec_id || props.uid || eventName;
      const entityType = options.entityType || 'funnel';

      sendToGa4(eventName, props);

      await postToAnalytics('/api/analytics/event', {
        headers: uid ? await getAuthHeaders() : {},
        payload: {
          type: eventName,
          entityId: String(entityId),
          entityType,
          userId: uid || null,
          anonId,
          metadata: props
        }
      });
    } catch (_) {
      /* Non-critical — never break user flows */
    }
  }

  async function trackPageView(page, metadata = {}) {
    try {
      const userId = await getUserId();
      const anonId = getAnonId();
      await postToAnalytics('/api/analytics/page-view', {
        headers: userId ? await getAuthHeaders() : {},
        payload: {
          page,
          userId,
          metadata: {
            anonId,
            anon_id: anonId,
            ...metadata
          }
        }
      });
    } catch (error) {
      // Non-critical
    }
  }

  async function trackButtonClick(buttonId, context = {}) {
    try {
      const userId = await getUserId();
      await postToAnalytics('/api/analytics/event', {
        headers: userId ? await getAuthHeaders() : {},
        payload: {
          type: 'button_click',
          entityId: buttonId,
          entityType: 'button',
          userId,
          anonId: getAnonId(),
          metadata: context
        }
      });

      if (window.analytics && typeof window.analytics.trackButton === 'function') {
        window.analytics.trackButton(buttonId, context);
      } else if (typeof gtag !== 'undefined') {
        gtag('event', 'click', {
          event_category: 'Button Click',
          event_label: buttonId,
          ...context
        });
      }
    } catch (error) {
      // Non-critical
    }
  }

  async function trackFunnelStep(step, userId = null, metadata = {}) {
    try {
      if (!userId) {
        userId = await getUserId();
      }

      await postToAnalytics('/api/analytics/event', {
        headers: userId ? await getAuthHeaders() : {},
        payload: {
          type: 'funnel_step',
          entityId: step,
          entityType: 'funnel',
          userId,
          anonId: getAnonId(),
          metadata
        }
      });

      if (window.analytics && typeof window.analytics.event === 'function') {
        window.analytics.event('funnel_step', {
          event_category: 'Funnel',
          event_label: step,
          funnel_step: step,
          ...metadata
        });
      } else if (typeof gtag !== 'undefined') {
        gtag('event', 'funnel_step', {
          event_category: 'Funnel',
          event_label: step,
          funnel_step: step,
          ...metadata
        });
      }
    } catch (error) {
      // Non-critical
    }
  }

  async function trackEvent(type, entityId, entityType, metadata = {}) {
    try {
      const userId = await getUserId();
      const anonId = getAnonId();
      await postToAnalytics('/api/analytics/event', {
        headers: userId ? await getAuthHeaders() : {},
        payload: {
          type,
          entityId,
          entityType,
          userId,
          anonId,
          metadata: {
            anon_id: anonId,
            ...metadata
          }
        }
      });

      if (window.analytics && typeof window.analytics.event === 'function') {
        window.analytics.event(type, {
          event_category: entityType,
          event_label: entityId,
          anon_id: anonId,
          ...metadata
        });
      } else if (typeof gtag !== 'undefined') {
        gtag('event', type, {
          event_category: entityType,
          event_label: entityId,
          anon_id: anonId,
          ...metadata
        });
      }
    } catch (error) {
      // Non-critical
    }
  }

  // ----- Canonical funnel helpers -----

  function trackLandingPageVisit(extra = {}) {
    try {
      if (sessionGet(LANDING_VISIT_SESSION_KEY)) return Promise.resolve();
      sessionSet(LANDING_VISIT_SESSION_KEY, '1');
      ensureFirstVisitDay();
      const path = (window.location && (window.location.pathname + window.location.search)) || '/';
      return trackCanonicalEvent('landing_page_visit', {
        landing_path: path,
        referrer: (typeof document !== 'undefined' && document.referrer) || undefined,
        ...getUtmParams(),
        ...extra
      }, { entityId: path, entityType: 'page' });
    } catch (_) {
      return Promise.resolve();
    }
  }

  function trackBriefStarted(stage, extra = {}) {
    const resolved = stage === 'first_message' ? 'first_message' : 'panel_open';
    return trackCanonicalEvent('brief_started', {
      stage: resolved,
      ...extra
    }, { entityId: resolved, entityType: 'brief' });
  }

  function trackSignupStarted(method, extra = {}) {
    try {
      if (sessionGet(SIGNUP_STARTED_SESSION_KEY)) return Promise.resolve();
      sessionSet(SIGNUP_STARTED_SESSION_KEY, '1');
      return trackCanonicalEvent('signup_started', {
        method: method || 'email',
        ...extra
      }, { entityId: method || 'email', entityType: 'auth' });
    } catch (_) {
      return Promise.resolve();
    }
  }

  /**
   * Emit signup_completed and stitch anon_id -> uid (GA4 identify + Firestore metadata).
   */
  async function trackSignupCompleted(uid, extra = {}) {
    try {
      if (!uid) return;
      const anonId = getAnonId();
      ensureFirstVisitDay();

      try {
        if (window.analytics && typeof window.analytics.identify === 'function') {
          window.analytics.identify(uid, { anon_id: anonId, stitched: true });
        } else if (typeof window.gtag === 'function') {
          window.gtag('set', { user_id: uid, anon_id: anonId });
        }
      } catch (_) {
        /* ignore identify failures */
      }

      await trackCanonicalEvent('signup_completed', {
        uid,
        anon_id: anonId,
        stitched: true,
        method: extra.method || 'email',
        ...extra
      }, { entityId: uid, entityType: 'auth', userId: uid });
    } catch (_) {
      /* Non-critical */
    }
  }

  async function trackProjectCreated(specId, projectNumber, extra = {}) {
    try {
      const props = {
        spec_id: specId,
        ...(projectNumber != null ? { project_number: projectNumber } : {}),
        ...extra
      };
      await trackCanonicalEvent('project_created', props, {
        entityId: specId || 'project',
        entityType: 'project'
      });
      if (projectNumber === 2) {
        await trackCanonicalEvent('second_project_created', props, {
          entityId: specId || 'project',
          entityType: 'project'
        });
      }
    } catch (_) {
      /* Non-critical */
    }
  }

  function trackSecondProjectCreated(specId, extra = {}) {
    return trackCanonicalEvent('second_project_created', {
      spec_id: specId,
      project_number: 2,
      ...extra
    }, { entityId: specId || 'project', entityType: 'project' });
  }

  function trackOverviewGenerated(specId, extra = {}) {
    return trackCanonicalEvent('overview_generated', {
      spec_id: specId,
      ...extra
    }, { entityId: specId || 'overview', entityType: 'spec' });
  }

  function trackOverviewApproved(specId, extra = {}) {
    return trackCanonicalEvent('overview_approved', {
      spec_id: specId,
      ...extra
    }, { entityId: specId || 'overview', entityType: 'spec' });
  }

  function trackFullSpecGenerated(specId, extra = {}) {
    return trackCanonicalEvent('full_spec_generated', {
      spec_id: specId,
      ...extra
    }, { entityId: specId || 'spec', entityType: 'spec' });
  }

  function trackExportCompleted(exportFormat, specId, extra = {}) {
    return trackCanonicalEvent('export_completed', {
      export_format: exportFormat || 'unknown',
      export_target: extra.export_target || exportFormat || 'unknown',
      ...(specId ? { spec_id: specId } : {}),
      ...extra
    }, { entityId: specId || exportFormat || 'export', entityType: 'export' });
  }

  function trackMcpConnected(extra = {}) {
    return trackCanonicalEvent('mcp_connected', {
      source: extra.source || 'unknown',
      ...extra
    }, { entityId: 'mcp', entityType: 'mcp' });
  }

  function trackUserReturned(extra = {}) {
    try {
      if (sessionGet(USER_RETURNED_SESSION_KEY)) return Promise.resolve();
      const firstDay = ensureFirstVisitDay();
      const days = daysSince(firstDay);
      if (days == null || days < 1) return Promise.resolve();
      sessionSet(USER_RETURNED_SESSION_KEY, '1');
      return trackCanonicalEvent('user_returned', {
        days_since_first_visit: days,
        first_visit_day: firstDay,
        ...extra
      }, { entityId: 'session', entityType: 'engagement' });
    } catch (_) {
      return Promise.resolve();
    }
  }

  function trackOverviewEdited(specId, extra = {}) {
    return trackCanonicalEvent('overview_edited', {
      spec_id: specId,
      ...extra
    }, { entityId: specId || 'overview', entityType: 'spec' });
  }

  function trackLockedEditClicked(specId, extra = {}) {
    return trackCanonicalEvent('locked_edit_clicked', {
      ...(specId ? { spec_id: specId } : {}),
      feature: extra.feature || 'overview_edit',
      ...extra
    }, { entityId: specId || 'locked_edit', entityType: 'ux' });
  }

  // ----- Sprint 2 living-workspace activation helpers -----

  function trackWorkspaceTabViewed(tabName, extra = {}) {
    return trackCanonicalEvent('workspace_tab_viewed', {
      tab_name: tabName || 'unknown',
      ...extra
    }, { entityId: extra.spec_id || tabName || 'tab', entityType: 'workspace' });
  }

  function trackRequirementEdited(requirementId, extra = {}) {
    return trackCanonicalEvent('requirement_edited', {
      requirement_id: requirementId || 'unknown',
      ...extra
    }, { entityId: extra.spec_id || requirementId || 'requirement', entityType: 'workspace' });
  }

  function trackInlineAiRefineApplied(target, extra = {}) {
    return trackCanonicalEvent('inline_ai_refine_applied', {
      target: target || 'unknown',
      ...extra
    }, { entityId: extra.spec_id || target || 'refine', entityType: 'workspace' });
  }

  function trackImpactPreviewViewed(extra = {}) {
    return trackCanonicalEvent('impact_preview_viewed', {
      ...extra
    }, { entityId: extra.spec_id || extra.change_id || 'impact', entityType: 'workspace' });
  }

  function trackVersionRestored(versionId, extra = {}) {
    return trackCanonicalEvent('version_restored', {
      version_id: versionId || 'unknown',
      ...extra
    }, { entityId: extra.spec_id || versionId || 'version', entityType: 'workspace' });
  }

  function trackChatApplyToSpecClicked(extra = {}) {
    return trackCanonicalEvent('chat_apply_to_spec_clicked', {
      ...extra
    }, { entityId: extra.spec_id || extra.message_id || 'chat_apply', entityType: 'workspace' });
  }

  function trackTaskChecked(taskId, extra = {}) {
    return trackCanonicalEvent('task_checked', {
      task_id: taskId || 'unknown',
      checked: extra.checked !== undefined ? extra.checked : true,
      ...extra
    }, { entityId: extra.spec_id || taskId || 'task', entityType: 'workspace' });
  }

  function trackTaskPromptCopied(taskId, extra = {}) {
    return trackCanonicalEvent('task_prompt_copied', {
      task_id: taskId || 'unknown',
      ...extra
    }, { entityId: extra.template_id || extra.spec_id || taskId || 'task_prompt', entityType: 'workspace' });
  }

  function trackAgentPackExported(exportFormat, extra = {}) {
    return trackCanonicalEvent('agent_pack_exported', {
      export_format: exportFormat || 'unknown',
      ...extra
    }, { entityId: extra.spec_id || exportFormat || 'agent_pack', entityType: 'workspace' });
  }

  function trackShareLinkCreated(extra = {}) {
    return trackCanonicalEvent('share_link_created', {
      ...extra
    }, { entityId: extra.spec_id || 'share', entityType: 'workspace' });
  }

  function trackTemplateExplored(templateId, extra = {}) {
    return trackCanonicalEvent('template_explored', {
      template_id: templateId || 'unknown',
      ...extra
    }, { entityId: templateId || 'template', entityType: 'template' });
  }

  function trackTemplateCloned(templateId, extra = {}) {
    return trackCanonicalEvent('template_cloned', {
      template_id: templateId || 'unknown',
      ...extra
    }, { entityId: templateId || 'template', entityType: 'template' });
  }

  /**
   * Count the caller's specs and emit project_created (+ second_project_created when count === 2).
   */
  async function trackProjectCreatedForUser(specId, extra = {}) {
    try {
      let projectNumber = extra.project_number;
      if (projectNumber == null) {
        try {
          const user = typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser;
          if (user && firebase.firestore) {
            const snap = await firebase.firestore()
              .collection('specs')
              .where('userId', '==', user.uid)
              .get();
            projectNumber = snap.size;
          }
        } catch (_) {
          projectNumber = null;
        }
      }
      await trackProjectCreated(specId, projectNumber, extra);
    } catch (_) {
      try {
        await trackProjectCreated(specId, null, extra);
      } catch (__) {
        /* ignore */
      }
    }
  }

  function maybeAutoTrackLandingAndReturn() {
    try {
      const path = (window.location && window.location.pathname) || '';
      const isLanding = path === '/' || path === '/index.html';
      if (isLanding) {
        trackLandingPageVisit().catch(function () {});
      }

      const hasVisitedFlag = localGet('hasVisited');
      const firstDay = localGet(FIRST_VISIT_DAY_KEY);
      if (hasVisitedFlag || (firstDay && daysSince(firstDay) >= 1)) {
        trackUserReturned().catch(function () {});
      } else {
        ensureFirstVisitDay();
      }
    } catch (_) {
      /* ignore */
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', maybeAutoTrackLandingAndReturn);
    } else {
      maybeAutoTrackLandingAndReturn();
    }
  }

  window.analyticsTracker = {
    trackPageView,
    trackButtonClick,
    trackFunnelStep,
    trackEvent,
    trackCanonicalEvent,
    getAnonId,
    trackLandingPageVisit,
    trackBriefStarted,
    trackSignupStarted,
    trackSignupCompleted,
    trackProjectCreated,
    trackProjectCreatedForUser,
    trackSecondProjectCreated,
    trackOverviewGenerated,
    trackOverviewApproved,
    trackFullSpecGenerated,
    trackExportCompleted,
    trackMcpConnected,
    trackUserReturned,
    trackOverviewEdited,
    trackLockedEditClicked,
    // Sprint 2 living-workspace activation
    trackWorkspaceTabViewed,
    trackRequirementEdited,
    trackInlineAiRefineApplied,
    trackImpactPreviewViewed,
    trackVersionRestored,
    trackChatApplyToSpecClicked,
    trackTaskChecked,
    trackTaskPromptCopied,
    trackAgentPackExported,
    trackShareLinkCreated,
    trackTemplateExplored,
    trackTemplateCloned
  };
})();
