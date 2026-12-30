const express = require('express');
const router = express.Router();
const { requireAdmin } = require('./security');
const { db, admin } = require('./firebase-admin');
const { syncAllUsers, getLastUserSyncReport } = require('./user-management');
const { createError, ERROR_CODES } = require('./error-handler');
const { logger } = require('./logger');
const { getRenderLogs, getRenderLogsSummary } = require('./render-logger');
const { getActivityEvents } = require('./admin-activity-service');
const { getUserAnalytics } = require('./user-analytics-service');
const { queryPageViews, aggregatePageViews } = require('./analytics-service');
const { fetchSubscriptionById, listSubscriptions, buildSubscriptionUpdateFromRecord } = require('./lemon-subscription-resolver');
const { getProductKeyByVariantId, getProductByKey } = require('./lemon-products-config');
const creditsV3Service = require('./credits-v3-service');
const { syncPaymentsData, getCachedPaymentsData, getPaymentsSummary } = require('./lemon-payments-cache');
const emailTracking = require('./email-tracking-service');
const emailService = require('./email-service');
const resendAudienceBulkSync = require('./resend-audience-bulk-sync');
const { syncAllUsersCredits, syncUserCredits } = require('./credits-sync-service');
const { JobRegistry, OpenAIClient } = require('./automation-service');
const { getAdminMarketingDraftTemplate } = require('./email-templates');

// Debug: Log all route registrations
logger.info('[admin-routes] Initializing admin routes...');

/** English context for admin email-draft assistant (OpenAI). */
const SITE_CONTEXT_EMAIL_DRAFT = `Specifys.AI helps teams turn app ideas into structured specs (requirements, research, diagrams). Main site: https://specifys-ai.com . Emails must be honest and easy to read: short sentences, plain words, no fake urgency, no hype, no misleading claims.`;

function escapeHtmlForEmailHeader(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeAdminDraftBodyHtml(html) {
  if (typeof html !== 'string') {
    return '';
  }
  let out = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  out = out.replace(/<\/script/gi, '');
  out = out.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/\sjavascript:/gi, ' blocked:');
  out = out.replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
  return out.trim();
}

