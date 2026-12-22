(function (window) {
  const schema = {
    page_view: { required: ['page_name', 'page_path'], optional: ['page_type', 'referrer'] },
    cta_click: { required: ['cta_name'], optional: ['page_name', 'location', 'plan_id'] },
    button_click: { required: ['button_id'], optional: ['page_name', 'location'] },
    content_engaged: { required: ['page_name'], optional: ['scroll_depth_bucket', 'time_on_page_bucket'] },
    start_checkout: { required: ['plan_id', 'price', 'currency'], optional: ['coupon', 'utm_campaign'] },
    purchase: { required: ['order_id', 'plan_id', 'revenue', 'currency'], optional: ['tax', 'coupon', 'utm_campaign'] },
    // WP5 Trust & Activation — Overview edit funnel (also written to Firestore analytics_events)
    overview_edited: { required: [], optional: ['page_name', 'page_path', 'overviewApproved', 'hasProAccess'] },
    locked_edit_clicked: { required: [], optional: ['page_name', 'page_path', 'overviewApproved', 'hasProAccess'] }
  };
  window.ANALYTICS_EVENT_MAP = schema;
})(window);
