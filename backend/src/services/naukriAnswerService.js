'use strict';

/**
 * Answers Naukri recruiter questions the way a recruiter wants to read them.
 *
 *   answerQuestion(question, job?) → { text: string[], id: string[], strategy, confidence } | null
 *
 * Pipeline:
 *   1. classify the question into an INTENT (CTC, notice, last working day, relocation,
 *      years of X, "do you have experience in X", education, ...), first match wins
 *   2. the intent derives a VALUE from config/applyProfile.js (one source of truth, so the
 *      answers inside one application are consistent with each other)
 *   3. render: map the value onto the offered options (yes/no, notice buckets, numeric
 *      ranges, rating levels, cities) or format it as text (≤ 100 chars, correct units)
 *
 * Recruiter-side facts this is built around:
 *   - Naukri marks recruiter-PREFERRED options (answerOptionsMetadata.preferred); matching
 *     them helps shortlisting, so they win for opinion/skill questions (not for facts like
 *     CTC or notice period).
 *   - Recruiters filter on expected CTC / notice / experience: numbers must be in the unit
 *     the question asks ("in Lacs" → 8, not 800000) and expected CTC fits the job budget.
 *   - Negative-framed questions (offer in hand, career gap, backlogs, visa sponsorship...)
 *     are best answered "No"; everything about skills / relocation / work mode → "Yes".
 *
 * confidence 'low' = a guess → sent to the AI fallback when available.
 */
