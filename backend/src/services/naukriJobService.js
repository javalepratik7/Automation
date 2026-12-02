'use strict';

/**
 * Naukri recommended jobs: fetch from naukri.com, normalise, store in naukri_jobs.
 */
const logger = require('../utils/logger');
const NaukriClient = require('./naukriClient');
const NaukriJobModel = require('../models/NaukriJob');
const AppError = require('../utils/AppError');
const { scoreJob, matchOf, toColumns } = require('./jobMatchService');

const withMatch = (job) => ({ ...job, match: matchOf(job) });

const RECOM_PATH = '/jobapi/v2/search/recom-jobs';
const DEFAULT_CLUSTER = 'RecoCID_recommended';

const placeholder = (job, type) => job.placeholders?.find((p) => p.type === type)?.label ?? null;
const toInt = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const absUrl = (u) => (!u ? null : u.startsWith('http') ? u : `${NaukriClient.BASE_URL}${u}`);

/** Raw Naukri job → naukri_jobs row. */
const normalise = (job, clusterId) => ({
  job_id: String(job.jobId),
  title: job.title?.slice(0, 255) || '(untitled)',
  company_name: job.companyName?.slice(0, 255) ?? null,
  company_id: toInt(job.companyId),
  company_rating: job.ambitionBoxData?.AggregateRating ? Number(job.ambitionBoxData.AggregateRating) : null,
  company_reviews: toInt(job.ambitionBoxData?.ReviewsCount),
  reviews_url: job.ambitionBoxData?.Url || null,
  cluster_id: clusterId,
  experience_min: toInt(job.minimumExperience),
  experience_max: toInt(job.maximumExperience),
  experience_label: placeholder(job, 'experience'),
  salary_label: placeholder(job, 'salary'),
  location: placeholder(job, 'location')?.slice(0, 500) ?? null,
  vacancy: toInt(job.vacancy),
  skills: job.tagsAndSkills?.slice(0, 1000) ?? null,
  description: job.jobDescription ?? null,
  jd_url: absUrl(job.jdURL),
  logo_url: job.logoPathV3 || job.logoPath || null,
  is_company_apply: job.companyApplyJob ? 1 : 0,
  company_apply_url: job.companyApplyUrl || null,
  has_questionnaire: job.questionnaireIdPresent ? 1 : 0,
  is_walkin: job.walkinJob ? 1 : 0,
  posted_at: job.createdDate ? new Date(Number(job.createdDate)) : null,
});

const NaukriJobService = {
  /**
   * Fetch one recommendation cluster from Naukri.
   * clusterId: null / 'RecoCID_recommended' (default), 'apply', 'preference', 'similar_jobs'
   * Returns { clusters, jobs } (jobs normalised, not yet stored).
   */
  fetchRecommended: async ({ clusterId = null } = {}) => {
    const { body } = await NaukriClient.request(RECOM_PATH, {
      method: 'POST',
      referer: '/mnjuser/recommendedjobs',
      headers: {
        gid: 'LOCATION,INDUSTRY,EDUCATION,FAREA_ROLE',
        'cache-control': 'no-cache, no-store, must-revalidate',
      },
      body: { clusterId, src: 'recommClusterApi', clusterSplitDate: {}, searches: null },
    });

    const clusters = (body.recommendedClusters || []).map((c) => ({ id: c.clusterId, name: c.clusterName, jobCount: c.jobCount }));
    // Score each job against the resume while reading it; stored with the job
    const jobs = (body.jobDetails || []).map((j) => {
      const row = normalise(j, clusterId || DEFAULT_CLUSTER);
      return { ...row, ...toColumns(scoreJob(row)) };
    });
    return { clusters, jobs };
  },

  /**
   * Fetch + store. Returns summary and the stored rows (with apply_status) for these jobs.
   */
  syncRecommended: async ({ clusterId = null } = {}) => {
    const { clusters, jobs } = await NaukriJobService.fetchRecommended({ clusterId });
    const { inserted } = await NaukriJobModel.upsertMany(jobs);
    const stored = await NaukriJobModel.findByIds(jobs.map((j) => j.job_id));
    stored.sort((a, b) => (b.posted_at?.getTime() ?? 0) - (a.posted_at?.getTime() ?? 0));
    const jobsWithMatch = stored.map(withMatch);

    logger.info(`[naukri-jobs] fetched ${jobs.length} (${clusterId || DEFAULT_CLUSTER}), ${inserted} new`);
    return { cluster: clusterId || DEFAULT_CLUSTER, fetched: jobs.length, newJobs: inserted, clusters, jobs: jobsWithMatch };
  },

  /**
   * Re-score every stored job (after editing applyProfile.js / jobMatchService.js).
   * Returns { scored, distribution }.
   */
  rescoreAll: async ({ onlyMissing = false } = {}) => {
    const all = await NaukriJobModel.findAllForScoring({ onlyMissing });
    const rows = all.map((job) => ({ job_id: job.job_id, ...toColumns(scoreJob(job)) }));
    await NaukriJobModel.updateScores(rows);
    const bucket = (lo, hi) => rows.filter((r) => r.match_score >= lo && r.match_score < hi).length;
    return { scored: rows.length, distribution: { '75-100': bucket(75, 101), '55-74': bucket(55, 75), '0-54': bucket(0, 55) } };
  },

  list: async (opts) => {
    const r = await NaukriJobModel.findAll(opts);
    return { ...r, rows: r.rows.map(withMatch) };
  },

  /** Manually mark a job: 'skipped' (not interested) or back to 'new'. */
  setStatus: async (jobId, status) => {
    const job = await NaukriJobModel.findById(jobId);
    if (!job) throw new AppError('Job not found', 404);
    if (job.apply_status === 'applied') throw new AppError('Job is already applied', 409);
    await NaukriJobModel.setApplyStatus(jobId, { status, message: status === 'skipped' ? 'Marked not interested' : null });
    return withMatch(await NaukriJobModel.findById(jobId));
  },
};

module.exports = NaukriJobService;
