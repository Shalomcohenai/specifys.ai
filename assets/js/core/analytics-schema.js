(function (window) {
  const schema = {
    page_view: { required: ['page_name', 'page_path'], optional: ['page_type', 'referrer'] },
    cta_click: { required: ['cta_name'], optional: ['page_name', 'location', 'plan_id'] },
    button_click: { required: ['button_id'], optional: ['page_name', 'location'] },
    content_engaged: { required: ['page_name'], optional: ['scroll_depth_bucket', 'time_on_page_bucket'] },
    start_checkout: { required: ['plan_id', 'price', 'currency'], optional: ['coupon', 'utm_campaign'] },
    purchase: { required: ['order_id', 'plan_id', 'revenue', 'currency'], optional: ['tax', 'coupon', 'utm_campaign'] },

    // Sprint 1 WP3 — canonical funnel events (dual-write: Firestore + GA4)
    landing_page_visit: {
      required: ['landing_path'],
      optional: ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'referrer', 'anon_id']
    },
    brief_started: {
      required: ['stage'],
      optional: ['anon_id', 'uid']
    },
    signup_started: {
      required: [],
      optional: ['method', 'anon_id']
    },
    signup_completed: {
      required: ['uid'],
      optional: ['anon_id', 'method', 'stitched']
    },
    project_created: {
      required: ['spec_id'],
      optional: ['project_number', 'anon_id', 'uid']
    },
    overview_generated: {
      required: ['spec_id'],
      optional: ['anon_id', 'uid']
    },
    overview_approved: {
      required: ['spec_id'],
      optional: ['anon_id', 'uid']
    },
    full_spec_generated: {
      required: ['spec_id'],
      optional: ['anon_id', 'uid']
    },
    export_completed: {
      required: ['export_format'],
      optional: ['spec_id', 'anon_id', 'uid', 'export_target']
    },
    mcp_connected: {
      required: [],
      optional: ['source', 'anon_id', 'uid']
    },
    user_returned: {
      required: [],
      optional: ['days_since_first_visit', 'anon_id', 'uid']
    },
    second_project_created: {
      required: ['spec_id'],
      optional: ['project_number', 'anon_id', 'uid']
    },

    // Sprint 1 WP5 — product & UX hooks (merged #71 required fields + #73 WP5 context)
    overview_edited: {
      required: ['spec_id'],
      optional: ['anon_id', 'uid', 'page_name', 'page_path', 'overviewApproved', 'hasProAccess']
    },
    locked_edit_clicked: {
      required: [],
      optional: ['spec_id', 'anon_id', 'uid', 'feature', 'page_name', 'page_path', 'overviewApproved', 'hasProAccess']
    },

    // Sprint 2 WP5 — living workspace activation events (dual-write: Firestore + GA4)
    workspace_tab_viewed: {
      required: ['tab_name'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid']
    },
    requirement_edited: {
      required: ['requirement_id'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'field']
    },
    inline_ai_refine_applied: {
      required: ['target'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'refine_type']
    },
    impact_preview_viewed: {
      required: [],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'change_id']
    },
    version_restored: {
      required: ['version_id'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid']
    },
    chat_apply_to_spec_clicked: {
      required: [],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'message_id']
    },
    task_checked: {
      required: ['task_id'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'checked']
    },
    task_prompt_copied: {
      required: ['task_id'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'template_id', 'task_title']
    },
    agent_pack_exported: {
      required: ['export_format'],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'task_count']
    },
    share_link_created: {
      required: [],
      optional: ['spec_id', 'workspace_id', 'anon_id', 'uid', 'share_scope']
    },
    template_explored: {
      required: ['template_id'],
      optional: ['anon_id', 'uid', 'template_name', 'category']
    },
    template_cloned: {
      required: ['template_id'],
      optional: ['anon_id', 'uid', 'spec_id', 'template_name', 'category']
    }
  };

  /** Canonical funnel + WP5 event names for dual-write telemetry. */
  const FUNNEL_EVENTS = Object.freeze([
    'landing_page_visit',
    'brief_started',
    'signup_started',
    'signup_completed',
    'project_created',
    'overview_generated',
    'overview_approved',
    'full_spec_generated',
    'export_completed',
    'mcp_connected',
    'user_returned',
    'second_project_created',
    'overview_edited',
    'locked_edit_clicked'
  ]);

  /** Sprint 2 living-workspace activation events (additive; does not alter FUNNEL_EVENTS). */
  const WORKSPACE_ACTIVATION_EVENTS = Object.freeze([
    'workspace_tab_viewed',
    'requirement_edited',
    'inline_ai_refine_applied',
    'impact_preview_viewed',
    'version_restored',
    'chat_apply_to_spec_clicked',
    'task_checked',
    'task_prompt_copied',
    'agent_pack_exported',
    'share_link_created',
    'template_explored',
    'template_cloned'
  ]);

  window.ANALYTICS_EVENT_MAP = schema;
  window.ANALYTICS_FUNNEL_EVENTS = FUNNEL_EVENTS;
  window.ANALYTICS_WORKSPACE_ACTIVATION_EVENTS = WORKSPACE_ACTIVATION_EVENTS;
})(window);
