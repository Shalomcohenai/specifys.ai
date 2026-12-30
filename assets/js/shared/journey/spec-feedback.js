/**
 * Sprint 12 Track A — non-blocking Spec Viewer feedback prompt.
 * Shown once per generated spec. Text is submitted as plain text (never as HTML).
 */

import { submitSpecFeedback } from './journey-telemetry.js';
import { claimDedupeOnce } from './journey-ids.js';

const FEEDBACK_SHOWN_PREFIX = 'specifys_feedback_shown:';

/**
 * @param {string} specKey
 * @returns {boolean}
 */
export function hasShownFeedbackForSpec(specKey) {
  const key = String(specKey || '').trim();
  if (!key) return true;
  try {
    return localStorage.getItem(`${FEEDBACK_SHOWN_PREFIX}${key}`) === '1';
  } catch {
    return false;
  }
}

/**
 * @param {string} specKey
 */
export function markFeedbackShownForSpec(specKey) {
  const key = String(specKey || '').trim();
  if (!key) return;
  try {
    localStorage.setItem(`${FEEDBACK_SHOWN_PREFIX}${key}`, '1');
  } catch {
    /* ignore */
  }
  claimDedupeOnce(`feedback_ui:${key}`);
}

/**
 * Mount a dismissible feedback prompt into a container.
 * Uses textContent only — never innerHTML for user text.
 *
 * @param {{
 *   container: Element,
 *   specKey: string,
 *   specMode?: string,
 *   getAuthToken?: () => Promise<string|null>|string|null,
 *   baseUrl?: string,
 *   onDismiss?: () => void,
 *   onSubmitted?: () => void
 * }} options
 * @returns {{ destroy: () => void, shown: boolean }}
 */
export function mountSpecFeedbackPrompt(options) {
  const container = options?.container;
  const specKey = String(options?.specKey || '').trim();
  if (!container || !specKey) {
    return { destroy() {}, shown: false };
  }
  // Unit tests use a memory DOM without document.createElement — never throw.
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return { destroy() {}, shown: false };
  }
  if (hasShownFeedbackForSpec(specKey)) {
    return { destroy() {}, shown: false };
  }

  markFeedbackShownForSpec(specKey);

  const root = document.createElement('aside');
  root.className = 'sj-feedback';
  root.setAttribute('data-testid', 'spec-feedback-prompt');
  root.setAttribute('aria-label', 'Spec feedback');

  const title = document.createElement('p');
  title.className = 'sj-feedback__title';
  title.textContent = "What's missing here for you?";

  const form = document.createElement('form');
  form.className = 'sj-feedback__form';
  form.setAttribute('data-testid', 'spec-feedback-form');

  const label = document.createElement('label');
  label.className = 'sj-feedback__label';
  label.setAttribute('for', 'sj-feedback-input');
  label.textContent = 'Short answer (optional to skip)';

  const input = document.createElement('textarea');
  input.id = 'sj-feedback-input';
  input.className = 'sj-feedback__input';
  input.setAttribute('data-testid', 'spec-feedback-input');
  input.setAttribute('rows', '2');
  input.setAttribute('maxlength', '500');
  input.setAttribute('placeholder', 'One thing that would help…');

  const actions = document.createElement('div');
  actions.className = 'sj-feedback__actions';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'sj-feedback__submit';
  submitBtn.setAttribute('data-testid', 'spec-feedback-submit');
  submitBtn.textContent = 'Send';

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'sj-feedback__dismiss';
  dismissBtn.setAttribute('data-testid', 'spec-feedback-dismiss');
  dismissBtn.textContent = 'Not now';

  const status = document.createElement('p');
  status.className = 'sj-feedback__status';
  status.setAttribute('data-testid', 'spec-feedback-status');
  status.hidden = true;

  actions.appendChild(submitBtn);
  actions.appendChild(dismissBtn);
  form.appendChild(label);
  form.appendChild(input);
  form.appendChild(actions);
  root.appendChild(title);
  root.appendChild(form);
  root.appendChild(status);
  container.appendChild(root);

  let destroyed = false;

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    root.remove();
  }

  function dismiss() {
    destroy();
    try {
      options.onDismiss?.();
    } catch {
      /* ignore */
    }
  }

  dismissBtn.addEventListener('click', (event) => {
    event.preventDefault();
    dismiss();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = String(input.value || '').trim();
    if (!text) {
      dismiss();
      return;
    }
    submitBtn.disabled = true;
    input.disabled = true;
    try {
      await submitSpecFeedback({
        text,
        specMode: options.specMode || 'saved',
        getAuthToken: options.getAuthToken,
        baseUrl: options.baseUrl
      });
      status.hidden = false;
      status.textContent = 'Thanks — got it.';
      try {
        options.onSubmitted?.();
      } catch {
        /* ignore */
      }
      setTimeout(dismiss, 900);
    } catch {
      status.hidden = false;
      status.textContent = 'Could not send — you can close this.';
      submitBtn.disabled = false;
      input.disabled = false;
    }
  });

  return { destroy, shown: true };
}
