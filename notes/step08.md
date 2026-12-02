# Step 8: Naukri auth hardening + dashboard check

## Findings (2 Dec, 23:20)
- Password login: `POST /central-login-services/v1/login` returned **401 "Invalid credentials"**, then
  **406 "reCaptcha is required"** (validationErrors, customErrorCode 400005). Naukri now wants a captcha
  for scripted logins on this account, so automated password login can't be relied on (and captchas are
  not bypassed). The login headers now match naukri.com (`appid: 121`, `systemid: jobseeker`), same as the
  reference client naukri-ninja.
- Dashboard: `GET /cloudgateway-mynaukri/resman-aggregator-services/v2/users/self/dashboard`
  (`appid: 135`, `clientid: m0b5`, `systemid: jobseeker`, Bearer) works with the access token:
  profileViewCount 15, totalSearchAppearancesCount 42, pc (completeness) 100, mod_dt (profile last
  updated), rawCtc 5.0, expectedCtc 8 lacs, rawTotalExperience 2.03, jbSearchStatus "Actively searching",
  preferred locations. These match `applyProfile.js`.

## Changes
- `naukriClient.getAccessToken()`: login → on failure **back off 6 h** (no retries that worsen the
  captcha/lock) → email alert (captcha-specific when Naukri asks for one) → fall back to
  `NAUKRI_ACCESS_TOKEN` while it's valid.
- `src/utils/stateStore.js`: tiny persisted state (`backend/.state.json`, git-ignored) shared by the
  server and all CLI scripts: login back-off + alert throttle (was in-memory per process).
- Error messages include Naukri's `validationErrors` (e.g. "Not Acceptable: reCaptcha is required").
- `applyProfile.preferredCities` now matches the Naukri profile (adds Ahmedabad, Delhi/NCR).

## Open problem
Access tokens live 1 hour. Without captcha-free login, daily jobs need a fresh token. Options:
capture the browser's token-refresh request (uses the `nauk_rt` cookie), or paste a token daily.

Reset the login back-off manually: delete `naukriLogin` from `backend/.state.json`.
