# Stok Dapur

Household stock tracker so veg stops rotting in the fridge. Tick what you bought, see what to use first, and match it to recipes you trust.

## Run it

```
npm install
npm run dev
```

Open http://localhost:5173. To try it on your phone, use the "Network" address Vite prints (same Wi-Fi).

Other commands: `npm test` (logic and language tests), `npm run build`.

## How it works

- **Senarai Biasa** is your usual list. Tick an item when bought and it goes into stock as a new batch.
  - Fresh items take their shelf life from the item (bayam 3 days, brokoli 7, telur 21 ...).
  - Chicken and fish ask segar or beku (2 days or 90 days).
  - Items marked "ada tarikh tamat" (condiments) ask for the date on the bottle.
  - "Benda lain" is for one-offs not on the list, with a "kenapa beli" note.
- **Stok Saya** shows what to use first (2 days or fewer left), recipes you can cook right now, and all stock oldest-date first.
- **Dah guna / Buang** closes a batch. If you forget, a batch clears itself 3 days after its date, marked "hilang sendiri" so it never counts as thrown away.
- **Resipi Saya** is your own library. Each recipe has a link back to the original post, main ingredients, basics and short steps.
  - Only **main** ingredients decide a match. Basics (garlic, salt, oil) are listed as "Semak dapur".
  - Nothing is invented. If no saved recipe uses an item, the app says so and offers to save one.
  - "Dah masak, sedap" moves a recipe to the top of suggestions.
  - The five starter recipes are marked "Belum cuba" and have no link. Replace them with your own.
- **Kalendar** shows buying days (yellow), days things expire (red dot) and a monthly used / thrown away count.

## Language

English is the default. The EN / BM switch (top right) changes every label, date and message, and the choice is remembered in the browser.

- Foods have a key, so "Chicken" and "Ayam" are the same thing. A recipe you type in English matches stock ticked in Malay, and the starter items and recipes show in whichever language is on.
- Anything you type yourself stays exactly as you typed it. If you rename a starter item or edit a starter recipe, it becomes yours and stops switching language.
- Bayam and Kangkung keep their Malay names in English too, since that is what they are called.
- Strings live in `src/i18n.js`. A test checks that English and Malay have the same keys.

## Icons

All icons are from [Tabler Icons](https://tabler.io/icons) (MIT licence, via `@tabler/icons-react`). Food icons are mapped in `src/Art.jsx`. Tabler has no broccoli or chicken, so brokoli uses the tree and ayam uses the meat drumstick. To change one, edit the `BY_KEY` map.

## Where the data lives

In this browser only (localStorage). There is no server and no login.
The laptop and the phone are separate browsers, so they do not share data. Clearing browser data clears the app.

## Not built yet

- Pasting a post's caption and having it split into ingredients and steps (needs an AI key)
- Real phone notifications (the "Guna dulu" card is in-app for now)
- Sync between devices, and sharing with family

## Files

- `src/logic.js` all the rules (dates, batches, matching, waste), no React
- `src/i18n.js` English and Malay strings, food names, starter recipe text
- `src/seed.js` starting items and recipes
- `src/Art.jsx` Tabler icon mapping
- `src/Screens.jsx`, `src/Sheets.jsx`, `src/App.jsx` the screens
- `tests/logic.test.js` logic tests

## Food pictures

The 109 watercolour illustrations in `public/food/` are your own generated set, sliced into one transparent WebP per food. A picture is used when the item's food key has a file with the same name (`kicap`, `minyak` and `kunyit` share `kicap-manis`, `minyak-masak` and `serbuk-kunyit`). Items with no picture fall back to a Tabler icon. To add one, drop `name.webp` into `public/food/`, add the food to `FOODS` in `src/i18n.js`, and add the name to `IMG_KEYS` in `src/Art.jsx`.

## Recipes

- The Recipes tab groups recipes into Ready now, One thing short, Need more, and Needs details (saved with only a title and link).
- Search matches titles and ingredients in English or Malay. Filter chips: Can cook now, Cooked & good, Not tried, plus your most-used main ingredients.
- "Add to list" on a missing ingredient puts it in **To buy** at the top of the Usual List, tagged with the recipe. If it's already a usual item, that row is highlighted instead. When you tick it as bought, the batch note fills in with "For <recipe>".
- In the recipe form, ingredients go in one box. Known veg, meat and fish are guessed as main; sauces, spices, flours and unknown things as basic. Tap a chip to switch.
- "Cooked it today" logs the date and only uses up the stock you leave ticked.

## Put it on your phone (Cloudflare Pages)

The app is plain static files, so Cloudflare Pages hosts it for free. Your data still lives only in the phone's browser; anyone who opens the link gets their own empty copy.

First time only:

```
npx wrangler login
npx wrangler pages project create stok-dapur --production-branch main
```

Then every time you want to publish changes:

```
npm run deploy
```

It prints the address, something like `https://stok-dapur.pages.dev`. If the name `stok-dapur` is taken, pick another in both commands and in the `deploy` script in `package.json`.

On the iPhone: open the address in Safari, tap Share, then **Add to Home Screen**. Do this, because Safari can clear data for websites you haven't opened in a while, but not for apps on the Home Screen. On Android, Chrome offers **Install app**.

The phone starts fresh. Nothing on your MacBook's localhost copy carries over.

After a deploy, the installed app picks up the new version the next time you open it.

## Weekly plan

- **This week** sits at the top of Recipes: a rolling 7 days from today. Tap a day to plan it; past days drop off by themselves.
- Suggestions come only from your own recipes, ranked by: can cook now (or one thing short), uses something that needs using first, shares a main ingredient with the rest of the week, cooked & good.
- A recipe's sheet has **Plan it** to pick days from there.
- Missing main ingredients for planned meals show in **Need to buy**, tagged with the day and recipe ("Wed: Sambal petai udang").
- **Today's plan** shows at the top of the Stock screen.
