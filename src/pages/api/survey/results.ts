import type { APIRoute } from 'astro';
import { bad, json, readBody } from '../../../lib/http';
import { ensureTable, resultsKeyOk } from '../../../lib/survey';
import brands from '../../../data/brands.json';
export const prerender = false;

/**
 * Every response, for Al only. POST {key} (the private results key), or GET with
 * `Authorization: Bearer <key>` for scripts. Brand details (including the decoys) are
 * returned here rather than shipped in the public survey page.
 */
async function rows(env: Env) {
  await ensureTable(env.DB);
  const r = await env.DB.prepare('SELECT rid, answers, pos, status, user_agent, created_at, updated_at, finished_at FROM survey_responses ORDER BY created_at').all();
  return (r.results as any[]).map((x) => ({ ...x, answers: JSON.parse(x.answers), pos: JSON.parse(x.pos) }));
}

export const POST: APIRoute = async ({ request, locals }) => {
  const b = await readBody(request);
  if (!(await resultsKeyOk(b.key))) return bad('Wrong key', 401);
  return json({ ok: true, exported_at: new Date().toISOString(), brands, responses: await rows(locals.runtime.env) });
};

export const GET: APIRoute = async ({ request, locals }) => {
  const key = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!(await resultsKeyOk(key))) return bad('Wrong key', 401);
  return json({ ok: true, exported_at: new Date().toISOString(), brands, responses: await rows(locals.runtime.env) });
};
