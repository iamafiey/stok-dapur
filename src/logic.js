// Pure logic for Dapur Stok. No React, no browser APIs except in storage helpers.
// Dates are local 'YYYY-MM-DD' strings so there is no timezone drift.

import { FOODS, MONTHS, MONTHS_FULL, makeT, keyFromName, namesFor, recipeView, groupOf, STORAGE_TIPS } from './i18n.js';

// A batch that is this many days past its date and still not ticked off clears itself.
export const AUTO_CLEAR_AFTER_DAYS = 3;
// For one-off things bought with no date entered.
export const ONE_OFF_DEFAULT_DAYS = 5;

/* ---------- dates ---------- */

const pad = (n) => String(n).padStart(2, '0');

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(iso, n) {
  const t = new Date(toUTC(iso) + n * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}

export function daysBetween(fromISO, toISO) {
  return Math.round((toUTC(toISO) - toUTC(fromISO)) / 86400000);
}

export function daysLeft(expiresOn, today) {
  return daysBetween(today, expiresOn);
}

export function fmtDate(iso, lang = 'en') {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[lang][m - 1]}`;
}

export function fmtDateYear(iso, lang = 'en') {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[lang][m - 1]} ${y}`;
}

export function fmtMonthYear(y, monthIndex, lang = 'en') {
  return `${MONTHS_FULL[lang][monthIndex]} ${y}`;
}

export function leftLabel(n, lang = 'en') {
  const t = makeT(lang);
  if (n < 0) return t('left.past', { n: -n });
  if (n === 0) return t('left.today');
  if (n === 1) return t('left.tomorrow');
  if (n >= 60) return t('left.months', { n: Math.round(n / 30) });
  return t('left.days', { n });
}

// 'lepas' (past), 'hari-ni' (today), 'cepat' (1-2 days), 'ok'
export function leftTone(n) {
  if (n < 0) return 'lepas';
  if (n === 0) return 'hari-ni';
  if (n <= 2) return 'cepat';
  return 'ok';
}

export function agoLabel(boughtOn, today, lang = 'en') {
  const t = makeT(lang);
  const n = daysBetween(boughtOn, today);
  if (n <= 0) return t('ago.today');
  if (n === 1) return t('ago.yesterday');
  return t('ago.date', { date: fmtDate(boughtOn, lang) });
}

// "cooked today", "cooked 3 weeks ago"
export function cookedLabel(iso, today, lang = 'en') {
  const t = makeT(lang);
  const n = daysBetween(iso, today);
  if (n <= 0) return t('cooked.today');
  if (n === 1) return t('cooked.yesterday');
  if (n < 14) return t('cooked.days', { n });
  if (n < 60) return t('cooked.weeks', { n: Math.round(n / 7) });
  return t('cooked.months', { n: Math.round(n / 30) });
}

/* ---------- ids ---------- */

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/* ---------- stock ---------- */

export const isActive = (b) => b.status === 'have';

export function activeBatches(state) {
  return state.batches.filter(isActive).sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
}

// Items to use first: anything with 2 days or fewer left, or already past its date.
export function useFirst(state, today) {
  return activeBatches(state).filter((b) => daysLeft(b.expiresOn, today) <= 2);
}

export function expiresFor(item, today, frozen = false) {
  if (frozen && item.frozenDays) return addDays(today, item.frozenDays);
  return addDays(today, item.shelfDays || ONE_OFF_DEFAULT_DAYS);
}

// Ticking an item off the usual list creates a new batch.
// Items marked "has expiry" need a date passed in as opts.expiresOn.
export function addBatch(state, item, opts) {
  const { today, expiresOn, frozen = false, note = '', id = uid() } = opts;
  const exp = item.hasExpiry ? expiresOn : expiresFor(item, today, frozen);
  if (!exp) return { state, error: 'date' };
  const batch = {
    id,
    itemId: item.id,
    key: item.key || null,
    name: item.name,
    group: item.group,
    boughtOn: today,
    expiresOn: exp,
    frozen: Boolean(frozen),
    note,
    status: 'have',
    closedOn: null,
    sample: false,
  };
  return { state: { ...state, batches: [...state.batches, batch] }, batch };
}

// How long something lasts when you don't enter a date: by category, with a few foods that differ.
const GROUP_DAYS = { sayur: 5, buah: 5, protein: 2, susu: 7, pantri: 90, perencah: 180, lain: ONE_OFF_DEFAULT_DAYS };
const KEY_DAYS = {
  telur: 21, roti: 4, 'roti-canai': 60, nugget: 60, sosej: 30, tauhu: 3, tempe: 5, kentang: 14, 'bawang-besar': 21,
  'bawang-merah': 21, 'bawang-putih': 21, halia: 14, 'lobak-merah': 14, kobis: 10, keju: 30, mentega: 60, yogurt: 10,
  'air-mineral': 180, epal: 14, oren: 14, limau: 14, 'susu-segar': 7,
  milo: 365, kopi: 365, teh: 365, 'susu-tepung': 365, 'susu-pekat': 365,
};

