'use strict';

const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const NaukriApplyService = require('../services/naukriApplyService');
const { sendAlert } = require('../utils/alerts');

/**
 * Auto-apply runs: each run fetches fresh recommendations, then applies to the best
 * matches (up to NAUKRI_APPLY_PER_RUN_LIMIT, within NAUKRI_APPLY_DAILY_LIMIT and
 * Naukri's 50/day). Default schedule: 09:45, 13:30, 18:30 (after Naukri's posting waves).
 * OFF unless NAUKRI_APPLY_CRON_ENABLED=true; NAUKRI_APPLY_DRY_RUN=true only reports.
 */
const runOnce = async (label) => {
  try {
    const r = await NaukriApplyService.runBatch({ triggeredBy: 'auto' });
    const applied = r.results.filter((x) => x.status === 'applied').length;
    logger.info(`[naukri-apply] ${label} done: dryRun=${r.dryRun} selected=${r.selected.length} applied=${applied}${r.stoppedBecause ? ` stopped: ${r.stoppedBecause}` : ''}`);
  } catch (err) {
    logger.error(`[naukri-apply] ${label} failed: ${err.message}`);
    const session = /401|expired|token|credentials|login|captcha/i.test(err.message);
    await sendAlert({
      key: session ? 'apply-cron:session' : 'apply-cron:error',
      subject: session ? '⚠️ NaukriBot: auto-apply skipped, Naukri session expired' : '❌ NaukriBot: auto-apply run failed',
      lines: [['Run', label], ['Error', err.message]],
      fix: session
        ? 'Paste a fresh nauk_at token into NAUKRI_ACCESS_TOKEN in backend/.env (or set up token refresh). The next run picks it up automatically.'
        : 'Check the backend logs (pm2 logs naukri).',
    });
  }
};

const start = () => {
  const { cronEnabled, cronSchedules, dryRun, perRunLimit, dailyLimit } = config.apply;
  if (!cronEnabled) {
    logger.info('[naukri-apply] cron disabled (NAUKRI_APPLY_CRON_ENABLED=false)');
    return [];
  }

  const tasks = [];
  cronSchedules.forEach((expr, i) => {
    if (!cron.validate(expr)) {
      logger.error(`[naukri-apply] invalid schedule "${expr}" in NAUKRI_APPLY_CRON_SCHEDULES, skipped`);
      return;
    }
    const label = `run ${i + 1}/${cronSchedules.length} (${expr})`;
    tasks.push(cron.schedule(expr, () => runOnce(label), {
      name: `naukri-auto-apply-${i + 1}`,
      timezone: config.naukri.cronTimezone,
      noOverlap: true,
    }));
  });

  logger.info(`[naukri-apply] ${tasks.length} run(s) scheduled: ${cronSchedules.join(' | ')} (${config.naukri.cronTimezone}) · ${perRunLimit}/run, ${dailyLimit}/day · dryRun=${dryRun}`);
  return tasks;
};

module.exports = { start, runOnce };
