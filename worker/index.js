// Stok Dapur morning nudge. Cron runs at 01:00 UTC (9:00 in Malaysia), reads the KV store that
// functions/api/push.js fills, and sends an empty push to every phone with a nudge due today.
// Empty on purpose: no payload encryption, and the words live on the phone (public/push-sw.js).
// Deploy: cd worker && npx wrangler deploy. Private key: npx wrangler secret put VAPID_PRIVATE_KEY.
// Signing ported from Paper Trail (supabase/functions/nudge/vapid.ts).

const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function signingKey(publicKey, privateKey) {
  const pub = unb64url(publicKey); // 0x04 || x(32) || y(32)
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), d: privateKey, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

async function vapid(origin, subject, key) {
  const part = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

export default {
  async scheduled(_event, env) {
    // ponytail: Malaysia time only (UTC+8, no DST). Store the phone's offset if it ever travels.
    const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const key = await signingKey(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    let cursor;
    do {
      const page = await env.PUSH.list({ cursor });
      for (const { name } of page.keys) {
        const rec = await env.PUSH.get(name, 'json');
        if (!rec || !rec.days.includes(today)) continue;
        const origin = new URL(rec.endpoint).origin;
        const res = await fetch(rec.endpoint, {
          method: 'POST',
          headers: {
            Authorization: `vapid t=${await vapid(origin, env.VAPID_SUBJECT, key)}, k=${env.VAPID_PUBLIC_KEY}`,
            TTL: '43200',
            Urgency: 'normal',
            'Content-Length': '0',
          },
        });
        console.log(origin, res.status, res.ok ? '' : (await res.text()).slice(0, 200));
        // the phone threw this subscription away (app deleted, notifications turned off)
        if (res.status === 404 || res.status === 410) await env.PUSH.delete(name);
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
  },
};
