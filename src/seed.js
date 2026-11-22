import { addDays, todayISO } from './logic.js';
import { FOODS, SEED_TEXT, SAMPLE_TEXT } from './i18n.js';

const nm = (key) => FOODS[key].en;

// Starting list. Everything here can be renamed, changed or removed in the app.
// Names show in whichever language is on (they follow the food key) until you rename them.
export const SEED_ITEMS = [
  { id: 'i-brokoli', key: 'brokoli', group: 'sayur', hasExpiry: false, shelfDays: 7, frozenDays: null },
  { id: 'i-bayam', key: 'bayam', group: 'sayur', hasExpiry: false, shelfDays: 3, frozenDays: null },
  { id: 'i-kangkung', key: 'kangkung', group: 'sayur', hasExpiry: false, shelfDays: 3, frozenDays: null },
  { id: 'i-telur', key: 'telur', group: 'protein', hasExpiry: false, shelfDays: 21, frozenDays: null },
  { id: 'i-ayam', key: 'ayam', group: 'protein', hasExpiry: false, shelfDays: 2, frozenDays: 90 },
  { id: 'i-ikan', key: 'ikan', group: 'protein', hasExpiry: false, shelfDays: 2, frozenDays: 90 },
  { id: 'i-kicap', key: 'kicap', group: 'perencah', hasExpiry: true, shelfDays: null, frozenDays: null },
  { id: 'i-sos-tiram', key: 'sos-tiram', group: 'perencah', hasExpiry: true, shelfDays: null, frozenDays: null },
  { id: 'i-sambal', key: 'sambal', group: 'perencah', hasExpiry: true, shelfDays: null, frozenDays: null },
  { id: 'i-minyak', key: 'minyak', group: 'perencah', hasExpiry: true, shelfDays: null, frozenDays: null },
].map((i) => ({ ...i, name: nm(i.key) }));

const ing = (key, kind) => ({ key, name: nm(key), kind });

// Simple starter recipes, all "not tried" with no link, so matching has something to show
// on day one. Title and steps show in the chosen language until you edit a recipe.
const RECIPE_BASE = [
  {
    id: 'r-bayam-telur',
    ingredients: [ing('bayam', 'main'), ing('telur', 'main'), ing('bawang-putih', 'basic'), ing('minyak', 'basic'), ing('garam', 'basic')],
  },
  {
    id: 'r-kangkung-belacan',
    ingredients: [ing('kangkung', 'main'), ing('belacan', 'basic'), ing('bawang-putih', 'basic'), ing('cili', 'basic'), ing('minyak', 'basic')],
  },
  {
    id: 'r-brokoli-tiram',
    ingredients: [ing('brokoli', 'main'), ing('bawang-putih', 'basic'), ing('sos-tiram', 'basic'), ing('minyak', 'basic')],
  },
  {
    id: 'r-ayam-kunyit',
    ingredients: [ing('ayam', 'main'), ing('kunyit', 'basic'), ing('garam', 'basic'), ing('minyak', 'basic')],
  },
  {
    id: 'r-ikan-kunyit',
    ingredients: [ing('ikan', 'main'), ing('kunyit', 'basic'), ing('garam', 'basic'), ing('minyak', 'basic')],
  },
];

export const SEED_RECIPES = RECIPE_BASE.map((r) => ({
  id: r.id,
  title: SEED_TEXT[r.id].en.title,
  link: '',
  status: 'untried',
  note: '',
  edited: false,
  ingredients: r.ingredients,
  steps: SEED_TEXT[r.id].en.steps,
}));

export function seedState() {
  return {
    v: 5,
    basket: [],
    items: SEED_ITEMS.map((i) => ({ ...i })),
    batches: [],
    recipes: SEED_RECIPES.map((r) => ({
      ...r,
      ingredients: r.ingredients.map((i) => ({ ...i })),
      steps: [...r.steps],
    })),
  };
}

// A few made-up batches so the screens have something in them on first look.
export function sampleBatches(today = todayISO(), lang = 'en') {
  const mk = (id, itemId, key, group, ago, left, extra = {}) => ({
    id,
    itemId,
    key,
    name: nm(key),
    group,
    boughtOn: addDays(today, -ago),
    expiresOn: addDays(today, left),
    frozen: false,
    note: '',
    status: 'have',
    closedOn: null,
    sample: true,
    ...extra,
  });
  return [
    mk('s-bayam', 'i-bayam', 'bayam', 'sayur', 2, 1),
    mk('s-kangkung', 'i-kangkung', 'kangkung', 'sayur', 1, 2),
    mk('s-brokoli', 'i-brokoli', 'brokoli', 'sayur', 1, 6),
    mk('s-telur', 'i-telur', 'telur', 'protein', 3, 18),
    mk('s-ayam', 'i-ayam', 'ayam', 'protein', 0, 2),
    mk('s-kicap', 'i-kicap', 'kicap', 'perencah', 20, 240),
    mk('s-labu', null, 'labu', 'sayur', 1, 6, { note: SAMPLE_TEXT[lang].pumpkinNote }),
  ];
}
