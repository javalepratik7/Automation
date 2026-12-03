'use strict';

/**
 * AI fallback for Naukri recruiter questions the rule engine can't answer confidently.
 * One OpenAI call per job (all weak questions together). Answers are validated:
 * choice answers must be one of the offered option labels, text is trimmed to 100 chars.
 *
 * On OpenAI errors (expired/invalid key, no credit, model removed, outage) an email
 * alert is sent (throttled) and the caller falls back to the rule answer.
 */
const config = require('../config/env');
const logger = require('../utils/logger');
const profile = require('../config/applyProfile');
const { sendAlert } = require('../utils/alerts');
const { expectedCtcLakhs } = require('./naukriAnswerService');

const URL = 'https://api.openai.com/v1/chat/completions';
const TIMEOUT_MS = 45_000;

const isEnabled = () => config.openai.enabled && Boolean(config.openai.apiKey);

/** OpenAI HTTP error → { kind, title, fix } */
const classify = (status, err = {}) => {
  const code = err.code || err.type || '';
  if (status === 401) return { kind: 'auth', title: 'OpenAI API key is invalid, revoked or expired', fix: 'Create a new key at platform.openai.com/api-keys and set OPENAI_API_KEY in backend/.env, then restart the backend.' };
  if (status === 429 && /insufficient_quota|billing/i.test(code + (err.message || ''))) return { kind: 'quota', title: 'OpenAI credit / quota exhausted', fix: 'Add credit or raise the usage limit at platform.openai.com/settings/organization/billing.' };
  if (status === 429) return { kind: 'rate', title: 'OpenAI rate limit hit', fix: 'Usually temporary. If it keeps happening, lower NAUKRI_APPLY_DAILY_LIMIT or raise the delays.' };
  if (status === 403) return { kind: 'forbidden', title: 'OpenAI refused the request (permission / region / project)', fix: 'Check the key\'s project permissions and model access at platform.openai.com.' };
  if (status === 404 || /model_not_found/i.test(code)) return { kind: 'model', title: `OpenAI model "${config.openai.model}" is not available`, fix: 'Set OPENAI_MODEL in backend/.env to a model your key can use (e.g. gpt-5.4-mini).' };
  if (status >= 500) return { kind: 'outage', title: `OpenAI server error (${status})`, fix: 'Usually temporary; nothing to do unless it continues.' };
  if (status === 400) return { kind: 'bad_request', title: 'OpenAI rejected the request (400)', fix: 'Likely a model/parameter mismatch. Check OPENAI_MODEL.' };
  return { kind: 'network', title: 'Could not reach OpenAI', fix: 'Check the internet connection of the machine running the backend.' };
};

const alertFailure = (info, detail, context) =>
  sendAlert({
    key: `openai:${info.kind}`,
    subject: `⚠️ NaukriBot: ${info.title}`,
    lines: [
      ['Problem', info.title],
      ['Details', String(detail).slice(0, 500)],
      ['Model', config.openai.model],
      ...(context ? [['While answering', context]] : []),
      ['Effect', 'Recruiter questions fall back to rule-based answers; jobs that need AI are marked "Needs manual apply".'],
    ],
    fix: info.fix,
  });

const SYSTEM_PROMPT = `You answer recruiter screening questions on Naukri.com job applications for the candidate below.
Think like the recruiter screening applicants: the goal is to get shortlisted, with answers that are
consistent with each other and with the candidate's stated facts.
Rules:
- Follow the "Status" facts exactly (notice period, serving notice, offer in hand, CTC, location).
- Skills / tools / relocation / work mode / shifts / travel questions: answer positively (Yes, confident).
- Negative-framed questions (career gap, backlogs, offer in hand, visa sponsorship, terminations): answer No.
- For questions with options, copy the answer EXACTLY from the given options (one option, or several for
  "Check Box" questions as a JSON array). If an option is marked preferred, choose it unless it contradicts a fact.
- Years-of-experience: a number only (e.g. "2"). Resume skills: 2 (Next.js/PostgreSQL/Redis/Docker: 1);
  skills not on the resume: 1.
- CTC: in the unit the question asks (lakhs → "8"; otherwise rupees per annum → "800000").
  For EXPECTED CTC use the "Expected CTC for this job" value given with the job, when present.
- Text answers: plain, specific, at most 100 characters, no quotes or emojis.
Respond with JSON only: {"answers":[{"questionId":"...","answer":"..." | ["..."]}]}

CANDIDATE RESUME:
${profile.resumeText}`;

