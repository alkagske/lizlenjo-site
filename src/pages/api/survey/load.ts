import type { APIRoute } from 'astro';
import { bad, json, readBody, sameOrigin, sha256Hex } from '../../../lib/http';
import { ensureTable, ID } from '../../../lib/survey';
export const prerender = false;

/** Resume on another device: returns the respondent's own answers when the secret matches. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!sameOrigin(request)) return bad('Bad origin', 403);
  const b = await readBody(request);
  const rid = String(b.rid ?? '');
  const secret = String(b.secret ?? '');
  if (!ID.test(rid) || !ID.test(secret)) return bad('Bad id');
  await ensureTable(locals.runtime.env.DB);
  const row = await locals.runtime.env.DB.prepare('SELECT secret_hash, answers, pos FROM survey_responses WHERE rid = ?')
    .bind(rid)
    .first<{ secret_hash: string; answers: string; pos: string }>();
  if (!row || row.secret_hash !== (await sha256Hex(secret))) return bad('Not found', 404);
  return json({ ok: true, answers: JSON.parse(row.answers), pos: JSON.parse(row.pos) });
};
