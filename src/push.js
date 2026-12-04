// Expiry notifications (Web Push). The server (functions/api/push.js + worker/) only ever gets this
// phone's push address and a list of mornings. The words, food names included, stay on the phone:
// they're kept in a cache the service worker (public/push-sw.js) reads when the empty push arrives.
// In the Android app there is no Web Push: the same switch schedules phone-side reminders instead
// (@capacitor/local-notifications). Nothing leaves the phone there, so the words go straight in.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { nudgeDays, nudgeTimes } from './logic.js';

const NATIVE = Capacitor.isNativePlatform();

// Public half of the VAPID pair; the private half is a secret on the worker.
const KEY = 'BHokP3L5ioAphwHnhnJ0Hj9re8-6UjnQykbgdBNDzd9S8UaaSph82071xprYeZSlojV9LzIGD8Gcsy6VlUr26-Y';
// Present = on. Holds the push address and list of mornings last sent ("<endpoint> <list>"),
// so something only goes out when one of them changes. On Android it holds the last schedule.
const FLAG = 'dapur-stok-push';
const CACHE = 'stok-push';

// iPhone only has PushManager in the home-screen app (iOS 16.4+), so Safari tabs never see the switch.
export const pushAvailable = () => NATIVE || 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const pushIsOn = () => {
  try {
    // ponytail: Android trusts the flag; if notifications are blocked in Settings later, the bell still shows on
    if (NATIVE) return localStorage.getItem(FLAG) !== null;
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
  if (NATIVE) return syncLocal(state, today, t, name);
  const days = nudgeDays(state.batches, today);
  const texts = Object.fromEntries(days.map(({ day, batches }) => [day, t('push.body', { list: batches.map(name).join(', ') })]));
  const words = { title: t('push.title'), body: t('push.generic'), days: texts };
  await (await caches.open(CACHE)).put('/push-text', new Response(JSON.stringify(words)));
  // iPhone can swap the push address without telling us (or lose it), so the address is part of
  // what's compared: a new address always goes out, and a lost one is made again (permission is already given).
  const sub = await subscription(true);
  const list = JSON.stringify(Object.keys(texts));
  const sent = `${sub.endpoint} ${list}`;
  const old = localStorage.getItem(FLAG) || '';
  if (old === sent) return;
  const r = await fetch('/api/push', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint, days: JSON.parse(list) }),
  });
  if (!r.ok) return;
  localStorage.setItem(FLAG, sent);
  const was = old.split(' ')[0];
  if (was.startsWith('https://') && was !== sub.endpoint) forget(was).catch(() => {});
}

const forget = (endpoint) =>
  fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint }) });

// Android: replace the scheduled reminders whenever the list of mornings or their words change.
// FLAG holds what was last scheduled.
async function syncLocal(state, today, t, name) {
  const list = nudgeTimes(nudgeDays(state.batches, today), new Date()).map(({ id, at, batches }) => ({
    id,
    title: t('push.title'),
    body: t('push.body', { list: batches.map(name).join(', ') }),
    schedule: { at },
  }));
  const key = JSON.stringify(list);
  if (localStorage.getItem(FLAG) === key) return;
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map((n) => ({ id: n.id })) });
  if (list.length) await LocalNotifications.schedule({ notifications: list });
  localStorage.setItem(FLAG, key);
}

// Returns '' when on, else the i18n key saying why not.
export async function turnOnPush(state, today, t, name) {
  if (NATIVE) {
    if ((await LocalNotifications.requestPermissions()).display !== 'granted') return 'push.blocked';
  } else {
    if ((await Notification.requestPermission()) !== 'granted') return 'push.blocked';
    await subscription(true);
  }
  localStorage.setItem(FLAG, ''); // '' never matches a list, so the sync below always sends
  await syncPush(state, today, t, name);
  return localStorage.getItem(FLAG) === '' ? 'push.fail' : '';
}

export async function turnOffPush() {
  if (NATIVE) {
    const { notifications } = await LocalNotifications.getPending();
    if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map((n) => ({ id: n.id })) });
    localStorage.removeItem(FLAG);
    return;
  }
  const sub = await subscription(false);
  if (sub) {
    // If this can't reach the server, the next push there gets "gone" back and the worker forgets it.
    await forget(sub.endpoint).catch(() => {});
    await sub.unsubscribe();
  }
  localStorage.removeItem(FLAG);
  await caches.delete(CACHE);
}
