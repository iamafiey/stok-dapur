// Expiry notifications (Web Push). The server (functions/api/push.js + worker/) only ever gets this
// phone's push address and a list of mornings. The words, food names included, stay on the phone:
// they're kept in a cache the service worker (public/push-sw.js) reads when the empty push arrives.
import { nudgeDays } from './logic.js';

// Public half of the VAPID pair; the private half is a secret on the worker.
const KEY = 'BHokP3L5ioAphwHnhnJ0Hj9re8-6UjnQykbgdBNDzd9S8UaaSph82071xprYeZSlojV9LzIGD8Gcsy6VlUr26-Y';
// Present = on. Holds the list of mornings last sent, so a change only goes out when the list changes.
const FLAG = 'dapur-stok-push';
const CACHE = 'stok-push';

// iPhone only has PushManager in the home-screen app (iOS 16.4+), so Safari tabs never see the switch.
export const pushAvailable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const pushIsOn = () => {
  try {
    return pushAvailable() && Notification.permission === 'granted' && localStorage.getItem(FLAG) !== null;
  } catch {
    return false;
  }
};

const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function subscription(create) {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub || !create) return sub;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64url(KEY) });
}

// Runs after every change while on: refresh the words, and tell the server if the mornings changed.
export async function syncPush(state, today, t, name) {
  if (!pushIsOn()) return;
  const days = nudgeDays(state.batches, today);
  const texts = Object.fromEntries(days.map(({ day, batches }) => [day, t('push.body', { list: batches.map(name).join(', ') })]));
  const words = { title: t('push.title'), body: t('push.generic'), days: texts };
  await (await caches.open(CACHE)).put('/push-text', new Response(JSON.stringify(words)));
  const list = JSON.stringify(Object.keys(texts));
  if (localStorage.getItem(FLAG) === list) return;
  const sub = await subscription(false);
  if (!sub) return;
  const r = await fetch('/api/push', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint, days: JSON.parse(list) }),
  });
  if (r.ok) localStorage.setItem(FLAG, list);
}

// Returns '' when on, else the i18n key saying why not.
export async function turnOnPush(state, today, t, name) {
  if ((await Notification.requestPermission()) !== 'granted') return 'push.blocked';
  await subscription(true);
  localStorage.setItem(FLAG, ''); // '' never matches a list, so the sync below always sends
  await syncPush(state, today, t, name);
  return localStorage.getItem(FLAG) === '' ? 'push.fail' : '';
}

export async function turnOffPush() {
  const sub = await subscription(false);
  if (sub) {
    // If this can't reach the server, the next push there gets "gone" back and the worker forgets it.
    await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe();
  }
  localStorage.removeItem(FLAG);
  await caches.delete(CACHE);
}
