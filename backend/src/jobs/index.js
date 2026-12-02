'use strict';

// Start every scheduled job; returns the tasks so server.js can stop them on shutdown.
// A job's start() may return one task, an array of tasks, or null.
const startJobs = () => [
  require('./naukriProfileJob').start(),
  require('./naukriApplyJob').start(),
  require('./dailyReportJob').start(),
].flat().filter(Boolean);

module.exports = { startJobs };