// What a typed name probably is. "Roti Gardenia" is pantry even though only "roti" is known.
export function guessFood(name) {
  const key = keyFromName(name) || findFood(name);
  const group = groupOf(key) || 'lain';
  return { key, group, days: KEY_DAYS[key] || GROUP_DAYS[group] };
}

// "Tambah benda lain": not on the usual list, so it can carry a reason.
export function addOneOff(state, opts) {
  const { name, expiresOn, note = '', today, id = uid() } = opts;
  const clean = (name || '').trim();
  if (!clean) return { state, error: 'name' };
  const batch = {
    id,
    itemId: null,
    key: keyFromName(clean),
    name: clean,
    group: guessFood(clean).group,
    boughtOn: today,
    expiresOn: expiresOn || addDays(today, guessFood(clean).days),
    frozen: false,
    note: note.trim(),
    status: 'have',
    closedOn: null,
    sample: false,
  };
  return { state: { ...state, batches: [...state.batches, batch] }, batch };
}

// status: 'used' | 'binned' | 'auto'
// After a batch goes into stock: its storage tip, but only on the first two buys of that food.
// Counts every batch of the food (used and binned too), not sample data. Call with the new state.
export function tipForPurchase(state, batch) {
  const tip = batch && batch.key && STORAGE_TIPS[batch.key];
  if (!tip) return null;
  const buys = state.batches.filter((b) => b.key === batch.key && !b.sample).length;
  return buys <= 2 ? tip : null;
}

// "3 ulas bawang putih" -> { qty: '3 ulas', rest: 'bawang putih' }, for the recipe sheet's two columns.
// Display only: stored ingredients never change. Lines without a leading amount come back as rest.
const QTY_UNITS = [
  'sudu besar', 'sudu kecil', 'sudu teh', 'sudu', 'cawan', 'ulas', 'inci', 'biji', 'batang', 'helai', 'keping', 'ekor', 'ikat',
  'genggam', 'tangkai', 'ruas', 'paket', 'tin', 'sdb', 'sdk', 'kg', 'g', 'gm', 'gram', 'ml', 'l', 'liter',
  'tbsp', 'tsp', 'cups?', 'cloves?', 'inch(?:es)?', 'pieces?', 'pcs', 'stalks?', 'sprigs?', 'cans?', 'packets?', 'handfuls?', 'slices?',
];
const NUM = String.raw`(?:\d+(?:[.,/]\d+)?\s*[½¼¾⅓⅔]?|[½¼¾⅓⅔])`;
const QTY_RE = new RegExp(String.raw`^(${NUM}(?:\s*(?:-|–|to|hingga)\s*${NUM})?(?:\s*(?:${QTY_UNITS.join('|')})\b\.?)?)\s+(\S.*)$`, 'i');
export function splitQty(line) {
  const s = String(line || '').trim();
  const m = s.match(QTY_RE);
  return m ? { qty: m[1], rest: m[2] } : { qty: '', rest: s };
}

export function closeBatch(state, batchId, status, today) {
  return {
    ...state,
    batches: state.batches.map((b) =>
      b.id === batchId && isActive(b) ? { ...b, status, closedOn: today } : b
    ),
  };
}

export function setBatchNote(state, batchId, note) {
  return { ...state, batches: state.batches.map((b) => (b.id === batchId ? { ...b, note } : b)) };
}

// Forgot to tap "Dah guna"? Past the date by a few days and it clears itself,
// marked 'auto' so it never counts as a thrown-away item.
export function sweep(state, today) {
  let changed = false;
  const batches = state.batches.map((b) => {
    if (isActive(b) && daysLeft(b.expiresOn, today) < -AUTO_CLEAR_AFTER_DAYS) {
      changed = true;
      return { ...b, status: 'auto', closedOn: addDays(b.expiresOn, AUTO_CLEAR_AFTER_DAYS) };
    }
    return b;
  });
  return prunePlan(changed ? { ...state, batches } : state, today);
}

export function countInStock(state, itemId) {
  return state.batches.filter((b) => isActive(b) && b.itemId === itemId).length;
}

/* ---------- usual list ---------- */

export function saveItem(state, item) {
  const clean = { ...item, name: (item.name || '').trim() };
  if (!clean.name) return { state, error: 'name' };
  clean.key = keyFromName(clean.name);
  if (!clean.group) clean.group = guessFood(clean.name).group;
  const exists = state.items.some((i) => i.id === clean.id);
  const items = exists ? state.items.map((i) => (i.id === clean.id ? clean : i)) : [...state.items, clean];
  return { state: { ...state, items } };
}

