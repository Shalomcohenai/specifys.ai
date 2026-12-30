'use strict';

/**
 * Sprint 12 Track A — journey ingest routes.
 *   POST /api/v2/telemetry/journey
 *   POST /api/v2/telemetry/feedback
 *
 * Clients cannot read either collection (Firestore rules deny).
 * Measurement failures must never break the product — handlers always
 * respond quickly and swallow storage errors inside the service.
 */

const express = require('express');
const { JOURNEY_STEPS } = require('./journey-contract');
const {
  recordJourneyEvent,
  recordSpecFeedback,
  countryFromHeaders
} = require('./journey-service');

function createHttpError(message, statusCode, code, details) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.errorCode = code;
  if (details !== undefined) err.details = details;
  return err;
}

function defaultAuthOptional(req, res, next) {
  const { verifyFirebaseTokenOptional } = require('../middleware/auth');
  return verifyFirebaseTokenOptional(req, res, next);
}

function mapError(err, next, fallbackMessage) {
  const status = err.statusCode || err.status || 500;
  if (status === 400 || err.code === 'VALIDATION_ERROR') {
    return next(
      createHttpError(err.message || 'Invalid request', 400, 'VALIDATION_ERROR', err.details)
    );
  }
  if (status === 429) {
    return next(createHttpError(err.message || 'Too many requests', 429, 'RATE_LIMITED', err.details));
  }
  return next(
    createHttpError(fallbackMessage || err.message || 'Internal error', 500, 'INTERNAL_ERROR')
  );
}

function pickServerTimestamp(admin) {
  try {
    if (admin?.firestore?.FieldValue?.serverTimestamp) {
      return () => admin.firestore.FieldValue.serverTimestamp();
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * @param {{
 *   db?: object|null,
 *   admin?: object|null,
 *   authOptionalMiddleware?: Function,
 *   rateLimit?: Function,
 *   recordJourneyEvent?: Function,
 *   recordSpecFeedback?: Function
 * }} [deps]
 */
function createJourneyTelemetryRouter(deps = {}) {
  const db = deps.db;
  const authOptional = deps.authOptionalMiddleware || defaultAuthOptional;
  const recordEvent = deps.recordJourneyEvent || recordJourneyEvent;
  const recordFeedback = deps.recordSpecFeedback || recordSpecFeedback;
  const serverTimestamp = pickServerTimestamp(deps.admin);

  const rateLimit =
    deps.rateLimit ||
    ((req, res, next) => {
      try {
        const { rateLimiters } = require('../security');
        return rateLimiters.monitoring(req, res, next);
      } catch {
        return next();
      }
    });

  const router = express.Router({ mergeParams: true });

  router.post('/journey', rateLimit, authOptional, async (req, res, next) => {
    try {
      const body = req.body || {};
      const result = await recordEvent(
        {
          eventId: body.eventId,
          step: body.step,
          visitorId: body.visitorId,
          sessionId: body.sessionId,
          clientAt: body.clientAt,
          page: body.page,
          device: body.device,
          clientInternal: Boolean(body.clientInternal),
          pageHost: body.pageHost,
          host: req.headers?.host,
          userAgent: req.get?.('user-agent') || body.userAgent,
          automationSignals: body.automationSignals,
          source: body.source,
          medium: body.medium,
          campaign: body.campaign,
          content: body.content,
          referrerHost: body.referrerHost,
          meta: body.meta,
          // uid only from verified token — never trust body.uid
          uid: req.user?.uid || null,
          email: req.user?.email || null,
          country: countryFromHeaders(req)
        },
        { db, req, serverTimestamp: serverTimestamp || undefined }
      );

      return res.status(202).json({
        ok: true,
        eventId: result.eventId,
        stored: result.stored,
        duplicate: Boolean(result.duplicate),
        trafficClass: result.trafficClass,
        markInternal: Boolean(result.markInternal)
      });
    } catch (err) {
      return mapError(err, next, 'Failed to record journey event');
    }
  });

  router.post('/feedback', rateLimit, authOptional, async (req, res, next) => {
    try {
      const body = req.body || {};
      const result = await recordFeedback(
        {
          feedbackId: body.feedbackId,
          visitorId: body.visitorId,
          text: body.text,
          specMode: body.specMode,
          clientInternal: Boolean(body.clientInternal),
          pageHost: body.pageHost,
          host: req.headers?.host,
          userAgent: req.get?.('user-agent') || body.userAgent,
          automationSignals: body.automationSignals,
          uid: req.user?.uid || null,
          email: req.user?.email || null
        },
        { db, req, serverTimestamp: serverTimestamp || undefined }
      );

      return res.status(202).json({
        ok: true,
        feedbackId: result.feedbackId,
        stored: result.stored,
        duplicate: Boolean(result.duplicate),
        trafficClass: result.trafficClass,
        markInternal: Boolean(result.markInternal)
      });
    } catch (err) {
      return mapError(err, next, 'Failed to record feedback');
    }
  });

  router.get('/journey/steps', (_req, res) => {
    res.status(200).json({ steps: JOURNEY_STEPS.slice() });
  });

  return router;
}

module.exports = {
  createJourneyTelemetryRouter
};
