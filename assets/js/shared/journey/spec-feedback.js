/**
 * Quiet "Give feedback" trigger at the bottom of a generated spec.
 * The button stays until the visitor sends feedback. After a send, show Thanks
 * and hide the control for that spec. Shown telemetry stays once per spec.
 * Text is submitted as plain text (never as HTML).
 */

import { submitSpecFeedback } from './journey-telemetry.js?v=20261230a';
import { claimDedupeOnce } from './journey-ids.js?v=20261230a';

const FEEDBACK_SHOWN_PREFIX = 'specifys_feedback_shown:';
const FEEDBACK_SENT_PREFIX = 'specifys_feedback_sent:';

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
 * @returns {boolean}
 */
export function hasSentFeedbackForSpec(specKey) {
  const key = String(specKey || '').trim();
  if (!key) return true;
  try {
    return localStorage.getItem(`${FEEDBACK_SENT_PREFIX}${key}`) === '1';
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
  if (hasShownFeedbackForSpec(key)) return;
  try {
    localStorage.setItem(`${FEEDBACK_SHOWN_PREFIX}${key}`, '1');
  } catch {
    /* ignore */
  }
  claimDedupeOnce(`feedback_ui:${key}`);
}

/**
 * @param {string} specKey
 */
export function markFeedbackSentForSpec(specKey) {
  const key = String(specKey || '').trim();
  if (!key) return;
  try {
    localStorage.setItem(`${FEEDBACK_SENT_PREFIX}${key}`, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Mount a quiet feedback trigger into a container (bottom of page content).
 * Expands to the question + field only on click.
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
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return { destroy() {}, shown: false };
  }
  if (hasSentFeedbackForSpec(specKey)) {
    return { destroy() {}, shown: false };
  }

  const firstOffer = !hasShownFeedbackForSpec(specKey);
  markFeedbackShownForSpec(specKey);

  const root = document.createElement('aside');
  root.className = 'sj-feedback sj-feedback--collapsed';
  root.setAttribute('data-testid', 'spec-feedback-prompt');
  root.setAttribute('aria-label', 'Spec feedback');

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'sj-feedback__open';
  openBtn.setAttribute('data-testid', 'spec-feedback-open');
  openBtn.textContent = 'Give feedback';

  const panel = document.createElement('div');
  panel.className = 'sj-feedback__panel';
  panel.hidden = true;
  panel.setAttribute('data-testid', 'spec-feedback-panel');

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
  panel.appendChild(title);
  panel.appendChild(form);
  panel.appendChild(status);
  root.appendChild(openBtn);
  root.appendChild(panel);
  container.appendChild(root);

  let destroyed = false;

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    root.remove();
  }

  function collapse() {
    openBtn.hidden = false;
    panel.hidden = true;
    status.hidden = true;
    submitBtn.disabled = false;
    input.disabled = false;
  }

  function showThanksAndHide() {
    markFeedbackSentForSpec(specKey);
    openBtn.hidden = true;
    panel.hidden = false;
    form.hidden = true;
    title.hidden = true;
    status.hidden = false;
    status.textContent = 'Thanks';
    try {
      options.onSubmitted?.();
    } catch {
      /* ignore */
    }
    setTimeout(destroy, 1200);
  }

  openBtn.addEventListener('click', (event) => {
    event.preventDefault();
    openBtn.hidden = true;
    panel.hidden = false;
    form.hidden = false;
    title.hidden = false;
    input.focus();
  });

  dismissBtn.addEventListener('click', (event) => {
    event.preventDefault();
    collapse();
    try {
      options.onDismiss?.();
    } catch {
      /* ignore */
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = String(input.value || '').trim();
    if (!text) {
      collapse();
      return;
    }
    submitBtn.disabled = true;
    input.disabled = true;
    try {
      const result = await submitSpecFeedback({
        text,
        specMode: options.specMode || 'saved',
        getAuthToken: options.getAuthToken,
        baseUrl: options.baseUrl
      });
      if (!result?.ok) {
        status.hidden = false;
        status.textContent = 'Could not send — you can close this.';
        submitBtn.disabled = false;
        input.disabled = false;
        return;
      }
      showThanksAndHide();
    } catch {
      status.hidden = false;
      status.textContent = 'Could not send — you can close this.';
      submitBtn.disabled = false;
      input.disabled = false;
    }
  });

  return { destroy, shown: firstOffer };
}
