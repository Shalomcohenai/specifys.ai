'use strict';

/**
 * Shared free-plan / credit gate for persisted wizard Specs.
 * Prices and limits stay with credits-v3; this only applies the existing rules.
 */

const INSUFFICIENT_CREDITS_MESSAGE =
  "You've used your free spec credit. Upgrade to Specifys Pro ($1.99/mo) for unlimited living specs.";
const UPGRADE_URL = '/pages/pricing.html';

function sendInsufficientCredits(res) {
  return res.status(402).json({
    success: false,
    error: {
      code: 'INSUFFICIENT_CREDITS',
      message: INSUFFICIENT_CREDITS_MESSAGE,
      upgradeUrl: UPGRADE_URL
    }
  });
}

/**
 * @returns {Promise<{ blocked: boolean, creditGate: { unlimited: boolean, total: number|null } }>}
 */
async function gatePersistCredits(userId, getAvailableCreditsFn) {
  let creditGate = { unlimited: false, total: null };
  try {
    creditGate = (await getAvailableCreditsFn(userId)) || creditGate;
  } catch (_creditErr) {
    // Missing credits doc → treat as zero free credits
    creditGate = { unlimited: false, total: 0 };
  }
  if (creditGate.unlimited !== true) {
    const remaining = Number(creditGate.total);
    if (!Number.isFinite(remaining) || remaining <= 0) {
      return { blocked: true, creditGate };
    }
  }
  return { blocked: false, creditGate };
}

/**
 * Consume one credit after a successful persist, matching wizard-generate.
 * @returns {Promise<{ creditResult: object|null, insufficient: boolean }>}
 */
async function consumePersistCredit(userId, specId, creditGate, consumeCreditFn) {
  if (creditGate.unlimited === true) {
    return { creditResult: { unlimited: true, consumed: false }, insufficient: false };
  }
  try {
    const creditResult = await consumeCreditFn(userId, specId, {
      priority: ['free', 'bonus', 'paid']
    });
    return { creditResult, insufficient: false };
  } catch (consumeErr) {
    if (consumeErr && /insufficient credits/i.test(String(consumeErr.message || ''))) {
      return { creditResult: null, insufficient: true };
    }
    throw consumeErr;
  }
}

function creditsPayload(creditResult, creditGate) {
  return {
    unlimited: Boolean(creditResult?.unlimited),
    remaining: creditResult?.remaining != null ? creditResult.remaining : creditGate.total,
    consumed: creditResult?.unlimited !== true
  };
}

module.exports = {
  INSUFFICIENT_CREDITS_MESSAGE,
  UPGRADE_URL,
  sendInsufficientCredits,
  gatePersistCredits,
  consumePersistCredit,
  creditsPayload
};
