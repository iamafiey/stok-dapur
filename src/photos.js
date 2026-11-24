import { Capacitor } from '@capacitor/core';
// Recipe photos live in IndexedDB (localStorage is too small). A recipe only keeps the photo id.
import { uid } from './logic.js';

let dbp = null;
function db() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('dapur-stok-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function run(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', mode);
    const req = fn(tx.objectStore('photos'));
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}

const urls = new Map(); // id -> object URL, so each photo is read once

export async function putPhoto(blob) {
  const id = `p-${uid()}`;
  await run('readwrite', (s) => s.put(blob, id));
  return id;
}

export const cachedPhotoUrl = (id) => (id && urls.get(id)) || null;

export async function photoUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const blob = await run('readonly', (s) => s.get(id));
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

// Run when the app opens: photos no recipe points to are gone for good.
// Waiting until then means Undo after deleting a recipe or photo still finds it.
export async function cleanPhotos(keep) {
  const ids = await run('readonly', (s) => s.getAllKeys());
  const drop = ids.filter((id) => !keep.has(id));
  if (drop.length) await run('readwrite', (s) => drop.forEach((id) => s.delete(id)));
}

// Long side 640px. WebP where the browser can make it; Safari can't, so it gets JPEG.
export async function shrink(blob, max = 640) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const out = (type) => new Promise((res) => c.toBlob(res, type, 0.8));
  const webp = await out('image/webp');
  return webp && webp.type === 'image/webp' ? webp : out('image/jpeg');
}

// From the recipe link, via our Pages Function. Throws if there's no usable picture.
// The Android app isn't served from the site, so it calls the site by its full address.
const API = Capacitor.isNativePlatform() ? 'https://stok-dapur.pages.dev' : '';
export async function fetchCover(link) {
  const res = await fetch(`${API}/api/cover?url=${encodeURIComponent(link)}`);
  const blob = await res.blob();
  if (!res.ok || !blob.type.startsWith('image/')) throw new Error('no-cover');
  return blob;
}
