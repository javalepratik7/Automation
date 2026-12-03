'use strict';

// Re-score every stored job against the resume (run after editing applyProfile.js).
//   npm run naukri:rescore
require('dotenv').config({ quiet: true });

const NaukriJobService = require('../src/services/naukriJobService');
const { closePool } = require('../src/config/database');
const { loadSettings } = require('../src/config/settings');

loadSettings()
  .then(() => NaukriJobService.rescoreAll())
  .then(({ scored, distribution }) => {
    console.log(`Re-scored ${scored} job(s). Match: 75%+ ${distribution['75-100']} · 55-74% ${distribution['55-74']} · <55% ${distribution['0-54']}`);
  })
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1; })
  .finally(() => closePool());
