-- App settings that would otherwise be environment variables (Naukri login, SMTP, apply rules, ...).
-- Loaded at startup by src/config/settings.js; a real env var with the same name wins.
-- Manage with: npm run settings -- list | push | set KEY VALUE | unset KEY
CREATE TABLE IF NOT EXISTS app_settings (
  name        VARCHAR(100)  NOT NULL PRIMARY KEY,
  value       TEXT          NOT NULL,
  updated_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
