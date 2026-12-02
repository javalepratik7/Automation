'use strict';

/**
 * Daily applications report: how many jobs were applied to today (local date in
 * NAUKRI_CRON_TIMEZONE), which ones, and Naukri's own daily quota counter.
 */
const config = require('../config/env');
const logger = require('../utils/logger');
const { sendMail } = require('../utils/mailer');
const NaukriApplicationModel = require('../models/NaukriApplication');

const tz = () => config.naukri.cronTimezone;
const localDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: tz() }); // YYYY-MM-DD
const localTime = (d) => new Date(d).toLocaleTimeString('en-IN', { timeZone: tz(), hour: 'numeric', minute: '2-digit' });
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Returns {
 *   date, applied, manual, failed, total,
 *   jobs: [{ time, title, company, status, via, message, url }],
 *   naukriQuota: { dailyApplied, dailyQuota, asOf } | null   (only if updated today)
 * }
 */
const getTodayReport = async () => {
  // One row per job: its latest attempt today (a failed try followed by a successful
  // re-apply counts as applied, not as both)
  const seen = new Set();
  const rows = (await NaukriApplicationModel.findToday(tz())).filter((r) => !seen.has(r.job_id) && seen.add(r.job_id));
  const count = (s) => rows.filter((r) => r.status === s || (s === 'applied' && r.status === 'unverified')).length;

  // Naukri's counter includes applies made on naukri.com; only meaningful if from today
  const quota = await NaukriApplicationModel.latestQuota();
  const quotaToday = quota && localDate(new Date(quota.asOf)) === localDate() ? quota : null;

  return {
    date: localDate(),
    applied: count('applied'),
    manual: count('manual'),
    failed: count('failed'),
    total: rows.length,
    jobs: rows.map((r) => ({
      time: localTime(r.created_at),
      title: r.title,
      company: r.company_name,
      status: r.status === 'unverified' ? 'applied' : r.status,
      via: r.triggered_by === 'auto' ? 'auto-apply' : 'manual',
      questions: Array.isArray(r.qa) ? r.qa.length : 0,
      message: r.message,
      url: r.jd_url,
    })),
    naukriQuota: quotaToday
      ? { dailyApplied: quotaToday.dailyApplied, dailyQuota: quotaToday.dailyQuota, asOf: localTime(quotaToday.asOf) }
      : null,
  };
};

/** Email today's report to ALERT_EMAIL_TO. */
const sendDailyReport = async () => {
  const r = await getTodayReport();
  const to = config.email.alertTo;
  if (!to) {
    logger.warn('[daily-report] ALERT_EMAIL_TO not set, report not emailed');
    return { report: r, sent: false };
  }

  const prettyDate = new Date().toLocaleDateString('en-IN', { timeZone: tz(), weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const quotaLine = r.naukriQuota
    ? `Naukri counter: ${r.naukriQuota.dailyApplied}/${r.naukriQuota.dailyQuota} today (incl. applies on naukri.com, as of ${r.naukriQuota.asOf})`
    : 'Naukri counter: not available (no apply through NaukriBot today)';
  const statusColor = { applied: '#059669', manual: '#b45309', failed: '#dc2626' };
  const td = 'border:1px solid #e5e7eb;padding:6px 8px';

  const html = `
    <div style="font-family:sans-serif;font-size:14px;color:#171a2e">
      <h2 style="margin:0 0 4px">📊 ${r.applied} job${r.applied === 1 ? '' : 's'} applied today</h2>
      <p style="margin:0 0 12px;color:#6b7280">${prettyDate}</p>
      <p style="margin:0 0 4px">✅ Applied: <b>${r.applied}</b> &nbsp; ✋ Needs manual apply: <b>${r.manual}</b> &nbsp; ❌ Failed: <b>${r.failed}</b></p>
      <p style="margin:0 0 16px;color:#4b5172">${escapeHtml(quotaLine)}</p>
      ${r.jobs.length ? `
      <table style="border-collapse:collapse;font-size:13px">
        <tr style="background:#f4f5fb"><th style="${td}">Time</th><th style="${td}">Job</th><th style="${td}">Company</th><th style="${td}">Status</th><th style="${td}">Via</th></tr>
        ${r.jobs.map((j) => `<tr>
          <td style="${td}">${escapeHtml(j.time)}</td>
          <td style="${td}">${j.url ? `<a href="${escapeHtml(j.url)}">${escapeHtml(j.title)}</a>` : escapeHtml(j.title)}</td>
          <td style="${td}">${escapeHtml(j.company)}</td>
          <td style="${td};color:${statusColor[j.status] || '#171a2e'}"><b>${escapeHtml(j.status)}</b></td>
          <td style="${td}">${escapeHtml(j.via)}</td></tr>`).join('')}
      </table>` : '<p>No applications today.</p>'}
    </div>`;

  const text = [
    `${r.applied} job(s) applied today (${r.date})`,
    `Applied: ${r.applied} | Needs manual apply: ${r.manual} | Failed: ${r.failed}`,
    quotaLine,
    '',
    ...r.jobs.map((j) => `${j.time}  ${j.status.toUpperCase().padEnd(7)} ${j.title} @ ${j.company} (${j.via})`),
  ].join('\n');

  const sent = await sendMail({ to, subject: `📊 Naukri: ${r.applied} job${r.applied === 1 ? '' : 's'} applied today (${prettyDate})`, text, html });
  logger.info(`[daily-report] ${r.date}: applied=${r.applied} manual=${r.manual} failed=${r.failed} emailed=${sent}`);
  return { report: r, sent };
};

module.exports = { getTodayReport, sendDailyReport };
