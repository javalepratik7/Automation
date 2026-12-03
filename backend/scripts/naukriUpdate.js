'use strict';

// One-off run from the terminal: npm run naukri:update
require('dotenv').config({ quiet: true });

const NaukriService = require('../src/services/naukriService');
const { closePool } = require('../src/config/database');
const { loadSettings } = require('../src/config/settings');

loadSettings()
  .then(() => NaukriService.run('manual'))
  .then((result) => {
    console.log(result);
    process.exitCode = result.status === 'success' ? 0 : 1;
  })
  .finally(() => closePool());
