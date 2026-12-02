-- One row per run of the daily Naukri profile-update job.
CREATE TABLE IF NOT EXISTS naukri_profile_updates (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  triggered_by  ENUM('cron', 'manual') NOT NULL DEFAULT 'cron',
  status        ENUM('success', 'failed') NOT NULL,
  auth_method   ENUM('login', 'token') NULL,
  http_status   SMALLINT UNSIGNED NULL,
  message       VARCHAR(1000) NULL,
  duration_ms   INT UNSIGNED NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
