-- Jobs seen in Naukri recommendations. One row per Naukri jobId (upserted on every fetch).
CREATE TABLE IF NOT EXISTS naukri_jobs (
  job_id             VARCHAR(32)  NOT NULL PRIMARY KEY,
  title              VARCHAR(255) NOT NULL,
  company_name       VARCHAR(255) NULL,
  company_id         INT UNSIGNED NULL,
  cluster_id         VARCHAR(64)  NULL,
  experience_min     TINYINT UNSIGNED NULL,
  experience_max     TINYINT UNSIGNED NULL,
  experience_label   VARCHAR(64)  NULL,
  salary_label       VARCHAR(128) NULL,
  location           VARCHAR(500) NULL,
  skills             VARCHAR(1000) NULL,
  description        TEXT NULL,
  jd_url             VARCHAR(1000) NULL,
  logo_url           VARCHAR(1000) NULL,
  is_company_apply   TINYINT(1) NOT NULL DEFAULT 0,   -- applies on company site, not Naukri
  company_apply_url  VARCHAR(1000) NULL,
  has_questionnaire  TINYINT(1) NOT NULL DEFAULT 0,   -- recruiter questions on apply
  posted_at          DATETIME NULL,
  apply_status       ENUM('new', 'applied', 'skipped', 'failed') NOT NULL DEFAULT 'new',
  apply_message      VARCHAR(1000) NULL,
  applied_at         DATETIME NULL,
  first_seen_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_apply_status (apply_status),
  INDEX idx_posted_at (posted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
