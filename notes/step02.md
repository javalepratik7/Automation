# Step 2: Daily Naukri profile update (cron)

Re-saves the profile's key skills every day at **09:30 IST** so the profile shows
as "recently updated" to recruiters.

## Files

| File | Role |
|------|------|
| `src/jobs/naukriProfileJob.js` | `node-cron` schedule (`NAUKRI_CRON_SCHEDULE`, tz `Asia/Kolkata`, `noOverlap`) |
| `src/jobs/index.js` | `startJobs()`, called by `server.js` after listen, stopped on shutdown |
| `src/services/naukriService.js` | login → fresh token → profile PUT → log row. `run()` never throws |
| `src/models/NaukriProfileUpdate.js` | insert / list `naukri_profile_updates` |
| `database/migrations/001_create_naukri_profile_updates.sql` | run log table |
| `scripts/naukriUpdate.js` | `npm run naukri:update` = run once now |

## The token problem

The `nauk_at` / Bearer token from the browser **expires 1 hour after login**
(`exp - iat = 3600`). A pasted token can't work for a job that runs tomorrow.
So with `NAUKRI_EMAIL` + `NAUKRI_PASSWORD` set, every run logs in first:

```
POST /central-login-services/v1/login  {username, password}
  → nauk_at (Set-Cookie or body.cookies[])
POST /cloudgateway-mynaukri/.../users/self/fullprofiles
  x-http-method-override: PUT
  Authorization: Bearer <nauk_at>
  {"profile":{"keySkills":"..."},"profileId":"..."}
```

Without credentials it falls back to `NAUKRI_ACCESS_TOKEN` (and fails with a clear
message once that has expired).

## Endpoints

- `POST /api/v1/naukri/profile-update/run`: run now
- `GET  /api/v1/naukri/profile-update/logs?page=1&limit=20`: run history

## Gotchas fixed in this step

- **MySQL 8 auth:** `caching_sha2_password` over non-TLS needs
  `allowPublicKeyRetrieval` (dev only: `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true`).
- **Time zones:** mysql2's `timezone: '+00:00'` only affects JS conversion; the
  MySQL session was still IST, so `CURRENT_TIMESTAMP` came back 5h30m off.
  Fixed with `SET time_zone = '+00:00'` on every new pool connection.

## Limits

- The cron only fires while `npm run dev` / `npm start` is running at 09:30.
  For always-on: `pm2 start server.js --name naukri`.

## Failure email alerts

When a run fails (login error, expired token, Naukri non-2xx, timeout, or the
run log can't be saved), `naukriService.run()` emails `ALERT_EMAIL_TO`.

- `src/utils/mailer.js`: nodemailer transporter (Gmail, port 465, TLS), `sendMail()` never throws, `verify()` checks the login
- SMTP settings live in `.env` (`SMTP_USER`, `SMTP_PASS` = Gmail **App Password**, `ALERT_EMAIL_TO`)
- `run()` returns `alertSent: true/false`

Check SMTP login without sending:
```bash
node -e "require('dotenv').config();require('./src/utils/mailer').verify().then(()=>console.log('OK'))"
```
