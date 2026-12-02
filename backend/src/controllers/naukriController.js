'use strict';

const NaukriService = require('../services/naukriService');
const { sendSuccess, sendPaginated } = require('../utils/response');

const NaukriController = {
  /** POST /api/v1/naukri/profile-update/run - trigger the job now. */
  runNow: async (_req, res, next) => {
    try {
      const result = await NaukriService.run('manual');
      return sendSuccess(res, result, result.status === 'success' ? 'Profile updated' : 'Profile update failed',
        result.status === 'success' ? 200 : 502);
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/v1/naukri/profile-update/logs?page=1&limit=20 */
  logs: async (req, res, next) => {
    try {
      const page  = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const { rows, total } = await NaukriService.getLogs({ limit, offset: (page - 1) * limit });
      return sendPaginated(res, rows, total, page, limit, 'Profile update logs');
    } catch (err) {
      next(err);
    }
  },
};

module.exports = NaukriController;
