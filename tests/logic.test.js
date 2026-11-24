import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitQty, nudgeDays, nudgeTimes, STATE_V, basketList, inBasket, toggleBasket, tripQuestions, doneShopping,
  addDays, addMonths, daysLeft, fmtDate, leftLabel, leftTone, monthGrid,
  addBatch, addOneOff, closeBatch, saveItem, sweep, useFirst, activeBatches,
  recipeMatch, recipesForItem, cookableNow, saveRecipe, setRecipeStatus,
  wasteSummary, dayMap, safeLink, loadState, saveState, migrate, matches, STORAGE_KEY,
  libraryView, recipeMatchesQuery, guessKind, findFood, addToBuy, settleToBuy, isOnToBuy, toBuyList,
  logCooked, batchesForMains, oneShort, mainKeys, cookedLabel, needToBuy, freezeBatch, canFreeze,
  planDays, weekdayIndex, planFor, addToPlan, removeFromPlan, prunePlan, planSuggestions, planNeeds,
  coverFood, sourceLine, cleanMinutes, tipForPurchase,
} from '../src/logic.js';
import { STR, FOODS, SEED_TEXT, STORAGE_TIPS, keyFromName, foodName, recipeView, makeT, groupOf } from '../src/i18n.js';
import { seedState, sampleBatches } from '../src/seed.js';

const T = '2026-11-21';
const item = (state, id) => state.items.find((i) => i.id === id);

test('date helpers', () => {
  assert.equal(addDays('2026-11-29', 3), '2026-12-02');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(daysLeft('2026-11-24', T), 3);
  assert.equal(fmtDate('2026-11-21'), '21 Nov');
  assert.equal(fmtDate('2026-08-03'), '3 Aug');
  assert.equal(fmtDate('2026-08-03', 'ms'), '3 Ogo');
});

test('labels and tones', () => {
  assert.equal(leftLabel(-2), 'Expired 2 days ago');
  assert.equal(leftLabel(-1), 'Expired 1 day ago');
  assert.equal(leftLabel(0), 'Today');
  assert.equal(leftLabel(1), 'Tomorrow');
  assert.equal(leftLabel(5), '5 days left');
  assert.equal(leftLabel(240), '8 months left');
  assert.equal(leftLabel(-2, 'ms'), 'Lepas 2 hari');
  assert.equal(leftLabel(0, 'ms'), 'Hari ni');
  assert.equal(leftLabel(1, 'ms'), 'Esok');
  assert.equal(leftLabel(5, 'ms'), '5 hari lagi');
  assert.equal(leftLabel(240, 'ms'), '8 bulan lagi');
  assert.equal(leftTone(-1), 'lepas');
  assert.equal(leftTone(2), 'cepat');
  assert.equal(leftTone(3), 'ok');
});

test('ticking fresh item uses shelf-life default, frozen uses frozen days', () => {
  let s = seedState();
  let r = addBatch(s, item(s, 'i-bayam'), { today: T });
  assert.equal(r.batch.expiresOn, addDays(T, 3));
  r = addBatch(r.state, item(s, 'i-ayam'), { today: T, frozen: true });
  assert.equal(r.batch.expiresOn, addDays(T, 90));
  assert.equal(r.batch.frozen, true);
  assert.equal(r.state.batches.length, 2);
});

test('same item twice makes two batches, oldest date first', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-bayam'), { today: '2026-11-18' }).state;
  s = addBatch(s, item(s, 'i-bayam'), { today: T }).state;
  const list = activeBatches(s);
  assert.equal(list.length, 2);
  assert.ok(list[0].expiresOn < list[1].expiresOn);
});

test('expiry items need a date', () => {
  const s = seedState();
  const bad = addBatch(s, item(s, 'i-kicap'), { today: T });
  assert.equal(bad.error, 'date');
  assert.equal(bad.state.batches.length, 0);
  const ok = addBatch(s, item(s, 'i-kicap'), { today: T, expiresOn: '2027-06-01' });
  assert.equal(ok.batch.expiresOn, '2027-06-01');
});

test('one-off keeps its reason and defaults to 5 days', () => {
  const s = seedState();
  const r = addOneOff(s, { name: ' Labu ', note: 'Sup labu', today: T });
  assert.equal(r.batch.name, 'Labu');
  assert.equal(r.batch.expiresOn, addDays(T, 5));
  assert.equal(r.batch.note, 'Sup labu');
  assert.equal(addOneOff(s, { name: '  ', today: T }).error, 'name');
});

test('use-first picks 2 days or fewer, including past', () => {
  const s = { ...seedState(), batches: sampleBatches(T) };
  const keys = useFirst(s, T).map((b) => b.key);
  assert.deepEqual(keys.sort(), ['ayam', 'bayam', 'kangkung']);
});

test('closing a batch records status and date; closed ones leave stock', () => {
  let s = { ...seedState(), batches: sampleBatches(T) };
  s = closeBatch(s, 's-bayam', 'used', T);
  assert.equal(activeBatches(s).some((b) => b.id === 's-bayam'), false);
  assert.equal(s.batches.find((b) => b.id === 's-bayam').closedOn, T);
});

test('sweep clears forgotten items as auto, never as binned', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-bayam'), { today: '2026-11-10' }).state; // expires 13 Nov
  const swept = sweep(s, T);
  assert.equal(swept.batches[0].status, 'auto');
  assert.equal(wasteSummary(swept, 2026, 10).binned, 0);
  assert.equal(wasteSummary(swept, 2026, 10).auto, 1);
  // not yet past the grace window
  const keep = sweep(s, '2026-11-15');
  assert.equal(keep.batches[0].status, 'have');
  // unchanged state returns the same object (no needless re-render)
  assert.equal(sweep(keep, '2026-11-15'), keep);
});