/**
 * Ask OpenAI for answers.
 *   questions: [{ questionId, text, rawType, options: [{label}] }]
 *   job: { title, company_name }
 * Returns Map(questionId → { text: string[], strategy: 'ai' }) for the valid answers,
 * or null if the call failed (an alert has been sent).
 */
const answerWithAI = async (questions, job = {}) => {
  if (!isEnabled() || !questions.length) return null;

  const context = `${job.title || ''} @ ${job.company_name || ''}`.trim();
  // Same expected CTC as the rule-based answers (middle of the job's salary range)
  const expected = expectedCtcLakhs(job);
  const jobFacts = [
    `Job: ${context}`,
    job.salary_label ? `Salary shown on the job: ${job.salary_label}` : null,
    `Expected CTC for this job: ${expected} LPA (${Math.round(expected * 100000)} per annum)`,
  ].filter(Boolean).join('\n');
  const payload = questions.map((q) => ({
    questionId: q.questionId,
    question: q.text,
    type: q.rawType,
    ...(q.options.length ? { options: q.options.map((o) => (o.preferred ? `${o.label} (preferred)` : o.label)) } : {}),
  }));

  let res;
  let body;
  try {
    res = await fetch(URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.openai.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: config.openai.model,
        response_format: { type: 'json_object' },
        max_completion_tokens: 1500,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `${jobFacts}\nQuestions:\n${JSON.stringify(payload, null, 2)}` },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await res.json().catch(() => ({}));
  } catch (err) {
    const info = classify(0);
    logger.error(`[ai] ${info.title}: ${err.message}`);
    await alertFailure(info, err.message, context);
    return null;
  }

  if (!res.ok) {
    const info = classify(res.status, body?.error);
    logger.error(`[ai] ${info.title}: ${body?.error?.message || res.status}`);
    await alertFailure(info, body?.error?.message || `HTTP ${res.status}`, context);
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(body.choices?.[0]?.message?.content || '{}');
  } catch {
    logger.warn('[ai] response was not valid JSON');
    return null;
  }

  // Validate against the questions we asked
  const out = new Map();
  for (const item of parsed.answers || []) {
    const q = questions.find((x) => String(x.questionId) === String(item.questionId));
    if (!q) continue;
    const values = (Array.isArray(item.answer) ? item.answer : [item.answer])
      .map((v) => String(v ?? '').replace(/\s*\(preferred\)\s*$/i, '').trim())
      .filter(Boolean);
    if (!values.length) continue;

    if (q.options.length) {
      const labels = values
        .map((v) => q.options.find((o) => o.label.toLowerCase() === v.toLowerCase())?.label)
        .filter(Boolean);
      if (!labels.length) continue; // AI invented an option → reject
      out.set(q.questionId, { text: q.type === 'multi' ? labels : [labels[0]], strategy: 'ai' });
    } else {
      out.set(q.questionId, { text: [values.join(' ').slice(0, 100)], strategy: 'ai' });
    }
  }
  logger.info(`[ai] answered ${out.size}/${questions.length} question(s) for ${context}`);
  return out;
};

/**
 * Health check: a tiny chat completion (fractions of a paisa). Listing models is not
 * enough: it succeeds even with zero credit. Alerts (throttled) on failure.
 */
const checkKey = async () => {
  if (!config.openai.apiKey) return { ok: false, message: 'OPENAI_API_KEY not set' };
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.openai.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: config.openai.model,
        max_completion_tokens: 16,
        messages: [{ role: 'user', content: 'Reply with OK' }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return { ok: true, message: `Key valid, model ${config.openai.model} working` };
    const body = await res.json().catch(() => ({}));
    const info = classify(res.status, body?.error);
    await alertFailure(info, body?.error?.message || `HTTP ${res.status}`, 'daily key check');
    return { ok: false, kind: info.kind, message: info.title };
  } catch (err) {
    const info = classify(0);
    await alertFailure(info, err.message, 'daily key check');
    return { ok: false, kind: info.kind, message: `${info.title}: ${err.message}` };
  }
};

module.exports = { answerWithAI, checkKey, isEnabled, classify };
