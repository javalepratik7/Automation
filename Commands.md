# Commands

Quick reference. Backend commands run from `backend/`, frontend ones from `frontend/`.

## Run the app

```bash
cd backend && npm run dev        # API on http://localhost:5000 (auto-restart on save) + cron jobs
cd frontend && npm run dev       # UI on http://localhost:5173
```

Production-style (keeps the 09:30 / 09:45 cron jobs alive):

```bash
cd backend
npm start                        # plain node
pm2 start server.js --name naukri   # or with pm2 (survives terminal close)
pm2 logs naukri                  # live logs
pm2 restart naukri               # after changing .env or code
pm2 save && pm2 startup          # start again after a reboot (run the sudo line it prints)
```

## Tests

```bash
npm test                         # answer-engine tests (recruiter questions → answers)
```

Answers come from `backend/src/config/applyProfile.js`. Edit it when your notice period, CTC, offer
status or resume changes, then run `npm test`.

## Database

```bash
npm run migrate                  # run new files in database/migrations/
npm run db:copy                  # copy DB_* database → TARGET_DB_* database (--force to replace)
```

## Settings in the database

Only `DB_*`, `NODE_ENV`, `PORT` and `APP_PASSWORD` need to be environment variables. The rest
(Naukri login, SMTP, OpenAI, apply rules, cron schedules) can live in the `app_settings` table,
loaded at startup. An environment variable / `.env` value always wins over the DB value.

```bash
npm run settings -- list                        # what's stored (secrets masked)
npm run settings -- push                        # copy backend/.env into the DB
npm run settings -- set NAUKRI_APPLY_DAILY_LIMIT 47
npm run settings -- unset NAUKRI_ACCESS_TOKEN
```

Changes apply on the next server restart (on Render: Manual Deploy → Restart service).

## Profile update (daily 09:30)

```bash
npm run naukri:update            # re-save key skills now (profile shows "updated today")

# Test the failure email (blanks the login for this run only, nothing sent to Naukri)
NAUKRI_EMAIL= NAUKRI_PASSWORD= NAUKRI_ACCESS_TOKEN= npm run naukri:update
```

## Recommended jobs

```bash
npm run naukri:jobs                      # "Handpicked for you": fetch, save, print table
npm run naukri:jobs -- preference        # Preferences
npm run naukri:jobs -- apply             # From your applies
npm run naukri:jobs -- similar_jobs      # Similar jobs
```

## Apply

Each job's resume match % is **stored when it's fetched** (`naukri_jobs.match_score`), and applies go in
**best-match order** (resume match score 0-100%: skills 50, title 20,
experience 15, freshness 10, company rating 5), so the daily quota goes to the strongest fits first.

Every run is capped by **Naukri's daily quota (50/day, includes applies made on naukri.com)** and stops
by itself when Naukri says the quota is used or the session token stops working.

```bash
npm run naukri:apply -- --job 011226025721             # apply to ONE job

# Matching jobs only (React / Node / full-stack rules in .env), recommended
npm run naukri:apply                                   # DRY RUN: what would be applied
npm run naukri:apply -- --live --limit 30              # apply up to 30 (or whatever quota is left)

# EVERY not-applied job in the DB (ignores the keyword/experience rules)
npm run naukri:apply -- --all                          # DRY RUN
npm run naukri:apply -- --all --live                   # apply until today's Naukri quota is used up
npm run naukri:apply -- --all --live --limit 10        # at most 10

# extra flags
#   --min-score 70   only jobs whose resume match is at least 70%
#   --retry-failed   also retry jobs whose last attempt failed
#   --no-sync        don't fetch new jobs from Naukri first
```

Without `--limit`, the rules mode uses `NAUKRI_APPLY_DAILY_LIMIT` (15). Pauses of 20-60 s between
applications (`NAUKRI_APPLY_DELAY_MIN/MAX_SEC`), so 30 applications take about 20 minutes. The
Naukri token must stay valid for the whole run.

The job ID is in the job modal ("Job ID") or at the end of the naukri.com job URL.

### Scheduled auto-apply (3 runs a day)

