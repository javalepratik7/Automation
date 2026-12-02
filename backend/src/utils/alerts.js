'use strict';

/**
 * Throttled email alerts: one email per alert `key` per cooldown window, so a broken
 * dependency (e.g. an expired API key) doesn't send one email per job.
 * Persisted in backend/.state.json, shared by the server and CLI scripts.
 */
const config = require('../config/env');
const logger = require('./logger');
const { sendMail } = require('./mailer');

// Persisted so the server and CLI scripts share the throttle
const state = require('./stateStore');
const lastSentAt = (key) => state.get('alerts', {})[key] || 0;
const markSent = (key, ts) => state.set('alerts', { ...state.get('alerts', {}), [key]: ts });

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * sendAlert({ key, subject, lines: [[label, value]], fix, cooldownHours })
 * Returns true if an email was sent.
 */
const sendAlert = async ({ key, subject, lines = [], fix, cooldownHours = 6 }) => {
  const now = Date.now();
  const prev = lastSentAt(key);
  if (prev && now - prev < cooldownHours * 3600 * 1000) {
    logger.debug(`[alert] "${key}" suppressed (sent ${Math.round((now - prev) / 60000)} min ago)`);
    return false;
  }
  const to = config.email.alertTo;
  if (!to) return false;

  const time = new Date().toLocaleString('en-IN', { timeZone: config.naukri.cronTimezone });
  const rows = [['Time', time], ...lines];
  const ok = await sendMail({
    to,
    subject,
    text: `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}${fix ? `\n\nFix: ${fix}` : ''}`,
    html: `<h3 style="font-family:sans-serif;color:#dc2626">${escapeHtml(subject)}</h3>
      <table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="border:1px solid #e5e7eb"><b>${escapeHtml(k)}</b></td><td style="border:1px solid #e5e7eb">${escapeHtml(v)}</td></tr>`).join('')}
      </table>
      ${fix ? `<p style="font-family:sans-serif;font-size:14px"><b>Fix:</b> ${escapeHtml(fix)}</p>` : ''}
      <p style="font-family:sans-serif;font-size:12px;color:#6b7280">You'll get at most one email per ${cooldownHours}h for this problem.</p>`,
  });
  if (ok) markSent(key, now);
  return ok;
};

module.exports = { sendAlert };
