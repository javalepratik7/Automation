-- Extra detail shown in the frontend job modal.
ALTER TABLE naukri_jobs
  ADD COLUMN company_rating   DECIMAL(2,1) NULL AFTER company_id,
  ADD COLUMN company_reviews  INT UNSIGNED NULL AFTER company_rating,
  ADD COLUMN reviews_url      VARCHAR(1000) NULL AFTER company_reviews,
  ADD COLUMN vacancy          SMALLINT UNSIGNED NULL AFTER location,
  ADD COLUMN is_walkin        TINYINT(1) NOT NULL DEFAULT 0 AFTER has_questionnaire;