test('recipe match only counts main ingredients', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-bayam'), { today: T }).state;
  const bayamTelur = s.recipes.find((r) => r.id === 'r-bayam-telur');
  let m = recipeMatch(bayamTelur, s);
  assert.equal(m.complete, false);
  assert.deepEqual(m.mainsMissing.map((i) => i.key), ['telur']);
  assert.ok(m.basics.some((i) => i.key === 'bawang-putih'));
  s = addBatch(s, item(s, 'i-telur'), { today: T }).state;
  m = recipeMatch(bayamTelur, s);
  assert.equal(m.complete, true);
});

test('ayam never matches bayam, but telur matches telur ayam', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-bayam'), { today: T }).state;
  const ayam = s.recipes.find((r) => r.id === 'r-ayam-kunyit');
  assert.equal(recipeMatch(ayam, s).complete, false);
  assert.equal(recipesForItem({ name: 'Bayam', key: 'bayam' }, s).some((x) => x.recipe.id === 'r-ayam-kunyit'), false);
  s = addOneOff(s, { name: 'Telur ayam kampung', today: T }).state;
  const dadar = { id: 'd', title: 'Dadar', ingredients: [{ name: 'Telur', key: 'telur', kind: 'main' }], steps: [], status: 'untried', link: '', note: '' };
  assert.equal(recipeMatch(dadar, s).complete, true);
});

test('basics in the stock list never decide a match', () => {
  // Brokoli recipe needs only brokoli as main; sos tiram is a basic.
  let s = seedState();
  s = addBatch(s, item(s, 'i-brokoli'), { today: T }).state;
  const r = s.recipes.find((x) => x.id === 'r-brokoli-tiram');
  assert.equal(recipeMatch(r, s).complete, true);
});

test('recipes for an item rank cooked-and-good first', () => {
  let s = seedState();
  s = saveRecipe(s, {
    id: 'r-extra', title: 'Telur dadar', link: '', status: 'untried', note: '',
    ingredients: [{ name: 'Telur', kind: 'main' }], steps: ['Goreng.'],
  }).state;
  s = saveRecipe(s, {
    id: 'r-x2', title: 'Telur masak kicap', link: '', status: 'untried', note: '',
    ingredients: [{ name: 'Telur', kind: 'main' }], steps: ['Masak.'],
  }).state;
  s = setRecipeStatus(s, 'r-x2', 'good', 'kurang manis');
  const list = recipesForItem({ name: 'Eggs', key: 'telur' }, s);
  assert.equal(list[0].recipe.id, 'r-x2');
  assert.equal(list[0].recipe.note, 'kurang manis');
});

test('cookable now prefers recipes that use something to use first', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-brokoli'), { today: T }).state; // 7 days
  s = addBatch(s, item(s, 'i-bayam'), { today: addDays(T, -2) }).state; // 1 day left
  s = addBatch(s, item(s, 'i-telur'), { today: T }).state;
  const list = cookableNow(s, T);
  assert.equal(list[0].recipe.id, 'r-bayam-telur');
  assert.ok(list.every((x) => x.match.complete));
});

test('saving a recipe needs a title; no mains means it needs details', () => {
  const s = seedState();
  assert.equal(saveRecipe(s, { id: 'a', title: ' ', ingredients: [{ name: 'x', kind: 'main' }], steps: [] }).error, 'title');
  assert.equal(saveRecipe(s, { id: 'a', title: 'T', ingredients: [{ name: 'garam', kind: 'basic' }], steps: [] }).error, undefined);
  const ok = saveRecipe(s, { id: 'a', title: 'T', ingredients: [{ name: 'ikan', kind: 'main' }, { name: '', kind: 'basic' }], steps: ['', 'a'] });
  assert.equal(ok.state.recipes.at(-1).ingredients.length, 1);
  assert.deepEqual(ok.state.recipes.at(-1).steps, ['a']);
});

test('links: only http(s) is kept', () => {
  assert.equal(safeLink('https://www.tiktok.com/@x/video/1'), 'https://www.tiktok.com/@x/video/1');
  assert.equal(safeLink('instagram.com/p/abc'), 'https://instagram.com/p/abc');
  assert.equal(safeLink('javascript:alert(1)'), '');
  assert.equal(safeLink('  '), '');
});

test('calendar grid starts on Monday and covers the month', () => {
  const cells = monthGrid(2026, 10); // Nov 2026 starts on Sunday
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.indexOf('2026-11-01'), 6);
  assert.equal(cells.filter(Boolean).length, 30);
});

test('day map and waste summary', () => {
  let s = { ...seedState(), batches: sampleBatches(T) };
  const map = dayMap(s, 2026, 10);
  assert.ok(map[T].bought.length >= 1);
  s = closeBatch(s, 's-bayam', 'binned', T);
  s = closeBatch(s, 's-kangkung', 'binned', T);
  s = closeBatch(s, 's-telur', 'used', T);
  const w = wasteSummary(s, 2026, 10);
  assert.equal(w.used, 1);
  assert.equal(w.binned, 2);
  assert.equal(w.binnedNames.length, 2);
  assert.equal(w.binnedNames[0].n, 1);
});

test('storage: round trip, bad data falls back to seed, failures do not throw', () => {
  const mem = {};
  const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const s = seedState();
  assert.equal(saveState(s, storage), true);
  assert.equal(loadState(seedState, storage).items.length, s.items.length);
  mem[STORAGE_KEY] = '{not json';
  assert.equal(loadState(seedState, storage).items.length, s.items.length);
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.equal(saveState(s, full), false);
});

