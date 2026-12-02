'use strict';

/**
 * Updates the Naukri profile (re-saves key skills) so the profile shows as
 * "recently updated" to recruiters.
 *
 * Auth (login / token cache) lives in naukriClient.js.
 */
const config = require('../config/env');
const logger = require('../utils/logger');
const AppError = require('../utils/AppError');
const NaukriProfileUpdateModel = require('../models/NaukriProfileUpdate');
const { sendMail } = require('../utils/mailer');
const NaukriClient = require('./naukriClient');

const PROFILE_PATH = '/cloudgateway-mynaukri/resman-aggregator-services/v1/users/self/fullprofiles';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Email the failure to ALERT_EMAIL_TO. */
const sendFailureAlert = async ({ triggeredBy, authMethod, httpStatus, message, durationMs }) => {
  const to = config.email.alertTo;
  if (!to) return false;

  const time = new Date().toLocaleString('en-IN', { timeZone: config.naukri.cronTimezone });
  const rows = [
    ['Time', `${time} (${config.naukri.cronTimezone})`],
    ['Triggered by', triggeredBy],
    ['Auth method', authMethod || '-'],
    ['HTTP status', httpStatus ?? '-'],
    ['Duration', `${durationMs} ms`],
    ['Error', message],
  ];

  return sendMail({
    to,
    subject: `❌ Naukri profile update failed (${time})`,
    text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
    html: `<h3 style="color:#dc2626">Naukri profile update failed</h3>
      <table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="border:1px solid #e5e7eb"><b>${k}</b></td><td style="border:1px solid #e5e7eb">${escapeHtml(v)}</td></tr>`).join('')}
      </table>
      <p style="font-family:sans-serif;font-size:13px;color:#6b7280">
        Fix: check NAUKRI_EMAIL / NAUKRI_PASSWORD in backend/.env, then run <code>npm run naukri:update</code>.
      </p>`,
  });
};

const NaukriService = {
  /**
   * Re-save the key skills on the profile.
   */
  updateProfile: async () => {
    const { profileId, keySkills } = config.naukri;
    if (!profileId || !keySkills) {
      throw new AppError('NAUKRI_PROFILE_ID and NAUKRI_KEY_SKILLS must be set in .env', 400);
    }
    return NaukriClient.request(PROFILE_PATH, {
      method: 'POST',
      headers: { 'x-http-method-override': 'PUT' },
      referer: '/mnjuser/profile',
      body: { profile: { keySkills }, profileId },
    });
  },

  /**
   * Full run: get token → update → log result to DB. Never throws (safe for cron).
   */
  run: async (triggeredBy = 'cron') => {
    const started = Date.now();
    let authMethod = null;
    let result;

    try {
      const res = await NaukriService.updateProfile();
      authMethod = res.authMethod;
      result = { status: 'success', httpStatus: res.status, message: 'Profile updated' };
      logger.info(`[naukri] profile updated (${triggeredBy}, auth=${authMethod})`);
    } catch (err) {
      result = { status: 'failed', httpStatus: err.statusCode || null, message: err.message };
      logger.error(`[naukri] profile update failed (${triggeredBy}): ${err.message}`);
    }

    const durationMs = Date.now() - started;
    try {
      await NaukriProfileUpdateModel.create({ triggeredBy, authMethod, durationMs, ...result });
    } catch (err) {
      // DB down is itself a failure worth reporting
      logger.error(`[naukri] could not save run log: ${err.message}`);
      if (result.status === 'success') {
        result = { ...result, message: `Profile updated, but run log not saved: ${err.message}` };
        await sendFailureAlert({ triggeredBy, authMethod, durationMs, ...result });
      }
    }

    let alertSent = false;
    if (result.status === 'failed') {
      alertSent = await sendFailureAlert({ triggeredBy, authMethod, durationMs, ...result });
    }
    return { ...result, authMethod, durationMs, alertSent };
  },

  getLogs: (opts) => NaukriProfileUpdateModel.findAll(opts),
};

module.exports = NaukriService;
