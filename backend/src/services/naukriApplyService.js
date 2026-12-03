'use strict';

/**
 * Applies to Naukri jobs.
 *
 * Protocol (naukri.com web app; confirmed against open-source clients naukri-ninja /
 * naukri-automation-tool and our own responses):
 *
 *  1. POST /cloudgateway-workflow/workflow-services/apply-workflow/v1/apply
 *       { strJobsarr: [jobId], flowtype: 'show', ... }
 *     → jobs[0].status === 200            applied (no recruiter questions)
 *     → jobs[0].questionnaire [...]        recruiter questions, NOT applied yet
 *     → no `jobs` in the response          already applied / not applicable
 *
 *  2. Same endpoint again with every answer:
 *       { strJobsarr: [jobId], applyData: { [jobId]: { answers: { [questionId]: answer } } } }
 *     answer = string for "Text Box", array of option LABELS for
 *     "Radio Button" / "List Menu" / "Check Box".
 *     → jobs[0].status === 200            applied
 *
 * The chatbot the website shows (botapi/v5/respond) only collects answers in the UI;
 * it does NOT submit the application. Success is ONLY jobs[0].status === 200.
 * Every Naukri response is stored in naukri_applications.raw.
 */
const config = require('../config/env');
const logger = require('../utils/logger');
const AppError = require('../utils/AppError');
const { sendMail } = require('../utils/mailer');
const NaukriClient = require('./naukriClient');
const NaukriJobService = require('./naukriJobService');
const { blockedBy, isBlocked } = require('./companyBlocklist');
const NaukriJobModel = require('../models/NaukriJob');
const NaukriApplicationModel = require('../models/NaukriApplication');
const { answerQuestion, isLowConfidence } = require('./naukriAnswerService');
const { rankJobs } = require('./jobMatchService');
const { answerWithAI, isEnabled: isAIEnabled } = require('./aiAnswerService');

const APPLY_PATH = '/cloudgateway-workflow/workflow-services/apply-workflow/v1/apply';
const APPLY_SRC = '----F-0-1---';
const CHOICE_TYPES = ['Radio Button', 'List Menu', 'Check Box'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randomBetween = (min, max) => min + Math.random() * (max - min);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, word) => new RegExp(`(^|[^a-z0-9])${escapeRe(word)}([^a-z0-9]|$)`, 'i').test(text || '');

let batchRunning = false;

// ---------------------------------------------------------------------------
// Questions → answers
// ---------------------------------------------------------------------------

const TYPE_MAP = [
  [/radio/i, 'radio'],
  [/list|menu|drop.?down/i, 'select'],
  [/check/i, 'multi'],
  [/text|area|number|numeric/i, 'text'],
  [/date|calendar/i, 'date'],
  [/file|upload/i, 'file'],
];
const mapType = (raw) => TYPE_MAP.find(([re]) => re.test(raw || ''))?.[1] || 'unknown';

/** Naukri questionnaire item → engine question. */
const toQuestion = (q, userPrefilled = {}) => {
  // Some questions come with options that are all empty strings → treat as free text
  // answerOptionsMetadata[key].preferred = the recruiter's preferred answer
  const meta = q.answerOptionsMetadata || {};
  const options = Object.entries(q.answerOption || {})
    .filter(([, label]) => String(label ?? '').trim() !== '')
    .map(([id, label]) => ({ id, label: String(label), preferred: meta[id]?.preferred === true }));
  return {
    questionId: String(q.questionId),
    text: q.questionName || '',
    rawType: q.questionType,
    type: options.length || !CHOICE_TYPES.includes(q.questionType) ? mapType(q.questionType) : 'text',
    category: q.category,
    options,
    prefill: userPrefilled[q.questionId]
      || (Array.isArray(q.prefillData) && q.prefillData.length ? q.prefillData.map((value) => ({ id: -1, value })) : null),
    maxLength: 100, // Naukri rejects longer text answers
    mandatory: q.isMandatory !== false,
  };
};

/**
 * Answer every question: rules first; questions the rules can't answer confidently go to
 * OpenAI (one call per job); if OpenAI fails, the rule answer is kept.
 * Returns { answers, qa, unanswerable }.
 *   answers: { [questionId]: string | string[] }  (Naukri applyData format)
 */
