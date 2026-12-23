/**
 * Friendly 1-click presets for + Add Integration.
 */

export const INTEGRATION_PRESETS = Object.freeze([
  {
    id: 'stripe',
    label: 'Stripe Payments',
    defaultPurpose: 'Accept payments, trials, and subscriptions securely.'
  },
  {
    id: 'google-signin',
    label: 'Google Sign-In',
    defaultPurpose: 'Let users sign in with their Google account.'
  },
  {
    id: 'openai',
    label: 'OpenAI / AI',
    defaultPurpose: 'Power AI features like chat, summaries, or generation.'
  },
  {
    id: 'sendgrid',
    label: 'SendGrid Email',
    defaultPurpose: 'Send transactional and onboarding emails.'
  },
  {
    id: 'slack',
    label: 'Slack Alerts',
    defaultPurpose: 'Notify the team when important events happen.'
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    defaultPurpose: 'Reach users with WhatsApp messages and alerts.'
  },
  {
    id: 'ga',
    label: 'Google Analytics',
    defaultPurpose: 'Track product usage and launch funnel metrics.'
  },
  {
    id: 'custom',
    label: 'Custom Service',
    defaultPurpose: 'Connect a third-party service your product needs.'
  }
]);

/**
 * @param {string} presetId
 */
export function findIntegrationPreset(presetId) {
  return INTEGRATION_PRESETS.find((p) => p.id === presetId) || INTEGRATION_PRESETS[INTEGRATION_PRESETS.length - 1];
}