Each run fetches fresh jobs (Handpicked + Preferences), then applies to the best matches:

| Run | Time (IST) | Catches |
|---|---|---|
| 1 | 09:45 | overnight + yesterday evening's jobs |
| 2 | 13:30 | the 10 AM - 1 PM posting wave |
| 3 | 18:30 | the 3 - 6 PM posting wave |

15 per run, 45 per day (5 of Naukri's 50 left for manual applies). Settings in `backend/.env`:

```bash
NAUKRI_APPLY_CRON_ENABLED=true
NAUKRI_APPLY_CRON_SCHEDULES="45 9 * * *|30 13 * * *|30 18 * * *"
NAUKRI_APPLY_PER_RUN_LIMIT=15
NAUKRI_APPLY_DAILY_LIMIT=45
NAUKRI_APPLY_DRY_RUN=false        # true = runs only report, nothing is sent
```

Restart the backend after editing `.env` (`pm2 restart naukri`, or save any .js file under nodemon).
Every run needs a valid Naukri session (`NAUKRI_ACCESS_TOKEN`); otherwise it's skipped and you get
one email (max one per 6 h).

Re-score all saved jobs after editing `backend/src/config/applyProfile.js` (skills, experience):

```bash
npm run naukri:rescore
```

The dry run also lists strong matches (75%+) that apply on the company's website, for manual apply.

## Today's applied-jobs count (emailed daily at 22:00)

```bash
npm run naukri:today              # print today's count + list
npm run naukri:today -- --email   # print + email it now (same as the 22:00 cron)
```

Change the time / turn off in `backend/.env`: `DAILY_REPORT_SCHEDULE=0 22 * * *`, `DAILY_REPORT_ENABLED=false`.

## Email and OpenAI checks

```bash
# Gmail login works? (sends nothing)
node -e "require('dotenv').config({quiet:true});require('./src/utils/mailer').verify().then(()=>console.log('SMTP OK')).catch(e=>console.log('SMTP ERR:',e.message))"

# OpenAI key + credit OK? (tiny request; emails an alert if it fails)
node -e "require('dotenv').config({quiet:true});require('./src/services/aiAnswerService').checkKey().then(console.log)"
```

## API (curl)

```bash
API=http://localhost:5000/api/v1

curl $API/health                                          # API + DB status

curl -X POST $API/naukri/profile-update/run               # profile update now
curl "$API/naukri/profile-update/logs?limit=10"           # profile update history

curl "$API/naukri/jobs/recommended?cluster=preference"    # live fetch (cluster optional)
curl "$API/naukri/jobs?status=new&search=react"           # saved jobs
curl -X PATCH $API/naukri/jobs/011226025721/status \
  -H 'content-type: application/json' -d '{"status":"skipped"}'   # not interested ("new" to undo)

curl -X POST $API/naukri/jobs/011226025721/apply          # apply to one job (real)
curl -X POST $API/naukri/apply/run \
  -H 'content-type: application/json' -d '{"dryRun":true}'        # batch; {"dryRun":false,"limit":3} = real
curl $API/naukri/applications/jobs                        # applied jobs + counts + Naukri quota
curl "$API/naukri/applications?limit=20"                  # application log
```

## Useful SQL

```sql
-- Latest applications with result
SELECT a.id, j.title, j.company_name, a.status, a.message, a.created_at
FROM naukri_applications a JOIN naukri_jobs j USING (job_id) ORDER BY a.id DESC LIMIT 20;

-- Exact answers sent + Naukri's raw responses for one job
SELECT qa, raw FROM naukri_applications WHERE job_id = '011226025721' ORDER BY id DESC LIMIT 1;

-- Retry a failed / manual job (puts it back to "new")
UPDATE naukri_jobs SET apply_status = 'new', apply_message = NULL WHERE job_id = '011226025721';

-- Delete rows in Workbench safe-update mode: include the primary key in WHERE
DELETE FROM naukri_profile_updates WHERE id > 0 AND triggered_by = 'manual' AND status = 'failed';
```

## Frontend

```bash
npm run lint        # oxlint
npm run build       # production build into dist/
npm run preview     # serve the build
```
