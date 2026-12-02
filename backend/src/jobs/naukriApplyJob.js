'use strict';

const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const NaukriApplyService = require('../services/naukriApplyService');
const { sendMail } = require('../utils/mailer');

/**
 * Daily auto-apply batch. OFF unless NAUKRI_APPLY_CRON_ENABLED=true.
 * Respects NAUKRI_APPLY_DRY_RUN (default true = report only).
 */
const start = () => {
  const { cronEnabled, cronSchedule, dryRun } = config.apply;
  if (!cronEnabled) {
    logger.info('[naukri-apply] cron disabled (NAUKRI_APPLY_CRON_ENABLED=false)');
    return null;
  }
  if (!cron.validate(cronSchedule)) {
    logger.error(`[naukri-apply] invalid NAUKRI_APPLY_CRON_SCHEDULE "${cronSchedule}", cron not started`);
    return null;
  }

  const task = cron.schedule(cronSchedule, async () => {
    try {
      const r = await NaukriApplyService.runBatch({ triggeredBy: 'auto' });
      logger.info(`[naukri-apply] batch done: dryRun=${r.dryRun} selected=${r.selected.length} applied=${r.results.filter((x) => x.status === 'applied').length}`);
    } catch (err) {
      logger.error(`[naukri-apply] batch failed: ${err.message}`);
      if (config.email.alertTo) {
        await sendMail({ to: config.email.alertTo, subject: '❌ Naukri auto-apply failed', text: err.message });
      }
    }
  }, { name: 'naukri-auto-apply', timezone: config.naukri.cronTimezone, noOverlap: true });

  logger.info(`[naukri-apply] cron scheduled: "${cronSchedule}" (${config.naukri.cronTimezone}) dryRun=${dryRun}`);
  return task;
};

module.exports = { start };
