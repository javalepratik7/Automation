'use strict';

// Apply from the terminal.
//
//   npm run naukri:apply                              dry run: jobs the auto-apply rules would pick
//   npm run naukri:apply -- --live                    apply (rules, NAUKRI_APPLY_DAILY_LIMIT)
//   npm run naukri:apply -- --all                     dry run: EVERY not-applied job in the DB
//   npm run naukri:apply -- --all --live              apply to every not-applied job (stops at Naukri's 50/day)
//   npm run naukri:apply -- --all --live --limit 10   ... at most 10
//   npm run naukri:apply -- --job 011226025721        apply to one job
//
// Jobs are applied in BEST-MATCH order (resume match score, see jobMatchService.js).
// Extra flags: --retry-failed, --no-sync (don't fetch new jobs first), --min-score 60 (skip weaker matches)
require('dotenv').config({ quiet: true });

const NaukriApplyService = require('../src/services/naukriApplyService');
const { closePool } = require('../src/config/database');
const { loadSettings } = require('../src/config/settings');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const cut = (s, n) => String(s || '').slice(0, n);

const ICON = { applied: '✅', manual: '✋', failed: '❌' };

const main = async () => {
  await loadSettings();
  const jobId = value('--job');
  if (jobId) {
    const r = await NaukriApplyService.applyToJob(jobId, { triggeredBy: 'manual' });
    console.log(`\n${r.status.toUpperCase()}: ${r.title} @ ${r.company}\n${r.message}`);
    if (r.quota) console.log(`Naukri quota today: ${r.quota.dailyApplied}/${r.quota.dailyQuota}`);
    if (r.qa.length) console.table(r.qa.map(({ question, answer, strategy }) => ({ question: cut(question, 70), answer, strategy })));
    return;
  }

  const live = flag('--live');
  const all = flag('--all');
  const limit = value('--limit') ? parseInt(value('--limit'), 10) : undefined;

  const r = await NaukriApplyService.runBatch({
    triggeredBy: 'manual',
    dryRun: !live,
    all,
    limit,
    retryFailed: flag('--retry-failed'),
    sync: !flag('--no-sync'),
    ...(value('--min-score') ? { minScore: parseInt(value('--min-score'), 10) } : {}),
    onProgress: (e) => {
      if (e.type === 'result') {
        console.log(`${ICON[e.status] || '•'} [${e.index}/${e.total}] ${String(e.score ?? '').padStart(3)}% ${e.status.padEnd(7)} ${cut(e.title, 45)} @ ${cut(e.company, 25)}${e.status !== 'applied' ? `: ${cut(e.message, 80)}` : ''}${e.quota ? `  (quota ${e.quota.dailyApplied}/${e.quota.dailyQuota})` : ''}`);
      } else if (e.type === 'wait') {
        process.stdout.write(`   … waiting ${e.seconds}s before "${cut(e.next, 40)}"\n`);
      }
    },
  });

  const q = r.naukriQuota;
  console.log(`\n${r.dryRun ? 'DRY RUN (nothing sent; add --live to apply)' : 'LIVE'} | mode: ${r.mode}`);
  console.log(`Naukri quota today: ${q.dailyApplied}/${q.dailyQuota} used → ${q.left} left${q.source === 'estimate' ? ' (estimated; exact after the first apply today)' : ''}`);
  console.log(`Pending jobs: ${r.candidates} | eligible: ${r.eligible}${r.minScore ? ` (match ≥ ${r.minScore}%)` : ''} | ${r.dryRun ? 'would apply (best match first)' : 'selected'}: ${r.selected.length}`);
  if (r.fetchErrors.length) console.log('Fetch errors:', r.fetchErrors);

  if (r.dryRun) {
    console.table(r.selected.map((j) => ({ match: `${j.score}%`, id: j.jobId, title: cut(j.title, 42), company: cut(j.company, 20), exp: j.experience, questions: j.hasQuestions ? 'yes' : '' })));
    if (r.eligible > r.selected.length) console.log(`(+${r.eligible - r.selected.length} more eligible jobs over this run's limit or today's quota: picked by the next runs)`);
    if (r.rejected.length) {
      console.log('Rejected by rules (sample; use --all to include them):');
      console.table(r.rejected.slice(0, 10).map((j) => ({ match: j.score != null ? `${j.score}%` : '', title: cut(j.title, 45), reason: j.reason })));
    }
  } else {
    const n = (s) => r.results.filter((x) => x.status === s).length;
    console.log(`\nDone: ✅ ${n('applied')} applied · ✋ ${n('manual')} need manual apply · ❌ ${n('failed')} failed`);
  }
  if (r.stoppedBecause) console.log(`⏹  Stopped: ${r.stoppedBecause}`);
  if (r.companySite?.length) {
    console.log('\n🔗 Strong matches that apply on the company website (apply by hand):');
    for (const j of r.companySite) console.log(`   ${j.score}%  ${cut(j.title, 45)} @ ${cut(j.company, 25)}\n         ${j.url}`);
  }
};

main()
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1; })
  .finally(() => closePool());