/* ---------- language and food keys ---------- */

test('typing a food in either language finds the same key', () => {
  assert.equal(keyFromName('Chicken'), 'ayam');
  assert.equal(keyFromName('  ayam '), 'ayam');
  assert.equal(keyFromName('egg'), 'telur');
  assert.equal(keyFromName('Eggs'), 'telur');
  assert.equal(keyFromName('Oyster sauce'), 'sos-tiram');
  assert.equal(keyFromName('Sos tiram'), 'sos-tiram');
  assert.equal(keyFromName('rambutan'), null);
});

test('food names follow the language until the user types their own', () => {
  assert.equal(foodName({ key: 'ayam', name: 'Chicken' }, 'en'), 'Chicken');
  assert.equal(foodName({ key: 'ayam', name: 'Chicken' }, 'ms'), 'Ayam');
  assert.equal(foodName({ key: null, name: 'Dragon fruit' }, 'ms'), 'Dragon fruit');
});

test('matching works across languages', () => {
  // Item saved in English, recipe ingredient typed in Malay
  const batch = { name: 'Chicken', key: 'ayam' };
  assert.equal(matches({ name: 'Ayam', key: 'ayam' }, batch), true);
  // Keyless one-off still matches by name in either language
  const oneOff = { name: 'Telur ayam kampung', key: null };
  assert.equal(matches({ name: 'Eggs', key: 'telur' }, oneOff), true);
  // ayam never matches bayam
  assert.equal(matches({ name: 'Ayam', key: 'ayam' }, { name: 'Bayam', key: 'bayam' }), false);
});

test('a recipe typed in English matches stock ticked in Malay mode', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-ayam'), { today: T }).state;
  const r = saveRecipe(s, {
    id: 'mine', title: 'My chicken soup', link: '', status: 'untried', note: '',
    ingredients: [{ name: 'Chicken', kind: 'main' }, { name: 'Garlic', kind: 'basic' }], steps: [],
  });
  const saved = r.state.recipes.find((x) => x.id === 'mine');
  assert.equal(saved.ingredients[0].key, 'ayam');
  assert.equal(recipeMatch(saved, r.state).complete, true);
});

test('seeded items and recipes show in the chosen language, until edited', () => {
  const s = seedState();
  const rec = s.recipes.find((r) => r.id === 'r-ayam-kunyit');
  assert.equal(recipeView(rec, 'en').title, 'Turmeric fried chicken');
  assert.equal(recipeView(rec, 'ms').title, 'Ayam goreng kunyit');
  const edited = saveRecipe(s, { ...recipeView(rec, 'en'), title: 'Mum\'s chicken' }).state.recipes.find((r) => r.id === 'r-ayam-kunyit');
  assert.equal(recipeView(edited, 'ms').title, "Mum's chicken");
  assert.equal(foodName(s.items.find((i) => i.id === 'i-minyak'), 'ms'), 'Minyak masak');
  assert.equal(foodName(s.items.find((i) => i.id === 'i-minyak'), 'en'), 'Cooking oil');
});

test('renaming a seeded item keeps matching when the new name is a known food', () => {
  let s = seedState();
  const bayam = s.items.find((i) => i.id === 'i-bayam');
  s = saveItem(s, { ...bayam, name: 'Spinach' }).state;
  assert.equal(s.items.find((i) => i.id === 'i-bayam').key, 'bayam');
  s = saveItem(s, { ...bayam, name: 'Rambutan' }).state;
  assert.equal(s.items.find((i) => i.id === 'i-bayam').key, null);
});

test('English and Malay have exactly the same string keys, none empty', () => {
  const en = Object.keys(STR.en).sort();
  const ms = Object.keys(STR.ms).sort();
  assert.deepEqual(en, ms);
  for (const k of en) {
    assert.ok(STR.en[k].length > 0, `en ${k} empty`);
    assert.ok(STR.ms[k].length > 0, `ms ${k} empty`);
  }
});

test('placeholders match between languages', () => {
  const vars = (s) => (s.match(/\{(\w+)\}/g) || []).sort().join(',');
  for (const k of Object.keys(STR.en)) assert.equal(vars(STR.en[k]), vars(STR.ms[k]), `placeholders differ in ${k}`);
});

test('every starter recipe has text in both languages with matching step counts', () => {
  for (const [id, v] of Object.entries(SEED_TEXT)) {
    assert.ok(v.en.title && v.ms.title, id);
    assert.equal(v.en.steps.length, v.ms.steps.length, id);
  }
});

test('plural helper and interpolation', () => {
  const t = makeT('en');
  assert.equal(t('stock.hero.count', { n: 1 }), '1 thing running out.');
  assert.equal(t('stock.hero.count', { n: 3 }), '3 things running out.');
  assert.equal(makeT('ms')('stock.hero.count', { n: 3 }), '3 benda hampir tamat.');
  assert.equal(t('no.such.key'), 'no.such.key');
});

test('every food has both names', () => {
  for (const [k, f] of Object.entries(FOODS)) assert.ok(f.en && f.ms, k);
});

