'use strict';

const NaukriJobService = require('../services/naukriJobService');
const { sendSuccess, sendPaginated } = require('../utils/response');
const AppError = require('../utils/AppError');

const CLUSTERS = ['RecoCID_recommended', 'apply', 'preference', 'similar_jobs'];
const STATUSES = ['new', 'applied', 'skipped', 'failed'];

const NaukriJobController = {
  /** GET /api/v1/naukri/jobs/recommended?cluster=preference - live fetch from Naukri + store. */
  recommended: async (req, res, next) => {
    try {
      const cluster = CLUSTERS.includes(req.query.cluster) ? req.query.cluster : null;
      const result = await NaukriJobService.syncRecommended({ clusterId: cluster });
      return sendSuccess(res, result, `Fetched ${result.fetched} recommended jobs (${result.newJobs} new)`);
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/v1/naukri/jobs/stored - every saved job + per-tab counts (from the DB). */
  stored: async (_req, res, next) => {
    try {
      return sendSuccess(res, await NaukriJobService.stored(), 'Stored jobs');
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/v1/naukri/jobs?status=new&search=node&page=1&limit=20 - stored jobs. */
  list: async (req, res, next) => {
    try {
      const page   = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit  = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const status = STATUSES.includes(req.query.status) ? req.query.status : null;
      const search = req.query.search?.trim() || null;
      const { rows, total } = await NaukriJobService.list({ limit, offset: (page - 1) * limit, status, search });
      return sendPaginated(res, rows, total, page, limit, 'Jobs');
    } catch (err) {
      next(err);
    }
  },

  /** PATCH /api/v1/naukri/jobs/:jobId/status  { "status": "skipped" | "new" } */
  setStatus: async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['skipped', 'new'].includes(status)) {
        throw new AppError('status must be "skipped" or "new"', 422);
      }
      const job = await NaukriJobService.setStatus(req.params.jobId, status);
      return sendSuccess(res, job, status === 'skipped' ? 'Marked not interested' : 'Moved back to new');
    } catch (err) {
      next(err);
    }
  },
};

module.exports = NaukriJobController;