export function deleteItem(state, itemId) {
  return { ...state, items: state.items.filter((i) => i.id !== itemId) };
}

/* ---------- recipes ---------- */

export const norm = (s) => (s || '').toLowerCase().trim();

function sameWords(a, b) {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  // Whole words only, so "ayam" never matches "bayam". "telur" still matches "telur ayam".
  return x === y || ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `);
}

// Does this recipe ingredient match this batch? Foods with a key match across languages
// (Chicken = Ayam). Anything else falls back to whole-word name matching.
export function matches(ingredient, batch) {
  if (ingredient.key && batch.key) return ingredient.key === batch.key;
  const a = namesFor(ingredient);
  const b = namesFor(batch);
  return a.some((x) => b.some((y) => sameWords(x, y)));
}

export function inStock(ingredient, state) {
  return activeBatches(state).some((b) => matches(ingredient, b));
}

// Only "main" ingredients decide a match. Basics are listed for a shelf check.
export function recipeMatch(recipe, state) {
  const mains = recipe.ingredients.filter((i) => i.kind === 'main');
  const mainsHave = mains.filter((i) => inStock(i, state));
  const mainsMissing = mains.filter((i) => !inStock(i, state));
  const basics = recipe.ingredients.filter((i) => i.kind === 'basic');
  return {
    mainsHave,
    mainsMissing,
    basics,
    complete: mains.length > 0 && mainsMissing.length === 0,
    needsDetails: mains.length === 0,
  };
}

function rankRecipes(list) {
  return list.sort((a, b) => {
    const g = Number(b.recipe.status === 'good') - Number(a.recipe.status === 'good');
    if (g) return g;
    const c = Number(b.match.complete) - Number(a.match.complete);
    if (c) return c;
    const m = a.match.mainsMissing.length - b.match.mainsMissing.length;
    if (m) return m;
    return a.recipe.title.localeCompare(b.recipe.title);
  });
}

// Recipes that use this item as a main ingredient. "Cooked and good" first.
export function recipesForItem(entry, state) {
  const list = state.recipes
    .filter((r) => r.ingredients.some((i) => i.kind === 'main' && matches(i, entry)))
    .map((recipe) => ({ recipe, match: recipeMatch(recipe, state) }));
  return rankRecipes(list);
}

// Recipes you can cook right now, those using something to use first coming first.
export function cookableNow(state, today, limit = 3) {
  const urgent = useFirst(state, today);
  const list = state.recipes
    .map((recipe) => ({ recipe, match: recipeMatch(recipe, state) }))
    .filter((x) => x.match.complete)
    .map((x) => ({
      ...x,
      usesUrgent: x.recipe.ingredients.some(
        (i) => i.kind === 'main' && urgent.some((b) => matches(i, b))
      ),
    }));
  list.sort((a, b) => {
    const u = Number(b.usesUrgent) - Number(a.usesUrgent);
    if (u) return u;
    return rankRecipes([a, b])[0] === a ? -1 : 1;
  });
  return list.slice(0, limit);
}

export function saveRecipe(state, recipe) {
  const title = (recipe.title || '').trim();
  if (!title) return { state, error: 'title' };
  const ingredients = recipe.ingredients
    .map((i) => {
      const name = (i.name || '').trim();
      return { name, key: keyFromName(name), kind: i.kind === 'basic' ? 'basic' : 'main' };
    })
    .filter((i) => i.name);
  const steps = (recipe.steps || []).map((s) => s.trim()).filter(Boolean);
  const clean = {
    ...recipe,
    title,
    link: (recipe.link || '').trim(),
    ingredients,
    steps,
    note: (recipe.note || '').trim(),
    minutes: cleanMinutes(recipe.minutes) || null,
    cover: recipe.cover || null,
    edited: true,
  };
  const exists = state.recipes.some((r) => r.id === clean.id);
  const recipes = exists
    ? state.recipes.map((r) => (r.id === clean.id ? clean : r))
    : [...state.recipes, clean];
  return { state: { ...state, recipes } };
}

export function deleteRecipe(state, recipeId) {
  return { ...state, recipes: state.recipes.filter((r) => r.id !== recipeId) };
}

export function setRecipeStatus(state, recipeId, status, note) {
  return {
    ...state,
    recipes: state.recipes.map((r) =>
      r.id === recipeId ? { ...r, status, note: note !== undefined ? note : r.note } : r
    ),
  };
}

// Cook time: whole minutes 1–600. Blank gives null; anything else invalid gives undefined.
export function cleanMinutes(v) {
  const t = String(v ?? '').trim();
  if (!t) return null;
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n >= 1 && n <= 600 ? n : undefined;
}

// No photo: pick the main that says most about the dish. Protein, then veg & herbs, then fruit,
// then any other known food, then the first main; null means the chef hat.
const COVER_RANK = { protein: 0, sayur: 1, buah: 2 };
export function coverFood(recipe) {
  const mains = recipe.ingredients.filter((i) => i.kind === 'main');
  const rank = (i) => (i.key ? COVER_RANK[groupOf(i.key)] ?? 3 : 4);
  const m = mains.reduce((best, i) => (best && rank(best) <= rank(i) ? best : i), null);
  return m ? { key: m.key || null, name: m.name, group: (m.key && groupOf(m.key)) || 'lain' } : null;
}

// Under a card: "@handle" for TikTok profile links, else the site, e.g. "resepi.my".
export function sourceLine(link) {
  const href = safeLink(link);
  if (!href) return '';
  const u = new URL(href);
  const host = u.hostname.replace(/^(www|m)\./, '');
  const handle = /tiktok\.com$/.test(host) && u.pathname.match(/^\/(@[\w.-]+)/);
  if (handle) return handle[1];
  return host.endsWith('tiktok.com') ? 'tiktok.com' : host;
}

// Only http(s) links are opened from the app.
export function safeLink(url) {
  const u = (url || '').trim();
  if (!u) return '';
  const withScheme = /^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}/i.test(u) ? `https://${u}` : '';
  try {
    const parsed = new URL(withScheme);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

/* ---------- calendar and waste ---------- */

export function monthKey(iso) {
  return iso.slice(0, 7);
}

// What happened on each day of a month: bought, and expiring.
export function dayMap(state, y, monthIndex) {
  const key = `${y}-${pad(monthIndex + 1)}`;
  const map = {};
  const slot = (d) => (map[d] = map[d] || { bought: [], expiring: [] });
  state.batches.forEach((b) => {
    if (monthKey(b.boughtOn) === key) slot(b.boughtOn).bought.push(b);
    if (isActive(b) && monthKey(b.expiresOn) === key) slot(b.expiresOn).expiring.push(b);
  });
  return map;
}

export function wasteSummary(state, y, monthIndex) {
  const key = `${y}-${pad(monthIndex + 1)}`;
  const closed = state.batches.filter((b) => b.closedOn && monthKey(b.closedOn) === key);
  const used = closed.filter((b) => b.status === 'used').length;
  const binnedList = closed.filter((b) => b.status === 'binned');
  const auto = closed.filter((b) => b.status === 'auto').length;
  const counts = {};
  binnedList.forEach((b) => {
    const id = b.key || b.name;
    counts[id] = counts[id] || { key: b.key || null, name: b.name, n: 0 };
    counts[id].n += 1;
  });
  const binnedNames = Object.values(counts).sort((a, b) => b.n - a.n);
  return { used, binned: binnedList.length, auto, binnedNames };
}

// Grid cells for a month, weeks start on Monday. null = blank cell.
export function monthGrid(y, monthIndex) {
  const first = new Date(Date.UTC(y, monthIndex, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(y, monthIndex + 1, 0)).getUTCDate();
  const cells = Array(lead).fill(null);
  for (let d = 1; d <= total; d++) cells.push(`${y}-${pad(monthIndex + 1)}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/* ---------- storage ---------- */

export const STORAGE_KEY = 'dapur-stok-v1';

// Older saves had no food keys. Add them from the names so matching works across languages.
// v4 adds optional recipe `cover` (photo id) and `minutes`; nothing to change in old data.
// v5 adds the shopping `basket` (empty to start).
export const STATE_V = 5;
export function migrate(state) {
  if (state.v >= STATE_V) return state;
  let s = state;
  if (!(s.v >= 2)) s = migrateV1(s);
  if (s.v < 3) s = regroup(s);
  return { ...s, basket: s.basket || [], v: STATE_V };
}

// v3: six categories. Anything the app knows moves to its category; unknown things stay put.
function regroup(state) {
  const fix = (x) => {
    if (groupOf(x.key)) return { ...x, group: groupOf(x.key) };
    if ((!x.group || x.group === 'lain') && x.name) return { ...x, group: guessFood(x.name).group };
    return x;
  };
  return { ...state, v: 3, items: state.items.map(fix), batches: state.batches.map(fix), toBuy: (state.toBuy || []).map(fix) };
}

function migrateV1(state) {
  const itemKey = (id) => (state.items.find((i) => i.id === id) || {}).key;
  return {
    ...state,
    v: 2,
    items: state.items.map((i) => ({ ...i, key: i.key !== undefined ? i.key : keyFromName(i.name) })),
    batches: state.batches.map((b) => ({
      ...b,
      key: b.key !== undefined ? b.key : itemKey(b.itemId) || keyFromName(b.name),
    })),
    recipes: state.recipes.map((r) => ({
      ...r,
      ingredients: r.ingredients.map((i) => ({ ...i, key: i.key !== undefined ? i.key : keyFromName(i.name) })),
    })),
  };
}

export function loadState(seed, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    if (!raw) return seed();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items) || !Array.isArray(parsed.batches) || !Array.isArray(parsed.recipes)) {
      return seed();
    }
    return migrate(parsed);
  } catch {
    return seed();
  }
}

export function saveState(state, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/* ---------- recipe library: buckets, search, filters ---------- */

// Where a recipe sits right now. Saved with only a title and link? It "needs details".
export function recipeBucket(match) {
  if (match.needsDetails) return 'details';
  if (match.complete) return 'ready';
  if (match.mainsMissing.length === 1) return 'missing1';
  return 'other';
}

export const BUCKETS = ['ready', 'missing1', 'other', 'details'];

function fold(text) {
  return (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

// Search title (both languages for starter recipes) and every name of every ingredient.
// "fish" finds a recipe that says "ikan", and the other way round.
export function recipeMatchesQuery(recipe, query) {
  const q = fold(query);
  if (!q) return true;
  const hay = [
    recipeView(recipe, 'en').title,
    recipeView(recipe, 'ms').title,
    ...recipe.ingredients.flatMap((i) => namesFor(i)),
  ].map(fold);
  return q.split(' ').every((word) => hay.some((h) => h.includes(word)));
}

// Main ingredients used across the library, most used first. Feeds the ingredient chips.
export function mainKeys(state, limit = 10) {
  const count = new Map();
  for (const r of state.recipes) {
    const seen = new Set();
    for (const i of r.ingredients) {
      if (i.kind !== 'main') continue;
      const id = i.key || fold(i.name);
      if (seen.has(id)) continue;
      seen.add(id);
      const cur = count.get(id) || { id, entry: { key: i.key, name: i.name }, n: 0 };
      cur.n += 1;
      count.set(id, cur);
    }
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}

export function usesMain(recipe, id) {
  return recipe.ingredients.some((i) => i.kind === 'main' && (i.key || fold(i.name)) === id);
}

export function lastCooked(recipe) {
  const list = recipe.cookedOn || [];
  return list.length ? list[list.length - 1] : null;
}

// Library view: everything filtered, grouped by bucket, best first inside each group.
export function libraryView(state, { query = '', status = null, ready = false, mains = [], quick = false } = {}) {
  const rows = state.recipes
    .filter((r) => !quick || (r.minutes && r.minutes <= 30))
    .filter((r) => recipeMatchesQuery(r, query))
    .filter((r) => !status || (status === 'good' ? r.status === 'good' : r.status !== 'good'))
    .filter((r) => mains.length === 0 || mains.some((id) => usesMain(r, id)))
    .map((recipe) => {
      const match = recipeMatch(recipe, state);
      return { recipe, match, bucket: recipeBucket(match) };
    })
    .filter((x) => !ready || x.bucket === 'ready');
  const groups = {};
  for (const b of BUCKETS) groups[b] = rankRecipes(rows.filter((x) => x.bucket === b));
  return { groups, total: rows.length };
}

// One main short, cooked-and-good first. For the Stock screen nudge.
export function oneShort(state, limit = 2) {
  const rows = state.recipes
    .map((recipe) => ({ recipe, match: recipeMatch(recipe, state) }))
    .filter((x) => recipeBucket(x.match) === 'missing1');
  return rankRecipes(rows).slice(0, limit);
}

/* ---------- ingredient sorting (main vs basic) ---------- */

// Things that spoil and decide what you can cook. Everything else is a shelf basic.
export const MAIN_KEYS = new Set([
  'bayam', 'kangkung', 'brokoli', 'sawi', 'kailan', 'kobis', 'kobis-bunga', 'lobak-merah', 'lobak-putih',
  'timun', 'tomato', 'terung', 'bendi', 'kacang-panjang', 'jagung', 'labu', 'kentang', 'taugeh', 'cendawan', 'petai',
  'telur', 'ayam', 'ikan', 'kembung', 'daging-lembu', 'kambing', 'udang', 'sotong', 'ikan-bilis',
  'tauhu', 'tempe', 'nugget', 'sosej', 'roti-canai', 'mee-kuning',
  'pisang', 'epal', 'oren', 'tembikai', 'betik', 'nanas', 'mangga', 'anggur', 'jambu-batu', 'buah-naga',
]);

// Find a known food inside a free-text line: "1 ekor ikan siakap" finds ikan.
// Longer names win, so "sos tiram" beats "tiram" and "serbuk kunyit" beats "kunyit".
export function findFood(text) {
  const x = ` ${fold(text).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `;
  let best = null;
  for (const [key, f] of Object.entries(FOODS)) {
    for (const n of [f.en, f.ms, ...f.alias]) {
      const y = fold(n);
      if (y && x.includes(` ${y} `) && (!best || y.length > best.len)) best = { key, len: y.length };
    }
  }
  return best ? best.key : null;
}

// Words that turn a fresh food into a shelf item: "tepung jagung", "sos cili", "pes cili".
const SHELF_WORDS = ['tepung', 'sos', 'serbuk', 'pes', 'kiub', 'perencah', 'cuka', 'jus', 'kicap', 'minyak', 'flour', 'sauce', 'powder', 'paste', 'stock'];

export function guessKind(text) {
  const words = fold(text).split(/[^a-z]+/);
  if (words.some((w) => SHELF_WORDS.includes(w))) return 'basic';
  const key = keyFromName(text) || findFood(text);
  return key && MAIN_KEYS.has(key) ? 'main' : 'basic';
}

/* ---------- to buy (from "missing 1") ---------- */

export function toBuyList(state) {
  return state.toBuy || [];
}

// Add the missing ingredient, tagged with the recipe it is for. If it is on the usual list,
// link to that row instead of making a second entry.
export function addToBuy(state, ingredient, recipe, title, today) {
  const list = toBuyList(state);
  if (list.some((e) => e.recipeId === recipe.id && matches(ingredient, e))) return state;
  const item = state.items.find((it) => matches(ingredient, it));
  const entry = {
    id: uid(),
    name: item ? item.name : ingredient.name,
    key: item ? item.key : ingredient.key || keyFromName(ingredient.name) || findFood(ingredient.name),
    itemId: item ? item.id : null,
    group: item ? item.group : guessFood(ingredient.name).group,
    recipeId: recipe.id,
    recipeTitle: title,
    addedOn: today,
  };
  return { ...state, toBuy: [...list, entry] };
}

export function removeToBuy(state, id) {
  return { ...state, toBuy: toBuyList(state).filter((e) => e.id !== id) };
}

export function isOnToBuy(state, ingredient, recipeId) {
  return toBuyList(state).some((e) => e.recipeId === recipeId && matches(ingredient, e));
}

// Something just went into stock: clear the to-buy entries it covers and say what it was for.
export function settleToBuy(state, batchId) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) return { state, titles: [] };
  const hit = toBuyList(state).filter((e) => (e.itemId && e.itemId === batch.itemId) || matches(e, batch));
  if (!hit.length) return { state, titles: [] };
  const titles = [...new Set(hit.map((e) => e.recipeTitle))];
  return { state: { ...state, toBuy: toBuyList(state).filter((e) => !hit.includes(e)) }, titles };
}

/* ---------- cooked it ---------- */

// Log a cook, and use up only the batches you confirmed.
export function logCooked(state, recipeId, today, batchIds = []) {
  let next = {
    ...state,
    recipes: state.recipes.map((r) => (r.id === recipeId ? { ...r, cookedOn: [...(r.cookedOn || []), today] } : r)),
  };
  for (const id of batchIds) next = closeBatch(next, id, 'used', today);
  return next;
}

// For each main in stock, its batches, soonest to expire first.
export function batchesForMains(recipe, state) {
  return recipe.ingredients
    .filter((i) => i.kind === 'main')
    .map((ingredient) => ({ ingredient, batches: activeBatches(state).filter((b) => matches(ingredient, b)) }))
    .filter((x) => x.batches.length);
}

/* ---------- shopping: what to buy ---------- */

// Fresh things show up when they're out or about to be. Shelf things (pantry, condiments) only show
// once you've tracked them and they ran out, so untracked bottles don't flood the list.
const FRESH = new Set(['sayur', 'buah', 'protein', 'susu']);

export function needToBuy(state, today) {
  const buy = toBuyList(state);
  const plan = planNeeds(state, today);
  const items = [];
  const soon = []; // still in stock but close to its date: "Might need soon", not "Need to buy"
  for (const item of state.items) {
    const active = activeBatches(state).filter((b) => b.itemId === item.id);
    const forTitles = [...new Set(buy.filter((e) => e.itemId === item.id).map((e) => e.recipeTitle))];
    let reason = null;
    let low = false;
    if (active.length === 0) {
      const tracked = state.batches.some((b) => b.itemId === item.id);
      if (FRESH.has(item.group) || tracked) reason = 'out';
    } else if (FRESH.has(item.group)) {
      // Running out only if *every* batch is close to its date (a frozen pack means you're fine),
      // and not on the day you bought it (fresh chicken starts at 2 days; that's not a reason to buy more).
      const longest = Math.max(...active.map((b) => daysLeft(b.expiresOn, today)));
      const boughtToday = active.some((b) => b.boughtOn === today);
      low = longest <= 2 && !boughtToday;
    }
    const planned = plan.filter((p) => matches(p.ingredient, item)).flatMap((p) => p.uses);
    if (!reason && forTitles.length) reason = 'recipe';
    if (!reason && planned.length) reason = 'plan';
    // Asked for (To buy, a planned meal) beats running low: it stays in Need to buy.
    const left = active.length ? Math.max(...active.map((b) => daysLeft(b.expiresOn, today))) : null;
    if (reason) items.push({ item, reason, forTitles, planned, left });
    else if (low) soon.push({ item, reason: 'low', forTitles, planned, left });
  }
  // Planned meals that need something not on the usual list and not already in To buy.
  const extras = buy.filter((e) => !e.itemId);
  const planExtras = plan
    .filter((p) => !state.items.some((it) => matches(p.ingredient, it)) && !extras.some((e) => matches(p.ingredient, e)))
    .map((p) => ({
      id: `plan-${p.ingredient.key || p.ingredient.name}`,
      name: p.ingredient.name,
      key: p.ingredient.key || keyFromName(p.ingredient.name) || findFood(p.ingredient.name),
      group: guessFood(p.ingredient.name).group,
      planned: p.uses,
      fromPlan: true,
    }));
  return { items, soon, extras, planExtras };
}

/* ---------- shopping basket ---------- */

// Ticking in Shop puts things in the basket; nothing goes into stock until Done shopping.
// An entry is { id, itemId } for a usual item, or { id, name, note } for anything else
// (a To buy extra or a planned meal's ingredient). It is saved, so closing the app mid-shop keeps it.
export function basketList(state) {
  return state.basket || [];
}

export function inBasket(state, id) {
  return basketList(state).some((e) => e.id === id);
}

export function toggleBasket(state, entry) {
  const list = basketList(state);
  return { ...state, basket: inBasket(state, entry.id) ? list.filter((e) => e.id !== entry.id) : [...list, entry] };
}

// The basket's usual items that need a question before they go in: an expiry date, or fresh/frozen.
export function tripQuestions(state) {
  return basketList(state)
    .map((e) => ({ entry: e, item: e.itemId && state.items.find((i) => i.id === e.itemId) }))
    .filter((x) => x.item && (x.item.hasExpiry || x.item.frozenDays))
    .map(({ entry, item }) => ({ id: entry.id, item, ask: item.hasExpiry ? 'date' : 'frozen' }));
}

// How long a food usually lasts, for a skipped expiry date.
export function usualDays(item) {
  return KEY_DAYS[item.key] || GROUP_DAYS[item.group] || ONE_OFF_DEFAULT_DAYS;
}

// Everything in the basket goes into stock in one go, and the basket empties.
// answers: { [entryId]: { expiresOn } | { frozen } | { skip: true } }. A skipped date gets the food's usual shelf life.
// noteFor(titles) words the "For <recipe>" note, as when ticking one thing. Returns the new state and the batches added.
export function doneShopping(state, answers, today, noteFor) {
  let next = state;
  const added = [];
  for (const e of basketList(state)) {
    let r;
    if (e.itemId) {
      const item = state.items.find((i) => i.id === e.itemId);
      if (!item) continue; // deleted while in the basket
      const a = answers[e.id] || {};
      const skip = item.hasExpiry && (a.skip || !a.expiresOn);
      const opts = skip ? { expiresOn: addDays(today, usualDays(item)) } : a;
      r = addBatch(next, item, { today, ...opts });
    } else {
      r = addOneOff(next, { name: e.name, note: e.note || '', today });
    }
    if (r.error) continue;
    const s = settleToBuy(r.state, r.batch.id);
    next = s.titles.length && !r.batch.note ? setBatchNote(s.state, r.batch.id, noteFor(s.titles)) : s.state;
    added.push(next.batches.find((b) => b.id === r.batch.id));
  }
  return { state: { ...next, basket: [] }, added };
}

/* ---------- freezer ---------- */

export function canFreeze(state, batch) {
  const item = state.items.find((i) => i.id === batch.itemId);
  return Boolean(item && item.frozenDays && !batch.frozen);
}

// Bought fresh, froze it later: the date restarts from today at the frozen shelf life.
export function freezeBatch(state, batchId, today) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch || !canFreeze(state, batch)) return state;
  const item = state.items.find((i) => i.id === batch.itemId);
  return {
    ...state,
    batches: state.batches.map((b) => (b.id === batchId ? { ...b, frozen: true, expiresOn: addDays(today, item.frozenDays) } : b)),
  };
}

/* ---------- weekly plan (only your own recipes) ---------- */

export const PLAN_DAYS = 7;

// Rolling week from today, so there is never a "next week" to switch to.
export function planDays(today, n = PLAN_DAYS) {
  return Array.from({ length: n }, (_, i) => addDays(today, i));
}

// 0 = Monday … 6 = Sunday, matching DOW.
export function weekdayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function planFor(state, iso) {
  const ids = (state.plan && state.plan[iso]) || [];
  return ids.map((id) => state.recipes.find((r) => r.id === id)).filter(Boolean);
}

export function addToPlan(state, iso, recipeId) {
  const plan = { ...(state.plan || {}) };
  const list = plan[iso] || [];
  if (list.includes(recipeId)) return state;
  plan[iso] = [...list, recipeId];
  return { ...state, plan };
}

export function removeFromPlan(state, iso, recipeId) {
  const plan = { ...(state.plan || {}) };
  plan[iso] = (plan[iso] || []).filter((id) => id !== recipeId);
  if (!plan[iso].length) delete plan[iso];
  return { ...state, plan };
}

// Days that have passed drop off. Nothing to clean up by hand.
export function prunePlan(state, today) {
  if (!state.plan) return state;
  const keep = Object.fromEntries(Object.entries(state.plan).filter(([iso, ids]) => iso >= today && ids.length));
  return Object.keys(keep).length === Object.keys(state.plan).length ? state : { ...state, plan: keep };
}

export function isPlanned(state, recipeId, today) {
  return planDays(today).filter((iso) => ((state.plan || {})[iso] || []).includes(recipeId));
}

const mainsOf = (r) => r.ingredients.filter((i) => i.kind === 'main');

// Suggestions for one day, from your library only. Ranked by: can cook / one short,
// uses something to use first, shares a main with the rest of the week (so a bunch gets finished).
export function planSuggestions(state, today, iso) {
  const urgent = useFirst(state, today);
  const week = planDays(today).flatMap((d) => planFor(state, d).map((r) => ({ d, r })));
  const onDay = new Set(((state.plan || {})[iso] || []));
  return state.recipes
    .filter((r) => !onDay.has(r.id))
    .map((recipe) => {
      const match = recipeMatch(recipe, state);
      const bucket = recipeBucket(match);
      const mains = mainsOf(recipe);
      const usesUrgent = urgent.filter((b) => mains.some((i) => matches(i, b)));
      const overlap = [];
      for (const { d, r } of week) {
        if (r.id === recipe.id) continue;
        for (const i of mains) if (mainsOf(r).some((j) => matches(i, j)) && !overlap.some((o) => matches(o.ingredient, i))) overlap.push({ ingredient: i, iso: d, recipe: r });
      }
      const already = week.some((w) => w.r.id === recipe.id);
      let score = { ready: 100, missing1: 50, other: 10, details: -100 }[bucket];
      score += usesUrgent.length * 30 + overlap.length * 15 + (recipe.status === 'good' ? 5 : 0) - (already ? 40 : 0);
      return { recipe, match, bucket, score, usesUrgent, overlap, already };
    })
    .filter((x) => x.bucket !== 'details')
    .sort((a, b) => b.score - a.score || a.recipe.id.localeCompare(b.recipe.id));
}

// Missing mains for meals planned from today on. Earliest day wins when two meals need the same thing.
export function planNeeds(state, today) {
  const out = [];
  for (const iso of planDays(today)) {
    for (const recipe of planFor(state, iso)) {
      for (const ing of mainsOf(recipe)) {
        if (inStock(ing, state)) continue;
        const hit = out.find((o) => matches(o.ingredient, ing));
        if (hit) {
          if (!hit.uses.some((u) => u.recipe.id === recipe.id)) hit.uses.push({ iso, recipe });
        } else out.push({ ingredient: ing, uses: [{ iso, recipe }] });
      }
    }
  }
  return out;
}

/* ---------- calendar reminders (.ics, no server) ---------- */
// One reminder per expiry day, at 9:00 the day before. Frozen things and anything with a day
// or less left are skipped: the Use first card already covers those.
export function reminderDays(batches, today) {
  const days = {};
  for (const b of batches) {
    if (isActive(b) && !b.frozen && b.expiresOn && daysLeft(b.expiresOn, today) > 1) (days[b.expiresOn] ||= []).push(b);
  }
  return Object.keys(days).sort().map((date) => ({ date, batches: days[date] }));
}

const icsText = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');

// title/body take a day's batches. Times are floating (phone's local time). The UID is stable,
// so adding the same trip twice updates the events instead of doubling them.
// ponytail: no 75-octet line folding; calendar apps accept long lines. Fold if one ever refuses.
export function remindersIcs(days, title, body, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const ymd = (iso) => iso.replace(/-/g, '');
  const events = days.flatMap(({ date, batches }) => [
    'BEGIN:VEVENT',
    `UID:${ymd(date)}-${batches.map((b) => b.id).sort().join('-')}@stok-dapur`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${ymd(addDays(date, -1))}T090000`,
    'DURATION:PT15M',
    `SUMMARY:${icsText(title(batches))}`,
    `DESCRIPTION:${icsText(body(batches))}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${icsText(title(batches))}`,
    'END:VALARM',
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stok Dapur//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}