test('old saves without keys are upgraded', () => {
  const old = {
    v: 1,
    items: [{ id: 'i-ayam', name: 'Ayam', group: 'protein', hasExpiry: false, shelfDays: 2, frozenDays: 90 }],
    batches: [{ id: 'b1', itemId: 'i-ayam', name: 'Ayam', group: 'protein', boughtOn: T, expiresOn: T, status: 'have', closedOn: null }],
    recipes: [{ id: 'r1', title: 'X', link: '', status: 'untried', note: '', ingredients: [{ name: 'Ayam', kind: 'main' }], steps: [] }],
  };
  const up = migrate(old);
  assert.equal(up.v, STATE_V);
  assert.equal(up.items[0].key, 'ayam');
  assert.equal(up.batches[0].key, 'ayam');
  assert.equal(up.recipes[0].ingredients[0].key, 'ayam');
  assert.equal(migrate(up), up);
});

test('every illustrated food has a picture file and every picture has a food', async () => {
  const { readdirSync } = await import('node:fs');
  const files = readdirSync(new URL('../public/food', import.meta.url)).map((f) => f.replace('.webp', ''));
  const known = new Set(Object.keys(FOODS));
  for (const f of files) assert.ok(known.has(f) || ['kicap-manis', 'minyak-masak', 'serbuk-kunyit'].includes(f), `no food for ${f}`);
  assert.ok(files.length >= 100);
});

/* ---------- recipe library ---------- */

const stocked = (keys) => {
  let s = seedState();
  for (const k of keys) {
    const it = s.items.find((i) => i.key === k);
    s = addBatch(s, it, { today: T, expiresOn: '2026-12-30' }).state;
  }
  return s;
};

test('library groups recipes: ready, missing 1, other, needs details', () => {
  let s = stocked(['bayam', 'telur', 'kangkung']);
  s = saveRecipe(s, { id: 'q', title: 'Quick save', link: 'https://x.com', ingredients: [], steps: [] }).state;
  s = saveRecipe(s, { id: 'm', title: 'Ayam ikan', ingredients: [{ name: 'ayam', kind: 'main' }, { name: 'ikan', kind: 'main' }], steps: [] }).state;
  const { groups } = libraryView(s);
  assert.ok(groups.ready.some((x) => x.recipe.id === 'r-bayam-telur'));
  assert.ok(groups.missing1.some((x) => x.recipe.id === 'r-ayam-kunyit'));
  assert.ok(groups.other.some((x) => x.recipe.id === 'm'));
  assert.deepEqual(groups.details.map((x) => x.recipe.id), ['q']);
  assert.equal(libraryView(s, { ready: true }).total, groups.ready.length);
});

test('search works across languages and on ingredients', () => {
  const s = seedState();
  const fish = s.recipes.find((r) => r.id === 'r-ikan-kunyit');
  assert.ok(recipeMatchesQuery(fish, 'fish'));
  assert.ok(recipeMatchesQuery(fish, 'ikan'));
  assert.ok(recipeMatchesQuery(fish, 'Turmeric'));
  assert.ok(!recipeMatchesQuery(fish, 'bayam'));
  assert.equal(libraryView(s, { query: 'kangkung' }).total, 1);
});

test('main-ingredient chips and filters', () => {
  const s = seedState();
  const chips = mainKeys(s);
  assert.ok(chips.some((c) => c.id === 'bayam'));
  assert.equal(libraryView(s, { mains: ['ikan'] }).total, 1);
  assert.equal(libraryView(s, { status: 'good' }).total, 0);
});

test('ingredient sorting guesses main vs basic', () => {
  assert.equal(guessKind('1 ekor ikan siakap'), 'main');
  assert.equal(guessKind('Kangkung'), 'main');
  assert.equal(guessKind('2 sudu besar sos tiram'), 'basic');
  assert.equal(guessKind('Sedikit serbuk kunyit'), 'basic');
  assert.equal(guessKind('something unknown'), 'basic');
  assert.equal(findFood('3 ulas bawang putih'), 'bawang-putih');
  assert.equal(guessKind('Tepung jagung'), 'basic');
  assert.equal(guessKind('Siakap'), 'main');
  assert.equal(guessKind('1 mangkuk nenas didadu'), 'main');
});

test('missing 1 goes to the to-buy list and is settled when bought', () => {
  let s = stocked(['bayam']);
  const r = s.recipes.find((x) => x.id === 'r-kangkung-belacan');
  const belacan = r.ingredients.find((i) => i.kind === 'main' && i.key !== 'kangkung') || { name: 'Kangkung', key: 'kangkung', kind: 'main' };
  const kang = r.ingredients.find((i) => i.key === 'kangkung');
  s = addToBuy(s, kang, r, 'Kangkung goreng belacan', T);
  s = addToBuy(s, kang, r, 'Kangkung goreng belacan', T);
  assert.equal(toBuyList(s).length, 1, 'no duplicates');
  assert.equal(toBuyList(s)[0].itemId, 'i-kangkung', 'linked to the usual row');
  assert.ok(isOnToBuy(s, kang, r.id));
  const added = addBatch(s, s.items.find((i) => i.id === 'i-kangkung'), { today: T });
  const settled = settleToBuy(added.state, added.batch.id);
  assert.deepEqual(settled.titles, ['Kangkung goreng belacan']);
  assert.equal(toBuyList(settled.state).length, 0);
  // a one-off entry settles when bought through "something else"
  let s2 = addToBuy(seedState(), { name: 'Tempoyak', key: null, kind: 'main' }, r, 'K', T);
  assert.equal(toBuyList(s2)[0].itemId, null);
  const one = addOneOff(s2, { name: 'Tempoyak', today: T });
  assert.deepEqual(settleToBuy(one.state, one.batch.id).titles, ['K']);
});

