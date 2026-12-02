'use strict';

/**
 * Tiny persistent key/value store (backend/.state.json, git-ignored) for state that must
 * survive restarts and be shared by the server and CLI scripts: login back-off, alert
 * throttling. Synchronous and small on purpose.
 */
const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', '..', '.state.json');

const readAll = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
};

const get = (key, fallback = null) => readAll()[key] ?? fallback;

const set = (key, value) => {
  const all = readAll();
  if (value === null || value === undefined) delete all[key];
  else all[key] = value;
  try {
    fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
  } catch {
    // read-only FS: state just won't persist
  }
};

module.exports = { get, set };
