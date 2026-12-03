'use strict';

/**
 * Minimal SQL migration runner.
 * Runs every database/migrations/*.sql file (sorted by name) that is not yet
 * recorded in the `schema_migrations` table, each inside a transaction.
 *
 *   npm run migrate
 *
 * Name files like: 001_create_users.sql, 002_create_jobs.sql ...
 */
require('dotenv').config();

const fs   = require('node:fs');
const path = require('node:path');
const mysql  = require('mysql2/promise');
const config = require('../src/config/env');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

const run = async () => {
  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval,
    ssl: config.db.ssl,
    multipleStatements: true,
  });

  await conn.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      run_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [doneRows] = await conn.query('SELECT name FROM schema_migrations');
  const done = new Set(doneRows.map((r) => r.name));

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const pending = files.filter((f) => !done.has(f));

  if (!pending.length) {
    console.log('No pending migrations.');
    await conn.end();
    return;
  }

  for (const file of pending) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    console.log(`→ ${file}`);
    // Note: DDL (CREATE/ALTER TABLE) auto-commits in MySQL, so keep one change per file.
    await conn.beginTransaction();
    try {
      await conn.query(sql);
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      console.error(`✗ ${file} failed: ${err.message}`);
      await conn.end();
      process.exit(1);
    }
  }

  console.log(`✓ Ran ${pending.length} migration(s).`);
  await conn.end();
};

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