test('cooked it: logs the date, uses stock only when confirmed', () => {
  const s = stocked(['bayam', 'telur']);
  const r = s.recipes.find((x) => x.id === 'r-bayam-telur');
  const per = batchesForMains(r, s);
  assert.equal(per.length, 2);
  const logOnly = logCooked(s, r.id, T);
  assert.deepEqual(logOnly.recipes.find((x) => x.id === r.id).cookedOn, [T]);
  assert.equal(activeBatches(logOnly).length, 2);
  const used = logCooked(s, r.id, T, [per[0].batches[0].id]);
  assert.equal(activeBatches(used).length, 1);
  assert.equal(cookedLabel('2026-11-01', T, 'en'), 'cooked 3 weeks ago');
  assert.equal(cookedLabel(T, T, 'ms'), 'masak hari ni');
});

test('one short: recipes missing exactly one main', () => {
  const s = stocked(['bayam']);
  assert.ok(oneShort(s, 5).some((x) => x.recipe.id === 'r-bayam-telur'));
});

test('categories: every food has one, old saves are regrouped, one-offs are sorted', async () => {
  const { FOOD_GROUP } = await import('../src/i18n.js');
  for (const k of Object.keys(FOODS)) assert.ok(FOOD_GROUP[k], `no category for ${k}`);
  const v2 = { v: 2, items: [{ id: 'x', key: 'roti', name: 'Bread', group: 'sayur' }, { id: 'y', key: null, name: 'Mystery', group: 'sayur' }], batches: [{ id: 'b', key: 'cili', name: 'Chilli', group: 'lain', status: 'have' }], recipes: [] };
  const up = migrate(v2);
  assert.equal(up.items[0].group, 'pantri');
  assert.equal(up.items[1].group, 'sayur');
  assert.equal(up.batches[0].group, 'sayur');
  assert.equal(migrate({ v: 2, items: [], recipes: [], batches: [{ id: 'r', key: null, name: 'Beras Jasmine', group: 'lain' }] }).batches[0].group, 'pantri');
  const r = addOneOff(seedState(), { name: 'Tomato', today: T });
  assert.equal(r.batch.group, 'sayur');
  assert.equal(r.batch.expiresOn, addDays(T, 5));
  const rice = addOneOff(seedState(), { name: 'Beras Jasmine 5kg', today: T });
  assert.equal(rice.batch.group, 'pantri');
  assert.equal(rice.batch.expiresOn, addDays(T, 90));
  assert.equal(addOneOff(seedState(), { name: 'Roti Gardenia', today: T }).batch.expiresOn, addDays(T, 4));
});

test('need to buy: out only once bought before, low when every batch is close', () => {
  let s = seedState();
  assert.equal(needToBuy(s, T).items.length, 0, 'a fresh starting list asks for nothing');
  s = addBatch(s, item(s, 'i-bayam'), { today: T }).state; // 3 days
  assert.ok(!needToBuy(s, T).items.some((x) => x.item.id === 'i-bayam'));
  const later = needToBuy(s, addDays(T, 2));
  assert.ok(!later.items.some((x) => x.item.id === 'i-bayam'), 'still in stock: not Need to buy');
  assert.equal(later.soon.find((x) => x.item.id === 'i-bayam').left, 1, 'but Might need soon');
  const k = addBatch(s, item(s, 'i-kicap'), { today: T, expiresOn: '2027-06-01' });
  s = closeBatch(k.state, k.batch.id, 'used', T);
  assert.equal(needToBuy(s, T).items.find((x) => x.item.id === 'i-kicap').reason, 'out');
  s = closeBatch(s, s.batches.find((b) => b.itemId === 'i-bayam').id, 'used', T);
  assert.equal(needToBuy(s, T).items.find((x) => x.item.id === 'i-bayam').reason, 'out', 'fresh too, once used up');
});

test('moved to freezer: frozen shelf life from today', () => {
  let s = seedState();
  const r = addBatch(s, item(s, 'i-ayam'), { today: T });
  assert.ok(canFreeze(r.state, r.batch));
  s = freezeBatch(r.state, r.batch.id, addDays(T, 1));
  const b = s.batches[0];
  assert.equal(b.frozen, true);
  assert.equal(b.expiresOn, addDays(T, 91));
  assert.ok(!canFreeze(s, b));
  const veg = addBatch(seedState(), item(seedState(), 'i-bayam'), { today: T });
  assert.ok(!canFreeze(veg.state, veg.batch));
});

test('plan: rolling week, add/remove, past days drop off', () => {
  assert.deepEqual(planDays(T, 3), ['2026-11-21', '2026-11-22', '2026-11-23']);
  assert.equal(weekdayIndex('2026-11-23'), 0); // Monday
  let s = addToPlan(seedState(), T, 'r-bayam-telur');
  s = addToPlan(s, T, 'r-bayam-telur');
  assert.equal(planFor(s, T).length, 1);
  s = addToPlan(s, addDays(T, 1), 'r-ikan-kunyit');
  assert.equal(removeFromPlan(s, T, 'r-bayam-telur').plan[T], undefined);
  assert.deepEqual(Object.keys(prunePlan(s, addDays(T, 1)).plan), [addDays(T, 1)]);
  assert.deepEqual(Object.keys(sweep(s, addDays(T, 1)).plan), [addDays(T, 1)]);
});

