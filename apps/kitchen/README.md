# Kitchen dashboard (cottomarket.com/kitchen)

A website for vendors: sign in with their Cotto account, see how their
kitchen is doing, and (next PRs) edit their storefront and menu with the same
controls as the app. Not linked from the site and marked `noindex`; that's
only to keep it quiet. **Access control is the sign-in plus the database
rules**, not the hidden URL.

## How it works

- Next.js 14 (like `apps/admin`), `basePath: "/kitchen"`. Every page is a
  client page; there are no API routes and no server-side Supabase calls.
- Supabase in the browser with the **anon key** and the vendor's own session
  (`src/lib/supabase.ts`), so RLS and column grants apply exactly as in the
  mobile app. **Never add the service-role key or any server secret here.**
- Sign-in: email + password, `signInWithPassword` from `@cotto/shared` (same
  as the app). Password resets still happen in the app.
- The cook's kitchen: `my_vendor()` (`src/lib/use-kitchen.ts`), same as the
  app's `useVendor()`. An account without a kitchen sees "No kitchen on this
  account".
- Analytics: `my_kitchen_stats(p_days, p_bucket)` (migration 0083), one
  jsonb summary for the caller's own kitchen: counts and totals only, no
  customer names or contacts. Needed because a cook can't read `orders` or
  other people's favorites. Which orders count: order paid or partially
  refunded, and this kitchen's part not cancelled or refunded. Sales are food
  subtotals (before tax and fees). Periods are in the kitchen's region time
  zone.

## Pages

| Path | What |
|---|---|
| `/kitchen` | Sign in |
| `/kitchen/dashboard` | Status, Published switch (approved kitchens only, as in the app), payments-setup reminder, links |
| `/kitchen/dashboard/storefront` | Edit storefront: header image, name, tagline, vendor types, social media, hours, preorder hours, address (street-level Mapbox check + "show my address" switch), team members and photos, theme and layout. Same saves as the app's Edit Storefront; family drivers stay in the app |
| `/kitchen/dashboard/menu` | Menu: categories (add, rename, up/down, delete) and dishes (add, edit, up to 5 photos, price, description, ingredients, allergens, category, sold out, hide, delete). Same writes as the app's Menu; deleting is the same soft delete. Dishes left without a category (the app hides them) are listed so they can be put back |
| `/kitchen/dashboard/analytics` | Sales, orders, average order, rating, sales by week/month chart (hover + table view), top dishes, customers (new / came back / 2+ orders), favorites, reviews with dish ratings (and flagging one for Central Ops). Ranges: 7, 30, 90 days, 12 months, all time |

The address check is `geocodeStreetAddress` in `@cotto/shared` (`geocode.ts`), a
copy of the app's `apps/mobile/src/lib/geocode.ts` with the same rules. The
app keeps its own copy for now; switch it over in the next app PR.

## Local

    cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY only
    pnpm --filter kitchen dev    # http://localhost:3001/kitchen

## Deploying (not set up yet; founder steps)

1. Create a Vercel project for this folder (e.g. `cotto-kitchen`): Root
   Directory `apps/kitchen`, framework Next.js, env vars
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the
   public values the marketing site already uses), and
   `NEXT_PUBLIC_MAPBOX_TOKEN`: a public Mapbox token, best a new one
   URL-restricted to cottomarket.com. Without it the address can't be saved
   ("Mapbox isn't configured").
2. In `apps/web/vercel.json`, add a rewrite so the marketing site serves it:

       "rewrites": [
         { "source": "/kitchen", "destination": "https://<kitchen-project>.vercel.app/kitchen" },
         { "source": "/kitchen/:path*", "destination": "https://<kitchen-project>.vercel.app/kitchen/:path*" }
       ]

   then deploy `apps/web` (`npx vercel deploy --prod`, see its README).
3. Migration 0083 is applied to hosted (2026-12-05).
