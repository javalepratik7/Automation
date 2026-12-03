'use strict';

// Fetch recommended jobs, store them, print a table.
//   npm run naukri:jobs                 (default "Handpicked for you")
//   npm run naukri:jobs -- preference   (apply | preference | similar_jobs)
require('dotenv').config({ quiet: true });

const NaukriJobService = require('../src/services/naukriJobService');
const { closePool } = require('../src/config/database');
const { loadSettings } = require('../src/config/settings');

const clusterId = process.argv[2] || null;

loadSettings()
  .then(() => NaukriJobService.syncRecommended({ clusterId }))
  .then(({ cluster, fetched, newJobs, clusters, jobs }) => {
    console.log(`\nCluster: ${cluster}  |  fetched ${fetched}  |  new ${newJobs}`);
    console.log('Other clusters:', clusters.map((c) => `${c.id} (${c.jobCount})`).join(', '));
    console.table(jobs.map((j) => ({
      id: j.job_id,
      title: j.title.slice(0, 40),
      company: (j.company_name || '').slice(0, 22),
      exp: j.experience_label,
      posted: j.posted_at?.toISOString().slice(0, 10),
      q: j.has_questionnaire ? 'Q' : '',
      ext: j.is_company_apply ? 'EXT' : '',
      status: j.apply_status,
    })));
  })
  .catch((err) => {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