test('plan suggestions: ready and use-first first, overlap counts', () => {
  let s = stocked(['bayam', 'telur']);
  // bayam bought T with 3 days: on T+1 it is use-first
  const later = addDays(T, 1);
  const sug = planSuggestions(s, later, later);
  assert.equal(sug[0].recipe.id, 'r-bayam-telur');
  assert.ok(sug[0].usesUrgent.length >= 1 || sug[0].bucket === 'ready');
  s = addToPlan(s, later, 'r-ikan-kunyit');
  s = saveRecipe(s, { id: 'f2', title: 'Ikan bakar', ingredients: [{ name: 'ikan', kind: 'main' }], steps: [] }).state;
  const tue = planSuggestions(s, later, addDays(later, 1)).find((x) => x.recipe.id === 'f2');
  assert.equal(tue.overlap.length, 1);
  assert.ok(planSuggestions(s, later, later).every((x) => x.recipe.id !== 'r-ikan-kunyit'), 'already on that day is hidden');
});

test('plan feeds need to buy, usual and not usual', () => {
  let s = seedState();
  s = addToPlan(s, T, 'r-ikan-kunyit');
  s = saveRecipe(s, { id: 'p', title: 'Tempoyak sambal', ingredients: [{ name: 'Tempoyak', kind: 'main' }], steps: [] }).state;
  s = addToPlan(s, addDays(T, 2), 'p');
  const n = needToBuy(s, T);
  const fish = n.items.find((x) => x.item.id === 'i-ikan');
  assert.equal(fish.planned[0].recipe.id, 'r-ikan-kunyit');
  assert.equal(n.planExtras.length, 1);
  assert.equal(n.planExtras[0].name, 'Tempoyak');
  assert.equal(planNeeds(s, T).length, 2);
});

test('need to buy: ticking chicken takes it off, a frozen pack keeps it off', () => {
  let s = seedState();
  const ch = item(s, 'i-ayam');
  const old = addBatch(s, ch, { today: addDays(T, -5) });
  s = closeBatch(old.state, old.batch.id, 'used', T);
  assert.equal(needToBuy(s, T).items.find((x) => x.item.id === 'i-ayam').reason, 'out');
  s = addBatch(s, ch, { today: T, frozen: false }).state; // 2 days left
  assert.ok(!needToBuy(s, T).items.some((x) => x.item.id === 'i-ayam'), 'gone the day you buy it');
  assert.equal(needToBuy(s, addDays(T, 1)).soon.find((x) => x.item.id === 'i-ayam').reason, 'low', 'might need soon the next day');
  s = addBatch(s, ch, { today: T, frozen: true }).state;
  const n = needToBuy(s, addDays(T, 1));
  assert.ok(!n.items.some((x) => x.item.id === 'i-ayam') && !n.soon.some((x) => x.item.id === 'i-ayam'), 'frozen pack covers it');
});

test('v3 saves move up untouched; recipes may lack cover and minutes', () => {
  const v3 = { ...seedState(), v: 3 };
  const up = migrate(v3);
  assert.equal(up.v, STATE_V);
  assert.deepEqual(up.recipes, v3.recipes);
  assert.equal(seedState().v, STATE_V);
});

test('cover fallback: first main with a known food, else null', () => {
  const r = (ingredients) => ({ ingredients });
  assert.deepEqual(coverFood(r([{ name: 'Garam', key: 'garam', kind: 'basic' }, { name: 'Ikan', key: 'ikan', kind: 'main' }])), { key: 'ikan', name: 'Ikan', group: 'protein' });
  assert.equal(coverFood(r([{ name: 'Mystery', key: null, kind: 'main' }, { name: 'Bayam', key: 'bayam', kind: 'main' }])).key, 'bayam');
  assert.deepEqual(coverFood(r([{ name: 'Mystery', key: null, kind: 'main' }])), { key: null, name: 'Mystery', group: 'lain' });
  assert.equal(coverFood(r([{ name: 'Garam', key: 'garam', kind: 'basic' }])), null);
  assert.equal(coverFood(r([])), null);
});

test('source line: host, or the TikTok @handle', () => {
  assert.equal(sourceLine('https://www.tiktok.com/@kakmah.masak/video/7312'), '@kakmah.masak');
  assert.equal(sourceLine('https://vt.tiktok.com/ZS123/'), 'tiktok.com');
  assert.equal(sourceLine('https://www.youtube.com/watch?v=abc'), 'youtube.com');
  assert.equal(sourceLine('https://resepi.my/ayam'), 'resepi.my');
  assert.equal(sourceLine(''), '');
  assert.equal(sourceLine('javascript:alert(1)'), '');
});

test('cook time: whole minutes from 1 to 600, blank is none, junk is an error', () => {
  assert.equal(cleanMinutes(''), null);
  assert.equal(cleanMinutes(' 30 '), 30);
  assert.equal(cleanMinutes(45), 45);
  assert.equal(cleanMinutes('0'), undefined);
  assert.equal(cleanMinutes('abc'), undefined);
  assert.equal(cleanMinutes('12.5'), undefined);
  assert.equal(cleanMinutes('601'), undefined);
});

test('saving keeps cover and minutes; quick filter is 30 min or less', () => {
  let s = seedState();
  s = saveRecipe(s, { id: 'q', title: 'Quick', cover: 'p1', minutes: '20', ingredients: [{ name: 'ikan', kind: 'main' }], steps: [] }).state;
  s = saveRecipe(s, { id: 'slow', title: 'Slow', minutes: 90, ingredients: [{ name: 'ikan', kind: 'main' }], steps: [] }).state;
  const q = s.recipes.find((r) => r.id === 'q');
  assert.equal(q.cover, 'p1');
  assert.equal(q.minutes, 20);
  const ids = Object.values(libraryView(s, { quick: true }).groups).flat().map((x) => x.recipe.id);
  assert.deepEqual(ids, ['q']);
});