const buildAnswers = async (questionnaire, userPrefilled, job) => {
  const questions = questionnaire.map((raw) => toQuestion(raw, userPrefilled));
  const ruled = new Map(questions.map((q) => [q.questionId, answerQuestion(q, job)]));

  // Date pickers / file uploads can't be answered by text → never sent to the AI
  const weak = questions.filter((q) => !['date', 'file', 'unknown'].includes(q.type) && isLowConfidence(ruled.get(q.questionId)));
  const ai = weak.length && isAIEnabled() ? await answerWithAI(weak, job) : null;

  const answers = {};
  const qa = [];
  const unanswerable = [];
  for (const q of questions) {
    const a = ai?.get(q.questionId) || ruled.get(q.questionId);
    if (!a) {
      if (q.mandatory) unanswerable.push(q);
      continue;
    }
    const isChoice = ['radio', 'select', 'multi'].includes(q.type);
    answers[q.questionId] = isChoice ? a.text.map(String) : String(a.text.join(' ')).slice(0, q.maxLength);
    qa.push({
      questionId: q.questionId,
      question: q.text,
      type: q.rawType,
      answer: Array.isArray(answers[q.questionId]) ? answers[q.questionId].join(', ') : answers[q.questionId],
      strategy: a.strategy,
    });
  }
  return { answers, qa, unanswerable };
};

// ---------------------------------------------------------------------------
// Naukri call
// ---------------------------------------------------------------------------

const callApply = (job, applyData) =>
  NaukriClient.request(APPLY_PATH, {
    method: 'POST',
    referer: job.jd_url || '/',
    authHeader: (token) => `ACCESSTOKEN = ${token}`,
    headers: { appid: '121', systemid: 'jobseeker', 'x-requested-with': null },
    body: {
      strJobsarr: [job.job_id],
      ...(applyData ? { applyData } : {}),
      logstr: APPLY_SRC,
      flowtype: 'show',
      crossdomain: true,
      jquery: 1,
      rdxMsgId: '',
      chatBotSDK: true,
      mandatory_skills: [],
      optional_skills: [],
      applyTypeId: '107',
      closebtn: 'y',
      applySrc: APPLY_SRC,
      sid: '',
      mid: '',
    },
  });

/** Interpret one apply response. */
const readApplyResponse = (body, jobId) => {
  const jobResp = Array.isArray(body?.jobs) ? (body.jobs.find((j) => String(j.jobId) === String(jobId)) || body.jobs[0]) : null;
  const statusFromMap = body?.applyStatus?.[jobId];
  // 409001 = already applied (e.g. on naukri.com); also echoed in applyRedirectUrl's multiApplyResp
  const alreadyApplied = statusFromMap === 409001 || jobResp?.status === 409001
    || /multiApplyResp=[^&]*409001/.test(body?.applyRedirectUrl || '');
  return {
    jobResp,
    alreadyApplied,
    applied: jobResp?.status === 200 || statusFromMap === 200,
    questionnaire: jobResp?.questionnaire || [],
    message: jobResp?.message || body?.message || null,
    quota: body?.quotaDetails || null,
    noJobs: !jobResp,
  };
};

// ---------------------------------------------------------------------------
// Apply one job
// ---------------------------------------------------------------------------

/**
 * Apply to one stored job.
 *   triggeredBy: 'manual' | 'auto'
 * Returns { status: 'applied' | 'manual' | 'failed', message, qa, hasQuestions, quota }.
 */
