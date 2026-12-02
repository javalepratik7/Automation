# Step 6: OpenAI fallback for recruiter questions + key/credit alerts

## How answers are chosen now

1. **Rules** (`naukriAnswerService.js`, from `applyProfile.js` / Naukri prefill), as before.
2. Answers the rules only *guessed* (strategy `pitch`, `years-guess`, `first`, `first-non-negative`,
   `highest`, `positive-level`, `multi-positive`, or no answer at all) go to **OpenAI**: one call per job,
   with the resume summary (`applyProfile.resumeText`) as context. Prompt: positive answers, consistent with the resume.
3. AI answers are **validated**: choice answers must exactly match an offered option label (else rejected);
   text is trimmed to 100 chars. Rejected/missing → rule answer is kept.
4. If OpenAI fails → rule answers are used, and an alert email is sent.
Date-picker / file-upload questions are never sent to the AI → job is marked "Needs manual apply".

QA rows show `strategy: "ai"` for AI answers (visible in the Applied tab modal).

## Files
| File | Role |
|---|---|
| `src/services/aiAnswerService.js` | `answerWithAI(questions, job)`, `checkKey()`, error classification + alerts |
| `src/utils/alerts.js` | `sendAlert({ key, subject, lines, fix, cooldownHours })`: 1 email per key per 6h |
| `src/config/applyProfile.js` | `resumeText`: resume summary used as AI context |
| `src/jobs/naukriProfileJob.js` | after the 09:30 profile update: daily `checkKey()` |

`.env`: `OPENAI_ENABLED`, `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-5.4-mini`).

## Alerts (email to ALERT_EMAIL_TO)
| OpenAI response | Alert |
|---|---|
| 401 | key invalid, revoked or expired |
| 429 `insufficient_quota` | credit / quota exhausted |
| 429 other | rate limit |
| 403 | permission / region / project |
| 404 / `model_not_found` | model not available |
| 5xx | OpenAI outage |
| network error / timeout | can't reach OpenAI |

Sent when an apply needs the AI and when the daily key check fails. Throttle is in memory
(per process), so a CLI script run separately can email again.

**Gotcha:** `GET /v1/models` succeeds even with **zero credit**, so the key check must make a tiny
chat completion to detect `insufficient_quota`.

## Status on 2 Dec
Key valid, but the account had **no credit** (`insufficient_quota`); alert emails confirmed working.
Until credit is added, everything falls back to rule answers.

## Daily report (22:00)

- `npm run naukri:today [-- --email]`, cron `src/jobs/dailyReportJob.js` (`DAILY_REPORT_SCHEDULE=0 22 * * *`).
- `src/services/dailyReportService.js`: today's attempts (local date in `NAUKRI_CRON_TIMEZONE`),
  **one row per job = its latest attempt** (a failed try + successful re-apply counts once, as applied),
  plus Naukri's own counter (`quotaDetails.dailyApplied`, includes applies made on naukri.com) if it's from today.
- Fix: `latestQuota` must read the **last** raw step: jobs with questions report the quota on the second apply call.

## Verified 2 Dec
- Radio Button answers sent as option labels (`["Yes"]`) are accepted (Sketch Brahma: 8 questions, status 200).
- New rule: "Last working day / how soon can you join / joining date" → `Within 1 month` (was getting the pitch).
