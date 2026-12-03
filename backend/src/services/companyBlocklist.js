'use strict';

/**
 * Companies the bot must never fetch, store or apply to: the current employer and its brands
 * (applyProfile.blockedCompanies) plus NAUKRI_BLOCKED_COMPANIES.
 *
 * Names are compared with everything but letters and digits removed, so "Urban Gabru",
 * "URBANGABRU" and "urban-gabru" all match "UrbanGabru". A job is blocked when a name appears
 * in its company name, title, job URL, company-apply URL or description (recruiters posting on
 * a brand's behalf usually name it in the description or URL).
 */
const profile = require('../config/applyProfile');
const config = require('../config/env');

const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const blockedNames = () =>
  [...(profile.blockedCompanies || []), ...config.naukri.blockedCompanies]
    .map((name) => ({ name, key: squash(name) }))
    .filter((b) => b.key.length >= 4); // too-short keys would match unrelated jobs

/** The blocked name this job matches, or null. Works on raw-normalised rows and DB rows. */
const blockedBy = (job) => {
  if (!job) return null;
  const fields = [job.company_name, job.title, job.jd_url, job.company_apply_url, job.description].map(squash);
  return blockedNames().find((b) => fields.some((f) => f.includes(b.key)))?.name ?? null;
};

const isBlocked = (job) => blockedBy(job) !== null;

module.exports = { blockedBy, isBlocked, blockedNames };