const applyToJob = async (jobId, { triggeredBy = 'manual' } = {}) => {
  const job = await NaukriJobModel.findById(jobId);
  if (!job) throw new AppError('Job not found', 404);
  if (job.apply_status === 'applied') throw new AppError('Already applied to this job', 409);
  if (job.is_company_apply) throw new AppError('This job applies on the company website, not Naukri', 422);
  const blocked = blockedBy(job);
  if (blocked) throw new AppError(`Blocked: this job is from ${blocked} (your current employer / its brands). Never applied.`, 403);

  const started = Date.now();
  const raw = [];
  let qa = [];
  let hasQuestions = false;
  let status;
  let message;
  let quota = null;

  try {
    // Step 1: plain apply
    const first = await callApply(job);
    raw.push({ step: 'apply', response: first.body });
    const r1 = readApplyResponse(first.body, job.job_id);
    quota = r1.quota;

    if (r1.applied) {
      status = 'applied';
      message = r1.message || 'Applied';
    } else if (r1.alreadyApplied) {
      status = 'applied';
      message = 'Already applied on Naukri (409001)';
    } else if (r1.noJobs) {
      // Naukri returns no `jobs` when the job was already applied / is closed
      const text = JSON.stringify(first.body || {});
      status = /already/i.test(text) ? 'applied' : 'failed';
      message = status === 'applied' ? 'Already applied on Naukri' : `Naukri did not accept the apply: ${r1.message || text.slice(0, 200)}`;
    } else if (r1.questionnaire.length) {
      // Step 2: answer all questions and submit them through the same endpoint
      hasQuestions = true;
      const built = await buildAnswers(r1.questionnaire, first.body?.userPrefilledData || {}, job);
      qa = built.qa;

      if (built.unanswerable.length) {
        status = 'manual';
        message = `Needs manual apply: can't answer ${built.unanswerable.map((q) => `"${q.text}" (${q.rawType})`).join('; ')}`;
      } else {
        await sleep(randomBetween(1500, 3500)); // a person takes a moment to answer
        const second = await callApply(job, { [job.job_id]: { answers: built.answers } });
        raw.push({ step: 'apply:answers', request: built.answers, response: second.body });
        const r2 = readApplyResponse(second.body, job.job_id);
        quota = r2.quota || quota;

        if (r2.applied) {
          status = 'applied';
          message = `${r2.message || 'Applied'} (answered ${qa.length} question${qa.length === 1 ? '' : 's'})`;
        } else {
          status = 'failed';
          message = r2.questionnaire.length
            ? `Naukri asked the questions again: answers not accepted${r2.message ? ` (${r2.message})` : ''}`
            : `Naukri did not confirm: ${r2.message || `job status ${r2.jobResp?.status ?? 'missing'}`}`;
        }
      }
    } else {
      status = 'failed';
      message = `Naukri did not confirm: ${r1.message || `job status ${r1.jobResp?.status ?? 'missing'}`}`;
    }
  } catch (err) {
    status = 'failed';
    message = err.message;
    logger.error(`[naukri-apply] ${job.job_id} failed: ${err.message}`);
  }

  const durationMs = Date.now() - started;
  await NaukriApplicationModel.create({ jobId: job.job_id, triggeredBy, status, hasQuestions, qa, message, raw, durationMs });
  await NaukriJobModel.setApplyStatus(job.job_id, { status, message });

  logger.info(`[naukri-apply] ${job.job_id} "${job.title}" → ${status}: ${message}`);
  return { jobId: job.job_id, title: job.title, company: job.company_name, status, message, qa, hasQuestions, quota, durationMs };
};

// ---------------------------------------------------------------------------
// Auto-apply batch
// ---------------------------------------------------------------------------

/** Why a job is (not) eligible under the configured rules. */
const checkRules = (job, rules = config.apply) => {
  const haystack = `${job.title} ${job.skills || ''}`;
  if (rules.includeKeywords.length && !rules.includeKeywords.some((k) => hasWord(haystack, k))) {
    return { ok: false, reason: 'no include keyword in title/skills' };
  }
  const excluded = rules.excludeKeywords.find((k) => hasWord(job.title, k));
  if (excluded) return { ok: false, reason: `title contains "${excluded}"` };
  return { ok: true, reason: null };
};

const NAUKRI_DAILY_QUOTA_DEFAULT = 50;

/**
 * Applications Naukri will still accept today. Naukri's counter (quotaDetails) includes
 * applies made on naukri.com, so it's preferred over our own count when it's from today.
 */
