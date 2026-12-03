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
    const rows = await db.query(
      `SELECT * FROM naukri_profile_updates ORDER BY id DESC LIMIT ${db.sqlInt(limit)} OFFSET ${db.sqlInt(offset)}`
    );
    return { rows, total: cnt };
  },
};

module.exports = NaukriProfileUpdateModel;
