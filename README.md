# Naukri

A job portal built step by step.

- **Backend:** Node.js + Express 5 (REST API), MySQL 8 via `mysql2` (raw SQL, connection pool)
- **Frontend:** React 19 + Vite + React Router 7 + axios
- **Step notes:** one file per step in [notes/](notes/)

## Progress

- [x] **Step 1:** Skeleton: layered backend, MySQL pool, health check, migration runner, React app wired to the API ([notes/step01.md](notes/step01.md))
- [x] **Step 2:** Daily 09:30 Naukri profile-update cron (node-cron), auto-login for fresh token, run log in MySQL, manual run endpoint + script, failure email alerts ([notes/step02.md](notes/step02.md))
- [x] **Step 3:** Fetch Naukri recommended jobs (all clusters), shared Naukri client with token cache, `naukri_jobs` table with upsert ([notes/step03.md](notes/step03.md))
- [x] **Step 4:** Jobs UI: cluster tabs, search/filters/sort, job cards, details modal, "Not interested", dark mode ([notes/step04.md](notes/step04.md))
- [x] **Step 5:** Apply to jobs: Naukri apply + chatbot questionnaire flow, resume-based positive answers, manual Apply button, auto-apply batch with rules/daily limit/dry run, applications log ([notes/step05.md](notes/step05.md))
- [x] **Step 6:** OpenAI fallback for recruiter questions the rules can't answer (validated against options), throttled email alerts for key/credit/model/outage problems, daily key check ([notes/step06.md](notes/step06.md))
- [x] **Step 7:** Recruiter-optimised answer engine: intent classifier, one fact sheet, CTC units + budget fit, recruiter-preferred options, consistent notice/offer answers, test suite ([notes/step07.md](notes/step07.md))
- [x] **Step 8:** Auth hardening: login back-off + captcha alert + token fallback, persisted state, dashboard API check ([notes/step08.md](notes/step08.md))
- [x] **Step 9:** Bulk apply within Naukri's 50/day quota (stops on quota/auth), resume match score, best-match-first ordering, match badges/sort/filter in UI ([notes/step09.md](notes/step09.md))
- [ ] Step 10

## Project structure

```
Naukri/
├── backend/
│   ├── server.js               # bootstrap: DB check → listen → graceful shutdown
│   ├── database/
│   │   ├── migrate.js          # npm run migrate
│   │   └── migrations/         # 001_xxx.sql, 002_xxx.sql ...
│   ├── scripts/                # one-off scripts (npm run naukri:update)
│   └── src/
│       ├── app.js              # express app: middlewares + routes
│       ├── config/             # env.js, database.js (pool, query, withTransaction)
│       ├── routes/             # URL → controller (mounted at /api/v1)
│       ├── controllers/        # req/res only
│       ├── services/           # business logic
│       ├── models/             # SQL queries
│       ├── validations/        # request validation rules
│       ├── jobs/               # cron jobs, started by server.js
│       ├── middlewares/        # errorHandler, notFound, (auth later)
│       └── utils/              # logger, response helpers, AppError
├── frontend/
│   └── src/
│       ├── main.jsx / App.jsx  # providers / routes
│       ├── services/api.js     # axios instance
│       ├── components/  pages/  hooks/  context/
└── notes/
```

## MySQL setup (once)

```sql
-- sudo mysql   (or: mysql -u root -p)
CREATE DATABASE naukri CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'naukri'@'localhost' IDENTIFIED BY 'YOUR_PASSWORD';
CREATE USER 'naukri'@'127.0.0.1' IDENTIFIED BY 'YOUR_PASSWORD';
GRANT ALL PRIVILEGES ON naukri.* TO 'naukri'@'localhost';
GRANT ALL PRIVILEGES ON naukri.* TO 'naukri'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Then put the password in `backend/.env` (`DB_PASSWORD=`).

## Run

```bash
# backend  → http://localhost:5000
cd backend
cp .env.example .env      # already done once; edit DB_PASSWORD
npm install
npm run migrate
npm run dev

# frontend → http://localhost:5173
cd frontend
npm install
npm run dev
```

Health check: `curl http://localhost:5000/api/v1/health`

## API response shape

```json
{ "success": true,  "message": "...", "data": { } }
{ "success": false, "message": "...", "errors": [ ] }
{ "success": true,  "message": "...", "data": [ ], "meta": { "total": 0, "page": 1, "limit": 10, "totalPages": 0 } }
```
