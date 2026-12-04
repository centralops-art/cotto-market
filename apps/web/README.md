# Marketing site (cottomarket.com)

Static HTML, served by the Vercel project **`cotto-web`** (not `cotto-market`,
which serves `apps/admin`). No build step and no `package.json`, so the pnpm
workspace, CI, and `pnpm build/lint/typecheck/test` all skip this folder.

Moved here from the standalone `cotto-web` folder on 2026-12-03 (HANDOFF §52).

## Files

- Most pages (`index.html`, `home.html`, `FAQ.html`, `privacy-policy.html`,
  `terms-and-conditions.html`, the `what-we-*` / `who-we-are` / `how-it-works`
  pages, `*opt-in-evidence.html`, ...) are **generated bundles** from a page
  builder: fonts, images and scripts are packed inside as base64, and the
  page's HTML is a JSON string in `<script type="__bundler/template">`
  (with `</` written as `</`). **Don't swap in a fresh export over a
  page:** the repo copies have fixes the exports don't (e.g. the favicon
  links to `/assets/cotto-icon-64.png`). Apply new copy as text edits to
  the template only, leave everything else byte-identical, and check the
  page in a browser (done this way for the Dec 3, 2026 edits, PR #90).
  `home.html` is an old copy of `index.html` (still served at `/home`) and
  was not edited.
- `sign-up.html`, `sign-in.html`, `vendor-apply.html` are hand-written (HANDOFF §32).
  `sign-up.html` embeds the Supabase **anon** key. Only ever the anon key:
  this repo is public.
- `browse.js` + `browse.css`: the live browse of active kitchens and their
  dishes, read from Supabase with the anon key (HANDOFF §53). Any element
  with `data-cotto-browse` gets filled in. Used by `vendors.html` (`/vendors`,
  hand-written, `data-sync-url="true"` keeps filters in the URL) and by the
  homepage's Browse section (`data-limit="8"`, then "See all" to `/vendors`).
  It follows the app's Browse rules: only public vendor columns, distance from
  `vendors_within_miles`. If a vendor column is added to the app's
  `PUBLIC_VENDOR_COLUMNS` or revoked, check `VENDOR_COLUMNS` in `browse.js`.
  Styles are all `.cb-*` so they don't clash with the page-builder pages.
- `vercel.json` turns on `cleanUrls` (so `/sign-up` serves `sign-up.html`).
- `.gitattributes` turns off line-ending conversion so the deployed bytes match.

## Deploying

From this folder (`apps/web`), with `.vercel/project.json` linked to `cotto-web`:

    npx vercel deploy --prod

If `.vercel/` is missing (fresh clone), link first, naming the project, or the
CLI creates a new project called `web`:

    npx vercel link --project cotto-web

Never commit `.vercel/` or `.env*` (both gitignored here). `.vercelignore`
keeps this README and the git config files off the live site; add any new
non-page file to it.