const naukriQuotaLeft = async () => {
  const tz = config.naukri.cronTimezone;
  const quota = await NaukriApplicationModel.latestQuota();
  const isToday = quota && new Date(quota.asOf).toLocaleDateString('en-CA', { timeZone: tz }) === new Date().toLocaleDateString('en-CA', { timeZone: tz });
  if (isToday) {
    return { left: Math.max(0, quota.dailyQuota - quota.dailyApplied), dailyQuota: quota.dailyQuota, dailyApplied: quota.dailyApplied, source: 'naukri' };
  }
  const ours = await NaukriApplicationModel.countAppliedToday(tz);
  return { left: Math.max(0, NAUKRI_DAILY_QUOTA_DEFAULT - ours), dailyQuota: NAUKRI_DAILY_QUOTA_DEFAULT, dailyApplied: ours, source: 'estimate' };
};

const isAuthFailure = (msg = '') => /\b401\b|expired|unauthori[sz]ed|invalid token|no naukri credentials|login failed/i.test(msg);
const isQuotaFailure = (msg = '') => /quota|daily limit|limit (reached|exceeded)|maximum.*appl/i.test(msg);

/**
 * Apply in bulk.
 *   all:         ignore keyword / experience / age rules (every pending job in the DB)
 *   retryFailed: also retry jobs whose last apply failed
 *   sync:        fetch the configured clusters from Naukri first
 *   limit:       max applications this run (default: cron → NAUKRI_APPLY_DAILY_LIMIT; all → Naukri quota)
 *   dryRun:      only report what would be applied
 *   onProgress:  (event) => void, for CLI progress output
 *
 * Always capped by Naukri's daily quota (50) and stops early when Naukri reports the quota
 * is used up or the token stops working.
 */
