'use strict';

// Start every scheduled job; returns the tasks so server.js can stop them on shutdown.
const startJobs = () => [
  require('./naukriProfileJob').start(),
  require('./naukriApplyJob').start(),
  require('./dailyReportJob').start(),
].filter(Boolean);

module.exports = { startJobs };
