'use strict';

const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const DailyReportService = require('../services/dailyReportService');

/** Emails today's applied-jobs count. Default: every day 22:00 (NAUKRI_CRON_TIMEZONE). */
const start = () => {
  const { enabled, schedule } = config.dailyReport;
  if (!enabled) {
    logger.info('[daily-report] cron disabled (DAILY_REPORT_ENABLED=false)');
    return null;
  }
  if (!cron.validate(schedule)) {
    logger.error(`[daily-report] invalid DAILY_REPORT_SCHEDULE "${schedule}", cron not started`);
    return null;
  }
  const task = cron.schedule(schedule, async () => {
    try {
      await DailyReportService.sendDailyReport();
    } catch (err) {
      logger.error(`[daily-report] failed: ${err.message}`);
    }
  }, { name: 'daily-report', timezone: config.naukri.cronTimezone, noOverlap: true });

  logger.info(`[daily-report] cron scheduled: "${schedule}" (${config.naukri.cronTimezone})`);
  return task;
};

module.exports = { start };
