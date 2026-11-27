/**
 * Cloudflare Pages Function behind the application funnel: POST /api/track.
 *
 * Stores one small event per call in the existing JOIN_SUBMISSIONS KV
 * namespace (keys under `track:`), so no new infrastructure is needed.
 * Count events and their ref tags with `wrangler kv key list`.
 *
 * Privacy boundary, enforced here and never in the browser alone:
 *   - only the four event names are accepted
 *   - path is a pathname; query strings are rejected outright
 *   - ref must match the same short-tag allowlist as the client
 *   - visitId must look like a UUID
 *   - no request headers are read or stored: no IP, no user agent, no referer
 *
 * Views are deduped to one row per visit per day; every other event keeps
 * its own row, so `start`, `submit` and `success` counts are exact.
 */

type KV = { put(key: string, value: string): Promise<void> };
type Env = { JOIN_SUBMISSIONS?: KV };

const EVENTS = new Set(['view', 'start', 'submit', 'success']);
/** A pathname: starts with /, letters, digits, slashes, dashes. No ? or #. */
const PATH = /^\/[a-zA-Z0-9/-]{0,80}$/;
/** Share tags: short, plain, no URLs. Mirrors lib/tracking.ts. */
const TAG = /^[a-z0-9._-]{1,60}$/;
/** Visit ids are UUIDs. */
const VISIT_ID = /^[0-9a-f-]{8,64}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid request.' }, 400);
  }

  const event = typeof data.event === 'string' ? data.event : '';
  if (!EVENTS.has(event)) return json({ ok: false, error: 'Unknown event.' }, 400);

  const path = typeof data.path === 'string' ? data.path.slice(0, 80) : '';
  if (!PATH.test(path)) return json({ ok: false, error: 'Path only, no query strings.' }, 400);

  const visitId = typeof data.visitId === 'string' ? data.visitId.toLowerCase().slice(0, 64) : '';
  if (!VISIT_ID.test(visitId)) return json({ ok: false, error: 'Bad visit id.' }, 400);

  const ref = typeof data.ref === 'string' ? data.ref.trim().toLowerCase().slice(0, 60) : '';
  if (ref && !TAG.test(ref)) return json({ ok: false, error: 'Bad ref.' }, 400);

  if (!env.JOIN_SUBMISSIONS) return json({ ok: true, stored: false });

  const at = new Date().toISOString();
  const date = at.slice(0, 10);
  // One view row per visit per day; every other event keeps its own row.
  const key = event === 'view'
    ? `track:${date}:view:${visitId}`
    : `track:${date}:${event}:${visitId}:${Date.now()}`;
  await env.JOIN_SUBMISSIONS.put(key, JSON.stringify({ event, path, ref, at }));

  return json({ ok: true, stored: true });
}
