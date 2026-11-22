// POST /api/ics (form field `ics`) -> the same text back as a calendar file.
// iPhone's home-screen app can't open a calendar file made on the phone, but it opens one served
// from a real https address straight into "Add to Calendar". Stateless: nothing is stored or logged.
// POST so the food names and dates stay out of the address (and out of history and server logs).

const MAX = 32_000;

const fail = (status) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

export async function onRequestPost({ request }) {
  let ics;
  try {
    ics = String((await request.formData()).get('ics') || '');
  } catch {
    return fail(400);
  }
  // Only a calendar, never anything a browser would run.
  if (!ics || ics.length > MAX || !ics.startsWith('BEGIN:VCALENDAR\r\n') || !ics.trimEnd().endsWith('END:VCALENDAR')) return fail(400);
  return new Response(ics, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="stok-dapur-reminders.ics"',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

// TEMPORARY (calendar test panel): GET ?test=1 returns a fixed dummy event, no user data.
export function onRequestGet({ request }) {
  if (!new URL(request.url).searchParams.has('test')) return fail(405);
  const d = new Date(Date.now() + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stok Dapur//EN', 'BEGIN:VEVENT', `UID:test-${d}@stok-dapur`,
    `DTSTAMP:${d}T000000Z`, `DTSTART:${d}T090000`, 'DURATION:PT15M', 'SUMMARY:Test reminder (Stok Dapur)', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  return new Response(ics, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="test-reminder.ics"', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
}
