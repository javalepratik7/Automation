'use strict';

// Copy every table (schema + rows, incl. schema_migrations) from the DB in DB_* to the DB in TARGET_DB_*.
// Used to seed a hosted DB (TiDB Cloud) from the local MySQL.
//
//   npm run db:copy             refuses if a target table already has rows
//   npm run db:copy -- --force  empties those target tables first
//
// TARGET_DB_HOST, TARGET_DB_PORT, TARGET_DB_USER, TARGET_DB_PASSWORD, TARGET_DB_NAME, TARGET_DB_SSL=true
require('dotenv').config({ quiet: true });

const mysql = require('mysql2/promise');
const config = require('../src/config/env');

const BATCH = 200;
const force = process.argv.includes('--force');

const t = process.env;
if (!t.TARGET_DB_HOST || !t.TARGET_DB_USER) {
  console.error('Set TARGET_DB_HOST, TARGET_DB_USER, TARGET_DB_PASSWORD, TARGET_DB_NAME (and TARGET_DB_SSL=true) in .env');
  process.exit(1);
}

const common = {
  timezone: '+00:00',
  charset: 'utf8mb4',
  dateStrings: true, // copy DATETIME/TIMESTAMP values verbatim
  // Read JSON columns as text so they are inserted back unchanged
  typeCast: (field, next) => (field.type === 'JSON' ? field.string('utf8') : next()),
};

const main = async () => {
  const src = await mysql.createConnection({
    ...common,
    host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password,
    database: config.db.name, allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval, ssl: config.db.ssl,
  });
  const dst = await mysql.createConnection({
    ...common,
    host: t.TARGET_DB_HOST, port: parseInt(t.TARGET_DB_PORT, 10) || 3306,
    user: t.TARGET_DB_USER, password: t.TARGET_DB_PASSWORD, database: t.TARGET_DB_NAME || 'naukri',
    ssl: t.TARGET_DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  });

  try {
    for (const c of [src, dst]) await c.query("SET time_zone = '+00:00'");
    await dst.query('SET FOREIGN_KEY_CHECKS = 0');

    const tables = (await src.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'"))[0].map((r) => Object.values(r)[0]);
    console.log(`Copying ${tables.length} tables: ${config.db.host}/${config.db.name} → ${t.TARGET_DB_HOST}/${t.TARGET_DB_NAME || 'naukri'}\n`);

    for (const table of tables) {
      const [[{ 'Create Table': ddl }]] = await src.query(`SHOW CREATE TABLE \`${table}\``);
      await dst.query(ddl.replace(/^CREATE TABLE/, 'CREATE TABLE IF NOT EXISTS'));

      const [[{ n: existing }]] = await dst.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
      if (existing > 0) {
        if (!force) throw new Error(`target table ${table} already has ${existing} rows (use --force to replace)`);
        await dst.query(`DELETE FROM \`${table}\``);
      }

      const [rows] = await src.query(`SELECT * FROM \`${table}\``);
      if (rows.length) {
        const cols = Object.keys(rows[0]);
        const colList = cols.map((c) => `\`${c}\``).join(', ');
        for (let i = 0; i < rows.length; i += BATCH) {
          const chunk = rows.slice(i, i + BATCH).map((r) => cols.map((c) => r[c]));
          await dst.query(`INSERT INTO \`${table}\` (${colList}) VALUES ?`, [chunk]);
        }
      }
      const [[{ n: copied }]] = await dst.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
      console.log(`  ${copied === rows.length ? '✔' : '✘'} ${table}: ${copied}/${rows.length} rows`);
    }
    await dst.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log('\nDone.');
  } finally {
    await src.end();
    await dst.end();
  }
};

main().catch((err) => { console.error('\nFailed:', err.message); process.exitCode = 1; });
