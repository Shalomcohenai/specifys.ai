/**
 * Admin Configuration
 * Centralized admin email list
 *
 * Sprint 12: internal traffic also includes *@mail.grokbot.com
 * (see backend/server/journey/traffic-classify.js — isInternalEmail).
 */

const ADMIN_EMAILS = [
  'specifysai@gmail.com'
  // Add more admin emails here if needed
];

function isAdminEmail(email) {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
}

module.exports = {
  ADMIN_EMAILS,
  isAdminEmail
};

