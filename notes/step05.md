# Step 5: Apply to jobs (manual button + auto-apply batch)

## Naukri apply protocol (verified)

1. `POST /cloudgateway-workflow/workflow-services/apply-workflow/v1/apply`
   - headers: `appid: 121`, `systemid: jobseeker`, **`authorization: ACCESSTOKEN = <token>`** (not Bearer)
   - body: `{ strJobsarr: [jobId], flowtype: "show", applyTypeId: "107", ... }`
   - `jobs[0].status === 200` → **applied** (no recruiter questions)
   - `jobs[0].questionnaire: [...]` → questions, **not applied yet**
   - no `jobs` → already applied / closed
2. Same endpoint again, with every answer:
   ```json
   { "strJobsarr": ["<jobId>"],
     "applyData": { "<jobId>": { "answers": { "<questionId>": "Pune", "<radioQuestionId>": ["Yes"] } } } }
   ```
   Text Box → string (≤ 100 chars); Radio Button / List Menu / Check Box → **array of option labels**.
   `jobs[0].status === 200` (also `applyStatus[jobId] === 200`) → **applied**.

**Success = `jobs[0].status === 200`, nothing else.**

### The chatbot trap (bug found 2 Dec)
The website shows the questions in a chatbot (`/cloudgateway-chatbot/.../botapi/v5/respond`).
Answering it ends with `"Thank you for your responses."`, `isLeafNode: true`, `dataCommitted: true`,
but **that does not apply**: the job page still showed "Apply". The first version trusted
`dataCommitted` and reported a false "applied" (Numinolabs). The chatbot path was removed. The
protocol above was confirmed by reading two open-source clients (npm `naukri-ninja`,
`naukri-automation-tool`) and then by a real apply: Numinolabs, 5 questions, `status 200`, quota 16 → 18.

## Answers (`src/config/applyProfile.js`, from the resume)

Strategy: **positive answers**, grounded in the resume.

| Question | Answer |
|---|---|
| CTC / notice with Naukri prefill | Naukri prefill (from the Naukri profile) |
| "How many years of X" | `skillYears[X]` (React/Node/MySQL/AWS = 2, Next/Postgres/Redis = 1), unknown skill = 1, total = 2 |
| Yes/No, "willing to relocate", "immediate joiner" | Yes |
| Options | prefill → notice → Yes → range containing years → preferred city → "Expert/Advanced" → first non-negative |
| Free text | short resume pitch, trimmed to the field's `max_length` at a word boundary |
| Date picker / file upload | can't answer → job marked `manual` (no answers are sent) |

All answers are built before anything is sent; if one can't be answered the job is marked `manual` and nothing is submitted.

## Files

| File | Role |
|---|---|
| `src/services/naukriApplyService.js` | `applyToJob()`, `runBatch()`, rules (`checkRules`), email summary |
| `src/services/naukriAnswerService.js` | `answerQuestion(q)` engine |
| `src/config/applyProfile.js` | resume-derived answers (edit when the resume changes) |
| `src/models/NaukriApplication.js` | log, daily count (timezone-aware), candidate query |
| `database/migrations/004_create_naukri_applications.sql` | `naukri_applications` (qa + raw JSON incl. the answers sent), `apply_status` += `manual` |
| `src/jobs/naukriApplyJob.js` | daily batch cron (**off** by default) |
| `scripts/naukriApply.js` | CLI |

## Auto-apply rules (`.env`)

`NAUKRI_APPLY_CLUSTERS`, `NAUKRI_APPLY_INCLUDE` (title or skills must match one),
`NAUKRI_APPLY_EXCLUDE` (title must match none; whole-word, so "java" ≠ "javascript"),
`NAUKRI_APPLY_MAX_MIN_EXP`, `NAUKRI_APPLY_POSTED_WITHIN_DAYS`, `NAUKRI_APPLY_DAILY_LIMIT`,
random `NAUKRI_APPLY_DELAY_MIN/MAX_SEC` between applications. Company-site jobs, "Not interested"
and already-applied jobs are always skipped.

**Gotcha:** an unquoted `#` in `.env` starts a comment: `c#` silently cut the exclude list to
15 keywords. List values are quoted now.

## Use

```bash
npm run naukri:apply                          # dry run: what would be applied
npm run naukri:apply -- --job 011226032834    # apply to one job
npm run naukri:apply -- --live --limit 2      # real batch, max 2
```
API: `POST /api/v1/naukri/jobs/:jobId/apply`, `POST /api/v1/naukri/apply/run {dryRun, limit}`,
`GET /api/v1/naukri/applications`. UI: job modal → **Apply now** → confirm → result + Q&A.

Daily auto-apply: `NAUKRI_APPLY_CRON_ENABLED=true` + `NAUKRI_APPLY_DRY_RUN=false` (09:45 IST, emails a summary).

## Applied tab (frontend)

- `GET /api/v1/naukri/applications/jobs?status=` → jobs with `apply_status` applied/manual/failed,
  each joined with its **latest** application (`app_status`, `app_qa`, `app_message`, `app_created_at`),
  plus `counts` and Naukri's **quota** (`dailyQuota/dailyApplied/monthlyQuota/monthlyApplied`, read
  from the newest apply response's `quotaDetails`; includes applies made directly on naukri.com).
- UI: green "Applied" tab after the cluster tabs → quota meters, status chips (All / Applied /
  Needs manual apply / Failed) with counts, search, "Recently applied" sort; cards show
  "Applied 5 min ago"; the modal shows the application result + every Q&A that was sent.
- First real apply (Smartags) confirmed the direct-apply response:
  `jobs[0] = { status: 200, message: "You have successfully applied to this job." }`.