const runBatch = async ({
  triggeredBy = 'auto', dryRun = config.apply.dryRun, limit, all = false, retryFailed = false, sync = true,
  minScore = all ? 0 : config.apply.minMatchScore, onProgress = () => {},
} = {}) => {
  if (batchRunning) throw new AppError('An auto-apply run is already in progress', 409);
  batchRunning = true;
  const started = Date.now();

  try {
    const rules = config.apply;
    const fetchErrors = [];
    if (sync) {
      for (const cluster of rules.clusters) {
        try {
          await NaukriJobService.syncRecommended({ clusterId: cluster === 'RecoCID_recommended' ? null : cluster });
        } catch (err) {
          fetchErrors.push(`${cluster}: ${err.message}`);
        }
      }
      if (fetchErrors.length === rules.clusters.length && !all) {
        throw new AppError(`Could not fetch any jobs: ${fetchErrors.join('; ')}`, 502);
      }
    }

    // Jobs stored before scoring existed / not in today's fetch: score them so they rank correctly
    await NaukriJobService.rescoreAll({ onlyMissing: true });

    const appliedToday = await NaukriApplicationModel.countAppliedToday(config.naukri.cronTimezone);
    const quota = await naukriQuotaLeft();
    // Explicit --limit wins; --all is only capped by Naukri; rules mode: per-run limit within the daily limit
    const ourCap = limit ?? (all ? Infinity : Math.max(0, Math.min(rules.perRunLimit, rules.dailyLimit - appliedToday)));
    const remaining = Math.max(0, Math.min(ourCap, quota.left));

    let candidates;
    let checked;
    if (all) {
      // --all ignores the keyword rules but NEVER the company blocklist
      candidates = (await NaukriApplicationModel.findPending({ retryFailed })).filter((job) => !isBlocked(job));
      checked = candidates.map((job) => ({ job, ok: true, reason: null }));
    } else {
      candidates = (await NaukriApplicationModel.findCandidates({
        postedWithinDays: rules.postedWithinDays,
        maxMinExperience: rules.maxMinExperience,
      })).filter((job) => !isBlocked(job));
      checked = candidates.map((job) => ({ job, ...checkRules(job, rules) }));
    }
    // Best resume match first (score stored when the job was fetched), so today's quota goes to the strongest fits
    const ranked = rankJobs(checked.filter((c) => c.ok).map((c) => c.job));
    const eligible = ranked.filter((j) => j.match.score >= minScore);
    const belowScore = ranked.filter((j) => j.match.score < minScore);
    const selected = eligible.slice(0, remaining);
    const summary = (j) => ({
      jobId: j.job_id, title: j.title, company: j.company_name, experience: j.experience_label,
      hasQuestions: !!j.has_questionnaire, score: j.match?.score ?? null,
    });

    const result = {
      dryRun,
      mode: all ? 'all' : 'rules',
      appliedToday,
      dailyLimit: all ? null : rules.dailyLimit,
      naukriQuota: quota,
      candidates: candidates.length,
      eligible: eligible.length,
      selected: selected.map(summary),
      minScore,
      rejected: [
        ...belowScore.map((j) => ({ ...summary(j), reason: `match ${j.match.score}% < ${minScore}%` })),
        ...checked.filter((c) => !c.ok).map((c) => ({ ...summary(c.job), reason: c.reason })),
      ].slice(0, 50),
      fetchErrors,
      results: [],
      stoppedBecause: null,
      // Good matches the bot can't apply to (company website): worth applying by hand
      companySite: (await NaukriApplicationModel.findCompanySiteMatches({ minScore: 75 })).filter((j) => !isBlocked(j)).map((j) => ({
        jobId: j.job_id, title: j.title, company: j.company_name, score: j.match_score, url: j.jd_url || j.company_apply_url,
      })),
    };
    if (dryRun || !selected.length) {
      if (!selected.length && quota.left === 0) result.stoppedBecause = `Naukri daily quota used (${quota.dailyApplied}/${quota.dailyQuota})`;
      return result;
    }

    for (const [i, job] of selected.entries()) {
      if (i > 0) {
        const waitSec = randomBetween(rules.delayMinSec, rules.delayMaxSec);
        onProgress({ type: 'wait', seconds: Math.round(waitSec), next: job.title });
        await sleep(waitSec * 1000);
      }
      let r;
      try {
        r = { ...(await applyToJob(job.job_id, { triggeredBy })), score: job.match.score };
      } catch (err) {
        r = { jobId: job.job_id, title: job.title, company: job.company_name, status: 'failed', message: err.message };
      }
      result.results.push(r);
      onProgress({ type: 'result', index: i + 1, total: selected.length, ...r });

      // Stop conditions
      if (r.quota && r.quota.dailyApplied >= r.quota.dailyQuota) {
        result.stoppedBecause = `Naukri daily quota reached (${r.quota.dailyApplied}/${r.quota.dailyQuota})`;
        break;
      }
      if (r.status === 'failed' && isQuotaFailure(r.message)) {
        result.stoppedBecause = `Naukri refused: ${r.message}`;
        break;
      }
      if (r.status === 'failed' && isAuthFailure(r.message)) {
        result.stoppedBecause = `Naukri session problem, stopped to avoid failing every job: ${r.message}`;
        // the job wasn't really tried: put it back in the queue
        await NaukriJobModel.setApplyStatus(job.job_id, { status: 'new', message: null });
        break;
      }
    }

    await sendBatchSummary(result, Date.now() - started);
    return result;
  } finally {
    batchRunning = false;
  }
};

/** Email a summary of a live batch (only when something was attempted). */
const sendBatchSummary = async (result, durationMs) => {
  const to = config.email.alertTo;
  if (!to || !result.results.length) return;
  const count = (s) => result.results.filter((r) => r.status === s).length;
  const applied = count('applied');
  const problems = result.results.length - applied;
  const rows = result.results.map((r) =>
    `<tr><td style="border:1px solid #e5e7eb;padding:6px">${r.title || r.jobId}</td>
         <td style="border:1px solid #e5e7eb;padding:6px">${r.company || ''}</td>
         <td style="border:1px solid #e5e7eb;padding:6px"><b>${r.status}</b></td>
         <td style="border:1px solid #e5e7eb;padding:6px">${String(r.message || '').replace(/</g, '&lt;')}</td></tr>`).join('');

  await sendMail({
    to,
    subject: `${problems ? '⚠️' : '✅'} Naukri auto-apply: ${applied} applied${problems ? `, ${problems} need attention` : ''}`,
    text: result.results.map((r) => `${r.status.toUpperCase()}  ${r.title} @ ${r.company}: ${r.message}`).join('\n'),
    html: `<h3 style="font-family:sans-serif">Naukri auto-apply</h3>
      ${result.stoppedBecause ? `<p style="font-family:sans-serif;font-size:14px;color:#b45309"><b>Stopped early:</b> ${String(result.stoppedBecause).replace(/</g, '&lt;')}</p>` : ''}
      <p style="font-family:sans-serif;font-size:14px">${applied} applied · ${count('manual')} need manual apply ·
        ${count('failed')} failed · ${Math.round(durationMs / 1000)}s</p>
      <table style="border-collapse:collapse;font-family:sans-serif;font-size:13px">${rows}</table>`,
  });
};