const profile = require('../config/applyProfile');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MAX_TEXT = 100;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, word) => new RegExp(`(^|[^a-z0-9])${escapeRe(word)}([^a-z0-9]|$)`, 'i').test(text);
const fmtNum = (n) => String(Math.round(n * 10) / 10);
const clip = (s, max = MAX_TEXT) => {
  const str = String(s).trim();
  return str.length <= max ? str : str.slice(0, max).replace(/[\s,;(]+\S*$/, '');
};

const YES_RE = /^(yes|y|sure|ok|okay|agree|i am|i'm|i have|i can|i do|i will|willing|available|open|true|absolutely|definitely)\b/i;
const NO_RE = /^(no|n|not|none|never|nope|false|i don'?t|i do not|i am not|i'm not|i have not|i haven'?t)\b/i;
const QUESTION_YN = /^(are|do|does|did|have|has|had|can|could|will|would|is|was|were|should|may)\b/i;

/** Skills mentioned in the question → { years, known } (max over matches). */
const skillYears = (text) => {
  const matches = Object.entries(profile.skillYears).filter(([skill]) => hasWord(text, skill)).map(([, y]) => y);
  return matches.length ? { years: Math.max(...matches), known: true } : { years: profile.unknownSkillYears, known: false };
};

/** "14-18 Lacs PA" → { min: 14, max: 18 } (lakhs), else null ("Not disclosed", single figures). */
const budgetLakhs = (salaryLabel) => {
  const m = /(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(lac|lakh|lpa)/i.exec(salaryLabel || '');
  if (!m) return null;
  const [min, max] = [Number(m[1]), Number(m[2])].sort((a, b) => a - b);
  return { min, max };
};
const budgetMaxLakhs = (salaryLabel) => budgetLakhs(salaryLabel)?.max ?? null;

/** Nearest 0.5 lakh: 12.75 → 13, 12.25 → 12.5. */
const halfLakh = (n) => Math.round(n * 2) / 2;

/** Days from a notice-ish phrase: "15 days", "1 month", "2 weeks", "immediately". */
const daysFromText = (text) => {
  if (/immediate|right away|asap|\bnow\b/i.test(text)) return 0;
  const m = /(\d+)\s*(day|week|month)/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  return /week/i.test(m[2]) ? n * 7 : /month/i.test(m[2]) ? n * 30 : n;
};

/** Option label → numeric range { min, max } ("2-3 Years", "5+", "Less than 1", "6 to 10 LPA"). */
const parseRange = (label) => {
  const l = label.toLowerCase();
  let m;
  if ((m = /(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)/.exec(l))) return { min: +m[1], max: +m[2] };
  if ((m = /(less than|below|under|upto|up to|<)\s*(\d+(?:\.\d+)?)/.exec(l))) return { min: 0, max: +m[2] - 0.0001 };
  if ((m = /(more than|above|over|greater than|>)\s*(\d+(?:\.\d+)?)/.exec(l))) return { min: +m[2] + 0.0001, max: Infinity };
  if ((m = /(\d+(?:\.\d+)?)\s*\+/.exec(l))) return { min: +m[1], max: Infinity };
  if ((m = /^\D*(\d+(?:\.\d+)?)\D*$/.exec(l))) return { min: +m[1], max: +m[1] };
  if (/fresher|no experience|^none$/.test(l)) return { min: 0, max: 0 };
  return null;
};

/** Notice option label → days (Infinity-ish for "more than"), or 'serving'. */
const noticeOptionDays = (label) => {
  const l = label.toLowerCase();
  if (/serving/.test(l)) return 'serving';
  if (/immediate|0 days/.test(l)) return 0;
  if (/more than\s*(\d+)\s*month/.test(l)) return Number(/more than\s*(\d+)/.exec(l)[1]) * 30 + 1;
  const d = daysFromText(l);
  return d;
};

// ---------------------------------------------------------------------------
// Rendering a value onto options / text
// ---------------------------------------------------------------------------

const result = (texts, ids, strategy, confidence = 'high') => ({
  text: texts.map(String), id: ids.map(String), strategy, confidence,
});
const pick = (opt, strategy, confidence) => result([opt.label], [opt.id], strategy, confidence);

const findYesNo = (options, yes) =>
  options.find((o) => (yes ? YES_RE : NO_RE).test(o.label.trim()))
  || options.find((o) => o.label.trim().toLowerCase() === (yes ? 'yes' : 'no'));

const findInRange = (options, value) => options.find((o) => {
  const r = parseRange(o.label);
  return r && value >= r.min && value <= r.max;
});

const findNotice = (options) => {
  const { days, servingNotice } = profile.notice;
  const parsed = options.map((o) => ({ o, d: noticeOptionDays(o.label) }));
  if (servingNotice) {
    const s = parsed.find((x) => x.d === 'serving');
    if (s) return s.o;
  }
  const numeric = parsed.filter((x) => typeof x.d === 'number');
  const exact = numeric.find((x) => x.d === days);
  if (exact) return exact.o;
  // Bucket containing our notice: smallest option ≥ days (e.g. 30 → "1 Month" over "2 Months")
  const above = numeric.filter((x) => x.d >= days).sort((a, b) => a.d - b.d)[0];
  return (above || numeric.sort((a, b) => b.d - a.d)[0])?.o;
};

const LEVELS = [
  [/expert|excellent|master|advanced|very good|strong|high|proficient/i, 3],
  [/intermediate|good|moderate|medium|average|working knowledge/i, 2],
  [/beginner|basic|novice|low|poor|elementary|familiar/i, 1],
];
const levelOf = (label) => LEVELS.find(([re]) => re.test(label))?.[1] ?? null;

/**
 * Turn an intent value into an answer.
 * value: { yes } | { text } | { number, unit? } | { notice: true } | { level: 1..3 } | { textOptions: [...] }
 */
const render = (q, value, strategy, confidence = 'high', { honorPreferred = true } = {}) => {
  const opts = q.options || [];

  if (opts.length) {
    // Recruiter-preferred option wins for opinion / skill questions
    if (honorPreferred) {
      const preferred = opts.filter((o) => o.preferred);
      if (preferred.length) {
        return q.type === 'multi'
          ? result(preferred.map((o) => o.label), preferred.map((o) => o.id), `${strategy}+preferred`, confidence)
          : pick(preferred[0], `${strategy}+preferred`, confidence);
      }
    }
    if (value.notice) {
      const o = findNotice(opts);
      if (o) return pick(o, strategy, confidence);
    }
    if (value.yes !== undefined) {
      const o = findYesNo(opts, value.yes);
      if (o) return pick(o, strategy, confidence);
    }
    if (value.number !== undefined) {
      const o = findInRange(opts, value.number);
      if (o) return pick(o, strategy, confidence);
    }
    if (value.level !== undefined) {
      const ranked = opts.map((o) => ({ o, lv: levelOf(o.label) })).filter((x) => x.lv !== null);
      const numericScale = opts.map((o) => ({ o, n: Number(o.label.trim()) })).filter((x) => Number.isFinite(x.n));
      if (ranked.length) {
        const target = ranked.find((x) => x.lv === value.level) || ranked.sort((a, b) => b.lv - a.lv)[0];
        return pick(target.o, strategy, confidence);
      }
      if (numericScale.length) {
        const max = Math.max(...numericScale.map((x) => x.n));
        const want = Math.round(max * (value.level === 3 ? 0.8 : value.level === 2 ? 0.6 : 0.4));
        const best = numericScale.sort((a, b) => Math.abs(a.n - want) - Math.abs(b.n - want))[0];
        return pick(best.o, strategy, confidence);
      }
    }
    for (const t of value.textOptions || (value.text ? [value.text] : [])) {
      const o = opts.find((x) => x.label.toLowerCase() === String(t).toLowerCase())
        || opts.find((x) => x.label.toLowerCase().includes(String(t).toLowerCase()) || String(t).toLowerCase().includes(x.label.toLowerCase()));
      if (o) return pick(o, strategy, confidence);
    }
    if (q.type === 'multi') {
      const positive = opts.filter((o) => !NO_RE.test(o.label.trim()) && !/none/i.test(o.label));
      if (positive.length) return result(positive.map((o) => o.label), positive.map((o) => o.id), `${strategy}~multi`, 'low');
    }
    // Couldn't map: flexible/any option, else first non-negative (a guess)
    const flexible = opts.find((o) => /any|flexible|all of|both|open to all/i.test(o.label));
    if (flexible) return pick(flexible, `${strategy}~flexible`, 'low');
    const nonNeg = opts.find((o) => !NO_RE.test(o.label.trim()));
    return pick(nonNeg || opts[0], `${strategy}~guess`, 'low');
  }

  // Free text
  if (value.yes !== undefined) return result([value.yes ? 'Yes' : 'No'], ['-1'], strategy, confidence);
  if (value.number !== undefined) return result([fmtNum(value.number)], ['-1'], strategy, confidence);
  if (value.notice) return result([profile.notice.label], ['-1'], strategy, confidence);
  if (value.level !== undefined) {
    const outOf10 = /10/.test(q.text);
    return result([String(outOf10 ? [0, 5, 7, 8][value.level] : [0, 3, 4, 4][value.level])], ['-1'], strategy, confidence);
  }
  if (value.text !== undefined) return result([clip(value.text, q.maxLength || MAX_TEXT)], ['-1'], strategy, confidence);
  return null;
};

// ---------------------------------------------------------------------------
// Intents (order matters: first match wins)
// ---------------------------------------------------------------------------

const ctcLakhs = {
  current: () => profile.ctc.currentLakhs,
  // Job shows a salary range ("14-18 Lacs PA") → ask for the middle of it (16): inside what the
  // recruiter budgeted, so the application isn't filtered out, and not underselling either.
  // Never below minExpectedLakhs. No range shown → the profile's expected CTC.
  expected: (job) => {
    const { expectedLakhs, minExpectedLakhs, fitToBudget } = profile.ctc;
    const budget = fitToBudget ? budgetLakhs(job?.salary_label) : null;
    if (!budget) return expectedLakhs;
    return Math.max(halfLakh((budget.min + budget.max) / 2), minExpectedLakhs);
  },
};

/** CTC value in the unit the question asks for. */
const ctcValue = (q, lakhs) => {
  if (q.options?.length) return { number: lakhs };
  if (/per month|monthly|\bpm\b/i.test(q.text)) return { text: String(Math.round((lakhs * 100000) / 12)) };
  if (/lakh|lac|lpa|\bl\.?p\.?a/i.test(q.text)) return { text: fmtNum(lakhs) };
  return { text: String(Math.round(lakhs * 100000)) }; // plain number = rupees per annum
};

const INTENTS = [
  {
    id: 'personal',
    test: (t) => /gender|marital|date of birth|\bdob\b|religion|caste|aadha?ar|\bpan\b|passport no|father'?s name|mother'?s name|\bage\b|how old/i.test(t),
    answer: () => null, // never guessed, never sent to the AI → job needs manual apply
  },
  {
    id: 'offer-ctc',
    test: (t) => /offer/i.test(t) && /ctc|salary|package|lpa|lakh|lac|amount|compensation/i.test(t),
    answer: (q) => (profile.offerInHand ? null : (q.options?.length ? { yes: false, textOptions: ['no offer', 'na', 'not applicable', 'none'] } : { text: 'No offer in hand' })),
    honorPreferred: false,
  },
  {
    id: 'ctc-expected',
    test: (t, q) => (/expect|desired|looking for/i.test(t) && /ctc|salary|package|compensation|lpa|hike/i.test(t)) || /EXPECTED_CTC/i.test(q.category || ''),
    answer: (q, job) => ctcValue(q, ctcLakhs.expected(job)),
    honorPreferred: false,
  },
  {
    id: 'ctc-current',
    test: (t, q) => /ctc|salary|package|compensation|take.?home/i.test(t) || /CURRENT_CTC/i.test(q.category || ''),
    answer: (q) => ctcValue(q, ctcLakhs.current()),
    honorPreferred: false,
  },
  {
    id: 'offer-in-hand',
    test: (t) => /offer/i.test(t) && /(holding|hold|in hand|any|other|existing|currently have|pipeline)/i.test(t),
    answer: () => ({ yes: profile.offerInHand }),
    honorPreferred: false,
  },
  {
    id: 'serving-notice',
    test: (t) => /serv(ing|e)\b.*notice|notice.*serv(ing|e)/i.test(t),
    answer: () => ({ yes: profile.notice.servingNotice }),
    honorPreferred: false,
  },
  {
    id: 'joining',
    test: (t) => /last working day|\blwd\b|joining date|date of joining|\bdoj\b|when can you (join|start)|how soon|earliest (joining|start|date)|available to (join|start)|can you join|immediate(ly)? join|immediate joiner|join (within|in|immediately)/i.test(t),
    answer: (q) => {
      const { days, label, servingNotice, negotiable } = profile.notice;
      if (QUESTION_YN.test(q.text.trim()) || q.options?.some((o) => YES_RE.test(o.label) || NO_RE.test(o.label))) {
        const window = daysFromText(q.text);
        if (window === null) return { yes: true };
        return { yes: window >= days || (negotiable && window >= 15) };
      }
      if (q.options?.length) return { notice: true };
      if (servingNotice) {
        const lwd = new Date(Date.now() + days * 86400000);
        return { text: `${lwd.toLocaleDateString('en-GB')} (serving notice)` };
      }
      return { text: `Not serving notice; can join within ${label.toLowerCase()}${negotiable ? ' (negotiable)' : ''}` };
    },
    honorPreferred: false,
  },
  {
    id: 'notice',
    test: (t, q) => /notice/i.test(t) || /NOTICE/i.test(q.category || ''),
    answer: (q) => (QUESTION_YN.test(q.text.trim()) && !q.options?.length
      ? { yes: true }
      : (q.options?.length ? { notice: true } : { text: `${profile.notice.label}${profile.notice.negotiable ? ' (negotiable)' : ''}` })),
    honorPreferred: false,
  },
  {
    id: 'negative-framed',
    // "No" is the answer recruiters want
    test: (t) => /career (gap|break)|\bgap\b|break in (career|education|employment)|backlog|arrear|terminat|fired|dismiss|blacklist|disciplinary|criminal|convict|visa sponsor|sponsorship|need (a )?visa|are you a fresher|pending (court|case)|bond with (current|previous)|any (medical|health) (issue|condition)/i.test(t),
    answer: () => ({ yes: false }),
    honorPreferred: false,
  },
  {
    id: 'location-current',
    test: (t) => /current(ly)? (location|city)|where (are you|do you) (located|based|live|stay)|which city|present location|native (place|city)|home ?town/i.test(t) && !/relocat|willing/i.test(t),
    answer: (q) => (QUESTION_YN.test(q.text.trim())
      ? { yes: hasWord(q.text, profile.currentCity) || profile.willingToRelocate }
      : { text: profile.currentCity, textOptions: [profile.currentCity, 'Maharashtra'] }),
    honorPreferred: false,
  },
  {
    id: 'relocation',
    test: (t) => /relocat|willing to (move|shift|work (from|in|at))|open to (work|relocat|move)|comfortable (to|with) (relocat|work from|commut|move)|residing in|based (in|out of)|commute/i.test(t),
    answer: () => ({ yes: profile.willingToRelocate, textOptions: profile.preferredCities }),
  },
  {
    id: 'work-conditions',
    test: (t) => /work from office|\bwfo\b|onsite|on-site|hybrid|remote|shift|night|rotational|weekend|saturday|travel|bond|service agreement|contract|c2h|third.?party payroll|probation|background (check|verification)|notice buyout|work timing|5 days|6 days/i.test(t),
    answer: () => ({ yes: true, textOptions: ['any', 'flexible', 'hybrid', 'day'] }),
  },
  {
    id: 'education-year',
    test: (t) => /year of (passing|graduation)|passing year|passed out|pass ?out|graduation year|batch/i.test(t),
    answer: () => ({ number: profile.education.year, text: String(profile.education.year) }),
    honorPreferred: false,
  },
  {
    id: 'education-score',
    test: (t) => /cgpa|gpa|percentage|marks|grade|score in (graduation|b\.?tech|degree)|aggregate/i.test(t),
    answer: (q) => (/percent|%|marks|aggregate/i.test(q.text)
      ? { number: profile.education.percentage, text: String(profile.education.percentage) }
      : { number: profile.education.cgpa, text: fmtNum(profile.education.cgpa) }),
    honorPreferred: false,
  },
  {
    id: 'links',
    test: (t) => /linkedin|github|portfolio|website|profile (url|link)|git (url|link)/i.test(t),
    answer: (q) => ({ text: /portfolio|website/i.test(q.text) ? profile.links.portfolio : profile.links.github }),
    honorPreferred: false,
  },
  {
    id: 'current-company',
    test: (t) => /current (company|employer|organi[sz]ation)|company name|which company|present (company|employer)/i.test(t),
    answer: () => ({ text: profile.currentCompany }),
    honorPreferred: false,
  },
  {
    id: 'designation',
    test: (t) => /designation|current (role|title|position)|job title/i.test(t),
    answer: () => ({ text: profile.currentDesignation }),
    honorPreferred: false,
  },
  {
    id: 'reason-for-change',
    test: (t) => /reason (for|of) (change|leaving|switch|job change)|why (are you|do you want to) (looking|leave|leaving|change|switch)|why (change|switch)/i.test(t),
    answer: () => ({ text: profile.texts.reasonForChange }),
  },
  {
    id: 'rating',
    test: (t) => /rate (yourself|your)|\brating\b|scale of|out of (5|10)|proficiency|expertise level|skill level|how (good|strong|proficient|comfortable) are you/i.test(t),
    answer: (q) => ({ level: skillYears(q.text).known ? 3 : 2 }),
  },
  {
    id: 'years',
    // "How many years..." (but not "Do you have experience in X?", that's has-experience)
    test: (t, q) => !QUESTION_YN.test(t.trim()) && (/how many (years|yrs)|years of|yrs of|no\.? of years|number of years|(total|relevant|overall) (work )?experience|experience (in|with|on)\b|^experience\b/i.test(t) || q.category === 'EXPERIENCE'),
    answer: (q) => {
      const s = skillYears(q.text);
      const total = /(total|overall|relevant|professional|work|it|software|industry)\s+(work\s+)?(experience|exp)/i.test(q.text);
      const years = total && !s.known ? profile.totalExperienceYears : s.years;
      return { number: years, confidence: s.known || total ? 'high' : 'low' };
    },
  },
  {
    id: 'has-experience',
    test: (t) => /^(do|have|did|are|can|is)\b.*\b(experience|experienced|worked|work(ing)? (on|with)|used|familiar|hands.?on|knowledge|exposure|proficient|comfortable|skilled|expertise|built|developed|implemented|integrated|deployed|handled|aware)\b/i.test(t),
    answer: (q) => ({ yes: true, confidence: skillYears(q.text).known ? 'high' : 'medium' }),
  },
  {
    id: 'education',
    test: (t) => /qualification|education|\bdegree\b|graduat|b\.?tech|\bb\.?e\.?\b|bachelor|engineering (degree|graduate|background)|\bmca\b|\bbca\b|\bmba\b|master'?s|m\.?tech|\bphd\b|post.?grad/i.test(t),
    answer: (q) => (QUESTION_YN.test(q.text.trim())
      ? { yes: !/(m\.?tech|mba|master|phd|post.?grad|mca)/i.test(q.text) }
      : {
        text: `${profile.education.degree} in ${profile.education.branch}`,
        textOptions: ['B.Tech', 'B.E', 'BE', 'Bachelor', 'Graduate', 'Engineering', 'UG'],
      }),
    honorPreferred: false,
  },
  {
    id: 'why-join',
    test: (t) => /why (should|do you want|are you interested|this (role|company))|tell (us|me) about yourself|about yourself|summary|introduce yourself|cover letter|what makes you/i.test(t),
    answer: (q) => ({ text: /about yourself|summary|introduce/i.test(q.text) ? profile.texts.pitch : profile.texts.whyJoin, confidence: 'low' }),
  },
  {
    id: 'yes-no',
    test: (t, q) => QUESTION_YN.test(t.trim()) || q.options?.some((o) => YES_RE.test(o.label.trim())),
    answer: () => ({ yes: true, confidence: 'low' }),
  },
];

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * question: { text, type: 'text'|'radio'|'select'|'multi'|'date'|'file'|..., options: [{ id, label, preferred }],
 *             prefill: [{ id, value }], category, maxLength }
 * job: naukri_jobs row (salary_label is used to fit expected CTC to the budget)
 */
const answerQuestion = (q, job = null) => {
  if (['date', 'file', 'unknown'].includes(q.type)) return null;
  const text = q.text || '';

  for (const intent of INTENTS) {
    if (!intent.test(text, q)) continue;
    const value = intent.answer(q, job);
    if (!value) return null;
    const confidence = value.confidence === 'low' ? 'low' : 'high';
    return render(q, value, intent.id, confidence, { honorPreferred: intent.honorPreferred !== false });
  }

  // Nothing matched: use Naukri's prefill if any, else a low-confidence guess for the AI to improve
  const pre = q.prefill?.[0];
  if (pre?.value != null && pre.value !== '') {
    return q.options?.length
      ? render(q, { text: pre.value }, 'prefill')
      : result([clip(pre.value)], [String(pre.id ?? -1)], 'prefill');
  }
  return render(q, q.options?.length || QUESTION_YN.test(text.trim()) ? { yes: true } : { text: profile.texts.pitch }, 'fallback', 'low');
};

const isLowConfidence = (a) => !a || a.confidence === 'low';

module.exports = {
  answerQuestion,
  isLowConfidence,
  expectedCtcLakhs: ctcLakhs.expected,
  _internals: { parseRange, noticeOptionDays, budgetLakhs, budgetMaxLakhs, daysFromText, skillYears },
};
