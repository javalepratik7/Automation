'use strict';

// Today's applied-jobs count.
//   npm run naukri:today              print
//   npm run naukri:today -- --email   print + email it (same as the 22:00 cron)
require('dotenv').config({ quiet: true });

const DailyReportService = require('../src/services/dailyReportService');
const { closePool } = require('../src/config/database');
const { loadSettings } = require('../src/config/settings');

const main = async () => {
  await loadSettings();
  const email = process.argv.includes('--email');
  const r = email ? (await DailyReportService.sendDailyReport()).report : await DailyReportService.getTodayReport();

  console.log(`\n📊 ${r.date}: ${r.applied} job(s) applied today`);
  console.log(`   Applied ${r.applied} | Needs manual apply ${r.manual} | Failed ${r.failed}`);
  console.log(r.naukriQuota
    ? `   Naukri counter: ${r.naukriQuota.dailyApplied}/${r.naukriQuota.dailyQuota} (incl. naukri.com, as of ${r.naukriQuota.asOf})`
    : '   Naukri counter: n/a (no apply through NaukriBot today)');
  if (r.jobs.length) {
    console.table(r.jobs.map((j) => ({ time: j.time, status: j.status, title: j.title.slice(0, 40), company: (j.company || '').slice(0, 22), via: j.via })));
  }
  if (email) console.log('   Emailed ✔');
};

main()
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1; })
  .finally(() => closePool());
