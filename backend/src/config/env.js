'use strict';

require('dotenv').config();

/**
 * App config, built from process.env. Values come from (first wins):
 *   1. real environment variables / .env
 *   2. the app_settings table (see config/settings.js), loaded at startup, then rebuild()
 *   3. the defaults below
 */
const build = () => ({
  server: {
    port: parseInt(process.env.PORT, 10) || 5000,
    env: process.env.NODE_ENV || 'development',
  },
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'naukri',
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME || 'naukri',
    connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT, 10) || 10,
    // Local dev only - see .env.example
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
    // TLS, required by hosted MySQL like TiDB Cloud (uses the system CA certificates)
    ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  },
  naukri: {
    cronEnabled: process.env.NAUKRI_CRON_ENABLED !== 'false',
    cronSchedule: process.env.NAUKRI_CRON_SCHEDULE || '30 9 * * *',
    cronTimezone: process.env.NAUKRI_CRON_TIMEZONE || 'Asia/Kolkata',
    email: process.env.NAUKRI_EMAIL || '',
    password: process.env.NAUKRI_PASSWORD || '',
    accessToken: process.env.NAUKRI_ACCESS_TOKEN || '',
    profileId: process.env.NAUKRI_PROFILE_ID || '',
    keySkills: process.env.NAUKRI_KEY_SKILLS || '',
    // Extra companies to never fetch / apply to (comma separated), on top of applyProfile.blockedCompanies
    blockedCompanies: (process.env.NAUKRI_BLOCKED_COMPANIES || '').split(',').map((s) => s.trim()).filter(Boolean),
  },
  apply: {
    cronEnabled: process.env.NAUKRI_APPLY_CRON_ENABLED === 'true',
    // One or more cron expressions separated by "|" (each = one fetch + apply run)
    cronSchedules: (process.env.NAUKRI_APPLY_CRON_SCHEDULES || process.env.NAUKRI_APPLY_CRON_SCHEDULE || '45 9 * * *')
      .split('|').map((s) => s.trim()).filter(Boolean),
    dryRun: process.env.NAUKRI_APPLY_DRY_RUN !== 'false',
    // Max applications per run, and per day across all runs (Naukri's own 50/day always applies too)
    perRunLimit: parseInt(process.env.NAUKRI_APPLY_PER_RUN_LIMIT, 10) || 15,
    dailyLimit: parseInt(process.env.NAUKRI_APPLY_DAILY_LIMIT, 10) || 45,
    clusters: (process.env.NAUKRI_APPLY_CLUSTERS || 'RecoCID_recommended,preference').split(',').map((s) => s.trim()).filter(Boolean),
    includeKeywords: (process.env.NAUKRI_APPLY_INCLUDE || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    excludeKeywords: (process.env.NAUKRI_APPLY_EXCLUDE || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    maxMinExperience: parseInt(process.env.NAUKRI_APPLY_MAX_MIN_EXP, 10) || 3,
    postedWithinDays: parseInt(process.env.NAUKRI_APPLY_POSTED_WITHIN_DAYS, 10) || 7,
    // Auto-apply skips jobs whose resume match is below this (0-100)
    minMatchScore: parseInt(process.env.NAUKRI_APPLY_MIN_MATCH_SCORE, 10) || 0,
    delayMinSec: parseInt(process.env.NAUKRI_APPLY_DELAY_MIN_SEC, 10) || 20,
    delayMaxSec: parseInt(process.env.NAUKRI_APPLY_DELAY_MAX_SEC, 10) || 60,
  },
  dailyReport: {
    enabled: process.env.DAILY_REPORT_ENABLED !== 'false',
    schedule: process.env.DAILY_REPORT_SCHEDULE || '0 22 * * *',
  },
  openai: {
    enabled: process.env.OPENAI_ENABLED !== 'false',
    apiKey: process.env.OPENAI_API_KEY || '',
    model: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
  },
  email: {
    service: process.env.SMTP_SERVICE || '',
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT, 10) || 465,
    secure: process.env.SMTP_SECURE !== 'false',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || process.env.SMTP_USER || '',
    alertTo: process.env.ALERT_EMAIL_TO || '',
  },
  auth: {
    // One password for the whole API (see middlewares/requireAuth.js)
    password: process.env.APP_PASSWORD || '',
  },
  cors: {
    allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  },
});

const config = build();

/** Re-read process.env into the SAME object (modules keep their reference to it). */
Object.defineProperty(config, 'rebuild', {
  enumerable: false,
  value: () => Object.assign(config, build()),
});

// Validate critical environment variables only in production
if (config.server.env === 'production') {
  const required = ['DB_PASSWORD', 'APP_PASSWORD'];
  for (const key of required) {
    if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
  }
}

module.exports = config;
