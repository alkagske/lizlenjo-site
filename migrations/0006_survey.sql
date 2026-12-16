-- Liz's private brand-discovery survey (/survey). One row per respondent.
-- answers is JSON keyed by question id (src/content/survey/questions.ts).
-- Read with /survey/results (needs the private results key) or:
--   npx wrangler d1 execute DB --remote --command "SELECT * FROM survey_responses"
CREATE TABLE IF NOT EXISTS survey_responses (
  rid          TEXT PRIMARY KEY,
  secret_hash  TEXT NOT NULL,
  answers      TEXT NOT NULL DEFAULT '{}',
  pos          TEXT NOT NULL DEFAULT '{}',
  status       TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'finished')),
  user_agent   TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  finished_at  TEXT
);
