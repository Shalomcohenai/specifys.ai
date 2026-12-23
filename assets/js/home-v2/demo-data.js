/**
 * Compatibility re-exports for homepage demo data.
 * Prefer importing from homeDemoData.js in new code.
 */

export {
  CONTROL_PLANE_SAMPLE,
  DEMO_STAGES,
  HOME_TEMPLATES,
  TEMPLATE_PREVIEWS,
  openProductHref,
  productHref
} from './homeDemoData.js';

/** @deprecated Use DEMO_STAGES */
export { DEMO_STAGES as STAGES } from './homeDemoData.js';

/** Habitide-focused sample for control-plane consumers. */
export { CONTROL_PLANE_SAMPLE as DEMO_PROJECT } from './homeDemoData.js';
