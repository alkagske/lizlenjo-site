/** Liz's private brand-discovery survey: shared helpers for the /api/survey routes. */
import { sha256Hex } from './http';

/**
 * SHA-256 of the private results key. The key itself is never stored here: Al has it.
 * To change it, hash a new random key and replace this value.
 */
export const RESULTS_KEY_SHA256 = 'afe7282ec6ffccfe60fd628249178c6510d88bb493f46a97f49f2c4c104e559f';

/** Survey respondents are expected to be one person; this stops a stranger filling the table. */
export const MAX_RESPONDENTS = 20;
export const MAX_BYTES = 400_000;

export const ID = /^[a-z0-9]{16,40}$/;

export async function resultsKeyOk(key: unknown): Promise<boolean> {
  if (typeof key !== 'string' || key.length < 16 || key.length > 200) return false;
  const h = await sha256Hex(key);
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ RESULTS_KEY_SHA256.charCodeAt(i);
  return diff === 0 && h.length === RESULTS_KEY_SHA256.length;
}

/**
 * Creates the table if the 0006 migration has not run yet (production migrations run in the
 * deploy step and can fail separately from the deploy). Safe to call on every request.
 */
let ready: Promise<unknown> | null = null;
export function ensureTable(db: D1Database): Promise<unknown> {
  ready ??= db
    .prepare(
      `CREATE TABLE IF NOT EXISTS survey_responses (
        rid TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '{}', pos TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'finished')), user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        finished_at TEXT)`,
    )
    .run()
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}
