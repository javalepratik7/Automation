'use strict';

const NaukriApplyService = require('../services/naukriApplyService');
const { sendSuccess, sendPaginated } = require('../utils/response');

const NaukriApplyController = {
  /** POST /api/v1/naukri/jobs/:jobId/apply - apply to one job now. */
  applyOne: async (req, res, next) => {
    try {
      const result = await NaukriApplyService.applyToJob(req.params.jobId, { triggeredBy: 'manual' });
      const ok = result.status === 'applied';
      return sendSuccess(res, result, ok ? 'Applied' : `Apply ${result.status}`, ok ? 200 : 207);
    } catch (err) {
      next(err);
    }
  },

  /** POST /api/v1/naukri/apply/run  { "dryRun": true, "limit": 5 } - run the auto-apply batch now. */
  runBatch: async (req, res, next) => {
    try {
      const { dryRun = true, limit } = req.body || {};
      const result = await NaukriApplyService.runBatch({
        triggeredBy: 'manual',
        dryRun: dryRun !== false,
        limit: limit ? Math.max(1, parseInt(limit, 10)) : undefined,
      });
      return sendSuccess(res, result, result.dryRun ? `Dry run: ${result.selected.length} job(s) would be applied` : 'Auto-apply finished');
    } catch (err) {
      next(err);
    }
  },

  /** POST /api/v1/naukri/apply/today - fetch + apply up to today's daily limit, in the background. */
  startToday: async (_req, res, next) => {
    try {
      const run = await NaukriApplyService.startTodayRun();
      return sendSuccess(res, run, `Started: applying to up to ${run.target} jobs`, 202);
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/v1/naukri/apply/today - progress of the last "apply today's jobs" run (null if none). */
  todayStatus: (_req, res) => sendSuccess(res, NaukriApplyService.todayRunStatus(), 'Apply run status'),

  /** GET /api/v1/naukri/applications/jobs?status=applied|manual|failed - jobs + latest application. */
  appliedJobs: async (req, res, next) => {
    try {
      const data = await NaukriApplyService.listAppliedJobs({ status: req.query.status });
      return sendSuccess(res, data, 'Applied jobs');
    } catch (err) {
      next(err);
    }
  },

  /** GET /api/v1/naukri/applications?jobId=...&page=1&limit=20 */
  list: async (req, res, next) => {
    try {
      const page  = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const { rows, total } = await NaukriApplyService.listApplications({
        limit, offset: (page - 1) * limit, jobId: req.query.jobId || null,
      });
      return sendPaginated(res, rows, total, page, limit, 'Applications');
    } catch (err) {
      next(err);
    }
  },
};

module.exports = NaukriApplyController;
