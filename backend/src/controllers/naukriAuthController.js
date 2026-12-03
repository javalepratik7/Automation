'use strict';

/**
 * Naukri login status + pasting a fresh nauk_at token from the browser (web UI "Naukri login" page).
 * The token is tested against Naukri first, then stored in app_settings (NAUKRI_ACCESS_TOKEN)
 * and applied to the running server immediately.
 */
const NaukriClient = require('../services/naukriClient');
const { applySetting, isOverriddenByEnv } = require('../config/settings');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { sendSuccess } = require('../utils/response');

const TEST_PATH = '/jobapi/v2/search/recom-jobs'; // read-only: the recommended-jobs list

const expiresAt = (token) => {
  const left = token ? NaukriClient.tokenSecondsLeft(token) : null;
  return left === null ? null : new Date(Date.now() + left * 1000).toISOString();
};

const status = () => {
  const s = NaukriClient.authStatus();
  return {
    ...s,
    tokenSet: Boolean(config.naukri.accessToken),
    tokenExpiresAt: expiresAt(config.naukri.accessToken),
    tokenOverriddenByEnv: isOverriddenByEnv('NAUKRI_ACCESS_TOKEN'),
  };
};

/** Accept the bare token, "nauk_at=<token>", or a whole cookie string containing it. */
const extractToken = (input) => {
  const text = String(input || '').trim();
  const fromCookie = text.match(/nauk_at=([^;\s]+)/);
  return (fromCookie ? fromCookie[1] : text).replace(/^["']|["']$/g, '');
};

const NaukriAuthController = {
  /** GET /api/v1/naukri/auth - how the bot authenticates right now. */
  status: (_req, res) => sendSuccess(res, status(), 'Naukri auth status'),

  /** PUT /api/v1/naukri/auth/token  { "token": "<nauk_at>" } */
  setToken: async (req, res, next) => {
    try {
      const token = extractToken(req.body?.token);
      const left = NaukriClient.tokenSecondsLeft(token);
      if (left === null) throw new AppError("That doesn't look like a nauk_at token (it should be a long eyJ... value)", 422);
      if (left <= 60) throw new AppError('This token has already expired. Reload naukri.com and copy nauk_at again.', 422);

      // Prove it works before replacing the stored one
      try {
        await NaukriClient.request(TEST_PATH, {
          method: 'POST',
          token,
          referer: '/mnjuser/recommendedjobs',
          body: { clusterId: null, src: 'recommClusterApi', clusterSplitDate: {}, searches: null },
        });
      } catch (err) {
        throw new AppError(`Naukri rejected this token: ${err.message}`, 422);
      }

      await applySetting('NAUKRI_ACCESS_TOKEN', token);
      return sendSuccess(res, status(), `Token saved, valid for ${Math.round(left / 60)} min`);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = NaukriAuthController;