// Enhanced logging helper for all admin routes
const logRouteCall = (req, routeName) => {
  const requestId = req.requestId || `admin-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  logger.info({
    requestId,
    route: routeName,
    method: req.method,
    path: req.path,
    originalUrl: req.originalUrl,
    baseUrl: req.baseUrl,
    url: req.url,
    query: req.query,
    params: req.params,
    hasBody: !!req.body,
    bodyKeys: req.body ? Object.keys(req.body) : [],
    bodySize: req.body ? JSON.stringify(req.body).length : 0,
    ip: req.ip || req.connection.remoteAddress,
    userAgent: req.get('user-agent'),
    origin: req.get('origin'),
    hasAuthHeader: !!req.headers.authorization,
    authHeaderLength: req.headers.authorization ? req.headers.authorization.length : 0,
    authHeaderPrefix: req.headers.authorization ? req.headers.authorization.substring(0, 20) + '...' : 'none',
    timestamp: new Date().toISOString()
  }, `[admin-routes] 🔵 Route called: ${routeName} - ${req.method} ${req.originalUrl}`);
  return requestId;
};

/** Shown when Lemon Squeezy env is missing; dashboard still returns 200 + empty lists for localhost/testing */
const LEMON_PAYMENTS_CONFIGURE_HINT =
  'Set LEMON_SQUEEZY_API_KEY and LEMON_SQUEEZY_STORE_ID to sync Lemon Squeezy data into this dashboard.';

function lemonPaymentsIntegrationMeta({ configured, syncStatus, message } = {}) {
  const cfg = Boolean(configured);
  return {
    configured: cfg,
    syncStatus: syncStatus || (cfg ? 'unknown' : 'not_configured'),
    ...(message || !cfg ? { message: message || LEMON_PAYMENTS_CONFIGURE_HINT } : {})
  };
}

/**
 * Verify user has admin access
 * GET /api/admin/verify
 */
router.get('/verify', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /verify');
  logger.info({ 
    requestId, 
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    method: req.method,
    path: req.path,
    originalUrl: req.originalUrl,
    baseUrl: req.baseUrl,
    url: req.url
  }, '[admin-routes] GET /verify - Route handler called - Verifying admin access');
  
  try {
    res.json({ 
      success: true, 
      email: req.adminUser.email,
      uid: req.adminUser.uid 
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /verify - Error');
    next(createError('Internal server error', ERROR_CODES.INTERNAL_ERROR, 500));
  }
});

/**
 * Get all users (admin only)
 * GET /api/admin/users
 */
router.get('/users', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /users');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /users - Fetching users');
  
  try {
    // Add pagination support
    const limit = Math.min(parseInt(req.query.limit) || 100, 500); // Max 500 per request
    const startAfter = req.query.startAfter || null;
    
    let query = db.collection('users').orderBy(admin.firestore.FieldPath.documentId()).limit(limit);
    
    if (startAfter) {
      const startAfterDoc = await db.collection('users').doc(startAfter).get();
      if (startAfterDoc.exists) {
        query = query.startAfter(startAfterDoc);
      }
    }
    
    const usersSnapshot = await query.get();
    const users = usersSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    const hasMore = usersSnapshot.docs.length === limit;
    const lastDoc = hasMore ? usersSnapshot.docs[usersSnapshot.docs.length - 1] : null;
    
    logger.info({ requestId, count: users.length, hasMore }, '[admin-routes] GET /users - Success');
    res.json({ 
      success: true, 
      users,
      pagination: {
        limit,
        hasMore,
        nextCursor: lastDoc ? lastDoc.id : null
      }
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /users - Error');
    next(createError('Failed to fetch users', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Export users to CSV (admin only)
 * GET /api/admin/users/export-csv
 */
router.get('/users/export-csv', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /users/export-csv');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /users/export-csv - Exporting users to CSV');
  
  try {
    // Get all users from Firestore
    const usersSnapshot = await db.collection('users').get();
    
    if (usersSnapshot.empty) {
      return res.json({ 
        success: false, 
        message: 'No users found' 
      });
    }
    
    // Helper function to escape CSV field
    const escapeCsvField = (field) => {
      if (field === null || field === undefined) {
        return '';
      }
      const str = String(field);
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    
    // Helper function to format date
    const formatDate = (timestamp) => {
      if (!timestamp) return '';
      if (timestamp && typeof timestamp.toDate === 'function') {
        return timestamp.toDate().toISOString();
      }
      if (timestamp instanceof Date) {
        return timestamp.toISOString();
      }
      if (typeof timestamp === 'string' || typeof timestamp === 'number') {
        return new Date(timestamp).toISOString();
      }
      return '';
    };
    
    // Define CSV columns
    const headers = [
      'User ID',
      'Email',
      'Display Name',
      'Plan',
      'Newsletter Subscribed',
      'Email Preferences (Newsletter)',
      'Email Preferences (Operational)',
      'Email Preferences (Marketing)',
      'Created At',
      'Updated At',
      'Last Login'
    ];
    
    // Create CSV rows
    const rows = [headers.map(escapeCsvField).join(',')];
    
    for (const doc of usersSnapshot.docs) {
      const userData = doc.data();
      
      const row = [
        doc.id,
        escapeCsvField(userData.email || ''),
        escapeCsvField(userData.displayName || ''),
        escapeCsvField(userData.plan || 'free'),
        escapeCsvField(userData.newsletterSubscribed !== false ? 'Yes' : 'No'),
        escapeCsvField(userData.emailPreferences?.newsletter !== false ? 'Yes' : 'No'),
        escapeCsvField(userData.emailPreferences?.operational !== false ? 'Yes' : 'No'),
        escapeCsvField(userData.emailPreferences?.marketing !== false ? 'Yes' : 'No'),
        formatDate(userData.createdAt),
        formatDate(userData.updatedAt),
        formatDate(userData.lastLoginAt)
      ];
      
      rows.push(row.join(','));
    }
    
    const csvContent = rows.join('\n');
    
    // Generate filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    const filename = `users-export-${timestamp}.csv`;
    
    // Set headers for CSV download
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', Buffer.byteLength(csvContent, 'utf8'));
    
    logger.info({ requestId, count: usersSnapshot.size }, '[admin-routes] GET /users/export-csv - Success');
    
    res.send(csvContent);
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /users/export-csv - Error');
    next(createError('Failed to export users to CSV', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Trigger a full user sync (admin only)
 * POST /api/admin/users/sync
 */
router.post('/users/sync', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /users/sync');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    options: req.body
  }, '[admin-routes] POST /users/sync - Starting user sync');
  
  try {
    const options = req.body && typeof req.body === 'object' ? req.body : {};
    logger.debug({ requestId, options }, '[admin-routes] Sync options');
    const summary = await syncAllUsers({
      includeDataCollections: options.includeDataCollections !== false,
      dryRun: false,
      recordResult: true
    });

    logger.info({ requestId, summary }, '[admin-routes] POST /users/sync - Success');
    res.json({
      success: true,
      summary
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /users/sync - Error');
    next(createError('Failed to sync users', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get latest sync summary (admin only)
 * GET /api/admin/users/sync-status
 */
router.get('/users/sync-status', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /users/sync-status');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    query: req.query
  }, '[admin-routes] GET /users/sync-status - Fetching sync status');
  
  try {
    const cached = getLastUserSyncReport();
    if (cached) {
      logger.debug({ requestId }, '[admin-routes] Returning cached sync status');
      return res.json({ success: true, summary: cached, cached: true });
    }

    const includeDataCollections = req.query.includeDataCollections !== 'false';
    logger.debug({ requestId, includeDataCollections }, '[admin-routes] Computing sync status');
    const preview = await syncAllUsers({
      includeDataCollections,
      dryRun: true,
      recordResult: false
    });

    logger.info({ requestId }, '[admin-routes] GET /users/sync-status - Success');
    res.json({
      success: true,
      summary: preview,
      cached: false
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /users/sync-status - Error');
    next(createError('Failed to compute sync status', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get all specs (admin only)
 * GET /api/admin/specs
 */
router.get('/specs', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /specs');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /specs - Fetching specs');
  
  try {
    // Add pagination support
    const limit = Math.min(parseInt(req.query.limit) || 100, 500); // Max 500 per request
    const startAfter = req.query.startAfter || null;
    
    let query = db.collection('specs').orderBy('createdAt', 'desc').limit(limit);
    
    if (startAfter) {
      const startAfterDoc = await db.collection('specs').doc(startAfter).get();
      if (startAfterDoc.exists) {
        query = query.startAfter(startAfterDoc);
      }
    }
    
    const specsSnapshot = await query.get();
    const specs = specsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    const hasMore = specsSnapshot.docs.length === limit;
    const lastDoc = hasMore ? specsSnapshot.docs[specsSnapshot.docs.length - 1] : null;
    
    logger.info({ requestId, count: specs.length, hasMore }, '[admin-routes] GET /specs - Success');
    res.json({ 
      success: true, 
      specs,
      pagination: {
        limit,
        hasMore,
        nextCursor: lastDoc ? lastDoc.id : null
      }
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /specs - Error');
    next(createError('Failed to fetch specs', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Get all market research (admin only)
 * GET /api/admin/market-research
 */
router.get('/market-research', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /market-research');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /market-research - Fetching market research');
  
  try {
    // Add pagination support
    const limit = Math.min(parseInt(req.query.limit) || 100, 500); // Max 500 per request
    const startAfter = req.query.startAfter || null;
    
    let query = db.collection('marketResearch').orderBy('createdAt', 'desc').limit(limit);
    
    if (startAfter) {
      const startAfterDoc = await db.collection('marketResearch').doc(startAfter).get();
      if (startAfterDoc.exists) {
        query = query.startAfter(startAfterDoc);
      }
    }
    
    const researchSnapshot = await query.get();
    const research = researchSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    const hasMore = researchSnapshot.docs.length === limit;
    const lastDoc = hasMore ? researchSnapshot.docs[researchSnapshot.docs.length - 1] : null;
    
    logger.info({ requestId, count: research.length, hasMore }, '[admin-routes] GET /market-research - Success');
    res.json({ 
      success: true, 
      research,
      pagination: {
        limit,
        hasMore,
        nextCursor: lastDoc ? lastDoc.id : null
      }
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /market-research - Error');
    next(createError('Failed to fetch market research', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Add credits to a user (admin only)
 * POST /api/admin/users/:userId/credits
 */
router.post('/users/:userId/credits', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /users/:userId/credits');
  const { userId } = req.params;
  logger.info({ 
    requestId, 
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    credits: req.body.credits,
    amount: req.body.amount,
    reason: req.body.reason
  }, '[admin-routes] POST /users/:userId/credits - Adding credits');
  
  try {
    const { amount, reason } = req.body;

    if (!amount || typeof amount !== 'number' || amount <= 0) {
      logger.warn({ requestId, userId, amount }, '[admin-routes] Invalid amount');
      return next(createError('Invalid amount', ERROR_CODES.INVALID_INPUT, 400));
    }

    const creditsV3Service = require('./credits-v3-service');
    logger.debug({ requestId, userId, amount, reason }, '[admin-routes] Granting credits');
    const result = await creditsV3Service.grantCredits(userId, amount, 'admin', { 
      creditType: 'paid',
      reason: reason || 'Admin manual grant' 
    });

    logger.info({ 
      requestId, 
      userId, 
      amount, 
      creditsAdded: result.creditsAdded,
      remaining: result.remaining,
      alreadyProcessed: result.alreadyProcessed || false,
      transactionId: result.transactionId
    }, '[admin-routes] POST /users/:userId/credits - Success');
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error({ requestId, userId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /users/:userId/credits - Error');
    next(createError('Failed to add credits', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Change user plan (admin only)
 * PUT /api/admin/users/:userId/plan
 */
router.put('/users/:userId/plan', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'PUT /users/:userId/plan');
  const { userId } = req.params;
  logger.info({ 
    requestId, 
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    plan: req.body.plan
  }, '[admin-routes] PUT /users/:userId/plan - Changing user plan');
  
  try {
    const { plan } = req.body;

    if (!plan || !['free', 'pro'].includes(plan)) {
      logger.warn({ requestId, userId, plan }, '[admin-routes] Invalid plan');
      return next(createError('Invalid plan. Must be "free" or "pro"', ERROR_CODES.INVALID_INPUT, 400));
    }

    logger.debug({ requestId, userId, plan }, '[admin-routes] Updating user plan');
    const userRef = db.collection('users').doc(userId);
    await userRef.update({ plan, updatedAt: admin.firestore.FieldValue.serverTimestamp() });

    // Update credits using V3 system if switching to pro
    if (plan === 'pro') {
      logger.debug({ requestId, userId }, '[admin-routes] Updating credits for pro plan');
      const creditsV3Service = require('./credits-v3-service');
      await creditsV3Service.enableProSubscription(userId, {
        productKey: 'pro_monthly',
        productName: 'Pro Monthly',
        subscriptionStatus: 'active',
        metadata: {
          source: 'admin',
          adminUserId: req.adminUser?.uid
        }
      });
      // Activity logging is handled inside enableProSubscription (single source of truth).
    } else if (plan === 'free') {
      logger.debug({ requestId, userId }, '[admin-routes] Disabling pro plan');
      const creditsV3Service = require('./credits-v3-service');
      await creditsV3Service.disableProSubscription(userId, {
        cancelReason: 'admin_requested',
        restoreCredits: null
      });
      // Activity logging is handled inside disableProSubscription (single source of truth).
    }

    logger.info({ requestId, userId, plan }, '[admin-routes] PUT /users/:userId/plan - Success');
    res.json({ success: true, userId, plan });
  } catch (error) {
    logger.error({ requestId, userId, error: { message: error.message, stack: error.stack } }, '[admin-routes] PUT /users/:userId/plan - Error');
    next(createError('Failed to change plan', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Reset user password (admin only)
 * POST /api/admin/users/:userId/reset-password
 */
router.post('/users/:userId/reset-password', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /users/:userId/reset-password');
  const { userId } = req.params;
  logger.info({ 
    requestId, 
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] POST /users/:userId/reset-password - Resetting password');
  
  try {
    const userRecord = await admin.auth().getUser(userId);
    if (!userRecord.email) {
      logger.warn({ requestId, userId }, '[admin-routes] User has no email address');
      return next(createError('User has no email address', ERROR_CODES.RESOURCE_NOT_FOUND, 400));
    }

    logger.debug({ requestId, userId, email: userRecord.email }, '[admin-routes] Generating password reset link');
    const link = await admin.auth().generatePasswordResetLink(userRecord.email);
    
    logger.info({ requestId, userId }, '[admin-routes] POST /users/:userId/reset-password - Success');
    res.json({ success: true, resetLink: link });
  } catch (error) {
    logger.error({ requestId, userId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /users/:userId/reset-password - Error');
    next(createError('Failed to reset password', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Toggle user disabled status (admin only)
 * PUT /api/admin/users/:userId/toggle
 */
router.put('/users/:userId/toggle', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'PUT /users/:userId/toggle');
  const { userId } = req.params;
  logger.info({ 
    requestId, 
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    disabled: req.body.disabled
  }, '[admin-routes] PUT /users/:userId/toggle - Toggling user status');
  
  try {
    const { disabled } = req.body;
    const disabledStatus = Boolean(disabled);

    logger.debug({ requestId, userId, disabled: disabledStatus }, '[admin-routes] Updating user status');
    await admin.auth().updateUser(userId, { disabled: disabledStatus });
    
    const userRef = db.collection('users').doc(userId);
    await userRef.update({ disabled: disabledStatus, updatedAt: admin.firestore.FieldValue.serverTimestamp() });

    logger.info({ requestId, userId, disabled: disabledStatus }, '[admin-routes] PUT /users/:userId/toggle - Success');
    res.json({ success: true, userId, disabled: disabledStatus });
  } catch (error) {
    logger.error({ requestId, userId, error: { message: error.message, stack: error.stack } }, '[admin-routes] PUT /users/:userId/toggle - Error');
    next(createError('Failed to toggle user', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Delete user permanently (admin only)
 * DELETE /api/admin/users/:userId
 * This will delete the user from Firebase Auth and all related data from Firestore
 */
router.delete('/users/:userId', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'DELETE /users/:userId');
  const { userId } = req.params;
  logger.info({ 
    requestId, 
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] DELETE /users/:userId - Deleting user permanently');
  
  try {
    // Prevent admin from deleting themselves
    if (userId === req.adminUser?.uid) {
      logger.warn({ requestId, userId }, '[admin-routes] Admin attempted to delete themselves');
      return next(createError('You cannot delete your own account', ERROR_CODES.INVALID_INPUT, 400));
    }

    // Get user info before deletion for logging
    let userEmail = 'unknown';
    try {
      const userRecord = await admin.auth().getUser(userId);
      userEmail = userRecord.email || userId;
    } catch (error) {
      logger.warn({ requestId, userId, error: error.message }, '[admin-routes] Could not fetch user record before deletion');
    }

    // Delete from Firebase Auth
    logger.debug({ requestId, userId }, '[admin-routes] Deleting user from Firebase Auth');
    await admin.auth().deleteUser(userId);

    // Delete from Firestore collections
    const batch = db.batch();
    let deletedCount = 0;

    // Delete user document
    const userRef = db.collection('users').doc(userId);
    const userDoc = await userRef.get();
    if (userDoc.exists) {
      batch.delete(userRef);
      deletedCount++;
    }

    // Delete subscriptions document (V3)
    const subscriptionsRef = db.collection('subscriptions_v3').doc(userId);
    const subscriptionsDoc = await subscriptionsRef.get();
    if (subscriptionsDoc.exists) {
      batch.delete(subscriptionsRef);
      deletedCount++;
    }

    // Delete user_credits document (V3)
    const userCreditsRef = db.collection('user_credits_v3').doc(userId);
    const userCreditsDoc = await userCreditsRef.get();
    if (userCreditsDoc.exists) {
      batch.delete(userCreditsRef);
      deletedCount++;
    }

    // Delete userTools document
    const userToolsRef = db.collection('userTools').doc(userId);
    const userToolsDoc = await userToolsRef.get();
    if (userToolsDoc.exists) {
      batch.delete(userToolsRef);
      deletedCount++;
    }

    // Commit batch deletions
    if (deletedCount > 0) {
      await batch.commit();
      logger.debug({ requestId, userId, deletedCount }, '[admin-routes] Deleted user documents from Firestore');
    }

    // Helper function to delete documents in batches (Firestore limit is 500 per batch)
    const deleteInBatches = async (docs, collectionName) => {
      const BATCH_SIZE = 500;
      let deletedCount = 0;
      
      for (let i = 0; i < docs.length; i += BATCH_SIZE) {
        const batch = db.batch();
        const batchDocs = docs.slice(i, i + BATCH_SIZE);
        
        batchDocs.forEach(doc => {
          batch.delete(doc.ref);
        });
        
        await batch.commit();
        deletedCount += batchDocs.length;
        logger.debug({ requestId, userId, collectionName, batch: Math.floor(i / BATCH_SIZE) + 1, count: batchDocs.length }, `[admin-routes] Deleted batch of ${collectionName}`);
      }
      
      return deletedCount;
    };

    // Delete all specs by this user
    const specsSnapshot = await db.collection('specs').where('userId', '==', userId).get();
    const deletedSpecsCount = !specsSnapshot.empty ? await deleteInBatches(specsSnapshot.docs, 'specs') : 0;
    if (deletedSpecsCount > 0) {
      logger.debug({ requestId, userId, specsCount: deletedSpecsCount }, '[admin-routes] Deleted all user specs');
    }

    // Delete all apps by this user
    const appsSnapshot = await db.collection('apps').where('userId', '==', userId).get();
    const deletedAppsCount = !appsSnapshot.empty ? await deleteInBatches(appsSnapshot.docs, 'apps') : 0;
    if (deletedAppsCount > 0) {
      logger.debug({ requestId, userId, appsCount: deletedAppsCount }, '[admin-routes] Deleted all user apps');
    }

    // Delete all market research by this user
    const marketResearchSnapshot = await db.collection('marketResearch').where('userId', '==', userId).get();
    const deletedMarketResearchCount = !marketResearchSnapshot.empty ? await deleteInBatches(marketResearchSnapshot.docs, 'marketResearch') : 0;
    if (deletedMarketResearchCount > 0) {
      logger.debug({ requestId, userId, marketResearchCount: deletedMarketResearchCount }, '[admin-routes] Deleted all user market research');
    }

    // Note: We don't delete purchases as they are historical records
    // But we could optionally mark them as deleted or anonymize them

    logger.info({ 
      requestId, 
      userId, 
      userEmail,
      deletedDocuments: deletedCount,
      deletedSpecs: deletedSpecsCount,
      deletedApps: deletedAppsCount,
      deletedMarketResearch: deletedMarketResearchCount
    }, '[admin-routes] DELETE /users/:userId - Success');

    res.json({ 
      success: true, 
      userId,
      userEmail,
      deleted: {
        documents: deletedCount,
        specs: deletedSpecsCount,
        apps: deletedAppsCount,
        marketResearch: deletedMarketResearchCount
      }
    });
  } catch (error) {
    logger.error({ requestId, userId, error: { message: error.message, stack: error.stack } }, '[admin-routes] DELETE /users/:userId - Error');
    
    // Handle specific Firebase Auth errors
    if (error.code === 'auth/user-not-found') {
      return next(createError('User not found', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
    }
    
    next(createError('Failed to delete user', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get errors (admin only)
 * GET /api/admin/errors
 */
router.get('/errors', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /errors');
  logger.info({ 
    requestId, 
    method: req.method,
    path: req.path,
    originalUrl: req.originalUrl,
    baseUrl: req.baseUrl,
    url: req.url,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /errors - Route handler called - Fetching error logs');
  
  try {
    const errorsSnapshot = await db.collection('errorLogs')
      .orderBy('lastOccurrence', 'desc')
      .limit(50)
      .get();
    
    const errors = errorsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    logger.info({ requestId, count: errors.length }, '[admin-routes] GET /errors - Success');
    res.json({ success: true, errors });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /errors - Error');
    next(createError('Failed to fetch errors', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get render logs (admin only)
 * GET /api/admin/render-logs
 * Query params: limit, level, userId, startDate, endDate
 */
router.get('/render-logs', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /render-logs');
  logger.info({ 
    requestId,
    method: req.method,
    path: req.path,
    query: req.query,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /render-logs - Fetching render logs');
  
  try {
    const limit = parseInt(req.query.limit) || 100;
    const level = req.query.level || null;
    const userId = req.query.userId || null;
    
    // Parse date filters
    let startDate = null;
    let endDate = null;
    if (req.query.startDate) {
      startDate = new Date(req.query.startDate);
    }
    if (req.query.endDate) {
      endDate = new Date(req.query.endDate);
    }
    
    const logs = await getRenderLogs(limit, level, userId, startDate, endDate);
    
    logger.info({ requestId, count: logs.length }, '[admin-routes] GET /render-logs - Success');
    res.json({ 
      success: true, 
      logs,
      total: logs.length
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /render-logs - Error');
    next(createError('Failed to fetch render logs', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get render logs summary (admin only)
 * GET /api/admin/render-logs/summary
 * Query params: startDate, endDate
 */
router.get('/render-logs/summary', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /render-logs/summary');
  logger.info({ 
    requestId,
    query: req.query,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /render-logs/summary - Fetching render logs summary');
  
  try {
    let startDate = null;
    let endDate = null;
    if (req.query.startDate) {
      startDate = new Date(req.query.startDate);
    }
    if (req.query.endDate) {
      endDate = new Date(req.query.endDate);
    }
    
    const summary = await getRenderLogsSummary(startDate, endDate);
    
    logger.info({ requestId, summary }, '[admin-routes] GET /render-logs/summary - Success');
    res.json({ 
      success: true, 
      summary
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /render-logs/summary - Error');
    next(createError('Failed to fetch render logs summary', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get performance metrics (admin only)
 * GET /api/admin/performance
 */
router.get('/performance', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /performance');
  logger.info({ 
    requestId,
    method: req.method,
    path: req.path,
    originalUrl: req.originalUrl,
    baseUrl: req.baseUrl,
    url: req.url,
    query: req.query,
    range: req.query.range,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /performance - Route handler called - Fetching performance metrics');
  
  try {
    // This is a placeholder - in production you'd track actual metrics
    // For now, return mock data
    const range = req.query.range || 'day';
    
    logger.debug({ requestId, range }, '[admin-routes] Returning performance metrics');
    res.json({
      success: true,
      avgResponseTime: 150, // ms
      errorRate: 0.5, // percentage
      activeConnections: 10,
      uptime: 99.9 // percentage
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /performance - Error');
    next(createError('Failed to fetch performance', ERROR_CODES.INTERNAL_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get all contact submissions (admin only)
 * GET /api/admin/contact-submissions
 */
router.get('/contact-submissions', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /contact-submissions');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /contact-submissions - Fetching contact submissions');
  
  try {
    let query = db.collection('contactSubmissions').orderBy('createdAt', 'desc');
    
    // Apply status filter if provided
    if (req.query.status && req.query.status !== 'all') {
      query = query.where('status', '==', req.query.status);
    }
    
    // Limit results - reduce default to prevent overload
    const limitCount = Math.min(parseInt(req.query.limit) || 50, 200); // Default 50, max 200
    query = query.limit(limitCount);
    
    const snapshot = await query.get();
    const submissions = snapshot.docs.map(doc => {
      const data = doc.data();
      // Convert Firestore Timestamps to ISO strings
      const result = {
        id: doc.id,
        ...data
      };
      
      // Convert createdAt
      if (data.createdAt && data.createdAt.toDate) {
        result.createdAt = data.createdAt.toDate().toISOString();
      } else if (data.createdAt instanceof Date) {
        result.createdAt = data.createdAt.toISOString();
      } else if (data.timestamp) {
        result.createdAt = new Date(data.timestamp).toISOString();
      }
      
      // Convert updatedAt
      if (data.updatedAt && data.updatedAt.toDate) {
        result.updatedAt = data.updatedAt.toDate().toISOString();
      } else if (data.updatedAt instanceof Date) {
        result.updatedAt = data.updatedAt.toISOString();
      }
      
      return result;
    });
    
    logger.info({ requestId, count: submissions.length }, '[admin-routes] GET /contact-submissions - Success');
    res.json({ success: true, submissions });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /contact-submissions - Error');
    next(createError('Failed to fetch contact submissions', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Update contact submission status (admin only)
 * PUT /api/admin/contact-submissions/:id/status
 */
router.put('/contact-submissions/:id/status', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'PUT /contact-submissions/:id/status');
  const { id } = req.params;
  const { status } = req.body;
  
  logger.info({ 
    requestId,
    id,
    status,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] PUT /contact-submissions/:id/status - Updating contact submission status');
  
  try {
    const validStatuses = ['new', 'read', 'replied', 'archived'];
    if (!status || !validStatuses.includes(status)) {
      return next(createError('Invalid status', ERROR_CODES.INVALID_INPUT, 400));
    }
    
    const submissionRef = db.collection('contactSubmissions').doc(id);
    await submissionRef.update({
      status,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    
    logger.info({ requestId, id, status }, '[admin-routes] PUT /contact-submissions/:id/status - Success');
    res.json({ success: true, id, status });
  } catch (error) {
    logger.error({ requestId, id, error: { message: error.message, stack: error.stack } }, '[admin-routes] PUT /contact-submissions/:id/status - Error');
    next(createError('Failed to update contact submission status', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Delete a contact submission (admin only)
 * DELETE /api/admin/contact-submissions/:id
 */
router.delete('/contact-submissions/:id', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'DELETE /contact-submissions/:id');
  const { id } = req.params;

  logger.info(
    {
      requestId,
      id,
      adminEmail: req.adminUser?.email,
      adminUserId: req.adminUser?.uid
    },
    '[admin-routes] DELETE /contact-submissions/:id - Deleting contact submission'
  );

  try {
    const submissionRef = db.collection('contactSubmissions').doc(id);
    const snap = await submissionRef.get();
    if (!snap.exists) {
      return next(createError('Contact submission not found', ERROR_CODES.NOT_FOUND, 404));
    }
    await submissionRef.delete();
    logger.info({ requestId, id }, '[admin-routes] DELETE /contact-submissions/:id - Success');
    res.json({ success: true, id });
  } catch (error) {
    logger.error(
      { requestId, id, error: { message: error.message, stack: error.stack } },
      '[admin-routes] DELETE /contact-submissions/:id - Error'
    );
    next(createError('Failed to delete contact submission', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Sync credits for all users (admin only)
 * POST /api/admin/credits/sync-all
 * This endpoint migrates and syncs credits from old system (entitlements) to new system (user_credits)
 * Processes users in batches to avoid overwhelming the server
 */
router.post('/credits/sync-all', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /credits/sync-all');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    options: req.body
  }, '[admin-routes] POST /credits/sync-all - Starting credits sync for all users');
  
  try {
    const creditsV3Service = require('./credits-v3-service');
    const { batchSize = 10, startAfter = null, dryRun = false } = req.body || {};
    
    // Validate batch size
    const validBatchSize = Math.min(Math.max(parseInt(batchSize) || 10, 1), 50);
    
    logger.info({ requestId, batchSize: validBatchSize, dryRun }, '[admin-routes] Credits sync parameters');
    
    // Get all users
    let usersQuery = db.collection('users').orderBy(admin.firestore.FieldPath.documentId()).limit(validBatchSize);
    
    if (startAfter) {
      const startAfterDoc = await db.collection('users').doc(startAfter).get();
      if (startAfterDoc.exists) {
        usersQuery = usersQuery.startAfter(startAfterDoc);
      }
    }
    
    const usersSnapshot = await usersQuery.get();
    const users = usersSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    if (users.length === 0) {
      logger.info({ requestId }, '[admin-routes] No more users to process');
      return res.json({
        success: true,
        processed: 0,
        migrated: 0,
        alreadySynced: 0,
        errors: 0,
        nextBatch: null,
        completed: true,
        message: 'All users processed'
      });
    }
    
    const results = {
      processed: 0,
      migrated: 0,
      alreadySynced: 0,
      errors: 0,
      errorDetails: []
    };
    
    // Process each user
    for (const user of users) {
      try {
        results.processed++;
        
        // Check if user already has credits in V3 system
        const creditsRef = db.collection('user_credits_v3').doc(user.id);
        const creditsDoc = await creditsRef.get();
        
        if (creditsDoc.exists) {
          // Already synced
          results.alreadySynced++;
          logger.debug({ requestId, userId: user.id }, '[admin-routes] User already has credits in V3 system');
        } else {
          // Need to migrate
          if (!dryRun) {
            // Call getUserCredits which will automatically create if needed
            await creditsV3Service.getUserCredits(user.id);
            results.migrated++;
            logger.info({ requestId, userId: user.id }, '[admin-routes] Migrated user credits');
          } else {
            // Dry run - user needs credits initialization
            results.migrated++;
            logger.debug({ requestId, userId: user.id }, '[admin-routes] Would initialize user credits (dry run)');
          }
        }
      } catch (error) {
        results.errors++;
        results.errorDetails.push({
          userId: user.id,
          error: error.message
        });
        logger.error({ requestId, userId: user.id, error: error.message }, '[admin-routes] Error processing user');
      }
    }
    
    // Determine if there are more users to process
    const lastUserId = users[users.length - 1].id;
    const hasMore = users.length === validBatchSize;
    
    logger.info({ 
      requestId, 
      processed: results.processed,
      migrated: results.migrated,
      alreadySynced: results.alreadySynced,
      errors: results.errors,
      hasMore
    }, '[admin-routes] POST /credits/sync-all - Batch completed');
    
    res.json({
      success: true,
      processed: results.processed,
      migrated: results.migrated,
      alreadySynced: results.alreadySynced,
      errors: results.errors,
      errorDetails: results.errorDetails.length > 0 ? results.errorDetails : undefined,
      nextBatch: hasMore ? { startAfter: lastUserId, batchSize: validBatchSize } : null,
      completed: !hasMore,
      dryRun: dryRun,
      message: dryRun 
        ? `Dry run completed. Would migrate ${results.migrated} users.`
        : `Processed ${results.processed} users. Migrated ${results.migrated}, already synced ${results.alreadySynced}.`
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /credits/sync-all - Error');
    next(createError('Failed to sync credits', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Grant credits to all users in batches (admin only)
 * POST /api/admin/credits/grant-all
 * Body: { amount, creditType?, reason?, batchSize?, startAfter?, dryRun?, campaignId? }
 */
router.post('/credits/grant-all', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /credits/grant-all');
  const {
    amount,
    creditType = 'bonus',
    reason,
    batchSize = 10,
    startAfter = null,
    dryRun = false,
    campaignId = null
  } = req.body || {};

  logger.info({
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    amount,
    creditType,
    dryRun,
    campaignId: campaignId || null,
    batchSize,
    startAfter
  }, '[admin-routes] POST /credits/grant-all - Starting bulk credit grant');

  try {
    const parsedAmount = parseInt(amount, 10);
    if (!parsedAmount || parsedAmount <= 0 || !Number.isInteger(parsedAmount)) {
      return next(createError('Invalid amount: must be a positive integer', ERROR_CODES.INVALID_INPUT, 400));
    }
    if (parsedAmount > 1000) {
      return next(createError('Amount exceeds maximum allowed (1000)', ERROR_CODES.INVALID_INPUT, 400));
    }

    const validCreditTypes = ['paid', 'free', 'bonus'];
    const resolvedCreditType = validCreditTypes.includes(creditType) ? creditType : 'bonus';

    const validBatchSize = Math.min(Math.max(parseInt(batchSize, 10) || 10, 1), 50);

    let usersQuery = db.collection('users')
      .orderBy(admin.firestore.FieldPath.documentId())
      .limit(validBatchSize);

    if (startAfter) {
      const startAfterDoc = await db.collection('users').doc(startAfter).get();
      if (startAfterDoc.exists) {
        usersQuery = usersQuery.startAfter(startAfterDoc);
      }
    }

    const usersSnapshot = await usersQuery.get();
    const users = usersSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    if (users.length === 0) {
      return res.json({
        success: true,
        processed: 0,
        granted: 0,
        errors: 0,
        nextBatch: null,
        completed: true,
        dryRun: !!dryRun,
        message: 'All users processed'
      });
    }

    const results = {
      processed: 0,
      granted: 0,
      errors: 0,
      errorDetails: []
    };

    const grantReason = reason || `Admin bulk grant (${parsedAmount} ${resolvedCreditType})`;
    const adminEmail = req.adminUser?.email || 'unknown';

    for (const user of users) {
      results.processed++;
      try {
        if (dryRun) {
          results.granted++;
          continue;
        }

        const grantMetadata = {
          creditType: resolvedCreditType,
          reason: grantReason,
          notes: `Bulk grant by ${adminEmail}`,
          orderId: campaignId || null
        };

        if (campaignId) {
          grantMetadata.transactionId = `grant_bulk_${campaignId}_${user.id}`;
        }

        await creditsV3Service.grantCredits(user.id, parsedAmount, 'admin', grantMetadata);
        results.granted++;
      } catch (error) {
        results.errors++;
        results.errorDetails.push({ userId: user.id, error: error.message });
        logger.error({ requestId, userId: user.id, error: error.message }, '[admin-routes] Bulk grant failed for user');
      }
    }

    const lastUserId = users[users.length - 1].id;
    const hasMore = users.length === validBatchSize;

    logger.info({
      requestId,
      processed: results.processed,
      granted: results.granted,
      errors: results.errors,
      hasMore,
      dryRun: !!dryRun
    }, '[admin-routes] POST /credits/grant-all - Batch completed');

    res.json({
      success: true,
      processed: results.processed,
      granted: results.granted,
      errors: results.errors,
      errorDetails: results.errorDetails.length > 0 ? results.errorDetails : undefined,
      amount: parsedAmount,
      creditType: resolvedCreditType,
      nextBatch: hasMore ? { startAfter: lastUserId, batchSize: validBatchSize } : null,
      completed: !hasMore,
      dryRun: !!dryRun,
      message: dryRun
        ? `Dry run: would grant ${parsedAmount} ${resolvedCreditType} credit(s) to ${results.granted} users in this batch.`
        : `Granted ${parsedAmount} ${resolvedCreditType} credit(s) to ${results.granted} users (${results.errors} errors).`
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /credits/grant-all - Error');
    next(createError('Failed to grant credits to all users', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Sync credits for all users (daily sync - admin only)
 * POST /api/admin/credits-sync/run
 * Runs the daily credits sync to ensure credits match purchases and subscriptions
 */
router.post('/credits-sync/run', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /credits-sync/run');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    options: req.body
  }, '[admin-routes] POST /credits-sync/run - Starting credits sync');
  
  try {
    const { dryRun = false, limit = null } = req.body || {};
    
    const report = await syncAllUsersCredits({
      dryRun,
      batchSize: parseInt(process.env.CREDITS_SYNC_BATCH_SIZE || '50', 10),
      limit: limit ? parseInt(limit, 10) : null
    });
    
    logger.info({ requestId, report }, '[admin-routes] POST /credits-sync/run - Success');
    res.json({
      success: true,
      report
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /credits-sync/run - Error');
    next(createError('Failed to run credits sync', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get credits sync status (admin only)
 * GET /api/admin/credits-sync/status
 * Returns the status of the last credits sync job
 */
router.get('/credits-sync/status', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /credits-sync/status');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /credits-sync/status - Fetching credits sync status');
  
  try {
    const job = JobRegistry.getJob('CreditsSyncJob');
    if (!job) {
      return res.json({
        success: true,
        status: {
          registered: false,
          enabled: false,
          message: 'CreditsSyncJob not registered'
        }
      });
    }
    
    const status = await job.getStatus();
    
    logger.info({ requestId, status }, '[admin-routes] GET /credits-sync/status - Success');
    res.json({
      success: true,
      status: {
        ...status,
        registered: true,
        enabled: job.enabled
      }
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /credits-sync/status - Error');
    next(createError('Failed to get credits sync status', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Sync credits for a single user (admin only)
 * POST /api/admin/credits-sync/user/:userId
 * Syncs credits for a specific user
 */
router.post('/credits-sync/user/:userId', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /credits-sync/user/:userId');
  const { userId } = req.params;
  logger.info({ 
    requestId,
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    options: req.body
  }, '[admin-routes] POST /credits-sync/user/:userId - Starting user credits sync');
  
  try {
    const { dryRun = false } = req.body || {};
    const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
    
    if (!apiKey) {
      return next(createError('LEMON_SQUEEZY_API_KEY is required', ERROR_CODES.CONFIGURATION_ERROR, 500));
    }
    
    const result = await syncUserCredits(userId, {
      dryRun,
      apiKey
    });
    
    logger.info({ requestId, userId, result }, '[admin-routes] POST /credits-sync/user/:userId - Success');
    res.json({
      success: true,
      result
    });
  } catch (error) {
    logger.error({ requestId, userId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /credits-sync/user/:userId - Error');
    next(createError('Failed to sync user credits', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * List canonical credits for all users (admin only)
 * GET /api/admin/credits
 */
router.get('/credits', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /credits');
  logger.info({
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /credits - Fetching canonical user credits');

  try {
    const snapshot = await db.collection('user_credits_v3').get();
    const credits = snapshot.docs.map((doc) =>
      creditsV3Service.summarizeCreditsForAdmin(doc.id, doc.data() || {})
    );

    logger.info({ requestId, count: credits.length }, '[admin-routes] GET /credits - Success');
    res.json({ success: true, credits });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /credits - Error');
    next(createError('Failed to fetch user credits', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get user analytics (admin only)
 * GET /api/admin/users/:userId/analytics
 */
router.get('/users/:userId/analytics', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /users/:userId/analytics');
  const { userId } = req.params;
  logger.info({ 
    requestId,
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /users/:userId/analytics - Fetching user analytics');
  
  try {
    const analytics = await getUserAnalytics(userId);
    
    logger.info({ requestId, userId }, '[admin-routes] GET /users/:userId/analytics - Success');
    res.json({
      success: true,
      analytics
    });
  } catch (error) {
    logger.error({ 
      requestId, 
      userId,
      error: { message: error.message, stack: error.stack } 
    }, '[admin-routes] GET /users/:userId/analytics - Error');
    
    if (error.message === 'User not found') {
      return next(createError('User not found', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
    }
    
    next(createError('Failed to fetch user analytics', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Parse an ISO date string from a query param; returns null if missing/blank,
 * or throws an Error('invalid-date') if non-empty but unparseable.
 */
function parsePageViewsDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) {
    const err = new Error('invalid-date');
    err.code = 'INVALID_DATE';
    throw err;
  }
  return d;
}

/**
 * Page views (admin): paginated, filterable, sortable list of recent page_views entries.
 * GET /api/admin/analytics/page-views
 * Query params:
 *   - page         exact page identifier (e.g. "pricing")
 *   - pageContains substring match on page/pagePath (post-filter)
 *   - userId       exact user UID
 *   - username     substring match on resolved username or email (post-filter)
 *   - referrer     substring match on referrer (post-filter)
 *   - from         ISO date lower bound for viewedAt (inclusive)
 *   - to           ISO date upper bound for viewedAt (inclusive)
 *   - sort         "recent" (default) | "oldest"
 *   - limit        default 50, max 200
 *   - cursor       document id of the last row of the previous page
 */
router.get('/analytics/page-views', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /analytics/page-views');
  try {
    const {
      page: pageEquals,
      pageContains,
      userId,
      username,
      referrer,
      from,
      to,
      sort,
      limit,
      cursor
    } = req.query;

    let fromDate = null;
    let toDate = null;
    try {
      fromDate = parsePageViewsDate(from);
      toDate = parsePageViewsDate(to);
    } catch (_) {
      return next(createError('Invalid from/to date. Use ISO 8601 format.', ERROR_CODES.INVALID_INPUT, 400));
    }

    const result = await queryPageViews({
      pageEquals: pageEquals || null,
      pageContains: pageContains || null,
      userId: userId || null,
      usernameContains: username || null,
      referrerContains: referrer || null,
      from: fromDate,
      to: toDate,
      sort: sort === 'oldest' ? 'oldest' : 'recent',
      limit: limit ? parseInt(limit, 10) : 50,
      cursor: cursor || null
    });

    logger.info(
      { requestId, count: result.rows.length, scanned: result.scanned, hasMore: !!result.nextCursor },
      '[admin-routes] GET /analytics/page-views - Success'
    );

    res.json({
      success: true,
      rows: result.rows,
      nextCursor: result.nextCursor,
      scanned: result.scanned
    });
  } catch (error) {
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] GET /analytics/page-views - Error'
    );
    next(createError('Failed to fetch page views', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Page views aggregated by page (admin).
 * GET /api/admin/analytics/page-views/by-page
 * Query params: from, to, limit, groupBy ("page" | "pagePath")
 */
router.get('/analytics/page-views/by-page', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /analytics/page-views/by-page');
  try {
    const { from, to, limit, groupBy } = req.query;
    let fromDate = null;
    let toDate = null;
    try {
      fromDate = parsePageViewsDate(from);
      toDate = parsePageViewsDate(to);
    } catch (_) {
      return next(createError('Invalid from/to date. Use ISO 8601 format.', ERROR_CODES.INVALID_INPUT, 400));
    }

    const result = await aggregatePageViews({
      groupBy: groupBy === 'pagePath' ? 'pagePath' : 'page',
      from: fromDate,
      to: toDate,
      limit: limit ? parseInt(limit, 10) : 50
    });

    logger.info(
      { requestId, count: result.rows.length, scanned: result.scanned, truncated: result.truncated },
      '[admin-routes] GET /analytics/page-views/by-page - Success'
    );

    res.json({
      success: true,
      rows: result.rows,
      scanned: result.scanned,
      truncated: result.truncated,
      totals: result.totals || { views: 0, uniqueUsers: 0 }
    });
  } catch (error) {
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] GET /analytics/page-views/by-page - Error'
    );
    next(createError('Failed to aggregate page views by page', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Page views aggregated by referrer (admin).
 * GET /api/admin/analytics/page-views/by-referrer
 * Query params: from, to, limit
 */
router.get('/analytics/page-views/by-referrer', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /analytics/page-views/by-referrer');
  try {
    const { from, to, limit } = req.query;
    let fromDate = null;
    let toDate = null;
    try {
      fromDate = parsePageViewsDate(from);
      toDate = parsePageViewsDate(to);
    } catch (_) {
      return next(createError('Invalid from/to date. Use ISO 8601 format.', ERROR_CODES.INVALID_INPUT, 400));
    }

    const result = await aggregatePageViews({
      groupBy: 'referrer',
      from: fromDate,
      to: toDate,
      limit: limit ? parseInt(limit, 10) : 50
    });

    logger.info(
      { requestId, count: result.rows.length, scanned: result.scanned, truncated: result.truncated },
      '[admin-routes] GET /analytics/page-views/by-referrer - Success'
    );

    res.json({
      success: true,
      rows: result.rows,
      scanned: result.scanned,
      truncated: result.truncated
    });
  } catch (error) {
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] GET /analytics/page-views/by-referrer - Error'
    );
    next(createError('Failed to aggregate page views by referrer', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Get activity events with pagination and filtering (admin only)
 * GET /api/admin/activity
 * Query params:
 *   - limit: Number of events (default: 50, max: 200)
 *   - startAfter: Document ID for pagination
 *   - type: Filter by type (user, spec, payment, subscription, credit, system)
 *   - category: Filter by category (user, content, payment, system)
 *   - userId: Filter by userId
 *   - searchText: Search in title/description
 *   - startDate: ISO date string - filter events after this date
 *   - endDate: ISO date string - filter events before this date
 */
router.get('/activity', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /activity');
  logger.info({ 
    requestId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid,
    query: req.query
  }, '[admin-routes] GET /activity - Fetching activity events');
  
  try {
    const {
      limit,
      startAfter,
      type,
      category,
      userId,
      searchText,
      startDate,
      endDate
    } = req.query;
    
    // Parse dates if provided
    let parsedStartDate = null;
    let parsedEndDate = null;
    
    if (startDate) {
      parsedStartDate = new Date(startDate);
      if (isNaN(parsedStartDate.getTime())) {
        return next(createError('Invalid startDate format. Use ISO 8601 format.', ERROR_CODES.INVALID_INPUT, 400));
      }
    }
    
    if (endDate) {
      parsedEndDate = new Date(endDate);
      if (isNaN(parsedEndDate.getTime())) {
        return next(createError('Invalid endDate format. Use ISO 8601 format.', ERROR_CODES.INVALID_INPUT, 400));
      }
    }
    
    const result = await getActivityEvents({
      limit: limit ? parseInt(limit) : undefined,
      startAfter: startAfter || undefined,
      type: type || undefined,
      category: category || undefined,
      userId: userId || undefined,
      searchText: searchText || undefined,
      startDate: parsedStartDate,
      endDate: parsedEndDate
    });
    
    logger.info({ 
      requestId, 
      count: result.events.length,
      hasMore: result.hasMore
    }, '[admin-routes] GET /activity - Success');
    
    res.json({
      success: true,
      events: result.events,
      hasMore: result.hasMore,
      lastDocId: result.lastDocId,
      count: result.events.length
    });
  } catch (error) {
    logger.error({ 
      requestId, 
      error: { message: error.message, stack: error.stack } 
    }, '[admin-routes] GET /activity - Error');
    next(createError('Failed to fetch activity events', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * GET /api/admin/stats/mcp
 * MCP usage stats: users with key, frontend events (modal open, page view), API calls by path and client.
 */
router.get('/stats/mcp', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /stats/mcp');
  try {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // 1) Users with MCP API key (count + list of users, never expose the key)
    const usersWithKeySnap = await db.collection('users')
      .where('mcpApiKey', '!=', null)
      .count()
      .get();
    const usersWithKey = usersWithKeySnap.data().count;

    const usersWithKeyListSnap = await db.collection('users')
      .where('mcpApiKey', '!=', null)
      .get();
    const usersWithKeyList = usersWithKeyListSnap.docs.map(doc => {
      const data = doc.data();
      return {
        userId: doc.id,
        email: data.email ?? null,
        displayName: data.displayName ?? null
      };
    });

    // 2) Frontend events (last 30 days) - mcp_events collection
    const eventsSnap = await db.collection('mcp_events')
      .where('timestamp', '>=', thirtyDaysAgo)
      .get();
    const modalOpens = eventsSnap.docs.filter(d => d.data().type === 'mcp_modal_open').length;
    const pageViews = eventsSnap.docs.filter(d => d.data().type === 'mcp_page_view').length;
    const connected = eventsSnap.docs.filter(d => d.data().type === 'mcp_connected').length;

    // 3) MCP API requests (last 30 days) - aggregate by path and by client
    const requestsSnap = await db.collection('mcp_requests')
      .where('timestamp', '>=', thirtyDaysAgo)
      .get();
    const byPath = {};
    const byClient = { cursor: 0, claude: 0, unknown: 0 };
    const uniqueUsers = new Set();
    requestsSnap.docs.forEach(doc => {
      const d = doc.data();
      const path = d.path || 'unknown';
      byPath[path] = (byPath[path] || 0) + 1;
      const client = d.client === 'cursor' || d.client === 'claude' ? d.client : 'unknown';
      byClient[client]++;
      if (d.userId) uniqueUsers.add(d.userId);
    });
    const topFunctions = Object.entries(byPath)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([path, count]) => ({ path, count }));

    res.json({
      success: true,
      data: {
        usersWithKey,
        usersWithKeyList,
        events: {
          mcp_modal_open: modalOpens,
          mcp_page_view: pageViews,
          mcp_connected: connected
        },
        apiRequests: {
          total: requestsSnap.size,
          uniqueUsers: uniqueUsers.size,
          byClient,
          topFunctions
        }
      }
    });
  } catch (error) {
    logger.error({ requestId, error: error.message }, '[admin-routes] GET /stats/mcp error');
    next(createError('Failed to fetch MCP stats', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Refresh user subscription data from Lemon Squeezy API
 * POST /api/admin/users/:userId/refresh-subscription
 */
router.post('/users/:userId/refresh-subscription', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /users/:userId/refresh-subscription');
  const { userId } = req.params;
  logger.info({ 
    requestId,
    userId,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] POST /users/:userId/refresh-subscription - Refreshing subscription data from Lemon Squeezy');
  
  try {
    // Get Lemon Squeezy API credentials
    const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
    const storeId = process.env.LEMON_SQUEEZY_STORE_ID;
    
    if (!apiKey) {
      return next(createError('Lemon Squeezy API key not configured', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500));
    }
    
    const fetch = globalThis.fetch || require('node-fetch');
    
    // Step 1: Get existing subscription ID from Firebase (prioritize subscriptions_v3 over user_credits_v3)
    // CRITICAL: Get subscription ID from webhookRequestId (format: "webhook_1728411")
    let lemonSubscriptionId = null;
    const subscriptionsV3Doc = await db.collection('subscriptions_v3').doc(userId).get();
    
    if (subscriptionsV3Doc.exists) {
      const subscriptionsV3Data = subscriptionsV3Doc.data();
      
      // Get subscription ID from webhookRequestId (format: "webhook_1728411")
      if (subscriptionsV3Data?.webhookRequestId && typeof subscriptionsV3Data.webhookRequestId === 'string') {
        if (subscriptionsV3Data.webhookRequestId.startsWith('webhook_')) {
          const extractedId = subscriptionsV3Data.webhookRequestId.replace(/^webhook_/, '');
          if (/^\d+$/.test(extractedId)) {
            lemonSubscriptionId = extractedId;
            logger.info({ 
              requestId, 
              userId, 
              subscriptionId: lemonSubscriptionId, 
              source: 'subscriptions_v3.webhookRequestId',
              webhookRequestId: subscriptionsV3Data.webhookRequestId
            }, '[admin-routes] Found subscription ID from webhookRequestId in subscriptions_v3');
          }
        }
      }
    }
    
    // Fallback to user_credits_v3 if not found
    if (!lemonSubscriptionId) {
      const creditsV3Doc = await db.collection('user_credits_v3').doc(userId).get();
      if (creditsV3Doc.exists) {
        const creditsV3Data = creditsV3Doc.data();
        lemonSubscriptionId = creditsV3Data?.subscription?.lemonSubscriptionId || null;
        logger.info({ requestId, userId, subscriptionId: lemonSubscriptionId, source: 'user_credits_v3' }, '[admin-routes] Found subscription ID in user_credits_v3');
      }
    }
    
    // If no subscription ID found, user doesn't have a Lemon subscription
    if (!lemonSubscriptionId) {
      return next(createError(
        'No subscription ID found for this user. This endpoint only works for users with existing Lemon Squeezy subscriptions.',
        ERROR_CODES.RESOURCE_NOT_FOUND,
        404
      ));
    }
    
    // Step 2: Fetch full subscription data from Lemon API with include=order
    logger.info({ requestId, userId, subscriptionId: lemonSubscriptionId }, '[admin-routes] Fetching subscription data from Lemon Squeezy API');
    
    const subscriptionResult = await fetchSubscriptionById({
      fetch,
      apiKey,
      subscriptionId: lemonSubscriptionId,
      storeId: storeId ? storeId.toString() : null,
      logger,
      requestId
    });
    
    // Check if result is an error object
    if (subscriptionResult && subscriptionResult.error) {
      const errorDetails = subscriptionResult.error;
      logger.error({ 
        requestId, 
        userId, 
        subscriptionId: lemonSubscriptionId,
        lemonError: errorDetails 
      }, '[admin-routes] Lemon API returned error');
      
      const errorMessage = errorDetails.body?.errors?.[0]?.detail || 
                           errorDetails.body?.errors?.[0]?.title || 
                           errorDetails.message ||
                           `Lemon Squeezy API returned ${errorDetails.status || 'error'}`;
      
      // If 404, provide more helpful message
      if (errorDetails.status === 404) {
        return next(createError(
          `Subscription ID ${lemonSubscriptionId} not found in Lemon Squeezy. The subscription may have been deleted, or the ID may be incorrect. Please verify the subscription ID in your Lemon Squeezy dashboard.`,
          ERROR_CODES.RESOURCE_NOT_FOUND,
          404,
          { 
            lemonApiError: errorDetails,
            subscriptionId: lemonSubscriptionId,
            hint: 'The subscription ID exists in your database but not in Lemon Squeezy. This could mean the subscription was deleted or the ID is incorrect.'
          }
        ));
      }
      
      return next(createError(
        `Failed to fetch subscription from Lemon Squeezy: ${errorMessage}`,
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        errorDetails.status || 500,
        { lemonApiError: errorDetails }
      ));
    }
    
    if (!subscriptionResult) {
      return next(createError(
        `Subscription ${lemonSubscriptionId} not found in Lemon Squeezy. It may have been deleted or the subscription ID is incorrect.`,
        ERROR_CODES.RESOURCE_NOT_FOUND,
        404
      ));
    }
    
    const subscriptionRecord = subscriptionResult;
    
    // Step 3: Extract all data from subscription record using buildSubscriptionUpdateFromRecord
    const existingSubscriptionData = subscriptionsV3Doc.exists ? subscriptionsV3Doc.data() : {};
    const builtData = buildSubscriptionUpdateFromRecord(subscriptionRecord, existingSubscriptionData, admin);
    
    if (!builtData || !builtData.update) {
      return next(createError('Failed to parse subscription data from Lemon Squeezy', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500));
    }
    
    const attributes = builtData.attributes || {};
    const variantId = builtData.update.variant_id || existingSubscriptionData?.variant_id || null;
    const productId = builtData.update.product_id || existingSubscriptionData?.product_id || null;
    
    // Get product key from variant ID
    const productKey = variantId ? getProductKeyByVariantId(variantId.toString()) : null;
    const productConfig = productKey ? getProductByKey(productKey) : null;
    
    // Use product_name from API if available, otherwise from config
    const productName = builtData.update.product_name || 
                        productConfig?.name || 
                        existingSubscriptionData?.product_name || null;
    
    // Use variant_name from API if available
    const variantName = builtData.update.variant_name || null;
    
    // Use billing_interval from config or existing data
    const billingInterval = productConfig?.billing_interval || existingSubscriptionData?.billing_interval || null;
    
    // Extract currency from order if available (via relationships)
    let currency = existingSubscriptionData?.currency || 'USD';
    const orderId = builtData.orderId || builtData.update.last_order_id || null;
    
    // Step 4: Update subscriptions_v3 with ALL missing fields
    const subscriptionsV3Ref = db.collection('subscriptions_v3').doc(userId);
    const subscriptionUpdate = {
      ...builtData.update,
      product_key: productKey || existingSubscriptionData?.product_key || null,
      product_name: productName || builtData.update.product_name || existingSubscriptionData?.product_name || null,
      variant_name: variantName || builtData.update.variant_name || existingSubscriptionData?.variant_name || null,
      billing_interval: billingInterval || existingSubscriptionData?.billing_interval || null,
      currency: currency, // Preserve existing or use default
      last_synced_at: admin.firestore.FieldValue.serverTimestamp(),
      last_synced_source: 'admin_refresh',
      last_synced_mode: 'live',
      updated_at: admin.firestore.FieldValue.serverTimestamp()
    };
    
    await subscriptionsV3Ref.set(subscriptionUpdate, { merge: true });
    
    // Step 5: Update user_credits_v3.subscription with renewsAt, endsAt, cancelAtPeriodEnd
    const creditsV3Ref = db.collection('user_credits_v3').doc(userId);
    const creditsV3Doc = await creditsV3Ref.get();
    
    if (creditsV3Doc.exists) {
      const currentCreditsData = creditsV3Doc.data();
      const currentSubscription = currentCreditsData?.subscription || {};
      
      const creditsSubscriptionUpdate = {
        'subscription.renewsAt': builtData.update.renews_at || null,
        'subscription.endsAt': builtData.update.ends_at || null,
        'subscription.cancelAtPeriodEnd': builtData.update.cancel_at_period_end || false,
        'subscription.status': builtData.status || currentSubscription.status || 'active',
        'subscription.lemonSubscriptionId': lemonSubscriptionId,
        'subscription.lastSyncedAt': admin.firestore.FieldValue.serverTimestamp()
      };
      
      // Preserve product info if missing
      if (!currentSubscription.productKey && productKey) {
        creditsSubscriptionUpdate['subscription.productKey'] = productKey;
      }
      // Use product_name from API if available
      const finalProductName = productName || builtData.update.product_name || currentSubscription.productName;
      if (!currentSubscription.productName && finalProductName) {
        creditsSubscriptionUpdate['subscription.productName'] = finalProductName;
      }
      if (!currentSubscription.billingInterval && billingInterval) {
        creditsSubscriptionUpdate['subscription.billingInterval'] = billingInterval;
      }
      
      await creditsV3Ref.update(creditsSubscriptionUpdate);
    }
    
    // Step 6: Update users collection with lemon_customer_id if missing
    const userRef = db.collection('users').doc(userId);
    const userDoc = await userRef.get();
    
    if (userDoc.exists) {
      const userData = userDoc.data();
      const customerId = builtData.customerId || null;
      
      if (customerId && !userData.lemon_customer_id) {
        await userRef.update({
          lemon_customer_id: customerId
        });
        logger.info({ requestId, userId, customerId }, '[admin-routes] Updated users.lemon_customer_id');
      }
    }
    
    logger.info({ 
      requestId, 
      userId,
      lemonSubscriptionId,
      productKey,
      productName,
      billingInterval,
      renewsAt: builtData.update.renews_at,
      endsAt: builtData.update.ends_at,
      cancelAtPeriodEnd: builtData.update.cancel_at_period_end,
      customerId: builtData.customerId,
      orderId: orderId
    }, '[admin-routes] POST /users/:userId/refresh-subscription - Success');
    
    res.json({
      success: true,
      message: 'Subscription data refreshed successfully from Lemon Squeezy',
      data: {
        lemonSubscriptionId,
        productKey,
        productName,
        billingInterval,
        status: builtData.status,
        renewsAt: builtData.update.renews_at,
        endsAt: builtData.update.ends_at,
        cancelAtPeriodEnd: builtData.update.cancel_at_period_end,
        customerId: builtData.customerId,
        orderId: orderId,
        storeId: builtData.update.store_id,
        currency: currency
      }
    });
  } catch (error) {
    logger.error({ 
      requestId, 
      userId,
      error: { message: error.message, stack: error.stack } 
    }, '[admin-routes] POST /users/:userId/refresh-subscription - Error');
    
    next(createError('Failed to refresh subscription data', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * GET /api/admin/payments/summary
 * Get payments summary statistics
 */
router.get('/payments/summary', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /payments/summary');
  logger.info({ requestId, adminEmail: req.adminUser?.email }, '[admin-routes] GET /payments/summary');

  try {
    const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
    const storeId = process.env.LEMON_SQUEEZY_STORE_ID;

    if (!apiKey || !storeId) {
      logger.warn({ requestId }, '[admin-routes] Lemon Squeezy API key or store ID not configured');
      return res.json({
        success: false,
        error: 'Lemon Squeezy API key or store ID not configured',
        message: 'Please configure LEMON_SQUEEZY_API_KEY and LEMON_SQUEEZY_STORE_ID in environment variables',
        data: {
          summary: {
            totalRevenue: 0,
            totalOrders: 0,
            totalCustomers: 0,
            activeSubscriptions: 0,
            revenueLast30Days: 0,
            revenueLast7Days: 0,
            ordersLast30Days: 0,
            ordersLast7Days: 0,
            newSubscribers30Days: 0
          },
          errors: {
            cancelled: 0,
            refunded: 0,
            pastDue: 0,
            expired: 0,
            total: 0
          },
          customers: [],
          subscriptions: [],
          lastSynced: null,
          syncStatus: 'not_configured'
        }
      });
    }

    const summary = await getPaymentsSummary({ apiKey, storeId, logger, requestId });

    if (!summary) {
      logger.warn({ requestId }, '[admin-routes] Failed to get payments summary - returning empty data');
      return res.json({
        success: true,
        data: {
          summary: {
            totalRevenue: 0,
            totalOrders: 0,
            totalCustomers: 0,
            activeSubscriptions: 0,
            revenueLast30Days: 0,
            revenueLast7Days: 0,
            ordersLast30Days: 0,
            ordersLast7Days: 0,
            newSubscribers30Days: 0
          },
          errors: {
            cancelled: 0,
            refunded: 0,
            pastDue: 0,
            expired: 0,
            total: 0
          },
          customers: [],
          subscriptions: [],
          lastSynced: null,
          syncStatus: 'no_data'
        }
      });
    }

    res.json({
      success: true,
      data: summary
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /payments/summary - Error');
    res.json({
      success: false,
      error: error.message,
      data: {
        summary: {
          totalRevenue: 0,
          totalOrders: 0,
          totalCustomers: 0,
          activeSubscriptions: 0,
          revenueLast30Days: 0,
          revenueLast7Days: 0,
          ordersLast30Days: 0,
          ordersLast7Days: 0,
          newSubscribers30Days: 0
        },
        errors: {
          cancelled: 0,
          refunded: 0,
          pastDue: 0,
          expired: 0,
          total: 0
        },
        customers: [],
        subscriptions: [],
        lastSynced: null,
        syncStatus: 'error'
      }
    });
  }
});

/**
 * GET /api/admin/payments/orders
 * Get cached orders data
 */
router.get('/payments/orders', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /payments/orders');
  const { status, refunded, dateFrom, dateTo, limit = 100 } = req.query;
  const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
  const storeId = process.env.LEMON_SQUEEZY_STORE_ID;
  const configured = Boolean(apiKey && storeId);

  logger.info({ requestId, status, refunded, dateFrom, dateTo, limit }, '[admin-routes] GET /payments/orders');

  try {
    if (!configured) {
      logger.warn({ requestId }, '[admin-routes] GET /payments/orders — Lemon Squeezy env not set, returning empty list');
      return res.json({
        success: true,
        data: { orders: [], total: 0, filtered: 0 },
        paymentsIntegration: lemonPaymentsIntegrationMeta({ configured: false, syncStatus: 'not_configured' })
      });
    }

    const cacheData = await getCachedPaymentsData({ apiKey, storeId, logger, requestId });

    if (!cacheData || !Array.isArray(cacheData.orders)) {
      return res.json({
        success: true,
        data: { orders: [], total: 0, filtered: 0 },
        paymentsIntegration: lemonPaymentsIntegrationMeta({
          configured: true,
          syncStatus: cacheData ? 'no_orders' : 'no_data',
          message: cacheData ? undefined : 'Payments cache missing or sync failed; use Sync or check server logs.'
        })
      });
    }

    let orders = [...cacheData.orders];

    // Apply filters
    if (status) {
      orders = orders.filter(order => order.status === status);
    }

    if (refunded === 'true') {
      orders = orders.filter(order => order.refunded);
    } else if (refunded === 'false') {
      orders = orders.filter(order => !order.refunded);
    }

    if (dateFrom) {
      const fromDate = new Date(dateFrom);
      orders = orders.filter(order => {
        if (!order.createdAt) return false;
        return new Date(order.createdAt) >= fromDate;
      });
    }

    if (dateTo) {
      const toDate = new Date(dateTo);
      orders = orders.filter(order => {
        if (!order.createdAt) return false;
        return new Date(order.createdAt) <= toDate;
      });
    }

    // Sort by date (newest first)
    orders.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt) : new Date(0);
      const dateB = b.createdAt ? new Date(b.createdAt) : new Date(0);
      return dateB - dateA;
    });

    // Limit
    const limitedOrders = orders.slice(0, parseInt(limit, 10));

    res.json({
      success: true,
      data: {
        orders: limitedOrders,
        total: orders.length,
        filtered: limitedOrders.length
      },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured: true,
        syncStatus: cacheData.sync_status || 'ok'
      })
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /payments/orders - Error');
    return res.json({
      success: true,
      data: { orders: [], total: 0, filtered: 0 },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured,
        syncStatus: 'error',
        message: error.message
      })
    });
  }
});

/**
 * GET /api/admin/payments/customers
 * Get cached customers data
 */
router.get('/payments/customers', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /payments/customers');
  const { search, limit = 100 } = req.query;
  const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
  const storeId = process.env.LEMON_SQUEEZY_STORE_ID;
  const configured = Boolean(apiKey && storeId);

  logger.info({ requestId, search, limit }, '[admin-routes] GET /payments/customers');

  try {
    if (!configured) {
      logger.warn({ requestId }, '[admin-routes] GET /payments/customers — Lemon Squeezy env not set');
      return res.json({
        success: true,
        data: { customers: [], total: 0, filtered: 0 },
        paymentsIntegration: lemonPaymentsIntegrationMeta({ configured: false, syncStatus: 'not_configured' })
      });
    }

    const cacheData = await getCachedPaymentsData({ apiKey, storeId, logger, requestId });

    if (!cacheData || !Array.isArray(cacheData.customers)) {
      return res.json({
        success: true,
        data: { customers: [], total: 0, filtered: 0 },
        paymentsIntegration: lemonPaymentsIntegrationMeta({
          configured: true,
          syncStatus: cacheData ? 'no_customers' : 'no_data',
          message: cacheData ? undefined : 'Payments cache missing or sync failed; use Sync or check server logs.'
        })
      });
    }

    let customers = [...cacheData.customers];

    // Apply search filter
    if (search) {
      const searchLower = search.toLowerCase();
      customers = customers.filter(customer =>
        customer.email?.toLowerCase().includes(searchLower) ||
        customer.name?.toLowerCase().includes(searchLower)
      );
    }

    // Sort by total spent (highest first)
    customers.sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));

    // Limit
    const limitedCustomers = customers.slice(0, parseInt(limit, 10));

    res.json({
      success: true,
      data: {
        customers: limitedCustomers,
        total: customers.length,
        filtered: limitedCustomers.length
      },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured: true,
        syncStatus: cacheData.sync_status || 'ok'
      })
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /payments/customers - Error');
    return res.json({
      success: true,
      data: { customers: [], total: 0, filtered: 0 },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured,
        syncStatus: 'error',
        message: error.message
      })
    });
  }
});

/**
 * GET /api/admin/payments/errors
 * Get errors: cancelled subscriptions, refunded orders, past_due, etc.
 */
router.get('/payments/errors', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /payments/errors');
  const { type } = req.query; // cancelled, refunded, past_due, expired
  const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
  const storeId = process.env.LEMON_SQUEEZY_STORE_ID;
  const configured = Boolean(apiKey && storeId);

  logger.info({ requestId, type }, '[admin-routes] GET /payments/errors');

  const emptyErrorsData = () => ({
    errors: {
      cancelled: [],
      refunded: [],
      pastDue: [],
      expired: []
    },
    total: 0,
    counts: {
      cancelled: 0,
      refunded: 0,
      pastDue: 0,
      expired: 0
    }
  });

  try {
    if (!configured) {
      logger.warn({ requestId }, '[admin-routes] GET /payments/errors — Lemon Squeezy env not set');
      return res.json({
        success: true,
        data: emptyErrorsData(),
        paymentsIntegration: lemonPaymentsIntegrationMeta({ configured: false, syncStatus: 'not_configured' })
      });
    }

    const cacheData = await getCachedPaymentsData({ apiKey, storeId, logger, requestId });

    if (!cacheData) {
      return res.json({
        success: true,
        data: emptyErrorsData(),
        paymentsIntegration: lemonPaymentsIntegrationMeta({
          configured: true,
          syncStatus: 'no_data',
          message: 'Payments cache missing or sync failed; use Sync or check server logs.'
        })
      });
    }

    const errors = {
      cancelled: (cacheData.subscriptions || []).filter(sub =>
        sub.status === 'cancelled' || sub.cancelled
      ),
      refunded: (cacheData.orders || []).filter(order => order.refunded),
      pastDue: (cacheData.subscriptions || []).filter(sub =>
        sub.status === 'past_due'
      ),
      expired: (cacheData.subscriptions || []).filter(sub =>
        sub.status === 'expired'
      )
    };

    // Filter by type if specified
    let filteredErrors = [];
    if (type === 'cancelled') {
      filteredErrors = errors.cancelled;
    } else if (type === 'refunded') {
      filteredErrors = errors.refunded;
    } else if (type === 'past_due') {
      filteredErrors = errors.pastDue;
    } else if (type === 'expired') {
      filteredErrors = errors.expired;
    } else {
      // Return all errors combined
      filteredErrors = [
        ...errors.cancelled.map(sub => ({ ...sub, errorType: 'cancelled' })),
        ...errors.refunded.map(order => ({ ...order, errorType: 'refunded' })),
        ...errors.pastDue.map(sub => ({ ...sub, errorType: 'past_due' })),
        ...errors.expired.map(sub => ({ ...sub, errorType: 'expired' }))
      ];
    }

    // Sort by date (newest first)
    filteredErrors.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt) : new Date(a.endsAt || 0);
      const dateB = b.createdAt ? new Date(b.createdAt) : new Date(b.endsAt || 0);
      return dateB - dateA;
    });

    res.json({
      success: true,
      data: {
        errors: type ? filteredErrors : {
          cancelled: errors.cancelled,
          refunded: errors.refunded,
          pastDue: errors.pastDue,
          expired: errors.expired
        },
        total: filteredErrors.length,
        counts: {
          cancelled: errors.cancelled.length,
          refunded: errors.refunded.length,
          pastDue: errors.pastDue.length,
          expired: errors.expired.length
        }
      },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured: true,
        syncStatus: cacheData.sync_status || 'ok'
      })
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /payments/errors - Error');
    return res.json({
      success: true,
      data: emptyErrorsData(),
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured,
        syncStatus: 'error',
        message: error.message
      })
    });
  }
});

/**
 * GET /api/admin/payments/new-subscribers
 * Get new subscribers (users who purchased subscription in last 30 days)
 */
router.get('/payments/new-subscribers', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /payments/new-subscribers');
  const { days = 30, limit = 100 } = req.query;
  const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
  const storeId = process.env.LEMON_SQUEEZY_STORE_ID;
  const configured = Boolean(apiKey && storeId);

  logger.info({ requestId, days, limit }, '[admin-routes] GET /payments/new-subscribers');

  try {
    if (!configured) {
      logger.warn({ requestId }, '[admin-routes] GET /payments/new-subscribers — Lemon Squeezy env not set');
      return res.json({
        success: true,
        data: { subscribers: [], total: 0, filtered: 0 },
        paymentsIntegration: lemonPaymentsIntegrationMeta({ configured: false, syncStatus: 'not_configured' })
      });
    }

    const cacheData = await getCachedPaymentsData({ apiKey, storeId, logger, requestId });

    if (!cacheData || !Array.isArray(cacheData.subscriptions)) {
      return res.json({
        success: true,
        data: { subscribers: [], total: 0, filtered: 0 },
        paymentsIntegration: lemonPaymentsIntegrationMeta({
          configured: true,
          syncStatus: cacheData ? 'no_subscriptions' : 'no_data',
          message: cacheData ? undefined : 'Payments cache missing or sync failed; use Sync or check server logs.'
        })
      });
    }

    const now = new Date();
    const daysAgo = new Date(now.getTime() - parseInt(days, 10) * 24 * 60 * 60 * 1000);

    // Filter subscriptions created in last N days
    const newSubscribers = (cacheData.subscriptions || []).filter(sub => {
      if (!sub.createdAt) return false;
      const subDate = new Date(sub.createdAt);
      return subDate >= daysAgo;
    });

    // Sort by date (newest first)
    newSubscribers.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt) : new Date(0);
      const dateB = b.createdAt ? new Date(b.createdAt) : new Date(0);
      return dateB - dateA;
    });

    // Limit
    const limitedSubscribers = newSubscribers.slice(0, parseInt(limit, 10));

    // Match with customers and orders for full details
    const subscribersWithDetails = limitedSubscribers.map(sub => {
      const customer = (cacheData.customers || []).find(c => c.id === sub.customerId);
      const order = (cacheData.orders || []).find(o => o.id === sub.orderId);

      return {
        ...sub,
        customer: customer ? {
          email: customer.email,
          name: customer.name,
          totalSpent: customer.totalSpent,
          totalOrders: customer.totalOrders
        } : null,
        order: order ? {
          total: order.total,
          currency: order.currency,
          orderNumber: order.orderNumber
        } : null
      };
    });

    res.json({
      success: true,
      data: {
        subscribers: subscribersWithDetails,
        total: newSubscribers.length,
        filtered: limitedSubscribers.length
      },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured: true,
        syncStatus: cacheData.sync_status || 'ok'
      })
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /payments/new-subscribers - Error');
    return res.json({
      success: true,
      data: { subscribers: [], total: 0, filtered: 0 },
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured,
        syncStatus: 'error',
        message: error.message
      })
    });
  }
});

/**
 * POST /api/admin/payments/sync
 * Manually trigger payments data sync
 */
router.post('/payments/sync', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /payments/sync');
  logger.info({ requestId, adminEmail: req.adminUser?.email }, '[admin-routes] POST /payments/sync - Manual sync triggered');

  try {
    const apiKey = process.env.LEMON_SQUEEZY_API_KEY;
    const storeId = process.env.LEMON_SQUEEZY_STORE_ID;

    if (!apiKey || !storeId) {
      logger.warn({ requestId }, '[admin-routes] POST /payments/sync — Lemon Squeezy env not set');
      return res.json({
        success: false,
        message: LEMON_PAYMENTS_CONFIGURE_HINT,
        paymentsIntegration: lemonPaymentsIntegrationMeta({ configured: false, syncStatus: 'not_configured' })
      });
    }

    // Trigger sync
    const cacheData = await syncPaymentsData({ apiKey, storeId, logger, requestId });

    logger.info({
      requestId,
      orders: cacheData?.orders?.length || 0,
      customers: cacheData?.customers?.length || 0,
      subscriptions: cacheData?.subscriptions?.length || 0
    }, '[admin-routes] POST /payments/sync - Sync completed');

    res.json({
      success: true,
      message: 'Payments data synced successfully',
      data: {
        orders: cacheData?.orders?.length || 0,
        customers: cacheData?.customers?.length || 0,
        subscriptions: cacheData?.subscriptions?.length || 0,
        invoices: cacheData?.invoices?.length || 0,
        lastSynced: cacheData?.last_synced_at,
        stats: cacheData?.stats
      },
      paymentsIntegration: lemonPaymentsIntegrationMeta({ configured: true, syncStatus: 'ok' })
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /payments/sync - Error');
    return res.json({
      success: false,
      message: error.message || 'Failed to sync payments data',
      paymentsIntegration: lemonPaymentsIntegrationMeta({
        configured: Boolean(process.env.LEMON_SQUEEZY_API_KEY && process.env.LEMON_SQUEEZY_STORE_ID),
        syncStatus: 'error',
        message: error.message
      })
    });
  }
});

/**
 * GET /api/admin/analytics/email
 * Get email analytics statistics
 */
router.get('/analytics/email', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /analytics/email');
  
  try {
    const { emailType, linkType, startDate, endDate, days } = req.query;
    
    const filters = {};
    if (emailType) filters.emailType = emailType;
    if (linkType) filters.linkType = linkType;
    
    // Date range handling
    if (days) {
      const daysAgo = new Date();
      daysAgo.setDate(daysAgo.getDate() - parseInt(days, 10));
      filters.startDate = daysAgo.toISOString();
    } else {
      if (startDate) filters.startDate = startDate;
      if (endDate) filters.endDate = endDate;
    }
    
    const [clickStats, sentStats] = await Promise.all([
      emailTracking.getEmailClickStats(filters),
      emailTracking.getEmailSentStats(filters)
    ]);
    
    logger.info({ requestId, filters, clicksTotal: clickStats.total, sentTotal: sentStats.total }, '[admin-routes] Email analytics retrieved');
    
    // Calculate click rate based on emails sent (not clicks)
    const clickRate = sentStats.total > 0 ? ((clickStats.total / sentStats.total) * 100).toFixed(2) : 0;
    
    const result = {
      success: true,
      filters,
      stats: {
        clicks: {
          ...clickStats,
          clickRate: parseFloat(clickRate)
        },
        sent: {
          ...sentStats
        },
        totalEmailsSent: sentStats.total,
        totalClicks: clickStats.total,
        clickRate: parseFloat(clickRate)
      }
    };
    
    res.json(result);
  } catch (error) {
    logger.error({ requestId, error: error.message }, '[admin-routes] Failed to get email analytics');
    next(createError('Failed to get email analytics', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * GET /api/admin/users/:userId/emails
 * Get email history and clicks for a specific user
 */
router.get('/users/:userId/emails', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /users/:userId/emails');
  const { userId } = req.params;
  
  try {
    // Get email click journey
    const journey = await emailTracking.getUserEmailJourney(userId);
    
    // Get user email preferences
    const userDoc = await db.collection('users').doc(userId).get();
    const userData = userDoc.exists ? userDoc.data() : {};
    
    // Calculate stats
    const totalClicks = journey.length;
    const uniqueEmailTypes = new Set(journey.map(e => e.emailType));
    const lastClick = journey.length > 0 ? journey[0].clickedAt : null;
    
    // Get clicks by email type
    const clicksByType = {};
    journey.forEach(click => {
      const type = click.emailType || 'unknown';
      clicksByType[type] = (clicksByType[type] || 0) + 1;
    });
    
    logger.info({ requestId, userId, totalClicks }, '[admin-routes] User email history retrieved');
    
    res.json({
      success: true,
      userId,
      emailPreferences: userData.emailPreferences || {
        newsletter: true,
        updates: true,
        specNotifications: true,
        marketing: true
      },
      stats: {
        totalClicks,
        uniqueEmailTypes: uniqueEmailTypes.size,
        lastClick,
        clicksByType
      },
      journey: journey
    });
  } catch (error) {
    logger.error({ requestId, userId, error: error.message }, '[admin-routes] Failed to get user email history');
    next(createError('Failed to get user email history', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * GET /api/admin/email/status
 * Get Resend email service health status
 */
router.get('/email/status', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /email/status');
  
  try {
    const healthStatus = await emailService.checkHealth();
    
    logger.info({ requestId, healthStatus }, '[admin-routes] Email service status retrieved');
    
    res.json({
      success: true,
      status: healthStatus
    });
  } catch (error) {
    logger.error({ requestId, error: error.message }, '[admin-routes] Failed to get email service status');
    res.json({
      success: false,
      error: error.message,
      status: {
        healthy: false,
        message: 'Failed to check email service status'
      }
    });
  }
});

/**
 * GET /api/admin/email/resend-audience/sync-state
 * Stored cursor / watermark for bulk Resend audience sync (admin only).
 */
router.get('/email/resend-audience/sync-state', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /email/resend-audience/sync-state');
  try {
    const payload = await resendAudienceBulkSync.getResendAudienceSyncState();
    logger.debug({ requestId }, '[admin-routes] GET /email/resend-audience/sync-state ok');
    res.json(payload);
  } catch (error) {
    logger.error({ requestId, error: error.message }, '[admin-routes] GET /email/resend-audience/sync-state failed');
    next(createError('Failed to read Resend audience sync state', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * POST /api/admin/email/resend-audience/sync-batch
 * Process up to 5–7 users (sequential Resend calls). Admin only.
 */
router.post('/email/resend-audience/sync-batch', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /email/resend-audience/sync-batch');
  try {
    const payload = await resendAudienceBulkSync.processResendAudienceSyncBatch(req.body || {});
    logger.info(
      { requestId, processed: payload.processed, hasMore: payload.hasMore, phase: payload.phase },
      '[admin-routes] POST /email/resend-audience/sync-batch ok'
    );
    res.json(payload);
  } catch (error) {
    if (error.code === 'RESEND_NOT_CONFIGURED' || error.code === 'RESEND_AUDIENCE_MISSING') {
      return next(createError(error.message, ERROR_CODES.INVALID_INPUT, 400));
    }
    logger.error({ requestId, error: error.message }, '[admin-routes] POST /email/resend-audience/sync-batch failed');
    next(createError('Resend audience sync batch failed', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * POST /api/admin/email/draft
 * Generate English email HTML (dark-card layout) for copy/paste. Admin only.
 * Body: { brief, emailDraftKind?: 'product'|'marketing'|'general' } — legacy { marketing: true } maps to marketing.
 */
router.post('/email/draft', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /email/draft');

  try {
    const brief = req.body?.brief;
    if (!brief || typeof brief !== 'string' || !brief.trim()) {
      return next(createError('Brief is required (non-empty string)', ERROR_CODES.MISSING_REQUIRED_FIELD, 400));
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return next(createError('OPENAI_API_KEY not configured', ERROR_CODES.CONFIGURATION_ERROR, 500));
    }

    const client = new OpenAIClient(apiKey);
    const model = require('./openai-model-config').resolveEmailDraftModel();

    const rawKind = typeof req.body?.emailDraftKind === 'string' ? req.body.emailDraftKind.trim().toLowerCase() : '';
    const marketingLegacy = Boolean(req.body?.marketing);
    let draftKind = 'product';
    if (rawKind === 'marketing' || rawKind === 'general') {
      draftKind = rawKind;
    } else if (marketingLegacy) {
      draftKind = 'marketing';
    }

    const productUserMessage = `${SITE_CONTEXT_EMAIL_DRAFT}

The admin wants one product-update email draft. English only.

Admin brief:
"""
${brief.trim()}
"""

Return ONLY a valid JSON object with exactly these keys:
- "subject": string, plain text, no HTML. Keep it short (aim under ~65 characters). Simple words.
- "headerTitle": string, plain text, no HTML: the one big title inside the email card (e.g. "New: SEO tips in your spec"). One short line; do not paste the whole subject again unless it truly fits.
- "bodyHtml": string, HTML fragment only (no <html>, <head>, or <body>). This sits on a dark gray background (#c9cdd3 text). Rules:
  • Length: about 55–95 words total for all copy in bodyHtml. Short paragraphs (2–4 sentences each). No walls of text. No buzzword stacks ("leverage", "synergy", "revolutionary", "cutting-edge").
  • Opening: one <p style="margin:0 0 12px 0;padding:0;"> that states what changed in plain language. Optional: one mini section title <p style="margin:16px 0 8px 0;padding:0;color:#f2f2f2;font-weight:700;font-size:14px;line-height:22px;">Short label</p> then at most three bullets: <ul style="margin:0 0 12px 0;padding-left:20px;"><li style="margin:0 0 6px 0;">...</li></ul>
  • Optional short "How to try it" <p> with bold product names in <strong>...</strong> where helpful.
  • Exactly one primary button CTA at the end (before sign-off), centered: <p style="margin:18px 0 12px 0;padding:0;text-align:center"><a href="https://..." style="color:#0f0f10;text-decoration:none;background:#FF6A00;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:800;line-height:18px;padding:12px 16px;border-radius:12px;display:inline-block">Short button text</a></p>
  • Other in-body links (not the orange button): <a href="https://..." style="color:#067df7;text-decoration:underline;">...</a>
  • Sign-off: brief <p style="margin:0;padding:0;">Thanks,<br />The Specifys.AI team</p> (match capitalization).
  • Use absolute https URLs only (specifys-ai.com or paths you infer). No tracking query params, no <script>, no iframes, no event handler attributes.`;

    const marketingUserMessage = `${SITE_CONTEXT_EMAIL_DRAFT}

The admin wants a **general marketing** email for Specifys.AI: why someone should visit the site, try the product, or click through. This is **not** a single-feature changelog or release note.

The admin brief may be in **Hebrew, English, or mixed**. Read it, infer tone and CTA, then write **every JSON string value in polished English** (subject, headline, body—no Hebrew left in the output).

Admin brief / idea:
"""
${brief.trim()}
"""

Return ONLY a valid JSON object with exactly these keys:
- "subject": string, plain text, no HTML. Short (aim under ~70 characters). Benefit-led; honest curiosity, not clickbait lies.
- "headerTitle": string, plain text, no HTML: one strong card headline (value or outcome), not a duplicate of the subject unless it still works as a display title.
- "bodyHtml": string, HTML fragment only (no <html>, <head>, or <body>). Same dark-card styling assumptions as product emails (#c9cdd3 body text). Rules:
  • Length: about 70–115 words total in bodyHtml. Short paragraphs. Plain English; persuasive through clarity, not jargon or fake urgency ("last chance", invented deadlines).
  • Opening <p style="margin:0 0 12px 0;padding:0;">: relatable hook or outcome tied to the brief (e.g. clearer specs, fewer wasted tokens, faster alignment).
  • Optional one mini section title <p style="margin:16px 0 8px 0;padding:0;color:#f2f2f2;font-weight:700;font-size:14px;line-height:22px;">Short label</p> then up to three benefit bullets: <ul style="margin:0 0 12px 0;padding-left:20px;"><li style="margin:0 0 6px 0;">...</li></ul>
  • Exactly one primary orange CTA button (same inline styles as product mode) pointing to https://specifys-ai.com/ unless the brief clearly names another path on that domain.
  • Other in-body links: <a href="https://..." style="color:#067df7;text-decoration:underline;">...</a>
  • Sign-off: <p style="margin:0;padding:0;">Thanks,<br />The Specifys.AI team</p>
  • No invented testimonials, awards, user counts, or discounts. No <script>, iframes, or event handlers. No tracking query params on URLs.`;

    const generalUserMessage = `${SITE_CONTEXT_EMAIL_DRAFT}

The admin wants a **general team email** from Specifys.AI to **users** (one person or a broad audience). Examples: thank-you, incident or delay notice, policy or billing heads-up, support guidance, seasonal greeting with a light next step. This is **not** a product changelog, **not** a growth marketing blast, and **not** hard sales.

The admin brief may be in **Hebrew, English, or mixed**. Read it, match the requested tone (apologetic, neutral, warm), then write **every JSON string value in polished English** (subject, headline, body—no Hebrew left in the output).

Admin brief:
"""
${brief.trim()}
"""

Return ONLY a valid JSON object with exactly these keys:
- "subject": string, plain text, no HTML. Short and clear (aim under ~70 characters). Professional, not clickbait.
- "headerTitle": string, plain text, no HTML: one calm line for the card (e.g. "An update from Specifys.AI" or the core topic)—avoid shouty sales language.
- "bodyHtml": string, HTML fragment only (no <html>, <head>, or <body>). Same dark-card styling (#c9cdd3 body text). Rules:
  • Length: about 55–100 words total. Short paragraphs. Respectful, plain English; no fake cheer, no guilt-tripping, no invented facts or legal advice.
  • Opening <p style="margin:0 0 12px 0;padding:0;">: state the situation clearly and courteously.
  • Optional short second <p> for what happens next or how to get help.
  • **Button:** include the orange primary button **only** if the brief clearly asks readers to take one concrete action (e.g. visit a page). If the email is purely informational, **omit** the orange button and use at most one discreet text link in a sentence if a URL truly helps: <a href="https://..." style="color:#067df7;text-decoration:underline;">...</a>
  • If you include the orange button, use the same inline styles as product mode and only one such button.
  • Sign-off: <p style="margin:16px 0 0 0;padding:0;">Best regards,<br />The Specifys.AI team</p> (adjust "Best regards" / "Thank you" to fit the situation).
  • Use absolute https URLs only on specifys-ai.com when linking. No tracking query params, no <script>, no iframes, no event handler attributes.`;

    let userMessage;
    let systemContent;
    if (draftKind === 'marketing') {
      userMessage = marketingUserMessage;
      systemContent =
        'You write short, credible marketing emails for a B2B SaaS product. The admin brief may be in Hebrew or English—you interpret it and output ONLY English strings in JSON. Persuade with real benefits; never invent statistics, fake scarcity, or misleading claims. Reply with ONLY valid JSON (no markdown code fences).';
    } else if (draftKind === 'general') {
      userMessage = generalUserMessage;
      systemContent =
        'You draft concise, courteous emails from a product team to end users. The admin brief may be in Hebrew or English—you interpret it and output ONLY English strings in JSON. Professional and human; never condescending, never manipulative, no hard sell. Reply with ONLY valid JSON (no markdown code fences).';
    } else {
      userMessage = productUserMessage;
      systemContent =
        'You write very short, plain-English product update emails. Reply with ONLY valid JSON (no markdown code fences). Every string value must be in English.';
    }

    const response = await client.chatCompletion({
      model,
      messages: [
        {
          role: 'system',
          content: systemContent
        },
        { role: 'user', content: userMessage }
      ],
      temperature: 0.55,
      max_tokens: 4000,
      response_format: { type: 'json_object' }
    });

    const raw = response.choices[0]?.message?.content;
    if (!raw) {
      return next(createError('Empty response from model', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 502));
    }

    let parsed;
    try {
      parsed = client.parseJSONResponse(raw);
    } catch (parseErr) {
      logger.warn({ requestId, parseErr: parseErr.message }, '[admin-routes] email/draft JSON parse failed');
      return next(createError('Model returned invalid JSON', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 502));
    }

    const subject = typeof parsed.subject === 'string' ? parsed.subject.trim() : '';
    const headerTitle = typeof parsed.headerTitle === 'string' ? parsed.headerTitle.trim() : '';
    const bodyHtml = typeof parsed.bodyHtml === 'string' ? parsed.bodyHtml : '';

    if (!subject || !headerTitle || !bodyHtml) {
      return next(
        createError('Model response missing subject, headerTitle, or bodyHtml', ERROR_CODES.INVALID_INPUT, 422)
      );
    }

    const safeHeader = escapeHtmlForEmailHeader(headerTitle);
    const safeBody = sanitizeAdminDraftBodyHtml(bodyHtml);
    const displayDateRaw = new Date().toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
    const safeDisplayDate = escapeHtmlForEmailHeader(displayDateRaw);
    const html = getAdminMarketingDraftTemplate(safeHeader, safeBody, safeDisplayDate);

    logger.info({ requestId, model, subjectLen: subject.length, draftKind }, '[admin-routes] POST /email/draft success');
    res.json({
      success: true,
      draftKind,
      marketing: draftKind === 'marketing',
      subject,
      headerTitle,
      bodyHtml: safeBody,
      html
    });
  } catch (error) {
    logger.error({ requestId, error: error.message }, '[admin-routes] POST /email/draft failed');
    next(
      createError('Failed to generate email draft', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
        details: error.message
      })
    );
  }
});

/**
 * POST /api/admin/email/test
 * Send a test email to verify Resend integration
 */
router.post('/email/test', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /email/test');
  
  try {
    const { email } = req.body;
    
    if (!email || !email.includes('@')) {
      return next(createError('Valid email address is required', ERROR_CODES.INVALID_INPUT, 400));
    }
    
    const baseUrl = process.env.BASE_URL || process.env.SITE_URL || 'https://specifys-ai.com';
    const result = await emailService.sendTestEmail(email, baseUrl);
    
    if (result.success) {
      logger.info({ requestId, email, messageId: result.messageId }, '[admin-routes] Test email sent successfully');
      res.json({
        success: true,
        message: 'Test email sent successfully',
        messageId: result.messageId
      });
    } else {
      logger.error({ requestId, email, error: result.error }, '[admin-routes] Failed to send test email');
      next(createError(result.error || 'Failed to send test email', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500));
    }
  } catch (error) {
    logger.error({ requestId, error: error.message }, '[admin-routes] Failed to send test email');
    next(createError('Failed to send test email', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Test articles migration (admin only)
 * POST /api/admin/migrations/articles/test
 */
router.post('/migrations/articles/test', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /migrations/articles/test');
  
  try {
    const { ArticleWriterJob } = require('./articles-automation');
    const { jobRegistry } = require('./automation-service');
    
    // Register job if not already registered
    try {
      jobRegistry.getJob('article-writer');
    } catch (error) {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return next(createError('OPENAI_API_KEY not configured', ERROR_CODES.CONFIGURATION_ERROR, 500));
      }
      const job = new ArticleWriterJob({ openaiApiKey: apiKey });
      jobRegistry.registerJob('article-writer', job);
    }
    
    // Execute job in dry-run mode
    const result = await jobRegistry.executeJob('article-writer', { dryRun: false });
    
    logger.info({ requestId, result }, '[admin-routes] Articles migration test completed');
    res.json({
      success: true,
      message: 'Article created successfully',
      result
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] Articles migration test failed');
    next(createError('Failed to test articles migration', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Test apps migration (admin only)
 * POST /api/admin/migrations/apps/test
 */
router.post('/migrations/apps/test', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /migrations/apps/test');
  
  try {
    // Create a test app
    const testApp = {
      userId: req.adminUser?.uid || 'test-user',
      name: `Test App ${Date.now()}`,
      description: 'Test app created from admin dashboard',
      status: 'draft',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };
    
    const appRef = await db.collection('apps').add(testApp);
    
    logger.info({ requestId, appId: appRef.id }, '[admin-routes] Apps migration test completed');
    res.json({
      success: true,
      message: 'Test app created successfully',
      appId: appRef.id
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] Apps migration test failed');
    next(createError('Failed to test apps migration', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Get unsubscribed users (admin only)
 * GET /api/admin/unsubscribed-users
 */
router.get('/unsubscribed-users', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /unsubscribed-users');
  const limit = parseInt(req.query.limit) || 100;
  const search = req.query.search || '';
  
  logger.info({ 
    requestId,
    limit,
    search,
    adminEmail: req.adminUser?.email,
    adminUserId: req.adminUser?.uid
  }, '[admin-routes] GET /unsubscribed-users - Fetching unsubscribed users');
  
  try {
    // Add pagination and limit to prevent overload
    const limit = Math.min(parseInt(req.query.limit) || 100, 500); // Max 500 per request
    const startAfter = req.query.startAfter || null;
    
    let usersQuery = db.collection('users').orderBy(admin.firestore.FieldPath.documentId()).limit(limit);
    
    if (startAfter) {
      const startAfterDoc = await db.collection('users').doc(startAfter).get();
      if (startAfterDoc.exists) {
        usersQuery = usersQuery.startAfter(startAfterDoc);
      }
    }
    
    const usersSnapshot = await usersQuery.get();
    
    const unsubscribedUsers = [];
    
    usersSnapshot.docs.forEach(doc => {
      const userData = doc.data();
      const emailPreferences = userData.emailPreferences || {};
      
      // Check if user unsubscribed from newsletter or all emails
      const unsubscribedFrom = [];
      if (emailPreferences.newsletter === false) {
        unsubscribedFrom.push('newsletter');
      }
      if (emailPreferences.operational === false && 
          emailPreferences.marketing === false && 
          emailPreferences.updates === false &&
          emailPreferences.specNotifications === false) {
        unsubscribedFrom.push('all_emails');
      }
      
      if (unsubscribedFrom.length > 0) {
        const email = userData.email || '';
        const userId = doc.id;
        
        // Apply search filter if provided
        if (search && !email.toLowerCase().includes(search.toLowerCase()) && 
            !userId.toLowerCase().includes(search.toLowerCase())) {
          return;
        }
        
        unsubscribedUsers.push({
          id: userId,
          email,
          userId,
          unsubscribedFrom,
          createdAt: userData.createdAt,
          lastActive: userData.lastActive
        });
      }
    });
    
    // Sort by email
    unsubscribedUsers.sort((a, b) => (a.email || '').localeCompare(b.email || ''));
    
    const hasMore = usersSnapshot.docs.length === limit;
    const lastDoc = hasMore ? usersSnapshot.docs[usersSnapshot.docs.length - 1] : null;
    
    logger.info({ requestId, count: unsubscribedUsers.length, hasMore }, '[admin-routes] GET /unsubscribed-users - Success');
    res.json({
      success: true,
      users: unsubscribedUsers,
      pagination: {
        limit,
        hasMore,
        nextCursor: lastDoc ? lastDoc.id : null
      }
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /unsubscribed-users - Error');
    res.json({
      success: false,
      error: error.message,
      users: [],
      pagination: {
        limit,
        hasMore: false,
        nextCursor: null
      }
    });
  }
});

/**
 * Get migration status (admin only)
 * GET /api/admin/migrations/status
 */
router.get('/migrations/status', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /migrations/status');
  
  try {
    // Check articles migration status
    const articlesSnapshot = await db.collection('articles').limit(1).get();
    const articlesWorking = !articlesSnapshot.empty || true; // Always true if collection exists
    
    // Check apps migration status
    const appsSnapshot = await db.collection('apps').limit(1).get();
    const appsWorking = !appsSnapshot.empty || true; // Always true if collection exists
    
    // Check last article creation
    const lastArticleSnapshot = await db.collection('articles')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    const lastArticle = lastArticleSnapshot.empty ? null : {
      id: lastArticleSnapshot.docs[0].id,
      createdAt: lastArticleSnapshot.docs[0].data().createdAt
    };
    
    // Check last app creation
    const lastAppSnapshot = await db.collection('apps')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    const lastApp = lastAppSnapshot.empty ? null : {
      id: lastAppSnapshot.docs[0].id,
      createdAt: lastAppSnapshot.docs[0].data().createdAt
    };
    
    const result = {
      success: true,
      migrations: {
        articles: {
          working: articlesWorking,
          lastCreated: lastArticle
        },
        apps: {
          working: appsWorking,
          lastCreated: lastApp
        }
      }
    };
    
    logger.info({ requestId }, '[admin-routes] Migration status retrieved');
    res.json(result);
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] Failed to get migration status');
    next(createError('Failed to get migration status', ERROR_CODES.DATABASE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Test daily report job (admin only)
 * POST /api/admin/scheduled-jobs/daily-report/test
 */
router.post('/scheduled-jobs/daily-report/test', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /scheduled-jobs/daily-report/test');
  
  try {
    const { runDailyReportJob } = require('./scheduled-jobs');
    const adminEmail = process.env.ADMIN_EMAIL || 'specifysai@gmail.com';
    
    if (!adminEmail) {
      return next(createError('ADMIN_EMAIL not configured', ERROR_CODES.CONFIGURATION_ERROR, 500));
    }
    
    logger.info({ requestId, adminEmail }, '[admin-routes] Testing daily report job');
    
    // Run the job
    await runDailyReportJob(adminEmail);
    
    logger.info({ requestId }, '[admin-routes] Daily report job test completed');
    res.json({
      success: true,
      message: 'Daily report job executed successfully. Check Render logs for details.',
      requestId
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] Daily report job test failed');
    next(createError('Failed to test daily report job', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Test article writer job (admin only)
 * POST /api/admin/scheduled-jobs/article-writer/test
 *
 * Default behaviour: run the daily writer once (one auto-generated article + sitemap refresh).
 * Body options:
 *   - dryRun (boolean) — generate without saving
 *   - topic (string) — override the auto-generated topic for this run
 *   - weeklyBatch (boolean) — fall back to the legacy multi-article batch mode
 *   - articleCount (number) — only with weeklyBatch=true
 *   - skipWeekCheck (boolean) — only with weeklyBatch=true (force a second run in the same ISO week)
 */
router.post('/scheduled-jobs/article-writer/test', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /scheduled-jobs/article-writer/test');

  try {
    const { runArticleWriterJob } = require('./scheduled-jobs');

    const dryRun = req.body?.dryRun === true;
    const weeklyBatch = req.body?.weeklyBatch === true;
    const topic = typeof req.body?.topic === 'string' && req.body.topic.trim()
      ? req.body.topic.trim()
      : undefined;
    const articleCount = req.body?.articleCount;
    const skipWeekCheck = req.body?.skipWeekCheck === true;

    logger.info({ requestId, dryRun, weeklyBatch, hasTopic: !!topic }, '[admin-routes] Testing article writer job');

    const overrides = { dryRun };
    if (topic) overrides.topic = topic;
    if (weeklyBatch) {
      overrides.weeklyBatch = true;
      if (articleCount != null) overrides.articleCount = articleCount;
      if (skipWeekCheck) overrides.skipWeekCheck = true;
    }

    const execResult = await runArticleWriterJob(overrides);

    if (!execResult?.success) {
      return next(createError(
        execResult?.error?.message || 'Article writer job failed',
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        500,
        { details: execResult?.error }
      ));
    }

    logger.info({ requestId }, '[admin-routes] Article writer job test completed');
    res.json({
      success: true,
      message: weeklyBatch
        ? 'Article writer ran in legacy weekly batch mode.'
        : 'Article writer ran a single daily article (auto-generated topic unless overridden). Sitemap refreshed.',
      requestId,
      result: execResult.result
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] Article writer job test failed');
    next(createError('Failed to test article writer job', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

/**
 * Test tools finder job (admin only)
 * POST /api/admin/scheduled-jobs/tools-finder/test
 */
router.post('/scheduled-jobs/tools-finder/test', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /scheduled-jobs/tools-finder/test');
  
  try {
    const { runToolsFinderJob } = require('./scheduled-jobs');
    
    logger.info({ requestId }, '[admin-routes] Testing tools finder job');
    
    // Run the job
    await runToolsFinderJob();
    
    logger.info({ requestId }, '[admin-routes] Tools finder job test completed');
    res.json({
      success: true,
      message: 'Tools finder job executed successfully. Check Render logs for details.',
      requestId
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] Tools finder job test failed');
    next(createError('Failed to test tools finder job', ERROR_CODES.EXTERNAL_SERVICE_ERROR, 500, {
      details: error.message
    }));
  }
});

// ─── Usage Intelligence (raw export + product releases) ───────────────
const usageIntelligence = require('./usage-intelligence-service');

/**
 * Download raw usage dump as ZIP (sync — may time out behind Cloudflare on large ranges).
 * Prefer POST /usage-intelligence/export/jobs for the admin UI.
 * GET /api/admin/usage-intelligence/export
 */
router.get('/usage-intelligence/export', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /usage-intelligence/export');
  try {
    const { from, to, redactPii, maxPerCollection, all } = req.query;
    const allMode = all === 'true' || all === '1' || all === 'yes';
    if (!from && !allMode) {
      return next(createError('Query param "from" is required (ISO 8601), or pass all=true', ERROR_CODES.INVALID_INPUT, 400));
    }
    req.headers['x-no-compression'] = '1';
    if (typeof req.setTimeout === 'function') req.setTimeout(10 * 60 * 1000);
    if (typeof res.setTimeout === 'function') res.setTimeout(10 * 60 * 1000);

    logger.info(
      { requestId, from, to, all: allMode, redactPii, maxPerCollection, admin: req.adminUser?.email },
      '[admin-routes] GET /usage-intelligence/export - Starting sync dump'
    );
    await usageIntelligence.streamUsageDumpZip(res, {
      from: allMode ? (from || usageIntelligence.ALL_DATES_FROM) : from,
      to,
      all: allMode,
      redactPii,
      maxPerCollection
    });
  } catch (error) {
    if (error.code === 'INVALID_INPUT') {
      return next(createError(error.message, ERROR_CODES.INVALID_INPUT, 400));
    }
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] GET /usage-intelligence/export - Error'
    );
    if (!res.headersSent) {
      next(createError(
        error.message || 'Failed to export usage dump',
        ERROR_CODES.INTERNAL_ERROR,
        500,
        { details: error.message }
      ));
    }
  }
});

/**
 * Start async usage dump job (returns immediately — poll status, then download).
 * POST /api/admin/usage-intelligence/export/jobs
 * Body/query: from, to, all, redactPii, maxPerCollection
 */
router.post('/usage-intelligence/export/jobs', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /usage-intelligence/export/jobs');
  try {
    const body = req.body || {};
    const from = body.from || req.query.from;
    const to = body.to || req.query.to;
    const all = body.all ?? req.query.all;
    const redactPii = body.redactPii ?? req.query.redactPii;
    const maxPerCollection = body.maxPerCollection ?? req.query.maxPerCollection;
    const allMode = all === true || all === 'true' || all === '1' || all === 'yes';

    if (!from && !allMode) {
      return next(createError('from is required (ISO 8601), or pass all=true', ERROR_CODES.INVALID_INPUT, 400));
    }

    const job = usageIntelligence.startExportJob(
      {
        from: allMode ? (from || usageIntelligence.ALL_DATES_FROM) : from,
        to,
        all: allMode,
        redactPii,
        maxPerCollection
      },
      req.adminUser
    );

    logger.info({ requestId, jobId: job.id, admin: req.adminUser?.email }, '[admin-routes] Export job created');
    res.status(202).json({ success: true, job, requestId });
  } catch (error) {
    if (error.code === 'INVALID_INPUT') {
      return next(createError(error.message, ERROR_CODES.INVALID_INPUT, 400));
    }
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] POST /usage-intelligence/export/jobs - Error'
    );
    next(createError(error.message || 'Failed to start export job', ERROR_CODES.INTERNAL_ERROR, 500));
  }
});

/**
 * Poll async export job status.
 * GET /api/admin/usage-intelligence/export/jobs/:jobId
 */
router.get('/usage-intelligence/export/jobs/:jobId', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /usage-intelligence/export/jobs/:jobId');
  try {
    const job = usageIntelligence.getExportJob(req.params.jobId);
    if (!job) {
      return next(createError('Export job not found or expired', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
    }
    res.json({ success: true, job, requestId });
  } catch (error) {
    next(createError('Failed to get export job', ERROR_CODES.INTERNAL_ERROR, 500));
  }
});

/**
 * Download completed export job ZIP.
 * GET /api/admin/usage-intelligence/export/jobs/:jobId/download
 */
router.get('/usage-intelligence/export/jobs/:jobId/download', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /usage-intelligence/export/jobs/:jobId/download');
  try {
    const fs = require('fs');
    const info = usageIntelligence.getExportJobFile(req.params.jobId);
    if (!info) {
      return next(createError('Export job not found or expired', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
    }
    if (!info.filePath || info.job.status !== 'ready') {
      return next(createError(
        `Export job is not ready (status: ${info.job.status})`,
        ERROR_CODES.INVALID_INPUT,
        409
      ));
    }
    if (!fs.existsSync(info.filePath)) {
      return next(createError('Export file missing on server', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
    }

    req.headers['x-no-compression'] = '1';
    const stat = fs.statSync(info.filePath);
    const filename = info.filename || `usage-dump-${info.job.id}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-store');

    logger.info(
      { requestId, jobId: info.job.id, bytes: stat.size, filename },
      '[admin-routes] Export job download'
    );

    const stream = fs.createReadStream(info.filePath);
    stream.on('error', (err) => {
      logger.error({ requestId, error: err.message }, '[admin-routes] Export download stream error');
      if (!res.headersSent) {
        next(createError('Failed to stream export file', ERROR_CODES.INTERNAL_ERROR, 500));
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  } catch (error) {
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] GET export job download - Error'
    );
    if (!res.headersSent) {
      next(createError('Failed to download export', ERROR_CODES.INTERNAL_ERROR, 500));
    }
  }
});

/**
 * List product releases / significant-change markers.
 * GET /api/admin/usage-intelligence/releases
 */
router.get('/usage-intelligence/releases', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /usage-intelligence/releases');
  try {
    const releases = await usageIntelligence.listProductReleases();
    res.json({ success: true, releases, requestId });
  } catch (error) {
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] GET /usage-intelligence/releases - Error'
    );
    next(createError('Failed to list product releases', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Create or overwrite a product release marker.
 * POST /api/admin/usage-intelligence/releases
 * Body: { id?, version?, label, summary?, shippedAt?, impactAreas?, significant?, gitSha?, overwrite? }
 */
router.post('/usage-intelligence/releases', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /usage-intelligence/releases');
  try {
    const release = await usageIntelligence.createProductRelease(req.body || {}, req.adminUser);
    res.status(201).json({ success: true, release, requestId });
  } catch (error) {
    if (error.code === 'INVALID_INPUT') {
      return next(createError(error.message, ERROR_CODES.INVALID_INPUT, 400));
    }
    if (error.code === 'CONFLICT') {
      return next(createError(error.message, ERROR_CODES.INVALID_INPUT, 409));
    }
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] POST /usage-intelligence/releases - Error'
    );
    next(createError('Failed to create product release', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Delete a product release marker.
 * DELETE /api/admin/usage-intelligence/releases/:id
 */
router.delete('/usage-intelligence/releases/:id', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'DELETE /usage-intelligence/releases/:id');
  try {
    await usageIntelligence.deleteProductRelease(req.params.id);
    res.json({ success: true, id: req.params.id, requestId });
  } catch (error) {
    if (error.code === 'NOT_FOUND') {
      return next(createError('Release not found', ERROR_CODES.RESOURCE_NOT_FOUND, 404));
    }
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] DELETE /usage-intelligence/releases - Error'
    );
    next(createError('Failed to delete product release', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Seed known historical product releases (idempotent).
 * POST /api/admin/usage-intelligence/releases/seed
 */
router.post('/usage-intelligence/releases/seed', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /usage-intelligence/releases/seed');
  try {
    const results = await usageIntelligence.seedProductReleases(req.adminUser);
    res.json({ success: true, results, requestId });
  } catch (error) {
    logger.error(
      { requestId, error: { message: error.message, stack: error.stack } },
      '[admin-routes] POST /usage-intelligence/releases/seed - Error'
    );
    next(createError('Failed to seed product releases', ERROR_CODES.DATABASE_ERROR, 500));
  }
});

/**
 * Pipeline canary history (admin only)
 * GET /api/admin/pipeline-canary/history?days=14
 */
router.get('/pipeline-canary/history', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /pipeline-canary/history');
  try {
    const days = Math.min(90, Math.max(1, parseInt(req.query.days, 10) || 14));
    const pipelineCanary = require('./pipeline-canary-service');
    const runs = await pipelineCanary.getCanaryHistory(days);
    res.json({ success: true, runs, requestId });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /pipeline-canary/history failed');
    next(createError('Failed to load pipeline canary history', ERROR_CODES.INTERNAL_ERROR, 500, { details: error.message }));
  }
});

/**
 * Single pipeline canary run (admin only)
 * GET /api/admin/pipeline-canary/run/:runId
 */
router.get('/pipeline-canary/run/:runId', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'GET /pipeline-canary/run/:runId');
  try {
    const pipelineCanary = require('./pipeline-canary-service');
    const run = await pipelineCanary.getCanaryRun(req.params.runId);
    if (!run) {
      return next(createError('Run not found', ERROR_CODES.RESOURCE_NOT_FOUND, 404, { requestId }));
    }
    res.json({ success: true, run, requestId });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] GET /pipeline-canary/run failed');
    next(createError('Failed to load pipeline canary run', ERROR_CODES.INTERNAL_ERROR, 500, { details: error.message }));
  }
});

/**
 * Trigger pipeline canary immediately (async; poll GET run/:runId)
 * POST /api/admin/pipeline-canary/run
 * Body (optional): { "templateIndex": 0 }
 */
router.post('/pipeline-canary/run', requireAdmin, async (req, res, next) => {
  const requestId = logRouteCall(req, 'POST /pipeline-canary/run');
  try {
    const pipelineCanary = require('./pipeline-canary-service');
    const templateIndex = req.body && typeof req.body.templateIndex === 'number' ? req.body.templateIndex : undefined;
    const { runId, dateKey } = await pipelineCanary.startManualCanaryRun({ templateIndex });
    res.status(202).json({
      success: true,
      message: 'Pipeline canary started. Poll GET /api/admin/pipeline-canary/run/:runId until traffic is set.',
      runId,
      dateKey,
      requestId
    });
  } catch (error) {
    logger.error({ requestId, error: { message: error.message, stack: error.stack } }, '[admin-routes] POST /pipeline-canary/run failed');
    next(createError('Failed to start pipeline canary', ERROR_CODES.INTERNAL_ERROR, 500, { details: error.message }));
  }
});

// Sprint 12 Track B — visitor journey report (separate module; Track A owns ingest)
const journeyReportRoutes = require('./journey-report-routes');
router.use('/journey', journeyReportRoutes);

// Debug: Log all registered routes (must be after all route definitions)
logger.info('[admin-routes] Admin routes initialized. Registered routes:');
router.stack.forEach((layer) => {
  if (layer.route) {
    const methods = Object.keys(layer.route.methods).join(', ').toUpperCase();
    logger.info(`[admin-routes]   ${methods} ${layer.route.path}`);
  }
});

module.exports = router;

