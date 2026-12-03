'use strict';

/**
 * Single-password protection for the API (the app is for one person).
 * Clients send `Authorization: Bearer <APP_PASSWORD>`. /health stays open for uptime checks.
 * APP_PASSWORD unset → no check (local development only; required when NODE_ENV=production).
 * Repeated wrong passwords from one IP are blocked for 15 minutes.
 */
const crypto = require('node:crypto');
const config = require('../config/env');
const logger = require('../utils/logger');
const { sendError } = require('../utils/response');

const MAX_FAILS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const fails = new Map(); // ip -> { count, until }

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const matches = (given) => crypto.timingSafeEqual(digest(given), digest(config.auth.password));

const requireAuth = (req, res, next) => {
  if (!config.auth.password || req.path === '/health' || req.path.startsWith('/health/')) return next();

  const now = Date.now();
  const entry = fails.get(req.ip);
  if (entry && entry.until > now && entry.count >= MAX_FAILS) {
    return sendError(res, 'Too many wrong passwords. Try again in 15 minutes.', 429);
  }

  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (token && matches(token)) {
    fails.delete(req.ip);
    return next();
  }

  if (token) {
    const e = entry && entry.until > now ? entry : { count: 0, until: now + WINDOW_MS };
    e.count += 1;
    fails.set(req.ip, e);
    logger.warn(`[auth] wrong password from ${req.ip} (${e.count}/${MAX_FAILS})`);
  }
  return sendError(res, 'Password required', 401);
};

module.exports = requireAuth;
