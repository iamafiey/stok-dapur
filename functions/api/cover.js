// GET /api/cover?url=<recipe link> -> the link's cover image bytes. Stateless: nothing is stored.
// TikTok and YouTube via oEmbed, other sites via og:image / twitter:image.
// Instagram and Facebook need a Meta token, so they fail and the app suggests adding a photo.

const MAX_IMAGE = 3_000_000;
const MAX_HTML = 1_500_000;
const TIMEOUT = 5000;
const UA = 'Mozilla/5.0 (compatible; StokDapurCover/1.0)';

const fail = (status) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

// http(s) only, and nothing local or private.
function safeUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h.includes('.') || /^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(h)) return null;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return null;
  if (h.includes(':')) return null; // any IPv6 literal
  return u;
}

async function get(url, accept) {
  return fetch(url, { headers: { 'user-agent': UA, accept }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) });
}

// Read at most `max` bytes; null if it's bigger.
async function readCapped(res, max) {
  const len = Number(res.headers.get('content-length') || 0);
  if (len > max) return null;
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

async function oembed(endpoint, link) {
  const res = await get(`${endpoint}${encodeURIComponent(link)}`, 'application/json');
  if (!res.ok) return null;
  const data = await res.json();
  return data.thumbnail_url || null;
}

function metaImage(html) {
  for (const name of ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']) {
    const n = name.replace(/[.:]/g, '\\$&');
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']+)`, 'i')) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${n}["']`, 'i'));
    if (m) return m[1].replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/');
  }
  return null;
}

async function findImage(u) {
  const host = u.hostname.replace(/^www\./, '');
  if (/(^|\.)tiktok\.com$/.test(host)) return oembed('https://www.tiktok.com/oembed?url=', u.href);
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return oembed('https://www.youtube.com/oembed?format=json&url=', u.href);
  const res = await get(u.href, 'text/html');
  if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) return null;
  const bytes = await readCapped(res, MAX_HTML);
  const found = bytes && metaImage(new TextDecoder().decode(bytes));
  return found ? new URL(found, res.url || u.href).href : null;
}

async function cover(request) {
  const page = safeUrl(new URL(request.url).searchParams.get('url') || '');
  if (!page) return fail(400);
  try {
    const img = safeUrl((await findImage(page)) || '');
    if (!img) return fail(404);
    const res = await get(img.href, 'image/*');
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.startsWith('image/')) return fail(404);
    const body = await readCapped(res, MAX_IMAGE);
    if (!body) return fail(413);
    return new Response(body, { headers: { 'content-type': type, 'cache-control': 'no-store' } });
  } catch {
    return fail(502);
  }
}

// The Android app (Capacitor serves it from https://localhost) calls this from another origin.
const ORIGINS = ['https://localhost', 'https://stok-dapur.pages.dev'];

export async function onRequestGet({ request }) {
  const res = await cover(request);
  const origin = request.headers.get('origin');
  res.headers.set('vary', 'Origin');
  if (ORIGINS.includes(origin)) res.headers.set('access-control-allow-origin', origin);
  return res;
}
