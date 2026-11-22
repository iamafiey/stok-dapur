# Recipe cover photos (built and deployed 2026-11-22)

Shipped as below, except: TikTok link photos don't work (TikTok oEmbed returns no thumbnail; Afi chose the upload fallback), no automatic link fetch after saving (button only, her choice), and the recipe sheet shows the cover just below the title rather than above it.

Afi approved this plan. Build it, then show her before and after screenshots.

## 1. Where a cover comes from (tried in this order)

1. **She adds it.** "Add photo" in the recipe form and on the recipe sheet, with an `<input type="file" accept="image/*">` (the phone offers camera or gallery).
   - Shrink in the browser before saving: max 640px on the long side, WebP around quality 0.8, roughly 40 KB.
   - Store in **IndexedDB** (a small helper, e.g. `src/photos.js`; no library needed, or `idb-keyval` if preferred). Don't put photos in localStorage, which caps at about 5 MB.
   - The recipe holds only a `cover` reference (photo id). Deleting the recipe deletes its photo.
2. **From the recipe link.** A Cloudflare Pages Function at `functions/api/cover.js`: `GET /api/cover?url=…` returns the image.
   - TikTok: public oEmbed `https://www.tiktok.com/oembed?url=…` gives `thumbnail_url`.
   - YouTube: oEmbed gives `thumbnail_url`.
   - Blogs: read `og:image` / `twitter:image` from the HTML.
   - Instagram and Facebook need a Meta token: expect these to fail and fall back to upload, with a calm message.
   - The function fetches the image bytes and returns them. The app shrinks them and saves its own copy to IndexedDB, because TikTok thumbnail URLs are signed and expire.
   - Only allow http(s) URLs, cap response size, and set a timeout. Never store anything server-side.
   - Trigger: a "Get photo from link" button in the recipe form when a link is filled in. Optionally, try automatically after saving a recipe that has a link and no cover.
   - `npm run dev` (Vite) won't run Pages Functions. Test with `npx wrangler pages dev dist` after a build, or deploy.
3. **Fallback when there's no photo:** the main ingredient's watercolour sticker, large, centred on a soft tint of its category colour. If there are no mains, use a neutral cream tile with a Tabler chef hat icon.

## 2. Recipe cards: 2-column grid

- Cover on top (4:3, rounded 20px), title below (2 lines max), and a small source line under it (link host, e.g. "tiktok.com"; TikTok @handle if parseable from the URL).
- On the cover:
  - **Top left:** cook time pill (if set).
  - **Top right:** status dot (filled green = cooked & good).
  - **Bottom:** a badge, "Ready" (green) or "Need Fish" (cream).
- The "Add to list" action for one-thing-short stays: a small pill under the card, or the bottom badge becomes tappable "+ Fish". Keep a 44px target.
- Keep the existing groups (Ready now, One thing short, Need more, Needs details) as section headings above each grid.

## 3. Cook time (optional)

- New optional recipe field `minutes` (number). Form input "Cook time (minutes)".
- Pill on the cover ("30 min" / "30 min"; BM "30 min" works too).
- Filter sheet gains "Quick (30 min or less)".
- Data change: bump state to `v: 4` with a migration (no-op default), plus a test.

## 4. Grid / list toggle

- A small two-icon toggle beside the search (Tabler `IconLayoutGrid` / `IconList`). Remember the choice in localStorage.
- List view = the current compact cards, plus a 56px cover thumbnail on the left.

## 5. Also

- The weekly plan strip and the plan-day sheet show tiny cover thumbnails.
- The recipe sheet shows the cover at the top (full width, rounded), with "Change photo" / "Remove photo".
- The Stock screen's "Today's plan" / "Can cook now" cards can use the list style with thumbnails.

## Out of scope (she said no)

Likes, author avatars, diet tags, built-in recipe library, backup/export.

## Checks before handing back

- `npm test` passes, with new tests for any new logic (migration, cover selection fallback).
- `npm run build` is clean.
- Accessibility: every image has `alt=""` if decorative, or the recipe title if it's the only label. Buttons have aria-labels. Contrast passes AA.
- Click through at 390px width in EN and BM.
- Large photos don't break storage: try about 20 recipes with photos.
