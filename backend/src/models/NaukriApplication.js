'use strict';

const db = require('../config/database');

const json = (v) => (v === undefined || v === null ? null : JSON.stringify(v));

/** Minutes `timezone` is ahead of UTC right now (Asia/Kolkata = 330). */
const tzOffsetMinutes = (timezone) => {
  const now = new Date();
  const local = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
  const utc = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
  return Math.round((local - utc) / 60000);
};
// created_at is UTC; this matches rows whose local date (in the timezone) is today
const TODAY_SQL = 'DATE(a.created_at + INTERVAL ? MINUTE) = DATE(UTC_TIMESTAMP() + INTERVAL ? MINUTE)';

const NaukriApplicationModel = {
  create: async ({ jobId, triggeredBy, status, hasQuestions, qa, message, raw, durationMs }) => {
    const result = await db.query(
      `INSERT INTO naukri_applications (job_id, triggered_by, status, has_questions, qa, message, raw, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [jobId, triggeredBy, status, hasQuestions ? 1 : 0, json(qa), message?.slice(0, 1000) ?? null, json(raw), durationMs ?? null]
    );
    return result.insertId;
  },

  /** Successful applications today, where "today" is in `timezone` (e.g. Asia/Kolkata). */
  countAppliedToday: async (timezone) => {
    const off = String(tzOffsetMinutes(timezone));
    const [{ cnt }] = await db.query(
      `SELECT COUNT(*) AS cnt FROM naukri_applications a
       WHERE a.status IN ('applied', 'unverified') AND ${TODAY_SQL}`,
      [off, off]
    );
    return cnt;
  },

  /** Every apply attempt made today (local date in `timezone`), newest first, with job info. */
  findToday: async (timezone) => {
    const off = String(tzOffsetMinutes(timezone));
    return db.query(
      `SELECT a.id, a.job_id, a.triggered_by, a.status, a.has_questions, a.qa, a.message, a.created_at,
              j.title, j.company_name, j.location, j.experience_label, j.jd_url
       FROM naukri_applications a JOIN naukri_jobs j ON j.job_id = a.job_id
       WHERE ${TODAY_SQL}
       ORDER BY a.id DESC`,
      [off, off]
    );
  },

  findAll: async ({ limit, offset, jobId }) => {
    const where = jobId ? 'WHERE a.job_id = ?' : '';
    const params = jobId ? [jobId] : [];
    const [{ cnt }] = await db.query(`SELECT COUNT(*) AS cnt FROM naukri_applications a ${where}`, params);
    const rows = await db.query(
      `SELECT a.id, a.job_id, a.triggered_by, a.status, a.has_questions, a.qa, a.message, a.duration_ms, a.created_at,
              j.title, j.company_name, j.jd_url
       FROM naukri_applications a JOIN naukri_jobs j ON j.job_id = a.job_id
       ${where} ORDER BY a.id DESC LIMIT ${db.sqlInt(limit)} OFFSET ${db.sqlInt(offset)}`,
      params
    );
    return { rows, total: cnt };
  },

  /**
   * Jobs we've tried to apply to (apply_status applied/manual/failed), each with its
   * latest application. Returns { rows, counts }.
   */
  findAppliedJobs: async ({ status } = {}) => {
    const statuses = ['applied', 'manual', 'failed'];
    const filter = statuses.includes(status) ? [status] : statuses;
    const rows = await db.query(
      `SELECT j.*,
              a.id            AS app_id,
              a.status        AS app_status,
              a.triggered_by  AS app_triggered_by,
              a.has_questions AS app_has_questions,
              a.qa            AS app_qa,
              a.message       AS app_message,
              a.created_at    AS app_created_at
       FROM naukri_jobs j
       -- latest application per job (derived table: TiDB doesn't allow subqueries in ON)
       LEFT JOIN (SELECT job_id, MAX(id) AS id FROM naukri_applications GROUP BY job_id) latest
         ON latest.job_id = j.job_id
       LEFT JOIN naukri_applications a ON a.id = latest.id
       WHERE j.apply_status IN (${filter.map(() => '?').join(', ')})
       ORDER BY COALESCE(a.created_at, j.applied_at, j.last_seen_at) DESC`,
      filter
    );
    const countRows = await db.query(
      `SELECT apply_status, COUNT(*) AS cnt FROM naukri_jobs
       WHERE apply_status IN ('applied', 'manual', 'failed') GROUP BY apply_status`
    );
    const counts = { applied: 0, manual: 0, failed: 0 };
    for (const r of countRows) counts[r.apply_status] = r.cnt;
    return { rows, counts };
  },

  /**
   * Naukri's apply quota from the most recent apply response that carried it.
   * Checks the LAST step (jobs with questions report the quota on the second apply call).
   */
  latestQuota: async () => {
    // Read in JS, not with a computed JSON path: an attempt that never reached Naukri (login
    // failed) has raw = [], and '$[-1]' is an invalid path (TiDB rejects it, failing the query).
    const rows = await db.query(
      'SELECT raw, created_at FROM naukri_applications WHERE raw IS NOT NULL ORDER BY id DESC LIMIT 50'
    );
    for (const row of rows) {
      const raw = typeof row.raw === 'string' ? JSON.parse(row.raw) : row.raw;
      const quota = Array.isArray(raw) && raw.length ? raw[raw.length - 1]?.response?.quotaDetails : null;
      if (quota) return { ...quota, asOf: row.created_at };
    }
    return null;
  },

  /** Candidates for auto-apply (filters that are easy in SQL; keyword rules run in JS). */
  /** Every job not applied yet (optionally retrying failed ones), newest first. */
  findPending: async ({ retryFailed = false } = {}) =>
    db.query(
      `SELECT * FROM naukri_jobs
       WHERE apply_status IN (${retryFailed ? "'new', 'failed'" : "'new'"})
         AND is_company_apply = 0
       ORDER BY match_score IS NULL, match_score DESC, posted_at DESC`
    ),

  /** Strong matches that can only be applied on the company's own site (for manual apply). */
  findCompanySiteMatches: ({ minScore = 75, limit = 10 } = {}) =>
    db.query(
      `SELECT job_id, title, company_name, match_score, company_apply_url, jd_url FROM naukri_jobs
       WHERE apply_status = 'new' AND is_company_apply = 1 AND match_score >= ?
       ORDER BY match_score DESC, posted_at DESC LIMIT ${db.sqlInt(limit)}`,
      [String(minScore)]
    ),

  findCandidates: async ({ postedWithinDays, maxMinExperience }) =>
    db.query(
      `SELECT * FROM naukri_jobs
       WHERE apply_status = 'new'
         AND is_company_apply = 0
         AND (posted_at IS NULL OR posted_at >= UTC_TIMESTAMP() - INTERVAL ? DAY)
         AND (experience_min IS NULL OR experience_min <= ?)
       ORDER BY match_score IS NULL, match_score DESC, posted_at DESC`,
      [String(postedWithinDays), String(maxMinExperience)]
    ),
};

module.exports = NaukriApplicationModel;
