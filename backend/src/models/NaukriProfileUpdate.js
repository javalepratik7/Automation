'use strict';

const db = require('../config/database');

const NaukriProfileUpdateModel = {
  create: async ({ triggeredBy, status, authMethod, httpStatus, message, durationMs }) => {
    const result = await db.query(
      `INSERT INTO naukri_profile_updates
         (triggered_by, status, auth_method, http_status, message, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [triggeredBy, status, authMethod ?? null, httpStatus ?? null, message?.slice(0, 1000) ?? null, durationMs ?? null]
    );
    return result.insertId;
  },

  findAll: async ({ limit, offset }) => {
    const [{ cnt }] = await db.query('SELECT COUNT(*) AS cnt FROM naukri_profile_updates');
    // LIMIT/OFFSET as strings: mysql2 execute() rejects JS numbers for LIMIT on MySQL 8.0.22+
    const rows = await db.query(
      'SELECT * FROM naukri_profile_updates ORDER BY id DESC LIMIT ? OFFSET ?',
      [String(limit), String(offset)]
    );
    return { rows, total: cnt };
  },
};

module.exports = NaukriProfileUpdateModel;
