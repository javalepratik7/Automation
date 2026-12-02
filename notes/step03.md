# Step 3: Fetch Naukri recommended jobs

## Files

| File | Role |
|------|------|
| `src/services/naukriClient.js` | shared: headers, login, **in-memory token cache** (reused until 5 min before expiry), `request()` with one re-login retry on 401 |
| `src/services/naukriJobService.js` | `fetchRecommended()` → normalise → `syncRecommended()` stores them |
| `src/models/NaukriJob.js` | bulk upsert (`INSERT ... VALUES ? ON DUPLICATE KEY UPDATE`), list, `setApplyStatus` |
| `database/migrations/002_create_naukri_jobs.sql` | `naukri_jobs`, PK = Naukri `jobId`, `apply_status` new/applied/skipped/failed |
| `scripts/naukriJobs.js` | `npm run naukri:jobs [-- cluster]`, prints a table |

`naukriService.js` (profile update) now uses `naukriClient` too.

## Naukri API

```
POST /jobapi/v2/search/recom-jobs
  gid: LOCATION,INDUSTRY,EDUCATION,FAREA_ROLE
  {"clusterId": null, "src": "recommClusterApi", "clusterSplitDate": {}, "searches": null}
→ { jobDetails: [...], recommendedClusters: [{clusterId, jobCount}] }
```

Clusters (`clusterId`): `null`/`RecoCID_recommended` ("Handpicked for you"), `apply`, `preference`, `similar_jobs`.

Useful job flags:
- `questionnaireIdPresent`: recruiter questions on apply (~60% of jobs)
- `companyApplyJob` / `companyApplyUrl`: applies on the company's own site, not Naukri

## Upsert notes

- `mysql2` `execute()` (prepared statements) can't expand `VALUES ?` / `IN (?)` with arrays; use `pool.query()` for those.
- On re-fetch, job details + `last_seen_at` refresh; `apply_status`, `cluster_id`, `first_seen_at` are kept.

## Endpoints

- `GET /api/v1/naukri/jobs/recommended?cluster=preference`: live fetch + store
- `GET /api/v1/naukri/jobs?status=new&search=node&page=1&limit=20`: stored jobs
