'use strict';

const db = require('../config/database');
const config = require('../config/env');
const { sendSuccess } = require('../utils/response');

const HealthController = {
  /**
   * GET /api/v1/health - API + DB status.
   */
  check: async (_req, res) => {
    let database = 'up';
    try {
      await db.query('SELECT 1');
    } catch {
      database = 'down';
    }

    return sendSuccess(res, {
      status: 'ok',
      database,
      env: config.server.env,
      timestamp: new Date().toISOString(),
    }, 'Naukri API is running');
  },
};

module.exports = HealthController;
