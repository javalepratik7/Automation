'use strict';

const mysql  = require('mysql2/promise');
const config = require('./env');
const logger = require('../utils/logger');

let pool = null;

/**
 * Return the singleton MySQL pool, creating it on first use.
 */
const getPool = () => {
  if (pool) return pool;

  pool = mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval,
    ssl: config.db.ssl,
    connectionLimit: config.db.connectionLimit,
    waitForConnections: true,
    queueLimit: 0,
    timezone: '+00:00',
    charset: 'utf8mb4',
  });

  // `timezone` above only affects how mysql2 converts JS Dates. Also put the
  // MySQL session in UTC so NOW()/CURRENT_TIMESTAMP agree with it.
  pool.pool.on('connection', (conn) => conn.query("SET time_zone = '+00:00'"));

  logger.info('MySQL connection pool created');
  return pool;
};

/**
 * Test database connectivity on startup.
 */
const testConnection = async () => {
  const conn = await getPool().getConnection();
  await conn.ping();
  conn.release();
  logger.info(`Connected to MySQL database: ${config.db.name}`);
};

/**
 * Execute a prepared statement and return rows (or the ResultSetHeader for writes).
 */
const query = async (sql, params = []) => {
  const [rows] = await getPool().execute(sql, params);
  return rows;
};

/**
 * Run `fn(conn)` inside a transaction. Commits on success, rolls back on error.
 *   await withTransaction(async (conn) => { await conn.execute(...); });
 */
const withTransaction = async (fn) => {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

const closePool = async () => {
  if (pool) {
    await pool.end();
    pool = null;
  }
};

/**
 * A non-negative integer safe to put straight into SQL (for LIMIT/OFFSET).
 * Placeholders don't work there everywhere: MySQL 8.0.22+ rejects numbers, TiDB rejects strings.
 */
const sqlInt = (n) => Math.max(0, Math.floor(Number(n)) || 0);

module.exports = { getPool, testConnection, query, withTransaction, closePool, sqlInt };