test('cover function refuses non-http and local or private links without fetching', async () => {
  const { onRequestGet } = await import('../functions/api/cover.js');
  const call = (u) => onRequestGet({ request: new Request(`https://x.test/api/cover?url=${encodeURIComponent(u)}`) });
  for (const u of ['', 'javascript:alert(1)', 'file:///etc/passwd', 'http://localhost/a', 'http://127.0.0.1/', 'http://192.168.1.1/', 'http://10.0.0.5/', 'http://[::1]/', 'http://intranet/']) {
    assert.equal((await call(u)).status, 400, u);
  }
});

test('running low but asked for (To buy or a planned meal) stays in Need to buy', () => {
  let s = seedState();
  s = addBatch(s, item(s, 'i-bayam'), { today: T }).state;
  const day = addDays(T, 2);
  assert.ok(needToBuy(s, day).soon.some((x) => x.item.id === 'i-bayam'));
  const bayam = s.recipes.find((r) => r.id === 'r-bayam-telur').ingredients.find((i) => i.key === 'bayam');
  s = addToBuy(s, bayam, s.recipes.find((r) => r.id === 'r-bayam-telur'), 'Bayam telur', day);
  const n = needToBuy(s, day);
  assert.equal(n.items.find((x) => x.item.id === 'i-bayam').reason, 'recipe');
  assert.ok(!n.soon.some((x) => x.item.id === 'i-bayam'));
});

test('fallback cover: protein first, then veg, then fruit, then the rest', () => {
  const r = (...names) => ({ ingredients: names.map((name) => ({ name, key: findFood(name) || null, kind: 'main' })) });
  assert.equal(coverFood(r('Tomato', 'Siakap')).key, 'ikan', 'Siakap 3 Rasa shows the fish');
  assert.equal(coverFood(r('Nanas', 'Timun')).key, 'timun');
  assert.equal(coverFood(r('Beras', 'Nanas')).key, 'nanas');
  assert.equal(coverFood(r('Mystery', 'Santan')).key, 'santan');
  assert.equal(coverFood(r('Ayam', 'Udang')).key, 'ayam', 'same group: first listed wins');
});

test('storage tips: both languages, known foods, no condiments, pantry only santan and roti', () => {
  for (const [k, tip] of Object.entries(STORAGE_TIPS)) {
    assert.ok(FOODS[k], `no food for tip ${k}`);
    assert.ok(tip.en && tip.ms, `tip ${k} needs en and ms`);
    assert.notEqual(groupOf(k), 'perencah', `no condiment tips: ${k}`);
    if (groupOf(k) === 'pantri') assert.ok(['santan', 'roti'].includes(k), `pantry tip not agreed: ${k}`);
  }
});

test('storage tip shows on the first two buys of a food only', () => {
  let s = seedState();
  const bayam = item(s, 'i-bayam');
  let r = addBatch(s, bayam, { today: T });
  assert.equal(tipForPurchase(r.state, r.batch), STORAGE_TIPS.bayam, '1st buy');
  r = addBatch(closeBatch(r.state, r.batch.id, 'used', T), bayam, { today: T });
  assert.equal(tipForPurchase(r.state, r.batch), STORAGE_TIPS.bayam, '2nd buy, even after the 1st was used');
  r = addBatch(r.state, bayam, { today: T });
  assert.equal(tipForPurchase(r.state, r.batch), null, '3rd buy: learned');
  const sample = { ...seedState(), batches: sampleBatches(T, 'en') };
  const k = addBatch(sample, item(sample, 'i-kangkung'), { today: T });
  assert.equal(tipForPurchase(k.state, k.batch), STORAGE_TIPS.kangkung, 'sample data does not count');
  const kicap = addOneOff(seedState(), { name: 'Kicap', today: T });
  assert.equal(tipForPurchase(kicap.state, kicap.batch), null, 'no tip, nothing shown');
});

test('splitQty puts a leading amount in its own column and leaves the rest alone', () => {
  const q = (l) => { const r = splitQty(l); return [r.qty, r.rest]; };
  assert.deepEqual(q('3 ulas bawang putih'), ['3 ulas', 'bawang putih']);
  assert.deepEqual(q('1 inci halia'), ['1 inci', 'halia']);
  assert.deepEqual(q('½ biji bawang besar'), ['½ biji', 'bawang besar']);
  assert.deepEqual(q('2 sudu besar kicap'), ['2 sudu besar', 'kicap']);
  assert.deepEqual(q('250 g beras'), ['250 g', 'beras']);
  assert.deepEqual(q('250g beras'), ['250g', 'beras']);
  assert.deepEqual(q('250 gram daging'), ['250 gram', 'daging']);
  assert.deepEqual(q('1-2 biji cili'), ['1-2 biji', 'cili']);
  assert.deepEqual(q('2 telur'), ['2', 'telur']);
  assert.deepEqual(q('1 ladle stock'), ['1', 'ladle stock']);
  assert.deepEqual(q('Bayam'), ['', 'Bayam']);
  assert.deepEqual(q('Garam secukup rasa'), ['', 'Garam secukup rasa']);
  assert.deepEqual(q('7up'), ['', '7up']);
});

/* ---------- shopping basket (state v5) ---------- */

const shopState = () => {
  const s = seedState();
  const items = [
    { id: 'i-bayam', name: 'Bayam', key: 'bayam', group: 'sayur', hasExpiry: false, shelfDays: 5, frozenDays: null },
    { id: 'i-ayam', name: 'Ayam', key: 'ayam', group: 'protein', hasExpiry: false, shelfDays: 2, frozenDays: 90 },
    { id: 'i-kicap', name: 'Kicap', key: 'kicap', group: 'perencah', hasExpiry: true, shelfDays: 3, frozenDays: null },
  ];
  return { ...s, items, batches: [], toBuy: [], plan: {} };
};

