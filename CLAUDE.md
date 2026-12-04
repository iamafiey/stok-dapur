# Stok Dapur — project notes for Claude

A personal household food-stock tracker for Afi (Bangi, Malaysia). Its job: stop vegetables rotting in the fridge.
In Shop you tick things into the basket and tap Done shopping; the app shows what to use first, and it suggests what to cook from **her own** saved recipes.

Live on Cloudflare Pages (`npm run deploy`) and installed on her phone as a home-screen app.
Also builds as an Android APK with Capacitor (`npm run apk`, see "Android APK" below). The web app is the main one; the APK must never change how the web app behaves.

## Working with Afi

- Talk to her in English. The app UI is bilingual: English default, Bahasa Melayu toggle.
- **For any visual or design change, describe what you'll change and get her OK first.** Bug fixes can go straight in.
- She's a designer: keep to the brand look (below) and meet WCAG 2.1 AA (contrast, 44px touch targets, labels).
- Before handing back: run `npm test`, run `npm run build`, and click through the change at phone width (390px) in both EN and BM.
- Deploy it yourself after every finished change: once npm test and npm run build pass, and (for design changes) after I've OK'd the plan, commit, then run `npm run deploy`. Tell me the address it printed. Never deploy with failing tests or a broken build. If a deploy fails, show me the error instead of retrying blindly.

## Hard rules (decided with her, don't undo)

- **The app never invents or picks recipes.** Suggestions come only from recipes she saved. No AI recipe generation.
- **No server for data, no accounts, no sync, no backup/export.** Data lives in the phone's browser. (Cloudflare Pages Functions are OK for stateless helpers, e.g. fetching a link's cover image.) One agreed exception (2026-11-22): expiry notifications store this phone's push address and a list of dates in Cloudflare KV. Never food names or other stock data. (The Android APK schedules them on the phone instead: nothing is sent.)
- Expiry notifications (Web Push, opt-in: bell beside EN | BM opens a sheet with the switch; bell is filled while on; hidden where push is unavailable): 9:00 Malaysia time the day before something expires; frozen and ≤1-day items skipped (`nudgeDays` in logic.js). `src/push.js` syncs the dates after every change (and whenever iOS hands the phone a new push address: the address is part of what it compares, the old one is deleted) and keeps the notification words in a phone-side cache (`stok-push`) that `public/push-sw.js` reads, so the push itself is empty. Run out isn't notified (it's already on the Shop list). Calendar (.ics) reminders were tried and dropped: the iPhone home-screen app can't hand a calendar file to Calendar.
- No receipt or photo scanning to add stock. Adding stock is ticking a saved list (into the basket, then Done shopping).
- Leftovers tracking and backup were offered and declined.

## Stack

- React 18 + Vite 5, plain JS (no TS), plain CSS with variables in `src/styles.css`.
- Fonts: Bricolage Grotesque (display) + DM Sans (body), via @fontsource.
- UI icons: `@tabler/icons-react` only, mapped by name in `src/ui.jsx` (`Icon`).
- Food pictures: her own watercolour stickers in `public/food/<key>.webp` (109 foods, 192px WebP).
- PWA via `vite-plugin-pwa` (installable, offline, auto-updates on next open; registered in `src/main.jsx`).
- Android: Capacitor 8 (`capacitor.config.json`, `android/`), see "Android APK" below.
- Tests: `node --test tests/logic.test.js`. Covers the logic in `src/logic.js` plus i18n parity. Keep them passing and add tests for new logic.

## Files

