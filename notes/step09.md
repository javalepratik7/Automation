# Step 9: Bulk apply with Naukri quota + best-match-first ordering

## Bulk apply
`npm run naukri:apply -- [--all] [--live] [--limit N] [--min-score N] [--retry-failed] [--no-sync]`
- `--all`: every not-applied job in the DB (ignores keyword/experience rules); default mode uses the rules.
- Capped by **Naukri's daily quota** (50/day; `quotaDetails` from the latest apply today, which includes
  applies made on naukri.com; otherwise 50 minus our count). Stops early when Naukri reports
  `dailyApplied >= dailyQuota`, when Naukri refuses for quota reasons, or on auth failures (the job that
  hit the auth error is put back to `new`).
- Live progress lines + summary email (with the stop reason).

## Match score (`src/services/jobMatchService.js`)
| Part | Max | Rule |
|---|---|---|
| Skills | 50 | job tags found in `applyProfile.skillYears` (2-yr skill = 1, 1-yr = 0.7), ~6 strong matches = full |
| Title | 20 | own stack (React/Node/MERN/JavaScript/Next/Express) 20 · mixed with another stack 5 · role only (full stack/frontend/backend/web dev) 15 · generic engineer 10 · other stack (Java, .NET, Python, Laravel, Angular, QA, Trainer...) −25 |
| Experience | 15 | 2 yrs inside min-max 15 · 1 yr short 9 · more 0 · over-qualified 6 |
| Freshness | 10 | ≤1 day 10 · ≤3 7 · ≤7 4 · ≤14 2 |
| Rating | 5 | ≥4: 5 · ≥3.5: 4 · ≥3: 2 |

`runBatch` ranks eligible jobs by score before cutting to the quota; `NAUKRI_APPLY_MIN_MATCH_SCORE`
(rules mode) / `--min-score` skip weak matches. Gotcha: "Java" must not match "JavaScript"
(`\bjava\b(?!\s*script)`), and "Full Stack" alone is not your stack ("Java Full Stack" is penalised).

## UI
Match badge on every card (green ≥ 75, amber ≥ 55), **Best match** default sort, "Match 75%+" filter,
modal "Resume match" panel with per-part bars, and resume skills highlighted in the job's skills.

Tests: `test/match.test.js` (with the answer tests, `npm test`, 18 groups).

## Stored score (update)
- Migration `005_add_naukri_job_match_score.sql`: `match_score`, `match_details` (JSON: matchedSkills,
  reasons, breakdown), `match_scored_at`, index `(apply_status, match_score)`.
- Scored while reading the job (`naukriJobService.fetchRecommended` → `toColumns(scoreJob(row))`) and
  re-scored on every re-fetch (upsert updates the columns).
- Pending/candidate queries `ORDER BY match_score DESC`; each batch first scores rows still missing a score.
- `npm run naukri:rescore` after changing `applyProfile.js` / `jobMatchService.js`.
- API/UI read the stored score (`matchOf`), computing it only if missing.
- Dry run lists 75%+ matches that apply on the company site (can't be auto-applied).

## 3 runs a day (cron)
- `NAUKRI_APPLY_CRON_SCHEDULES` = several cron expressions joined by `|` (default
  `45 9 * * *|30 13 * * *|30 18 * * *`), timed after the posting waves seen in the data
  (10-11 AM: 49 jobs, 12-2 PM: 35, 3-5 PM: 43, 5-7 PM: 39).
- `NAUKRI_APPLY_PER_RUN_LIMIT=15`, `NAUKRI_APPLY_DAILY_LIMIT=45` (rules mode: min(per run, daily − applied today),
  always within Naukri's quota).
- `src/jobs/naukriApplyJob.js` schedules one task per expression; `jobs/index.js` flattens task arrays.
- Failures email through the throttled `sendAlert` (session problems get their own message) instead of
  one email per run.
- nodemon doesn't watch `.env`: restart the backend after changing it.