test('v4 saves migrate to v5 with an empty basket, and the basket survives save and load', () => {
  const v4 = { v: 4, items: [], batches: [], recipes: [], toBuy: [] };
  const up = migrate(v4);
  assert.equal(up.v, STATE_V);
  assert.deepEqual(up.basket, []);
  let s = toggleBasket(shopState(), { id: 'i-bayam', itemId: 'i-bayam' });
  s = toggleBasket(s, { id: 'x1', name: 'Serai', note: 'For Ayam masak kicap' });
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  assert.equal(saveState(s, store), true);
  const back = loadState(seedState, store);
  assert.deepEqual(basketList(back).map((e) => e.id), ['i-bayam', 'x1']);
  // tap again takes it out
  assert.equal(inBasket(toggleBasket(back, { id: 'i-bayam', itemId: 'i-bayam' }), 'i-bayam'), false);
});

test('Done shopping adds everything, asks only date and fresh/frozen items, and empties the basket', () => {
  const today = '2026-11-22';
  let s = shopState();
  s = addToBuy(s, { name: 'Serai', key: 'serai', kind: 'main' }, { id: 'r1' }, 'Ayam masak kicap', today);
  for (const id of ['i-bayam', 'i-ayam', 'i-kicap']) s = toggleBasket(s, { id, itemId: id });
  const extra = s.toBuy[0];
  s = toggleBasket(s, { id: extra.id, name: extra.name });
  assert.deepEqual(tripQuestions(s).map((q) => [q.id, q.ask]), [['i-ayam', 'frozen'], ['i-kicap', 'date']]);

  const before = s;
  const r = doneShopping(s, { 'i-ayam': { frozen: true }, 'i-kicap': { expiresOn: '2027-05-01' } }, today, (titles) => `For ${titles.join(', ')}`);
  assert.equal(r.added.length, 4);
  assert.deepEqual(r.state.basket, []);
  const by = (k) => r.state.batches.find((b) => b.key === k || b.name === k);
  assert.equal(by('kicap').expiresOn, '2027-05-01');
  assert.equal(by('ayam').frozen, true);
  assert.equal(by('bayam').expiresOn, '2026-11-27');
  assert.equal(by('Serai').note, 'For Ayam masak kicap');
  assert.equal(r.state.toBuy.length, 0, 'the To buy entry is settled');
  // Undo puts back the state from before the trip: Done shopping never changes it.
  assert.equal(before.batches.length, 0);
  assert.equal(basketList(before).length, 4);

  // a skipped date gets the food's usual shelf life instead of blocking the trip
  const skipped = doneShopping(toggleBasket(shopState(), { id: 'i-kicap', itemId: 'i-kicap' }), { 'i-kicap': { skip: true } }, today, () => '');
  assert.equal(skipped.state.batches[0].expiresOn, '2027-05-21');
});

/* ---------- expiry notifications ---------- */
test('nudgeDays: the morning before each expiry day, skipping frozen, 1-day and closed things', () => {
  const b = (id, expiresOn, extra = {}) => ({ id, expiresOn, boughtOn: '2026-11-20', status: 'have', frozen: false, ...extra });
  const stock = [
    b('bayam', '2026-11-26'), b('kangkung', '2026-11-26'), b('susu', '2026-11-29'), b('telur', '2026-11-24'),
    b('ikan', '2027-01-10', { frozen: true }), b('tauge', '2026-11-23', { boughtOn: '2026-11-22' }),
    b('roti', '2026-11-26', { status: 'used' }),
  ];
  assert.deepEqual(nudgeDays(stock, '2026-11-22').map((d) => [d.day, d.batches.map((x) => x.id)]), [
    ['2026-11-23', ['telur']], ['2026-11-25', ['bayam', 'kangkung']], ['2026-11-28', ['susu']],
  ]);
  // opening the app on the nudge morning itself (before 9:00) must keep that morning on the list
  assert.deepEqual(nudgeDays(stock, '2026-11-23')[0].day, '2026-11-23');
  // a morning already gone isn't sent
  assert.deepEqual(nudgeDays(stock, '2026-11-24')[0].day, '2026-11-25');
});

test('nudgeTimes: 9:00 local on each nudge day, past mornings dropped, id is the date', () => {
  const days = [{ day: '2026-11-24', batches: ['a'] }, { day: '2026-11-25', batches: ['b'] }];
  const before9 = nudgeTimes(days, new Date('2026-11-24T08:59:00'));
  assert.deepEqual(before9.map((x) => x.id), [20261124, 20261125]);
  assert.equal(before9[0].at.getHours(), 9);
  assert.deepEqual(nudgeTimes(days, new Date('2026-11-24T09:00:00')).map((x) => x.id), [20261125]);
});

test('starting list: every known food once, meat and fish can freeze, packaged things ask for a date', () => {
  const items = seedState().items;
  assert.equal(items.length, Object.keys(FOODS).length);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  const by = (k) => items.find((i) => i.key === k);
  assert.equal(by('ayam').frozenDays, 90);
  assert.equal(by('telur').frozenDays, null);
  assert.equal(by('kicap').hasExpiry, true);
  assert.equal(by('bayam').shelfDays, 3);
  assert.ok(items.every((i) => i.hasExpiry || i.shelfDays >= 1));
});
