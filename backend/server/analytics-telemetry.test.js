/**
 * WP3 telemetry backend checks (anon stitch + event recording API).
 * Run: node backend/server/analytics-telemetry.test.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
let passed = 0;
let failed = 0;

function assert(name, condition) {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed += 1;
  } else {
    console.error(`  ✗ ${name}`);
    failed += 1;
  }
}

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

console.log('\n=== WP3 Telemetry foundation ===');

{
  const service = read('backend/server/analytics-service.js');
  assert('recordEvent accepts anonId', service.includes('anonId = null') && service.includes('resolvedAnonId'));
  assert('analytics_events stores anonId field', service.includes('anonId: resolvedAnonId'));
}

{
  const routes = read('backend/server/analytics-routes.js');
  assert('POST /event reads anonId', routes.includes('anonId') && routes.includes('recordEvent(type, entityId, entityType'));
}

{
  const users = read('backend/server/user-routes.js');
  assert('initialize accepts anonId for stitch', users.includes('anonIdFromClient'));
  assert('stores anon_id on user overrides', users.includes('userDataOverrides.anon_id'));
  assert('user_created includes stitch metadata', users.includes('stitched:'));
}

{
  const html = read('_includes/analytics.html');
  assert('homepage no longer uses 20s gtag deferral', !html.includes('setTimeout(loadGtag, 20000)'));
  // Sprint 12 moved gtag loading into the journey bootstrap; optimize_lcp still loads immediately.
  assert(
    'optimize_lcp uses standard async gtag',
    html.includes('bootstrapSiteAnalytics') && html.includes('optimizeLcp')
  );
}

console.log(`\nWP3 telemetry verification: ${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