const listApplications = (opts) => NaukriApplicationModel.findAll(opts);

/** Applied/manual/failed jobs with their latest application + counts and today's total. */
const listAppliedJobs = async ({ status } = {}) => {
  const { rows: raw, counts } = await NaukriApplicationModel.findAppliedJobs({ status });
  const { matchOf } = require('./jobMatchService');
  const rows = raw.map((j) => ({ ...j, match: matchOf(j) }));
  const [appliedToday, quota] = await Promise.all([
    NaukriApplicationModel.countAppliedToday(config.naukri.cronTimezone),
    NaukriApplicationModel.latestQuota(),
  ]);
  return {
    jobs: rows,
    counts: { ...counts, total: counts.applied + counts.manual + counts.failed, appliedToday },
    quota, // Naukri's own limits, e.g. { dailyQuota: 50, dailyApplied: 16, monthlyQuota, monthlyApplied, asOf }
  };
};

/**
 * "Apply today's jobs" from the UI (catch-up when the laptop was closed and the crons missed):
 * fetch fresh jobs, then apply to the best matches until today's NAUKRI_APPLY_DAILY_LIMIT (45)
 * is reached. Takes ~30 min (delays between applies), so it runs in the background and the
 * UI polls todayRunStatus().
 */
let todayRun = null;

const startTodayRun = async () => {
  if (batchRunning) throw new AppError('An apply run is already in progress (cron or manual)', 409);
  const tz = config.naukri.cronTimezone;
  const appliedToday = await NaukriApplicationModel.countAppliedToday(tz);
  const target = Math.max(0, config.apply.dailyLimit - appliedToday);
  if (target === 0) {
    throw new AppError(`Already applied to ${appliedToday} jobs today (daily limit ${config.apply.dailyLimit})`, 409);
  }

  const run = {
    state: 'running', phase: 'fetching', startedAt: new Date().toISOString(), finishedAt: null,
    appliedBefore: appliedToday, target, dryRun: config.apply.dryRun,
    total: null, done: 0, applied: 0, manual: 0, failed: 0, current: null, waitSec: null,
    results: [], stoppedBecause: null, error: null, fetchErrors: [],
  };
  todayRun = run;

  runBatch({
    triggeredBy: 'manual',
    limit: target,
    onProgress: (e) => {
      if (e.type === 'wait') {
        run.phase = 'waiting'; run.current = e.next; run.waitSec = e.seconds;
      } else if (e.type === 'result') {
        run.phase = 'applying'; run.total = e.total; run.done = e.index; run.waitSec = null;
        if (e.status === 'applied') run.applied += 1;
        else if (e.status === 'manual') run.manual += 1;
        else run.failed += 1;
        run.results.push({ jobId: e.jobId, title: e.title, company: e.company, status: e.status, message: e.message });
      }
    },
  })
    .then((r) => {
      run.total = r.dryRun ? r.selected.length : r.results.length;
      if (r.dryRun) run.results = r.selected.map((j) => ({ ...j, status: 'dry-run' }));
      run.stoppedBecause = r.stoppedBecause;
      run.fetchErrors = r.fetchErrors;
      run.state = 'done';
    })
    .catch((err) => {
      logger.error(`[naukri-apply] today's run failed: ${err.message}`);
      run.error = err.message;
      run.state = 'failed';
    })
    .finally(() => {
      run.phase = null; run.current = null; run.waitSec = null;
      run.finishedAt = new Date().toISOString();
    });

  return run;
};

const todayRunStatus = () => todayRun;

module.exports = {
  _internals: { buildAnswers, toQuestion }, applyToJob, runBatch, checkRules, listApplications, listAppliedJobs,
  isBatchRunning: () => batchRunning, startTodayRun, todayRunStatus,
};
