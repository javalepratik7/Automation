-- Resume match score (0-100) computed when the job is fetched (jobMatchService.scoreJob).
ALTER TABLE naukri_jobs
  ADD COLUMN match_score   TINYINT UNSIGNED NULL AFTER posted_at,
  ADD COLUMN match_details JSON NULL AFTER match_score,
  ADD COLUMN match_scored_at TIMESTAMP NULL AFTER match_details,
  ADD INDEX idx_apply_match (apply_status, match_score);
