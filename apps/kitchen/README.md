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
| `/kitchen/dashboard` | Status and links |
| `/kitchen/dashboard/analytics` | Sales, orders, average order, rating, sales by week/month chart (hover + table view), top dishes, customers (new / came back / 2+ orders), favorites, recent reviews. Ranges: 7, 30, 90 days, 12 months, all time |

Planned: storefront editor, then menu editor (same controls as the app's
Edit Storefront and Menu).

## Local

    cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY only
    pnpm --filter kitchen dev    # http://localhost:3001/kitchen

## Deploying (not set up yet; founder steps)

1. Create a Vercel project for this folder (e.g. `cotto-kitchen`): Root
   Directory `apps/kitchen`, framework Next.js, env vars
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the
   public values the marketing site already uses).
2. In `apps/web/vercel.json`, add a rewrite so the marketing site serves it:

       "rewrites": [
         { "source": "/kitchen", "destination": "https://<kitchen-project>.vercel.app/kitchen" },
         { "source": "/kitchen/:path*", "destination": "https://<kitchen-project>.vercel.app/kitchen/:path*" }
       ]

   then deploy `apps/web` (`npx vercel deploy --prod`, see its README).
3. Apply migration 0083 to hosted before vendors open Analytics (until then
   the page shows "We couldn't load your numbers").
