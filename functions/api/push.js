// PUT /api/push {endpoint, days} saves which mornings this phone wants a nudge; DELETE {endpoint} forgets it.
// Stored in KV (binding PUSH, wrangler.toml): the push address and dates only, never food names.
// worker/index.js reads it every morning and sends the pushes.

// Only real browser push services, so the worker never gets pointed at anything else.
const HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const done = (status) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

async function read(request) {
  const text = await request.text();
  if (text.length > 8000) return null;
  try {
    const body = JSON.parse(text);
    const url = new URL(body.endpoint);
    if (url.protocol !== 'https:' || !HOSTS.test(url.hostname)) return null;
    return body;
  } catch {
    return null;
  }
}

// The key is a hash, so listing the store doesn't show addresses.
async function keyFor(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPut({ request, env }) {
  const body = await read(request);
  const days = body && body.days;
  if (!Array.isArray(days) || days.length > 400 || !days.every((d) => typeof d === 'string' && DAY.test(d))) return done(400);
  await env.PUSH.put(await keyFor(body.endpoint), JSON.stringify({ endpoint: body.endpoint, days }));
  return done(204);
}

export async function onRequestDelete({ request, env }) {
  const body = await read(request);
  if (!body) return done(400);
  await env.PUSH.delete(await keyFor(body.endpoint));
  return done(204);
}