- `src/logic.js`: all pure logic (dates, stock batches, recipes, matching, to-buy, plan, categories, storage, migrations). No React.
- `src/i18n.js`: `FOODS` (109 foods with en/ms/aliases), `FOOD_GROUP` categories, `STR.en` / `STR.ms` strings, `makeT`. A test enforces identical keys and placeholders in both languages. Plurals use `key.one` / `key.other`.
- `src/seed.js`: starter usual items (every food in `FOODS`; people trim it with Shop → Everything I usually buy → Edit list), 5 starter recipes, `sampleBatches` (tests only; the Fill with sample data button was removed 2026-11-24, Remove sample data stays for old saves).
- `src/App.jsx`: state, overlay/sheet stack (`push` / `pop` / `replaceTop`), `commit(next, msg, tip)` (every change gets a 7s Undo toast, 10s with a storage tip), tabs, and the shopping trip (`onDoneShopping` → one `trip` sheet per question → `finishTrip`, one commit and one Undo for the whole trip).
- `src/Screens.jsx`: Stock, Shop, Recipes, Calendar screens. The four tabs are Stock, Shop (internal tab id `senarai`), Recipes, Calendar.
- `src/Sheets.jsx`: bottom sheets (date, frozen, one-off, item, batch, recipe, recipe form, cooked, stack).
- `src/plan.jsx`: weekly plan strip and sheets. `src/DateField.jsx`: slide-up calendar date picker.
- `src/Art.jsx`: `FoodTile` (sticker picture, or Tabler fallback), `Cover` (recipe photo, else main's sticker on its category tint, else chef hat), `Blob`. `src/ui.jsx`: `Icon`, `Sheet`, `LangToggle`, `InstallHint`.
- `src/photos.js`: recipe photos in IndexedDB (`putPhoto`, `photoUrl`, `shrink` to 640px WebP/JPEG, `fetchCover`). `cleanPhotos` runs on app open and drops photos no recipe uses, so Undo still works after a delete.
- `functions/api/push.js`: `PUT /api/push {endpoint, days}` / `DELETE {endpoint}` into KV binding `PUSH` (bound in root `wrangler.toml`). Real push-service hosts only, dates only, key = SHA-256 of the endpoint.
- `worker/`: separate Worker `stok-dapur-nudge`, cron `0 1 * * *` (9:00 MYT). Sends empty VAPID-signed pushes to phones due today; forgets 404/410. Deploy with `cd worker && npx wrangler deploy` (not part of `npm run deploy`). Private key is the Worker secret `VAPID_PRIVATE_KEY` (copy in gitignored `worker/vapid.local.json`); public key is in `src/push.js` and `worker/wrangler.toml`. New keys mean turning notifications off and on again on the phone.
- `functions/api/cover.js`: Pages Function `GET /api/cover?url=` returns a link's cover image (YouTube oEmbed, blog `og:image`). Stateless; http(s) only, blocks local/private hosts, 5s timeout, size caps. Not served by `npm run dev`; test with `npx wrangler pages dev dist`. TikTok oEmbed gives no thumbnail and Instagram/Facebook need a token, so those fall back to adding a photo.

## Android APK

- Capacitor 8, app id `com.afi.stokdapur`, webDir `dist`. `android/` is committed (build output is gitignored).
- `npm run apk`: build, `cap sync android`, `gradlew assembleDebug`, prints the APK path. `npm run apk:release`: signed release APK. Needs JDK 21 (`/usr/libexec/java_home -v 21`; Android Studio's bundled Java 25 is too new for Gradle 8.14). Release signing reads `STOKDAPUR_*` from `~/.gradle/gradle.properties`; the keystore lives in `~/keys/`, never in the repo. README has the walkthrough.
- Native-only code is behind `Capacitor.isNativePlatform()`: no service worker (`main.jsx`); Android back button in `App.jsx` (dispatches Escape so `Sheet` closes the top sheet, else Stock tab, else exit); `fetchCover` calls `https://stok-dapur.pages.dev/api/cover` (CORS in `functions/api/cover.js` allows `https://localhost` and the site).
- Status/navigation bars: cream with dark icons (`SystemBars.style: LIGHT` in `capacitor.config.json`, cream `windowBackground` in `android/app/src/main/res/values/styles.xml`).
- Photo picking: `MainActivity.java` adds Camera to the file input's chooser. No CAMERA permission on purpose (declaring it would make the camera intent need a runtime grant).
- Icons and splash: `assets/` → `npx capacitor-assets generate --android ...` (command in README). Icon = broccoli on full orange; after regenerating, remove the `inset` the tool adds to `mipmap-anydpi-v26/ic_launcher*.xml`.
- Release key: `~/keys/stok-dapur.jks`, passwords in `~/.gradle/gradle.properties` (created 2026-11-24). Her Pixel has the release copy installed; debug builds won't install over it.
- Expiry reminders in the APK: same bell and switch, but `src/push.js` schedules `@capacitor/local-notifications` on the phone (no Web Push in Android WebView, no KV, food names go in the text). `nudgeTimes` in logic.js turns `nudgeDays` into 9:00 local times, id = date as a number; `syncLocal` replaces them when the list or words change (last schedule kept in the `dapur-stok-push` flag). Status-bar icon `res/drawable/ic_stat_stokdapur.xml` (Tabler leaf), set in `capacitor.config.json`.
- `allowBackup="false"` in AndroidManifest: Android must not copy app data to Google (no-backup rule).
- APK updates mean rebuilding and reinstalling. The APK's data is separate from the web app's.
- Testing: the API 37 emulator doesn't boot on this Intel Mac (software GPU). Test on her Pixel 3 over USB (`adb install -r ...`).

## Data model (localStorage `dapur-stok-v1`, state `v: 5`, `STATE_V` in logic.js)

- `items`: usual list `{ id, key, name, group, hasExpiry, shelfDays, frozenDays }`
- `batches`: things in stock `{ id, itemId|null, key, name, group, boughtOn, expiresOn, frozen, note, status: have|used|binned|auto, closedOn }`
- `recipes`: `{ id, title, link, status: untried|good, note, ingredients: [{ name, key, kind: main|basic }], steps, cookedOn: [dates], edited, cover: photoId|null, minutes: number|null }`
- Photos themselves live in IndexedDB `dapur-stok-photos`, never in localStorage. The grid/list choice is in localStorage `dapur-stok-recipe-view`.
- `toBuy`: `[{ id, name, key, itemId|null, group, recipeId, recipeTitle, addedOn }]`
- `plan`: `{ 'YYYY-MM-DD': [recipeId] }`, a rolling 7 days; past days are pruned in `sweep`.
- `basket`: things ticked in Shop but not yet in stock: `[{ id, itemId }]` for usual items, `[{ id, name, note }]` for To buy / planned-meal extras. Saved so a half-done shop survives closing the app. `doneShopping()` turns it into batches (settling To buy, filling the "For <recipe>" note) and empties it; `tripQuestions()` lists the items that need a date or fresh/frozen first. A skipped date uses `usualDays(item)`.
- Dates are local `YYYY-MM-DD` strings. Changing the shape means bumping `v` and adding a step to `migrate()`, with a test.

Categories (`group`): sayur (Veg & herbs), buah (Fruit), protein, susu (Dairy & drinks), pantri (Pantry), perencah (Condiments & spices), lain (Other).

Key behaviours worth knowing:
- Matching is on **main** ingredients only, by food key (cross-language) with a whole-word name fallback ("ayam" must not match "bayam").
- Shop shows `needToBuy` grouped by category in `GROUP_ORDER` (shop order), then Might need soon, then "Everything I usually buy" (open by default, can be collapsed) (with an Edit list mode: × removes a usual item, with Undo), then In the basket with a sticky Done shopping button.
- `needToBuy`: a usual item shows as out only once it has been bought before (so the long starting list doesn't all land in Need to buy). Fresh groups also go to Might need soon when **every** batch has 2 days or fewer left (never on the day bought). Also includes To buy items and missing mains for planned meals.
- Same food bought twice stacks into one tile (×2). Fresh and frozen stack separately.

## Brand look

- Cream background `#f3eee4`, cards `#fbf8f2`, forest green `#1f5a3a` (bold rounded display type), orange `#f26b2a` (Use first card with striped edge), yellow `#f6dd4b` blobs, peach `#ffd9bf`.
- For orange **text** or white-on-orange use `--orange-ink` `#b8460f` (passes 4.5:1). Bright orange is for fills and borders only.
- Pills and rounded cards (radius 18–28px), 1.5–2px green borders, dashed borders mean "empty / not yet".
- Type scale (CSS variables in `styles.css`, use them, don't hard-code sizes): screen titles Bricolage 34/650; section headings Bricolage 21/600; card titles DM Sans 16/500, 2 lines max; body 16/400, line-height 1.5; meta 14/400–500 in sage; buttons 16/600. The only loud type is the Use first title (40/750).
- Colour roles: green is structure (text, icons, primary buttons, selected). Bright orange only means "act now" (Use first, Need to buy, urgent chips). No orange on anything calm.
- Light surfaces: list rows have a subtle fill, no border. Grid items (stock tiles, recipe tiles) have no box: picture on a tinted rounded square, text underneath. Sections are split by a thin `--line` divider with 32px between them. The bottom bar is cream with a soft sage pill behind the active tab's icon.
- Copy voice: short, plain, calm, no exclamation marks. Errors say what happened and that nothing was lost. Example: "Can't save yet: name is empty. Nothing was lost."

## Next up

Nothing agreed yet. Recipe covers, grid cards, cook time and the grid/list toggle shipped on 2026-11-22 (spec: `docs/next-recipe-covers.md`).
