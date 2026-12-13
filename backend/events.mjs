import siteConfig from "../lib/site-config.json";

const json = (body, status, headers = {}) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store", ...headers },
});

export async function events(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  let event;
  try {
    if (Number(request.headers.get("Content-Length")) > 8192) return json({ error: "too_large" }, 413);
    const text = await request.text();
    if (text.length > 8192) return json({ error: "too_large" }, 413);
    event = JSON.parse(text);
  } catch {
    return json({ error: "invalid_event" }, 400);
  }
  const { name, path, props = {}, sid } = event ?? {};
  if (typeof name !== "string" || !/^[a-z][a-z0-9_]{1,39}$/.test(name) ||
      typeof path !== "string" || !/^\/(?!\/)[^?#\s\\]*$/.test(path) || path.length > 512 ||
      !props || typeof props !== "object" || Array.isArray(props)) {
    return json({ error: "invalid_event" }, 400);
  }
  const safeProps = Object.fromEntries(Object.entries(props).filter(([key, value]) =>
    /^[a-z][a-z0-9_]{0,39}$/.test(key) && (
      typeof value === "boolean" || Number.isFinite(value) ||
      (typeof value === "string" && /^[a-z0-9][a-z0-9_.:+,-]{0,119}$/i.test(value))
    )).slice(0, 24));
  const id = `evt_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const visit = siteConfig.runtimePrivacy?.analytics === "session" && typeof sid === "string" && /^[a-f0-9]{16}$/.test(sid) ? sid : null;
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, name, path, JSON.stringify(safeProps), new Date().toISOString(), visit).run();
    return json({ id }, 200);
  } catch {
    return json({ error: "event_store_unavailable" }, 503);
  }
}
// Only anonymous totals leave the event store; QA probes and the example never count.
export async function recentResults(request, env) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  try {
    const { count } = await env.DB.prepare(`SELECT COUNT(*) AS count FROM shipsite_events
      WHERE occurred_at >= ? AND name = 'task_complete' AND path = '/'
        AND json_extract(props, '$.tool') = 'phrase-monitor'
        AND json_extract(props, '$.source') = 'microphone'
        AND json_extract(props, '$.probe') IS NULL`).bind(since).first();
    return json({ count }, 200);
  } catch {
    return json({ error: "event_store_unavailable" }, 503);
  }
}
