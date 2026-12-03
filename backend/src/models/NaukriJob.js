'use strict';

const db = require('../config/database');

const COLUMNS = [
  'job_id', 'title', 'company_name', 'company_id', 'company_rating', 'company_reviews', 'reviews_url',
  'cluster_id', 'experience_min', 'experience_max', 'experience_label', 'salary_label', 'location',
  'vacancy', 'skills', 'description', 'jd_url', 'logo_url',
  'is_company_apply', 'company_apply_url', 'has_questionnaire', 'is_walkin', 'posted_at',
  'match_score', 'match_details', 'match_scored_at',
];

// Columns refreshed when a job is seen again (apply_status etc. are kept).
const UPDATE_ON_DUP = COLUMNS.filter((c) => c !== 'job_id' && c !== 'cluster_id')
  .map((c) => `${c} = VALUES(${c})`)
  .concat('last_seen_at = CURRENT_TIMESTAMP')
  .join(', ');

const NaukriJobModel = {
  /**
   * Insert new jobs / refresh existing ones (apply_status is kept).
   * Returns { inserted, updated }.
   */
  upsertMany: async (jobs) => {
    if (!jobs.length) return { inserted: 0, updated: 0 };
    const [existing] = await db.getPool().query(
      'SELECT job_id FROM naukri_jobs WHERE job_id IN (?)', [jobs.map((j) => j.job_id)]
    );
    const values = jobs.map((j) => COLUMNS.map((c) => j[c] ?? null));
    // pool.query (not execute) for the bulk `VALUES ?` expansion
    await db.getPool().query(
      `INSERT INTO naukri_jobs (${COLUMNS.join(', ')}) VALUES ? ON DUPLICATE KEY UPDATE ${UPDATE_ON_DUP}`,
      [values]
    );
    return { inserted: jobs.length - existing.length, updated: existing.length };
  },

  /** Delete jobs that were never applied to (used for blocked companies). */
  deleteUnapplied: async (ids) => {
    if (!ids.length) return 0;
    const [res] = await db.getPool().query(
      "DELETE FROM naukri_jobs WHERE job_id IN (?) AND apply_status IN ('new', 'skipped')", [ids]
    );
    return res.affectedRows;
  },

  findByIds: async (ids) => {
    if (!ids.length) return [];
    const [rows] = await db.getPool().query('SELECT * FROM naukri_jobs WHERE job_id IN (?)', [ids]);
    return rows;
  },

  findAll: async ({ limit, offset, status, search }) => {
    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND apply_status = ?'; params.push(status); }
    if (search) {
      where += ' AND (title LIKE ? OR company_name LIKE ? OR skills LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const [{ cnt }] = await db.query(`SELECT COUNT(*) AS cnt FROM naukri_jobs ${where}`, params);
    const rows = await db.query(
      `SELECT * FROM naukri_jobs ${where}
       ORDER BY match_score DESC, posted_at DESC LIMIT ${db.sqlInt(limit)} OFFSET ${db.sqlInt(offset)}`,
      params
    );
    return { rows, total: cnt };
  },

  /** Every saved job (for the UI tabs), best match first. */
  findAllStored: () => db.query('SELECT * FROM naukri_jobs ORDER BY match_score DESC, posted_at DESC'),

  findById: async (jobId) => {
    const rows = await db.query('SELECT * FROM naukri_jobs WHERE job_id = ?', [jobId]);
    return rows[0] || null;
  },

  /** All jobs (for re-scoring). */
  findAllForScoring: ({ onlyMissing = false } = {}) =>
    db.query(`SELECT * FROM naukri_jobs${onlyMissing ? ' WHERE match_score IS NULL' : ''}`),

  /** Bulk update scores: [{ job_id, match_score, match_details, match_scored_at }]. */
  updateScores: async (rows) => {
    for (const r of rows) {
      await db.query(
        'UPDATE naukri_jobs SET match_score = ?, match_details = ?, match_scored_at = ? WHERE job_id = ?',
        [r.match_score, r.match_details, r.match_scored_at, r.job_id]
      );
    }
    return rows.length;
  },

  setApplyStatus: async (jobId, { status, message }) => {
    await db.query(
      `UPDATE naukri_jobs SET apply_status = ?, apply_message = ?,
         applied_at = IF(? = 'applied', CURRENT_TIMESTAMP, applied_at)
       WHERE job_id = ?`,
      [status, message?.slice(0, 1000) ?? null, status, jobId]
    );
  },
};

module.exports = NaukriJobModel;
