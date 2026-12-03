'use strict';

require('dotenv').config();

const app    = require('./src/app');
const config = require('./src/config/env');
const { testConnection, closePool } = require('./src/config/database');
const logger = require('./src/utils/logger');
const { startJobs } = require('./src/jobs');
const { loadSettings } = require('./src/config/settings');

const start = async () => {
  try {
    await testConnection();
    await loadSettings(); // app_settings table → config (before cron jobs are scheduled)

    const server = app.listen(config.server.port, () => {
      logger.info(`Server running on http://localhost:${config.server.port} [${config.server.env}]`);
    });

    const jobs = startJobs();

    // Graceful shutdown
    const shutdown = (signal) => {
      logger.info(`${signal} received. Shutting down gracefully...`);
      jobs.forEach((job) => job.stop());
      server.close(async () => {
        await closePool();
        logger.info('HTTP server and DB pool closed.');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));
  } catch (err) {
    logger.error(`Failed to start server: ${err.message}`);
    process.exit(1);
  }
};

start();
