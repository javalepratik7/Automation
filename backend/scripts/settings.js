'use strict';

// Manage the settings stored in the database (app_settings), see src/config/settings.js.
//
//   npm run settings -- list              show every stored setting (secrets masked)
//   npm run settings -- push              copy backend/.env into the DB (all but DB_*, NODE_ENV, PORT, APP_PASSWORD)
//   npm run settings -- push --dry-run    show what push would store
//   npm run settings -- set KEY VALUE     store / change one setting
//   npm run settings -- unset KEY         remove one setting
//
// A running server picks changes up on its next restart.
require('dotenv').config({ quiet: true });

const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { listSettings, setSetting, unsetSetting, isBootstrap, isSecret } = require('../src/config/settings');
const { closePool } = require('../src/config/database');

const mask = (name, value) => {
  if (!isSecret(name) || !value) return value.length > 70 ? `${value.slice(0, 67)}...` : value;
  return `${'*'.repeat(8)} (${value.length} chars)`;
};

const main = async () => {
  const [cmd, ...rest] = process.argv.slice(2);

  if (cmd === 'push') {
    const file = path.join(__dirname, '..', '.env');
    const all = dotenv.parse(fs.readFileSync(file));
    const entries = Object.entries(all).filter(([name]) => !isBootstrap(name));
    const skipped = Object.keys(all).filter(isBootstrap);
    if (rest.includes('--dry-run')) {
      console.table(entries.map(([name, value]) => ({ name, value: mask(name, value) })));
    } else {
      for (const [name, value] of entries) await setSetting(name, value);
    }
    console.log(`${rest.includes('--dry-run') ? 'Would store' : 'Stored'} ${entries.length} setting(s) from .env`);
    console.log(`Kept in the environment only: ${skipped.join(', ')}`);
    return;
  }

  if (cmd === 'set') {
    const [name, ...value] = rest;
    if (!name || !value.length) throw new Error('usage: npm run settings -- set KEY VALUE');
    if (isBootstrap(name)) throw new Error(`${name} must stay an environment variable`);
    await setSetting(name, value.join(' '));
    console.log(`Set ${name}. Restart the server to apply.`);
    return;
  }

  if (cmd === 'unset') {
    if (!rest[0]) throw new Error('usage: npm run settings -- unset KEY');
    await unsetSetting(rest[0]);
    console.log(`Removed ${rest[0]}. Restart the server to apply.`);
    return;
  }

  if (cmd === 'list' || !cmd) {
    const rows = await listSettings();
    console.table(rows.map((r) => ({
      name: r.name,
      value: mask(r.name, r.value),
      envOverride: process.env[r.name] !== undefined && process.env[r.name] !== r.value ? 'yes (.env differs)' : '',
    })));
    console.log(`${rows.length} setting(s) in the database`);
    return;
  }

  throw new Error(`unknown command "${cmd}" (list | push | set | unset)`);
};

main()
  .catch((err) => { console.error('Failed:', err.message); process.exitCode = 1; })
  .finally(() => closePool());
