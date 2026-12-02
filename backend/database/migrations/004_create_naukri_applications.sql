-- One row per apply attempt (manual button, auto-apply batch). Keeps Naukri's raw
-- responses so an unexpected apply flow can be debugged from the DB.
ALTER TABLE naukri_jobs
  MODIFY COLUMN apply_status ENUM('new', 'applied', 'skipped', 'failed', 'manual') NOT NULL DEFAULT 'new';

CREATE TABLE IF NOT EXISTS naukri_applications (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id          VARCHAR(32) NOT NULL,
  triggered_by    ENUM('manual', 'auto') NOT NULL,
  status          ENUM('applied', 'failed', 'manual', 'unverified') NOT NULL,
  has_questions   TINYINT(1) NOT NULL DEFAULT 0,
  qa              JSON NULL,        -- [{ question, type, answer, strategy }]
  message         VARCHAR(1000) NULL,
  raw             JSON NULL,        -- Naukri responses, step by step
  duration_ms     INT UNSIGNED NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_job_id (job_id),
  INDEX idx_created_at (created_at),
  CONSTRAINT fk_applications_job FOREIGN KEY (job_id) REFERENCES naukri_jobs (job_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
