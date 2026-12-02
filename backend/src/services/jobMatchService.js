'use strict';

/**
 * How well a job matches the resume: 0-100.
 *
 *   skills      50  job skills/title terms found in applyProfile.skillYears (2-yr skills weigh more)
 *   title       20  core stack in the title (React / Node / MERN / full stack ...); off-stack titles penalised
 *   experience  15  candidate years inside the job's min-max range
 *   freshness   10  recently posted (early applicants get noticed)
 *   rating       5  company rating (AmbitionBox)
 *
 * Used to apply to the best matches first and shown as "Match %" in the UI.
 */
const profile = require('../config/applyProfile');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, word) => new RegExp(`(^|[^a-z0-9])${escapeRe(word)}([^a-z0-9]|$)`, 'i').test(text);

// Resume skills sorted longest first, so "react native" wins over "react"
const RESUME_SKILLS = Object.entries(profile.skillYears).sort((a, b) => b[0].length - a[0].length);

// Own stack named in the title
const STRONG_TITLE = /\b(react|react\.?js|reactjs|node|node\.?js|nodejs|mern|mean|javascript|next\.?js|nextjs|express)\b/i;
// Role family that fits, but says nothing about the language
const ROLE_TITLE = /\b(full[\s-]?stack|front[\s-]?end|back[\s-]?end|web developer)\b/i;
const GENERIC_TITLE = /\b(software (engineer|developer)|sde|developer|programmer|engineer)\b/i;
// A different stack named in the title ("Java Full Stack", "Full Stack .NET", "Laravel")
const OFF_STACK_TITLE = /(\bjava\b(?!\s*script)|\.net\b|\bdot ?net\b|\bc#|\bpython\b|\bdjango\b|\bphp\b|\blaravel\b|\bangular\b|\bvue\b|\bandroid\b|\bios\b|\bflutter\b|\bgolang\b|\bruby\b|\bsalesforce\b|\bsap\b|\bodoo\b|\bdata (engineer|scientist)\b|\bmachine learning\b|\bdevops\b|\bqa\b|\btester\b|\btrainer\b|\bteacher\b|\bsales\b)/i;

/** Normalised list of the job's skills (dedupe, drop empties). */
const jobSkills = (job) => {
  const seen = new Set();
  return String(job.skills || '').split(',').map((s) => s.trim()).filter((s) => {
    const k = s.toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Years for one job skill if it's on the resume, else 0. */
const resumeYearsFor = (skill) => {
  const hit = RESUME_SKILLS.find(([s]) => hasWord(skill, s));
  return hit ? hit[1] : 0;
};

const scoreJob = (job) => {
  const reasons = [];
  const skills = jobSkills(job);
  const title = job.title || '';

  // --- skills (50) ---------------------------------------------------------
  const matched = [];
  let weight = 0;
  for (const s of skills) {
    const y = resumeYearsFor(s);
    if (y) {
      matched.push(s);
      weight += y >= 2 ? 1 : 0.7;
    }
  }
  // Recruiters list 5-12 tags; matching ~6 strong ones is a full match
  const considered = Math.min(Math.max(skills.length, 1), 6);
  let skillScore = Math.min(1, weight / considered) * 50;
  if (!skills.length) {
    // no tags: fall back to the title only
    skillScore = STRONG_TITLE.test(title) ? 30 : ROLE_TITLE.test(title) ? 20 : 10;
  }
  if (matched.length) reasons.push(`${matched.length}/${skills.length} skills match`);

  // --- title (20) ----------------------------------------------------------
  const strong = STRONG_TITLE.test(title);
  const offStack = OFF_STACK_TITLE.test(title);
  let titleScore = 0;
  if (strong && !offStack) { titleScore = 20; reasons.push('your stack in title'); }
  else if (strong && offStack) { titleScore = 5; reasons.push('mixed stack in title'); }
  else if (offStack) { titleScore = -25; reasons.push('different stack in title'); }
  else if (ROLE_TITLE.test(title)) titleScore = 15;
  else if (GENERIC_TITLE.test(title)) titleScore = 10;

  // --- experience (15) -----------------------------------------------------
  const years = profile.totalExperienceYears;
  const min = job.experience_min;
  const max = job.experience_max;
  let expScore = 8; // unknown
  if (min != null) {
    if (years >= min && (max == null || years <= max)) { expScore = 15; reasons.push('experience fits'); }
    else if (years < min && min - years <= 1) expScore = 9;
    else if (years < min) { expScore = 0; reasons.push(`needs ${min}+ yrs`); }
    else expScore = 6; // over-qualified
  }

  // --- freshness (10) ------------------------------------------------------
  const days = job.posted_at ? (Date.now() - new Date(job.posted_at).getTime()) / 86400000 : null;
  const freshScore = days == null ? 3 : days <= 1 ? 10 : days <= 3 ? 7 : days <= 7 ? 4 : days <= 14 ? 2 : 0;

  // --- company rating (5) --------------------------------------------------
  const rating = job.company_rating != null ? Number(job.company_rating) : null;
  const ratingScore = rating == null ? 2 : rating >= 4 ? 5 : rating >= 3.5 ? 4 : rating >= 3 ? 2 : 0;

  const score = Math.round(Math.max(0, Math.min(100, skillScore + titleScore + expScore + freshScore + ratingScore)));
  return {
    score,
    matchedSkills: matched,
    reasons,
    breakdown: { skills: Math.round(skillScore), title: titleScore, experience: expScore, freshness: freshScore, rating: ratingScore },
  };
};

/** DB columns for a score (stored on naukri_jobs when the job is fetched). */
const toColumns = (match) => ({
  match_score: match.score,
  match_details: JSON.stringify({ matchedSkills: match.matchedSkills, reasons: match.reasons, breakdown: match.breakdown }),
  match_scored_at: new Date(),
});

/** The job's match: the stored score if present, else computed now. */
const matchOf = (job) => {
  if (job.match_score == null) return scoreJob(job);
  const d = typeof job.match_details === 'string' ? JSON.parse(job.match_details) : (job.match_details || {});
  return { score: job.match_score, matchedSkills: d.matchedSkills || [], reasons: d.reasons || [], breakdown: d.breakdown || {} };
};

/** Attach `match` to each job and sort best first (ties: newest first). */
const rankJobs = (jobs) =>
  jobs
    .map((job) => ({ ...job, match: matchOf(job) }))
    .sort((a, b) => b.match.score - a.match.score || new Date(b.posted_at || 0) - new Date(a.posted_at || 0));

module.exports = { scoreJob, rankJobs, matchOf, toColumns };
