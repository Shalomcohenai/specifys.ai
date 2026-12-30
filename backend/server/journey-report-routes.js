/**
 * Admin journey report routes.
 * Mounted under /api/admin/journey via admin-routes.js (minimal registration).
 *
 * GET /report — aggregated funnel / sources / goals / feedback
 */

const express = require('express');
const { requireAdmin: defaultRequireAdmin } = require('./security');
const { createError, ERROR_CODES } = require('./error-handler');
const { logger } = require('./logger');
const { getJourneyReport } = require('./journey-report-service');

function createJourneyReportRouter(options = {}) {
  const requireAdmin = options.requireAdmin || defaultRequireAdmin;
  const reportFn = options.getJourneyReport || getJourneyReport;
  const router = express.Router();

  router.get('/report', requireAdmin, async (req, res, next) => {
    const requestId = req.requestId || `journey-${Date.now()}`;
    try {
      const preset = req.query.range || req.query.preset || '7';
      const trafficFilter =
        req.query.traffic === 'all' || req.query.includeNonHuman === '1' ? 'all' : 'human';

      const report = await reportFn({
        preset,
        from: req.query.from,
        to: req.query.to,
        trafficFilter,
        now: options.now ? options.now() : new Date(),
        db: options.db || null,
        fixtureEvents: options.fixtureEvents || null,
        fixtureFeedback: options.fixtureFeedback || null
      });

      logger.info(
        {
          requestId,
          admin: req.adminUser?.email,
          preset: report.meta?.range?.preset,
          scanned: report.meta?.scannedEvents,
          truncated: report.meta?.truncated,
          empty: report.meta?.empty
        },
        '[journey-report] report served'
      );

      res.json(report);
    } catch (error) {
      if (error && /from must be on or before to|Invalid day key/i.test(error.message)) {
        return next(createError(error.message, ERROR_CODES.INVALID_INPUT, 400));
      }
      logger.error(
        { requestId, error: { message: error.message, stack: error.stack } },
        '[journey-report] report failed'
      );
      next(createError('Failed to build journey report', ERROR_CODES.DATABASE_ERROR, 500));
    }
  });

  return router;
}

module.exports = createJourneyReportRouter();
module.exports.createJourneyReportRouter = createJourneyReportRouter;
