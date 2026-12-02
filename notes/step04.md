# Step 4: Jobs UI (tabs, cards, details modal)

## Backend additions
- Migration `003_add_naukri_job_details.sql`: `company_rating`, `company_reviews`, `reviews_url` (AmbitionBox), `vacancy`, `is_walkin`
- `PATCH /api/v1/naukri/jobs/:jobId/status` `{ "status": "skipped" | "new" }`: "Not interested" / undo
  (skipped jobs will be excluded from auto-apply)

## Frontend

| File | Role |
|------|------|
| `pages/JobsPage.jsx` | hero stats, cluster **tabs**, search, filter chips, sort, grid, modal state |
| `hooks/useRecommendedJobs.js` | live fetch per tab; per-tab session cache; `refresh()`; `updateJob()` patches all cached tabs |
| `components/jobs/JobCard.jsx` | card = one `<button>` (keyboard accessible) |
| `components/jobs/JobModal.jsx` | details; Esc / backdrop closes; body scroll lock; focus on close button |
| `components/jobs/JobBadges.jsx` | Easy apply / Questions / Company site / Walk-in / status |
| `components/jobs/CompanyLogo.jsx` | logo with initials fallback on broken images |
| `components/Icon.jsx` | inline SVG icon set |
| `utils/format.js` | `timeAgo`, `splitSkills` (deduped), `cleanText` (Naukri HTML → text), `isEasyApply` |

Tabs map to Naukri clusters: Handpicked (`RecoCID_recommended`, sent as `clusterId: null`),
From your applies (`apply`), Preferences (`preference`), Similar (`similar_jobs`).

Filters: Easy apply (no questionnaire, not company-site), Last 3 days, Rated 3.5+, Hide not interested.
Sort: newest / company rating / experience.

Design: Plus Jakarta Sans, indigo→violet gradient, CSS custom properties with automatic
dark mode (`prefers-color-scheme`), bottom-sheet modal on mobile.

## Gotchas
- `{0 && <X/>}` renders "0" in React; MySQL TINYINT flags come back as 0/1, so use `!!flag &&`.
- Naukri `tagsAndSkills` can contain duplicates ("CD,Cd") → duplicate React keys; dedupe case-insensitively.
- Naukri `jobDescription` contains raw `<br>`; parsed with `DOMParser` (never `dangerouslySetInnerHTML`).
