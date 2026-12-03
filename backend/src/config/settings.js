'use strict';

/**
 * Settings stored in the database (app_settings table) instead of environment variables.
 *
 * Only what's needed to reach the database stays in the environment (BOOTSTRAP below).
 * Everything else can live in app_settings; at startup loadSettings() copies each row into
 * process.env (unless a real env var with that name is already set, so env/.env always
 * wins) and rebuilds the config. Changes take effect on the next restart.
 */
const db = require('./database');
const config = require('./env');
const logger = require('../utils/logger');

/** Never read from / written to the table: needed before the DB is reachable, or env-specific. */
const isBootstrap = (name) => /^(TARGET_)?DB_/.test(name) || ['NODE_ENV', 'PORT', 'APP_PASSWORD'].includes(name);

/** Names whose values are masked when listed. */
const isSecret = (name) => /PASS|SECRET|TOKEN|KEY$/.test(name) && !/KEY_SKILLS/.test(name);

// Names present in the database but overridden by a real env var at the last load
const overriddenByEnv = new Set();

const loadSettings = async () => {
  let rows;
  try {
    rows = await db.query('SELECT name, `value` FROM app_settings');
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') {
      logger.warn('[settings] app_settings table missing (run npm run migrate); using environment only');
      return { fromDb: 0, overridden: 0 };
    }
    throw err;
  }

  let fromDb = 0;
  let overridden = 0;
  for (const { name, value } of rows) {
    if (isBootstrap(name)) continue;
    if (process.env[name] === undefined) {
      process.env[name] = value;
      fromDb += 1;
    } else {
      overridden += 1;
      overriddenByEnv.add(name);
    }
  }
  config.rebuild();
  logger.info(`[settings] ${fromDb} setting(s) loaded from the database${overridden ? `, ${overridden} overridden by environment variables` : ''}`);
  return { fromDb, overridden };
};

const listSettings = () => db.query('SELECT name, `value`, updated_at FROM app_settings ORDER BY name');

const setSetting = (name, value) =>
  db.query(
    'INSERT INTO app_settings (name, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
    [name, String(value)]
  );

const unsetSetting = (name) => db.query('DELETE FROM app_settings WHERE name = ?', [name]);

/** Store a setting AND apply it to the running process now (no restart needed). */
const applySetting = async (name, value) => {
  await setSetting(name, value);
  process.env[name] = String(value);
  config.rebuild();
};

/** True when an env var / .env entry (not the DB) supplies this setting after a restart. */
const isOverriddenByEnv = (name) => overriddenByEnv.has(name);

module.exports = {
  loadSettings, listSettings, setSetting, unsetSetting, applySetting, isOverriddenByEnv, isBootstrap, isSecret,
};
