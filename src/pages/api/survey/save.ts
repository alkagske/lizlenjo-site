import type { APIRoute } from 'astro';
import { bad, json, sameOrigin, sha256Hex } from '../../../lib/http';
import { ensureTable, ID, MAX_BYTES, MAX_RESPONDENTS } from '../../../lib/survey';
import { nowIso } from '../../../lib/format';
export const prerender = false;

/** Autosave from /survey. The respondent proves ownership of their row with a random secret kept in their browser. */
export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime.env;
  if (!sameOrigin(request)) return bad('Bad origin', 403);
  const raw = await request.text();
  if (raw.length > MAX_BYTES) return bad('Too large', 413);
  let b: any;
  try {
    b = JSON.parse(raw);
  } catch {
    return bad('Bad body');
  }
  const rid = String(b?.rid ?? '');
  const secret = String(b?.secret ?? '');
  if (!ID.test(rid) || !ID.test(secret)) return bad('Bad id');
  if (typeof b.answers !== 'object' || b.answers === null || Array.isArray(b.answers)) return bad('Bad answers');
  const answers = JSON.stringify(b.answers);
  const pos = JSON.stringify({ r: Number(b?.pos?.r) || 0, q: Number(b?.pos?.q) || 0 });
  const done = b.done === true;
  await ensureTable(locals.runtime.env.DB);
  const hash = await sha256Hex(secret);
  const now = nowIso();

  const row = await env.DB.prepare('SELECT secret_hash, status FROM survey_responses WHERE rid = ?').bind(rid).first<{ secret_hash: string; status: string }>();
  if (!row) {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM survey_responses').first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_RESPONDENTS) return bad('Closed', 403);
    await env.DB.prepare(
      'INSERT INTO survey_responses (rid, secret_hash, answers, pos, status, user_agent, created_at, updated_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(rid, hash, answers, pos, done ? 'finished' : 'started', (request.headers.get('user-agent') ?? '').slice(0, 200), now, now, done ? now : null)
      .run();
    return json({ ok: true });
  }
  if (row.secret_hash !== hash) return bad('Not yours', 403);
  // A finished response is a record: later edits start a new response instead.
  if (row.status === 'finished') return bad('Finished', 409);
  const finished = done;
  await env.DB.prepare(
    "UPDATE survey_responses SET answers = ?, pos = ?, status = ?, updated_at = ?, finished_at = CASE WHEN ? AND finished_at IS NULL THEN ? ELSE finished_at END WHERE rid = ?",
  )
    .bind(answers, pos, finished ? 'finished' : 'started', now, done ? 1 : 0, now, rid)
    .run();
  return json({ ok: true });
};
