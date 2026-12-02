'use strict';

const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const NaukriService = require('../services/naukriService');
const AIAnswerService = require('../services/aiAnswerService');

/**
 * Daily Naukri profile update. Default: 09:30 Asia/Kolkata.
 * Runs only while the backend process is running.
 */
const start = () => {
  const { cronEnabled, cronSchedule, cronTimezone } = config.naukri;
  if (!cronEnabled) {
    logger.info('[naukri] cron disabled (NAUKRI_CRON_ENABLED=false)');
    return null;
  }
  if (!cron.validate(cronSchedule)) {
    logger.error(`[naukri] invalid NAUKRI_CRON_SCHEDULE "${cronSchedule}", cron not started`);
    return null;
  }

  const task = cron.schedule(cronSchedule, async () => {
    await NaukriService.run('cron');
    // Daily OpenAI key check: emails an alert if the key expired / ran out of credit
    if (AIAnswerService.isEnabled()) {
      const r = await AIAnswerService.checkKey();
      logger.info(`[ai] daily key check: ${r.message}`);
    }
  }, {
    name: 'naukri-profile-update',
    timezone: cronTimezone,
    noOverlap: true,
  });

  logger.info(`[naukri] cron scheduled: "${cronSchedule}" (${cronTimezone})`);
  return task;
};

module.exports = { start };
