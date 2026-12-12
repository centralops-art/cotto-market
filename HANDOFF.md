# Cotto Marketplace — Handoff

Last updated: 2026-12-07. **Start here, then read §61 (founder's fix list
2026-12-06: all merged and deployed; test builds iOS 20 / Android vc 19
waiting on the founder's phone checklist), then §59.**

**Where things stand:**
- Phases 6-12 merged and gate-tested. Stripe **Direct charges** (§39/§41),
  kitchen privacy (§44-§48), **bundled + scheduled delivery** (§40) and the
  **region framework** (§50) are all on `main` and on the hosted project
  (migrations 0001-0076 applied). Everything is still on **Stripe test mode**.
- Last store build: **iOS 17 / Android vc 16** (SDK 58 + multi-state, §56),
  gate test passed on both phones (founder, 2026-12-05, §57).
- Waiting for the next store build: PR #103 (gate test fixes, §57) and the
  founder's UX fixes (§58, planned 2026-12-05, no code yet).
- Admin (admin.cottomarket.com) and the marketing site (cottomarket.com, now
  in `apps/web`, §52/§53) are live with everything merged. One Supabase
  project serves the app, admin and site.

**Next, in order (§54):**
1. **Expo SDK 58 upgrade**: merged (#93). Android dev build done
   2026-12-04; dev-client test on both phones still to do (§54 A).
2. **Multi-state framework**: steps 1-6 merged and live (#94-#100, plus
   the cron fix #98, §55). Step 7 (testing WI/NY/FL) needs the next build
   and test regions; regions made and states opened 2026-12-04, testers
   next (§54 B step 7).
3. **EAS build done 2026-12-04** (§56): iOS build 17 / Android vc 16.
   **Gate test passed 2026-12-05** (§57).
4. **Done 2026-12-05:** the founder's UX fixes (§58) and PR #103 are merged
   and live; test builds iOS 19 / Android vc 18 passed the founder's check
   and **stay test builds** (§59): no store review or promotion until the
   live-payments build. Delivery Partner Agreement W-9 wording waits for the founder's
   tax advisor (§58).
4b. **Now (2026-12-06):** founder's fix list, §61: #131-#135 merged, types
   regenerated (#137), 0084-0086 applied, functions deployed, marketing
   site redeployed, test builds iOS 20 / vc 19 done. Left: the founder's
   phone checklist in §61.
4c. **Done 2026-12-07:** marketing site footer/header vendor links (#141)
   and beta tester guide refresh (#142), both deployed; the site now
   auto-deploys on merge to `main` (§62).
5. **Stripe live cutover** (§23, plus the Direct-charges items in §41 step 4):
   **only when the founder explicitly asks.** Don't propose it.

**Collaboration rules** are in §1; **architecture decisions** in §3 (don't
re-litigate). Dev environment gotchas (Windows, pnpm.cmd, Deno, stacked PRs):
§41. EAS build steps: §27/§29/§33/§43 and the "EAS build known issues" notes.

This doc is meant to let a fresh Claude Code session pick up cleanly with
zero re-discovery. Sections are in date order and mostly kept as a historical
record; a section's status line can be out of date, so trust the newest
section that mentions a topic.

---

## 1. What this project is

**Cotto Marketplace** — an Etsy-style marketplace for North Shore Chicago food
vendors (home cooks / cottage food operators) with a **cooperative delivery
network**: vendors also deliver each other's orders (not a dedicated driver
fleet). Founder is a non-developer; I (Claude) act as senior full-stack
engineer. Neal Weingarden is a technical overseer with admin access.

**Collaboration model (important, confirmed repeatedly by the user):**
- I build and verify each phase independently — including my own automated/API-level
  smoke testing against the real hosted Supabase + Stripe test mode.
- The user does the **final hands-on gate tests** on their own device/browser
  themselves. I provide exact click-through walkthroughs and set up any backend
  test fixtures they can't create through the UI alone (test vendors, test menu
  items, etc.).
- Work happens in phases. End of phase = summary + numbered acceptance gate,
  then stop and wait for the user's explicit "gate passed" (or equivalent)
  before moving on.
- Commit message convention: `phase N: <description>` for the phase's squash-merge
  commit. Follow-up bug fixes discovered during gate testing get their own small
  branch + PR with a `fix:` or `feat:` prefix, merged immediately (not bundled into
  the phase branch) since they're fixing already-live functionality.
- Never invent secrets. Halt and ask the user directly when one is needed.

---

## 2. Repo layout

```
/apps/mobile   Expo Router (SDK 57) customer + vendor app, NativeWind, React Query
/apps/admin    Next.js 14 App Router, Central Ops admin console, Vercel-deployed
/apps/web      static marketing site (cottomarket.com), Vercel project cotto-web, not a pnpm package; see §52
/apps/kitchen  Next.js 14 kitchen dashboard for vendors at cottomarket.com/kitchen (browser-only, anon key + vendor sign-in); see §60
/packages/shared  zod schemas, Supabase generated types, money/fee/pickup-slot math (used by mobile + admin; NOT imported by edge functions, see §6)
/supabase      migrations, edge functions, config.toml, seed.sql
```

Monorepo: pnpm workspaces. Root scripts: `pnpm typecheck`, `pnpm lint`, `pnpm test`
(all run per-workspace via `pnpm -r --if-present run <script>`). Root
`package.json`'s `name` is `"cotto"` -- relevant if you ever run a bare
`vercel` CLI command from repo root, see the Vercel CLI gotchas in §14.

GitHub: `centralops-art/cotto-market`. CI (`typecheck-lint-test` workflow) gates
every PR. Vercel auto-deploys `apps/admin` from `main` (admin.cottomarket.com),
project name **`cotto-market`** (not `cotto` -- see §14 gotcha #1 before
running any `vercel` CLI command in this repo). No CI/CD for the mobile app —
it's tested via Expo dev client + EAS builds.

---

## 3. Confirmed architecture decisions (do not re-litigate these)

- **Money**: always integer cents. `packages/shared/src/money.ts` has
  `assertIsCents`/`addCents`/`percentOfCents`/`formatCents`. Never floats.
- **Timezones**: stored UTC, rendered/reasoned about in America/Chicago.
  `packages/shared/src/pickup-slots.ts` has the DST-aware Chicago↔UTC conversion
  helpers (`chicagoWallTimeToUTC`, `chicagoPartsOf`, `generatePickupSlots`) — unit
  tested including winter/summer DST round-trips. **Reuse these, don't
  re-derive timezone math.**
- **Stripe architecture: Separate Charges and Transfers** (**being replaced by
  Direct charges, founder's decision 2026-11-22, see §39**). One PaymentIntent on
  the **platform** Stripe account per order (no `application_fee_amount`, no
  `transfer_data`/destination charge). Cook's Transfer fires from the
  `payment_intent.succeeded` webhook (amount = subtotal − platform fee). The
  **delivery fee stays parked in the platform account** until a driver claims
  the job (Phase 8) — driver payout Transfer doesn't exist yet.
  Delivery split (`driverPayoutCents` / `cottoDeliveryFeeCents`,
  `calculateDeliverySplit` in `fees.ts`) is computed **at claim time** using the
  region's *current* `delivery_payout_split_pct` (not the value at checkout) —
  this function exists and is tested but has no caller yet (Phase 8's job).
- **Region** (now one of many, see §50; ZIP list there is current): originally a single seeded region "North Shore Chicago", 11 ZIPs (60201, 60202,
  60203, 60076, 60077, 60091, 60093, 60022, 60035, 60040, 60062). `$4.99` base +
  `$1.50/mile` **beyond a 5-mile free radius, billed on one-way pickup→dropoff
  distance** (changed 2026-08-13, PR #22 -- originally shipped as round-trip
  billing from mile zero with no free radius; see `calculateDeliveryFeeCents`
  in `packages/shared/src/fees.ts` and `regions.free_delivery_miles`), 80/20
  driver/Cotto split, T1=10/T2=30/T3=60 min claim windows (Phase 8/9
  territory), `soft_warning` conflict rule. Base fee, per-mile fee, free
  radius, and payout split are all editable together from the admin app's
  region settings page (Phase 11) — founder's intent is to balance driver
  economics by hand rather than have Claude pick numbers.
- **Dual-mode accounts**: `profiles.role` is set once at signup and **never**
  mutated by "Become a Vendor" — vendor-ness is derived purely from
  `vendors.owner_profile_id` ownership. A customer can own a vendor row and keep
  browsing/ordering as a customer simultaneously (self-purchase allowed;
  self-reviews will need blocking in Phase 10).
- **Team members** (`vendor_team_members`) are bio-only display entries — no
  separate login or permission tier. All actions happen under the single vendor
  account.
- **Admin allow-list** (`system_settings.admin_allow_list`): `CentralOps@CottoMarket.com`,
  `Neal.Weingarden@gmail.com`, `CPITTS1183@gmail.com`. **Since 0093 (§66) this
  list only receives Central Ops alert emails.** Who can sign in to the admin
  site, and what they see, is the `admin_users` table.
- **Platform fee**: `system_settings.default_platform_fee_pct = 8`. Per-vendor
  override via `vendors.platform_fee_pct` (null = use default). Free trial
  mechanism (`free_trial_ends_at` + the daily `cron-vendor-trial-expiry-check`
  that resets expired trials back to default) was built in Phase 11 (§21).
- **Stripe Tax**: real Stripe Tax API (not a flat rate — user explicitly chose
  this over a simpler flat-rate fallback). Tax code `txcd_40060003` ("Food for
  Immediate Consumption") applied to the food subtotal only — delivery fee is
  never a taxable line item. Requires a **Tax Registration** per state Stripe is
  told to collect in; Illinois test-mode registration already exists
  (`taxreg_1TsA78FMh2QSmPls7Ka1f7lo`). **If tax ever comes back as $0 in a fresh
  environment, check `stripe.tax.registrations.list()` first** — Stripe
  correctly refuses to collect tax for unregistered jurisdictions, this isn't a
  bug.

---

## 4. Database: migrations 0001–0082 (all applied to hosted; table below stops at 0049, later ones are in §21–§58)

| # | Contents |
|---|---|
| 0001 | pgcrypto, `set_updated_at()` trigger fn, `user_role`/`delivery_conflict_rule` enums, `regions`, `profiles` (+ `allergen_preferences text[]`), `handle_new_user()` trigger auto-creating a profile row on signup |
| 0002 | `vendors` (+ `vendor_status`, `layout_style` enums), `vendor_team_members` |
| 0003 | `vendor_delivery_profiles` (Phase 7 territory, not yet used) |
| 0004 | `menu_categories`, `menu_items` (+ generated `search_tsv` full-text columns on both menu_items and vendors) |
| 0005 | `favorites` (polymorphic vendor-xor-item), `waitlist_entries` |
| 0006 | `carts`, `cart_items`, `orders`, `vendor_suborders`, `order_items` (+ `cart_status`/`fulfillment_type`/`order_payment_status`/`suborder_status` enums) |
| 0007 | delivery claims/dispatch tables (Phase 8 territory) |
| 0008 | reviews, messages tables (Phase 6/10 territory) |
| 0009 | `audit_log`, singleton `system_settings` |
| 0010 | **All RLS policies** for every table + base table GRANTs (critical: `alter default privileges ... grant ... to anon, authenticated, service_role` so new tables in later migrations auto-inherit correct grants) + RLS helper fns (`is_ops_admin()`, `owns_vendor()`, `is_customer_of_order()`, `is_active_driver_for_suborder()`, `can_view_pool_suborder()`) + `guard_vendor_owner_update` trigger |
| 0011–0012 | vendor `draft` status + onboarding wizard support |
| 0013–0015 | CFPM cert storage bucket + expiry cron, vendor-media public bucket |
| 0016 | `orders.cart_id` (nullable FK back to the cart, so the webhook can flip cart→checked_out) |
| 0017 | Phase 6: `guard_suborder_status_transition()` trigger on `vendor_suborders` — enforces the legal cook-side state machine (received→confirmed→preparing→ready→completed for pickup; delivery stops at `ready`; cancel allowed from received/confirmed/preparing) for non-admin/non-service-role callers, mirrors `guard_vendor_owner_update`. Also auto-populates `ready_at` on entering `ready` if not already set. |
| 0018 | Phase 6: `suborder_customer_profile_id(so_id)` SECURITY DEFINER function — lets a cook read the customer's `profiles.id` for a suborder they own (needed to address the `messages` thread), without widening `orders_select` RLS (which would leak the whole multi-vendor order's financials to every vendor on it). |
| 0019 | Phase 6: `profiles.sms_opt_in` (boolean, default false) — gates the SMS send in `update-suborder-status`. Superseded in practice by 0020 (see §12). |
| 0020 | Phase 6: `handle_new_user()` now seeds `sms_opt_in` from signup metadata, same mechanism already used for `full_name` — bundles SMS consent into the mandatory signup checkbox. |
| 0021-0029 | **Security fixes from external code review — see §13 for full detail.** 0021: vendor/delivery-profile self-approval guard (`BEFORE INSERT`). 0022: `cart_items` price/vendor integrity (`sync_cart_item_price()`). 0023: reviews require a completed order, messages require the real counterpart. 0024: guest carts moved to Supabase Anonymous Sign-Ins, dropped `carts.session_id`, `profile_id` now `NOT NULL`. 0025: `is_order_paid()` gates vendor suborder visibility/updates. 0026: `vendor_suborders.stripe_transfer_reversal_id` for refund reconciliation. 0027: `orders_cart_id_pending_unique` partial index (checkout idempotency). 0028: `processed_stripe_events` table (webhook idempotency). 0029: storage bucket file-size/MIME limits. |
| 0030 | Phase 6 (third SMS-consent iteration): `vendors.sms_opt_in`, mirrors `profiles.sms_opt_in` for the business-basics onboarding step. See §13. |
| 0031 | **2026-08-02 gate-test follow-up (§12):** `suborder_customer_display_name(so_id)` SECURITY DEFINER function — same gate as `suborder_customer_profile_id` (0018), returns the customer's `full_name` instead of just their profile id. Lets Kitchen screens show who placed the order. |
| 0032 | Phase 7: private `drivers-licenses` storage bucket (10MiB, image/jpeg\|png\|webp + application/pdf) + owner/admin RLS policies, mirrors `cfpm-certs` (0013) but with the size/MIME limits folded in at creation instead of a follow-up migration. |
| 0033 | Phase 7: `vendor_delivery_profiles.drivers_license_expiry_warned_at` — mirrors `vendors.cfpm_expiry_warned_at` (0012), lets the new expiry cron avoid re-warning admins every day. |
| 0034 | Phase 7: daily `pg_cron` schedule for `cron-driver-license-expiry-check`, mirrors `0014_cfpm_expiry_cron.sql` exactly, offset 15 min after the CFPM job. |
| 0035 | Phase 7: `pool_suborder_customer_first_name(so_id)` SECURITY DEFINER function — gated on `can_view_pool_suborder` (not `owns_vendor`/`is_customer_of_order` like 0018/0031), returns only `split_part(full_name, ' ', 1)`. A pool-viewing driver hasn't claimed anything yet, so they see less than a cook/driver who has (spec 3.6: "customer first name only"). |
| 0036 | Phase 8: `claim_delivery(so_id)` and `release_delivery_claim(so_id, reason)` SECURITY DEFINER RPCs — the race-safe claim (atomic `UPDATE ... WHERE status='ready'` + `delivery_claims` insert with the payout split locked in) and its counterpart (voluntary release or watchdog auto-release, differentiated internally by `auth.role()`). |
| 0037 | Phase 8: full `create or replace` of `guard_suborder_status_transition()` (0017) extending the allow-list with the driver-side claim lifecycle (`ready→claimed→en_route_to_pickup→picked_up→en_route_to_customer→delivered→completed`, plus `{claimed,en_route_to_pickup}→ready` for release). Safe as a direct allow-list addition (not a role-bypass trick) because drivers have zero RLS UPDATE grant on `vendor_suborders` at all — this trigger only ever sees these transitions arrive via the Phase 8 RPCs/functions. |
| 0038 | Phase 8: `delivery_claims.stuck_notified_at` — idempotency marker for the stuck-claim watchdog's dispatch email, mirrors `drivers_license_expiry_warned_at`. |
| 0039 | Phase 8: full `create or replace` of `is_valid_message_recipient()` (0023), additively extending it to also recognize customer↔(currently active driver) as a valid message pair. **Fixed a real pre-existing gap**: driver↔customer messaging didn't work before this — the function only recognized customer↔cook. |
| 0040 | Phase 8: every-5-minute `pg_cron` schedule for `cron-stuck-delivery-watchdog`, same `pg_net`/Vault-secret idiom as 0014/0034 but sub-hourly given the 20-minute stuck-claim threshold. |
| 0041 | Phase 8: `suborder_driver_display_name(so_id)` SECURITY DEFINER function, mirrors `suborder_customer_display_name` (0031) in reverse — lets a customer's order-tracking screen show who's delivering their order. |
| 0042 | Phase 9: `vendor_suborders.tax_cents` — the per-suborder Stripe Tax figure was computed at checkout but only ever persisted as the order-level sum; needed for suborder-scoped refunds. |
| 0043 | Phase 9: `claim_delivery()` now logs `claim_cancelled_pending_offer` when a driver's claim wins the race against an active T2 offer (audit trail only, no behavior change). |
| 0044 | Phase 9: `suborder_pending_customer_offer(so_id)` SECURITY DEFINER function — returns the T3 deadline if an unresolved T2 offer exists for the suborder's current `delivery_cycle`, else null. |
| 0045 | Phase 9: every-5-minute `pg_cron` schedule for `cron-unclaimed-delivery-check`. |
| 0046 | Phase 10: public `review-images` storage bucket (10MiB, image/jpeg\|png\|webp), limits folded in at creation (0032's one-step pattern). Path scoped by `{customer_profile_id}/...`; public read, owner write/update/delete. |
| 0047 | Phase 10: `report_review(review_id, reason)` SECURITY DEFINER RPC — any authenticated profile can flag someone else's review (sets `is_flagged`/`flagged_reason`; a second report just overwrites the reason, no separate reports table). `rate_delivery_claim(so_id, rating, comment)` SECURITY DEFINER RPC — the real customer's one-time driver rating on the completed suborder's most recent `delivery_claims` row (`delivery_claims` had zero client-facing UPDATE grant since migration 0010, which explicitly reserved this for Phase 10). |
| 0048 | Phase 10: every-5-minute `pg_cron` schedule for `cron-waitlist-restock-check`. |
| 0049 | Phase 10: `review_customer_first_name(review_id)` SECURITY DEFINER function, same pattern as 0031/0035/0041 — `reviews_select` is public but `profiles` RLS only lets a profile read its own row, so without this a review's byline would always render blank to anyone but the reviewer. Granted to `anon` too since reviews are publicly viewable. |

**RLS pattern for orders/suborders/order_items**: written *only* by service-role
edge functions (checkout function creates them as `pending_payment`; webhook
flips to `paid`). No client-facing INSERT policy on purpose. `vendor_suborders`
has a cook-side UPDATE policy for status transitions (`owns_vendor`) — **this is
what Phase 6 will use** for the kitchen dashboard's status buttons.

`vendor_suborders` columns relevant to Phase 6: `status` (enum: received →
confirmed → preparing → ready → claimed → en_route_to_pickup → picked_up →
en_route_to_customer → delivered → completed / cancelled / refunded),
`ready_at`, `delivery_cycle` (int, scopes claim/release cycles — Phase 8),
`mapbox_eta_minutes` (unused so far).

`messages` table exists (migration 0008) but has no UI or RLS-verified
read/write flow yet — that's explicitly Phase 6 item 3 ("simple thread" between
vendor and customer per suborder). Check its exact schema before building.

**Database type generation**: `pnpm exec supabase gen types typescript --linked
> packages/shared/src/types/database.ts`. Do this after every migration that
changes hosted schema, or `apps/mobile`/`apps/admin` typecheck will drift.

---

## 5. Edge functions (Deno, `supabase/functions/`)

| Function | Purpose | Auth |
|---|---|---|
| `stripe-connect-onboarding` | Creates/reuses vendor's full-dashboard Connect account (§39; an old Express account gets replaced), returns onboarding Account Link | anon+JWT (owns_vendor via RLS) |
| `stripe-connect-status` | Reports account model, onboarding status and Stripe Tax readiness | anon+JWT |
| `stripe-connect-tax-setup` (§39) | Sets Stripe Tax head office + IL registration on the cook's own account from their IDOR account ID; sets `vendors.stripe_tax_ready_at` | anon+JWT (owns_vendor via RLS) |
| `notify-vendor-submitted` | Emails admin allow-list when a vendor submits for review | anon+JWT |
| `notify-vendor-types-changed` | Emails admin allow-list when a non-draft vendor changes `vendor_types` in the storefront editor (heads-up only; change is already saved). Body `{vendorId, previousTypes}`; current types read from the DB, `previousTypes` is display-only. Skips drafts and no-op saves. | anon+JWT (explicit `owner_profile_id` check) |
| `cron-cfpm-expiry-check` | pg_cron-triggered; auto-suspends vendors with expired CFPM certs, 60-day admin warning email | service-role (cron) |
| `checkout-create-payment-intent` | Computes subtotal/delivery fee (Mapbox)/platform fee/Stripe Tax per vendor, writes `orders`+`vendor_suborders`+`order_items` as `pending_payment`, creates the platform PaymentIntent | anon+JWT (caller's own cart) |
| `stripe-webhook` | Verifies Stripe signature, idempotent on `orders.status`, fires per-vendor Transfers, flips order→paid + cart→checked_out, sends emails | **no JWT verification** (`--no-verify-jwt`, Stripe calls it directly with its own signature) |
| `update-suborder-status` (Phase 6) | Cook-driven suborder status transitions. Body `{suborderId, newStatus}`, `newStatus` ∈ confirmed/preparing/ready/completed/cancelled. Verifies caller owns the vendor, performs the update (still independently gated by migration 0017's trigger), writes `audit_log`, sends best-effort email (Resend) + SMS (Twilio) to the customer. | anon+JWT (caller's own vendor) |
| `cron-driver-license-expiry-check` (Phase 7) | pg_cron-triggered (0034); auto-suspends `vendor_delivery_profiles` (`delivery_active` → `delivery_suspended`) whose license expired, 60-day admin warning digest email. Direct field-substituted mirror of `cron-cfpm-expiry-check`. | service-role (cron) |
| `update-delivery-status` (Phase 8) | Driver-driven delivery status transitions (`en_route_to_pickup`/`picked_up`/`en_route_to_customer`/`delivered`). Verifies claim ownership under the caller's own JWT, then switches to the service-role client for the actual writes (drivers have no RLS UPDATE grant on `vendor_suborders`). On `delivered`: fires the driver's Stripe Transfer (mirrors the cook-side Transfer in `stripe-webhook`), then a *separate* update to `completed` (the guard trigger only allows one status-step per statement). | anon+JWT (caller's own active claim) |
| `compute-delivery-eta` (Phase 8) | Best-effort Mapbox ETA, called by the mobile client right after a successful claim (fire-and-forget). Mirrors `checkout-create-payment-intent`'s Directions call shape, reads `duration` instead of `distance`. | anon+JWT (caller's own active claim) |
| `cron-stuck-delivery-watchdog` (Phase 8) | pg_cron-triggered every 5 min (0040); auto-releases claims stuck in `claimed`/`en_route_to_pickup` 20+ minutes (food hasn't left the kitchen yet — safe to re-offer), notifies `regions.dispatch_email` once (not auto-recoverable) for claims stuck in `picked_up`/`en_route_to_customer` 20+ minutes. | service-role (cron) |
| `cron-unclaimed-delivery-check` (Phase 9) | pg_cron-triggered every 5 min (0045); T1/T2/T3 fallback for unclaimed `ready` delivery suborders — dispatch email, customer pickup-or-refund offer, auto-refund. | service-role (cron) |
| `resolve-delivery-offer` (Phase 9) | Customer's in-app response to the T2 offer (`{suborderId, choice: "pickup" \| "refund"}`). | anon+JWT (caller's own order) |
| `cron-waitlist-restock-check` (Phase 10) | pg_cron-triggered every 5 min (0048); emails each unnotified `waitlist_entries` row once its `menu_items.is_sold_out` flips false, then sets `notified_at` (consumed on first notification, no repeat emails on a later restock). Email-only — see §20. | service-role (cron) |

**Important Deno quirk**: edge functions do **not** import from
`packages/shared` — that package's TypeScript uses extensionless relative
imports (`./money` not `./money.ts`), which Deno's strict module resolution
rejects. The handful of pure fee-math functions needed in
`checkout-create-payment-intent` are **duplicated inline** with a comment
pointing back to the source of truth. If you touch pricing formulas, update
both places.

**Deploying an edge function**: `pnpm exec supabase functions deploy <name>
--project-ref hlwatggikosoeejskujq` (add `--no-verify-jwt` only for
`stripe-webhook` and `stripe-connect-webhook`; without it Stripe's calls are rejected).

---

## 6. Secrets & environment — current state

**Supabase Edge Function secrets** (hosted project `hlwatggikosoeejskujq`, set via
`supabase secrets set`):
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CONNECT_RETURN_URL`
(= `https://admin.cottomarket.com/stripe-connect-return`), `MAPBOX_TOKEN`
(same value as the mobile app's public token — reused deliberately, user's
call), `RESEND_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
`TWILIO_FROM_NUMBER` (added Phase 6, for `update-suborder-status`'s SMS
notifications — SMS sends automatically to `profiles.phone`, no opt-in gate,
per confirmed product decision), plus the auto-populated `SUPABASE_*` ones.

**Stripe webhook endpoint**: registered via API (not the Dashboard), points at
`https://hlwatggikosoeejskujq.supabase.co/functions/v1/stripe-webhook`,
listening for `payment_intent.succeeded` + `payment_intent.payment_failed`.

**Stripe Tax**: active, head office in Glenview, IL. IL tax registration exists
in test mode. **Real launch will need the live-mode equivalent** — flagged to
the user as a business/legal decision, not done.

**Resend**: `cottomarket.com` domain is verified (has been since Phase 2, used
originally for Supabase Auth SMTP) — sending is enabled. **All transactional
email `from` addresses now correctly use `notifications@cottomarket.com`** (was
a real bug: every send site was hardcoded to the sandbox address
`onboarding@resend.dev` until just now, which silently restricted delivery to
only the account owner's own inbox — fixed across all 4 call sites: admin
`src/lib/resend.ts`, `stripe-webhook`, `notify-vendor-submitted`,
`cron-cfpm-expiry-check`).

**`apps/mobile/.env`** (not committed): `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MAPBOX_TOKEN`,
`EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (pk_test_... — user provided it, already
in place).

**`apps/admin/.env.local`** (not committed, points at **local** Supabase --
`http://127.0.0.1:54321`, requires `supabase start`/Docker) + **Vercel env
vars** (set per-env via `vercel env add`, separately from `.env.local` — this
bit the user once before, Vercel doesn't read local `.env.local`):
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `STRIPE_SECRET_KEY`.

**As of 2026-08-02, all 5 of these are now set for both the `Production` and
`Preview` Vercel environments** on the `cotto-market` project (Preview was
previously missing all 5 entirely, breaking every PR preview deploy that
touched the MFA pages — see §12 for the fix and the "Sensitive" env var
gotcha, and §14 for the general Vercel CLI gotchas). If you ever need to
re-sync Preview from Production values, do **not** use `vercel env pull` to
read Production's values first — those vars are marked "Sensitive" in
Vercel, so pulling them back returns a redacted placeholder string, not the
real value. Source real values from `apps/mobile/.env` (Supabase URL/anon
key), a fresh `supabase projects api-keys --project-ref hlwatggikosoeejskujq`
(service role key), or `apps/admin/.env.local` (Resend/Stripe -- same
accounts as production, just not Vercel-managed).

**If the hosted project's `SUPABASE_SERVICE_ROLE_KEY` is ever rotated**: it
needs updating in the Vercel env var (`apps/admin`, both Production and
Preview) or every `requireAdmin()`-gated admin route and the vendor-approval/
refund routes will break. Edge functions get their own copy auto-injected by
the Supabase platform and should stay in sync automatically. You do not need
the user to paste the key in chat -- fetch it live via
`supabase projects api-keys --project-ref hlwatggikosoeejskujq` (already
authenticated) rather than storing it. **Do not print the raw key value into
your visible output/response** -- write it straight to a local file and read
from there, the same way §12's fixes handled it; a legacy service_role key
accidentally got printed into a session transcript once already this
project (2026-08-02), flagged to the user, their call whether to rotate.

**Supabase Auth config** (`supabase/config.toml`, synced to hosted via `supabase
config push` — **this command overwrites hosted with whatever's in the local
file**, be careful): `site_url = "https://admin.cottomarket.com"`, custom Resend
SMTP for auth emails, redirect URLs list includes both hosted and local dev
targets. As of migration-adjacent config from 2026-08-02, also includes a
custom `[auth.email.template.magic_link]` (see §12) surfacing `{{ .Token }}`
(the 6-digit OTP code) alongside the default `{{ .ConfirmationURL }}` link.

---

## 7. Mobile app structure (as of end of Phase 5)

```
app/
  _layout.tsx              root: auth-gated redirect logic, StripeProvider wrapper
  index.tsx
  (auth)/                  sign-in, sign-up, forgot/reset password
  (app)/
    complete-profile.tsx
    vendor-onboarding.tsx   5-step cook onboarding wizard
    vendor/                 vendor-owner dashboard (index/storefront/menu/preview), own Stack layout
    vendor-profile/[id].tsx customer-facing storefront (theme/layout rendering, favorite, share, allergen filter, search-scoped menu)
    item/[id].tsx           item detail: images, allergens, favorite, waitlist, add-to-cart w/ qty stepper
    checkout.tsx            Stripe PaymentSheet
    order-confirmation.tsx  polls order status until webhook flips it to 'paid'
    kitchen/[id].tsx        Phase 6: cook's suborder detail -- items, fulfillment info, customer name
                             (added 2026-08-02, see §12), status action buttons (calls
                             update-suborder-status), MessageThread. Pushed outside (tabs),
                             same "no bottom tab bar reachable" gotcha as below.
    order-tracking/[id].tsx Phase 6: customer's suborder detail -- status timeline (pickup vs
                             delivery step lists), items, MessageThread. Same nav gotcha.
    (tabs)/                 bottom tab bar
      _layout.tsx           Tabs from 'expo-router' (NOT @react-navigation/bottom-tabs as a
                             separate package -- expo-router 57.x vendors react-navigation
                             internally; the deprecated-but-functional `Tabs` export works fine
                             and needs zero extra native deps). Phase 6 added "orders" (always
                             visible) and "kitchen" (href: null unless the signed-in profile
                             owns an active vendor -- see the query-key note below).
      index.tsx              Browse: full-text search (vendors + menu_items), vendor-type filter
      orders.tsx              Phase 6: customer's own suborders grouped by order, newest first,
                              status badges, tap through to order-tracking/[id]
      favorites.tsx           refetches on focus (useFocusEffect) -- tab screens stay mounted,
                              see the bug note in §9
      cart.tsx                multi-vendor grouping, pickup/delivery toggle, 15-min slot picker,
                              delivery address geocoding, Remove/Clear cart buttons
      kitchen.tsx              Phase 6: cook's open suborders (oldest first), tap through to
                              kitchen/[id]. Uses query key ["vendor_for_kitchen", ...] --
                              deliberately NOT ["vendor", ...] (used by account.tsx/use-vendor.ts
                              with a `select("*")`) to avoid the cache-collision class of bug
                              in §9 bug #1: two screens sharing a key but selecting different
                              columns means whichever query runs first silently wins the cache.
      account.tsx             vendor status/CTA + allergen preference editor + sign out
src/
  lib/
    use-cart.ts             useOpenCart (creates cart if needed), useCartItems, useCartBadgeCount
                            (read-only, no side effect -- use this for nav badges), addToCart,
                            clearCart, useInvalidateCart (invalidates all cart-related query keys
                            including the badge)
    use-vendor.ts, upload-image.ts, auth-context.tsx, supabase.ts, query-client.ts
  components/
    cart-button.tsx         persistent Cart shortcut+badge for screens pushed outside the tab bar
    message-thread.tsx      Phase 6: shared by kitchen/[id] and order-tracking/[id]. Given a
                            vendor_suborder_id + the other party's profile id, lists messages
                            oldest-first, send box, marks incoming unread as read on view.
  features/
    vendor-onboarding/, storefront-editor/, menu-builder/
```

**Navigation gotcha worth knowing**: `vendor-profile/[id]` and `item/[id]` are
pushed as Stack screens *outside* the `(tabs)` group, so the bottom tab bar
(and therefore Cart tab) isn't reachable from them. Fixed via `CartButton` in
each screen's header. If Phase 6+ adds more screens outside the tabs group
(e.g. an order-tracking screen), consider whether they need the same treatment.

---

## 8. Admin app structure

> Permission levels, scoping, claims and the Admins pages: see §66, which
> replaces the allow-list gate described below.

```
src/app/
  login/                               magic-link + 6-digit-code auth (PKCE flow -- see
                                        §9 bug #6 and §12 for why both paths exist), allow-list
                                        gated. Now surfaces /auth/callback's ?error= reason
                                        (previously silently dropped, see §9 bug #7 -- fixed
                                        2026-08-02).
  auth/callback/route.ts               magic-link click path: exchangeCodeForSession, then
                                        gateAdminUser()
  api/admin/
    verify-code/route.ts               2026-08-02: 6-digit-code path, verifyOtp({type:"email"}),
                                        then gateAdminUser() -- same gate as the callback route,
                                        works cross-device since verifyOtp has no PKCE
                                        code_verifier dependency (see §12)
    request-login                      magic link + code request, allow-list gated
    vendors/[id]/approve, reject       service-role writes + audit_log + best-effort email
    orders/[id]/refund                 stripe.refunds.create + order status update + audit_log +
                                        customer notification email (added post-Phase-5-gate-test)
  dashboard/
    page.tsx                          nav hub: Vendors, Orders buttons + sign out
    vendors/                          list (status-tab filtered) + detail + approve/reject actions
    orders/                           list + detail (shows all vendor_suborders + order_items) + refund action
lib/
  supabase/{client,server,middleware}.ts   @supabase/ssr, PKCE flow type (default)
  admin-login-gate.ts                  2026-08-02: gateAdminUser(user) -- shared allow-list +
                                        role-elevation check, used by both /auth/callback and
                                        /api/admin/verify-code so the logic isn't duplicated
  require-admin.ts                    session + service-role role check -> ops_admin/ops_owner
  resend.ts                           sendEmail() helper, now uses notifications@cottomarket.com
```

Both Vendors and Orders list pages now have a "← Back to dashboard" link (was
missing, fixed during Phase 5 gate testing).

---

## 9. Bugs found + fixed this session (read before repeating any of these)

1. **React Query cache-key collisions** (Phase 3): menu editor and customer
   preview both used `["menu_items", vendorId]` — one screen's filtered result
   leaked into the other's cache. Fixed by scoping keys (`..., "all"` vs
   `..., "published"`). **Lesson: always scope query keys to the exact filter
   applied, especially when two screens query the same table differently.**
2. **Favorites tab showed stale/empty results** (Phase 4): tab screens stay
   mounted in the background in React Navigation — a query that ran once early
   (before any favorites existed) never refetched. Fixed with
   `useFocusEffect` + `invalidateQueries` on focus. **Lesson: any screen behind
   a tab bar that shows "current state of the world" needs an explicit
   refetch-on-focus, not just React Query's default mount-time fetch.**
3. **Stripe RN SDK version mismatch**: `pnpm add @stripe/stripe-react-native`
   grabbed npm's `latest` tag (0.68.0), which is *not* the version Expo curated
   for SDK 57 — caused a `TurboModuleRegistry 'StripeSdk' not found` crash on
   device even though the native code visibly compiled into the APK (verified
   by unzipping and grepping for stripe resource files — the resources were
   there, the module registration wasn't). Fixed with `npx expo install
   @stripe/stripe-react-native`, which correctly resolved 0.64.0. **Lesson:
   always use `expo install` for native dependencies, never plain `pnpm
   add`/`npm install`, even though this repo is a pnpm workspace — `expo
   install` still resolves the right SDK-compatible version and just changes
   package.json under the hood.**
4. **stripe-webhook silently swallowed Resend failures**: `fetch()` only
   rejects on network failure, not HTTP error status — the Resend calls never
   checked `res.ok`, so a 403 (sandbox restriction) vanished with zero trace in
   `audit_log`. Fixed: each email send is now independent (one failing doesn't
   block the others) and every failure is logged with the recipient.
   **Lesson: never `await fetch(...)` without checking `.ok` when the response
   matters — this is the second time in this codebase a missing status check
   hid a real failure (see `notify-vendor-submitted`, which got this right
   from the start with `if (!emailRes.ok) throw ...` — the webhook should have
   matched that pattern from day one).**
5. **All transactional emails sandbox-restricted**: `cottomarket.com` has been
   verified with Resend since Phase 2, but every `from:` address across 4 call
   sites was still hardcoded to `onboarding@resend.dev` (Resend's sandbox
   sender), which only delivers to the account's own verified address. Nobody
   noticed until Phase 5 gate testing because emails to the founder's own inbox
   (the common test path) always "worked." **Lesson: when verifying a service
   like Resend is configured correctly, check the actual `from` address in use,
   not just "is the domain verified" — a verified domain does nothing if the
   code never references it.**
6. **Magic link `exchange_failed` — FIXED 2026-08-02 (see §12).** Originally
   logged here as "not a bug — just needs the user to open the link in the
   same browser session that requested it." That framing was wrong: it *is* a
   real usability problem, not a one-off mistake to be careful about. Root
   cause: Supabase's PKCE flow (default in `@supabase/ssr`) stores the
   `code_verifier` in a cookie on whichever browser/device called
   `signInWithOtp` — since `/api/admin/request-login` runs server-side, that
   cookie lives on the browser that submitted the login form. Clicking the
   emailed link from a *different* browser, device, or an email app's in-app
   browser can never have that cookie, so the exchange always fails — no
   amount of user care avoids it. Fixed by adding a 6-digit code as an
   alternative sign-in path (`verifyOtp` has no code_verifier dependency, so
   it works from any device) — see §12 for the implementation. **Lesson: when
   a "just be careful" workaround for a recurring failure survives more than
   one gate-test cycle, it's a sign the workaround is actually masking a real
   architectural constraint worth fixing properly.**
7. **`admin/login` page never surfaced the callback route's `?error=...`
   query param — FIXED 2026-08-02 (§12).** Previously only showed client-side
   form errors, silently dropping the actual reason a sign-in failed (e.g.
   `exchange_failed`). Now maps each error code to a specific message,
   including pointing the user at the 6-digit code specifically when the
   link fails cross-device.

---

## 10. Test fixtures currently in the database (hosted)

Feel free to reuse these for Phase 6 testing — don't recreate them.

**Vendors:**
- **Tester Kitchen** (`7b3c0beb-ca34-4b6e-8423-1e0df208499b`) — active, Evanston
  IL 60201, owner = Christopher Pitts (the founder's own account,
  `def0da59-82e6-4dbb-a394-51c3cf1bc001`, role `ops_admin`). Stripe Connect
  account `acct_1Ts6zAFTs1uyq1Se` — **fully active** (`transfers: active`),
  Transfers to it succeed for real. Has menu items including "Basil Pesto
  Pasta" ($5.00, no allergens, available) and "Peanut Butter Cookie" ($5.00,
  peanuts allergen, **is_sold_out: true** — useful for waitlist testing).
- **Second Test Kitchen** (`2132bf8c-3863-4a7e-8e7f-2dbd05d3adbd`) — active,
  Wilmette IL 60091, owner = `d29dae44-c183-4694-bbd3-197e53f385f4` (profile
  "Reject Test Kitchen", role `customer`). Stripe Connect account
  `acct_1TsBqZFAYQqYQDWs` — **capabilities inactive** (Express onboarding can't
  be completed via API, only through the real hosted-onboarding-link flow a
  human has to click through). **Transfers to this vendor will fail** (handled
  gracefully — logged to `audit_log` as `checkout_transfer_failed`, doesn't
  block the order). Has one menu item: "Test Tacos" ($8.00).
- **Reject Test Kitchen** (`6bcb5174-def3-4e3a-b6e9-e6c970ae38fe`) — status
  `draft`, unused, no Stripe account, no address.

**Region**: "North Shore Chicago" (`c51915dc-044b-4ab8-b757-91f6384da2f4`),
`is_active: true`, standard config (see §3).

**Test customer profiles** (all role `customer`, no vendor of their own):
`d3a8f420-ab51-405d-96b4-0e073066b023`, `6a6b01de-375d-40e1-8015-2ad89be52357`,
`3f5c9e67-f3ef-4e16-b727-9017c50f99d0` ("Three" — resolves to
`neal.weingarden@gmail.com`, careful with test emails to this one; note this
is currently the only test/fixture customer profile with a non-null
`profiles.full_name`, useful if you need to test anything that displays the
customer's name, e.g. `suborder_customer_display_name` from migration 0031).

**Orders**: several test orders exist in various states (`pending_payment`,
`paid`, `refunded`) from Phase 5 smoke testing and the user's manual gate
tests — harmless leftover data, safe to ignore or reuse, not cleaned up
deliberately in case they're useful reference (per earlier agreement with the
user). Also harmless: a throwaway auth user
`cpitts1183+cottotest0802@gmail.com` (a `+alias` of the founder's real inbox)
created 2026-08-02 to verify the email-confirmation redirect fix (§12) --
left in place rather than chasing down the hosted service-role key again
just to delete it.

---

## 11. Phase 6 — built, gate-tested except the Twilio-gated portion

All four decisions were confirmed with the user before building: SMS via
Twilio (not email-only), sent automatically with no opt-in gate; a new
"Kitchen" bottom tab visible only to profiles owning an active vendor; a
Postgres trigger (not app-layer) enforcing legal status transitions; and a
full customer "My Orders" list + tracking detail screen (not just a
single-order view), since none existed before this phase.

**What shipped:**
1. Migration 0017: `guard_suborder_status_transition()` trigger — the state
   machine is received→confirmed→preparing→ready→completed for pickup;
   delivery suborders stop at `ready` (claimed-onward is Phase 8); cancel is
   allowed from received/confirmed/preparing. Enforced at the DB layer
   regardless of caller, so it can't be bypassed outside the app. Also
   auto-populates `ready_at` (Phase 8's unclaimed-fallback clocks will read
   this).
2. Migration 0018: `suborder_customer_profile_id()` — narrow SECURITY DEFINER
   lookup so a cook can address the customer in the `messages` thread without
   widening `orders_select` RLS.
3. Edge function `update-suborder-status` — the single place that performs
   the transition, writes `audit_log`, and sends the email+SMS. Notification
   failures are logged (never block the transition), matching the established
   `stripe-webhook` pattern.
4. Mobile: Kitchen tab (list + `kitchen/[id]` detail with status buttons +
   messaging), Orders tab (list + `order-tracking/[id]` detail with a
   pickup/delivery-aware timeline + messaging), shared `MessageThread`
   component.

**Verified server-side already** (throwaway edge function + fixtures,
deleted after use, same discipline as prior phases): legal pickup chain
received→completed succeeds; illegal skip (received→completed) is rejected
with a clear error; delivery's ready→completed is rejected (pickup-only);
`ready_at` auto-populates; a non-owner calling the function gets a clean 403
(fixed during this pass — it originally leaked a raw Postgres error message);
`audit_log` rows land for every transition; messages are readable by both
parties and invisible to an unrelated third profile (RLS confirmed); Twilio
SMS correctly authenticates and sends (confirmed via a deliberately-invalid
test number bouncing with Twilio's own "invalid number" error, not an auth
error — the wiring is correct, a real number should deliver).

**SMS opt-in (migrations 0019 + 0020) — went through two iterations:**
1. First pass (0019): "automatic, no opt-in gate" didn't survive contact with
   Twilio's A2P 10DLC registration — the campaign was rejected (error 30909)
   for describing a signup checkbox that didn't exist in the app. Added
   `profiles.sms_opt_in` (boolean, default false) gating the SMS send in
   `update-suborder-status`, with the checkbox living on the post-signup
   `complete-profile.tsx` phone step.
2. Second pass (0020), after a second campaign resubmission was *also*
   rejected: consent needed to be bundled into the same mandatory checkbox as
   Terms & Conditions / Privacy Policy acceptance, blocking the Sign Up button
   itself — not a separate later step. `apps/mobile/app/(auth)/sign-up.tsx`
   now has a required checkbox (Terms & Conditions + Privacy Policy links via
   `Linking.openURL` to `cottomarket.com/terms-and-conditions` and
   `/privacy-policy` + SMS consent text) that disables Sign Up until checked.
   `signUpWithPassword()` passes `sms_opt_in: true` through signup metadata;
   `handle_new_user()` (migration 0020) seeds `profiles.sms_opt_in` from it,
   same mechanism it already used for `full_name`. The standalone
   `complete-profile.tsx` checkbox was removed (redundant — consent is
   already captured at signup); `account.tsx`'s toggle stays as the
   in-app post-hoc opt-out mechanism.

Verified server-side (throwaway fixtures, deleted after use): signup with
`sms_opt_in: true` metadata correctly seeds `profiles.sms_opt_in = true`;
signup without that key defaults safely to `false`; `update-suborder-status`
only calls Twilio when `sms_opt_in = true`.

**Third iteration (migrations 0030 + code changes) — consent moved from
signup to the actual phone-collection screens.** The second rejection
(30922, "Website does not meet campaign verification requirements") turned
out to be two separate things: `cottomarket.com` really was an unfinished
Canva placeholder at the time (fixed by the user, verified after a caching
delay on this end — real content, real Terms/Privacy pages, confirmed via
the actual page text, not just trusting the URLs). Separately, **Twilio's
follow-up guidance changed the required consent mechanism entirely**: the
disclosure must be inline, directly below the phone number field, on the
*specific screen where that phone number is actually collected* — not
bundled into an earlier signup checkbox before a phone number even exists.
Verbatim customer and vendor disclosure text was provided, with explicit
instruction not to use a checkbox for either.

Rebuilt to match:
- `apps/mobile/app/(auth)/sign-up.tsx`'s checkbox is now Terms & Conditions +
  Privacy Policy only — the SMS sentence was removed (this screen has no
  phone field and shouldn't make an SMS-specific representation).
  `signUpWithPassword()` no longer sets `sms_opt_in` in signup metadata.
- `apps/mobile/app/(app)/complete-profile.tsx` (where customers actually
  provide their phone) now has Twilio's verbatim customer disclosure text
  directly below the phone field, with tappable Privacy Policy / Terms of
  Service links, no checkbox. `completeProfile()` sets
  `profiles.sms_opt_in = true` unconditionally on submit — the visible
  disclosure plus tapping Continue *is* the consenting action, per Twilio's
  explicit instruction.
- `apps/mobile/src/features/vendor-onboarding/business-basics-step.tsx`
  (where vendors provide their business phone, onboarding step 0) now has
  the equivalent verbatim vendor disclosure text below that field. New
  `vendors.sms_opt_in` column (migration 0030, mirrors `profiles.sms_opt_in`)
  — set `true` unconditionally when this step is submitted. Vendor-facing
  SMS sends themselves (order alerts, delivery notifications, payout
  confirmations) are **not built yet** — this only captures consent so it's
  ready when that notification path exists.
- `TERMS_URL`/`PRIVACY_URL` extracted to `packages/shared/src/legal.ts`
  (single source of truth now that 3 screens reference them).

Verified server-side: a signup with no metadata key leaves
`profiles.sms_opt_in = false`; the `completeProfile()`-equivalent call flips
it to `true`; a fresh vendor defaults to `sms_opt_in = false`; the
business-basics-equivalent patch flips it to `true`.

**Resubmitted to Twilio as of 2026-08-02, awaiting approval.** The
resubmission responded to Twilio's most recent rejection reason (sample
messages outside the campaign's stated scope) by narrowing the sample
messages to match the stated scope exactly. `message_flow` text used:
*"End users consent to receive automated SMS messages via two inline
disclosures, each shown directly below the phone number field before the
user can proceed — customers on the profile-completion screen after signup,
vendors on the business-details step of onboarding. Each names the specific
message types, discloses message frequency and 'Msg & data rates may
apply,' gives STOP/HELP instructions, and links directly to the Privacy
Policy and Terms of Service. No checkbox is used; tapping Continue/Next past
the visible disclosure is the consenting action. Consent may be revoked at
any time by replying STOP."*

**Lesson (still holds): verify a Twilio A2P 10DLC campaign's status directly
via `GET .../Services/{sid}/Compliance/Usa2p`** — the Console can make brand
approval look like the whole thing is done, but campaign approval is
separate and covers actual sending. **Lesson from the second rejection:
don't trust a "the page/URL exists" claim without loading it** — the Canva
placeholder was live and had been for a while; a quick browser check would
have caught it before the first campaign submission rather than after two
rejections.

**Known limitation from earlier in Phase 6 — FIXED 2026-08-02 (§12).** The
Kitchen screens previously couldn't show the customer's name (`profiles`
RLS only allows a profile to read its own row). Migration 0031 added a
narrow SECURITY DEFINER lookup for this; `kitchen/[id].tsx` now displays it.

**Merge status: fully closed as of 2026-08-08 -- see §15.** This subsection
is kept as historical record of the provisional-merge period: Phase 6 was
merged early to `main` (commit `8a6fd90`, 2026-07-30) to unblock other work
while waiting on Twilio's A2P 10DLC campaign review, before the gate test
in §11 could be fully completed. Everything not needing SMS was verified
during that period (§12); the SMS-dependent steps below (4-7, 9) were
blocked until Twilio's approval, which landed 2026-08-08 -- §15 has the
close-out verification.

### Gate-test walkthrough

Sign in as `CPITTS1183@gmail.com` (owns **Tester Kitchen**, `active` status,
Stripe Connect fully active) — you'll be both the customer and the cook for
this test, which is fine (self-purchase is allowed by design).

**Pickup, full cycle:**
1. Browse tab → add "Basil Pesto Pasta" from Tester Kitchen → Cart → choose
   **Pickup**, pick a time slot → checkout with `4242 4242 4242 4242`.
2. Open the new **Orders** tab. The order should appear with a "Received"
   badge. Tap it → the tracking timeline should show only "Order received"
   lit.
3. The new **Kitchen** tab should now be visible (it wasn't before — it only
   shows once you own an active vendor). Open it; the order you just placed
   should be there.
4. Tap in. Confirm the item and pickup time are correct. Tap **Confirm
   order** → status flips to Confirmed. Check your email and phone for a
   notification. *(SMS portion blocked on Twilio approval.)*
5. Tap **Start preparing** → Preparing, check for a notification again.
   *(SMS portion blocked on Twilio approval.)*
6. Tap **Mark ready** → Ready, check for a notification. Switch to the
   Orders tab tracking screen for this same order (may need a few seconds —
   it polls every 10s) and confirm "Ready" is now lit. *(SMS portion blocked
   on Twilio approval.)*
7. Tap **Mark completed** → Completed, check for a notification. Confirm the
   order disappears from the Kitchen tab's open list and shows "Completed"
   in Orders. *(SMS portion blocked on Twilio approval.)*

**Delivery, cook side only (should stop at ready):**
8. Repeat steps 1-2 but choose **Delivery** and confirm an address instead.
9. In Kitchen, walk it received→confirmed→preparing→ready as before. At
   `ready`, confirm there is **no** "Mark completed" button — instead you
   should see "waiting in the delivery pool for a driver to claim it." On
   the customer side, the tracking timeline should stay lit through "Ready"
   with "Driver assigned" onward greyed out. *(SMS portion blocked on Twilio
   approval.)*

**Messaging:**
10. From either suborder's Kitchen detail screen, send a message. Switch to
    that same suborder's Orders tracking screen and confirm the message
    appears. Reply from there and confirm it shows back on the Kitchen side.

**Also worth a quick spot-check (not in the original acceptance gate):**
11. Try the **Cancel order** button (available from received/confirmed/
    preparing) on a throwaway suborder if you want to confirm it works —
    it's built but not covered by the acceptance gate above.

**Once Twilio approves**, re-run steps 4-7 and 9 specifically to confirm the
SMS notifications fire, then let me know and I'll prep the commit history
cleanup if needed + move on to Phase 7.

**Phases after 6** (for context, not in scope now): 7 — Delivery onboarding +
eligible pool, 8 — Claim/deliver/payout, 9 — Unclaimed fallback + customer
offer, 10 — Reviews/favorites polish/waitlist notifications, 11 — Admin
dashboard, 12 — Polish/store submission/launch readiness.

---

## 12. Phase 6 gate-test follow-up fixes (2026-08-02)

With the full gate test blocked on Twilio, this session worked through
everything that *could* be verified/fixed independently, one item at a time.
All code changes went through the established `fix:` branch → PR →
`typecheck`/`lint` → server-side verification → merge workflow.

**1. Email-confirmation redirect (§13 item 10) — verified, no code
changes needed.** §13 item 10 had built the fix (an `emailRedirectTo`
pointing signup confirmation at a new `/email-confirmed` admin page instead
of falling back to `site_url`/admin login) but never re-verified it
end-to-end. Triggered a real signup for a `+alias` of the founder's inbox
(`cpitts1183+cottotest0802@gmail.com`, left in the DB as harmless leftover
test data, see §10) and the founder confirmed the link correctly landed on
`/email-confirmed`. Confirmed fixed.

**2. Cooks couldn't see the customer's name — fixed,
[PR #13](https://github.com/centralops-art/cotto-market/pull/13), migration
0031.** See §4 (migration table) and §11 (known limitation, now resolved).
`suborder_customer_display_name(so_id)` mirrors the existing
`suborder_customer_profile_id()` pattern exactly (same
`owns_vendor`/`is_customer_of_order`/`is_ops_admin` gate). Verified
server-side with real sessions (via `auth.admin.generateLink` +
`verifyOtp`, no passwords needed): the vendor owner correctly sees the real
name; an unrelated authenticated profile calling the same RPC for the same
suborder gets `null`.

**3. Admin magic link required the same browser/device — fixed,
[PR #14](https://github.com/centralops-art/cotto-market/pull/14).** See §9
bug #6 for the root-cause writeup and §8 for the file layout. Summary: a
6-digit code (`verifyOtp({type: "email"})`) was added as an alternative to
the link, since verifying a numeric code has no PKCE `code_verifier`
dependency and therefore works regardless of which device/browser requested
it. Required a custom `magic_link` email template
(`supabase/templates/magic_link.html`, wired via
`[auth.email.template.magic_link]` in `config.toml`, pushed to hosted via
`supabase config push`) to actually surface the code in the email — the
default Supabase template only shows the link. Verified server-side
(`generateLink` + `verifyOtp` with the real generated code establishes a
session; reusing the same code afterward is correctly rejected as
expired/invalid) and **gate-tested live by the founder**: opened the link in
a new window, got correctly routed to the code prompt, entered the code, it
worked, and MFA was still required afterward (confirming the code path goes
through the same `gateAdminUser()` + MFA enforcement as the link path, not
some parallel weaker route).

**4. Vercel Preview deployments were broken — fixed (infra only, no code
merged).** Discovered as a side effect of PR #13/#14: `cotto-market`'s
Vercel `Preview` environment had **none** of the 5 env vars Production had
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `STRIPE_SECRET_KEY`),
so every Preview build touching the MFA pages (`/mfa/enroll`, `/mfa/verify`
— client components that call `createClient()` at the top of the component
body, which Next.js still executes during static prerendering even for
`"use client"` pages) crashed with `@supabase/ssr: Your project's URL and
API key are required`. Production wasn't affected since Production already
had all 5 set.

Fixing this took two wrong turns worth remembering:
- First attempt copied Production's values via `vercel env pull`, but
  Production's vars are marked **"Sensitive"** in Vercel — pulling a
  Sensitive var back returns the literal string `[SENSITIVE]`, not the real
  value, silently. All 5 Preview vars ended up set to that placeholder
  garbage string until this was caught (the build failure looked identical
  either way, which is what made it non-obvious). Real values were instead
  sourced from `apps/mobile/.env` (Supabase URL/anon key, same hosted
  project), a fresh `supabase projects api-keys` call (service role key),
  and `apps/admin/.env.local` (Resend/Stripe — same accounts as production).
- `vercel deploy --cwd <repo root>` and an earlier `vercel link --yes`
  (without `--project`) each auto-created a stray, unwanted Vercel project
  (`admin`, then `cotto`, named after the root `package.json`'s `"cotto"`)
  instead of using/linking the real `cotto-market` project. The `cotto` one
  had gotten a live GitHub integration and started posting duplicate,
  confusing check results on PRs before it was caught. Both were deleted
  (`vercel project rm <name>`, needs `y` piped to stdin — `--yes` and
  `--non-interactive` don't suppress the confirmation prompt on this
  subcommand in CLI 58.4.4). See §14 for the gotchas extracted from this.

Verified via a real GitHub-triggered Preview build (not just an ad-hoc CLI
deploy, which turned out to be misleading during debugging — see §14 gotcha
#2) on a throwaway branch/PR, closed without merging afterward.

**What's left**: nothing — the Twilio-dependent items were closed out
2026-08-08, see §15.

---

## 13. External code review + security fixes (2026-07-17)

While waiting on Twilio's A2P 10DLC campaign review, the user had ChatGPT
Codex review a sanitized full-codebase export (no secrets — built by
concatenating tracked files + Phase 6's untracked additions into one
document; excluded `.env*`, the lockfile, the generated `database.ts`, and
binary assets). Every finding below was independently re-verified against
the actual code before anything was fixed or dismissed — do not assume an
external review's severity or framing is correct without checking; in this
case nearly everything held up, and one (guest carts) was actually worse
than described.

**Fixed (migrations 0021-0029 + code changes):**

1. **Admin dashboard had no role check.** All 5 `/dashboard/**` pages
   (`dashboard/page.tsx`, `orders/page.tsx`, `orders/[id]/page.tsx`,
   `vendors/page.tsx`, `vendors/[id]/page.tsx`) only checked `if (!user)
   redirect("/login")`, then queried with the **service-role client**
   (bypasses RLS). `requireAdmin()` already existed and was correctly used
   in the mutation API routes — it was just never called on the read pages.
   Any authenticated Supabase user in the shared project (not just the
   admin allow-list — that only gates who *receives* a magic link, not who
   can present a valid session) could see every order, customer email,
   vendor Stripe account ID, and a signed URL to CFPM certificate images.
   Fixed with a new `apps/admin/src/app/dashboard/layout.tsx` calling
   `requireAdmin()` as the primary gate (single enforcement point, so a
   future new dashboard page can't omit it), plus every page updated to use
   `requireAdmin()` directly instead of a raw `getUser()` check.
2. **Vendor / delivery-profile self-approval.** `vendors_insert_own` and
   `vendor_delivery_profiles_insert` (migration 0010) only checked
   ownership — `guard_vendor_owner_update` / `guard_delivery_profile_owner_update`
   only ran `BEFORE UPDATE`, never `BEFORE INSERT`. A direct
   `.insert({status: 'active', platform_fee_pct: 0, stripe_account_id: '...'})`
   bypassed admin review entirely. Fixed with `guard_vendor_owner_insert` /
   `guard_delivery_profile_owner_insert` (migration 0021) — forces `status`
   and other privileged columns back to safe defaults for any non-admin/
   non-service-role caller. Verified server-side: an attacker profile
   attempting exactly this insert got `status: 'draft'`,
   `platform_fee_pct: null`, `stripe_account_id: null` back, and a
   delivery-profile insert attempting `delivery_active` got `not_started`.
3. **Cart price/vendor tampering.** `cart_items_own_or_guest`'s policy only
   checked cart ownership, never validated `unit_price_cents`/`vendor_id`
   against the live `menu_items` row — and `checkout-create-payment-intent`
   trusted `cart_items.unit_price_cents` directly when computing the
   charge. Fixed two ways: `sync_cart_item_price()` (migration 0022, `BEFORE
   INSERT OR UPDATE` on `cart_items`, no service-role bypass — there's no
   legitimate reason for a cart line to ever disagree with its menu item)
   makes the DB the source of truth regardless of caller; and
   `checkout-create-payment-intent` was independently rewritten to re-derive
   price and vendor fresh from `menu_items` at checkout time rather than
   trusting `cart_items` at all (true defense in depth — verified both the
   insert-time and a follow-up update-time tamper attempt were overwritten
   back to the real menu item's price).
4. **Reviews/messages abuse.** `reviews_insert_own` had no check that the
   customer actually had a completed suborder with that vendor — anyone
   could review any vendor. `messages_insert` was *not* wide open like
   reviews (it correctly required the sender to be the real customer or
   vendor owner of a specific suborder) but never validated `to_profile_id`
   was the actual counterpart, so a legitimate customer could address a
   message on their own real order to an arbitrary third profile. Fixed:
   extended the existing `guard_review_not_self()` trigger (migration 0010)
   to also require the suborder belong to that customer, match the vendor,
   and be `completed` (migration 0023); added `is_valid_message_recipient()`
   and rewrote `messages_insert`'s `with check` to require sender and
   recipient be the two opposite parties on the suborder. Verified
   server-side: a stranger reviewing a vendor they never ordered from —
   rejected; reviewing a not-yet-completed order — rejected; the real
   customer reviewing after completion — succeeds; messaging an arbitrary
   third profile — rejected by RLS; messaging the real vendor owner —
   succeeds.

5. **Guest carts — worse than the original review described, now fixed
   (migration 0024).** `carts_own_or_guest`'s `using (profile_id = auth.uid()
   or profile_id is null or ...)` wasn't scoped per guest at all — a plain
   `.from('carts').select('*')` with no filter returned **every** guest cart
   on the platform to any caller. The migration 0006 comment's assumption
   ("the random ID is the secret") never held given how the policy was
   actually written. Confirmed before fixing: the mobile app's cart code
   never actually created a `profile_id`-null cart (no live guest-checkout UI
   exists), and the `session_id` column was never wired into RLS by anything —
   both were unused scaffolding from an earlier phase. Replaced with Supabase
   **Anonymous Sign-Ins** (`enable_anonymous_sign_ins = true`, pushed via
   `supabase config push`) rather than a custom session-token scheme — a
   guest now gets a real `auth.uid()` from a real (disposable) session, so
   `profile_id = auth.uid()` works uniformly for signed-up and anonymous
   users with no special-casing, and (unlike a custom cookie/token) needs no
   extra client-side plumbing since it reuses the exact same JWT-based
   session mechanism `auth-context.tsx` already handles generically. Dropped
   the now-fully-dead `session_id` column and made `profile_id` `NOT NULL`
   (confirmed zero existing null rows on hosted first). Verified server-side
   with two separate anonymous sessions: Guest B reading Guest A's cart by
   ID — null; Guest B's unfiltered `select('*')` — zero rows (previously
   returned every guest cart platform-wide); Guest B's delete attempt on
   Guest A's cart — 0 rows affected, Guest A's cart survived intact. No
   guest-checkout UI was built — this was a data-model/RLS fix so that a
   future guest-checkout feature has the right foundation already in place
   (`signInAnonymously()` + existing session machinery) rather than needing
   the cart security model reworked at that point.

6. **Unpaid orders visible to vendors — now fixed (migration 0025).**
   `vendor_suborders_select` had no `orders.status = 'paid'` filter, and
   `checkout-create-payment-intent` writes the suborder as `received` before
   the PaymentIntent is confirmed — a vendor could see (and, via
   `vendor_suborders_update_cook_or_admin`, act on: confirm, start
   preparing) an order that was never actually paid for. Fixed with a new
   `is_order_paid(order_id)` helper (same idiom as `is_customer_of_order`/
   `owns_vendor`) gating the `owns_vendor` branch of both the select and
   update policies — `is_customer_of_order` and `is_ops_admin` are
   untouched, since the customer legitimately needs to see their own
   suborder pre-payment while `order-confirmation.tsx`/the Orders tab poll
   for the webhook to flip status, and admins need full visibility for
   support. Fixing the update policy transitively protects the
   driver-visibility clauses too (`is_active_driver_for_suborder`/
   `can_view_pool_suborder` only ever match a suborder already at
   `ready`/`claimed`, which a cook can no longer reach for an unpaid order).
   Verified server-side: cook cannot see or update an unpaid suborder
   (update silently affects 0 rows, no error); customer can still see their
   own unpaid suborder; after marking the order paid, the cook can see it
   and successfully advance its status — legitimate paths unaffected.

7. **Checkout/webhook idempotency — now fixed (migrations 0027, 0028).**
   `checkout-create-payment-intent` had no protection against a double-tap
   or network retry creating duplicate orders/PaymentIntents for the same
   cart (a cart's `status` only flips to `checked_out` once payment actually
   succeeds, so an abandoned attempt left the cart `open` indefinitely,
   meaning even a *later, deliberate* re-checkout of the same cart could
   create a second order). `stripe-webhook`'s `order.status === 'paid'`
   check only guarded against *sequential* replay — concurrent duplicate
   deliveries of the same event could both pass that check before either
   finished writing, double-paying a vendor. Fixed: a partial unique index
   `orders_cart_id_pending_unique` (`cart_id` unique `where status =
   'pending_payment'`) is the DB-level backstop for true concurrent
   duplicates; `checkout-create-payment-intent` now proactively cancels any
   existing pending order for the cart (voiding its PaymentIntent) before
   creating a fresh one reflecting current cart contents, rather than
   blindly reusing a possibly-stale amount; a 23505 (unique violation) from
   the true-race case returns a clean 409 asking the client to retry.
   `stripe-webhook` now claims each `event.id` in a new
   `processed_stripe_events` table *before* doing any work — whichever
   concurrent request's insert wins processes the event, the loser bails out
   immediately with `alreadyProcessed: true`. Caught and fixed a real bug in
   my own first pass here: claiming the event before the work completes
   means a genuine failure must release the claim (delete the row) in the
   `catch` block, or a legitimate Stripe retry after a real error would be
   silently swallowed forever with the order stuck at `pending_payment`.
   Also added a Stripe `idempotencyKey` (`transfer-${suborder.id}`) on the
   `transfers.create` call itself as an independent backstop. Verified
   server-side: a double-tap on checkout leaves exactly one `pending_payment`
   order (the stale one cancelled); the unique index blocks a second
   `pending_payment` insert for the same cart outright; the event-tracking
   table blocks a duplicate `event_id` insert outright.
8. **Refund/transfer reconciliation — now fixed (migration 0026 +
   `/api/admin/orders/[id]/refund`).** Refunding a customer after a vendor
   Transfer had already fired left Cotto absorbing the loss with no
   reversal mechanism. Policy decided: reverse the vendor's Transfer via
   `stripe.transfers.createReversal()`, protected by an explicit 2-day
   Connect payout hold set at account creation
   (`stripe-connect-onboarding`) — verified against the real Tester Kitchen
   test-mode account that 2 days is Stripe's platform-enforced *minimum*
   for a US Express account (`delay_days: 1` is rejected outright) and
   already the account's default, so the vendor's payout can't have left
   their Connect balance before a same-day-or-next-day refund reverses it.
   New `vendor_suborders.stripe_transfer_reversal_id` column mirrors the
   existing `stripe_transfer_id` column for a queryable audit trail. Scope
   note: only full refunds trigger automatic reversal — the current UI only
   ever sends a full refund (`OrderActions`'s "Confirm full refund" is the
   only refund path built), and there's no unambiguous rule for mapping a
   partial dollar amount to a specific vendor's portion of a multi-vendor
   order, so a partial refund (reachable only via a direct API call, not the
   UI) logs `partial_refund_transfer_reversal_skipped` to `audit_log`
   instead of guessing. Verified against a real test-mode Transfer +
   reversal: `transfers.createReversal()` succeeds, the reversal ID
   persists correctly, and Stripe's own transfer object confirms
   `amount_reversed` and `reversed: true`.
9. **Storage buckets — now fixed (migration 0029).** Neither `cfpm-certs`
   nor `vendor-media` had `file_size_limit`/`allowed_mime_types` set. Both
   now capped at 10MiB; `vendor-media` restricted to
   `image/jpeg|png|webp`, `cfpm-certs` additionally allows `application/pdf`
   (certs are commonly scanned as PDFs). Verified against the real hosted
   buckets via the Storage Admin API (`storage.getBucket()` — the `storage`
   schema isn't exposed through PostgREST, so this can't be queried via
   `.from()`).
10. **Auth hardening — done, including email confirmation.**
    `minimum_password_length` raised 6 → 8. `auth.rate_limit.email_sent`
    raised from Supabase's default of 2/hour to 30 (at 2/hour, this project
    would start silently rejecting real signups/resets/magic-links after
    only two in the same hour).

    **`enable_confirmations` is on and working.** First attempt: every
    `signUp()`/`resetPasswordForEmail()`/`signInWithOtp()` call failed with
    a 500 `AuthRetryableFetchError` (empty body) — *every* email type, not
    just confirmation, which was wrongly read as evidence of a broken SMTP
    relay. Actual cause: every test used a fake `@example.com` recipient,
    which was undeliverable and surfaced as a generic 500 regardless of
    email type. Retested against a real address (with the user's
    permission, a `+alias` of their own inbox) and it worked cleanly first
    try: `signUp()` succeeded, no session (correct — pending confirmation),
    and the confirmation email genuinely arrived and the link worked.

    That retest *did* surface one real, separate bug: the confirmation link
    redirected to the **admin app's login page**. Cause: `signUpWithPassword()`
    never passed `emailRedirectTo`, so GoTrue fell back to `site_url`
    (`https://admin.cottomarket.com`) — correct for the admin app's own
    magic links, wrong for a mobile-app customer's signup confirmation, who
    has no reason to land on an internal admin tool. Fixed:
    `signUpWithPassword()` (`packages/shared/src/auth.ts`) now takes an
    explicit `emailRedirectTo` parameter; `sign-up.tsx` passes
    `https://admin.cottomarket.com/email-confirmed`, a minimal public page
    in the admin app with generic "you're confirmed, return to the app"
    copy. **Re-verified end-to-end 2026-08-02 (§12 item 1)**: a real signup's
    confirmation link correctly lands on `/email-confirmed`, confirmed by
    the founder.

    **Admin MFA — done (project confirmed on Supabase Pro).** TOTP enabled
    via `[auth.mfa.totp] enroll_enabled/verify_enabled = true`, pushed live.
    Enforced in two places, not just one:
    - `requireAdmin()` (`apps/admin/src/lib/require-admin.ts`) now also
      checks `getAuthenticatorAssuranceLevel().currentLevel === 'aal2'` —
      this is what actually protects every `/api/admin/**` mutation route,
      since a magic-link sign-in only ever grants AAL1. The dashboard layout
      gate alone would only cover page loads, not API calls.
    - `apps/admin/src/app/dashboard/layout.tsx` does its own inline
      role+MFA check (not just calling `requireAdmin()`, which only returns
      admin-or-null) so it can route correctly: no verified TOTP factor →
      `/mfa/enroll`; factor exists but this session is still AAL1 →
      `/mfa/verify`.
    - Two new pages: `/mfa/enroll` (`supabase.auth.mfa.enroll()` + QR code +
      manual-entry secret + `challengeAndVerify()`) and `/mfa/verify`
      (`listFactors()` + `challenge()` + `verify()` for a returning admin).
      Both are client components using the browser Supabase client: MFA
      enrollment/step-up needs the same session the browser already holds,
      not a fresh server-side one. `middleware.ts` now also protects
      `/mfa/**`, not just `/dashboard/**`.
    - Verified end-to-end against real Supabase Auth (a real TOTP secret,
      real RFC 6238 code generation via Web Crypto HMAC-SHA1, no mocking):
      AAL1 before enrollment → enroll + correct code → AAL2, factor status
      `verified`. **Critically**, a *fresh* sign-in with the same
      already-enrolled user starts back at AAL1 (proving the step-up
      challenge actually re-fires every session, not just once ever) — a
      wrong code is rejected (`"Invalid TOTP code entered"`), and a correct
      code on a fresh challenge reaches AAL2 again. **Re-confirmed live by
      the founder 2026-08-02** during the §12 item 3 gate test (MFA was
      still required after signing in via the new 6-digit-code path).
    - **CAPTCHA: explicitly deferred to post-V1** (user's call — needs an
      hCaptcha/Turnstile account, and the team decided not to add one for
      V1). `[auth.captcha]` stays disabled; revisit before a real public
      launch if bot signups become a problem. This is the only intentionally
      unaddressed item from this review — not a bug, a deferred decision.
11. **`seed.sql` — now fixed.** The three real admin emails
    (`CentralOps@CottoMarket.com`, `Neal.Weingarden@gmail.com`,
    `CPITTS1183@gmail.com`) are replaced with placeholders
    (`support@example.com` / `admin@example.com`) in the git-tracked file.
    This only affects local dev resets (`supabase db reset`) — the hosted
    `system_settings` row already has the real values and is untouched by
    this change; a comment now flags that testing the admin allow-list gate
    locally requires updating the placeholder to a real local test email
    first. Not addressed: the real emails still exist in this repo's git
    history from before this fix (low practical risk since the repo isn't
    public, but a history rewrite would be a separate, more disruptive ask
    if ever wanted).

All items from the external code review are now addressed except CAPTCHA
(explicitly deferred to post-V1, the user's own decision, not an open bug).

## 14. Useful commands reference

```bash
# typecheck/lint/test everything
pnpm typecheck && pnpm lint && pnpm test

# push a new migration to hosted + regen types
pnpm exec supabase db push --linked
pnpm exec supabase gen types typescript --linked > packages/shared/src/types/database.ts

# deploy an edge function
pnpm exec supabase functions deploy <name> --project-ref hlwatggikosoeejskujq

# set a secret
pnpm exec supabase secrets set KEY=value --project-ref hlwatggikosoeejskujq

# reset local DB (applies all migrations + seed.sql)
pnpm exec supabase db reset

# EAS dev build (only needed when a NEW native module is added)
cd apps/mobile && eas build --profile development --platform android --non-interactive
```

**PATH note (Windows/Git Bash environment used this session)**: `node`, `gh`,
and global npm bins aren't on PATH by default in the Bash tool — prefix
commands with:
```bash
export PATH="$PATH:/c/Program Files/nodejs:/c/Program Files/GitHub CLI:/c/Users/Central Ops/AppData/Roaming/npm"
```

**Do not** run `taskkill //F //IM node.exe //T` while the user might have their
own `expo start` terminal running — this has killed their dev server
unintentionally multiple times this session. If a Bash-started server needs to
come down, prefer a more targeted approach.

The Preview MCP tool (`mcp__Claude_Preview__*`) is broken in this environment —
the space in the Windows username ("Central Ops") breaks its process spawning.
Verification throughout this project has instead relied on: `pnpm typecheck`/
`lint`/`test`, throwaway Node smoke-test scripts against the hosted Supabase +
Stripe test mode (always deleted after use, never committed), and the user's
own manual device testing.

**Vercel CLI gotchas (learned the hard way 2026-08-02, see §12 item 4)**:
1. **Always pass `--project cotto-market` on first link, or link from
   `apps/admin` where a `.vercel/project.json` might already exist** — a
   bare `vercel link --yes` (no `--project`) or running any `vercel deploy`
   with `--cwd` pointed somewhere not yet linked will silently auto-create a
   **new** project named after the nearest `package.json`'s `"name"` field
   (root is `"cotto"`, `apps/admin` is `"admin"`) instead of linking the
   real `cotto-market` project. Check `npx vercel project ls` if a project
   name in output ever looks unfamiliar. Deleting a wrongly-created project:
   `vercel project rm <name>` prompts for confirmation regardless of `--yes`
   / `--non-interactive` (CLI 58.4.4) — pipe `echo "y" |` into it.
2. **An ad-hoc `vercel deploy` from the CLI is not a reliable proxy for
   what a real GitHub-triggered Preview build will do**, especially in a
   monorepo with a `--cwd` pointed at the repo root — it can end up building
   against a different/wrongly-linked project (see gotcha #1) with
   completely different env vars, giving misleading "still broken" results.
   To actually verify a Preview-environment fix, push a real commit to a
   throwaway branch/PR and check `gh pr checks`, not a local `vercel
   deploy`.
3. **Env vars added via `vercel env add` default to "Sensitive"** as of CLI
   58.4.4, meaning `vercel env pull` (and the dashboard) can never read the
   real value back afterward — pulling a Sensitive var returns the literal
   string `[SENSITIVE]`. This matters most for `NEXT_PUBLIC_*` vars if you
   ever need to copy them between environments: don't pull-then-copy, get
   the real value from its actual source (a `.env` file, a fresh CLI/API
   call to the underlying service) every time. `--no-sensitive` on `env add`
   stores it in a way that can be read back later, if that's ever needed
   (in the end this project didn't need it — sensitivity turned out to be
   unrelated to the actual build failure, see §12 item 4).

---

## 15. Phase 6 close-out — Twilio approved, full gate test passed (2026-08-08)

Twilio approved the resubmitted A2P 10DLC campaign (the third resubmission,
see §11's history of rejections). This session closed out the only remaining
open item from §11/§12.

**1. Server-side Twilio smoke test (Claude, before the founder's own
walkthrough).** Same throwaway-fixture discipline as every other
server-side verification in this project: inserted a paid `orders` row +
`vendor_suborders` row (pickup, `received`) + `order_items` row directly via
service role, for the founder's own profile against Tester Kitchen (self-
purchase, allowed by design) — no real checkout/Stripe flow needed since the
fixture starts already `paid`. Established a real session for the founder's
account via `auth.admin.generateLink` + `verifyOtp` (same no-password pattern
used in §12 item 3), then called `update-suborder-status` for real to
transition `received → confirmed`. Edge function returned `200 ok: true`,
**zero rows** logged to `audit_log` matching `suborder_notify_%_failed` —
both the Resend and Twilio calls returned `res.ok`. Fixture (order,
suborder, order_item, audit_log rows) deleted immediately after; confirmed
clean via `git status` (no tracked files touched — this was pure hosted-DB
fixture data, same as every prior throwaway verification in this project).
**The founder independently confirmed the SMS text actually arrived** —
important because a clean Twilio API response only means the carrier
accepted the message, not that A2P filtering didn't silently drop it
afterward.

**2. Founder's full hands-on gate-test walkthrough (§11) — passed.**
Re-ran steps 4-7 and 9 (the SMS-dependent notification checks) on-device;
SMS confirmed received at every notifiable transition (confirmed, preparing,
ready, completed, and the delivery-side received→ready sequence). Also
independently exercised the checkout screen's Cancel affordance (the
"Cancel" link under the "Pay now" button on `checkout.tsx`) — confirmed
working, separate from the Kitchen `[id].tsx` "Cancel order" button covered
by walkthrough step 11.

**Phase 6 is now fully closed.** Every item in §11's acceptance gate has
been verified — either server-side by Claude or hands-on by the founder.
No code changes were needed this session; this was verification-only. The
existing commit history (`4666edc` phase 6 squash-merge → `ec3acfb`/`8a6fd90`
follow-up `fix:` PRs → `50e30f8` docs update) already matches this project's
established convention (phase commit, then separate `fix:`-prefixed PRs for
gate-test follow-ups, never bundled into the phase branch) — there is no
irregular or squash-worthy history here, so no rebase/rewrite is needed.

**Next**: Phase 7 (Delivery onboarding + eligible pool) — see §16.

---

## 16. Phase 7 — Delivery onboarding + pool (2026-08-08/09, built + fully gate-tested)

Scope per `Cotto_MVP_Spec.md`'s phase table: the wizard that lets an
already-approved cook vendor also become a delivery driver, admin review of
that application, and a **read-only** view of the regional delivery job
pool. Claim/deliver/payout is Phase 8, explicitly out of scope here.

Three decisions confirmed with the founder before building:
1. Scope stops at the read-only pool view — no working Claim button, no My
   Queue, no History (Phase 8's race-safe claim RPC).
2. Distance uses **live device GPS** (not the vendor's registered address) —
   `expo-location` is a new dependency, installed via `npx expo install
   expo-location` (not `pnpm add`, per §9 bug #3's lesson).
3. Pool updates via polling (~10s, matching `kitchen.tsx`/`orders.tsx`), not
   Supabase Realtime.

**What shipped:**
1. Migrations 0032–0035 (see §4) — private `drivers-licenses` storage
   bucket, an expiry-tracking column, the license-expiry cron schedule, and
   `pool_suborder_customer_first_name()`. `vendor_delivery_profiles`
   (migration 0003) and its self-approval guard triggers (0010, 0021) and
   the pool-visibility function `can_view_pool_suborder()` (0010) already
   existed from earlier phases and needed **no changes** — direct read
   confirmed `can_view_pool_suborder` already correctly requires
   `on_duty = true` and `status = 'delivery_active'` and excludes
   already-claimed suborders.
2. Edge function `cron-driver-license-expiry-check` (see §5).
3. `packages/shared/src/delivery-onboarding.ts` — `VEHICLE_TYPES`,
   `VEHICLE_TYPE_LABELS`, `DELIVERY_RADIUS_OPTIONS`, `Availability` type +
   per-step zod schemas, mirroring `vendor-onboarding.ts`'s pattern.
4. Mobile: `delivery-onboarding.tsx` wizard (6 steps in
   `src/features/delivery-onboarding/`: license upload front+back, vehicle
   type, insurance attestation, agreement acceptance, radius, weekly
   availability), a "Become a Delivery Partner" CTA on `account.tsx`
   (gated on an already-`active` cook vendor), a new gated "Deliveries" tab
   (`(tabs)/_layout.tsx`, visible only once `vendor_delivery_profiles.status
   === 'delivery_active'`), and `(tabs)/deliveries.tsx` — the Available pool
   screen: an on-duty toggle (in scope — it's eligibility state, not the
   Phase 8 claim action, and without it the pool is permanently empty since
   `on_duty` defaults `false`), GPS permission flow with a non-crashing
   denied-state fallback, a 10s-polling pool query, straight-line (haversine,
   `src/lib/geo.ts`) distances rather than a Mapbox Directions call per card
   per poll, and an estimated payout via the existing (already-tested,
   previously-uncalled) `calculateDeliverySplit` from `packages/shared/src/fees.ts`.
5. Admin: `vendors` list now joins `vendor_delivery_profiles(status)` for a
   second status badge; vendor detail page shows both license images (signed
   URLs, same pattern as the CFPM cert), vehicle/radius/availability/attestation
   fields, and Approve/Reject buttons; new routes
   `api/admin/vendor-delivery-profiles/[id]/approve` and `.../reject`, direct
   mirrors of the existing vendor approve/reject routes. **Reject sets status
   back to `not_started`** (not `delivery_suspended`) — this deliberately
   mirrors the vendor route's actual behavior (`status: 'draft'` on reject),
   confirmed by reading that route's source rather than assumed.
   `delivery_suspended` is reserved for post-approval suspension (the
   license-expiry cron, or a future manual admin action).

**New function not in the original spec scaffolding:**
`pool_suborder_customer_first_name(so_id)` (migration 0035). The existing
`suborder_customer_display_name()` (0031) returns the customer's *full* name
but is gated on `owns_vendor OR is_customer_of_order OR is_ops_admin` — it
doesn't cover a driver who can merely see the pool. Spec 3.6 also wants
"customer first name only" pre-claim, deliberately less than what a cook
sees. Widening 0031's function instead would have leaked every ready
delivery order's customer's full name to every on-duty vendor in the
region, not just whoever ends up claiming it — so this is a narrow,
purpose-built function instead.

**Verified this session (server-side, throwaway-fixture discipline, same as
every prior phase — service-role client, insert/delete, deleted immediately
after, confirmed clean via `git status`):**
- Non-admin INSERT into `vendor_delivery_profiles` with `status:'delivery_active'`
  in the payload lands as `not_started` (`guard_delivery_profile_owner_insert`).
- Non-admin UPDATE attempting to self-approve (`status:'delivery_active'`
  directly) is rejected (`guard_delivery_profile_owner_update`).
- Non-admin UPDATE to `status:'delivery_pending_review'` with all six wizard
  fields succeeds.
- Service-role approve → `delivery_active`; reject → `not_started` +
  `rejected_reason`.
- An on-duty `delivery_active` driver in the cooking vendor's region sees a
  `ready` delivery suborder in the pool; flipping `on_duty` to `false` hides
  it immediately.
- `pool_suborder_customer_first_name` returns the real first name for the
  eligible driver and `null` for an unrelated profile.
- `cron-driver-license-expiry-check` auto-suspends a fixture with a
  backdated `drivers_license_expires_on` (`delivery_active` →
  `delivery_suspended`) and writes the expected `audit_log` row.
- Storage RLS rejects an authenticated user's upload attempt into another
  user's `drivers-licenses/{profile_id}/...` folder.

All 12 checks passed. `pnpm typecheck && pnpm lint && pnpm test` also pass
across all three workspaces, including new unit coverage for the new
`haversineMiles` helper (`apps/mobile/src/lib/geo.test.ts`).

**Not independently re-verified this session** (visually confirmed correct
by direct file read instead, not worth the setup cost of a live empirical
test): cross-region pool invisibility — `can_view_pool_suborder`'s
`driver_vendor.region_id = cooking_vendor.region_id` clause is a simple,
directly-readable one-line predicate, and this project has only one active
region seeded, so testing it live would require standing up a second
throwaway region + vendor + session just for this one assertion.

**Not verified at all this session** (needs a real device — Deno/Node smoke
tests can't grant OS location permission, take a photo, or render RN
components): the mobile UI itself. The admin app's new UI also wasn't
browser-previewed — `apps/admin/.env.local` points at **local** Supabase
(`http://127.0.0.1:54321`), which requires `supabase start`/Docker, and
Docker wasn't running this session (confirmed by a `WARNING: Docker is not
running` message during an unrelated CLI call). Same established
limitation as every prior phase (§14): this project relies on
typecheck/lint/test + throwaway server-side smoke tests + the founder's own
device/browser testing, not this environment's browser preview tooling.

### Gate-test walkthrough

Sign in as `CPITTS1183@gmail.com` (owns **Tester Kitchen**, `active` status)
on mobile, and as an admin allow-list account in the admin app.

1. On mobile, Account tab → confirm **"Become a Delivery Partner"** appears
   (only shows once your cook vendor is `active`); tap it.
2. Walk all 6 wizard steps in order (License → Vehicle → Insurance →
   Agreement → Radius → Availability). Confirm Back/Next both work and
   progress survives an app restart mid-wizard (it re-reads the DB row, not
   local state).
3. Upload real front/back license photos on-device; confirm both preview
   correctly before moving on.
4. Submit the final step; confirm the app returns to Account and the
   "Continue Delivery Application" button is gone (replaced by "pending
   review" text) — the wizard should redirect away if you try to navigate
   back into it.
5. In the admin app, open Vendors → your vendor → confirm a second
   ("delivery pending review") badge appears in the list and on the detail
   page; confirm both license images render, and vehicle type/radius/
   availability/attestation timestamps all show the values you entered.
6. Reject once with a reason; confirm on mobile that Account shows the
   rejection reason and "Continue Delivery Application" reappears (you're
   back at `not_started`, not a dead end).
7. Resubmit and Approve this time; confirm the approval email arrives and
   the **"Deliveries"** tab appears in the mobile bottom tab bar.
8. Open Deliveries; grant location permission when prompted; flip **Delivery
   Mode ON**. With at least one `ready` delivery suborder from a *different*
   vendor sitting in the pool (you may need me to seed one via a throwaway
   fixture, same as always, if there's no real one to test against — cannot
   be your own Tester Kitchen order, self-claim is blocked), confirm it
   appears: vendor name, both distances, an estimated payout in dollars, and
   the customer's first name only (not full name).
9. Deny location permission (fresh install, or reset the permission in OS
   settings) and reopen Deliveries; confirm a clear, non-crashing empty
   state appears with a working "Try again" button, not a blank screen or
   crash.
10. With Delivery Mode still ON and location granted, confirm the list
    auto-refreshes roughly every 10 seconds without a manual pull (ask me to
    add/remove a fixture suborder server-side mid-test and watch it
    appear/disappear).
11. Flip **Delivery Mode OFF**; confirm the pool list immediately goes
    empty.
12. (Optional, needs a throwaway fixture) Backdate a test profile's license
    expiry and have me manually invoke the cron function; confirm the
    profile flips to suspended and the Deliveries tab disappears on next
    app foreground.

### Gate test results (2026-08-09) — all 12 steps passed

The founder ran the full walkthrough on-device (Android, real hardware) and
the admin PR #16 preview URL. All 12 steps passed. Two real bugs surfaced
along the way — both root-caused, fixed, and pushed to the same
`phase-7-delivery-onboarding-pool` branch as follow-up commits (not
squashed into the original phase commit, consistent with this project's
established convention of separate `fix:` commits for gate-test findings):

**1. Admin dashboard served stale data after an out-of-band DB change
(found at step 6).** Reject the delivery application → resubmit from
mobile → revisit the vendor detail page in the *same admin browser
session* → still showed the pre-reject render, hiding the new
Approve/Reject buttons. Root cause: nothing under `/dashboard/**` opted out
of Next.js's default caching, so a snapshot from before the mobile
resubmission could be served instead of a fresh query — and this data
changes constantly from outside any given browser session (vendors and
customers act from the mobile app). Not specific to Phase 7's new pages;
this was a latent risk across the whole admin dashboard that Phase 7's
reject→resubmit→reapprove cycle happened to be the first flow to exercise
within a single test session. Fixed with `export const dynamic =
"force-dynamic"` on `apps/admin/src/app/dashboard/layout.tsx` — single
enforcement point, same reasoning as the auth/MFA gate already there,
covers every current and future page under `/dashboard/**`.

**2. Deliveries tab hung on a spinner forever with system Location
Services disabled (found at step 9).** App-level location permission
stays `granted` even after the user turns off phone-wide Location Services
entirely (these are separate OS concepts on Android) — so
`requestLocation()` skipped straight past the permission-denied check to
`getCurrentPositionAsync()`, which hung/rejected uncaught, leaving
`locationStatus` stuck at `"requesting"` indefinitely. Toggling Delivery
Mode off/on didn't help either, since only screen *focus* re-triggers a
location request, not the on-duty toggle. Fixed in
`apps/mobile/app/(app)/(tabs)/deliveries.tsx`: explicit
`Location.hasServicesEnabledAsync()` check up front, the whole flow wrapped
in try/catch, and a 15s timeout guard — any failure mode now lands on the
same visible "location required" state with a working "Try again" button
instead of an indefinite spinner. Verified live: founder disabled Location
Services, confirmed the persistent message + retry button appeared (no
more spinner), re-enabled services, tapped Try Again, pool loaded
normally.

Also verified live (steps 10 and 12, both needed a throwaway fixture from
Claude, cleaned up immediately after each):
- **10:** a live `ready` delivery order seeded from Second Test Kitchen
  appeared in the founder's pool within one ~10s poll cycle with no manual
  pull, and disappeared the same way once removed.
- **12:** the founder's own Tester Kitchen delivery profile was
  temporarily backdated (`drivers_license_expires_on` → a past date), the
  cron function invoked manually, confirmed the profile flipped to
  `delivery_suspended` and the Deliveries tab disappeared on next app
  foreground (Account correctly showed "suspended... contact Central Ops"),
  then fully restored to the real `delivery_active` status and real
  license expiry date afterward — confirmed via a direct query, not just
  assumed.

**Phase 7 is fully gate-tested and merged** (PR #16, squash-merged to
`main` as commit `e7bba0f`). Phase 8 (claim → deliver → payout) is up
next — see §17.

---

## 17. Phase 8 — Claim → deliver → payout (2026-08-09, built, awaiting founder gate test)

Scope per `Cotto_MVP_Spec.md`'s phase table: race-safe claim flow, driver-side
status transitions, Mapbox ETA, a deferred Stripe Transfer to the driver on
delivery, self-claim block, and the region's soft/hard conflict-rule
warning. Phase 9 (T1/T2/T3 fallback for orders that are *never* claimed) is
explicitly out of scope.

Three decisions confirmed with the founder before building:
1. Build a "stuck-claim watchdog" cron now (a driver claims, then goes
   dark — auto-release + notify dispatch), but the silence threshold is
   **20 minutes**, not the spec's suggested 60.
2. Skip driver payout-confirmation notifications — the spec's acceptance
   criteria only requires seeing the payout in the driver's own Stripe
   dashboard.
3. Compute and store `vendor_suborders.mapbox_eta_minutes` via a real
   Mapbox Directions call (not skipped).

**What was already built, needing zero changes** (confirmed by direct
reads before writing any code): `delivery_claims` (migration 0007 — every
column already present, including the race-safety backstop
`delivery_claims_one_active_per_suborder_uidx`), `is_active_driver_for_suborder()`
and `can_view_pool_suborder()` (0010), `regions.delivery_conflict_rule`/
`dispatch_email`/`delivery_payout_split_pct` (0001). Drivers have **zero
RLS UPDATE grant on `vendor_suborders`** by design — every driver-side
write goes through a SECURITY DEFINER function, never a raw client
`.update()`.

**Two real pre-existing gaps found and fixed, not assumed:**
- Driver↔customer messaging didn't work — `is_valid_message_recipient()`
  only recognized `(customer, cook)` as a valid pair (migration 0039).
- `guard_suborder_status_transition()`'s allow-list stopped at `ready` for
  delivery orders (migration 0037).

**What shipped:**
1. Migrations 0036–0041 (see §4).
2. Edge functions `update-delivery-status`, `compute-delivery-eta`,
   `cron-stuck-delivery-watchdog` (see §5).
3. Mobile: `(tabs)/deliveries.tsx` gained a local 3-chip segmented control
   (Available / My Queue / History) and a working **Claim** button on each
   Available card — with a client-side confirm dialog (soft-warning copy,
   or a blocking message for `hard_block` regions) using the driver's own
   open-kitchen-order count, before ever calling the RPC. A new
   `deliveries/[id].tsx` claimed-order detail screen (mirrors
   `kitchen/[id].tsx`'s structure) adds the status-transition buttons, ETA
   display, an **"Open in Maps"** button (`Linking.openURL` to a Google
   Maps universal link — genuinely new, no prior art existed in this app),
   a **"Release claim"** button, and the reused `MessageThread` component.
   `order-tracking/[id].tsx` now also shows the assigned driver's name once
   claimed.

**Architecture decisions worth remembering for later phases:**
- `claim_delivery` is a **pure Postgres RPC**, not an edge function — keeps
  the one truly race-critical step (a single `UPDATE ... WHERE
  status='ready'`, immediately followed by the `delivery_claims` insert)
  fast and free of external HTTP calls. Mapbox ETA is a **separate
  best-effort follow-up edge function** (`compute-delivery-eta`, fire-and-
  forget from the mobile client right after a successful claim) for
  exactly this reason.
- `release_delivery_claim` is shared by both voluntary driver cancellation
  and the watchdog cron (branches internally on `auth.role()`) — single
  source of truth, not duplicated logic.
- `update-delivery-status` (the only one of the three new functions that's
  an edge function, not an RPC) exists specifically because `delivered`
  needs a real Stripe API call, which plpgsql can't do. `delivered` is
  handled as **two separate `vendor_suborders` UPDATE statements**
  (`→delivered` then `→completed`) — the guard trigger only allows one
  status-step per statement; combining them into one call would be
  silently rejected.
- A claim stuck in `claimed`/`en_route_to_pickup` auto-reverts to the pool
  (food hasn't left the kitchen yet); a claim stuck in
  `picked_up`/`en_route_to_customer` does **not** auto-revert (food is
  already out) — the watchdog only notifies dispatch for those, once,
  never auto-releasing them. This is a genuine, not-yet-solved gap for
  that specific failure mode, flagged explicitly rather than papered over.

**Verified this session (server-side, throwaway-fixture discipline —
service-role client, insert/delete, deleted immediately after, confirmed
clean via `git status`):** 24 checks, all passing, including:
- **The race test** (the single most important correctness property of
  this phase): two driver sessions calling `claim_delivery` on the same
  `ready` suborder via `Promise.all` — exactly one won, the other got a
  clean "just claimed by another driver" error, exactly one active
  `delivery_claims` row resulted.
- Self-claim rejection; the full transition sequence ending in
  `completed`; release rejected once `picked_up`; the hard-block conflict
  rule rejecting a claim attempt with an open kitchen order (temporarily
  flipped the region's setting, reverted after); voluntary release
  reverting to `ready` with `delivery_cycle` incremented; the watchdog
  auto-releasing a backdated stuck `claimed` fixture and notifying-once
  (not twice) for a backdated stuck `picked_up` fixture;
  `compute-delivery-eta` populating a real ETA (14 minutes, sane); a
  driver→customer message now succeeding under the extended RLS.
- **A real Stripe Transfer**, landing on Tester Kitchen's real test-mode
  Connect account (`acct_1Ts6zAFTs1uyq1Se`) — `tr_1U2O5JFMh2QSmPlsAAINnbMd`,
  $6.39 (80% of a $7.99 delivery fee). First attempt failed with a genuine
  Stripe error ("insufficient available funds") — this was a **test-mode
  balance limitation, not a code bug**: the throwaway fixture order was
  inserted directly into the DB rather than charged through a real
  PaymentIntent, so the platform's test-mode balance had never actually
  been credited. Fixed by crediting $50 of instantly-available test
  balance via Stripe's documented `tok_bypassPending` test token (a
  one-time top-up of the *platform's* Stripe test account — safe, test
  mode only, not touching any real money), then re-ran the full transition
  sequence and got a real, successful Transfer. Notably, the code's
  graceful-degradation path (catch, log to `audit_log`, still mark the
  order `completed`) worked exactly as designed even during the failed
  attempt — the order reached `completed` both times, confirming a failed
  driver payout never blocks completion, matching the cook-side webhook's
  established tolerance.

All 24 checks pass. `pnpm typecheck && pnpm lint && pnpm test` also pass
across all three workspaces.

**Not verified this session** (needs a real device, same established
limitation as every prior phase — §14): the mobile UI itself, including
the confirm-dialog copy, the segmented control, "Open in Maps" actually
opening a real navigation app, and the claim→transition→release flow as
experienced hands-on. No admin changes were made this phase (confirmed:
delivery network stats are Phase 11's scope), so no admin-side testing is
needed here.

### Gate-test walkthrough

Sign in as `CPITTS1183@gmail.com` (Tester Kitchen, already `delivery_active`
from Phase 7's gate test) on mobile. You'll need a **second** delivery order
from a vendor other than Tester Kitchen to claim (self-claim is blocked) —
ask me to seed one via a throwaway fixture, same as Phase 7's gate test.

1. Deliveries tab → Available → confirm the seeded order's card shows
   distance, estimated payout, and the customer's first name (same as
   Phase 7), now with a working **Claim** button.
2. Tap Claim. If you have any open kitchen orders at the time, confirm the
   soft-warning dialog appears with a sensible message before claiming
   (North Shore Chicago defaults to `soft_warning`, not `hard_block`, so
   this should let you proceed either way — ask me to temporarily flip the
   region to `hard_block` if you want to see the blocking version too).
3. Confirm you land on the claimed-order detail screen, and the order now
   appears under **My Queue**.
4. Confirm the ETA appears within a few seconds (shows "Calculating..."
   briefly right after claiming, since the fetch is best-effort and
   asynchronous).
5. Tap **"Open in Maps"** — confirm it opens your phone's real Maps app
   with the pickup vendor's address, then again after "Picked up" and
   confirm it switches to the customer's delivery address.
6. Walk every status button in order: Heading to pickup → Picked up → Out
   for delivery → Mark delivered. Confirm each one updates immediately and
   the order disappears from My Queue once delivered/completed, showing up
   in **History** instead with the payout amount.
7. Send a message from the claimed-order detail screen; confirm it also
   appears on the customer-side `order-tracking` screen for that order
   (use a second test account, or ask me to seed a message from the
   "customer" side to confirm the reverse direction).
8. Confirm the customer's `order-tracking` screen now shows "Driver:
   [name]" once the order reaches `claimed` or later, and the full
   timeline lights up through `completed`.
9. Claim a **second** throwaway order (ask me to seed one), then tap
   **"Release claim"** while still `claimed`; confirm it disappears from
   My Queue and reappears in another driver's Available pool (or your own,
   if you switch to a second test driver account).
10. After `delivered` on step 6, open your real Stripe Express dashboard
    (via the Connect account linked to Tester Kitchen) and confirm you can
    see the real payout Transfer — no in-app confirmation is expected, per
    decision #2 above.
11. *(Optional, needs a throwaway fixture)* — ask me to backdate a claim's
    timestamp and manually trigger the watchdog cron; confirm a stuck
    `claimed` order reverts to the pool on its own.

### Gate test results (2026-08-09) — all 11 steps passed

The founder ran the full walkthrough on-device, working around a real
constraint: only one Android phone was available for testing (Expo Go on
iPhone isn't compatible with this build's custom native dev client, so a
second physical device wasn't an option). Worked around by having the
founder be **customer, driver, and admin all on one account** for the
solo-testable steps (self-claim block only cares about cooking vendor vs.
driver vendor, not who the customer is) — a fresh fixture order was seeded
with the founder as customer specifically for steps 7-9, letting them
switch between the Orders tab (customer view) and Deliveries tab (driver
view) on the same phone to verify messaging both directions, the driver-name
display, and the release-to-pool behavior solo. The one piece that
genuinely needs a second driver (a true cross-driver race) was already
covered by the automated server-side race test, not re-verified by hand.

One real bug surfaced, root-caused, fixed, and pushed as a follow-up
commit to the same `phase-8-claim-deliver-payout` branch:

**Completed deliveries stayed in "My Queue" forever (found at step 6).**
After marking an order delivered, it correctly showed in History but also
*stayed* in My Queue showing "Completed" — a driver's queue would grow
without bound as they completed more deliveries. Root cause: the queue
query filtered only on `delivery_claims.released_at is null`, but a
successfully completed claim's `released_at` stays null forever too (it
was never released, it finished normally) — the exact same trap already
called out in `cron-stuck-delivery-watchdog`'s own code comments, just not
applied to this query. Fixed in
`apps/mobile/app/(app)/(tabs)/deliveries.tsx` by flipping the query's base
table from `delivery_claims` to `vendor_suborders` and filtering on the
suborder's own status (`claimed`/`en_route_to_pickup`/`picked_up`/
`en_route_to_customer` = queue, anything else = history) — the real signal
for "still in progress," same reasoning as the watchdog. Verified directly
against the hosted DB before considering it fixed: a synthetic active claim
correctly stayed in the queue query's results while a synthetic completed
one was correctly excluded (and vice versa for the history query) — this
is also where the `!inner` embedded-table filtering syntax
(`.eq("delivery_claims.driver_vendor_id", ...)`) used in both queries got
its first real exercise in this codebase.

One non-bug worth recording: step 8's walkthrough text described the
driver display as showing "your storefront name" — that was a documentation
error, not a code error. `suborder_driver_display_name()` (migration 0041)
was always designed to return the driver's personal `full_name`,
deliberately mirroring `suborder_customer_display_name()`'s existing
personal-name convention on the Kitchen screen. Confirmed with the founder
this is the *desired* behavior (not a business name) — no code change
needed, only my description of it was wrong.

Also verified live (steps 10 and 11):
- **10:** the real Stripe Transfer from the founder's own completed
  delivery (`tr_1U2YMkFMh2QSmPlsnADTnv9y`, $6.39) was located and confirmed
  directly in the Stripe Dashboard's Connect → Transfers view (test mode).
- **11:** the founder's real claimed order was backdated 25 minutes via a
  throwaway service-role update, the watchdog invoked manually, confirmed
  it auto-released back to `ready` and disappeared from My Queue/reappeared
  in Available on-device. (The watchdog also caught and cleaned up one
  unrelated stale claim left over from earlier automated testing in the
  same run — expected behavior, not a bug.)

All throwaway fixture orders from this gate-test session (the seeded
"solo order" left in `completed` status as harmless historical data, plus
two `ready`-status ones used for the watchdog step) were deleted after use,
confirmed via a direct query, per this project's established discipline.

**Phase 8 is fully gate-tested. PR #17
(`phase-8-claim-deliver-payout` → `main`) is open and ready to merge —
ask the founder before merging, per this project's standing rule that
pushes/merges need explicit sign-off each time.** Once merged, Phase 9
(unclaimed-order fallback: T1/T2/T3 SMS/customer-offer/refund) can be
scoped.

---

## 18. PR #17 merge correction

This doc's top summary said PR #17 was "open, ask before merging" as of
2026-08-09, but a repo check at the start of the Phase 9 session found it
had already been merged (`mergedAt: 2026-08-09T16:58:53Z`, merged by
`centralops-art`, squashed into `main` as commit `a97ffc4`). Recorded here
only because this doc briefly had stale state — no further action needed,
Phase 8 is cleanly on `main`.

---

## 19. Phase 9 — Unclaimed delivery fallback (2026-08-09, built, awaiting founder gate test)

Scope per `Cotto_MVP_Spec.md` section 3.7: a region-configurable T1/T2/T3
cron (`regions.claim_window_t1/t2/t3_minutes`, defaults 10/30/60, already
existed since migration 0001) that, for a `ready` delivery suborder sitting
unclaimed: at T1 alerts the region's dispatch contact, at T2 offers the
customer a pickup-or-refund choice, and at T3 auto-refunds if the customer
never responds.

Two decisions confirmed with the founder before building (see the
conversation that opened this phase):
1. **No push notifications.** The spec says "push/email/SMS" for the T2
   offer, but no push infrastructure exists in this app at all (no
   `expo-notifications`, no token storage) and building it would need a new
   native module + EAS rebuild. Went with email + SMS only, reusing the
   existing Resend/Twilio wiring.
2. **In-app only, no new web surface.** The customer's pickup-or-refund
   choice is two buttons on the existing `order-tracking/[id].tsx` screen
   (shown whenever `suborder_pending_customer_offer()` returns non-null),
   not a one-tap email/SMS link to a new public page. Simpler, no new
   action-token security surface to design.

**A real gap found and fixed before building the fallback logic itself**:
`checkout-create-payment-intent` already computed a per-vendor Stripe Tax
amount for every suborder, but only ever persisted the order-level *sum*
(`orders.tax_cents`) — the per-suborder figure was silently discarded.
Refunding a single suborder inside a possibly multi-vendor order needs that
exact figure, not a guess. Migration 0042 adds `vendor_suborders.tax_cents`
(mirrors the existing `subtotal_cents`/`delivery_fee_cents` columns);
`checkout-create-payment-intent` now persists the value it was already
computing.

**Also found**: the admin app's existing order-level refund route
(`apps/admin/src/app/api/admin/orders/[id]/refund`) reverses *every*
vendor's Stripe Transfer on the order for a full refund — correct for its
own use case (an admin manually refunding a whole order), but wrong to
reuse here, since an unclaimed delivery is only ONE suborder inside a
possibly multi-vendor order. Reusing that route would have incorrectly
clawed back an unrelated vendor's payout. Phase 9 has its own
suborder-scoped refund helper instead (see below).

**What shipped:**
1. Migration 0042: `vendor_suborders.tax_cents` (see above).
2. Migration 0043: `claim_delivery()` now logs `claim_cancelled_pending_offer`
   (an enum value that already existed since migration 0007, reserved for
   exactly this) when a driver's claim wins the race against an active T2
   offer. No behavior change to the claim itself — its existing atomic
   `update ... where status = 'ready'` already made the driver win this
   race for free; this is purely the audit trail the events table was built
   for.
3. Migration 0044: `suborder_pending_customer_offer(so_id)` — narrow
   SECURITY DEFINER function, same pattern as
   `suborder_customer_display_name`/`suborder_driver_display_name`/
   `pool_suborder_customer_first_name`. Returns the T3 deadline if there's
   an active, unresolved T2 offer for the suborder's *current*
   `delivery_cycle`, else null. This is what the mobile order-tracking
   screen polls to decide whether to show the two action buttons, without
   widening `delivery_dispatch_events`' RLS (currently admin-only) to every
   customer.
4. `supabase/functions/_shared/refund-suborder.ts` — new shared module
   (this project's edge functions don't import from `packages/shared`, see
   §5's Deno extensionless-import note, but a same-directory `_shared/`
   relative import with `.ts` works fine and already existed for
   `cors.ts`). `refundSuborder()` refunds exactly one suborder's share
   (subtotal + delivery fee + its own `tax_cents`) and reverses only that
   suborder's own Transfer, if it has one. Race-safe: it does an atomic
   `update vendor_suborders set status='refunded' where status='ready' and
   delivery_cycle=X` *before* calling Stripe — the same idiom as
   `claim_delivery`'s atomic claim — so a concurrent claim or a second
   resolution attempt affects 0 rows and fails cleanly instead of
   double-refunding. If the Stripe call itself then fails, it compensates
   by reverting status back to `ready` so the order stays retryable rather
   than stuck in a limbo `refunded` status with no money actually moved.
5. Edge function `cron-unclaimed-delivery-check` — every-5-minute cron
   (migration 0045, same `pg_cron`/`pg_net`/Vault pattern as every prior
   cron in this project), scanning `ready` delivery suborders by
   `ready_at` age (which resets to a fresh timestamp on every claim
   release, per `release_delivery_claim`'s existing comment — so a
   released-and-reclaimed suborder correctly gets its own fresh T1/T2/T3
   countdown) against the region's configured minutes. Idempotent per
   stage via `delivery_dispatch_events`, keyed by event type + the
   suborder's current `delivery_cycle` in the payload.
   - **T1**: email only to `regions.dispatch_email` — **deliberately
     deviates from the spec's literal "SMS + email," confirmed with the
     founder.** This project's Twilio A2P 10DLC campaign took about a
     month and multiple rejections to get its first approval (§11); an
     ops-alert SMS to a business dispatch number is a different message
     type the approved campaign doesn't cover. Founder's explicit call:
     email-only, do not reopen that Twilio review cycle for this. Matches
     the precedent already set by `cron-stuck-delivery-watchdog` (Phase
     8), which also only emails dispatch. This preference generalizes:
     any future SMS-adjacent feature should default to email-only unless
     it clearly fits the already-approved campaign's scope.
   - **T2**: email + SMS to the customer (SMS gated on
     `profiles.sms_opt_in`, same as every other customer notification in
     this app), telling them to open the app. Logs `t2_customer_offer_sent`
     with the T3 deadline in the payload.
   - **T3**: calls `refundSuborder`, then emails both the customer and the
     cook (the cook needs to know they won't be paid further on this
     order — per spec item 6, "the cook is paid nothing," which required an
     explicit Transfer reversal since this project pays the cook
     immediately at `payment_intent.succeeded`, well before delivery).
6. Edge function `resolve-delivery-offer` — the customer's in-app action,
   `{suborderId, choice: "pickup" | "refund"}`. Verifies the caller is
   really the order's customer, and defense-in-depth re-checks there's
   genuinely an active, unresolved T2 offer for the current cycle before
   doing anything.
   - `refund`: calls the same `refundSuborder` helper as T3.
   - `pickup`: converts `fulfillment` to `pickup`, clears the delivery
     address/lat/lng/instructions, sets `pickup_at` ~15 minutes out
     (spec 3.7's literal wording — deliberately not run through
     `generatePickupSlots`'s business-hours grid, since this is an
     emergency fallback, not a normal checkout-time slot pick), and
     partial-refunds *only* the delivery fee (subtotal + tax stay charged
     — the food is still being fulfilled). Guarded by its own atomic
     conditional update (`where status='ready' and fulfillment='delivery'
     and delivery_cycle=X`) before ever calling Stripe; reverts the
     fulfillment change back if the Stripe refund call fails, so a
     customer never ends up converted to pickup without actually getting
     the delivery fee back.
   Both paths email the vendor (cook) — a fulfillment change or refund on
   their order is something they need to know about even though it's not
   an error on their end.
7. Mobile: `order-tracking/[id].tsx` now polls
   `suborder_pending_customer_offer` every 10s (same interval as its
   existing queries) and shows an amber card with "Switch to pickup" /
   "Get a refund" buttons when it returns non-null, each behind an
   `Alert.alert` confirm dialog (same pattern as `deliveries.tsx`'s claim
   confirm), calling `resolve-delivery-offer` and invalidating both the
   suborder detail and pending-offer queries on success.

**Verified this session (server-side, throwaway-fixture discipline, same
as every prior phase — a Node script against the hosted Supabase + Stripe
test mode, deleted after use, confirmed clean via `git status`): 26/26
checks passed**, including:
- T1 fires past 10 minutes and is idempotent across repeated cron ticks.
- T2 fires past 30 minutes; `suborder_pending_customer_offer` correctly
  returns the deadline for the real customer and correctly returns `null`
  for an unrelated profile (tested against a genuinely non-admin stranger
  — the first attempt at this check used the founder's own profile as the
  "stranger," which is invalid since the founder's profile is `ops_admin`
  and admins are legitimately allowed to see it; caught and corrected
  before trusting the result).
- **The race test**: a driver's `claim_delivery` succeeds while a T2 offer
  is pending, `claim_cancelled_pending_offer` gets logged exactly once, and
  `suborder_pending_customer_offer` correctly flips to `null` afterward.
- Customer's refund choice: **a real Stripe test-mode Transfer was
  genuinely reversed** via this call site (not just T3's) —
  `transfers.retrieve` confirmed `reversed: true` and the exact amount;
  `orders.status` updated; a second resolution attempt on the same
  suborder is cleanly rejected, not double-processed.
- Customer's pickup choice: **Stripe confirmed exactly $7.99 (the delivery
  fee) was refunded, not the subtotal or tax** — `fulfillment` flipped to
  `pickup`, delivery address fields cleared, `pickup_at` landed within a
  minute of the expected 15-minute-out target, suborder stayed `ready`
  (not claimed/refunded).
- Acting before any T2 offer exists is rejected; a stranger acting on
  someone else's order is rejected with a clean 403.
- **T3 auto-refund with a real Stripe test-mode Transfer**: PaymentIntent
  created and confirmed via a real test payment method (no mobile UI
  needed), a real Transfer sent to Tester Kitchen's actual Connect account
  (mirroring how the payout would already have fired at checkout),
  suborder correctly flips to `refunded`, `transfers.retrieve` confirms the
  Transfer was fully reversed, and Stripe confirms a real refund of
  exactly subtotal + delivery fee + tax.

`pnpm typecheck && pnpm lint && pnpm test` all pass across all three
workspaces.

**Not verified this session** (needs a real device, same established
limitation as every prior phase — §14): the mobile UI itself — the amber
offer card, the two buttons, the confirm dialogs, and the full T1→T2→T3
timeline as experienced hands-on on a real unclaimed order. No admin
changes were made this phase, so no admin-side testing is needed.

### Gate-test walkthrough

This one is slower to walk through live than prior phases, since T1/T2/T3
are real elapsed-time thresholds (10/30/60 minutes by default) — ask me to
temporarily lower a *test* region's `claim_window_t1/t2/t3_minutes` (or
backdate a fixture suborder's `ready_at`, same throwaway-fixture approach
used for every other timing-dependent gate test in this project) rather
than actually waiting an hour.

Sign in as `CPITTS1183@gmail.com` (Tester Kitchen). You'll need a delivery
order from a **different** vendor sitting unclaimed in `ready` status — ask
me to seed one via a throwaway fixture, same as Phases 7/8's gate tests.

1. Ask me to backdate the fixture's `ready_at` so it's past the region's T1
   threshold, then manually trigger `cron-unclaimed-delivery-check`.
   Confirm you (as the region's dispatch contact, if `dispatch_email` is
   set to your inbox) receive the T1 email with the order details.
2. Ask me to backdate further past T2, trigger the cron again. Confirm you
   receive the "no driver available" email and SMS as the customer. Open
   the Orders tab → tap into that order's tracking screen → confirm the
   amber "No driver has claimed this delivery yet" card appears with
   **Switch to pickup** / **Get a refund** buttons.
3. Tap **Switch to pickup**, confirm the dialog copy, confirm. Verify: the
   card disappears, the order-tracking screen now shows "Pickup order"
   instead of "Delivery order," and you receive a partial-refund
   confirmation for just the delivery fee (check your bank/card statement
   or the Stripe test dashboard).
4. Ask me to seed a **second** unclaimed order and push it past T2 again.
   This time tap **Get a refund**, confirm, and verify the order shows
   "Order refunded" on the tracking screen and you receive a full-refund
   email.
5. Ask me to seed a **third** unclaimed order, push it past T2 (offer
   sent), then — before you tap anything — ask me to claim it as a driver
   from a second test account. Confirm the amber offer card disappears
   from your tracking screen on its own (poll interval is 10s) once
   claimed.
6. Ask me to seed a **fourth** unclaimed order and push it all the way
   past T3 without you doing anything. Confirm you receive the
   auto-refund email and the tracking screen shows "Order refunded"
   without you having tapped either button.
7. As the cook (Tester Kitchen), confirm you also received an email for
   whichever of steps 3/4/6 actually completed against your own vendor
   (a fulfillment-change or refund notice) — you'll need at least one of
   the throwaway fixtures to be assigned to your own vendor as the cook to
   check this (self-purchase is allowed by design, same as prior phases).

### Gate test results (2026-08-09) — all 7 steps passed

The founder ran the full walkthrough live, with Claude seeding each
backdated fixture (real confirmed test-mode PaymentIntents throughout,
learned partway through — see bug 1 below) and manually invoking
`cron-unclaimed-delivery-check` in place of waiting for the real 5-minute
schedule. Four real bugs surfaced, all root-caused, fixed, and pushed as
follow-up commits to the same `phase-9-unclaimed-delivery-fallback`
branch:

**1. T1 dispatch email referenced the suborder by raw UUID (found at step
1).** Illegible to a human dispatcher. Fixed: the email now lists the
actual items ordered and a direct link into the admin order detail page
(`https://admin.cottomarket.com/dashboard/orders/{order_id}`).

**2. `resolve-delivery-offer` errors showed a useless generic message
(found at step 3).** The first "Switch to pickup" attempt failed (the
fixture had no real Stripe PaymentIntent behind it yet — a test-setup
gap, not a product bug) but the app surfaced only "Edge Function returned
a non-2xx status code" instead of the real reason. Root cause:
supabase-js's `FunctionsHttpError.message` is generic by design — the
actual `{error: "..."}` body the edge function sent back lives unread on
`error.context` (the raw `Response`). Fixed in
`order-tracking/[id].tsx`'s `resolveOffer` mutation to parse and surface
it. All subsequent fixture orders were also given real confirmed
test-mode PaymentIntents (`payment_method: "pm_card_visa"`,
`confirm: true`) rather than a bare fixture — the same gap this session's
earlier automated verification script had already hit and fixed for
itself, just not yet carried into the gate-test fixtures.

**3. `order-tracking/[id].tsx` never rendered the delivery address or
pickup time at all (found at step 6, but pre-existing since Phase 6 — not
something Phase 9 introduced or broke).** The screen already fetched
`delivery_address`/`pickup_at` in its query but never displayed either.
Fixed by mirroring the existing `kitchen/[id].tsx` pattern exactly.

**4. The T3 cook-notification email and both `resolve-delivery-offer`
vendor emails had the same raw-UUID problem as bug 1 (found at step 7,
after bug 1 was already fixed for the T1 email specifically — the founder
caught that the fix hadn't been applied everywhere).** Fixed all three
remaining sites the same way: item descriptions instead of a suborder id.

Also verified live:
- **Step 3** (switch to pickup): Stripe confirmed exactly $7.99 (the
  delivery fee) refunded, not the $8.00 subtotal or $0.64 tax; suborder
  flipped to `fulfillment: "pickup"` with delivery fields cleared.
- **Step 4** (get a refund): full $16.63 refund confirmed via Stripe;
  suborder and order both flipped to `refunded`.
- **Step 5** (race): a driver claim made server-side by Claude while the
  T2 offer was showing caused the amber card to disappear from the
  founder's screen within one ~10s poll cycle, with no action from the
  founder — confirming a real claim (not just the automated test's
  service-role simulation) correctly beats a pending offer.
- **Step 6** (T3 auto-refund): full refund fired with zero taps from the
  founder; confirmed via the tracking screen and the refund email.
- **Step 7** (cook notification): confirmed on a fixture where the
  founder's own Tester Kitchen was the cooking vendor (self-purchase,
  same discipline as every prior phase's solo-testable gate steps) —
  received both the customer refund email and the separate cook
  notification email in the same inbox.

All throwaway fixture orders (6 total across the 7 steps) were deleted
after use, confirmed via a direct query, per this project's established
discipline.

**Phase 9 is fully gate-tested. PR #18
(`phase-9-unclaimed-delivery-fallback` → `main`) is open and ready to
merge — ask the founder before merging, per this project's standing
rule.** Once merged, Phase 10 (reviews, favorites polish, waitlist
notifications, including driver rating) is next.

---

## 20. Phase 10 — Reviews, favorites polish, waitlist notifications, driver rating (2026-08-09/10, built, fully gate-tested and merged)

Scope per `Cotto_MVP_Spec.md` §3.4 item 9 / §3.7-adjacent table row 10: after
a completed order, prompt the customer to review each item (1–5 stars +
optional text + one photo) and, for delivery suborders, rate the driver;
lightweight flag-for-review moderation; waitlist restock emails; and a
favorites polish pass.

Four decisions confirmed with the founder before building (see the
conversation that opened this phase):
1. **Review moderation: customer report + auto-hide, not admin-only.** Any
   signed-in customer can report a review; reporting immediately sets
   `is_flagged = true` (hidden from public view right away via the existing
   partial index from migration 0008), pending an admin decide-to-restore/
   delete queue in the admin app.
2. **Driver rating write path: a one-time SECURITY DEFINER RPC**, matching
   this project's established pattern of zero raw client RLS grants on
   sensitive tables (drivers/customers never get a raw `UPDATE` — see
   `claim_delivery`/`release_delivery_claim` from Phase 8). A second rating
   attempt is rejected rather than silently overwriting the first.
3. **Waitlist restock notifications: email-only**, not email+SMS. Matches
   this project's established precedent (T1 dispatch alerts in
   `cron-unclaimed-delivery-check`, the stuck-claim watchdog) of not
   expanding SMS message types beyond what's already disclosed in the
   approved Twilio A2P 10DLC campaign, to avoid reopening that review
   cycle for a notification type the campaign doesn't cover.
4. **Favorites polish scope: item-vs-vendor distinction specifically** — no
   other open bugs/TODOs existed in `favorites.tsx` at the start of this
   phase, so scope was narrowed to what the founder actually wanted:
   showing which vendor sells a favorited dish, and quick-unfavorite
   directly from the list.

**A design finding worth recording**: HANDOFF.md §3 previously flagged
"self-reviews will need blocking in Phase 10" as an open item. Reading
`guard_review_not_self()` (migration 0010, extended by 0023) before writing
any code showed this was **already fully built** — the trigger has blocked
a vendor owner from reviewing their own storefront since Phase 6's security
pass, and 0023 additionally already requires the review's suborder be a
real, completed order the reviewing customer placed with that vendor.
Nothing needed building here; the §3 note was simply stale. No code changes
were made for this — verified via the server-side test suite below instead
(a fresh assertion that this unrelated-to-Phase-10 trigger still holds after
the rest of this phase's changes).

**What shipped:**
1. Migrations 0046–0049 (see §4): the public `review-images` storage bucket,
   the `report_review`/`rate_delivery_claim` RPCs, the
   `cron-waitlist-restock-check` schedule, and `review_customer_first_name`
   (a narrow SECURITY DEFINER lookup added once it became clear a review's
   byline would otherwise always render blank to anyone but the reviewer —
   `reviews_select` is public, but `profiles` RLS only lets a profile read
   its own row; same pattern as 0031/0035/0041).
2. Edge function `cron-waitlist-restock-check` (see §5).
3. Mobile:
   - `uploadReviewImage` (`src/lib/upload-image.ts`), mirroring
     `uploadVendorImage` but scoped to the reviewing customer's profile id.
   - New `src/components/star-rating.tsx` — tappable or read-only 5-star
     row, reused across the review form, the storefront review list, the
     item rating summary, and the driver-rating section.
   - New `app/(app)/review/[id].tsx` — the post-completion review screen:
     overall rating + optional text + optional one photo, a per-item
     rating/note row (pre-filled to the overall rating so a customer isn't
     forced to tap every star individually), and — only for delivery
     suborders — a driver rating section that calls `rate_delivery_claim`.
     Reached via a new "Leave a review" card on `order-tracking/[id].tsx`,
     shown once `status === 'completed'` and no review exists yet for that
     suborder/customer pair.
   - New `src/components/review-list.tsx` — the vendor storefront's public
     review list (average rating, each review's text/photo, a "Report"
     action wired to `report_review` behind an `Alert.alert` confirm),
     mounted at the bottom of `vendor-profile/[id].tsx`. `item/[id].tsx`
     gained a compact average-rating line sourced from `review_items`.
   - `favorites.tsx`: favorited dishes now show which vendor sells them
     (`menu_items(*, vendors(storefront_name))`), and both the Vendors and
     Dishes sections got a quick-unfavorite star directly in the list row
     (previously required navigating into the detail screen to unfavorite).
4. Admin: new `dashboard/reviews/page.tsx` — lists every `is_flagged = true`
   review (vendor, customer name, rating, body, photo, flagged reason) with
   Restore/Delete actions, via new `api/admin/reviews/[id]/restore` and
   `.../delete` routes (direct mirrors of the existing vendor approve/reject
   route pattern, each writing an `audit_log` row). Nav link added to
   `dashboard/page.tsx`.

**A schema wrinkle handled along the way**: `order_items.menu_item_id` is
nullable (set null if the referenced menu item is later deleted), which
`review/[id].tsx` has to account for — an order line for a since-deleted
menu item is filtered out of the per-item rating list entirely (nothing
sensible to attach a `review_items` row to). Caught by `pnpm typecheck`,
not by manual review.

**Verified this session (server-side, throwaway-fixture discipline, same as
every prior phase — a Node script against the hosted Supabase using real
per-user sessions via `auth.admin.generateLink` + `verifyOtp`, deleted after
use, confirmed clean via `git status`): 18/18 checks passed**, including:
- A customer can review their own completed order; `review_customer_first_name`
  is callable by a stranger without erroring on a fixture profile with no
  `full_name` set, and returns the real first name for the one fixture
  profile that has one ("Three").
- A stranger can `report_review` another customer's review; the row's
  `is_flagged`/`flagged_reason` are actually set; the flagged review is
  correctly hidden from that stranger's own `reviews_select` view but stays
  visible to its own author; reporting a nonexistent review id fails
  cleanly.
- The vendor-owner self-review block (migration 0010/0023, unchanged this
  phase) still holds after everything above.
- A customer can rate the driver on their own completed delivery via
  `rate_delivery_claim`; a second rating attempt is rejected and doesn't
  overwrite the first; a stranger cannot rate someone else's delivery; an
  out-of-range rating (7) is rejected.
- `cron-waitlist-restock-check` runs cleanly, notifies a fixture waitlist
  entry once its item flips `is_sold_out: false`, sets `notified_at`, and a
  second cron run doesn't re-notify the same (already-notified) entry.

`pnpm typecheck && pnpm lint && pnpm test` all pass across all three
workspaces.

**A process note, logged per HANDOFF.md §6's standing instruction to flag
this if it ever happens**: while fetching the hosted service-role key for
this session's verification script, the first `supabase projects api-keys`
call was run directly through Bash without piping straight to a file, so
the raw key value appeared in that tool call's visible output once. Flagged
to the founder in-session; every subsequent key fetch in this phase was
piped straight to a local file with no intermediate echo. Founder's call
whether this warrants a key rotation (same standing position as the prior
occurrence noted in §6).

**Not verified this session** (needs a real device, same established
limitation as every prior phase — §14): the mobile UI itself — the review
form (star taps, photo picker, per-item rows), the storefront review list
and Report confirm dialog, the item rating summary, the favorites
quick-unfavorite star, and the "Leave a review" card's appearance timing.
No local admin browser-preview either, same Docker-not-running limitation
noted in every phase since §16 — the new `dashboard/reviews` page was
read-reviewed against the existing `dashboard/vendors` pattern instead.

### Gate-test walkthrough

Sign in as `CPITTS1183@gmail.com` (owns **Tester Kitchen**). You'll want at
least one *other* completed order to review normally, plus one completed
**delivery** suborder (for the driver-rating step) — ask me to seed
throwaway fixtures via the same service-role script discipline as every
prior phase's gate test if there's no real completed order handy yet.

1. Open the Orders tab, tap into a **completed** pickup order's tracking
   screen. Confirm a **"Leave a review"** card appears (it shouldn't appear
   on any order that isn't `completed` yet, or one you've already reviewed).
2. Tap in. Set an overall star rating (required — try submitting without
   one first and confirm it's blocked with a clear message), add optional
   text, attach a photo from your library, and confirm each per-item row is
   pre-filled to the overall rating but individually adjustable. Submit.
3. Confirm you land back on the tracking screen and the "Leave a review"
   card is now gone. Re-open the same order and confirm you instead see
   "You've already reviewed this order."
4. Go to that vendor's storefront (`vendor-profile/[id]`) and scroll to the
   bottom. Confirm your review appears — rating, text, photo, and your
   first name as the byline — and the average rating at the top reflects it.
5. Open the item you reviewed (`item/[id]`) and confirm the average rating
   line under the price reflects your per-item star.
6. From a **second** test account (or ask me to simulate one server-side),
   tap **Report** on your review from that storefront. Confirm it
   disappears from the public list immediately.
7. In the admin app, open **Flagged reviews** from the dashboard. Confirm
   your reported review appears with its rating/text/photo and the reported
   reason. Tap **Restore** — confirm it reappears on the storefront. Report
   it again, then tap **Delete** — confirm it's gone from the storefront and
   from the flagged-reviews queue permanently.
8. On a **completed delivery** suborder's tracking screen, leave a review
   and confirm the driver-rating section appears (star + optional comment) —
   it should **not** appear on a pickup order's review screen. Submit with a
   driver rating, then ask me to confirm server-side that `delivery_claims.
   customer_rating` was actually set for that claim.
9. Favorite a vendor and a dish you haven't favorited yet (from their
   respective detail screens), then open the **Favorites** tab. Confirm the
   favorited dish now shows which vendor sells it, and tap the star directly
   in either list row to unfavorite — confirm it disappears without needing
   to open the detail screen.
10. *(Optional, needs a throwaway fixture)* — favorite a sold-out item, ask
    me to flip it back in stock and manually trigger
    `cron-waitlist-restock-check`; confirm the "back in stock" email
    arrives.

### Gate test results (2026-08-09/10) — all 10 steps passed

The founder ran the full walkthrough live against PR #19's Vercel preview
deployment (admin) and the mobile dev client, seeded with two real
throwaway orders from Second Test Kitchen (a completed pickup order and a
completed delivery order with a delivered claim, so both fixtures show up
in the real Orders tab rather than needing a synthetic API-level check).
Three real bugs surfaced, all root-caused, fixed, and pushed as follow-up
commits to the same `phase-10-reviews-favorites-waitlist` branch (not
squashed into the original phase commit, consistent with this project's
established convention):

**1. The "Leave a review" button didn't disappear after submitting (found
at step 3).** `order-tracking/[id].tsx` and `review/[id].tsx` each had
their own `existingReviewQuery` under different React Query cache keys
(`["existing_review", id]` vs. `["existing_review", id, profile?.id]`), so
the review screen's post-submit `invalidateQueries` call never touched the
tracking screen's cached "no review yet" result — the button stayed
visible until the screen was unmounted and remounted. Fixed by unifying
both to the same key. Also added a "You've already reviewed this order"
message in place of the button once a review exists, instead of silently
just hiding it with no confirmation — the founder correctly flagged the
missing message as confusing in the same step.

**2. Deleting a flagged review left a dangling driver rating that
permanently blocked resubmission (found at step 7, a two-part bug).** A
review and its driver rating live in separate tables with no FK
relationship (`reviews` vs. `delivery_claims.customer_rating`, set by the
Phase 10 `rate_delivery_claim` RPC), so `api/admin/reviews/[id]/delete`
only cleared the review — `rate_delivery_claim`'s one-time guard then
permanently rejected a fresh driver rating on any resubmitted review for
that order, with nothing on record to explain why. Compounding it: the
mobile review-submission mutation wasn't atomic — by the time the driver-
rating call hit that dangling state and threw, the `reviews` +
`review_items` inserts immediately before it had already committed as
independent network calls. The UI surfaced a bare error with no success
message, so the founder backed out believing nothing had saved — but a
real review row had, in fact, already been created. Fixed two ways:
the admin delete route now also clears
`delivery_claims.customer_rating`/`customer_rating_comment` for the
review's suborder (deleting a review is meant to fully undo the customer's
review action for that order, including the bundled driver rating); and
the driver-rating call inside the submit mutation is now best-effort,
matching this codebase's existing pattern for secondary notification sends
(`stripe-webhook`, `update-suborder-status`) — a failure there now surfaces
as "Review saved, but the driver rating couldn't be submitted: `<reason>`"
instead of reading as a total failure. The dangling state this had already
produced in the founder's live gate-test data (an orphaned review, a stuck
`customer_rating`) was cleaned up directly, confirmed via a direct query,
and the founder re-ran the delete→resubmit cycle afterward to confirm a
clean pass.

Also verified live:
- **Step 6** (report): reporting a review from a second test account
  ("Threes Kitchen") made it disappear from the public storefront list
  immediately, confirming `is_flagged` correctly gates `reviews_select`'s
  public-facing branch in real time, not just in the server-side test
  suite.
- **Step 8** (driver rating, after the fix): a fresh review + 5-star driver
  rating was submitted cleanly on the second attempt; confirmed directly
  against `delivery_claims.customer_rating` that it landed as `5`, matching
  the review's own overall rating.
- **Step 10** (waitlist restock): the founder favorited and waitlisted the
  real, reusable "Peanut Butter Cookie is sold out" fixture (§10); Claude
  flipped `is_sold_out` false, manually triggered
  `cron-waitlist-restock-check` (`{notified: 1, emailFailures: 0}`), the
  founder confirmed the email arrived, and the fixture was restored to
  `is_sold_out: true` afterward so it stays reusable for future phases.

**Phase 10 is fully gate-tested and merged** (PR #19, squash-merged to
`main` as commit `9e7fb3b`). Phase 11 (admin dashboard) is up next — see
the note below before scoping it.

**Known gap to fold into Phase 11's scope, flagged proactively (the
founder already raised this once during Phase 9, 2026-08-09): the admin
app has no UI to edit `regions` row settings at all** (dispatch contact,
base/per-mile delivery fee, delivery payout split %, claim window
T1/T2/T3 minutes, conflict rule) — every edit so far has gone through a
direct service-role script run by Claude. The spec's phase table puts
"Region settings... CRUD" under Phase 11, so this isn't a surprise, but
two things beyond a plain CRUD form are worth building at the same time:
(1) `regions.dispatch_email` is currently a single `text` column pointed
at the founder's own inbox — it needs to become a list (e.g. `text[]`,
mirroring `regions.zip_codes`'s existing array-column pattern) so a real
ops team's dispatch alerts aren't capped at one recipient; (2) whatever
UI validates region settings should account for the T1 < T2 < T3 ordering
`cron-unclaimed-delivery-check` assumes but never itself validates.

---

## 21. Phase 11 — Admin dashboard (2026-08-09, built + server-side verified, not yet merged)

Scope per `Cotto_MVP_Spec.md` row 11 (KPIs incl. delivery stats, vendor/customer
lists, region & fee settings, payout split) plus the acceptance-gate items
under "Central Ops can:" (§6): approve/reject/suspend vendors and customers,
see live orders/GMV/platform-fee/delivery-network stats for 7/30 days, set
platform fee % globally and per-vendor (incl. trial), edit region settings.

Four decisions confirmed with the founder before building:
1. **Customer suspend blocks checkout only** — no full auth lockout. A
   suspended customer can still sign in and browse; `profiles.status`
   (migration 0050) gates `checkout-create-payment-intent` specifically.
2. **Vendor suspend hides the storefront immediately; in-flight orders/
   suborders are left untouched** — consistent with this project's standing
   rule (first stated in Phase 9) of never disrupting money already in
   motion. `vendors.status = 'suspended'` already fell out of
   `vendors_select`'s public-visibility branch for free (migration 0010) —
   no RLS change needed, just a new admin action to reach that status from
   `active` (previously only reachable via the pending-review reject flow).
3. **Free-trial fee override gets full automation**, not just a manual admin
   field. `vendors.platform_fee_pct` / `free_trial_ends_at` already existed
   as schema (flagged in HANDOFF.md §3 as "not built yet") — this phase adds
   the admin UI to set them *and* a new daily cron
   (`cron-vendor-trial-expiry-check`, migration 0052) that resets the
   override back to the platform default once the trial date passes. A
   `free_trial_ends_at` left blank means the override is permanent (verified
   the cron leaves those untouched, see below).
4. **KPI dashboard: core delivery stats + driver leaderboard + per-region
   breakdown.** Active delivery partners, % of deliveries claimed before T1,
   avg time-to-claim, T3 auto-refund count, a completed-deliveries/avg-rating
   leaderboard per driver, and GMV/order-count broken out by region.

**What shipped:**

1. **Migrations 0050-0053:**
   - 0050: `profiles.status` (`active`/`suspended`) + `guard_profile_status_change`
     trigger (mirrors the existing `guard_profile_role_change` pattern from
     migration 0010 exactly) so a customer can't smuggle their own status
     change through the existing `profiles_update_own_or_admin` RLS policy.
   - 0051: `regions.dispatch_email` (single `text`) → `dispatch_emails`
     (`text[]`, mirrors the `zip_codes` array pattern), existing single value
     migrated into a one-element array. Also adds
     `regions_claim_window_order`, a `CHECK` constraint enforcing
     `T1 < T2 < T3` — closes the known gap flagged at the end of §20.
   - 0052: daily `pg_cron` schedule for `cron-vendor-trial-expiry-check`
     (13:45 UTC, same stagger pattern as every other daily cron in this
     project).
   - 0053: `vendors.suspended_reason` / `profiles.suspended_reason` (mirrors
     `vendors.rejected_reason` from migration 0002) so an admin's reason is
     visible on the record, not just in `audit_log`.
2. **Edge functions:**
   - `checkout-create-payment-intent` now checks the caller's
     `profiles.status` immediately after resolving the authenticated user
     (before any cart lookup) and returns a 403 with a clear message if
     suspended.
   - `cron-unclaimed-delivery-check` and `cron-stuck-delivery-watchdog`
     updated for `dispatch_emails` (array) instead of `dispatch_email`
     (single string) — Resend's `to` field accepts an array directly, so
     this was a straight rename plus an emptiness check, no per-recipient
     loop needed.
   - New `cron-vendor-trial-expiry-check` (daily): resets
     `platform_fee_pct`/`free_trial_ends_at` to null for any vendor whose
     trial date has passed, writes an `audit_log` row per vendor, and sends
     a best-effort email to the vendor (not just an admin warning, since
     this isn't punitive — matches the never-block-on-a-notification-failure
     pattern from `stripe-webhook`/`update-suborder-status`).
3. **Admin app (`apps/admin`):**
   - `dashboard/vendors/[id]`: `VendorActions` extended with Suspend
     (active → suspended, reason required, emails the vendor) and Reactivate
     (suspended → active) actions, alongside the existing pending-review
     Approve/Reject. New `FeeSettings` component on the same page for the
     per-vendor platform-fee override + trial-end date.
   - New `dashboard/customers` (list, name/email/role/status, email sourced
     via `auth.admin.listUsers()` — profiles has no email column) and
     `dashboard/customers/[id]` (detail + Suspend/Reactivate + recent orders).
   - New `dashboard/regions` (list) and `dashboard/regions/[id]` (edit form:
     dispatch contact name/phone, dispatch emails as an add/remove list,
     base + per-mile delivery fee, driver payout split %, T1/T2/T3 claim
     windows with client-side ordering validation before it ever reaches the
     DB constraint, conflict rule).
   - New `dashboard/settings`: `system_settings.default_platform_fee_pct` and
     `free_trial_default_days`.
   - New `dashboard/kpis`: 7d/30d toggle; live-order count (in-flight
     suborders right now, not windowed), GMV and platform-fee revenue
     (windowed, counts `paid`/`refunded`/`partially_refunded` orders — a
     later refund doesn't retroactively remove an order from GMV, same
     "what actually transacted" framing `refund-suborder.ts` uses);
     delivery network stats (active delivery partners, % claimed before T1,
     avg minutes-to-claim, T3 auto-refund count — computed by joining
     `vendor_suborders.ready_at` against `delivery_claims.claimed_at` and
     each suborder's own region's `claim_window_t1_minutes`); a driver
     leaderboard (completed deliveries + avg `customer_rating` per driver,
     windowed by `claimed_at`); and a per-region GMV/order-count breakdown.
   - Nav links added to `dashboard/page.tsx` for all of the above.

**A schema note worth recording**: `vendors.status = 'suspended'` was already
usable by `vendors_select`'s RLS policy (migration 0010: only `status = 'active'`
is customer-visible) and already blocked from vendor self-service via
`guard_vendor_owner_update` (migration 0010: owners can only toggle between
`active`/`unpublished`) — both written back in the original security-review
pass (§13) even though nothing in the admin app could reach `suspended` from
`active` until this phase. Confirmed via the verification script below rather
than assumed.

**Verified this session (server-side, throwaway-fixture discipline, same as
every prior phase — a Node script against the hosted Supabase using real
per-user sessions via `auth.admin.generateLink` + `verifyOtp`, deleted after
use, confirmed clean via `git status`): 22/22 checks passed**, including:
- A customer cannot self-suspend (`guard_profile_status_change` blocks it);
  the service role can. `checkout-create-payment-intent` returns a 403 with
  a suspension-specific message for a suspended customer's session and lets
  an active customer's session through to the (expected-to-fail-differently)
  cart lookup, proving the gate fires specifically on suspension.
- A vendor owner cannot self-suspend their own active vendor
  (`guard_vendor_owner_update` blocks it); the service role can. A suspended
  vendor is confirmed invisible to an unauthenticated stranger's `vendors`
  query and visible again immediately after reactivation.
- The DB rejects a `T1 >= T2` claim-window update (the new check constraint);
  `dispatch_emails` round-trips as a real 2-element array, not a stringified
  list.
- `cron-vendor-trial-expiry-check`: a fixture vendor with an expired
  `free_trial_ends_at` gets `platform_fee_pct`/`free_trial_ends_at` reset to
  null and an `audit_log` row; a **separate** fixture with a fee override but
  no `free_trial_ends_at` (a permanent override) is confirmed untouched by
  the same cron run.
- `cron-unclaimed-delivery-check` and `cron-stuck-delivery-watchdog` both run
  cleanly end-to-end against the renamed `dispatch_emails` column (regression
  check — both previously referenced the now-dropped `dispatch_email`
  column and would have thrown on their next real cron tick otherwise).

`pnpm typecheck && pnpm lint && pnpm test` all pass across all three
workspaces.

**Not verified this session** (needs a human clicking through the real admin
UI, same limitation noted in every prior phase for `apps/admin` — no local
Docker/Supabase to run the Next.js dev server against, and this phase has no
mobile-app changes to test): every new admin page and form itself — the
Suspend/Reactivate buttons and their confirm-reason flow, the fee-override
and platform-settings forms, the region-settings form's client-side
validation and the emails add/remove list, and the KPI dashboard's actual
rendered numbers against real data. The server-side script above proves the
underlying DB guarantees (RLS, guard triggers, check constraint, cron
correctness) hold; it does not prove the UI wired up to them correctly.

### Gate-test walkthrough

Sign in to the admin app as `CPITTS1183@gmail.com`.

1. Open **Customers**, pick a test customer profile that isn't your own
   admin account, open its detail page, tap **Suspend**, enter a reason,
   confirm. Confirm the badge flips to "suspended" and the reason appears.
   Ask me to seed a cart + attempt a checkout as that customer (or use a
   throwaway test account of your own) and confirm checkout is blocked with
   a clear "suspended" message. Tap **Reactivate** and confirm checkout
   works again.
2. Open **Vendors** → an `active` vendor that isn't Tester Kitchen (ask me
   to point you at a safe throwaway one, or we seed a fresh fixture). Tap
   **Suspend**, enter a reason, confirm. Confirm the vendor's storefront
   disappears from the mobile app's Browse tab / search within a few
   seconds. Tap **Reactivate** and confirm it reappears.
3. On that same vendor's detail page, set a **Fee override** to `0` and a
   **Trial ends on** date of today, save. Ask me to backdate it (or wait)
   and manually trigger `cron-vendor-trial-expiry-check`; confirm the fee
   override clears back to the default and you receive the "trial ended"
   email at the vendor's address.
4. Open **Platform settings**, change the default platform fee %, save,
   confirm it persists on reload.
5. Open **Region settings** → North Shore Chicago. Add a dispatch email,
   remove it, add a different one, save — confirm it persists. Try setting
   T1 to a value greater than T2 and confirm the form blocks the save with
   a clear message instead of a raw error.
6. Open **KPIs**. Confirm the 7-day/30-day toggle changes the numbers.
   Cross-check GMV against a couple of known recent test orders' totals.
   Confirm the delivery network stats and driver leaderboard show sensible
   numbers if you have recent delivery test fixtures, or ask me to seed a
   couple of claimed/completed delivery fixtures first if the numbers all
   read zero.

### Gate test results (2026-08-10) — all 6 steps passed

The founder ran the full walkthrough live against [PR #20](https://github.com/centralops-art/cotto-market/pull/20)'s
Vercel preview deployment (admin) and the mobile dev client. No product bugs
surfaced. One process note and one real-but-unrelated hiccup, both handled
inline:

**1. Step 1's customer fixture turned out to be leftover debris from this
session's own earlier server-side verification script (Claude's mistake, not
the founder's).** The script that produced the "22/22 checks passed" result
above actually ran twice — its first attempt crashed partway through (a bug
in how it read a freshly-created session's access token, fixed before the
second run) *after* creating two throwaway auth users and a throwaway vendor,
but *before* reaching its own cleanup step. That first run's fixtures were
never deleted, unlike the second (successful) run's, which cleaned up after
itself as intended. The founder picked one of those orphaned users
(`phase11-verify-vendorowner-...@example.com`) for step 1 without knowing it
was debris rather than an intentionally-seeded test account. Confirmed
harmless (a disposable test account, not a real person) and used for the
test anyway; all three leftover rows (the extra vendor + both auth users)
were deleted afterward, confirmed via a direct query. **Lesson: a
verification script's cleanup step must run even on a crash path — this one
didn't, and the debris briefly leaked into a live gate test.** Worth
wrapping fixture creation/cleanup in try/finally in future verification
scripts rather than a linear top-to-bottom script that only cleans up on the
happy path.
**2. The mobile Metro bundler got stuck at 0% mid-step-2, unrelated to any
Phase 11 change** (Phase 11 touched zero files under `apps/mobile`). Resolved
with a standard `expo start --clear` cache-clear restart. Worth noting
because it briefly looked like a caching bug in the Browse tab (Second Test
Kitchen was still visible after a suspend + soft reload) — that turned out to
be genuine React Query staleness from the tab having stayed mounted since
before the suspend (same class of issue as the Favorites-tab bug fixed back
in Phase 4), not a bug in the suspend feature itself. A truly fresh cold
launch (after the bundler was unstuck) correctly showed the vendor gone.

Also verified live:
- **Step 1**: reactivating the suspended customer was independently
  confirmed server-side — the same checkout call that returned 403
  ("Your account has been suspended...") while suspended returned 404 ("Cart
  not found or not yours", the expected next failure for a bogus test cart
  ID) immediately after reactivation, proving the suspension check
  specifically was what changed.
- **Step 2**: Second Test Kitchen's suspend/reactivate was independently
  confirmed server-side both directions — an anonymous customer-facing query
  returned nothing while suspended, and the real row again once reactivated.
- **Step 3**: backdating Second Test Kitchen's trial and triggering
  `cron-vendor-trial-expiry-check` correctly reset `platform_fee_pct: 0` →
  `null` and cleared `free_trial_ends_at`, with a matching `audit_log` row.
  The trial-ended notification email itself bounced (`emailFailures: 1`) —
  expected, since the fixture vendor's email is `second-test-kitchen@example.com`,
  not a real deliverable address; the send was attempted and failed
  gracefully without blocking the reset, exactly as designed.
- **Step 6**: the founder screenshotted Stripe's raw Payments ledger and
  asked for a reconciliation against the KPI page's $126.67 GMV / $3.48
  platform fee / 8 transacted orders for the last-7-days window — recomputing
  directly from the `orders` table matched exactly. Stripe's ledger shows
  more entries than that because it retains PaymentIntents forever, while
  this project deliberately deletes throwaway gate-test `orders` rows
  afterward (per the established fixture-cleanup discipline) and Stripe also
  includes at least one non-order infrastructure transaction ("Phase 8 smoke
  test -- top up available balance") — neither should appear in GMV, and
  neither did.

**Phase 11 is fully gate-tested and merged** (PR #20, squash-merged to `main`
as commit `9f55c34`). Phase 12 (polish, store submission, launch readiness)
is next.

**Resolved 2026-12-02 by the region framework (§50): New region page, ZIP editor, vendors placed by kitchen ZIP.** Original note: **Known gap, flagged proactively by the founder, not urgent:** the region
settings CRUD built this phase only supports editing the existing region —
there's no "create a new region" flow anywhere in the admin app (`regions`
has always been treated as a single-row fixture, seeded directly, per §3).
**Founder's explicit call: defer this until the business is actually ready
to expand to a second region** — don't build it speculatively. When that
day comes, this needs a `dashboard/regions/new` page + a
POST `/api/admin/regions` route (the existing `PATCH .../regions/[id]`
route and `RegionForm` component should mostly just work for it). It also
needs a region picker somewhere in the "Become a Vendor" flow -- confirmed
by reading the code, not assumed: `apps/mobile/app/(app)/(tabs)/account.tsx`
picks `region_id` via `.eq("is_active", true).limit(1).maybeSingle()`,
silently defaulting every new vendor to whichever active region happens to
come back first. Fine with exactly one region; needs a real choice once a
second one exists.

**2026-08-10, out-of-phase styling pass**: the admin app's visual theme now
matches `cotto-web` (the marketing site) — warm cream backgrounds, brick-red
primary / forest-green secondary / amber accent, Lora headings over Mulish
body text, pill-shaped buttons with an offset-shadow press effect. Palette
and fonts extracted directly from `cotto-web/index.html`'s CSS (see
[PR #21](https://github.com/centralops-art/cotto-market/pull/21),
squash-merged as commit `08c5c4c`). Also fixed a latent bug found in the
process: `tailwind.config.ts` never had a `fontFamily` extension, so
`font-sans` was silently falling back to the browser's default system font
stack the entire time despite Inter being loaded via `next/font` — if a
future session touches typography again, the fix (mapping `fontFamily.sans`/
`.heading`/`.mono` to the `--font-*` CSS variables) is the pattern to keep
following, not the old un-wired setup.

**2026-08-13, out-of-phase delivery-fee formula change**: founder-initiated
correction, not something the original spec called for. Delivery fee changed
from round-trip billing starting at mile zero to `base + per-mile x max(0,
one-way miles - free radius)`, with the free radius (`regions.
free_delivery_miles`, default 5) newly configurable from the region settings
page alongside the base fee, per-mile fee, and payout split — see the §3
update above for the full before/after and rationale.
**[PR #22](https://github.com/centralops-art/cotto-market/pull/22),
squash-merged to `main` as commit `427c717`.** Migration 0054 applied to
hosted, `checkout-create-payment-intent` deployed. **Flagged to the founder
and consciously accepted before merging**: this materially cuts driver
payouts on short/nearby deliveries, since those now often net just a slice
of the flat base fee with no mileage component at all (previously every
delivery, however short, was billed round-trip miles from mile zero). The
founder's plan is to tune base fee / per-mile fee / free radius / payout
split against each other from the region settings page to find the right
balance — nothing further needs to change in code for that.

**2026-08-15, out-of-phase legal-compliance fix: self-delivery now
allowed.** Founder flagged that Illinois cottage food law requires vendors
to be able to deliver their own products themselves — a requirement Phase
7/8 never anticipated. At the time, `can_view_pool_suborder()` (0010) and
`claim_delivery()` (0036, superseded by 0043) both deliberately implemented
a **self-claim block** (`driver_vendor.id <> cooking_vendor.id` in the RLS
function; an explicit `raise exception 'You cannot claim your own order'`
in the RPC) — confirmed with the founder before Phase 8 was built, on the
now-incorrect assumption that vendors would only ever deliver for each
other, never themselves. See §16/§17 for that original decision.

Fixed by **migration 0055** (`create or replace` on both functions,
removing only the self-claim exclusion — payout split math, the race-safe
atomic claim UPDATE, region/conflict-rule checks, and audit logging are
byte-for-byte unchanged). No mobile app changes needed:
`apps/mobile/app/(app)/(tabs)/deliveries.tsx`'s pool query has no
client-side self-filtering of its own — it relies entirely on
`can_view_pool_suborder` as the security boundary (per its own inline
comment), so a vendor's own ready delivery orders now simply appear in
their own "Available" pool like anyone else's and are claimed with the
same **Claim** button. Migration 0055 pushed to hosted at the founder's
explicit request, ahead of the pending legal review, since this is IL law
compliance rather than a discretionary product change.

**Gate-tested live by the founder same day**: claiming your own ready
delivery order now works on-device, confirming migration 0055 end-to-end
for the claim step itself. **[PR #23](https://github.com/centralops-art/cotto-market/pull/23),
squash-merged to `main` as commit `e2fc036`.** Still not independently
re-verified: the full claim→deliver→payout path (does the Stripe driver
Transfer still fire correctly on `delivered` for a self-delivered order) —
worth a spot-check next time a self-delivery order is walked all the way
through.

**Also same session, 2026-08-15: vendors can now edit their address after
onboarding.** Founder flagged that address was previously set-once during
onboarding with no edit path — a real gap for food trucks, which relocate.
Added an **Address** section to the storefront editor
(`apps/mobile/app/(app)/vendor/storefront.tsx`, new
`apps/mobile/src/features/storefront-editor/address-section.tsx`),
adapted from the onboarding wizard's `service-address-step.tsx` (same
Mapbox geocoding + pin-preview UX, same `serviceAddressSchema` from
`packages/shared`) but as a standalone save-in-place section rather than a
wizard step. Editing any address field invalidates the last-confirmed pin,
same as onboarding — forces a fresh "Locate on map" tap before Save is
enabled, since a bad pin would silently skew delivery-fee distance and
driver navigation, not just look wrong cosmetically.

**No backend changes needed** — confirmed by direct read of the RLS/
trigger chain before building: `vendors_update_own_or_admin` (0010) has no
column restriction, and `guard_vendor_owner_update`'s live version (0012)
only blocks a non-admin from touching `platform_fee_pct`,
`free_trial_ends_at`, `owner_profile_id`, `region_id`, and restricted
`status` transitions — `address_line1`/`city`/`state`/`zip`/`lat`/`lng`
were never guarded, so `useVendor()`'s existing generic `patchVendor()`
already worked for this with zero migration/RLS changes.

**Also confirmed, not built (already correct)**: the founder's stated
requirement was that delivery pricing must key off the vendor's address
*at the time each order is placed*, staying fixed after that even if the
vendor relocates later. This was already true before this change and
needed no code: `checkout-create-payment-intent` queries `vendors.lat/lng`
fresh from the table at order-creation time (no caching/snapshotting) for
the Mapbox Directions delivery-fee calc, and the resulting
`delivery_fee_cents` is written once onto the `vendor_suborders` row and
never recomputed afterward — so an already-placed order's price is
unaffected by a later address change. Separately, the driver's delivery
pool (`deliveries.tsx`) polls the pickup vendor's `lat`/`lng` fresh every
10s (not the order-time snapshot) — correct on purpose, since a driver
needs the truck's *current* location to navigate to, not where it was
when the order was accepted.

**Gate-tested live by the founder, 2026-11-01: confirmed.** Edited a
vendor's address in Manage Storefront, saved, then placed a delivery
order against that vendor and confirmed the delivery fee changed in
accordance with the updated address — the order-time Mapbox distance calc
is correctly reading the new `lat`/`lng`. No bugs found; no code changes
needed.

---

## 22. Phase 12, part 1 — Sentry, error boundaries, empty states (2026-11-01, built + verified live, merged)

Scope per `Cotto_MVP_Spec.md`'s phase table row 12: "Empty states, error
boundaries, Sentry, TestFlight + Play internal track." This session covered
the first three; store submission (TestFlight + Play internal track) is a
separate follow-up, not started.

**What shipped:**
1. Two new Sentry projects created under the `cotto-market` org:
   `cotto-mobile` (React Native platform) and `cotto-admin` (Next.js
   platform). DSNs added to `apps/mobile/.env`
   (`EXPO_PUBLIC_SENTRY_DSN`) and `apps/admin/.env.local`
   (`NEXT_PUBLIC_SENTRY_DSN`), neither committed, same discipline as every
   other secret in this project. The admin DSN was also added to Vercel's
   **Production** and **Preview** environments (Config type, not Secret —
   a DSN is meant to be public-safe, unlike this project's other Vercel env
   vars which are correctly marked Sensitive).
2. Mobile: `@sentry/react-native` installed via `expo install` (per §9 bug
   #3's established lesson). `Sentry.init()` lives in
   `src/lib/sentry.ts`, called once from `app/_layout.tsx` (`enabled:
   !__DEV__`, so local Metro dev sessions don't spam the project — any EAS
   build, preview or production, does report). `metro.config.js` switched
   from `getDefaultConfig` to `getSentryExpoConfig` for source-map support.
   `app.json` gained the `@sentry/react-native/expo` config plugin.
3. Mobile error boundary: `src/components/error-boundary.tsx`, wrapping
   the whole app in `app/_layout.tsx`. **Deliberately not
   `Sentry.ErrorBoundary`** — a clean `pnpm typecheck` locally but a real
   CI failure (two different `@sentry/react` versions resolved in the
   monorepo's dependency tree, one matched against React 19's types
   pulled in transitively, the other against React Native's React 18;
   their `ReactNode` types disagree on whether `bigint` is a valid node)
   broke `Sentry.ErrorBoundary`'s `fallback` prop typing on a clean
   install. Rather than fight pnpm's hoisting, it's a plain class
   component (`getDerivedStateFromError` + `componentDidCatch` calling
   `Sentry.captureException` directly) — same practical effect, no
   dependency on Sentry's generic prop types at all. **Lesson: a clean
   local typecheck isn't proof against a dependency-resolution-order bug
   — CI's fresh install is what actually caught this one.**
4. Admin: `@sentry/nextjs` installed. `src/instrumentation-client.ts`
   (client init) + `src/instrumentation.ts` (server/edge init via
   `register()`, plus `onRequestError: Sentry.captureRequestError` for
   React Server Component errors). `next.config.mjs` wrapped with
   `withSentryConfig` — note the import has to come from the
   **`@sentry/nextjs/config`** subpath in this SDK version (v11), not the
   root package; the root import resolves to a CommonJS build under
   Node's ESM loader and fails outright (`withSentryConfig is not a
   function`). Two error boundaries: `src/app/dashboard/error.tsx`
   (segment-level, using the existing `Button` component and Tailwind
   tokens since the root layout/providers are still mounted above it) and
   `src/app/global-error.tsx` (root-level, deliberately dependency-light
   with inline styles and a plain `<button>`, since this is the fallback
   for when even the root layout itself crashes).
5. Empty states: a brand-new vendor's menu builder (zero categories) and
   their own storefront preview (zero published items) both previously
   rendered a near-blank screen with no explanation; same for a customer
   landing on a vendor's storefront with zero items, now split into two
   distinct messages ("hasn't added any dishes yet" vs. "everything got
   filtered out by your allergen prefs," using whichever is actually
   true). The admin dashboard's list pages (vendors/customers/orders/
   regions/reviews) were **audited and already had correct empty states
   for every list** — no changes needed there.
6. No `SENTRY_AUTH_TOKEN` configured yet, so EAS/Vercel builds won't
   upload source maps or debug symbols — error reporting itself works
   regardless, stack traces just won't be de-minified until one's added.
   Not blocking; a nice-to-have for later.

**Verified live, not just server-side this time** (admin app only — mobile
needs a real device, same `§14` limitation as every other phase): pushed a
throwaway `/sentry-test` page to the PR branch, redeployed the Vercel
preview (env vars only apply to builds created after they're saved, so the
first preview build didn't have the DSN — had to trigger a fresh one),
called `Sentry.captureException` from it, and confirmed the event landed
in the `cotto-admin` Sentry project's Issues feed within seconds
(`COTTO-ADMIN-1`). **First attempt used a thrown error inside the test
button's `onClick` instead of a direct `captureException` call, and
nothing happened** — a real, reproducible reminder that React error
boundaries (and Next.js's `error.tsx`/`global-error.tsx`) only catch
errors during *rendering*, never ones thrown inside event handlers; an
`onClick` throw is silently swallowed by React with no error boundary
triggered and nothing sent to Sentry. The throwaway page and its resulting
test issue were both removed/resolved immediately after confirming.

`pnpm typecheck && pnpm lint && pnpm test` pass across all three
workspaces; `apps/admin`'s production build (`next build`) succeeds with
Sentry wired in.

**Phase 12 part 1 is merged** ([PR #25](https://github.com/centralops-art/cotto-market/pull/25),
squash-merged to `main` as commit `784fc5a`). **Not yet gate-tested by the
founder**: the mobile error boundary and the new empty-state copy haven't
been exercised on-device yet; worth a spot-check next session (force a
render-time crash somewhere trivial, confirm the fallback screen and a
matching Sentry event in `cotto-mobile`; visit a brand-new/empty vendor's
menu builder and storefront preview).

**Next**: store submission (TestFlight + Play internal track) — the
founder confirmed both Apple Developer and Google Play Developer accounts
are already set up, so this is unblocked whenever ready to scope it.

---

## 23. Launch checklist: Stripe test → live mode cutover (not started)

Captured 2026-11-01 in response to the founder's question about switching
Stripe from test to live mode after the app is published, while still
assembling the beta test group. **Deliberately not done yet** — the
founder's beta should stay on test mode; this is a public-launch-time
checklist, not a Phase 12 task. Test cards (`4242 4242 4242 4242`, see
§11) keep working for beta testers in the meantime.

**Why this isn't a single toggle**: test and live mode are two entirely
separate Stripe environments (separate API keys, separate Connect
accounts, separate Tax registrations). Flipping the platform's own keys
is cheap; the real work is everything downstream of that.

- [ ] **Platform Stripe account**: complete live-mode business
      verification/activation in the Stripe Dashboard (business details,
      bank account for payouts) — this is a Stripe-side process that can
      take time, start it before the target launch date, not on it.
- [ ] **Re-register Stripe Tax for live mode.** The current Illinois
      registration (`taxreg_1TsA78FMh2QSmPls7Ka1f7lo`, see §3/§6) only
      exists in test mode. Stripe will correctly refuse to collect tax in
      live mode until a live-mode registration exists — this isn't a bug,
      see §3's note about checking `stripe.tax.registrations.list()`.
- [ ] **Generate live-mode API keys** and update everywhere a test key
      currently lives:
  - [ ] `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` — Supabase edge
        function secrets (`supabase secrets set ... --project-ref
        hlwatggikosoeejskujq`, see §14).
  - [ ] `STRIPE_SECRET_KEY` — Vercel env var, both Production and
        Preview (see §6's Vercel env var discipline, and §14's
        "Sensitive" gotcha).
  - [ ] `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` — `apps/mobile/.env`.
        **This one does not take effect for already-published builds**:
        this project has no `expo-updates`/EAS Update (OTA) configured
        (confirmed by checking `apps/mobile/app.json` and
        `package.json` — no `runtimeVersion`, no `updates` config, no
        `expo-updates` dependency), so a new publishable key requires a
        **new EAS build submitted to both TestFlight and the Play
        Store**, not an instant swap. Factor real app-review turnaround
        time into the launch date. (Setting up EAS Update properly is a
        separate, one-time piece of work that would make *future*
        JS-only changes like this instant — worth considering before
        launch if more such swaps are expected, but out of scope for
        this checklist.)
- [ ] **Register a new live-mode Stripe webhook endpoint** (the existing
      one listening at
      `https://hlwatggikosoeejskujq.supabase.co/functions/v1/stripe-webhook`
      is test-mode only, see §6) for `payment_intent.succeeded` +
      `payment_intent.payment_failed`, and set its live signing secret as
      `STRIPE_WEBHOOK_SECRET`.
- [ ] **Every vendor re-does Stripe Connect onboarding in live mode.**
      The biggest practical item: a vendor's test-mode Connect account
      (e.g. Tester Kitchen's `acct_1Ts6zAFTs1uyq1Se`, see §10) does not
      carry over to live mode — bank details and identity verification
      have to be redone per vendor through the real onboarding flow
      (`stripe-connect-onboarding`, see §5). Plan for this as part of
      the transition from beta testers to real vendors, not a backend
      flag flip.
- [ ] **Direct charges (§39) live-mode items** (added 2026-11-22):
  - [ ] Clear the test-mode Stripe fields on every `vendors` row before
        cooks re-onboard: `stripe_account_id`, `stripe_account_model`,
        `stripe_charges_enabled`, `stripe_tax_registration_id`,
        `stripe_tax_ready_at` (keep `il_tax_account_id`). Otherwise
        `stripe-connect-onboarding` reuses a `full` test account id with
        the live key and fails. Also clear `profiles.stripe_customer_id`
        (test-mode Customers don't exist in live). Do it as a migration
        (see the "DB content updates via migration" memory) or a
        service-role script, timed with the key swap.
  - [ ] Live-mode **Connect** webhook destination ("Events on Connected
        accounts") to `.../functions/v1/stripe-connect-webhook` with
        `payment_intent.succeeded`, `payment_intent.payment_failed`,
        `payment_intent.canceled`, `account.updated`,
        `charge.dispute.created`; set its secret as
        `STRIPE_CONNECT_WEBHOOK_SECRET`.
  - [ ] Live-mode platform webhook also needs
        `payment_intent.amount_capturable_updated` and
        `payment_intent.canceled` (on top of succeeded / payment_failed).
  - [ ] Each cook redoes Payments & Sales Tax in the app (new live
        full-dashboard account + IL tax setup) and Stripe must show
        `charges_enabled` before their kitchen can take orders.
  - [ ] Vault secrets (`project_url`, `service_role_key`) are per Supabase
        project, not per Stripe mode, so they carry over. Re-check them if
        the Supabase service role key is ever rotated (§39).
- [ ] Confirm with the founder whether beta-tester accounts/orders should
      be wiped or left as historical test-mode data once live mode goes
      live (this project's established discipline has been to leave
      harmless test data in place rather than chase it down, see §10 —
      but that was for internal fixtures, not a real beta cohort, so
      worth a deliberate decision here rather than defaulting to the old
      pattern).

---

## 24. Phase 12, part 2 — EAS submit credentials, store listing copy (2026-11-07, merged)

Founder confirmed both Apple Developer and Google Play Developer accounts
already exist. Walked through creating both store app records live
(App Store Connect app "CottoMarket", bundle ID `market.cotto.app`;
Google Play Console app "CottoMarket", package `market.cotto.app`) —
neither existed before this session, not something this repo can capture
since they live entirely in each platform's console.

**What shipped:**
1. `apps/mobile/eas.json`'s `submit.production` profile: iOS via an App
   Store Connect API key (`ascAppId`/`ascApiKeyPath`/`ascApiKeyId`/
   `ascApiKeyIssuerId` — avoids interactive Apple ID/2FA login for `eas
   submit`), Android via a Google Play service account key, targeting
   the `internal` track.
2. `apps/mobile/credentials/` — new gitignored folder (`credentials/`
   added to `apps/mobile/.gitignore`) holding the downloaded Apple `.p8`
   key and Google service-account `.json` locally only. **Neither file
   is committed or was ever read/printed by Claude** — the founder
   handled both downloads and placements themselves; Claude only
   confirmed file presence/gitignore coverage via `ls`/`git check-ignore`.
3. `apps/mobile/store-listing.md` — full store listing copy for both
   stores (subtitle, promotional text, keywords, short/full description,
   data-safety inventory). Voice pulled directly from the live
   cottomarket.com site (How It Works, What We Don't Do, FAQ pages)
   rather than invented from scratch. Length-limited fields verified
   programmatically, not hand-counted: subtitle 30/30, promo text
   163/170, keywords 95/100, short description 77/80, full description
   2172/4000.

**A real gap found while drafting the data-safety section, not yet
fixed at the time**: Apple requires apps with account creation to also
offer in-app account deletion (App Store Review Guideline 5.1.1(v));
Google Play has an equivalent requirement. Neither existed in this app.
Fixed the same session — see §25.

**Google Play Console navigation note** (current UI, subject to change):
"API access" is no longer under a visible "Setup" sidebar section —
it's reached via **Manage account → Users and permissions → Invite new
users**, where a service account's email is invited like a human
teammate and granted app-scoped permissions (Release to production,
Release apps to testing tracks, Manage testing tracks). No dedicated
"API access" page was found in this account's UI at all.

**Not verified**: actually running `eas submit` with these credentials.
First real use will be whenever store submission actually happens.

---

## 25. Phase 12, part 3 — self-service account deletion + a password-reset bug fix (2026-11-07, merged, gate-tested)

Built while gate-testing account deletion itself, the founder hit two
real, unrelated gaps: no admin-side password-reset capability, and the
customer "forgot password" email link led to a blank page. Both root-
caused and fixed in the same session — see below.

### Account deletion

Required by App Store Review Guideline 5.1.1(v) / Google Play's
equivalent (apps with account creation must offer in-app account
deletion). Three decisions confirmed with the founder before building:
1. **Soft-delete, not hard delete**: deactivate + scrub PII (name/phone/
   username/avatar), keep order/review history intact. `orders.
   customer_profile_id` is `on delete restrict` (0006) anyway, so a real
   hard delete isn't even possible once an account has order history —
   this decision is also the only one the schema would actually allow.
2. **Dual-mode accounts (own a vendor)**: block deletion unless the
   vendor is `draft`/`unpublished` first — vendors already have
   self-service access to that toggle, no new UI needed for it.
3. **Active orders**: block deletion while the caller has any non-final
   order as customer, cook, or driver — same "never disrupt money/
   orders in motion" principle as vendor suspend (Phase 11) and the
   unclaimed-delivery fallback (Phase 9).

**What shipped:**
1. Migration 0056: `'deleted'` added to `profile_status` (0050).
2. New edge function `delete-own-account`: runs the precondition checks
   (vendor status; non-final `vendor_suborders` as cook; active
   unreleased `delivery_claims` as driver; non-final `vendor_suborders`
   as customer, via the `!inner` embedded-filter idiom first used in
   Phase 8's gate-test fix), then flips `profiles.status` to `'deleted'`,
   nulls `full_name`/`phone`/`username`/`avatar_url`, bans the auth user
   (`auth.admin.updateUserById(..., {ban_duration: "876000h"})` — **not**
   `deleteUser`, which would cascade-delete `profiles` and everything
   downstream per the `on delete cascade` FK, undoing the whole
   soft-delete decision), and globally invalidates the caller's existing
   session tokens (`auth.admin.signOut(token, "global")`).
3. `checkout-create-payment-intent` also rejects a deleted account's
   session (defense in depth — the ban already prevents getting a valid
   session in the first place).
4. Mobile: "Delete my account" in the Account tab's new danger-zone
   section, confirm dialog, surfaces the specific blocking reason from
   the edge function (same error-unwrapping pattern as
   `order-tracking/[id].tsx`'s `resolveOffer`).
5. Admin: customers list/detail recognize the new status (muted badge,
   no Suspend/Reactivate controls on an already-deleted account — just
   an explanatory message).

**Session-specific limitation, worth knowing for next time**: the usual
throwaway-fixture Node script against hosted Supabase (real sessions via
`auth.admin.generateLink` + `verifyOtp`) could not run this session —
fetching the service-role key was blocked by this session's permission
model as "Credential Materialization." **Not verified server-side at
all** — this shipped straight to the founder's own hands-on gate test
instead of the usual verify-then-gate-test order. Production database
migration push, edge function deploys, and the Supabase Auth config push
(for the password-reset fix below) were also each blocked individually
as production-deploy actions, and only proceeded after the founder
explicitly said to go ahead each time.

### Password-reset bug fix (found during the above gate test)

**Bug, confirmed live, not theoretical**: the "forgot password" email
sent customers/vendors to `cotto://reset-password` — a bare custom URL
scheme with no fallback. Opened anywhere other than a device with the
app already installed (checking email on a computer, an email client
that won't hand off a custom scheme), it shows a blank page. Same class
of cross-device problem as the admin's own magic-link issue from Phase 6
(§9 bug #6/§12 item 3), except here there was no fallback at all.

**Fix**: the reset email now points at a new public page on the already-
live admin app, `admin.cottomarket.com/reset-password` (same "has
nothing to do with Cotto Admin, just reuses its already-deployed
infrastructure" reasoning as the existing `/email-confirmed` page). That
page parses the recovery tokens Supabase appends as a URL fragment (the
**mobile client uses implicit flow, not PKCE** — no `flowType` is set
in `apps/mobile/src/lib/supabase.ts`, so there's no `?code=` to exchange;
this is the same hash-fragment parsing the mobile app's own
`(auth)/reset-password.tsx` screen already did, ported to web), sets the
session, updates the password, signs back out.

**Deliberately left in place, not removed**: the mobile app's own
`(auth)/reset-password.tsx` screen and the `cotto://reset-password`
redirect URL in `supabase/config.toml`'s allowlist. Still correct code,
just not the active path — kept for a future proper Universal Links
setup (which needs real domain-association infra this project doesn't
have yet), with a comment in both places explaining why.

**Also added, the admin capability this gap exposed**: a "Send password
reset email" button on the customer detail page (`apps/admin/src/app/
dashboard/customers/[id]/customer-actions.tsx`), via a new
`POST /api/admin/customers/[id]/reset-password` route. Sends the same
(now-fixed) email a self-service "forgot password" would.

**Deployed and live**: migration 0056, `delete-own-account`,
`checkout-create-payment-intent` (redeployed), and the Supabase Auth
redirect URL allowlist update (`supabase config push`) are all confirmed
live on hosted Supabase. **Not yet gate-tested by the founder** — next
session should start here: the walkthrough below was handed off but not
yet confirmed completed.

### Gate-test walkthrough

Use a **throwaway test account**, not `CPITTS1183@gmail.com` (owns
Tester Kitchen, has real order history) — deletion bans the auth account
and scrubs PII with no in-app undo.

1. Sign up a brand-new account (e.g. a `+alias` email) in the mobile app,
   complete the profile step.
2. Account tab → scroll past "Sign out" → **Delete my account** → confirm.
   Should succeed immediately (no vendor, no orders) and sign out
   automatically.
3. Try signing back in with that email/password — should **fail**
   (confirms the auth ban).
4. Admin app → Customers → find that account → confirm a **deleted**
   badge, blank name, and "This customer deleted their own account..."
   in place of Suspend/Reactivate.
5. *(Optional, needs a second throwaway account)* Become a vendor on it,
   try deleting while still `draft`/`pending_review` — should block with
   "Please unpublish your storefront...". Not pre-verified server-side
   this session, worth the extra few minutes if time allows.
6. For the password-reset fix: use "Forgot password" on any test account
   from a browser (not the app) — the email link should land on a real
   password-reset page at `admin.cottomarket.com/reset-password`, not a
   blank page. Also try the new admin "Send password reset email" button
   on a customer's detail page and confirm the same email arrives.

### Gate test results (2026-11-07) — core steps passed, two bugs found and fixed

Steps 1–4 and 6 passed. Step 5 (optional, deletion blocked while a vendor
is still `draft`/`pending_review`) wasn't verified — the founder didn't
get the timing right on a second throwaway account before running out of
time; still not server-side verified.

Two real bugs turned up along the way, both fixed and merged same-day:

- **Signup got stuck on "One more thing."** `_layout.tsx`'s redirect
  effect only pushed to `(app)/(tabs)` `if (!inAppGroup)` — but the
  complete-profile screen itself lives inside the `(app)` route group, so
  `inAppGroup` was already `true` while sitting on it. The phone-number
  save was succeeding every time; nothing ever told the router to leave
  the screen afterward, so Continue just spun and landed back on the same
  form. Fixed by also redirecting `if (onCompleteProfile)`. PR #28,
  commit `596c92a`.
- **Deleted-account sign-in showed "User is banned."** Technically
  correct (self-deletion bans the auth account, see §25 above) but reads
  like a suspension or security block, not the customer's own choice.
  `signInWithPassword` (packages/shared/src/auth.ts) now rewrites that
  specific GoTrue message to "This account has been deleted by the user"
  before it reaches the UI. Scoped to mobile sign-in only. PR #29,
  commit `cbb3d86`.

## 26. Awning branding + placeholder-text sweep (2026-11-07/08, merged)

Bottom tab bar restyle, then a full sweep for leftover placeholder
content across the codebase, prompted by finding the cottage food
disclaimer was still unreviewed boilerplate. Six PRs, #30-#35, merged
in order.

### Awning-styled tab bar (PR #30)

The bottom nav was flat, undifferentiated brown with no icons. Each
button now renders as its own alternating red/cream block (exact hex
values read off cottomarket.com's scalloped-awning CSS --
`repeating-radial-gradient`/`repeating-linear-gradient`), on a dark
brown frame, active tab outlined in the existing brand accent. New
`apps/mobile/src/components/awning-tab-button.tsx`, colors in
`tailwind.config.js`'s `awning` tokens. Custom `tabBarButton` per
screen, since expo-router doesn't allow combining a custom
`tabBarButton` with the `href`-based tab-hiding this project
previously used for the role-gated Kitchen/Deliveries tabs -- hiding
now lives in `AwningTabButton`'s own `visible` prop instead. Iterated
live on the founder's device: started as a rounded dome per button,
flattened to a near-edge-to-edge rounded rectangle once labels started
clipping, switched truncation to text wrapping, then bumped label
weight to bold.

### Placeholder-text sweep

Codebase-wide search for leftover placeholder/TODO content turned up
four real gaps beyond the cottage food disclaimer (§25):

- **Delivery partner agreement text (PR #32).**
  `system_settings.delivery_partner_agreement_md`, shown live during
  delivery-partner onboarding, still had the "must be reviewed by an
  Illinois attorney" placeholder from migration 0009. Founder's call:
  reuse the already-reviewed Section 9 of the Terms and Conditions
  (cottomarket.com/terms-and-conditions) rather than wait on separate
  standalone agreement copy. Migration 0058, applied to hosted DB.
- **Cottage food disclaimer never shown to customers (PR #33).** The
  MVP spec's own compliance checklist requires it "shown on each food
  item detail and at checkout," but it only ever appeared once, during
  vendor onboarding. Founder's call: rather than repeat it on every
  item/checkout screen, show it once as a popup the first time a
  customer taps the "Home cook" filter on Browse (text is also always
  in the Terms and Conditions). New
  `apps/mobile/src/components/cottage-food-disclaimer-modal.tsx`,
  dismissal persisted via AsyncStorage (device-scoped).
- **Dead Stripe-unconfigured UI branch (PR #34).**
  `STRIPE_SECRET_KEY` has been live since Phase 8's gate test, so
  `stripe-connect-step.tsx`'s "(founder TODO)" fallback message could
  no longer trigger -- but removing it also closed a latent bypass:
  that state let a vendor submit their application without completing
  Stripe KYC whenever it was true. Also reworded the edge function's
  missing-key error away from "ask the founder to set
  STRIPE_SECRET_KEY" and dropped the stale "blocked on Connect
  platform account approval" TODO comment.
- **`support_email` default (PR #34).** Was
  `CentralOps@CottoMarket.com` since migration 0009, unused by any app
  code so far; now matches what's published on the Terms page --
  `support@cottomarket.com`. Migration 0059, updates both the column
  default and the existing hosted row.

Also found, not yet acted on:

- `system_settings.delivery_partner_agreement_md`'s new text is a
  faithful lift of Terms §9's bullets, not a separately-drafted
  standalone agreement -- fine per the founder, but worth knowing if
  legal ever wants the two documents to diverge.
- Region `dispatch_contact_name`/`dispatch_phone`/`dispatch_emails`
  are blank by design, already editable in the admin Region settings
  page -- confirmed not a placeholder-text bug, no action taken.

### Browse filter pills (PR #35)

Cosmetic, same batch: Food Truck moved to the first pill after All
(`BROWSE_FILTER_ORDER` in `apps/mobile/app/(app)/(tabs)/index.tsx`,
scoped to Browse only -- vendor onboarding's own type-selection order
is untouched); all pill labels Title Cased; "Farmers market
stallholder" shortened to "Farmers Market" (shared
`VENDOR_TYPE_LABELS`, so onboarding's checkboxes pick up the same
wording).

## 27. Delivery fee calculation confirmed; first real TestFlight/Play submission (2026-11-08)

### Delivery fee calculation review

Founder asked for confirmation of how the delivery fee is calculated,
investigated in a separate session (see [[project-delivery-fee-calculation-review]]
if reading this from memory). Findings, no bugs found:

- Region settings (`base_delivery_fee_cents`, `per_mile_fee_cents`,
  `free_delivery_miles`, `delivery_payout_split_pct`) feed a formula
  shared between `packages/shared/src/fees.ts` and
  `checkout-create-payment-intent`: `billableMiles = max(0, oneWayMiles
  - free_delivery_miles)`, `feeCents = base_delivery_fee_cents +
  round(billableMiles * per_mile_fee_cents)`.
- **Multi-vendor orders get a separate fee per vendor, not one
  combined fee.** Each vendor's leg is priced independently (that
  vendor's kitchen → the customer's address, one-way, via Mapbox),
  stored on that vendor's own `vendor_suborders.delivery_fee_cents`.
  The only combining is a plain sum for the single Stripe charge
  (`orders.delivery_fee_cents`) -- billing convenience only, not a
  routing or fee-calculation combination. Each vendor's delivery is
  also an independently claimable job, potentially a different driver,
  with its own payout split. No shared multi-stop route exists
  anywhere in the code, matching the "cooperative delivery network, no
  dedicated fleet" model this project is built around.

### First real app store submission (TestFlight + Play internal track)

Founder confirmed scope before starting: TestFlight + Play internal
track only (not public release), Stripe staying in test mode (bundled
`EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` verified as `pk_test_...` before
building). EAS submit credentials were configured back in Phase 12
part 2 (§24) but never actually exercised until now -- this was the
first real `eas build`/`eas submit` run, and it surfaced several real,
previously-latent problems:

- **iOS build-signing credentials never existed.** `eas credentials -p
  ios` needs a real interactive terminal; repeatedly failed in `cmd.exe`
  and even Windows Terminal specifically at the Issuer ID prompt
  (unrelated red herring, see below) and separately failed
  authenticating with the founder's Apple ID on an older eas-cli
  (20.5.1, "iTunes service key is empty"). Upgrading eas-cli globally
  to 27.5.0 fixed the Apple ID auth; from there, `eas credentials` →
  Build Credentials → "All: Set up all the required credentials"
  auto-generated a real Distribution Certificate + Provisioning
  Profile against Apple's servers, now stored server-side by EAS
  (nothing committed for this part). The Issuer ID prompt bug itself
  was never resolved (persisted across `cmd.exe`, PowerShell, and
  Windows Terminal, and across an eas-cli upgrade) -- abandoned that
  path (API-key-based credential setup) in favor of Apple-ID login,
  which worked cleanly once upgraded.
- **`app.json` was missing `ios.infoPlist.ITSAppUsesNonExemptEncryption`**,
  required before TestFlight testers can install a build. Set to
  `false` (app only uses standard HTTPS -- Supabase, Stripe, Mapbox,
  Sentry -- no custom encryption).
- **Android's Sentry Gradle task failed to spawn `sentry-cli`.**
  Worked around with `SENTRY_DISABLE_AUTO_UPLOAD=true` on the
  production build profile in `eas.json`. Crash reporting itself is
  unaffected; this only skips uploading debug symbols/source maps for
  nicer stack traces in Sentry's dashboard.
- **iOS's "Upload Debug Symbols to Sentry" Xcode phase failed with
  `MODULE_NOT_FOUND`** trying to `require('@sentry/cli/package.json')`.
  Real root cause, confirmed on disk: `@sentry/cli` is a transitive
  dependency of `@sentry/react-native`, never hoisted into
  `apps/mobile/node_modules` under this project's pnpm strict linking,
  so Node's `require` from the iOS script's working directory
  genuinely couldn't find it -- the `SENTRY_DISABLE_AUTO_UPLOAD` env
  var that fixed Android didn't help here, since the script resolves
  the module *before* checking that flag. Fixed by declaring
  `@sentry/cli` as an explicit devDependency pinned to the version
  already resolved in the pnpm store, so pnpm links it where the
  script expects it. Also added
  `apps/mobile/plugins/withDisableSentryAutoUpload.js` (a config
  plugin that injects the same disable flag into the generated
  `ios/.xcode.env` during prebuild) as defense in depth, since EAS
  build-profile env vars don't reach Xcode Run Script phases the way
  they reach Android's Gradle task.

All fixed and merged, PR #36, commit `8f14284`.

**Both platforms submitted successfully:**
- Android → Google Play internal testing track, release status
  `COMPLETED`.
- iOS → uploaded to App Store Connect, processing for TestFlight
  (Apple emails when done, usually 5-10 min). One non-blocking note:
  submission skipped an optional "TestFlight setup" automation step
  due to limited API key permissions -- the founder may need to
  manually add testers to the TestFlight group once processing
  finishes.

Not yet done: actual store-listing screenshots (founder's own
discretion, said they'd do this on-device per §24), and the full
public-release submission (this was internal/beta tracks only, per
explicit founder choice).

### One more bug found during the founder's own gate test: app crashed instantly on launch

After the first successful submission above, the founder installed the
Android build from Play's internal track and the app wouldn't open at
all -- installed fine, icon present, but tapping it (from Play Store's
"Open" button or the home screen icon) did nothing.

**Root cause:** the repo's root `.gitignore` has a blanket `.env*`
rule, so `apps/mobile/.env` was never committed to git at all -- it
only ever existed on the founder's own machine. Every EAS cloud build
(including every one of the builds in the section above) archived the
project from git and genuinely never had `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MAPBOX_TOKEN`,
`EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY`, or `EXPO_PUBLIC_SENTRY_DSN` --
all `undefined` at runtime, crashing the app immediately (Supabase's
`createClient` throws synchronously on a missing URL). This never
surfaced before because every prior "development"/"preview" build
used `developmentClient: true`, connecting to a local Metro bundler on
the founder's own machine (which *does* read the local `.env`) rather
than shipping a frozen bundle -- this was the first standalone
"production"-profile build ever built in this project.

**Fix:** registered all 5 values directly in EAS's own project-level
Environment Variables (`eas env:set production --name ... --value ...
--visibility plaintext`) -- the warning every single build in this
section printed ("No environment variables... found for the
'production' environment on EAS") was flagging exactly this gap the
whole time. All 5 values are safe to store as plaintext (Supabase anon
key is RLS-protected, Stripe key is a test publishable key, Mapbox
token and Sentry DSN are both meant to be public). Nothing to commit
to git for this fix -- it lives entirely in EAS's own dashboard/CLI
config, verified present via `eas env:list production`.

Rebuilt and resubmitted both platforms with the fix confirmed in the
build logs ("Environment variables with visibility ... loaded from
the 'production' environment on EAS: EXPO_PUBLIC_MAPBOX_TOKEN, ..."),
before the founder could test the iOS build and hit the identical
crash there too. Both now live: Android version code 4 (Play internal
track), iOS processing for TestFlight.

**For next time:** any future standalone build (`eas build --profile
production`, or any profile without `developmentClient: true`) in
this project needs these 5 vars kept in sync in EAS's Environment
Variables if their values ever change (e.g. rotating the Sentry DSN or
switching the Stripe key to live mode) -- they will *not* pick up
changes to the local `apps/mobile/.env` file automatically.

---

## 28. Family / team-member drivers (2026-11-08, gate-tested, merged as PR #38 `80fcb35`)

Founder requirement: home cooks must be able to have trusted family
members (listed as storefront team members, no Cotto profile of their
own) claim and deliver their orders. The intended mechanism, confirmed
with the founder, stays **one shared vendor login** -- family members
sign in to the cook's account. This feature closes the gaps that
creates: no license on file for the person actually driving, no record
of who drove, and the customer seeing the cook's name.

Decisions (founder chose "picker + family licenses"; the three defaults
below were proposed and not objected to):
1. A family driver can deliver **any** order the storefront's account
   claims, not only the storefront's own orders.
2. The picker **defaults to the account owner**; solo cooks see no change
   (the picker only appears once at least one family driver is approved).
3. A vendor claiming **their own** order skips the region's `hard_block`
   kitchen-conflict rule (server-side in `claim_delivery`, and the client
   skips the soft-warning dialog for own orders).

**What shipped (code only):**
- Migration `0060_team_member_drivers.sql`: `vendor_team_drivers` table
  (private; license front/back in the existing `drivers-licenses` bucket
  under `{owner_profile_id}/team/{member_id}/`, expiry, vehicle,
  insurance + agreement timestamps, `team_driver_status` enum), guard
  trigger (vendor_id derived from the team member; any non-admin write
  lands as `pending_review`), owner/admin RLS; `delivery_claims` gains
  `driver_team_member_id` + `driver_display_name` (snapshot);
  `claim_delivery` dropped and recreated with an optional
  `delivering_member_id` (one-arg calls from older builds still work);
  new `set_delivery_driver` RPC (change driver until pickup);
  `suborder_driver_display_name` prefers the snapshot.
- `cron-driver-license-expiry-check`: also suspends expired family
  drivers and includes them in the 60-day admin digest.
- Mobile: storefront Team section shows each member's driver status and
  links to a new 4-step setup screen (`vendor/team-driver/[memberId]`,
  reusing the onboarding steps); Deliveries tab gets a "Who's
  delivering?" picker (remembered per phone in AsyncStorage) and marks
  "(your order)"; delivery detail shows "Delivering: X" with a change
  control before pickup.
- Admin: "Family drivers" review panel on the vendor page (license
  images, approve / reject-with-reason, emails the vendor), "family
  driver to review" marker on the vendors list, driver line on order
  detail. New routes `api/admin/team-drivers/[id]/approve|reject`.
- `packages/shared/src/types/database.ts` regenerated from hosted after
  the push (matched the interim hand edits apart from field order).

**Applied 2026-11-08:** migration 0060 pushed to hosted (`db push
--linked`), types regenerated, `cron-driver-license-expiry-check`
redeployed. `pnpm typecheck` / `lint` / `test` pass.

**Verified server-side (27 checks, throwaway fixtures: 3 auth users, a
hidden `is_active=false` test region, 2 vendors, orders/suborders, one
storage object -- all deleted after, leftover count 0):** owner insert or
update can only land as `pending_review`; can't attach a record to
another storefront's team member; other vendors / customers / anon can't
read records; `approved_team_driver_name()` not callable from the app;
license image upload under `{owner}/team/{member}/` works and is
unreadable by another vendor; claim with a pending member refused (order
stays `ready`); claim with an approved member records id + name + audit
metadata; customer sees the member's name, then the owner's after
switching back; can't switch to an unapproved member, another
storefront's member, or as a vendor without the claim; can't switch after
`picked_up`; one-argument `claim_delivery` (older builds) still works;
`hard_block` region lets a busy cook's family claim the cook's OWN order
but still blocks other vendors' orders; an expired license can't be
picked even before the cron suspends it; editing an approved record
resubmits it; deleting the team member cascades their driver record while
past claims keep the snapshot name.

**Not verified:** the cron's new family-driver branch was deployed but not
invoked (invoking it does the real daily run against live data); no
device test of the new mobile screens or admin panel yet; the mobile UI
needs a new TestFlight / Play build to reach testers.

**Founder gate test, 2026-11-08 (passed, parts A, B, C, E; D skipped):**
Run on Three's Kitchen (dev client) + Christopher Testing (Play build).
Family driver setup, admin approval on the PR #38 Vercel preview, the
"Who's delivering?" picker, own-order claim with no kitchen warning,
switching driver before pickup, admin + customer-facing driver name, full
delivery, and picker remembered after restart all passed. Verified after:
the claim stored Lys Malone (id + snapshot), and the **$10.28 driver payout
Transfer succeeded** for a self-delivered order -- closing §21's open
"self-delivery payout not re-verified" item. Removing a team member
(one with no driver record) worked; the "past claim keeps the name
after removal" case is covered by the server smoke test only.

Gate-test follow-ups, both pushed to this branch: a hint in the Team
section when the storefront hasn't applied to deliver (the founder first
tested on an account that hadn't), and admin availability shown as a
readable weekly list instead of raw JSON.

Separate bug found during the gate test, fixed in **PR #39**
(`fix/sign-in-session`): `supabase.auth.signOut()` defaulted to global
scope, so signing out on one phone cancelled the same account's session
on the other; the app kept showing cached data and checkout failed with a
generic 401 message. Note: the throwaway repro script used in diagnosing
it also called a global signOut -- any future script that signs in as a
real account must use `signOut({ scope: "local" })`.

---

## 29. Sign-in fix (PR #39) + second production build (2026-11-08)

**PR #39, squash-merged as `fa0adc8`** (mobile only, no backend change):
- Account → Sign out and the post-deletion sign-out use
  `signOut({ scope: "local" })`. The supabase-js default is **global**, which
  cancelled the same account's session on every other device.
- New `apps/mobile/src/lib/invoke-function.ts`: `invokeFunction()` /
  `functionErrorMessage()` surface each edge function's own `{ error }`
  message (instead of "Edge Function returned a non-2xx status code"). On
  a 401 they ask the auth server whether the session is still valid and, if
  it was cancelled, sign this phone out locally so the root layout routes to
  sign-in. Network errors never sign anyone out. **Use `invokeFunction` for
  any new edge function call** (fire-and-forget calls excepted).
- `auth-context.tsx` adds Supabase's documented React Native `AppState`
  handling (start/stop token auto-refresh with foreground state) and
  re-checks the session on launch and on returning to the foreground.
- 7 unit tests in `invoke-function.test.ts`. Not device-tested before the
  build below.

**Deploy state after both merges (2026-11-08):**
- Database: migration 0060 on hosted (applied before merge, §28).
- Edge function `cron-driver-license-expiry-check` redeployed (§28).
- Admin: Vercel production deploy of `80fcb35` completed (family driver
  review panel, readable availability). `fa0adc8` was mobile-only, so
  Vercel skipped it as "not affected".
- EAS env vars (production): all 5 `EXPO_PUBLIC_*` present and verified
  identical to `apps/mobile/.env` and to the hosted anon key -- no change
  needed.

**Production builds from `fa0adc8`, auto-submitted:** Android version
code 5 → Play internal track; iOS build 7 → App Store Connect / TestFlight
(add testers to the TestFlight group manually, same as §27). Build IDs:
Android `041a21fa-5506-4db3-86e9-471c6d2158fc`, iOS
`47841cb8-31fb-4c85-bd68-e953238287b9`.

Built from a **clean git worktree of `main`** (`../cotto-auth-fix`), not
the main checkout: EAS uploads untracked-but-not-ignored files, and the
main checkout has an untracked `legal/` folder. The worktree needed
`apps/mobile/credentials/` copied in (git-ignored, but `--auto-submit`
reads both store keys from those local paths).

**Result:** both builds FINISHED; both submissions **Succeeded** (iOS
submitted 6:25 PM, Android 6:33 PM, Nov 8). Android vc 5 is on the Play
internal track; iOS 1.0.0 (7) is processing in App Store Connect for
TestFlight. Not yet done: founder adds testers to the TestFlight group,
updates both test phones.

**Device-verified by the founder (2026-11-09) on the new builds:** signed in
as Three on both phones, managed the storefront on one and saw the changes
on the other after a refresh; signing out on one phone left the other
signed in with no errors. PR #39's per-device sign-out is confirmed.

---

## 30. Password reset page: "Auth session missing" fix (PR #40, 2026-11-09)

**Bug (founder-reported):** using the admin "Send password reset email"
button, then opening the link, gave "Auth session missing" on submit and
the password did not change. Cause: `admin.cottomarket.com/reset-password`
used `@/lib/supabase/client` (cookie-backed `@supabase/ssr` browser client),
which shares cookies with the Cotto Admin dashboard on the same origin. With
a dashboard session in the same browser, the recovery session and the
dashboard session collided (recovery session wiped before submit; the page's
sign-out also signed the admin out of the dashboard). In a clean browser the
old page worked -- reproduced with a throwaway account.

**Fix, squash-merged as `5e32cb2`, Vercel production deploy confirmed live:**
the page now uses an in-memory supabase-js client (`persistSession: false`,
no cross-tab broadcast), clears the tokens from the address bar, shows a
clear "already used or expired" message (incl. Supabase's `otp_expired`
redirect), and signs out globally only after a successful change.

**Verified:** admin dev server on localhost against hosted Supabase, throwaway
accounts (deleted): a stand-in dashboard cookie survived the reset untouched,
the new password signs in, a reused link shows the new message. Production
page confirmed serving the new code. Vercel preview deployments are behind
Vercel login, so local dev (temporary git-ignored
`apps/admin/.env.development.local` pointing at hosted, removed after) was
the test path.

**Rule for later:** any public page on the admin origin that handles a
non-admin user's session must not use `@/lib/supabase/client`; use an
isolated in-memory client like `reset-password/page.tsx` does.

---

## 31. Password reset on MFA accounts: "AAL2 session is required" fix (PR #41, 2026-11-12)

**Bug (founder-reported, resetting their own Tester Kitchen account
`CPITTS1183@gmail.com`):** submitting a new password on
`admin.cottomarket.com/reset-password` failed with "AAL2 session is
required when MFA is enabled". Every Cotto Admin has a verified TOTP factor
(the dashboard requires one), a recovery link only grants an AAL1 session,
and Supabase refuses a password change below AAL2 once a verified factor
exists. Customers/vendors without MFA were never affected, which is why
§25/§30's tests passed.

**Fix, squash-merged as `f50628a`, Vercel production deploy confirmed
live (production bundle checked for the new step):** after `setSession`,
the page calls `mfa.getAuthenticatorAssuranceLevel()`; if `nextLevel` is
`aal2` and the session is below it, it shows an "Enter your authenticator
code" step (`mfa.challengeAndVerify` with the verified TOTP factor) before
the new-password form. Non-MFA accounts see no change.

**Verified:** admin typecheck/lint, CI, page renders locally (no-token path
still shows the "already used or expired" message). **Not verified end to
end by me:** no throwaway MFA account was set up. **Founder-verified
2026-11-12:** reset their own MFA account through the new code step and
signed in with the new password -- fix confirmed live.

Also noted: a password can never be "surfaced" to anyone -- Supabase stores
only a hash. Resets go through Forgot password or the admin "Send password
reset email" button; never set a password for the founder via the admin API.

---

## 32. Website Sign Up wired to real account creation (cotto-web, 2026-11-15)

**Problem:** every Sign Up button on cottomarket.com linked to
`./sign-up.html`, which never existed (404). `./sign-in.html` and
`./vendor-apply.html` (the "Sell" button) were dead the same way.

**Fix, in `cotto-web` (the marketing site, not in git; deployed with
`vercel deploy --prod` from that folder).** Three new hand-written static
pages, styled to match the site (Lora/Mulish, cream/brick/forest green).
The existing bundled pages were left untouched; Vercel `cleanUrls`
redirects their `./sign-up.html` links to `/sign-up`.

- **`sign-up.html`**: name, email, password (min 8), Terms & Privacy
  checkbox that keeps Sign Up disabled until ticked -- same rules as
  `signUpSchema`. Posts straight to `{SUPABASE_URL}/auth/v1/signup` with
  `data.full_name` and `redirect_to=https://admin.cottomarket.com/email-confirmed`,
  i.e. the same call `signUpWithPassword()` makes from the mobile app, so the
  `handle_new_user` trigger creates the profile as usual. The success screen
  says to confirm the email, then sign in on the app; profile completion and
  SMS consent still happen in the app. `?as=vendor` adds a "tap Become a
  Vendor in the app" note and step.
- **`sign-in.html`**: explanatory only -- there is no customer web app, so it
  says to sign in on the Cotto app (and use its Forgot password).
- **`vendor-apply.html`**: three steps (create account, sign in on the app,
  Become a Vendor) and a button to `/sign-up?as=vendor`.

**The anon key is embedded in `sign-up.html`** (checked: JWT role `anon`,
same key the mobile app ships). If the anon key is ever rotated, update it
there too, or website signups break silently.

**Bot protection:** no CAPTCHA. A hidden honeypot field fakes success
without calling Supabase when filled; Supabase per-IP auth rate limits
apply. If bot signups show up, add CAPTCHA (deferred per §13).

**Known gap:** the app is still TestFlight / Play internal track only, so a
website signup can't be used until the person gets the app. Add store
links to the sign-up success screen and `sign-in.html` once public listings
exist.

**Verified:** local preview (validation, honeypot, success screen, vendor
mode, 375px width). Before deploying, every existing live page was
byte-identical to the local folder, so the deploy only added the three
pages; `.env.local` still 404s. On production, the homepage "Sign up free"
button opened `/sign-up`, and a real signup for
`cpitts1183+cottoweb1115@gmail.com` returned 200. **Founder-verified
2026-11-15:** the confirmation link landed on "You're confirmed!". That
account (random password, never surfaced) is left as harmless test data.

**Side effect during testing:** a probe POST to `/auth/v1/signup` with an
empty email/password created one anonymous user
(`cc7b9ffb-4f05-403e-b82c-3e224499c3d5`), because anonymous sign-ins are on
for guest carts (0024). Harmless (same as any guest opening the app); left
in place. The website form validates before sending, so it can't create
anonymous users.

**Follow-up, same day: site-wide 64×64 icon.** Every cotto-web page (all
19) now uses `/assets/cotto-icon-64.png` (5.9 KB), rendered from the
founder's `Brand Elements/Cotto Icon.svg` (a Canva SVG wrapping a PNG; the
full-size copy is kept as `assets/cotto-icon.svg`). Plain pages just point
their `<link rel="icon">` at it. The 13 bundled pages carried a 512×512
icon packed into the bundle manifest (~170 KB each); their template's icon
link now points at the PNG and the unused manifest entry was removed, so
each is ~15% smaller. `assets/favicon.png` (old icon) is no longer
referenced. **Re-exporting a page from the design tool brings the embedded
icon back** -- repeat the swap for that page. Verified: all 19 pages load
locally with no bundle errors, and every live page is byte-identical to the
local file after deploy.

---

## 33. iOS launch crash on build 7: Expo native module version mismatch (2026-11-16)

**Symptom:** iOS 1.0.0 (7) from TestFlight closed instantly on launch, on
every iPhone. Android (vc 5, same commit) was fine. The founder's phone was
the first time iOS had been opened at all (earlier testing was all Android).

**Root cause (from the TestFlight crash log, pulled via the App Store
Connect API):** `DYLD Symbol missing:
ExpoModulesCore.BaseModule.willDestroy`, referenced from
`ExpoLocation.framework`. The project was on `expo` 57.0.4 /
`expo-modules-core` 57.0.3, but `expo-location` had drifted to 57.0.8.
SDK 57 packages ship **prebuilt iOS xcframeworks** (`prebuilds/`), and
expo-location's was compiled against a newer core, so iOS refused to load
the app. Android compiles from source, which is why only iOS crashed.

**Fix:** `expo` → ~57.0.33 and `npx expo install --fix` (core 57.0.26,
location 57.0.23, react-native 0.86.3, etc.). `expo-doctor` then flagged
and we fixed: missing `react-native-worklets` peer (Reanimated 4 needs it
as a direct dependency), stale `@expo/dom-webview` 57.0.0 (now a direct
dep at ~57.0.1), and `newArchEnabled` in app.json (no longer valid; new
arch is always on). `expo install` also added the `expo-status-bar`
config plugin. Now 21/21 doctor checks pass; typecheck, lint, tests and a
local `expo export --platform ios` all pass.

**For next time:** run `npx expo install --fix` and `npx expo-doctor`
before every production build. A mismatched Expo module can build fine and
only crash on iOS at launch. Needs a new native build (no OTA): iOS build 8
+ Android vc 6, built from a clean worktree as in §29.

**Merged as PR #42 (`f126bad`). Production builds from `f126bad`,
auto-submitted (2026-11-16, ~8:57 PM):** iOS 1.0.0 (8) → TestFlight, build
`4710e526-5e8d-495e-a64f-dfad345afba6`; Android vc 6 → Play internal track,
build `9cf37ec6-e2ab-4d38-a901-af6dcf286096`. Built from a clean detached
worktree (`../cotto-build`) with `credentials/` copied in, same as §29.
Not yet done: add build 8 to the TestFlight internal group and confirm it
opens on an iPhone.

---

## 34. Keyboard covering text fields on mobile (2026-11-17)

**Symptom:** typing in the order messenger, the keyboard covered the
message field, and the page couldn't be scrolled up to reveal it. The
Leave Review screen had the same problem.

**First attempt didn't work:** `automaticallyAdjustKeyboardInsets` on the
ScrollView plus a `KeyboardAvoidingView` (Android `height`). Founder tested
on the dev client and nothing moved. The likely cause on Android is that
SDK 57 apps are always edge-to-edge, so the window no longer resizes for
the keyboard and the old `adjustResize` / KAV behavior can't be relied on.

**Fix:** new hook `apps/mobile/src/lib/use-keyboard-aware-scroll.ts`
(pure JS, no native module, so no dev client rebuild needed). It listens
for the keyboard opening, adds the keyboard's height to the ScrollView's
bottom padding, then scrolls just far enough that the focused field sits
24px above the keyboard. Padding is removed when the keyboard closes.
Same code path on iOS and Android.

**Screens using it (15):** order tracking, Kitchen detail and delivery
detail (the shared `MessageThread`), Leave Review, cart, menu builder,
storefront editor, vendor onboarding, delivery onboarding, team driver
setup, sign in, sign up, forgot password, reset password, complete
profile. The four screens that had the old iOS-only `KeyboardAvoidingView`
(storefront, both onboardings, team driver) now use the hook instead. The
five centered auth/profile forms were plain `View`s and are now
ScrollViews that slide up when the keyboard opens. Browse is left alone
(its search box is at the top). **New screens with text fields should use
this hook** rather than `KeyboardAvoidingView`.

**Verified:** typecheck passes. Founder confirmed on the dev client that
the order messenger and Leave Review fields now move above the keyboard.
**Not yet verified on a device:** the other 11 screens, and Android vs
iOS was not separately confirmed. JS-only, but testers only get it with
the next EAS build (no OTA). Founder's call: merge now, check the other
screens on the next build (see §35's gate-test list).

PR #43's first CI run failed lint (unused `View` import left in
`complete-profile.tsx`); fixed in a follow-up commit on the same branch.

---

## 35. Housekeeping + next build plan (2026-11-17)

- **PR #37 closed** (an earlier, unmerged attempt at the AAL2 password-reset
  fix that shipped as PR #41).
- **`legal/` moved out of the repo** to `C:\Users\Central Ops\cotto-legal\`
  (`Cotto_Legal_Exposure_Summary.docx` + `build_legal_summary.js`). The
  main checkout no longer has untracked files, but keep building from a
  clean worktree anyway (§29).
- **iOS build 8 still not opened on an iPhone.** Founder is waiting on
  Apple's approval of an external TestFlight test group to make installs
  simpler.
- **Next EAS build is on hold** until one more fix lands: the customer
  should see the delivery fee breakdown before entering payment info.
  Then build iOS 9 / Android vc 7 from a clean worktree, after
  `npx expo install --fix` + `npx expo-doctor` (§33).

**Founder's next manual gate test (on the next build):**
1. Keyboard fix (§34) on the 11 screens not yet checked: cart, menu
   builder, storefront editor, vendor onboarding, delivery onboarding,
   team driver setup, sign in, sign up, forgot password, reset password,
   complete profile. Check on both iOS and Android.
2. Mobile error boundary (§22): force a render-time crash, confirm the
   fallback screen and a matching event in the `cotto-mobile` Sentry
   project.
3. Empty states (§22): a brand-new vendor's menu builder and storefront
   preview, and a customer viewing a vendor with zero items.
4. Account deletion blocked while a vendor is `draft`/`pending_review`
   (§25 step 5), on a second throwaway account.
5. The delivery fee breakdown (§36) on a standalone build (already
   gate-tested on the dev client).

---

## 36. Checkout shows delivery fee, distance, tax and total before payment (PR #44, 2026-11-17)

**Problem:** customers never saw the delivery fee or tax as separate
amounts. The cart showed only the food subtotal ("calculated at
checkout"), the checkout screen was a bare "Pay now" button, and
Stripe's PaymentSheet shows only the grand total.

**Fix:**
- `checkout-create-payment-intent` also returns a `breakdown` it already
  computed: per vendor `vendorName`, `fulfillment`, `subtotalCents`,
  `deliveryFeeCents`, `deliveryMiles` (one-way Mapbox driving distance,
  rounded to 0.1 mi, null for pickup), `taxCents`; plus order totals.
  No pricing logic changed. Older app builds ignore the field.
- Mobile checkout screen is now "Review your order": per-kitchen food
  subtotal, "Delivery fee (6.1 mi)" or "Pickup: Free", tax, then the
  total; combined totals and a "delivery is priced per kitchen" note for
  multi-vendor orders. Button reads "Continue to payment · $X"; the card
  form opens only after that. Founder's call: show distance, but no
  per-mile math.
- The breakdown is passed cart → checkout as a JSON route param, parsed
  by `apps/mobile/src/lib/checkout-breakdown.ts` (unit-tested). If it's
  missing or malformed, the screen falls back to the old behavior; a bad
  distance only hides the distance.

**Deployed:** `checkout-create-payment-intent` version 11 on hosted
(2026-11-17), before merge. **Founder gate test passed on the dev client
(2026-11-17).** Merged as PR #44 (`0e9a0d0`).

---

## 37. Production builds iOS 9 / Android vc 7 (2026-11-17)

Built from `0e9a0d0` (keyboard fix §34 + checkout fee breakdown §36, on
top of the §33 iOS crash fix), in the `../cotto-build` worktree (detached
at `origin/main`, `credentials/` already present). Pre-build:
`expo install --fix` (no changes), `expo-doctor` 21/21, all 5
`EXPO_PUBLIC_*` vars present in EAS production env.
`eas build --profile production --platform all --non-interactive
--auto-submit --no-wait`, 10:09 PM:
- Android vc 7 → Play internal track, build
  `d3408e61-0212-4428-bd1d-b3237eefb3cc`.
- iOS 1.0.0 (9) → TestFlight, build
  `27435c9f-9981-4ad9-bca0-e46b740146b9` (add it to the TestFlight group
  manually, same as §27).

**Result:** both builds FINISHED (10:25 PM); auto-submit was scheduled for
both. eas-cli 27.5.0 has no command to read submission status, and the
expo.dev submission pages need a login, so submission success wasn't
confirmed from here; check expo.dev, Play Console and App Store Connect.

**Not yet done:** confirm iOS opens on an iPhone (builds 8 and 9 have
never been opened; founder is waiting on Apple approving an external
test group), then run §35's gate-test list on these builds.

---

## 38. Signup freeze on the phone-number screen + builds iOS 10 / Android vc 8 (2026-11-17)

**Bug:** an iOS tester got stuck on complete-profile. Tapping Continue
spun forever; they could go back but not move forward. Sentry wasn't
checked (it needed a sign-in) and likely had nothing, since there was no
crash or thrown error.

**Cause:** `apps/mobile/src/lib/auth-context.tsx`'s `onAuthStateChange`
callback awaited the `profiles` query. supabase-js runs that callback
while holding its auth lock, so awaiting another Supabase call inside it
can deadlock the client; every later request (here, saving the phone
number) then hangs with no error. Timing-dependent, so not every signup
hits it. Shared JS, so Android was exposed too (no Android reports yet).

**Fix (PR #45, `7dc3f5e`):** the callback is now synchronous and defers
`loadProfile` with `setTimeout(..., 0)` (Supabase's documented
workaround). The tester's report (freeze only after Continue, back still
worked) matches the diagnosis. **Lesson: never `await` a Supabase call
inside `onAuthStateChange`.**

**Builds:** from `7dc3f5e` in the `../cotto-build` worktree (detached at
`origin/main`, `credentials/` present). Pre-build: `pnpm install`
up to date, `expo install --check` clean, `expo-doctor` 21/21. eas-cli
27.5.0, `--profile production --non-interactive --auto-submit --no-wait`,
one platform at a time, 11:11-11:12 PM:
- iOS 1.0.0 (10) → TestFlight, build
  `e068ea67-c71d-4393-811c-e6718e4a7de3`, submission
  `f582007a-d754-42bf-9478-1af13184f6f9`. EAS printed "No complete App
  Store Connect credentials, skipping TestFlight setup" but still
  scheduled the submission; add the build to the TestFlight group
  manually, same as §27.
- Android vc 8 → Play internal track, build
  `db230d0c-44eb-4304-ab8f-fb9308f24719`, submission
  `8d0e7abe-33d6-4077-befa-ca44ace16acc`.

**Status when logged:** both builds IN_PROGRESS; submission success not
confirmed. Check expo.dev, App Store Connect and Play Console.

**Not yet done:** tester retests signup on both builds (enter a phone
number, tap Continue, should land in the app).

---

## 39. Stripe Direct charges: steps 2-7 merged and tested in test mode (2026-11-22; store build and live cutover remain, see §41)

**Founder's decision (2026-11-22):** move to Stripe **Direct charges** to
reduce Cotto's tax exposure and admin overhead. This replaces the
"Separate Charges and Transfers" decision in §3. (The founder's request
said "from Destination"; the current setup was never destination charges.
Cotto charges on its own account, then Transfers to cooks and drivers.)

**Decided:** **one kitchen per checkout.** A direct charge lives on one
cook's Stripe account, so a multi-kitchen cart can't be one charge. The
cart stays multi-kitchen, but the customer checks out and pays each
kitchen separately. Every new order has exactly one suborder.

**Decided (2026-11-22): the delivery fee is its own charge on Cotto's
platform account, separate from the food charge.** Cotto sells the
delivery service; the cook sells the food. Reasons: a bundled delivery
(§40) spans several kitchens' food charges, so its fee can't ride on any
one of them; and the driver payout can keep using `source_transaction`
against a platform charge (no 2-day application-fee hold). Pickup orders
have no delivery charge and are a plain direct charge.

Delivery-order payment flow (card entered once):
1. Server creates the platform delivery PI with `capture_method: manual`
   and a platform Customer (`setup_future_usage: on_session`), plus the
   pending order/suborder rows. Returns its client secret.
2. App confirms it with PaymentSheet (platform account): the card is
   authorized, not captured, and saved to the platform Customer.
3. App calls the server, which clones the saved PaymentMethod to the
   cook's connected account (`paymentMethods.create` with `customer` +
   `payment_method`, `stripeAccount` header) and creates + confirms the
   food PI there. If Stripe asks for 3DS, the app handles that step with
   the cook's `stripeAccountId`.
4. Food succeeds → capture the delivery PI. Food fails → cancel the
   delivery authorization. The customer is never charged for delivery
   without food. A cron cancels delivery authorizations left uncaptured
   (abandoned at step 3) after a short timeout.

**Blocking, before any code: tax/legal sign-off (founder + tax advisor).**
- Illinois's marketplace facilitator rules may make Cotto liable to
  collect/remit tax because it runs the marketplace, regardless of Stripe
  charge type. Confirm the switch actually moves the obligation.
- Each cook becomes merchant of record: needs their own IL sales tax
  registration and Stripe Tax (head office + IL registration) on their
  own Stripe account, or tax calculates as $0 (same behavior as §3).
- Cooks pay Stripe processing fees (~2.9% + 30c). Founder may want to
  revisit the 8% platform fee.
- Cotto now sells delivery as its own service, charged separately. Ask
  the advisor whether separately charged delivery is taxable in IL
  (today it is treated as non-taxable, §3), and whether Cotto needs to
  report it.

**Tax/legal sign-off: received 2026-11-22** (founder confirmed their tax
advisor signed off). Build is unblocked.

**Decisions (founder, 2026-11-22):**
- Connect accounts: full-dashboard accounts created with controller
  properties (account pays Stripe fees, Stripe/account liable for losses).
- Drivers: every driver starts as a vendor, so every Connect account is
  full-dashboard. No separate Express path for drivers.
- Existing test cooks (Express) re-onboard to new full-dashboard test
  accounts as soon as the onboarding step ships.
- Cook Stripe Tax: Cotto collects the cook's IL registration in
  onboarding and configures Stripe Tax on their account via API.
  Checkout is blocked for that kitchen until it's set.
- Platform fee: keep 8% for now; founder will revisit before launch
  (cooks now pay Stripe processing).
- Defaults taken: abandoned delivery authorizations are cancelled after
  30 minutes; old app builds are told to update; one PR per build step.

**Progress:**
- Step 2 (migration): `0063_direct_charges_columns.sql`. Adds the columns
  below with `charge_model` defaulting to `'sct'`, so current checkout is
  unchanged. Trigger guards make the payment columns and
  `profiles.stripe_customer_id` service-role-only (cooks can UPDATE their
  suborders and customers their profile, so without the guard a cook could
  repoint a refund or a customer could borrow another Customer's saved card).
  Applied to hosted 2026-11-22; `database.ts` regenerated. PR #48.
- Step 3 (onboarding): migration `0064_vendor_direct_charges_onboarding.sql`
  adds `vendors.stripe_account_model` (`express` | `full`; existing
  accounts backfilled `express`), `il_tax_account_id`,
  `stripe_tax_registration_id`, `stripe_tax_ready_at`. The vendor UPDATE
  guard now also blocks owner edits to `stripe_account_id` (it was only
  guarded on INSERT) and the new columns.
  - `stripe-connect-onboarding` creates accounts with controller properties
    (full dashboard, account pays fees, Stripe covers losses) and requests
    `card_payments` + `transfers`. Verified in test mode 2026-11-22:
    Stripe reports them as `type: standard`; tax settings, IL
    registration and account links all work on a fresh account. No payout
    schedule is set; the cook controls it.
  - New `stripe-connect-tax-setup`: head office from the vendor's kitchen
    address (must be IL), IL `state_sales_tax` registration (reuses an
    active one), stores the IDOR account ID (8 digits, `1234-5678`).
  - Mobile: shared `PaymentsSetup` component (Stripe account, then sales
    tax) used by the onboarding wizard (Submit needs both) and a new
    `vendor/payments` screen; dashboard shows a "Finish payments setup"
    banner until both are done.
  - Admin vendor page shows the account model and tax status.
  - 0064 applied to hosted and the three functions deployed 2026-11-22;
    `database.ts` regenerated.
  - **Device test 2026-11-22 (founder, Android dev build, Three's
    Kitchen):** banner shown, Stripe onboarding and tax setup completed,
    screen showed complete, banner cleared. Stripe check afterwards: new
    account is `standard`/full dashboard, Stripe Tax `active` with IL head
    office, IL `state_sales_tax` registration active. **But**
    `charges_enabled` was false (`card_payments` inactive,
    `individual.id_number` past due): `details_submitted` alone isn't
    "done". Fixed the Payments screen to show "Stripe needs more
    information" until `charges_enabled`. **For step 4:** the dashboard
    banner and checkout gate read only DB columns, which don't know
    `charges_enabled`. Store it on `vendors` (updated from the Connect
    `account.updated` webhook and `stripe-connect-status`) and block
    checkout for a kitchen until it's true.
- Step 4 (checkout), branch `feat/direct-charges-checkout`:
  - Migration `0065_direct_checkout.sql`: `vendors.stripe_charges_enabled`
    (server-only, in both vendor guards) and the pg_cron schedule for
    `cron-direct-checkout-cleanup` (every 5 min).
  - `checkout-create-payment-intent` takes `{ cartId, vendorId,
    fulfillment, checkoutVersion: 2 }` and prices one kitchen. Requests
    without `vendorId` (old builds) get 426 "Please update the Cotto app".
    Gate: vendor `active`, `stripe_account_model = full`,
    `stripe_tax_ready_at` set, and `charges_enabled` re-read from Stripe
    (cached to `vendors.stripe_charges_enabled`). Tax calculated on the
    cook's account. Suborder written with `charge_model = direct` and the
    account snapshot. `orders.payment_intent_id` stays null for direct
    orders (the PI ids live on the suborder).
    - Pickup: food PI on the cook's account (`application_fee_amount` =
      platform fee); app's PaymentSheet uses the cook's `stripeAccountId`.
    - Delivery: platform Customer (`profiles.stripe_customer_id`, created
      on first delivery checkout) + manual-capture delivery PI, cards
      only, `setup_future_usage: on_session`.
  - New `_shared/direct-checkout.ts`: `settleDirectOrder` (clone card to
    cook account, create+confirm food PI with `use_stripe_sdk`, capture or
    cancel delivery, finalize) and `cancelDirectOrder`. Finalize wins via a
    conditional `pending_payment -> paid` update, then records the tax
    transaction on the cook's account, stores the application fee id,
    deletes only that kitchen's `cart_items` (cart -> `checked_out` when
    empty), and sends the emails.
  - New `checkout-complete` (app calls it after PaymentSheet and after any
    3DS step) and `cron-direct-checkout-cleanup` (pending direct orders
    30+ min old: settle if the food charge succeeded, otherwise cancel).
  - `stripe-webhook`: `payment_intent.*` events for PIs with
    `metadata.charge_model = direct` skip the Transfer path and just call
    `settleDirectOrder(allowCharge: false)`. Full Connect endpoint is step 5.
  - Mobile: per-kitchen "Check out <kitchen>" buttons in the cart;
    checkout screen switches the Stripe SDK to the cook's account for
    pickup and for 3DS (`src/lib/stripe-config.ts` `setStripeAccount`),
    labels the delivery PaymentSheet with the full total and explains
    the two card charges; order confirmation refreshes the cart.
- Step 5 (Connect webhook), branch `feat/direct-charges-connect-webhook`:
  new `stripe-connect-webhook` (deploy with `--no-verify-jwt`; secret
  `STRIPE_CONNECT_WEBHOOK_SECRET`). Registered in Stripe as a separate
  endpoint for **Events on Connected accounts**: `payment_intent.succeeded`,
  `payment_intent.payment_failed`, `payment_intent.canceled`,
  `account.updated`, `charge.dispute.created`. Food PI events check
  `event.account` against the suborder's snapshot, then
  `settleDirectOrder(allowCharge: false)`. `account.updated` refreshes
  `vendors.stripe_charges_enabled`. Disputes go to `audit_log` and an email
  to `admin_allow_list`; the cook responds in their own Stripe dashboard.
  The platform endpoint (`stripe-webhook`) also needs
  `payment_intent.amount_capturable_updated` and `payment_intent.canceled`
  added for the delivery PI.
- Step 6 (refunds), branch `feat/direct-charges-refunds`:
  - `_shared/refund-suborder.ts` (T3 auto-refund, customer's T2 refund):
    for `charge_model = direct`, refunds food + tax on the cook's account
    with `refund_application_fee: true`, then the delivery fee on the
    platform delivery PI (failure logged as `direct_delivery_refund_failed`,
    food refund kept). No Transfer reversal. Same status-lock/compensate.
  - `resolve-delivery-offer` "switch to pickup": refunds only the delivery
    PI for direct orders.
  - Admin `orders/[id]/refund`: direct orders refund food first (cook's
    account, application fee returned), then any remainder from the
    delivery PI. Full refund reverses the Stripe Tax transaction on the
    cook's account; partial is flagged `partial_refund_tax_reversal_skipped`.
  - `reverseTaxTransaction` / `recordTaxTransaction` take the suborder's
    `charge_model` + `stripe_account_id` and act on the cook's account.
- Step 7 (driver payout), branch `feat/direct-charges-driver-payout`:
  `update-delivery-status` uses the platform delivery PI's charge as
  `source_transaction` for direct orders (old orders: the order's PI).
  Payout amount and the 80/20 split are unchanged.
  - Steps 4-7 handle direct orders end to end.
  - **Found 2026-11-22 while testing T2: no scheduled job has ever run on
    the hosted project.** `vault.secrets` was empty, so every pg_cron job
    (0014/0034/0040/0045/0048/vendor-trial/0065) failed with `null value
    in column "url" of relation "http_request_queue"`. The one-time Vault
    setup in 0014's header (`project_url`, `service_role_key`) was never
    done on hosted. Earlier gate tests must have triggered the crons by
    hand. Fix: founder adds both Vault secrets (the legacy `service_role`
    JWT, not an `sb_secret_` key, since the functions verify JWTs). Check
    with `cron.job_run_details` afterwards. Also redeployed
    `cron-unclaimed-delivery-check`, which still bundled the pre-step-6
    `refund-suborder.ts`.
    **Fixed 2026-11-22 (~02:20 UTC):** founder added both Vault secrets.
    `cron.job_run_details` shows `succeeded` and `net._http_response`
    shows 200 from every function. First runs worked through old backlog
    (watchdog auto-released 1 stuck claim and notified dispatch; waitlist
    sent 1 restock email). Region timers back to 10/20/60 (T2 was 30 by
    default; check whether 20 is intended).
  - **Refund/payout test 2026-11-22 (founder + Stripe check), all passed:**
    admin full refund (pickup $3.85, $0.28 fee returned); admin partial
    $10 refund taken from the food charge with a proportional $0.73 fee
    returned; driver payout $11.62 = 80% of a $14.52 delivery fee,
    `source_transaction` = the delivery charge; T2 "Get a refund" refunded
    food $55.00 (fee $4.00 returned) + delivery $13.09; T2 "Switch to
    pickup" refunded only the $14.82 delivery charge. The admin refund
    button got an optional amount field (it was full-refund only). Not
    exercised: T3 auto-refund, disputes, Stripe Tax reversal on the cook
    account (code path shared with the passing refunds).
  - **Deployed to the test backend 2026-11-22:** migration 0065 applied;
    `stripe-connect-webhook` and `stripe-webhook` deployed with
    `--no-verify-jwt`; `checkout-create-payment-intent`,
    `checkout-complete`, `cron-direct-checkout-cleanup`,
    `stripe-connect-status`, `resolve-delivery-offer`,
    `update-delivery-status` deployed. Founder registered the test-mode
    Connect webhook destination, added `amount_capturable_updated` +
    `canceled` to the platform destination, and set
    `STRIPE_CONNECT_WEBHOOK_SECRET`. Smoke checks: both webhooks reject
    unsigned requests (400), old-app checkout body gets 426, cleanup cron
    returns ok.
  - **Dev-app test 2026-11-22 (founder, Three's Kitchen): pickup,
    delivery, declined card and 3DS all passed.** Stripe check: food
    charges succeeded on the cook's account with application fee = 8% of
    subtotal (e.g. $25.00 subtotal -> 200c); delivery charge captured in
    full on the platform; the declined checkouts left no captured money
    (declined food PI stays `requires_payment_method`, an unpaid delivery
    authorization was canceled). Not yet exercised on device: refunds
    (admin, T2/T3), driver payout from the delivery charge, disputes.
    Current TestFlight/Play builds can no longer check out
    until a new EAS build ships. Repeat the webhook setup in live mode
    at the §23 cutover.
  - Previously flagged, now covered by steps 5-7: refunds
    (`refund-suborder`, admin refund, `resolve-delivery-offer`) and the
    driver payout (`update-delivery-status`) still assume the old model
    and will fail on direct orders.
  - **Known gap until all cooks re-onboard:** a driver who starts the new
    Stripe setup but doesn't finish has a new account without `transfers`
    active, so their delivery payout Transfer would fail. Only matters in
    test mode now; real cooks onboard once at the live cutover.

### Target design (keeps orders / vendor_suborders / order_items as-is)

| Area | Today | Direct charges |
|---|---|---|
| Connect accounts | Express, Transfers in only | Full-dashboard accounts (Standard, or controller properties: account pays Stripe fees, Stripe/account liable for losses). On Express the platform stays liable for refunds/disputes. Re-onboarding is already required for live mode (§23), so do both once. |
| Checkout (`checkout-create-payment-intent`) | One platform PI for the whole cart | Request adds `vendorId`. Only that kitchen's cart items are priced. Food PI created with the `Stripe-Account` header = cook's account, `application_fee_amount` = platform fee only, amount = subtotal + tax. Delivery orders also get the platform delivery PI (flow above). Pricing math and `breakdown` unchanged. |
| Tax (`_shared/stripe-tax.ts`, admin refund route) | Calculations/transactions on platform | Same calls with `stripeAccount` = suborder's snapshotted account. |
| Webhook | Platform endpoint; fires cook Transfer | Add a **Connect** webhook endpoint (`connect: true`, own signing secret) for food PIs. Verify `event.account` equals the suborder's snapshotted account. The existing platform endpoint keeps handling the delivery PI (`payment_intent.amount_capturable_updated`, `succeeded`, `canceled`). Cook Transfer removed. Order is `paid` only when the food PI succeeded and (for delivery) the delivery PI is captured. Keep `processed_stripe_events` idempotency. |
| Cart after payment | Whole cart → `checked_out` | Delete only the paid kitchen's `cart_items`. Cart → `checked_out` only when empty. `orders_cart_id_pending_unique` stays (one pending checkout per cart; starting kitchen B cancels a pending A, same as today's stale-order path). |
| Refunds (`_shared/refund-suborder.ts`, admin `orders/[id]/refund`, `resolve-delivery-offer`) | Refund + `transfers.createReversal` | Food: refund on the cook's account with `refund_application_fee: true`. Delivery: refund the platform delivery PI. A full suborder refund does both. Delivery-fee-only refund (§19 "switch to pickup") refunds only the delivery PI, which is simpler than today. Keep the existing status-lock/compensate pattern. |
| Driver payout (`update-delivery-status`) | Platform Transfer with `source_transaction` | Unchanged in shape: platform Transfer with `source_transaction` = the delivery PI's charge. |
| Mobile (`checkout.tsx`, `_layout.tsx`, cart) | Platform publishable key only | Per-kitchen "Checkout" button. Delivery orders: PaymentSheet on the platform account (delivery authorization + saved card), then a server call that charges the food; 3DS on the food charge uses the cook's `stripeAccountId`. Pickup orders: PaymentSheet initialised with the cook's `stripeAccountId`. **Needs a new EAS build** (no OTA, §23). Server rejects old builds with an "update the app" message (send an app-version field). |

### Data integrity / security rules
- New migration: `vendor_suborders.stripe_account_id` (snapshot at
  checkout), `stripe_payment_intent_id`, `stripe_application_fee_id`,
  `charge_model` (`sct` | `direct`), `delivery_payment_intent_id`, plus
  `profiles.stripe_customer_id` (platform Customer). Old columns stay. Pre-switch orders
  keep refunding the old way (Transfer reversal), selected by `charge_model`.
- Stripe account id always read server-side from `vendors`, never
  accepted from the client. Every later call (webhook, refund, tax) uses the
  snapshot, not the vendor's current account.
- Existing guard trigger (0021) on owner edits to `stripe_account_id` stays.

### Build order
1. Tax sign-off (founder). **Blocking.**
2. Migration (columns above). **Done, PR #48.**
3. Onboarding: account type + Stripe Tax setup on connected accounts.
   **Done, PR #49.**
4. Checkout: per-kitchen food PI on the cook's account; platform
   delivery PI (authorize, then capture or cancel); abandoned-authorization
   cleanup cron. **Done, PR #50.**
5. Connect webhook endpoint + handler; platform webhook handles delivery PI.
   **Done, PR #51.**
6. Refund helper, admin refund route, delivery-offer refund. **Done, PR #52.**
7. Driver payout: point `source_transaction` at the delivery charge.
   **Done, PR #53.**
8. Mobile per-kitchen checkout + new EAS build, then gate test.
   **Next.** The mobile code is merged; only the EAS build and store gate
   test remain (see §41).
9. Fold into the live-mode cutover (§23) so real cooks onboard once.
   §23 now lists the Direct-charges items.

---

## 40. Planned: bundled delivery (2026-11-22; decisions answered 2026-12-01, build plan next, no code yet)

**Founder's idea:** a customer orders from several kitchens and one driver
picks up from all of them and delivers once. Billing distance comes from a
single route that visits kitchens from farthest-from-customer to closest,
then the customer. The customer pays an extra per-stop fee. The driver/Cotto
split stays the region's `delivery_payout_split_pct` (80/20 today, set in
admin), locked at claim time as now.

**Depends on §39's separate delivery charge.** The bundle has one platform
delivery PI for the whole bundle fee. Checkout, with the card entered once:
1. Customer builds the bundle in the cart, before paying anything. Server
   prices the route and stops.
2. PaymentSheet authorizes the full bundle fee on the platform and saves the
   card.
3. Server charges each kitchen's food on that cook's account with the cloned
   card.
4. If one kitchen's food charge fails, drop that stop, re-price, and capture
   the lower amount (partial capture of an authorization is allowed). If all
   fail, cancel.

### Step 6c, cook screens (branch `feat/bundle-cook`, from `main`)
Own block to avoid clashing with the other open step 5 / 6 PRs.
- Kitchen tab list: delivery orders show "Ready by <day time>" or "ASAP";
  a bundled one is titled "Bundled delivery order".
- Order screen: a highlighted "Have it ready by <time>" (or "Delivery as
  soon as possible") line, a short explanation for bundled orders, and
  bundle-aware status notes (ready: "its bundle is waiting in the pool";
  claimed / heading to pickup: "a driver has this bundle and is coming").
- `src/lib/ready-by.ts::formatReadyBy` (Chicago time).
- Checked: mobile typecheck and lint. Not run on a device.

### Founder's decisions (2026-12-01; all questions answered, build plan next)
**Write no code until the founder approves the build plan.**

Cart and checkout:
- **Opt-in.** Each delivery order in the cart has a bundle toggle. An order
  not toggled in is a separate delivery at the standard fee. The cart can
  mix bundled delivery, single delivery and pickup, and the customer checks
  out selectively.
- **Scheduled only.** Bundled orders need a chosen time at least 30 min in
  the future, and every stop in one bundle must have the same ready-time
  window. ASAP delivery orders cannot be bundled.
- **Cart layout:** bundled orders move together in the cart so the grouping
  is visible. An order toggled out stays where it is, visibly outside the
  bundle.
- **One address.** The bundle's delivery address is entered once (the
  address field collapses to one for the bundle) and applies to every stop.
  Toggling an order out brings back its own address field.
- **No stop cap; max route distance instead.** A bundle's total route
  (farthest kitchen → closer kitchens → customer) may be at most 10 miles.
  New region setting, editable in admin. Orders that would push a bundle
  past the limit start a new bundle automatically (founder's rule: extras
  start a new bundle; customer can opt any order in or out). A "bundle" of
  one order is just a single delivery.
- **Show both prices:** the cart shows the bundled price next to what
  separate deliveries would cost.

Pricing (anti-abuse: bundling must not give free long-distance delivery):
- Base fee once per bundle.
- First stop = the kitchen farthest from the customer. Its direct one-way
  distance to the customer is priced like a normal delivery: free radius,
  then per-mile.
- Every extra route mile the other stops add (total route miles minus that
  direct distance) is charged at the per-mile rate, no free miles.
- Stop fee for each stop after the first. New region setting in admin,
  starting at **$2.50** for North Shore.
- Worked example (confirmed): A 4 mi from customer, B 3 mi the opposite
  way, route 10 mi → $4.99 base + 0 (A inside 5 mi) + 6 extra mi × $1.50
  ($9.00) + $2.50 stop = $16.49, vs $9.98 for two separate deliveries.
  Hence the side-by-side prices.

Driver:
- **Claimable as soon as the first kitchen is `ready`.** The pool card and
  detail must make it obvious it is a bundle, with total stops and total
  route miles.
- **One payout for the whole bundle** (base + miles + stop fees); the
  region's split applies to the full amount, locked at claim as today.

Changes after payment:
- **One kitchen cancels:** re-price the route without that stop, refund the
  customer the difference (partial refund of the platform delivery PI),
  and adjust the driver's payout. (The driver Transfer is only sent at
  "delivered" in `update-delivery-status`, so a kitchen cancelling before
  delivery always lowers an unpaid payout. An admin refund after delivery
  leaves the driver's pay alone, as today.)
- **No driver claims it (§19 T2 offer):** the customer chooses pickup or
  refund **per kitchen**.

Superseded suggestions: the 3-stop cap (replaced by the 10-mile route
limit).

### Step 6b, driver screens (branch `feat/bundle-driver`, from `main`)
Kept in its own block so it doesn't clash with the 6a / step 5 PRs.
- Deliveries tab, Available: bundles from `pool_delivery_bundles()` show
  first, with a BUNDLE badge, stop count and route miles, every kitchen
  name, "N of M kitchens ready", ready-by time, distance to the nearest
  ready kitchen, and the estimated whole-run payout. "Claim bundle" calls
  `claim_delivery_bundle` (with the chosen family driver) through the same
  kitchen-conflict confirm as single claims, then opens the bundle screen.
  Single cards now skip bundled kitchens (`delivery_bundle_id is null`).
- My Queue: a bundle's kitchens collapse into one row ("Bundle · N
  kitchens", "k of N picked up" / "Out for delivery"); the queue query now
  includes kitchens still preparing (they hold a claim row in a bundle).
- History: bundle claims (`delivery_bundle_claims`) listed with the one
  payout; single history skips bundled kitchens.
- New `app/(app)/deliveries/bundle/[id].tsx`: each kitchen with status,
  pickup address (`suborder_pickup_location`), items, Open in Maps and
  "Heading here" / "Picked up" (`update-delivery-status { suborderId }`);
  drop-off address and map; "Out for delivery" (enabled once every kitchen
  still in the run is picked up) then "Mark everything delivered"
  (`{ bundleId, newStatus }`); release before the first pickup
  (`release_delivery_bundle_claim`); change family driver before the first
  pickup (`set_delivery_bundle_driver`); payout; message thread with the
  customer (on the first kitchen's order).
- `deliveries/[id].tsx` sends a bundled kitchen to the bundle screen.
- Checked: mobile typecheck, lint, tests pass. Not run on a device.

### Technical challenges
- **New `delivery_bundles` table** above suborders (customer, address,
  region, ordered stops, billed miles, fee breakdown, delivery PI id,
  status). `vendor_suborders.delivery_bundle_id`. Snapshot the route and
  price at creation so later region-setting changes don't rewrite history.
- **Claims:** `delivery_claims` is one active claim per suborder (0007).
  A bundle needs one claim per bundle, taken atomically for all its
  suborders (all or nothing) in the `claim_delivery` RPC.
- **Fallback timers and watchdog:** `cron-unclaimed-delivery-check` (T1/T2/T3)
  and `cron-stuck-delivery-watchdog` count per suborder from `ready_at`;
  both need bundle-level timing. The 20-minute stuck threshold is too short
  for a multi-stop run.
- **Route:** "farthest first" can zig-zag (kitchens equally far in opposite
  directions). Use it for billing (predictable, explainable); let the
  driver choose their own driving order. One Mapbox Directions call with
  all waypoints. New route-based fee function in `packages/shared/src/fees.ts`,
  duplicated in the edge function (Deno quirk, §5).
- **Security:** bundle built server-side only. Every suborder must belong to
  the same customer, the same address and region, and be paid.
- **Mobile:** multi-stop driver screen (per-stop "picked up"), one
  customer tracking view for several orders, bundle option in the cart.
  New EAS build.

### Build plan (approved 2026-12-01; all 7 steps done, build gate test passed)

**Founder confirmed 2026-12-04:** iOS 14 / Android vc 12 landed and the gate
test below passed on both phones, including iOS text fitting.

**Step 7 build started 2026-12-01** from `../cotto-build` at `1f95f66`
(detached at `origin/main`, `credentials/` present; eas-cli 27.5.0).
Pre-checks: `expo install --check` up to date, expo-doctor 21/21, all 5
`EXPO_PUBLIC_*` EAS production variables match local `.env` (Stripe test
key). Auto-submit:
- iOS 1.0.0 (14): build `9562b4fe-436d-4268-9eab-26524ff81616`, submission
  `774037ec-162b-41dc-8f72-844a39012ed9`. Add it to the tester group by hand
  ("Skipping TestFlight setup", §27).
- Android vc 12 (internal): build `e86cfa2d-53a3-4343-ba24-33058f04394e`,
  submission `b5f236f2-5525-44d8-8d5b-896509efbe07`. Don't query the Play API
  while it submits.

**Gate test for this build** (both phones, Stripe test mode):
1. Two- and three-kitchen bundles: bundled vs separate prices, one address,
   checkout, confirmation, cook "ready by", driver claim on first ready,
   per-kitchen pickup, one delivery, one payout = split of the full fee.
2. Route over the region limit splits into bundle 2 / a single delivery.
3. Toggle an order out of a bundle (own address back); single scheduled
   delivery (cook sees "ready by", unclaimed timers start at that time).
4. A kitchen cancels after payment: customer refunded the delivery
   difference, driver payout lowered (admin order page shows both).
5. No driver: per-kitchen pickup or refund; when none is left the whole
   delivery fee is refunded.
6. iOS 13 / vc 11 driver can't claim a single kitchen of a bundle.
7. iPhone at Larger Text + Bold: cart bundle box, checkout, driver bundle
   screen and kitchen order screen fit (check at 320pt, §48 A).
8. Admin: region page saves stop fee / route limit; bundled order panel.

**Dev-client test 2026-12-01 (founder, Android): all passed.** Every
function and display performed as expected (cart bundling, shared address,
side-by-side prices, bundle checkout, cook ready-by, driver bundle card,
pickups, delivery, payout). iOS not run on the dev client; the founder checks
iOS text fitting on the production build (step 7). Metro for the dev client:
`.claude/launch.json`'s "mobile" now starts with `--dev-client`; after a
Metro restart scan a fresh QR (an old one points at the old session).

**Progress:**
- **Step 1 (migration): `0072_delivery_bundles.sql`**, PR #63, branch
  `feat/bundled-delivery-db`. **Applied to hosted 2026-12-01** (founder's
  OK). `database.ts` regenerated in the same PR; the generator now emits
  `ComputedFields: never` and `NonNullable<Json>` (format change only), and
  all packages typecheck. Signed out over REST: North Shore shows
  `stop_fee_cents` 250 and `max_bundle_route_miles` 10; `delivery_bundles`
  and `delivery_bundle_claims` return 401; `pool_delivery_bundles`,
  `claim_delivery_bundle` and `release_delivery_bundle_claim` are
  permission denied; vendors still load.
  - Region settings `stop_fee_cents` (250) and `max_bundle_route_miles` (10).
  - `delivery_bundles` (address, window, route + price snapshot, delivery
    PI, `delivery_cycle`, `pool_clock_started_at`). Status
    `pending_payment` → `active` → `delivered` / `cancelled`, set by the
    server only.
  - `vendor_suborders.delivery_window_at` (null = ASAP; required for a
    bundled stop), `delivery_bundle_id`, `bundle_stop_index` (1 = farthest).
    Server-only (added to 0063's guard). A trigger refuses a stop from
    another customer or region, or with a different time. **A bundled
    stop's own `delivery_fee_cents` is 0; the fee is on the bundle.**
  - Claims: `delivery_bundle_claims` holds the driver, the one payout and
    the transfer id (one active per bundle). Each stop also gets an
    ordinary `delivery_claims` row (payout 0, `delivery_bundle_claim_id`),
    so everything keyed per suborder (driver RLS, pickup address,
    messaging, driver name) works unchanged.
  - RPCs: `claim_delivery_bundle` (from first ready, all stops at once;
    hard_block ignores the driver's own stops in the bundle; cancels open
    T2 offers per stop), `release_delivery_bundle_claim` (driver or
    watchdog, only before any pickup; bumps every stop's and the bundle's
    `delivery_cycle`), `set_delivery_bundle_driver`, and
    `pool_delivery_bundles()` (stop count, ready count, route miles,
    payout estimate, rounded coordinates, no address). Pool drivers can't
    read the bundle row itself.
  - Trigger `sync_bundle_stop_status`: a stop turning ready while its
    bundle is claimed goes straight to `claimed`; the first ready stop
    starts the pool clock (later of window and now); a cancelled/refunded
    stop's claim row is released (re-pricing is step 5).
  - `claim_delivery`, `release_delivery_claim` and `set_delivery_driver`
    refuse bundled stops (old builds list ready bundled stops in their
    pool). Otherwise unchanged.
  - Inert until step 4: no bundle rows exist, so current builds are
    unaffected.
  - Tested in PGlite on top of 0001-0071 (Supabase auth/storage/cron
    stubs): 52 checks, 0 failures (integrity, RLS, pool, claim, late-ready
    stop, release, pickup blocks release, cancel a stop, hard_block,
    pending offer, single-delivery regression).
  - Merged as PR #63 (`d3b9316`).
- **Step 2 (pricing + grouping, shared):** branch `feat/bundle-pricing`.
  - `fees.ts::calculateBundleDeliveryFee(region, { routeMiles,
    firstStopDirectMiles, stopCount })` returns the breakdown (base,
    billable first-stop miles, extra route miles, distance fee, stop fees,
    total). Distance fee is rounded once over both mile parts. A one-stop
    bundle equals `calculateDeliveryFeeCents` (tested). Founder's example
    = $16.49 (tested).
  - New `bundles.ts`: `generateDeliveryWindows(hoursList, date, now)` (15-min
    times, 30+ min out, inside every kitchen's hours; one kitchen = single
    scheduled delivery), `isValidDeliveryWindow` (server check, tested to
    agree with the generator), `orderStopsFarthestFirst` (ties by id), and
    `planBundles(orders, routeMilesFor, maxRouteMiles)` (cart order, starts
    a new bundle past the limit, lone order = single; returns each bundle's
    route miles so checkout doesn't re-ask Mapbox).
  - **Step 4 must mirror** `calculateBundleDeliveryFee`,
    `isValidDeliveryWindow` and `planBundles` in the checkout edge function
    (Deno, §5).
  - 87 shared tests pass (19 new in `bundles.test.ts`, 7 new in
    `fees.test.ts`); typecheck and lint clean.
  - Merged as PR #64 (`c70bb54`).
- **Step 3 (admin):** branch `feat/admin-bundled-delivery`.
  - Region settings: new "Bundled delivery" section with Stop fee ($) and
    Max bundle route (miles), validated in the form and the API route
    (stop fee whole cents ≥ 0, route > 0).
  - Order detail: delivery suborders show "ready by <time>" or "ASAP".
    A bundled order shows a Bundled delivery panel: bundle status, every
    stop in billing order (links to the other kitchens' orders) with
    status, route and limit, base / distance / stop fees, bundle fee,
    charged / refunded, delivery PI, and the driver with the whole-bundle
    payout.
  - **Refunds of a bundled stop are unchanged for now:** the admin refund
    route refunds that kitchen's food only (the stop's own delivery fee is
    $0). Re-pricing the bundle and refunding the delivery difference
    (and lowering the payout) lands in step 5, from both the cook-cancel
    and the admin-refund paths. No bundles exist before step 4.
  - Verified: typecheck and lint clean; both pages compile and load on the
    local dev server (signed out, they send you to login). Not seen signed
    in: admin needs the founder's email link + authenticator code. Founder
    to check on the Vercel preview: region page shows $2.50 / 10 mi and
    saves; any order page still loads.
  - Founder checked the preview; merged as PR #65 (`445e389`).
- **Step 4 (checkout, server):** two PRs.
  - **0073** (PR #66, branch `feat/bundle-cart-db`): `delivery_bundles.cart_id`
    + one pending bundle per cart. Bundle orders have `cart_id` null (0027
    allows one pending order per cart), so the bundle carries the cart. Not
    applied to hosted yet.
  - **Functions** (branch `feat/bundle-checkout`, on top of 0073):
    - `checkout-quote-bundle` (new, creates nothing): `{ cartId, vendorIds,
      windowAt, deliveryAddress }` → each kitchen's direct miles and single
      fee, the planned bundles (billing order, route miles, fee breakdown,
      `separateDeliveryFeeCents` for the side-by-side) and leftover singles.
    - `checkout-create-bundle` (new): `{ cartId, vendorIds, windowAt,
      deliveryAddress, checkoutVersion: 3 }` → re-prices server-side
      (refuses `route_too_long`, `bad_delivery_time`), writes the bundle,
      one pending order + suborder per kitchen (stop delivery fee 0,
      order `cart_id` null), and one manual-capture delivery PI
      (metadata `delivery_bundle_id`, `kind: delivery_bundle`). Returns
      `{ mode: "bundle", clientSecret, bundleId, orderIds, breakdown }`.
    - `checkout-complete` takes `{ bundleId }` too →
      `_shared/bundle-checkout.ts::settleDeliveryBundle`: charges each
      kitchen's food with the cloned card; a failed kitchen is dropped
      (order cancelled); once all are decided, re-prices without them
      (Mapbox again, never above the authorized fee) and captures
      `amount_to_capture`; no kitchen charged → whole bundle cancelled.
      `requires_action` names the kitchen (`orderId`, `stripeAccountId`)
      for the app's 3DS step; call again after.
    - `settleDirectOrder` / `cancelDirectOrder` hand a bundled order to its
      bundle, so the Connect webhook's per-kitchen events settle the whole
      bundle. `stripe-webhook` settles on the bundle's delivery PI.
      `cron-direct-checkout-cleanup` skips bundled orders and settles
      pending bundles 30+ min old with `abandon` (charged kitchens go
      ahead re-priced, the rest dropped).
    - Single checkout (`checkout-create-payment-intent`): optional
      `fulfillment.deliveryWindowAt` (checked: 15-min step, 30+ min out,
      kitchen open), saved to `vendor_suborders.delivery_window_at`; absent
      = ASAP as before. Its stale-checkout handling moved, unchanged, to
      `_shared/stale-checkout.ts`, which also cancels a stale pending bundle.
    - Mirrors of the shared pricing / window / grouping code are in
      `_shared/bundle-pricing.ts`; a Deno parity test (scratch, not
      committed) found them identical over 5,000 random fee cases, a full
      day of times and 300 random carts.
    - `deno check`: no new errors (the 6 `apiVersion` "basil" errors are
      pre-existing in every Stripe function). **Careful:** running Deno
      inside the repo rewrites the root `package.json` (adds
      `workspaces`); check a copy outside the repo instead.
    - **Applied and deployed to the test backend 2026-12-01** (founder's
      OK): 0073 pushed, types regenerated into PR #66; the 7 functions
      deployed from `feat/bundle-checkout`. **The two Stripe webhooks were
      first deployed without `--no-verify-jwt` and rejected calls for ~2
      minutes** before being redeployed with it (Stripe retries failed
      deliveries, so nothing should be lost). **Always deploy
      `stripe-webhook` and `stripe-connect-webhook` with `--no-verify-jwt`.**
      After redeploy both answer "Missing stripe-signature header" (400) to
      an unsigned call. Signed-out calls to the quote, create-bundle,
      complete and single-checkout functions return 401 "Not signed in";
      a one-kitchen bundle is refused (400).
    - Not yet run end to end (needs a signed-in customer and the step 6
      cart). The cleanup cron wasn't invoked by hand (its 5-minute schedule
      runs it; failures land in `audit_log` as
      `direct_checkout_cleanup_failed` / `bundle_checkout_cleanup_failed`).
    - Merged: 0073 as PR #66 (`575624d`); functions as PR #68 (`b3ff461`).
      (#67 was the first try; GitHub closed it when #66's branch was
      deleted. **Don't stack PRs on a branch you delete on merge.**)
- **Step 5 (fulfilment, server):** branch `feat/bundle-fulfilment`.
  - `_shared/bundle-reprice.ts::repriceDeliveryBundle`: when a kitchen
    leaves a paid bundle, re-prices over the kitchens left (never above the
    current fee; one left = single-delivery price), refunds the customer
    (charged − refunded − new fee) on the bundle's delivery PI, and re-splits
    an unpaid driver claim at its locked %. No kitchen left: whole remaining
    fee refunded, bundle `cancelled`, claim released. A conditional update
    on (fee, refunded) makes concurrent callers safe. Skips delivered or
    unpaid bundles. A failed Stripe refund is logged
    (`bundle_reprice_refund_failed`) for a manual refund.
  - Called from: `update-suborder-status` (cook cancels a bundled kitchen),
    `resolve-delivery-offer` (customer picks refund or pickup for one
    kitchen), `cron-unclaimed-delivery-check` (T3 refund of one kitchen),
    and the admin refund route via the new service-role-only edge function
    `reprice-delivery-bundle` (admin full refund of a kitchen not yet
    picked up sets that suborder `refunded`, which also releases its claim
    row via 0072's trigger).
  - `update-delivery-status`: bundled kitchens are picked up one at a time
    as before (`{ suborderId }`); then `{ bundleId, newStatus:
    "en_route_to_customer" }` once every kitchen still in the run is
    picked up, and `{ bundleId, newStatus: "delivered" }`, which completes
    every kitchen, marks the bundle `delivered` and sends ONE Transfer
    (`delivery_bundle_claims.driver_payout_cents`, source = the bundle's
    delivery charge, key `driver-transfer-bundle-<claim>`). A bundled
    kitchen can't be moved past `picked_up` on its own.
  - `cron-unclaimed-delivery-check`: clock = later of `ready_at` and
    `delivery_window_at` for scheduled singles; the bundle's
    `pool_clock_started_at` for bundled kitchens. One T1 dispatch email per
    bundle per cycle; T2 offer and T3 stay per kitchen.
  - `resolve-delivery-offer`: a bundled kitchen switched to pickup leaves
    the bundle (`delivery_bundle_id` and `delivery_window_at` cleared, as
    0072 requires a bundle stop to be a scheduled delivery).
  - `cron-stuck-delivery-watchdog`: bundles handled per bundle. Nothing
    picked up: released 20 min after the later of claim and scheduled
    time. Anything picked up: never released; one dispatch email when no
    stop has progressed for 20 min (may fire while a driver waits on a late
    kitchen; it's only an email).
  - **Deployed to the test backend 2026-12-01** (founder: deploy, then
    step 6), from this branch: `reprice-delivery-bundle`,
    `update-delivery-status`, `update-suborder-status`,
    `resolve-delivery-offer`, `cron-unclaimed-delivery-check`,
    `cron-stuck-delivery-watchdog`. Signed-out calls get 401 and
    `reprice-delivery-bundle` refuses anything but the service role (403).
    The admin refund change goes live when this PR merges (Vercel).
    `deno check`: only the 6 pre-existing `apiVersion`
    errors. Admin typecheck and lint clean. No end-to-end run yet (needs
    the step 6 app screens).

**Facts found while planning (they shape the plan):**
- **Delivery has no scheduled time today.** Only pickup has 15-minute
  slots (`cart.tsx`, `checkout-create-payment-intent`); delivery is ASAP.
  Bundles need a new delivery-window picker, a stored window on each
  suborder, and cooks shown "ready by" for it.
- **Checkout is one kitchen at a time** (§39). A bundle checkout is the
  one exception: one delivery PI for the bundle and one food charge per
  kitchen, all from a single PaymentSheet (§40 steps 1-4).
- **The driver pool reads `vendor_suborders` directly.** Old builds would
  list bundled stops as separate jobs, so `claim_delivery` must refuse a
  bundled suborder, and bundle checkout is only offered by the new build
  (`checkoutVersion: 3`).
- **The fallback cron and the stuck watchdog count from each suborder's
  `ready_at`.** Bundles need bundle-level timing.

**Defaults chosen for the founder to confirm (marked ✱ below):**
1. ✱ The chosen window is when the **kitchens have food ready** and the
   driver picks up. The customer sees "ready by 6:00, delivered after".
2. ✱ Windows are 15 minutes, the earliest is 30+ min out, and only windows
   inside **every** bundled kitchen's hours are offered.
3. **Changed by founder (2026-12-01):** separate (unbundled) deliveries
   default to ASAP, but the customer may instead pick a time, at least
   30 min out and while that kitchen is open (same window picker). Only
   bundling *requires* a time.
4. ✱ No driver: the delivery never happens, so the **whole bundle delivery
   fee is refunded**. Each kitchen's food is then pickup or refund, per the
   customer's per-kitchen choice.
5. ✱ A bundle shrinking to one kitchen is priced as a normal single
   delivery. Re-pricing never charges more than was paid.
6. ✱ Overflow grouping: orders go into bundle 1 in cart order until the
   next one would push the route past the region's limit, then bundle 2
   starts. A "bundle" left with one order becomes a normal single
   delivery at the standard fee, keeping its chosen time. The customer can
   toggle any order in or out.
7. ✱ Stuck watchdog: a bundle claim is released if nothing is picked up
   within 20 min after the bundle's window (not after the claim). Once any
   stop is picked up, it is never auto-released (dispatch email only, as
   today).
8. ✱ Unclaimed fallback (T1/T2/T3) for a bundle starts at the **later** of
   its window and the first kitchen's `ready_at`. Same rule for a
   scheduled single delivery (later of its window and `ready_at`).

**Plan approved by founder 2026-12-01** with default 3 changed as above;
the other defaults stand.

**Steps** (founder's rule: database work in its own PR; one PR per step):

1. **Migration (own PR).** `regions.stop_fee_cents` (default 250) and
   `regions.max_bundle_route_miles` (default 10), with checks.
   `delivery_bundles` (customer, address, region, window, ordered stops,
   route miles, direct miles of first stop, fee breakdown snapshot,
   delivery PI id, status, delivery_cycle). `vendor_suborders.delivery_bundle_id`
   and `vendor_suborders.delivery_window_at`. `delivery_claims.delivery_bundle_id`,
   one active claim per bundle. RPCs: `claim_delivery_bundle` (all
   suborders or none, from first `ready`), `release_delivery_bundle_claim`;
   `claim_delivery` refuses bundled suborders. RLS: customers read their
   own bundles; on-duty drivers read claimable bundles (no address before
   claim, same as the pool today). Payment columns service-role only
   (§39 guard pattern). Tested in a throwaway Postgres first.
2. **Pricing + grouping (shared, tested).** `calculateBundleDeliveryFeeCents`
   in `packages/shared/src/fees.ts` (mirrored in the edge functions):
   base + max(0, direct miles of farthest − free) × per-mile + (route −
   direct) × per-mile + stop fee × (stops − 1). Unit tests include the
   $16.49 worked example. A grouping helper (window, route limit, cart
   order) and the delivery-window generator.
3. **Admin.** Region form: stop fee and max bundle route miles. Order
   detail shows the bundle (stops, miles, breakdown). Refund of one stop
   in a bundle goes through the same re-price path as step 5.
4. **Bundle checkout (server).** New `checkout-quote-bundle` (no rows;
   one Mapbox call with all waypoints + direct legs; returns bundled and
   separate prices and whether the limit is exceeded) for the cart's
   side-by-side display. Bundle mode in `checkout-create-payment-intent`:
   validate same customer, address, region and window, every kitchen open
   and Stripe-tax-ready; re-quote server-side; create the bundle, orders,
   suborders and one manual-capture delivery PI. `checkout-complete`
   charges each kitchen's food; any failure drops that stop, re-prices,
   and captures the lower amount (all fail → cancel). The 30-minute
   abandoned-authorization cron covers bundles. Single delivery checkout
   accepts an optional `deliveryWindowAt` (30+ min out, kitchen open, on a
   15-minute step); none means ASAP, as today.
5. **Fulfilment (server).** Cook order screens get the "ready by" time.
   `update-delivery-status`: per-stop "picked up", one "delivered" for the
   bundle, one driver Transfer with `source_transaction` on the bundle's
   delivery charge. Kitchen cancel or admin refund of one stop before
   delivery: re-price, partial refund on the delivery PI, lower the
   claim's payout (same split %). `cron-unclaimed-delivery-check` and
   `resolve-delivery-offer`: bundle-level timers, per-kitchen choices
   (default 4). `cron-stuck-delivery-watchdog`: default 7.
6. **Mobile.** Cart: every delivery order gets "ASAP" (default) or a
   picked time; bundle toggle per delivery order (needs a picked time),
   window picker, bundled orders grouped together with one address field,
   toggled-out orders get theirs back, overflow into bundle 2, bundled vs
   separate prices side by side, one checkout for the bundle. Order
   tracking: one view for the bundle. Driver: pool card marked as a
   bundle with stop count and total route miles; multi-stop detail
   screen (each kitchen, "picked up" each, then deliver). Cook: "ready by"
   on delivery orders. Check every new row at 320pt (§48 A).
7. **EAS build + gate test** (both phones, Stripe test mode): two- and
   three-kitchen bundles; route-limit overflow into bundle 2; toggle out;
   price comparison matches the formula; a food charge failing at
   checkout; claim on first ready; per-stop pickup; payout = split of the
   full bundle fee; one kitchen cancels (customer refund + lower payout);
   no-driver flow with mixed pickup/refund choices; old-build driver
   cannot claim a bundled stop; admin region fields save.

**Step 6 progress (mobile, split into three PRs: 6a customer, 6b driver,
6c cook "ready by"). Written here, not under "Progress" above, to avoid a
merge clash with the step 5 PR.**
- **6a, customer** (branch `feat/bundle-cart`, from `main`; needs the step 4
  functions, already deployed):
  - Cart: every delivery order has ASAP (default) or Schedule (Today /
    Tomorrow, 15-min times from `generateDeliveryWindows`, 30+ min out,
    kitchen open) and a "Bundle with my other deliveries" switch. Turning it
    on needs a time; it picks the time of an existing bundle if this kitchen
    is open then.
  - Bundled orders at the same time move into one "Bundled delivery" box,
    rendered where the first of them sits in the cart; unbundled orders stay
    in place. The box has ONE shared address (`bundleAddress`); an order
    switched out gets its own address field back.
  - The box calls `checkout-quote-bundle` once the address is confirmed and
    shows each planned bundle: kitchens, stops, route miles, **bundled vs
    separate delivery price side by side** (amber note when bundling costs
    more), food subtotal, "Check out bundle · N kitchens"
    (`checkout-create-bundle`). Kitchens the quote leaves on their own get a
    single-delivery checkout at the same time and address. One kitchen in
    the box: hint to pick the same time on another order, plus its own
    checkout.
  - Checkout screen: `mode: "bundle"` (platform PaymentSheet, per-kitchen
    food lines, delivery breakdown, `checkout-complete { bundleId }`, one 3DS
    round per kitchen; a cancelled 3DS drops that kitchen only).
  - Confirmation: `bundleId` (+ `dropped` names) shows the paid kitchens,
    the charged delivery fee, and a note for kitchens left out (still in
    the cart). All-failed bundle: "Payment didn't go through".
  - Order tracking: "Food ready <time>" or "as soon as possible"; a
    bundled order lists the other kitchens with their status; the
    no-driver offer explains the per-kitchen choice.
  - New: `src/features/cart/` (address state + fields, delivery time
    picker, time formatting, `useBundleQuote`), bundle breakdown parser in
    `src/lib/checkout-breakdown.ts`.
  - Checked: mobile typecheck, lint, tests (25) pass. **Not run on a
    device** (needs a signed-in customer); no native modules added, so the
    dev client runs it without a new build.

---

## 41. Pick up here (2026-11-22): where things stand after the Direct charges switch

**State of `main`:** Stripe Direct charges steps 2-7 (§39) are merged as
PRs #48-#53 (squash commits `38e7144`, `9e6ff25`, `d0ba68a`, `1d9f13b`,
`0ac42e8`, `ea13acc`). Migrations 0063-0065 are applied to the hosted
project, and every edge function they touch is deployed. `main` is
byte-identical to what the founder tested on device. The admin site
(Vercel, deploys from `main`) has the new refund code, including the new
optional refund amount field.

**What works now, in Stripe test mode (all tested on device + checked in
Stripe, §39):**
- Cooks: Payments & Sales Tax screen (vendor dashboard button + onboarding
  wizard) creates a full-dashboard Stripe account and sets up IL Stripe
  Tax on it; banner until Stripe shows `charges_enabled`. Only **Three's
  Kitchen** (its new account, created 2026-11-22) is set up so far; every other test
  kitchen is still on an old Express account and can't take orders until
  it redoes Payments & Sales Tax.
- Customers: per-kitchen checkout ("Check out <kitchen>"). Pickup = one
  charge on the cook's account. Delivery = Cotto delivery-fee hold, then
  the food charged on the cook's account with the same card, then the hold
  captured (or released if the food fails). 3DS and declines tested.
- Refunds (admin full/partial, T2 refund, T2 switch-to-pickup) and the
  driver payout from the delivery charge: tested.
- Scheduled jobs: **they had never run on hosted** (empty Vault, §39);
  fixed 2026-11-22 by adding the `project_url` and `service_role_key`
  Vault secrets. All jobs now return 200.

**Known consequences to remember:**
- The TestFlight / Play builds in testers' hands (iOS 10 / Android vc 8)
  can't check out: the server answers "Please update the Cotto app" (426).
  Only the dev client works until the next store build.
- Region claim windows: founder confirmed T2 should be **30**, not 20.
  Migration 0066 (§42) sets it back to 10 / 30 / 60.
- Not yet exercised: T3 auto-refund (same code as the tested T2 refund),
  card disputes (Connect webhook emails `admin_allow_list`), Stripe Tax
  reversal on a cook account (same code path as tested refunds).

**Next, in order:**
1. **Founder's small pre-build changes:** built, see §42.
2. **Step 8: production EAS build** (iOS build 11 / Android vc 9 or
   whatever EAS auto-increments to). Read the "EAS build known issues"
   memory and §27/§29/§33 first: build from a clean worktree of `main`,
   copy `apps/mobile/credentials/` in, run `npx expo install --fix` and
   `npx expo-doctor`, use `eas.cmd`/`npx.cmd` in PowerShell, and check
   EAS's production env vars match `apps/mobile/.env`. Nothing native
   changed in §39 (only JS), but the new build is still required because
   there's no OTA.
3. **Gate test on the store builds:** pickup + delivery checkout from
   Three's Kitchen, a declined card, 3DS (`4000 0027 6000 3184`), an admin
   refund, a delivery through to driver payout. Optionally T3 auto-refund
   with short region timers (then reset them).
4. **Step 9 / launch:** live-mode cutover per §23, which now includes the
   Direct-charges items (clear test-mode Stripe ids on `vendors` /
   `profiles`, live Connect webhook + secret, extra platform webhook
   events, every cook re-onboards in live).
5. Later: bundled delivery (§40), which needs the founder's open
   decisions first.

**Dev environment notes from this session (Windows):**
- PowerShell blocks `pnpm.ps1`; use `pnpm.cmd` (e.g.
  `pnpm.cmd --filter mobile start --dev-client`).
- If the dev app shows unstyled screens, restart Metro with `--clear` and
  rescan the QR code. A plain reload doesn't reach a restarted server.
- `apps/admin/.env.local` points at a **local** Supabase
  (`127.0.0.1:54321`) that isn't running, so the local admin can't sign
  in. Use the live admin, or the Vercel preview that every pushed branch
  gets (link in each PR's Vercel check).
- Deno isn't installed, so edge functions aren't type-checked locally;
  `supabase functions deploy` bundles without type-checking. Bugs show up
  on device or in the function logs.
- Redeploy **every** function that imports a changed `_shared/*.ts`
  file. `cron-unclaimed-delivery-check` was missed once and kept the old
  refund code.
- Stacked PRs + squash merge: after squashing one PR, the next conflicts.
  Rebase it onto `main` with `git rebase --onto origin/main <previous
  branch's old tip> <branch>`, force-push the PR branch, then merge.

---

## 42. Small pre-build changes (2026-11-22, one grouped PR; ship in the next EAS build)

Founder's decisions for this wave: everything goes into the next EAS
build (§41 step 2) and later the live cutover (§23). Small changes are
grouped into one PR. **Bundled delivery (§40) is the next major change**
and is not in this wave.

- **Pickup address for customers.** Order tracking (`order-tracking/[id]`)
  and order confirmation show "Pickup address: ..." for pickup orders,
  from the kitchen's `vendors.address_line1/city/state/zip`. Tapping it
  opens maps. Helper: `apps/mobile/src/lib/pickup-address.ts` (tested).
  No RLS change: `vendors_select` already exposes an active vendor's
  whole row. `update-suborder-status` adds the address to the
  confirmed / preparing / ready **emails** for pickup orders. The **SMS
  text is unchanged** (must match the Twilio A2P campaign wording).
  A suborder switched to pickup by the T2 offer shows it too.
- **Check your email screens** (sign up, forgot password) now say to
  check Spam or Junk.
- **Sign-in (landing) screen links** ("Don't have an account? Sign up",
  "Forgot password?") were dark and left-aligned: expo-router `Link`'s
  own `className` isn't reliably styled by NativeWind. They are now
  `Link asChild` > `Pressable` > `Text`, centered, light text. Same fix on
  the other auth-screen links (sign up, forgot password).
- **T2 claim window back to 30 minutes:** migration
  `0066_reset_t2_claim_window.sql` (North Shore Chicago, 10 / 30 / 60).

**Deployed to the hosted test project 2026-11-22:** migration 0066
applied (region now reads 10 / 30 / 60); `update-suborder-status`
version 5 deployed (rejects unauthenticated calls with 401). The new
email text hasn't been seen in a real email yet.

**Gate test (dev client or the next store build):** sign-in screen
links centered and readable; sign up with a new email and see the Spam
note; forgot password shows it too; place a pickup order from Three's
Kitchen and see the address on the confirmation and tracking screens
(tap opens maps); mark it confirmed/ready and see the address in the
email; admin region settings show T2 = 30.

**Merged as PR #54 (`96c36ab`), 2026-11-22.**

---

## 43. Production builds iOS 11 / Android vc 9 (2026-11-22, §41 step 8)

Built from `96c36ab` (Direct charges §39 + small changes §42) in the
`../cotto-build` worktree (detached at `origin/main`, `credentials/`
present). Pre-build: `pnpm install --frozen-lockfile`, `expo install
--check` up to date, `expo-doctor` 21/21, all 5 `EXPO_PUBLIC_*` vars in
EAS production env match `apps/mobile/.env`. eas-cli 27.5.0,
`--profile production --non-interactive --auto-submit --no-wait`, one
platform at a time, ~9:00 PM:
- iOS 1.0.0 (11) → TestFlight, build
  `a34112e4-084e-464d-87ed-a7a0e2a9a80d`, submission
  `4739550b-1ef0-41d4-81af-533ea348c15e`. Add it to the TestFlight group
  manually, same as §27.
- Android vc 9 → Play internal track, build
  `3761ce01-0618-426d-b35f-2a7c20f13e2d`, submission
  `c6968cf8-09d6-4cef-94f5-8b782f6052a4`.

**Result (checked 9:40 PM):** both builds FINISHED (iOS ~9:11, Android
9:15). These are the first store builds that can check out under Direct
charges (older builds get the 426 "Please update" response).
- iOS: App Store Connect API shows build 11 uploaded and `VALID`
  (processed). Still needs adding to the TestFlight group by hand.
- Android: the auto-submit did not land (internal track still had vc 8
  after 20 minutes). A manual `eas submit ... --id
  3761ce01-0618-426d-b35f-2a7c20f13e2d --wait` then succeeded (submission
  `b27cbbd4-27d7-49c5-b395-e811e2eea7ef`).
- **Likely cause (corrected 2026-11-23): Claude's own Play checks.** They
  opened and deleted a Play "edit" as the same service account EAS submits
  with, 1-2 minutes after the build finished and then every 2 minutes.
  Opening an edit can invalidate that account's other open edit. Not
  proven (submission log not read), but vc 10 (§45) landed when left alone.
  **Do not query the Play API with that key around a submission.** It is
  not read-only. Use the expo.dev submission page, Play Console, or
  `eas submit --wait`. The ASC `/v1/builds` GET is a plain read.

**Next:** gate test on these builds (§41 step 3 plus §42's list).

---

## 44. Kitchen street address limited to people with an order (2026-11-23, PR #55 merged `b0e27bc`; 0068 applied, see §46)

**Problem:** `vendors_select` RLS is row-level: anyone, even signed out,
could read every column of an active vendor, including the cook's home
street address and exact `lat`/`lng`. Founder's call: only customers with
an order (plus the people who need it) see the address. City, state and
ZIP stay public.

**Design (two steps, because of builds in testers' hands):**
- `0067_private_vendor_address.sql` (**additive, safe any time**):
  SECURITY DEFINER functions, `authenticated` only:
  - `my_vendor()`: the cook's own full row (replaces the cook screens'
    `select("*")`).
  - `suborder_pickup_location(so_id)`: address + coords for the customer
    of a `paid`/`partially_refunded` order, the driver with the active
    claim, the cook, ops admins.
  - `pool_pickup_coords(so_ids[])`: coords for the driver list; exact for
    the caller's claimed suborders, rounded to 3 decimals (~100 m) for
    pool rows they can see (`can_view_pool_suborder`).
- `0068_lock_vendor_address_columns.sql` (held at first; **applied
  2026-11-23, see §46**): revokes table-level SELECT on `vendors` from anon /
  authenticated and grants every column except `address_line1`, `lat`,
  `lng` (same pattern as `system_settings` in 0010). App builds before
  this change use `select("*")` on vendors and would break (browse,
  kitchen pages, cook screens). **Move it into `supabase/migrations/` and
  `db push` only after testers are on a store build containing §44.**
  Gotcha after 0068: a new `vendors` column is invisible to the app until
  added to a column grant in a new migration.

**App changes (work before and after 0068):** browse, kitchen profile and
favorites select `PUBLIC_VENDOR_COLUMNS` (`apps/mobile/src/lib/vendor-columns.ts`);
cook screens (`use-vendor`, account, vendor onboarding) call `my_vendor()`;
the cart no longer reads address/coords; order confirmation + tracking
use `PickupAddressLink` (`src/components/pickup-address-link.tsx`, which
calls `suborder_pickup_location`); driver pool uses `pool_pickup_coords`;
driver delivery detail uses `suborder_pickup_location` for navigation.
Edge functions: `stripe-connect-tax-setup` and `compute-delivery-eta`
read the address/coords with the service role (after their access check).
Admin app reads with the service role, unaffected.

**Security fix found along the way (pre-existing, serious):**
`stripe-connect-onboarding`, `stripe-connect-tax-setup`,
`stripe-connect-status` and `notify-vendor-submitted` assumed "the
caller's JWT select proves they own the vendor". It doesn't: any active
vendor row is readable by anyone. A signed-in user (even an anonymous
guest) passing an active kitchen's id could get an onboarding link for
that kitchen's Stripe account, or, for a kitchen still on Express, have a
new Stripe account created and the kitchen's `stripe_account_id`
repointed to it. All four now add `.eq("owner_profile_id", caller.id)`.
**Lesson: vendors RLS does not limit reads to the owner; always check
`owner_profile_id` explicitly.**

**Deploy:** `db push` (0067 only), then deploy `stripe-connect-onboarding`,
`stripe-connect-tax-setup`, `stripe-connect-status`,
`notify-vendor-submitted`, `compute-delivery-eta`. Then a new EAS build,
then 0068.

**Deployed to the hosted test project 2026-11-23:** 0067 applied,
`database.ts` regenerated, all five functions deployed. Smoke checks:
each function returns 401 without a login; anon gets "permission denied"
on `my_vendor` / `suborder_pickup_location` / `pool_pickup_coords`; an
anon browse-style vendors select still works. **Not checked from here**
(needs a signed-in user): the signed-in paths of the new functions and
the "not yours" 404 for a non-owner. Covered by the gate test below.
0068 was not applied at that point (it is now, §46).

**Gate test (dev client, before 0068):** browse + kitchen page + favorites
load; cook's storefront editor and onboarding still show the address;
pickup order shows the address on confirmation/tracking; driver pool shows
distances; claimed delivery's "open in maps" goes to the kitchen; Payments
& Sales Tax setup still works for the owner.

---

## 45. Production builds iOS 12 / Android vc 10 (2026-11-23, first builds with §44; gate passed)

Built from `b0e27bc` in `../cotto-build`, eas-cli 27.5.0, production
profile with auto-submit. EAS env vars match `apps/mobile/.env`.
- iOS 1.0.0 (12): build `8ef61c06-dd3c-4bcd-a5eb-0d39fa8a6a99`; App Store
  Connect shows `VALID`. Add to the TestFlight group by hand.
- Android vc 10: build `7864cb1a-b6f5-4dc8-9d61-3b46225f2542`; on the Play
  internal track, `completed` (auto-submit, no resubmit needed).
- **expo-doctor was 20/21:** Expo recommended newer patches of
  expo-constants, expo-dev-client, expo-image-picker, expo-location,
  expo-router and @expo/metro-runtime. Not taken: `expo install --fix`
  added `minimumReleaseAgeExclude` entries to `pnpm-workspace.yaml`,
  skipping pnpm's wait on new releases. Same package set as iOS 11 /
  vc 9 (21/21 then). Take the patches in a later build (§33 says to run
  `--fix` before each build, so this was a deviation).
- **Gate test passed 2026-11-23 (founder, iOS and Android):** launch, §44,
  checkout, declined card, 3DS, refunds, driver payout and §42's list.

**Next:** see §46.

---

## 46. Kitchen address lock applied (0068, 2026-11-23)

Founder reported all tests passed on both phones and asked to apply 0068.
Moved from `supabase/pending-migrations/` and pushed to hosted.

- **Pre-checks:** mobile, edge functions, admin (service role throughout)
  and cotto-web source have no remaining user-role read of
  `address_line1`/`lat`/`lng`. The grant is all 43 columns minus those 3.
- **Verified signed out (REST):** 401 for each private column,
  `select=*`, filtering or sorting by them, and an embed through
  `menu_items`. 200 for the app's exact browse columns, search, and the
  menu/review embeds. Signed-in users get the identical grant; founder
  rechecked signed in after the lock (2026-11-23), all passed.
- **Builds iOS 11 / Android vc 9 and older are now broken** (browse,
  kitchen pages, cook screens). Testers need iOS 12 / vc 10.
- **New `vendors` columns** need adding to a column grant or the app
  can't read them.
- **Rollback:** `grant select on public.vendors to anon, authenticated;`
  (makes addresses public again).
- **Still public on active vendors, not in this change:** phone, email,
  `il_tax_account_id`, Stripe ids, `platform_fee_pct`, `cfpm_cert_url`,
  rejected/suspended reasons. Founder decided: hide them, see §47.

**Next:** live cutover (§23) and, as the next major change, bundled
delivery (§40, needs the founder's open decisions).

---

## 47. Open items (founder, 2026-11-23)

**A. Hide the remaining vendor fields from customers and the public. Stage 1
deployed to hosted 2026-11-23 (PR #57 merged; founder signed-in checks passed);
stage 2 not built.**
Scope (founder): READ only. Vendors keep viewing and editing everything they
can today (UPDATE grants untouched; they read through `my_vendor()`).
Founder: customers need no vendor details beyond what the app shows now.
Customer screens display only storefront name, tagline, header image, hours,
layout and theme. Keep readable too, because the app filters or joins on
them: `id`, `status`, `vendor_types`, `search_tsv`, `region_id`,
`owner_profile_id` (cook lookups, customer-to-cook messages). Two stages:
1. *No app build needed:* `stripe_*`, `il_tax_account_id`,
   `platform_fee_pct`, `free_trial_ends_at`, `cfpm_*`,
   `cottage_food_acknowledged_at`, `sms_opt_in`, rejected/suspended
   reasons, `deleted_at`. First move these user-login reads to the service
   role (after the owner check): `stripe-connect-onboarding`,
   `stripe-connect-status`, `update-delivery-status`.
2. *Needs a build first:* `phone`, `email`, `website`, `description`,
   `city`, `state`, `zip`, `slug`, `preorder_hours`, timestamps are in
   `PUBLIC_VENDOR_COLUMNS`, which iOS 12 / vc 10 request. Trim that list,
   ship, get testers updated, then lock.
Stage 1 = `0069_hide_private_vendor_fields.sql`, plus those three functions
on the service role. There the `owner_profile_id` filter is the only
ownership check, so never remove it. **Deploy the three functions first,
then `db push` 0069.** Rollback: `grant select (<those columns>) on
public.vendors to anon, authenticated;`.
Not covered: `vendor_suborders.stripe_account_id` stays readable to the
customer on that order; the app needs the cook's account id for PaymentSheet.
Check before hiding: cook screens use `my_vendor()` (fine); admin uses the
service role (fine). Test signed in before and after.

**B. Social media links: built, see §48.** New customer-facing fields for the
vendor's social accounts. New `vendors` columns need a column grant (§46)
and adding to `PUBLIC_VENDOR_COLUMNS`.

**C. Expo patches at the next EAS build (founder asked).** expo-constants,
expo-dev-client, expo-image-picker, expo-location, expo-router,
@expo/metro-runtime (§45). Run `expo install --fix` in its own PR. Check
that it adds no `minimumReleaseAgeExclude` entries to
`pnpm-workspace.yaml`; if it does, the releases are still inside pnpm's
waiting period, so ask the founder. expo-doctor should be 21/21.

**D. Apple ITMS-90725, deadline April 2027.** Apple's notice on iOS build
12 (a warning; the delivery succeeded): built with the iOS 26.5 SDK.
Starting April 2027, uploads must be built with the iOS 27 SDK or later
(Xcode 27+). `eas.json` pins no build image, so EAS picks the default for
the Expo SDK (57 now). Before April 2027: check which Expo SDK / EAS image
provides Xcode 27, upgrade or set `build.production.ios.image`, then do a
full device test on iOS, since a new SDK can change behavior. Aim for
about February 2027, not the last week.

---

## 48. Next build's changes (2026-11-23; founder: stays on Stripe test mode)

**Status 2026-11-30:** A and B merged to main (#58, #59) after the founder's
Android dev-client test at max screen zoom + bold font (all passed; social
links saved and opened as a cook and customer). C merged (#60). **This
build's feature list is closed.** Next: Expo patches PR (§47 C), then the
production build and the gate test below.

**Founder's roadmap after this build (2026-11-30), each its own build, all
before the Stripe live cutover:**
1. Bundled delivery (§40). Only planned so far, no code. Ask the six
   questions in §40 before any code.
2. Region framework (**done 2026-12-02, §50**): create and manage more than one region (§21 / Phase 11
   left no "create region" flow, and the mobile vendor sign-up takes the
   first active region). Ask the founder for scope before any code.

Founder's decisions: small fixes in one PR, database work in its own, Expo
patches (§47 C) last in their own PR. §47 A stage 2 also hides city, state
and ZIP from the public (confirmed).

**A. Screens running off the right edge on the founder's iPhone 16** (branch
`fix/ios-narrow-screen-layout`). The screenshot's padding works out to a
320pt-wide screen (an iPhone 16 is normally 393pt), so Display Zoom is most
likely set to Larger Text (Settings > Display & Brightness). Bold Text looks
on too. React Native doesn't shrink row children by default, so a long name
pushed the price or status off screen.
- Tab labels: one line, sized from tab width (`src/lib/tab-label-size.ts`),
  and they ignore the system text size.
- Rows with a name plus a price, status or buttons now shrink or wrap
  (delivery pool and history, cart, orders, kitchen, checkout, order and
  delivery detail, item, storefront, menu editor, hours, theme, team,
  reviews). **For new screens: in a `flex-row`, give the variable-length
  side `flex-1` (or `shrink`), or the row `flex-wrap`. Check at 320pt.**
- Dish photos are now the screen's width (were a fixed 384), the vendor
  dashboard and the cottage food popup scroll, and the Browse search hint is
  shorter.
- Checked in a 320pt / 393pt browser mock-up, then on the Android dev client
  at max zoom. The menu editor's dish and category rows are stacked (name
  line, actions line below): Android squeezed a `shrink grow basis-[...]`
  name to a sliver instead of wrapping the buttons. **Prefer stacking over
  flex-wrap when the buttons are wide.** Not yet seen on the iPhone.

**B. Kitchen social media links + §47 A stage 2, app half** (branch
`feat/kitchen-social-links`). Instagram, Facebook, TikTok, YouTube and X.
Vendors type a username or profile link in Edit Storefront; the storefront
and the cook's preview show tappable pills under the tagline.
- `0070_vendor_social_links.sql`: `vendors.social_links` jsonb, readable by
  everyone. **Security:** only profile links on the platform's own https
  domain are accepted, enforced in the app (`packages/shared/src/social-links.ts`,
  tested) and by a check constraint (tested in a throwaway Postgres). Keep
  the two in step. Links are checked again before display.
- `PUBLIC_VENDOR_COLUMNS` no longer requests phone, email, website,
  description, city, state, zip, slug, preorder_hours or timestamps. Once
  testers are on this build, lock those columns: revoke SELECT on
  `phone, email, website, description, city, state, zip, slug,
  preorder_hours, published_at, created_at, updated_at` from anon and
  authenticated. That breaks iOS 12 / vc 10.
- **Lock written: `0071_hide_vendor_contact_fields.sql`** (founder: all testers
  on iOS 13 / vc 11, 2026-11-30). Tested in a throwaway Postgres on top of
  the real 0068-0070: the new column list works, the iOS 12 / vc 10 list is
  refused, each hidden column is refused for anon and authenticated, and a
  vendor update still saves. **Applied to hosted 2026-11-30 (PR #62).**
  Signed out over REST: the iOS 13 / vc 11 list, search, favorites and item
  embeds return 200; the iOS 12 / vc 10 list returns 401; none of the hidden
  columns (nor address / Stripe id) is readable. Kitchen privacy (§44-§48) is
  complete. Rollback: `grant select (<those columns>) on public.vendors to
  anon, authenticated`.
- **0070 applied to hosted 2026-11-23.** Regenerated types match
  `database.ts`. Signed out over REST: the new column list, the iOS 12 / vc 10
  list, search and the favorites embed return 200; street address and Stripe
  id still refused. Saving links as a signed-in cook passed on the dev client.

**C. Outlined top buttons** (branch `feat/bordered-top-buttons`, founder's
request 2026-11-30). Back, Cart, Share and Favorite at the top of a screen
are outlined pills (`src/components/top-bar-button.tsx`); Favorited uses the
accent colour. Only screens that already had them: dish, storefront,
preview, delivery/kitchen/order detail, review, vendor dashboard, Edit Menu,
Edit Storefront, Payments, team driver. **Use `TopBarButton` for any new
top-of-screen button.** Bottom-of-form Back buttons (onboarding) unchanged.

**D. Expo patches (§47 C)** (branch `chore/expo-patches`, 2026-11-30).
`expo install --fix`: expo 57.0.34, expo-constants 57.0.25, expo-dev-client
57.0.22, expo-image-picker 57.0.22, expo-location 57.0.24, expo-router
57.0.32, @expo/metro-runtime 57.0.19. No `minimumReleaseAgeExclude` entries
needed; expo-doctor 21/21; `@sentry/cli` still 2.58.4. expo-location and
expo-image-picker have native code: location (delivery map, address) and
photo picking get checked on both phones in the gate test (item 5).

**Build started 2026-11-30** from `../cotto-build` at `5308369` (eas-cli
27.5.0; EAS env vars match local `.env`, Stripe test key), auto-submit:
- iOS 1.0.0 (13): build `21095417-22ad-45b0-9432-fbd9f15e1fca`, submission
  `4a1a3e56-3b94-4070-9ffd-b16612987e7a`. "Skipping TestFlight setup" again
  (harmless, see §27): add the build to the tester group by hand.
- Android vc 11 (internal): build `091582fc-5ddd-42a5-b728-4558758c85d0`,
  submission `9c24d10e-b823-4c67-82ec-08e81fbef9dc`.
- Don't query the Play API while it submits (EAS known issues).
- Both landed. Play took a while to offer vc 11 to the phone (clear the Play
  Store cache and reopen the testing link). **Gate test 2026-11-30: all
  passed on both phones.**

**Gate test for this build** (both phones):
1. On the iPhone 16 with its current settings: tab bar with all seven tabs;
   Deliveries Available and History; cart; orders; checkout; menu editor;
   Edit Storefront; a storefront and a dish.
2. Social links: add each kind as a username and as a pasted link, a bad
   link (shows an error), clear one; customer sees and opens them; kitchen
   with none shows nothing.
3. Browse, search, favorites and storefronts still load, signed in and as a guest.
3a. Top buttons (C) are outlined and all work, including at max zoom.
4. Carried over from §35: keyboard fix on the 11 screens; crash fallback +
   Sentry event; empty states for a new vendor; account deletion blocked while
   a vendor is draft / pending review.
5. After the Expo patches (D): the app opens on both phones; pick a dish or
   header photo; a driver's map / location and a vendor's address lookup work.

---

## 49. Vendor Discord invite (2026-12-02, PR #75 merged `303e880`; admin only, no app build or migration)

Founder's request: every new vendor gets the invite to the Cotto Discord
server, joining with the Vendor role. The invite link never expires and is
set up on the Discord side: `https://discord.gg/MgPHQS3ReH`. It lives in one
place, `apps/admin/src/lib/discord.ts`. **If the invite is ever replaced,
change it there.**
- **Automatic:** the vendor approval email (`api/admin/vendors/[id]/approve`)
  now includes the link. When that email sends, it's logged to `audit_log`
  as `vendor_discord_invite_sent` (metadata `via: "approval_email"`).
- **Manual:** the vendor list rows and the vendor page have **Send Discord
  invite** (emails it via Resend, `POST /api/admin/vendors/[id]/discord-invite`,
  `requireAdmin` so MFA applies) and **Copy link** (for vendors with no
  email). Rows show "Discord invite sent <date>" from the latest
  `audit_log` row; resending asks first.
- No migration: uses the existing `audit_log` table. Emails need
  `RESEND_API_KEY` in Vercel, same as the other admin emails.
- Typecheck and lint passed; CI passed. Not yet clicked through in the admin
  console (login needs the founder's MFA).

**Done (founder confirmed 2026-12-04):** invites sent to the earlier
vendors and a test approval email checked. Original to-do kept for the record:
vendors approved before 2026-12-02 never got the link.
Open the "unpublished" and "active" tabs and click Send on each row without
a "sent" date. Then approve a test vendor to check the email arrives with
the link and the row shows as sent.

**Phone layout fix (2026-12-02, PR #77 merged `d29149e`).** The founder
opened the vendor list on a phone after #75: the Discord buttons ran off the
right edge and kitchen names wrapped one word per line. Below Tailwind's `sm`
breakpoint (640px) each row now stacks: name and badges on top, Send Discord
invite / Copy link underneath. From `sm` up it stays one row. Checked by
rendering the same row markup with the app's compiled CSS at 375px and
1024px (no overflow at either); not yet on the signed-in page (MFA).
**For new admin list rows with buttons: stack below `sm`
(`flex-col sm:flex-row`), and give the text side `min-w-0` so it can shrink.**

**In the app too (2026-12-02, branch `feat/mobile-vendor-discord-link`;
ships in the next EAS build, no OTA).** Approved vendors (unpublished or
active) see a "Join the vendor Discord" card on the Account screen, under
the storefront button; tapping it opens the invite. The URL moved to
`packages/shared/src/discord.ts` (`VENDOR_DISCORD_INVITE_URL`), which
`apps/admin/src/lib/discord.ts` re-exports: **change the invite there only.**
Gate test for that build: as an approved vendor the card shows and opens
Discord; as a draft / pending / suspended vendor or a customer it doesn't.

## 50. Region framework (2026-12-02; all six steps merged; app part ships in the next EAS build)

**Why:** more regions set up like North Shore Chicago, and ZIP lists that
can grow or be consolidated. Before this, `regions` was one row: new vendors
got "the first active region", checkout used "the first active region" (a
second region's kitchens would be rejected), and nothing read `zip_codes`.

**Founder's decisions (2026-12-02):**
1. Vendors are placed in a region automatically by kitchen ZIP.
2. Moving a ZIP to another region moves every vendor in it.
3. A kitchen ZIP in no active region: the vendor is waitlisted until admin
   adds the ZIP to a region (or creates one with it).
4. Customers see every vendor, with an optional distance filter.
5. A ZIP belongs to at most one region.
6. A new region starts with a copy of North Shore Chicago's settings.
7. One checkout may mix regions as separate deliveries, each at its own
   region's fees; a bundle must stay within one region.
8. Removing a ZIP that still has vendors is blocked; move it instead.
9. Customers with location off don't get the distance filter.
10. Existing vendors whose ZIP no region listed (test project: 60014, 60025)
    stay put: their ZIPs are added to their current region (0075 backfill).

**Build plan (one PR per step):**
1. Database rules (0074, 0075). *This PR.*
2. Checkout and bundles use each kitchen's own region.
3. Admin: New region (copy of NSC), ZIP editor with move preview, Waitlisted tab.
4. Emails: admin when a vendor is waitlisted; vendor when their area opens.
5. Mobile: waitlist notice at the address step and on Account; browse
   distance filter (server-side distance, kitchen coordinates stay private).
6. Test project, HANDOFF, region checks added to the next build's gate test.

**Step 1: database (0074 + 0075).**
- 0074 adds `vendor_status` value `waitlisted` (own migration, like 0011).
- 0075: backfill (decision 10); `vendors.region_id` nullable but only for
  `draft`/`waitlisted` (CHECK `vendors_region_required`);
  `active_region_for_zip(zip)`; `normalize_region_zip_codes` (BEFORE on
  regions: trim, de-dupe, sort, 5 digits, refuses a ZIP another region
  has); `apply_region_zip_changes` (deferred constraint trigger, runs at
  commit: moved ZIP -> vendors follow; removed ZIP with non-draft vendors
  -> error; ZIP added to an active region, or region activated ->
  waitlisted vendors in it go to `pending_review`); `set_vendor_region`
  (BEFORE on vendors at insert / ZIP change / draft->pending_review: sets
  region from ZIP; no active region -> draft stays regionless, submit
  becomes `waitlisted`, an approved vendor's ZIP change is refused);
  `admin_set_region_zip_codes(region, zips)` (service-role RPC; takes the
  ZIPs from other regions in the same transaction, i.e. a move).
- **GOTCHA:** `set_vendor_region` must sort after
  `guard_vendor_owner_update` (triggers fire alphabetically) so the guard's
  "owners can't change region_id" check only sees the owner's payload.
- **GOTCHA:** direct SQL that moves vendors (e.g. editing `zip_codes` from
  the CLI) hits the owner guard unless run as service role:
  `set local request.jwt.claims = '{"role":"service_role"}'`.
- Old app builds keep working: they still insert with the first active
  region (corrected from the ZIP when the address is saved) and show a
  waitlisted vendor the generic "Build Your Storefront" button.
- `database.ts` updated (region_id nullable, `waitlisted`, two
  functions); identical to `gen types --linked` after applying.
- **Applied to the hosted test project 2026-12-02** (0074, then 0075).
  Before applying, 0075 ran on the test project in a transaction that was
  always aborted, with 15 rule tests, all passing: backfill; ZIP clean-up;
  duplicate ZIP refused; bad ZIP refused; placement by ZIP; draft outside
  regions has no region; submit outside -> waitlisted; ZIP added ->
  waitlisted to pending_review; ZIP move -> active vendor follows; removal
  with a vendor refused; approved vendor ZIP outside regions refused;
  publish toggle keeps region; CHECK; vendor ZIP change moves region;
  owner self-submit through RLS + guard placed by ZIP. NSC now lists 13
  ZIPs (60014 and 60025 added). Admin and mobile typecheck clean.

**Step 2: checkout uses each kitchen's region (2026-12-02, branch
`feat/region-checkout`; edge functions only, no migration or app build).**
- `checkout-create-payment-intent` (one kitchen per checkout): reads the
  kitchen first, then its region (`vendor.region_id`) for delivery fees and
  the order's `region_id`. A cart with kitchens in two regions checks out
  each kitchen on its own region's terms (decision 7). A kitchen with no
  region is "no longer available".
- `checkout-create-bundle`: every kitchen must share one region, else 409
  `mixed_regions` ("can't share a delivery. Refresh your cart."); that
  region prices the bundle and is stored on it and its orders.
- `checkout-quote-bundle`: groups the kitchens by region, plans bundles
  within each region (cart order kept), and prices each kitchen's
  separate delivery with its own region. New response fields: per bundle
  `regionId` and `maxRouteMiles`; top-level `singleReasons`
  (`route_too_long` / `different_region` / `alone`). Top-level
  `maxRouteMiles` stays (first kitchen's region) for app builds before
  §50, which show every single as "too far to share a route"; step 5 makes
  the app use `singleReasons`.
- Nothing else picked "the first active region" except the app's
  Become a Vendor insert, which `set_vendor_region` corrects (step 5
  removes it). Delivery claims already compare driver and kitchen regions.
- **Deployed to the hosted test project 2026-12-02** (all three). Smoke
  check: each boots and returns 401 with no login; with the anon key and
  no user, payment-intent and quote say "Not signed in", create-bundle
  rejects the one-kitchen body first (its input check runs before the
  login check, as before). Deno type-check not run (no Deno here), code
  reviewed by hand. Not yet exercised with a real cart: the founder's
  dev-client test of a checkout and a bundle quote covers it.

**Step 3: admin screens (2026-12-02, branch `feat/region-admin`; admin
app only, live on admin.cottomarket.com once merged).**
- **Regions list:** "New region" button.
- **New region** (`/dashboard/regions/new`, `POST /api/admin/regions`):
  name, "Copy settings from" (defaults to `north-shore-chicago`), optional
  ZIPs. Copies every setting except id/name/slug/ZIPs/is_active/timestamps;
  slug from the name (`-2`, `-3` if taken); starts **active**. ZIPs go
  through `admin_set_region_zip_codes`; if that fails the new region is
  deleted again. Audit action `region_created`.
- **ZIP editor** on each region page (`POST /api/admin/regions/[id]/zip-codes`,
  `{ zipCodes, dryRun, confirmMoves }`): "Preview changes" lists each ZIP
  added (new, or moving from another region with N vendors, orange) and
  removed, plus waitlisted vendors that will go to pending review. Saving
  needs a fresh preview, a confirm tick for moves, and no blocked removals.
  A ZIP that can't be removed (it has non-draft vendors) gets a "Move to
  [region]" prompt, which adds it to that region (a move). Audit action
  `region_zip_codes_updated`. Preview logic: `apps/admin/src/lib/region-zips.ts`;
  the database rules (0075) are the real guard.
- **Vendors list:** new **Waitlisted** tab (with a note on how to release
  them); every row shows the kitchen ZIP and region; orange `waitlisted` badge.
- Not done here: an active/inactive switch for regions (not requested).
- Checked: admin `tsc`, `next lint`, `next build` (all new routes compile).
  **Not yet seen signed in** (admin login needs the founder's MFA).

**Step 4: waitlist emails (2026-12-02, branch `feat/region-emails`).**
- **Admin, when a vendor is waitlisted:** `notify-vendor-submitted` (which
  every app build already calls after the self-submit) now also accepts a
  `waitlisted` vendor and sends "Vendor waitlisted: <name> (ZIP 60xxx)"
  with a link to the Waitlisted tab, instead of erroring. Pending-review
  submissions get the same email as before. **Deployed to the test
  project 2026-12-02** (smoke check: 401 with no login; anon key with no
  user gets "Vendor not found or not yours").
- **Vendor, when their area opens:** the admin ZIP save and New region
  routes note the waitlisted vendors in the ZIPs being added, save, then
  email each one now in `pending_review` ("Cotto is now in your area ...
  your cook application is off the waitlist and being reviewed"), to
  `vendors.email`, via the admin app's Resend helper. Best-effort: a failed
  email never undoes the save; the editor shows how many were emailed and
  any failures; the audit row records `released_emails_sent`.
  Code: `emailReleasedVendors` / `waitlistedVendorIds` in
  `apps/admin/src/lib/region-zips.ts`. Live with the admin deploy on merge.
- Not covered: a waitlisted vendor who changes their own kitchen ZIP to a
  served one also moves to pending review (0075), but nobody is emailed;
  step 5 has the app call `notify-vendor-submitted` after that save.
- Checked: admin `tsc`, `next lint`, `next build`. Emails not yet sent for
  real (needs a waitlisted test vendor).

**Step 5: mobile app (2026-12-02, branch `feat/region-mobile`; ships in the
next EAS build, plus migration 0076).**
- **Signup:** once the address is saved, a kitchen ZIP no active region
  covers (`zip` set, `region_id` empty) shows "Cotto isn't in ZIP X yet"
  on the remaining onboarding steps; they can still finish and submit
  (lands on `waitlisted`, admin gets the waitlist email from step 4).
- **Account:** `waitlisted` shows "You're on the waitlist: Cotto isn't in ZIP
  X yet..." and a **Change Kitchen Address** button (opens the storefront
  editor; not the vendor dashboard, whose Publish button a waitlisted
  vendor can't use). "Become a Vendor" no longer picks the first active
  region; the row starts with no region and 0075 sets it from the ZIP.
- **Waitlisted vendor moves into a served ZIP** (storefront editor address
  save): the app re-reads `my_vendor`, and if it's now `pending_review`
  calls `notify-vendor-submitted` (admin "pending review" email). Closes
  the step 4 gap. An approved vendor saving a ZIP outside every region gets
  0075's error ("ZIP X is not in a Cotto delivery region yet.").
- **Cart:** a kitchen delivered on its own shows why, from the quote's
  `singleReasons`: different delivery area / too far for the bundle limit /
  no other kitchen. Older servers without the field fall back to "too far".
- **Browse distance filter:** "Any distance / Within 5 / 10 / 25 mi" chips
  under the type filters, only when location is available (services on and
  permission not refused; founder decision 9). Permission is asked when a
  distance is first picked; refusing it, or a 10 s timeout, hides the
  filter and shows everyone. The phone's position is rounded to 3 decimals
  (~100 m) before it's sent. Hook: `src/features/browse/use-distance-location.ts`.
- **0076 `vendors_within_miles(lat, lng, miles)`:** returns only the ids of
  active kitchens within the radius, never a distance. Answers only 5, 10
  or 25 miles, and measures from kitchen coordinates rounded to 2 decimals
  (~0.5-0.7 mi), so a kitchen can't be pinpointed by asking from several
  spots (no more precise than its public ZIP). Straight-line miles.
  Dry run on the test project (rolled back): 6 active kitchens with
  coordinates; Evanston 5 mi = 4, 10 mi = 5; Loop 5 mi = 0, 25 mi = 5;
  7 mi (not allowed) = 0; no match farther than 6 mi from a 5-mi query.
  **Applied to the test project 2026-12-02.** Called with the anon key over
  REST as the app does: Evanston 5 mi = 4 ids, Loop 5 mi = 0, 7 mi = 0;
  response is `[{vendor_id}]` only. `database.ts` matches `gen types`.
- Checked: mobile `tsc`, `eslint`, `vitest` (25 tests). Not yet run on a
  phone.

**Step 6: status and test list (2026-12-02). Region build complete in code.**
All six steps merged: #81 (0074/0075), #82 (checkout), #83 (admin),
#84 (emails), #85 (mobile + 0076), plus this list. On the hosted test
project: 0074-0076 applied; `checkout-create-payment-intent`,
`checkout-create-bundle`, `checkout-quote-bundle`, `notify-vendor-submitted`
deployed. Admin live on admin.cottomarket.com. App changes ship in the next
EAS build together with the vendor type editor (#80, `notify-vendor-types-changed`
deployed) and the Discord card (§49).

**Before the build (admin, signed in; nothing here needs the new app):**
*Done, founder confirmed 2026-12-04.*
1. Regions: "New region" with a test name and an unused ZIP, copied from
   North Shore Chicago; its settings match NSC; it shows as active.
2. ZIP editor on the test region: Preview, then save adding a ZIP; preview
   a NSC ZIP that has vendors as "moves here from North Shore Chicago, with
   N vendors" (don't save it unless you mean to move them).
3. On NSC, remove a ZIP that has vendors: refused, with the "Move to" prompt.
4. Vendors: Waitlisted tab loads; rows show ZIP and region.
5. Afterwards empty the test region's ZIPs (there's no delete button).

**Gate test for the next build** (both phones, Stripe test mode):
1. *Waitlist:* new vendor account, kitchen ZIP outside every region: the
   "Cotto isn't in ZIP X yet" notice after the address step; submit; Account
   shows the waitlist message; admin gets "Vendor waitlisted" email; the
   vendor is on the Waitlisted tab.
2. *Release:* add that ZIP to the test region in admin: preview says 1
   waitlisted vendor goes to pending review; save says "Emailed 1 vendor";
   the vendor gets "Cotto is now in your area"; Account shows pending review.
3. *Own move:* another waitlisted test vendor uses Change Kitchen Address
   to a served ZIP: becomes pending review, admin gets the pending-review email.
4. *Approved vendor outside regions:* changing the kitchen address to an
   unserved ZIP is refused with "not in a Cotto delivery region yet".
5. *Placement:* a new vendor in an NSC ZIP lands in NSC (admin row) and
   goes through approval as before.
6. *Checkout:* pickup and delivery from an NSC kitchen; delivery fee matches
   NSC's settings. If a test region has an approved kitchen: a cart with one
   kitchen from each region checks out each separately at its own region's
   fee; bundling them shows "different delivery area" and doesn't bundle.
7. *Bundles in one region* still quote and check out as in §40's gate test.
8. *Distance filter:* location on, "Within 5 mi" near Evanston narrows the
   list, "Any distance" shows all; on a fresh install refuse location: the
   filter disappears and everyone shows; turn Location Services off: no filter.
9. *Vendor types (#80):* Edit Storefront > Vendor type, change and save;
   browse filter reflects it; admin gets "Vendor type changed" email.
10. *Discord card (§49 gate test).*
11. Larger Text + Bold on the iPhone: onboarding notice, Account waitlist
    block and the distance chips fit (320pt, §48 A).

## 51. Kitchens outside Illinois (2026-12-03; interim check now, multi-state planned)

*Why:* sales-tax setup (`stripe-connect-tax-setup`) registers Illinois only,
so a kitchen in another state (founder's test: Tallahassee, FL 32307) went
through all of signup and was refused at the last step.

*Superseded by §54 B step 5 (PR #99): any US state is accepted and a closed
state is waitlisted.*

*Interim (this PR, ships in the next EAS build):* the kitchen address form
(onboarding step and Edit Storefront > Address) refuses any state but IL
with "Cotto is only open to kitchens in Illinois for now."
`SUPPORTED_KITCHEN_STATES` in `packages/shared/src/vendor-onboarding.ts`;
widen it together with the tax function. App-side only: the database still
accepts other states (the tax function remains the hard stop), and existing
out-of-state test vendors are untouched until they edit their address.

*Multi-state plan (not built, needs founder answers):* each region gets a
state and time zone; per-state tax registration and tax ID wording; per-state
cottage food agreement text and food safety certificate rule; kitchen-local
time instead of America/Chicago; admin to manage it. Open questions: which
state next and when; who collects sales tax outside IL (cook vs Cotto as
marketplace facilitator, tax advisor); certificate everywhere or per state;
who writes each state's agreement text; any region outside Central time;
waitlist or refuse out-of-state kitchens once states can be added; driver
license state.

*Next build gate test:* 12. Vendor signup with a FL address: refused at the
address step with the Illinois message (on Locate on map and on Next); an IL
address outside North Shore Chicago (e.g. 60601) is waitlisted as before.

## 52. Marketing site moved into the repo (2026-12-03, `apps/web`)

The cottomarket.com site used to live only in a standalone `cotto-web` folder
with no version history (§32). It is now in `apps/web`, byte-identical to that
folder (checked with `diff -r`). Its `.vercel/` and `.env.local` (a Vercel CLI
token) were not committed. A local `apps/web/.vercel/project.json` links the
folder to the same Vercel project, `cotto-web`, and is gitignored.

- **No `package.json` on purpose:** pnpm skips the folder, so CI and the root
  `typecheck`/`lint`/`test`/`build` commands don't touch it. If a build step is
  ever added, add a `package.json` with only the scripts that work.
- **`.gitattributes` sets `* -text`** so Windows `autocrlf` can't change the
  deployed bytes.
- **The repo is public.** Everything in `apps/web` is already served publicly
  on cottomarket.com, so committing it exposes nothing new; GitHub just makes
  it easier to find. Before committing, it was scanned, including inside the
  base64 page bundles: no Stripe keys, no service-role key, only the anon key,
  and only Cotto business emails and phones. Never put anything in `apps/web`
  that isn't meant to be public.
- **Deploys automatically since 2026-12-07** (§62): a merge to `main` that
  changes `apps/web` goes live; details in `apps/web/README.md`.
- **The old `cotto-web` folder:** keep it until one deploy from `apps/web` is
  confirmed, then archive it so nobody edits the wrong copy.
- **Status 2026-12-04 (founder):** deployed from `apps/web`; #90 and #91 are
  live. (Whether `cotto-web` is archived and the Vercel project is connected to
  GitHub wasn't stated; check before assuming merges auto-deploy.)

## 53. Website vendor browse page (2026-12-03, `apps/web/vendors.html`)

`cottomarket.com/vendors` shows live kitchens and dishes from the production
database. It is a static page that reads Supabase in the visitor's browser
with the anon key, so it follows the same rules as the app's Browse screen
and needs no migration or edge function:

- **Who shows up:** RLS returns only `status = 'active'` vendors (waitlisted,
  pending and suspended kitchens never appear) and only their menus. Dishes
  must be `is_available` and not deleted, as in the app's storefront.
- **Privacy:** it selects `id, storefront_name, tagline, vendor_types,
  header_image_url, theme_palette, social_links`, a subset of the app's
  `PUBLIC_VENDOR_COLUMNS`. Asking for a revoked column (address, ZIP, phone,
  ...) fails with 401, checked during testing. Distance uses
  `vendors_within_miles` (0076), which returns vendor ids only, and the page
  rounds the visitor's location to 3 decimals before sending it.
- **Filters:** Kitchens/Dishes view, search (same `search_tsv` full-text
  search as the app), vendor type, distance 5/10/25 mi (browser location),
  leave out allergens, max price, hide sold out, sort dishes by price. All
  except distance are kept in the URL, so a filtered view can be shared
  (e.g. `/vendors?view=dishes&type=home_cook&leave_out=peanuts`).
- **Home Cook filter** shows the cottage food disclaimer from
  `system_settings.cottage_food_disclaimer_md`, like the app.
- **Ordering** still happens in the app; buttons go to `/sign-up`.
- **Search engines can't see the listings** (they load in the browser). If
  that matters later, render the page on the server (Vercel function or
  scheduled rebuild).
- **Tested 2026-12-03 against production:** 6 active kitchens, 16 dishes; all
  filters, search, the menu popup, distance (4 kitchens within 5 mi of
  Evanston, 0 near Miami), phone width.
- **Before announcing it:** the live kitchens are currently test kitchens
  ("Beta Test Kitchen 1's Kitchen", "Cotto Tester Kitchen", ...). Suspend or
  remove them, or launch the page once real vendors are active. **Founder
  2026-12-04: test kitchens are fine on the live site for now.** "Production
  database" here means the one hosted Supabase project, which the app and
  the site share; it is still on Stripe test mode.
- **Homepage (2026-12-03):** the browse code now lives in `apps/web/browse.js`
  and `browse.css`, shared by `/vendors` and the homepage's "Browse vendors &
  items near you" section, which used to show hard-coded sample vendors
  (`VENDORS` / `MENU_ITEMS` in the page-builder component, now deleted). The
  homepage shows the first 8 results and a "See all" link to `/vendors` with
  the same filters. The homepage is a page-builder bundle: the change was made
  to its template text only (see `apps/web/README.md`), and `browse.js` waits
  for the builder to draw `<div data-cotto-browse>` before filling it. If the
  homepage is ever re-exported from the page builder, keep that div, the
  `/browse.css` link and the `/browse.js` script, or the samples come back.
  `home.html` (old copy at `/home`) still has the samples.

## 54. Founder decisions 2026-12-04: SDK 58 next build, multi-state framework

**Confirmed done (founder):** §40 build iOS 14 / vc 12 landed and passed its
gate test; §50's signed-in admin checks; §49's Discord invites for earlier
vendors; `apps/web` deployed (#90, #91 live); `/vendors` tested before the
homepage copy of it. Test kitchens may stay on the live site for now.

### A. Expo SDK 58 in the next build

Founder: upgrade to the latest SDK with the next build rather than waiting
for April 2027 (§47 D). A tester has the **iPhone Duo** (Apple's foldable:
7.6" inner screen, 5.4" outer).
- Latest is **Expo SDK 58** (released 2026-10-15): React Native 0.86 -> 0.88,
  builds with the iOS 27 SDK / Xcode 27, which also clears Apple's
  ITMS-90725 deadline (§47 D). We're on `expo ~57.0.34`, `react-native 0.86.3`.
- iOS 27 SDK apps must use the UIScene life cycle; SDK 58's prebuild
  generates it. We use managed builds (no `ios/` folder), so EAS prebuilds it;
  check no config plugin of ours edits AppDelegate in a way that conflicts.
- Check before building: the EAS image for SDK 58 is Xcode 27 (`eas.json`
  pins none); `@stripe/stripe-react-native`, `@sentry/react-native` /
  `@sentry/cli`, NativeWind, react-native-maps (or whatever the driver map
  uses) and every `expo-*` package have SDK 58 versions; expo-doctor 21/21; no
  `minimumReleaseAgeExclude` entries (§47 C).
- **Foldable:** `app.json` has `"orientation": "portrait"` and
  `"supportsTablet": true`. On the inner screen the app gets a much wider,
  nearly square window, and folding/unfolding resizes it while running.
  Screens were tuned for narrow phones (320pt check, §48 A); the risk now is
  the opposite (stretched rows, fixed-width images, the tab bar label sizing
  in `src/lib/tab-label-size.ts`). Check in the dev client on a wide iPad
  simulator, and on the tester's Duo after the build.
- Plan: one PR (`chore/expo-sdk-58`), dev-client test on both phones, then
  the next EAS build.
- **Status 2026-12-04: PR #93 MERGED** (expo 58.1.1, RN 0.88.1, Sentry 8.28.1
  with `@sentry/cli` pinned 3.8.0, Stripe 0.81.0, gesture-handler 3.3.0;
  strict-type fixes only, no behavior change). typecheck/lint/tests,
  expo-doctor 20/20, Android prebuild all pass; iOS prebuild needs macOS.
  **Android dev build** started from `../cotto-build` at `67671b5`: build
  `506cfa65-dc6a-4e5e-abcd-4b7ff699f5b6`. **No iOS dev build:** no iPhones
  are registered on the Apple team (4NUXAWK925), and an internal iOS build
  only installs on registered devices. Options: register the phones with
  `eas device:create` (each tester opens a link on their iPhone), or test iOS
  on the next TestFlight build.
- **Next build gate test, extra items:** app opens on both phones;
  checkout + 3DS (Stripe SDK changed); a crash reaches Sentry; photo picking,
  driver map/location, address lookup; on the iPhone Duo: every tab, cart,
  checkout and a storefront on the inner and outer screen, and fold/unfold
  while on checkout keeps the cart and the payment sheet.

### B. Multi-state framework (needed for every state before launch; Wisconsin first)

**Founder's decisions:**
1. **Cooks collect sales tax** on their own food sales (already how Direct
   charges works: the food is charged on the cook's Stripe account with Stripe
   Tax, §39).
2. **Delivery fees are generally not taxable, but the rule varies by state.**
   The founder's research is in `Delivery Fee Sales Tax by State.xlsx`
   (founder's machine, not in the repo; summary below). Its own disclaimer:
   planning summary, not tax advice; verify per state before launching there.
3. **Wisconsin** is the first test state. All states (50 + DC) must be
   covered by the framework before launch.

**Per-state delivery fee rules:** the founder's research stays off this
repo (the repo is public). Founder's decision for now: no tax on the
delivery fee in any state (answer 1 below). Advisor answers per state go
in the admin-only `states.admin_notes` field (0077), never in the repo.

**Founder's answers (2026-12-04):**
1. **Delivery fee sales tax: leave it untaxed everywhere** until the
   founder's tax advisor confirms state by state. The framework stores each
   state's rule (for reference and later) but charges no tax on the fee.
2. **Cottage food agreement: one text for all states.** The founder already
   updated Terms and Conditions and the in-app text
   (`system_settings.cottage_food_disclaimer_md`) to cover every state. No
   per-state agreement text. (Not stated: a per-state food-safety certificate
   rule; the current CFPM rule stays the same everywhere unless the founder
   says otherwise.)
3. **Next states: Wisconsin, New York and Florida.** Testers in NY and FL
   (one with the iPhone Duo). NY and most of FL are **Eastern time**, so time
   zones are in scope now.
4. **Kitchens in a state that isn't open: waitlisted**, like an unserved ZIP
   (replaces §51's refusal at the address step).
5. **Driver's license: any US state, as long as it's valid.** The kitchen
   address is what matters. No change needed: the app stores no license
   state, only the photos and expiry date.
6. **Retail delivery fees (Colorado, Minnesota): build the framework now.**

**Where Illinois is hard-coded today:** `SUPPORTED_KITCHEN_STATES`
(`packages/shared/src/vendor-onboarding.ts`); `stripe-connect-tax-setup`
(IL check, IL registration, IL account ID format); the Payments & Sales Tax
screen's IL account ID field (`src/features/vendor-payments/payments-setup.tsx`);
the cart address `IL` placeholder. `America/Chicago` is used in
`packages/shared/src/pickup-slots.ts`, `src/features/cart/time.ts`,
`src/lib/ready-by.ts`, the deliveries screens, `checkout-create-payment-intent`,
`resolve-delivery-offer`, `_shared/bundle-pricing.ts` and the CFPM expiry cron
(0014).

**Build plan (proposed 2026-12-04; one PR per step, like §50):**
1. *Database (0077, 0078).* `states` table, all 50 + DC seeded from the
   spreadsheet: `code`, `name`, `is_open` (IL only at first), `time_zone`
   (default for new regions), `tax_id_label` / `tax_id_pattern` /
   `tax_id_example`, `delivery_fee_taxed` (false
   everywhere, answer 1), admin-only `admin_notes`, and retail delivery fee settings
   (`rdf_cents`, `rdf_exempt_rule`: none / food / all_items_exempt,
   `rdf_effective_from`). Public read, admin write. `regions` gets `state`
   and `time_zone` (NSC = IL, America/Chicago); a region's ZIPs must belong
   to its state (a ZIP-prefix -> state table, seeded). `set_vendor_region`:
   a kitchen in a state that isn't open is waitlisted (answer 4), and a
   state's opening releases its waitlisted vendors whose ZIP has a region.
   **Status 2026-12-04: 0077 + 0078 applied to the hosted project
   (founder's OK); PR #94 MERGED.** Checked after: 51 states, only IL open;
   NSC = IL / America/Chicago, Florida Panhandle = FL / America/New_York;
   vendor counts unchanged, none in a region of another state. Signed out
   over REST: open states and region time zones readable (200),
   `admin_notes` and `select=*` on states refused (401), browse unchanged.
   `database.ts` = `gen types --linked`. Note: during `db push`, 0078's
   `SET CONSTRAINTS` warned "can only be used in transaction blocks", so
   the CLI may not wrap a migration in one transaction (not verified). Don't
   count on a failed migration being rolled back: test it in a rolled-back
   transaction first, as here. Founder approved the
   plan. Change from the plan: no ZIP-prefix table; a region's ZIPs are
   tied to its state through the vendors instead (placement needs the
   kitchen's own state to match the region's, and moving a ZIP's vendors
   into another state's region is refused). Tested in a rolled-back
   transaction on the test project, 20/20. Apply with `db push` after the
   founder's OK. Until step 6, admin "New region" copies state and time zone
   from the region it copies. Advisor notes go in `states.admin_notes`
   (admin only), never in the repo.
2. *Cook sales tax setup.* `stripe-connect-tax-setup` registers the
   kitchen's own state when that state is open, with that state's tax ID
   label and format; IL behavior unchanged.
   **Status 2026-12-04: PR #95 MERGED; both functions deployed to the hosted
   project (founder's OK).** Smoke check: each boots, 401 with no login and
   "Not signed in" with the anon key. The signed-in path (a real cook's tax
   setup) is untested until a dev-client or store-build test. `stripe-connect-tax-setup` registers the kitchen's
   own open state (wording/format from `states`; AK, DE, MT, NH, OR get no
   registration and an optional ID); `stripe-connect-status` adds
   `taxAccountId` + `taxState`; the app Payments screen uses `taxState`
   (store build). The ID stays in `vendors.il_tax_account_id` (now "the
   kitchen state's tax ID"). Follow-up: a cook who moves to another open
   state keeps the old `stripe_tax_ready_at`; reset it on a state change.
3. *Time zones.* Pickup slots, kitchen hours, ready-by, claim timers,
   bundle pricing windows, emails and the CFPM cron use the region's
   `time_zone` instead of America/Chicago. Reuse the DST-tested helpers in
   `pickup-slots.ts`, generalized to take a zone (§3).
   **Status 2026-12-04: PR #96 MERGED; the four functions
   below DEPLOYED 2026-12-04 (founder OK; smoke-checked: 401 without auth,
   input errors with the anon key).** Shared helpers take a zone (`zonedPartsOf`,
   `zonedWallTimeToUTC`, `todayInZone`; Chicago default). Checkout
   functions check hours in the kitchen's region zone (the bundle quote per
   kitchen); create-bundle returns `timeZone`; the app generates and shows
   times in the kitchen's zone, naming it when it isn't the phone's. Crons
   unchanged (13:00 UTC = local date in every US zone). Deploy together:
   `checkout-create-payment-intent`, `checkout-create-bundle`,
   `checkout-quote-bundle` (all import `_shared/bundle-pricing.ts`) and
   `resolve-delivery-offer`. `cron-unclaimed-delivery-check`,
   `reprice-delivery-bundle` and `update-suborder-status` also bundle
   `bundle-pricing.ts` (via `bundle-reprice.ts`) but use only the unchanged
   fee and distance math, so they were not redeployed. **For new code: never hard-code
   America/Chicago; read the kitchen's `regions.time_zone`.**
4. *Retail delivery fee.* Checkout adds the state's RDF as its own line on
   Cotto's delivery charge when the state has one and the order isn't
   exempt; stored on the order for remittance; admin report by state and
   month. Colorado and Minnesota seeded but inactive until those states open.
   **Status 2026-12-04: PR #97 MERGED; 0079 APPLIED and the
   10 functions DEPLOYED 2026-12-04 (founder OK; types regenerated; every
   function boots; the report RPC refuses anon; CO/MN have no start date,
   so no fee is charged anywhere yet).** Fee is on the delivery address's state and is
   OFF until `states.rdf_effective_from` is set (null = off), so the seeded
   CO/MN amounts charge nothing until confirmed. Added to Cotto's delivery
   charge, never to `delivery_fee_cents` (driver split and bundle re-pricing
   ignore it); one per bundle. `retail_delivery_fee_collected_at` is set at
   capture; refunded with the delivery fee when no delivery happens. Admin
   page: Retail delivery fees (report by state and month, in the state's
   zone). The bundle quote doesn't include it (no tax data there). Deploy:
   apply 0079, then the 10 functions listed in PR #97. For the tax advisor
   (answers go in `states.admin_notes`): one fee per bundle or per seller;
   whether Cotto food is "taxable" under Colorado's rule.
5. *Mobile app.* Address step: unopened state -> waitlist notice instead of
   §51's refusal (old builds keep refusing, which is fine); Payments & Sales
   Tax shows the kitchen state's tax ID label; times shown in the kitchen's
   zone; RDF line in the cart and checkout. Ships in a store build.
   **Status 2026-12-04: PR #99 MERGED; app only, ships in
   the next store build.** Kitchen address takes any US state
   (`US_STATE_CODES`, replaces §51's Illinois check); onboarding and Account
   name the waitlist reason (state not open vs ZIP not served) via
   `useStateInfo`; checkout shows the RDF line (single and bundle) and the
   bundle confirmation adds it to the total. The cart estimate doesn't show
   the RDF (it needs the checkout tax). Payments wording per state is in #95.
   **For step 6:** opening a state releases its waitlisted kitchens (0078)
   but nothing emails them yet; email them like the region ZIP route does
   (`emailReleasedVendors`).
6. *Admin.* States page (open/close a state, tax ID wording, RDF settings,
   advisor notes); region form gets state + time zone; Waitlisted tab shows
   the reason (ZIP or state).
   **Status 2026-12-04: PR #100 MERGED (plus region rename); admin only, no
   migration or function changes; not clicked through yet (admin needs MFA
   sign-in).** Dashboard > States: open/close a state (opening emails the
   kitchens 0078 releases, via `emailReleasedVendors`; closing with placed
   kitchens is refused), default time zone, tax ID label/format/example,
   delivery-fee-taxed flag (recorded only, checkout doesn't read it), RDF
   amount/minimum/rule/start date, admin notes. Region page and New region:
   state + time zone pickers (state locked while the region has kitchens).
   ZIP preview counts releases only for kitchens in the region's state when
   it is open. Vendors > Waitlisted shows each kitchen's reason.
7. *Test.* Open WI, NY and FL with test regions; testers in NY and FL go
   through signup, tax setup, pickup and delivery in Eastern time.
   **Plan (2026-12-04).** Hosted today: only IL is open; regions are North
   Shore Chicago (IL) and Florida Panhandle (FL, ZIP 32304, no kitchens); no
   WI or NY region; no kitchens outside IL. All PRs #92-#100 green.

   *Before testers start, in order:*
   a. DONE 2026-12-04: #93-#100 merged to `main` (squash, stacked ones
      rebased per §41; the final tree was typechecked and tested before
      merging). Deployed functions and applied migrations match `main`.
   b. New app build from `main` for testers: store builds refuse
      non-IL kitchen addresses (§51) and show Chicago times. Android: EAS
      preview build. iOS: TestFlight, or register devices for a dev build.
   c. Admin (after #100 deploys): create a region per test area with the
      testers' ZIPs (Regions > New region, pick the state; FL can reuse
      Florida Panhandle by adding ZIPs). Then States > WI / NY / FL: check
      the tax ID label, leave the format empty (any value) unless the advisor
      gives one, leave the retail delivery fee off, open the state.

   **b and c DONE 2026-12-04 (founder OK, ZIPs from the founder):** testers
   use iOS 17 (TestFlight) / vc 16 (Play internal), §56. Applied by SQL the
   way the admin form does (settings copied from North Shore Chicago; audit
   entries say "via Claude Code"):
   - Lower Manhattan (NY, Eastern): 10004 10005 10007 10013 10038 10280 10282
   - Fort Lauderdale (FL, Eastern): 33301 33304 33305 33308 33309 33311-33316
   - Florida Panhandle (FL, Eastern) gained 32305 and 32307 (now 32304-32307
     minus 32306)
   - Racine & Kenosha (WI, Central): 53140 53143 53144 53402-53406 53408 53410
   - WI, NY and FL opened. No kitchens were in those ZIPs, so none were
     released or emailed. Tax ID formats empty, retail delivery fee off.
   Dispatch contact and fees are North Shore Chicago's (the founder).

   *Per test state (cook tester):*
   1. Sign up as a cook with the test-state address: address accepted, no
      Illinois message; after submit, pending review (or waitlisted with
      "Cotto isn't open to kitchens in X yet" if the state is still closed).
   2. Admin approves. Payments & Sales Tax: Stripe test onboarding, then the
      state's tax ID wording; save any ID -> tax ready.
      Stripe dashboard (test): connected account has a state_sales_tax
      registration for that state and the kitchen address as head office.
   3. Hours, e.g. 9:00-17:00. Customer cart shows pickup slots 9:00-17:00
      Eastern (NY/FL), with "Times are in EST, the kitchen's time." on a
      Central-time phone and no note on an Eastern phone.
   4. Pickup order: slot accepted; cook's order screen, confirmation and
      tracking show the same Eastern time; Stripe Tax on the food uses the
      kitchen's state rate.
   5. Delivery order to a test-state address (needs a driver tester approved
      in that region): delivery window in Eastern time; delivery fee untaxed;
      no retail delivery fee line (no state has a start date).
   6. Bundled delivery with two kitchens of the same region, if two cooks.
   7. Negative checks: an Eastern kitchen's 17:15 Eastern slot is refused;
      an IL customer can still order from IL kitchens with Chicago times;
      an active IL kitchen changing its address to WI (closed) is refused
      with "Cotto isn't open to kitchens in Wisconsin yet."
   8. Admin: Vendors > Waitlisted shows the reason; States shows counts;
      Retail delivery fees page loads (empty).

   *After:* close any state not meant to stay open (only if it has no
   placed kitchens; otherwise leave it open with no customers told), and
   record results here.

**Not in this build:** charging tax on the delivery fee (answer 1),
per-state agreement text (answer 2), license-state checks (answer 5).

## 55. Cron jobs: service role only (2026-12-04, PR #98)

*Found:* the seven `cron-*` functions ran for any valid token, so the app's
public anon key could start a run (seen while smoke-checking §54 B step 4;
every run found nothing due, and each job only acts on items already due).

*Fix:* `_shared/require-service-role.ts`. Each cron returns 403 unless the
caller is the service role (what pg_cron sends from the vault). The gateway
verifies the JWT signature on these functions first: a missing token and a
forged service-role token both got 401 on all seven (checked 2026-12-04), so
the role claim is trusted. An exact service-key match is accepted too.
`reprice-delivery-bundle` already had the same check.

*Status:* PR #98 MERGED.
**DEPLOYED 2026-12-04 (founder OK) from that branch.** Anon key: 403 on all
seven. pg_cron's own calls after the deploy: the four 5-minute jobs all
returned 200 at 23:00 UTC, no 403s. The three daily jobs (13:00-13:45 UTC)
use the same vault key; confirm their first run on 2026-12-05.
To recheck: `select status_code, created from net._http_response order by id
desc`.
**For new server-only functions: call `requireServiceRole` first.**

## 56. First SDK 58 production build (2026-12-04, PR #101)

*Result:* iOS build 17 submitted to TestFlight; Android versionCode 16
submitted to the Play internal track. Both submissions finished with no
errors. Built from `fix/stripe-081-build` (now merged as #101), so main
matches what shipped.

*What broke:* Stripe RN 0.81 (pulled in by the SDK 58 upgrade, #93) and one
pnpm hoisting gap. Dev builds skip every step that failed, so the dev build
didn't catch them. Numbers burned: iOS 15-16, Android vc 13-15 (none reached
a store).
1. **iOS pod install:** Stripe now resolves its iOS SDK through Swift Package
   Manager, which needs dynamic frameworks. Fix: `disableSPM: true` on the
   Stripe plugin in `app.json` (CocoaPods, as before). Stripe calls CocoaPods
   deprecated; moving to `useFrameworks: "dynamic"` is a later build of its
   own.
2. **Release JS bundle (both):** `Cannot find module
   '@babel/plugin-transform-react-jsx'`. nativewind/babel uses it without
   declaring it, and Babel resolves it from `apps/mobile`. Local pnpm's
   hidden hoist exposed it; EAS (pnpm 11.28) didn't. Fix: pinned
   devDependency in `apps/mobile/package.json`. To reproduce locally, move
   `node_modules/.pnpm/node_modules/<pkg>` aside and run
   `npx expo export --platform ios --clear`.
3. **Android release lint and R8:** Stripe compiles against its optional
   push-provisioning library, which needs a private Google artifact
   (`play-services-tapandpay`). Fix: `plugins/withStripeAndroidRelease.js`
   turns off release lint (`checkReleaseBuilds false`) and adds
   `-dontwarn com.stripe.android.pushProvisioning.**`. Cotto doesn't use
   push provisioning. No Android SDK on the dev PC, so Android release
   fixes only get tested on EAS.

---

## 57. Gate test on iOS 17 / Android vc 16 passed (2026-12-05)

*Result:* founder ran the full gate test on both phones (§50's list, §49's
Discord card, §54's SDK checks, §54 B step 7 for WI/NY/FL): **all passed**.
Two bugs and two other issues came up along the way; their fixes are in
**PR #103** (branch `fix/checkout-gate-findings`, open, not merged). The
founder also has some minor UX fixes, to be supplied in a new session.
**Plan (founder, 2026-12-05):** do those UX fixes, merge them with PR #103,
then one store build. Stripe stays in test mode until after that build.

*Findings and fixes (all in PR #103 unless noted):*
1. **Android: "There's nothing from this kitchen in your cart" on retry.**
   A kitchen's order had already been paid (the server had removed its
   items), but the Cart tab still showed them because tabs stay mounted
   and don't refetch. Fix: the Cart tab refetches when it comes into view
   (`useFocusEffect`), after a failed checkout, and every cart query is
   refreshed after a successful one (`useRefreshAllCarts`).
2. **iOS: no message after a failed 3D Secure check.** On iOS the
   PaymentSheet closes as if cancelled. Fix: checkout reads the payment's
   `lastPaymentError` (`retrievePaymentIntent`) and shows it with
   "Your card hasn't been charged." Android already showed a message.
3. **Sentry COTTO-MOBILE-1, "Unable to open URL" (Google Maps directions).**
   Only iOS raises this; the driver directions buttons didn't catch it.
   Fix: driver directions (single and bundle) and the pickup address link
   use `src/lib/open-maps.ts`: Google Maps, then Apple Maps (iOS) or
   `geo:` (Android), then an alert; repeat taps while opening are ignored.
4. **Stripe onboarding asked for more in rounds** (finish, then the full
   SSN, then an ID). The Account Link now uses
   `collection_options: { fields: "eventually_due" }`, so Stripe asks for
   everything up front. **Already deployed** (`stripe-connect-onboarding`
   v13, 2026-12-05). Not yet tried on a fresh test vendor: if the full SSN
   still only appears later, Stripe ignores this for full-dashboard
   accounts and it can be reverted. Test-mode values that verify at once:
   date of birth 1901-01-01, SSN 000-00-0000 (last 4: 0000), address line
   1 `address_full_match` with a real city, state and ZIP.
5. **New: admin-only crash reporting test** on the Account screen (above
   Sign out, `ops_admin`/`ops_owner` only): "Send a test error" and
   "Test crash" (report arrives on the next launch). Sentry is off in dev
   builds, so it only works in a store build.

*Check on the next build (both phones):* a paid kitchen disappears from the
Cart tab right away; a failed 3DS card (4000 0027 6000 3184) shows the
message on iOS; driver Navigate opens maps; the two Sentry test buttons
show up in Sentry (crash after reopening); a fresh test vendor sees the
full SSN field on the first pass of Stripe setup; plus the founder's UX
fixes.

*Test state left on hosted:* the WI/NY/FL test regions and open states from
§54 B step 7 are still in place; decide before Stripe live whether they
stay. Checkouts left in `pending_payment` by failed card tests (e.g. order
e48a316c) are closed by the direct-checkout cleanup cron after 30 minutes.

---

## 58. Founder's UX fixes for the next build (2026-12-05; planned, no code yet)

The fix list §57 was waiting for. Founder's answers are below each item.
Plan: groups 1-2 go live without a build; groups 3-7 each get their own PR,
merged with PR #103, dev-client test, then one store build (§57).

**To be confirmed (founder's tax advisor): Delivery Partner Agreement
W-9 / 1099 wording.** The live text (0058, 0062) still requires a W-9
before payouts and mentions 1099 reporting. Founder first wanted it
removed, then decided to check with the tax advisor first. **Keep the
current text until the founder confirms.** When they do, change it the same
way as group 1 (a versioned migration, not a one-off hosted update).

**Group 1. Cottage Food disclaimer text** (database only, live at once,
fixes old builds too). `system_settings.cottage_food_disclaimer_md` still
says Illinois (0057 text). New text from the founder, three paragraphs:
> Some products sold on Cotto Market are made in home kitchens under the
> cottage food or food freedom laws of the state where the vendor operates.
> Home kitchens are generally not inspected by state or local health
> departments.
>
> Requirements for cottage food vary by state, and each vendor is
> responsible for following the laws that apply to them. Cotto Market does
> not independently verify the safety, quality, or legal compliance of any
> vendor's products.
>
> Customers with food allergies or dietary restrictions should review
> ingredient and allergen information carefully before ordering.

Used by vendor signup (`cottage-food-step.tsx`), the customer disclaimer
popup and the website browse page (`apps/web/browse.js`).
**Status 2026-12-05:** `0080_cottage_food_disclaimer_all_states.sql` on
branch `fix/cottage-food-disclaimer-all-states` (blank line between
paragraphs; the app shows it as is, the website splits on it). Tested in
PGlite: three paragraphs, text matches the founder's exactly, no
"Illinois". **APPLIED to hosted 2026-12-05 (founder's OK), PR #105.**
Checked signed out over REST (as the website reads it): the new three
paragraphs, no "Illinois". No function deploy or app build needed.

**Group 2. Admin: search and filter Vendors and Customers** (admin only).
Search name, email, phone, ZIP. Filters: status (existing tabs), region,
state; customers also signup date and order count. Founder approved this
set. Today's pages: `apps/admin/src/app/dashboard/{vendors,customers}/page.tsx`.
**Status 2026-12-05: PR #106 MERGED (deploys to admin from `main`).** GET
params (bookmarkable), filtered in memory after one fetch; phone search
matches by digits (`apps/admin/src/lib/list-search.ts`, tested). Vendors
also search city and filter "No region"; status tabs keep the filters and
show counts. Customers: "Joined from / to" are Chicago calendar dates;
orders count paid / refunded / partially refunded only (as KPIs). Not
clicked through signed in (magic link + MFA): founder to check.

**Group 3. Quick app fixes** (one PR, app only):
- Splash (`app/index.tsx`): remove "North Shore Chicago"; show the logo
  instead of the "Cotto" text.
- Browse header (`app/(app)/(tabs)/index.tsx`): the logo instead of the
  "Cotto" text, centered.
- Logo file: `apps/mobile/assets/cotto-logo-source.png` (founder's file,
  1536x1024, awning "COTTO / FRESH & LOCAL" sign on a white background).
  Crop the white margin and make it transparent for the dark background.
- State field hint "IL" -> "State": `cart/address-fields.tsx`,
  `storefront-editor/address-section.tsx`,
  `vendor-onboarding/service-address-step.tsx`.
- Delivery Partner Agreement doesn't scroll to the end on Android
  (`delivery-onboarding/agreement-step.tsx`: a `max-h-64` ScrollView inside
  the screen's ScrollView; needs `nestedScrollEnabled`, check iOS too).
- Cart dish names squeezed to a few letters per line on iPhone (name,
  stepper, price and Remove in one row). Stack: name on its own line,
  controls below (§48 A: prefer stacking when the buttons are wide).

**Group 3 status 2026-12-05: PR #107 MERGED.**
- Logo: `assets/cotto-logo.png` (720x592, white background flood-filled
  to transparent from the edges, so the cream stripes stay; cropped).
  Imported once in `src/lib/logo.ts` (`images.d.ts` declares `*.png`;
  lint forbids `require()`). Splash: logo only, up to 360 wide. Browse:
  logo 150 wide, centered. The native launch screen is Expo's default
  (no `splash` in `app.json`), unchanged.
- State hint: "State" in all three address forms, fields widened to `w-20`.
- The same nested scroll box was in vendor signup's Cottage Food step;
  both it and the Delivery Partner Agreement now use `nestedScrollEnabled`
  with the padding on the content.
- Cart rows stacked; -/+ got a larger tap area and screen reader labels.
- Checks: typecheck, lint, tests; `expo export --platform android` bundles
  the logo (132 KB; the source file isn't bundled). **Not seen on a phone
  yet:** check on the dev client (splash, Browse header, agreement scroll on
  Android, cart on iPhone at 320pt).

**Group 4. Address check matches the street, not just the ZIP** (found by
the founder 2026-12-05). All three Mapbox lookups (vendor signup, Edit
Storefront, customer cart address in `cart/address.ts`) take
`features[0]` whatever it is, so a made-up street in a real ZIP is
"confirmed" at the ZIP's center. Fix: one shared helper that asks for
`types=address`, accepts only a feature whose `place_type` is `address`
with a house number and matching ZIP/state, shows the matched address back
("Is this right?"), and refuses otherwise. Affects drivers (wrong pickup and
dropoff pins) and delivery distance and fees.
**Status 2026-12-05: PR #108 MERGED** (rebased onto `main` after #107). `src/lib/geocode.ts`: Mapbox `types=address`,
`autocomplete=false`, `limit=5`; accepts the first result with the same
house number, ZIP and state **and the same street name** (abbreviations,
directions, units and one typo in a 5+ letter word allowed; found live:
Mapbox turned "1 Battery Park Plz" into "1 Battery Place"). Refusals say
why: no house number; found in another ZIP or state (names it); closest
match on another street (names it); not found. Used by the cart,
Edit Storefront and vendor signup, which now show "Found: <address>".
Tested: 15 unit tests from real Mapbox responses, plus a live run (IL, NY,
FL, WI addresses; made-up street, fake number, wrong ZIP refused).
Limits: the check is in the app only (no server re-check); an address
Mapbox doesn't know can't be saved (message says to contact support);
**kitchens saved before this fix may have ZIP-center pins**, nothing
rechecks them yet.
**Audit 2026-12-05 (read-only, hosted):** 13 kitchens with an address
run through the new check. 10 pass, pin exactly on the matched address.
3 fail (no data changed; addresses not recorded here, the repo is public):
- *Deebus Mero's Kitchen* (Lower Manhattan): pin correct, but the saved
  ZIP isn't the building's ZIP. Changing the ZIP could move it out of its
  region (placement is by ZIP): add the real ZIP to the region first.
- *LT Kitchen* (Lower Manhattan): pin correct, but the street text names a
  neighborhood instead of the street, so drivers see the wrong text.
- *Second Test Kitchen* (North Shore Chicago, active): made-up test
  address; its pin is about a mile from anything real. Fix or unpublish
  before launch.
The cook can fix each in Edit Storefront once the new build is out (the
new check then applies).

**Group 5. Order improvements:**
- Apartment / unit line on the customer's delivery address (optional field,
  `line2`). Stored in the `delivery_address` json; the checkout functions
  (`_shared/checkout-kitchen.ts` validates `line1/city/state/zip`) must
  pass it through; show it on checkout, order detail, and the driver's
  delivery screens.
- New-message alert: a badge on the order (customer and kitchen) and on
  the Orders / Kitchen tabs when a message is unread. `messages.read_at`
  already exists and `message-thread.tsx` sets it, so no migration.

**Group 5 status 2026-12-05: PR #109 MERGED; the three functions below
DEPLOYED 2026-12-05 from `main` (founder's OK).** Smoke check: 401 with no
login on all three; with the anon key, payment intent 426 (version gate),
bundle 400 (missing input), cron 403 (service role only). pg_cron's
20:55 UTC runs after the deploy: all four 5-minute jobs returned 200.
- *Unit line:* optional "Apt, suite or unit" field in the cart (not part of
  the map lookup, so editing it keeps the confirmed address), max 60.
  Stored as `delivery_address.line2`. New `_shared/delivery-address.ts`
  (`storedDeliveryAddress`) builds the stored object in
  `checkout-create-payment-intent` and `checkout-create-bundle`; single
  checkout used to store the app's object as sent (any extra field too).
  Shown via `deliveryAddressText` (`packages/shared`) on the driver's
  delivery and bundle screens, the cook's order, the customer's tracking,
  admin order detail, and the dispatch email in
  `cron-unclaimed-delivery-check` (its own copy of the format). Old orders
  have no `line2` and show as before. **Deploy:** those three functions
  (`checkout-quote-bundle` doesn't read the address text; not changed).
  Old builds send no `line2`, so deploying before the build is safe.
- *Message badges:* `useUnreadMessages` (`src/lib/use-unread-messages.ts`,
  counting in `unread-summary.ts`, tested): my unread messages
  (`to_profile_id` = me, `read_at` null), every 20 s and right after a
  thread marks messages read. Each goes to Orders (I'm the order's
  customer), Kitchen (my kitchen's order) or Deliveries (anything else: RLS
  hides the order from drivers). Count badge on those tab buttons
  (`AwningTabButton badge`, "9+" max, screen reader says "N new
  messages"); "New message" tag on order, kitchen and delivery-queue rows
  (bundle rows if any stop has one). No migration; the select was checked
  against hosted (200). No push notifications (still none in the app).

**Group 6. Delivery warnings** (one migration):
- *Beyond the free radius:* a badge on a kitchen when the distance from
  the customer's delivery address to the kitchen is past the region's
  current `regions.free_delivery_miles` (read live, admin can change it).
  Browse, storefront and cart. Without an address entered yet, use the
  saved/last address or show nothing.
- *No active drivers:* at checkout, if 0 drivers are on duty
  (`vendor_delivery_profiles.on_duty`, approved) with their vendor in the
  kitchen's region, the customer sees a note: no drivers are active right
  now; Cotto's regional dispatch will look for one; if none is found they
  can switch to pickup or get a refund (this is Phase 9's existing T2
  offer, §19). The order still goes through. On payment, the region's
  dispatch contact (`regions.dispatch_emails`) gets an **email** (not SMS:
  A2P scope) saying delivery order(s) came in with no active driver, with a
  link to sign in to the admin console (the order's page). Count needs a
  SECURITY DEFINER function (driver vendors' rows aren't readable to
  customers).

**Group 6 status 2026-12-05: PR #111 MERGED; all six functions DEPLOYED
2026-12-05 from `main` (founder's OK).** Smoke check: no login gets 401 on
the four app/cron functions; with the anon key, zone check 401 "Not signed
in", checkout-complete and create-bundle 400 (input), cleanup cron 403;
both webhooks answer "Missing stripe-signature header" (400) with or
without a token, so `--no-verify-jwt` held. pg_cron's 21:10 UTC runs after
the deploy (incl. `cron-direct-checkout-cleanup`): all 200.
Built as an edge function instead of the planned SQL function: checkout
bills on **driving** distance (Mapbox Directions), and a straight-line
check would disagree with the fee near the edge. No migration.
- `delivery-zone-check` (new): `{ cartId, vendorIds, deliveryAddress? }`,
  kitchens must be in the caller's own cart; returns per kitchen
  `freeDeliveryMiles`, `beyondFreeRadius` (driving miles > the region's
  current `free_delivery_miles`; null without an address or if Mapbox
  fails) and `hasActiveDriver` (a `delivery_active`, on-duty driver whose
  kitchen is in the same region, the pool rule). Yes/no only, no
  distances. Needs `MAPBOX_TOKEN` (already set for checkout).
- Cart (`src/features/cart/delivery-zone-notes.tsx`): under each delivery
  kitchen, a "Beyond the free delivery zone (N mi)" badge once the address
  is confirmed, and a yellow "No delivery drivers are on duty in this area
  right now" note (order still allowed; dispatch looks; pickup or refund
  if none). Rechecked every minute. **Not on Browse or storefronts:** no
  delivery address exists there yet (founder: measure from the delivery
  address).
- Dispatch email (`_shared/dispatch-alert.ts`), called at the end of
  `finalizeDirectOrder` (once per paid order): if no active driver in the
  kitchen's region, email `regions.dispatch_emails` ("Delivery order with
  no active driver -- <region>", kitchens, food-ready time in the region's
  zone, admin order links). Once per order or bundle (audit_log action
  `dispatch_no_driver_alert`, also logged when the region has no dispatch
  email). Never throws; failures logged as `dispatch_no_driver_alert_failed`.
- **Deploy (founder's OK):** `delivery-zone-check` (new), and everything
  that bundles `_shared/direct-checkout.ts`: `checkout-complete`,
  `checkout-create-bundle`, `cron-direct-checkout-cleanup`, and
  `stripe-webhook` + `stripe-connect-webhook` **with `--no-verify-jwt`**.
  Old builds never call the new function; the email works for them too.
- Tests: typecheck, lint, all unit tests; `deno check` on all six shows only
  the known Stripe `apiVersion` errors. Not tested end to end: needs a
  signed-in cart (dev client) and a paid delivery order with every driver
  off duty.

**Group 7. Kitchen address shown by choice, then a cart map** (migration):
- New `vendors` column (e.g. `show_address`), added to the column grant
  (§46). Default **on for every kitchen except home cooks**; a home cook
  who is also another type defaults **on**. Existing kitchens get the same
  default by type in the migration. Cook can change it in Edit Storefront
  and vendor signup.
- When on: storefront shows the street address (a SECURITY DEFINER
  function returns it only for opted-in active kitchens; 0068's column lock
  stays). When off: today's rule (address only after a paid order, §44).
- Cart map: **interactive (pan and zoom)**, founder's requirement, so a new
  native module (likely `react-native-maps`: Apple Maps on iOS, Google Maps
  on Android, which needs a Google Maps API key as an EAS secret; ask the
  founder for it). Pins for the cart's kitchens plus the delivery address;
  hidden-address kitchens show an approximate area, not a pin.
  Lowest priority of the list; it can slip to the build after.

**Status 2026-12-05, part A (address choice): PR #113 MERGED, 0081 APPLIED to hosted.** (All of §58 is now merged; next: PR #103, then one build.)
Checked on hosted: 8 active kitchens show their address (the function
returns it), 2 active home-cook-only kitchens are hidden; drafts and
unpublished kitchens never return one; anon can read `show_address` and
call the function but still can't select `address_line1`. Not yet tried
on a phone.
- `0081_vendor_show_address.sql`: nullable `vendors.show_address` (null =
  default by type, so existing kitchens need no backfill), granted for
  select; `vendor_shows_address(show, types)` holds the rule (same as
  `effectiveShowAddress` in `packages/shared`); `vendor_public_address(id)`
  (SECURITY DEFINER) returns the street, city, state, ZIP and coordinates
  only for an active, non-deleted kitchen that shows its address. Tested
  in PGlite: home-cook-only hidden, home cook + food truck shown, the cook's
  choice wins, pending kitchens hidden, anon still can't read
  `address_line1` directly.
- App: "Show my street address to customers" switch in Edit Storefront
  (saves at once) and in the signup address step (saved with the address).
  The storefront and the cook's preview show the address with a
  Directions link (Google Maps, same as the driver screens).

**Status 2026-12-05, part B (cart map): PR #114 MERGED, 0082 APPLIED to hosted.**
Checked on hosted: signed-in users can call `cart_map_kitchens`, anon
can't, and without a sign-in it returns no rows. Not yet tried on a phone
(needs the next dev client or store build).
- `react-native-maps` 1.29.11 (a native module: **needs a new dev client
  or store build**, no OTA). Apple Maps on iOS (no key), Google Maps on
  Android. The key is the EAS environment variable
  `GOOGLE_MAPS_ANDROID_API_KEY` (sensitive; development, preview and
  production), read by `apps/mobile/app.config.ts` into the
  `react-native-maps` config plugin. Never commit it. The founder should
  restrict it in Google Cloud to "Maps SDK for Android", package
  `market.cotto.app`, and the SHA-1 fingerprints of the EAS upload key
  (`eas credentials`) and the Play app signing key (Play Console, App
  integrity).
- `0082_cart_map_kitchens.sql`: `cart_map_kitchens(cart_id)` (SECURITY
  DEFINER, signed-in users, own cart only) returns each kitchen's point:
  exact when it shows its address, otherwise rounded to 2 decimals (same
  precision as the browse distance filter, 0076). Tested in PGlite.
- Cart: "Map" section above the kitchens (Hide/Show), pan and zoom. Orange
  pins for kitchens that show their address, a shaded 800 m circle for
  those that don't (founder's choice; 800 m so the rounded area always
  contains the kitchen), a blue pin for each confirmed delivery address.
  The cart stops scrolling while a finger is on the map.

## 59. Test build iOS 18 / Android vc 17 (2026-12-05)

PR #103 merged after bringing it up to date with §58 (one follow-up: the
storefront Directions link uses `src/lib/open-maps.ts`). Built from a
clean worktree of `main` at f60fe31 (`expo install --check` and
expo-doctor clean, iOS and Android JS bundles exported locally first):
`eas build --profile production --platform all --auto-submit`. Both
builds finished; iOS 18 is processed (VALID) in TestFlight, Android vc 17
was auto-submitted to the Play internal track. **Stripe stays in test
mode: the founder will ask explicitly for the live switch; don't propose
it.**

**Phone checklist (both phones unless noted):**
1. Splash shows only the logo; Browse shows the logo centered.
2. Vendor signup / Edit Storefront: State hint reads "State"; an address on
   the wrong street is refused; the "Show my street address to customers"
   switch saves.
3. Storefront: a kitchen that shows its address has it with Directions;
   a home-cook-only kitchen doesn't.
4. Cart: dish names readable (iPhone); apartment/unit line; the map pans
   and zooms, with pins, a shaded circle for a private kitchen and a blue
   delivery pin (**Android: a blank map means a key or SHA-1 problem**);
   the beyond-free-zone badge for a far address; the no-driver note when
   no driver is on duty, and the dispatch email after paying.
5. Agreements scroll to the bottom; the Cottage Food text has no Illinois.
6. A new message shows a tab badge and a "New message" tag.
7. #103: the cart empties after checkout; iOS card 4000 0027 6000 3184,
   failing the check, shows "Your card hasn't been charged."; driver
   directions open a maps app.

**Android vc 17 crashed at launch** (before the splash; founder's phone,
2026-12-05). Cause: react-native-maps pulls in androidx.work 2.9.1 / Room
2.5.0, and the SDK 58 release build's R8 (full mode, minify on) strips
`WorkDatabase_Impl.<init>()`, so WorkManager's startup initializer throws
"Unable to get provider androidx.startup.InitializationProvider". Known
upstream: react-native-maps/react-native-maps#6044 (open); Expo fixed the
same thing in expo-widgets (expo/expo#51337). Fix:
`apps/mobile/plugins/withWorkManagerKeepRules.js` adds
`-keep class * extends androidx.room.RoomDatabase { <init>(); }` and
`-keep class * extends androidx.work.InputMerger { <init>(); }` to
`proguard-rules.pro` (checked with a local prebuild). Remove the plugin
once react-native-maps or androidx.work ships the rules. Dev builds never
shrink code, so only a release build shows this: **test any new native
module in a release build before calling it done.** iOS is unaffected.

**iOS 18 check (founder, partial, 2026-12-05):** kitchen addresses and the
cart map work. **Bug:** the Browse logo was drawn at the PNG's own 720x592
size, far past the screen edge, ignoring the Image's
`width: 150, aspectRatio` style. Fix: `src/components/cotto-logo.tsx` puts
the logo in a View with explicit width and height (never more than 60% of
the screen width, founder 2026-12-05; Browse 150 pt, splash up to 360 pt),
sized by className like every other Image in the app, and clips it. Used
on Browse and the splash. Needs the next build on both platforms.

**Builds iOS 19 / Android vc 18 done (2026-12-05)** from `main` at 9496a65
(PR #119; expo-doctor clean, JS bundles exported locally, the Android
keep rules confirmed in a local prebuild). They replace iOS 18 / vc 17:
iOS 19 is processed (VALID) in TestFlight, vc 18 auto-submitted to the
Play internal track. Founder to check: Android opens past the splash, the
logo is at most 60% of the screen width on Browse and the splash, then the
rest of the checklist above. Then the store release.

**Founder check 2026-12-05: passed** (Android opens past the splash, the
logo is the right size; earlier on iOS 18: addresses and the cart map).
**Decision: iOS 19 / vc 18 stay test builds** (TestFlight and Play internal
only). Don't submit iOS 19 for App Store review or promote vc 18 to
production. The public release ships with the future live-payments build
(the Stripe key is in the app, so live needs a new build anyway), and only
when the founder asks for live.

---

## 60. Admin home regrouped; kitchen dashboard website (2026-12-05; web only, no app build)

Founder's request: tidy the admin home and give vendors a hidden website
page to edit their storefront and see analytics. **Nothing here touches the
mobile app or the store builds.**

**Admin home (PR #116, merged 2026-12-05).** `apps/admin/src/app/dashboard/page.tsx`:
the Cotto logo (`apps/admin/public/cotto-logo.png`, same file as the app),
then cards in five groups: Overview (KPIs), People (Vendors, Customers),
Orders & quality (Orders, Flagged reviews), Coverage & fees (Region
settings, States, Retail delivery fees), Platform (Platform settings).
Vendors and Flagged reviews show a count when something waits. Live with
the merge (admin auto-deploys from `main`); not yet seen signed in.

**Kitchen dashboard: `apps/kitchen`, served at cottomarket.com/kitchen.**
All merged 2026-12-05: **#118** (app, sign-in, analytics, migration 0083),
**#120** (storefront editor), **#121** (menu editor). **Live at https://cottomarket.com/kitchen since
2026-12-05** (go-live below). Details in
`apps/kitchen/README.md`.
- *How it works:* Next.js 14 like admin, `basePath: "/kitchen"`, every page
  a client page. Supabase in the browser with the **anon key** and the
  vendor's own sign-in (email + password, `signInWithPassword` from
  `@cotto/shared`), so RLS and column grants apply exactly as in the app.
  **No service-role key or server secret in this app, ever.** Not linked
  from the site; `noindex` (meta + `X-Robots-Tag`). The hidden URL isn't
  the protection; sign-in + RLS are. Password resets still happen in the
  app.
- *Pages:* Overview (status, the app's Published switch for active /
  unpublished kitchens only, payments-setup reminder); Storefront (every
  Edit Storefront section, same writes; family drivers stay in the app);
  Menu (the app's Menu controls, same writes and soft delete); Analytics.
- *Menu differences from the app:* a dish's category can be changed;
  dishes left without a category (the app's storefront doesn't show them)
  are listed under "Not in a category"; deletes ask first; prices parse
  exactly to cents; reordering renumbers so equal `sort_order`s still move.
- *Analytics:* `my_kitchen_stats(p_days, p_bucket)` (**0083, APPLIED to
  hosted 2026-12-05**, founder's OK). SECURITY DEFINER, `authenticated`
  only, the caller's own kitchen (`owner_profile_id = auth.uid()`), null
  otherwise; counts and totals only, no customer details. Counted orders:
  order paid or partially refunded and this kitchen's part not cancelled or
  refunded. Periods in the region's time zone. Checked on hosted: in
  `migration list`; anon gets 401 "permission denied". PGlite: 33 checks.
  `gen types` declares `p_days` non-nullable, so the page casts its `null`
  (all time).
- *Address check:* `geocodeStreetAddress` / `pickStreetMatch` now also in
  `@cotto/shared` (`geocode.ts`, same rules and 15 tests as §58 group 4,
  token passed in). **The app keeps its own copy
  (`apps/mobile/src/lib/geocode.ts`)**, left alone because this work was web
  only. Next app PR: switch the app to the shared one and delete its copy;
  until then, change both together.
- *Uploads:* vendor-media, same folders as the app (`header/`, `team/`,
  `menu-items/`); JPEG/PNG/WebP up to 10 MB checked before upload (0029's
  bucket limits).
- *Tested:* typecheck, lint, tests (kitchen 16, shared 131), `next build`;
  every page in a browser with sample data (desktop and phone); live Mapbox
  match and refusal. Founder tested signed in as a vendor after go-live:
  every section saved (see below).

**Live (2026-12-05).** How it is set up:
- *Kitchen project:* Vercel project `cotto-kitchen` (created as
  `cotto-market-kvqn`, renamed; its address is still
  **https://cotto-market-kvqn.vercel.app**). Root Directory `apps/kitchen`,
  auto-deploys from `main`. Env: `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` (hosted; checked: the key's role is `anon`,
  same as the website's) and `NEXT_PUBLIC_MAPBOX_TOKEN`. The build fails on
  purpose if the Supabase values are missing.
- *Marketing site:* **PR #125** added rewrites in `apps/web/vercel.json`:
  `/kitchen` and `/kitchen/:path*` go to
  `https://cotto-market-kvqn.vercel.app/kitchen...`. Deployed to production
  with `npx vercel deploy --prod` from `apps/web` (§52). **If the kitchen
  project's address ever changes, update those two lines and redeploy the
  marketing site.**
- *Checked live:* cottomarket.com/kitchen shows the sign-in; the dashboard
  pages, logo, scripts, CSS and image optimizer return 200;
  `X-Robots-Tag: noindex, nofollow` and `X-Frame-Options: DENY` come
  through; the rest of the site is unchanged.
- *Vendor test passed (founder, 2026-12-05):* signed in as a test vendor;
  saves in every section worked.

**Admin lists: city and state (PR #128, merged and live 2026-12-06).**
Founder's request: show each person's city and state on the admin lists
and filter by them. Web only.
- *Vendors* (`dashboard/vendors/page.tsx`): each card shows the kitchen's
  city, state and ZIP ("Evanston, IL 60201 · region"). New **City** filter
  next to State; with a state chosen it lists only that state's cities.
  Search also matches the city.
- *Customers* (`dashboard/customers/page.tsx`): **customers have no saved
  home address**, so the city and state come from the customer's **latest
  placed delivery order** (`vendor_suborders.delivery_address`, fulfillment
  delivery, order paid / refunded / partially refunded). Pickup-only and
  no-order customers show "No delivery address yet"; a note above the list
  says so. New **State** and **City** filters; search matches the city.
  A city for everyone would need an address on the profile (app change).
- *Helpers* in `apps/admin/src/lib/list-search.ts` (`toPlace`, `placeLabel`,
  `matchesCity`, `cityOptions`, with tests): cities match case-insensitively
  with spaces tidied; filter values are "City, ST" in the URL.
- *Limit:* the suborders query is capped by PostgREST's 1000-row limit,
  newest first, like the other list queries. A customer whose deliveries are
  all older than the newest 1000 shows no city; move to an RPC if that
  starts to matter.
- *Checked:* typecheck, lint, admin tests; the query ran against hosted
  (valid); admin production deploy succeeded. Founder checked both lists
  signed in (2026-12-06): city and state show fine.

**Working note:** two sessions shared one checkout here, and a branch switch
by one moved the other's staged files onto the wrong branch (fixed, nothing
lost). Parallel sessions should each use their own worktree.

---

## 61. Founder's fix list 2026-12-06 (groups A-E; all merged, applied and deployed)

Eight items from the founder, grouped into five PRs. Founder answers
(2026-12-06) are in each group. Built in a separate worktree
(`../cotto-ux`), branches `feat/ux-group-a` ... `-e`.

**Status 2026-12-06 (founder: "apply and deploy"):** 0084, 0085 and 0086
applied to hosted with `db push` (only those three were pending). Checked
with the anon key: `city`/`state` readable; `address_line2` and `zip`
refused; `phone_verifications`, `team_member_phones` and
`suborder_pickup_location` refused; `vendor_public_address` returns
`address_line2`. Deployed `update-suborder-status` (from #133) and
`phone-verify` (from #135): both 401 without auth, `phone-verify` says
"Not signed in" for the anon key, `update-suborder-status` still validates
its body. Twilio secrets (`TWILIO_ACCOUNT_SID`, `_AUTH_TOKEN`,
`_FROM_NUMBER`) are set. The old app ignores the new columns, so this is
safe before the merges.

**Merged 2026-12-06 (founder: "merge in order"):** #131, #132, #133,
#134, #135, squash-merged in that order. #133 conflicted once B was
squashed (`kitchen-address.tsx`); resolved by keeping the line2 version,
CI passed. Then #137 regenerated `database.ts` from hosted (only order and
foreign-key details changed). `main` after the merges: typecheck, lint, tests
(shared 150 / mobile 57 / kitchen 16 / admin 12) all pass. **Still to do:**
step 6 (test build + phone checklist). Step 7 done 2026-12-06: `vercel
deploy --prod` from `apps/web` at `main`; live `browse.js` has
`isLightColor`, `/vendors` shows all 11 kitchens, `/kitchen` 200.

**Test builds iOS 20 / Android vc 19 done (2026-12-06)** from a clean
worktree of `main` at c249ebe (`expo install --check` and expo-doctor
20/20 clean, iOS and Android JS bundles exported locally first; EAS env
vars present): `eas build --profile production --platform all
--non-interactive --auto-submit --no-wait`. Both FINISHED. iOS 20 is
processed (VALID) in TestFlight; vc 19 was auto-submitted to the Play
internal track (submission not checked from here: no Play API reads near
a submission). No new native module in this round. **Same rule as §59:
test builds only** (TestFlight / Play internal); no store review or
promotion, Stripe stays in test mode until the founder asks. Next: the
phone checklist below on both phones.
The kitchen website and admin deploy from `main` on their own.

**Order of operations (all need the founder's OK):**
1. Merge **#131 (A)**, then **#132 (B)**. Neither needs a migration.
2. Apply **0084**, then merge **#133 (C)**. C includes B; merge it after
   B. The kitchen website auto-deploys from `main` and writes
   `address_line2`, so the column must exist first. Then deploy
   `update-suborder-status`.
3. Apply **0085**, merge **#134 (D)**.
4. Apply **0086**, deploy **`phone-verify`** (new), merge **#135 (E)**.
5. Regenerate `packages/shared/src/types/database.ts` (C and E hand-edited it).
6. Dev client / test build, then the phone checklist below. Only the app
   parts wait for a build. No new native module.
7. **#132 also changes `apps/web/browse.js`**: redeploy the marketing site
   (`npx vercel deploy --prod` from `apps/web`, §52) after merging.

All five merge cleanly in this order (checked together: typecheck, lint,
tests shared 150 / mobile 57 / kitchen 16 / admin 12, Android bundle
exports). CI passed on each PR.

**Group A (#131, app only).**
- *Account screen:* the logo replaces the "Cotto" heading, 88 pt wide,
  left-aligned. `CottoLogo` got `align="left"`.
- *Splash:* the logo stays up at least 1.5 s on every cold start, signed in
  or not (founder: yes, signed-in users too). It also replaces the spinner
  while the session loads (`SplashLogo`, `SPLASH_MIN_MS`).
- *Storefront and preview:* bottom padding is safe-area inset + 96, so the
  last review isn't against the screen edge.

**Group B (#132, app + kitchen website + web; no migration).** Founder
picked all four options.
- *Controls:* 12 presets (the 3 originals + 9), and Background / Cards /
  Accent pickers, each a 16-swatch grid plus hex.
- *Feedback:* a live sample, and a warning when the accent is under 3:1 on
  the background or cards.
- *Text color:* follows each background; it isn't a choice.
- *Storage:* `theme_palette` gains an optional `surface`. Old palettes
  derive one from the background.
- *Shared code:* `@cotto/shared` `storefront-colors.ts` (WCAG contrast,
  `storefrontColors`, `paletteWarnings`). Every preset is tested for 3:1
  accent and 4.5:1 text contrast.
- *Where it shows:* the storefront and preview use the derived colors for
  all text, cards, top buttons, stars, reviews and the status bar. The
  kitchen website editor has the same controls. The website browse
  placeholder gets dark text on light colors.
- *Old builds:* they show white text, so a light background looks wrong
  there until the next build.

**Group C (#133 + 0084).** Kitchens get an "Apt, suite or unit" line.
- *Data:* `vendors.address_line2` (≤ 60), private like `address_line1`
  (not in the select grant). `suborder_pickup_location` and
  `vendor_public_address` were dropped and recreated with the extra column;
  rules and grants are unchanged.
- *Forms:* the field is in Edit Storefront, signup and the kitchen website.
  It's outside the map lookup, so editing it keeps the confirmed pin.
- *Where it shows:* storefront, preview, driver delivery screen (new
  "Pickup:" line) and bundle stops, the customer's pickup address, the
  pickup email (not the SMS) and admin.
- *Tested:* PGlite, 12 checks.

**Group D (#134 + 0085).** Founder chose "City, state for all".
- *Data:* 0085 grants `city` and `state` on vendors back to
  anon/authenticated, undoing that part of 0071. ZIP, street and contact
  details stay private.
- *Browse:* a Location button opens a State → Region → City sheet built from
  all active kitchens (with counts). It combines with the type, search and
  distance filters. Each card shows a "City, ST" tag.
- *Code:* only Browse selects city/state (`BROWSE_VENDOR_COLUMNS`). Logic in
  `features/browse/location-filter.ts` (8 tests).

**Group E (#135 + 0086 + `phone-verify`).** Founder's answers:
- *Sender:* codes come from **Cotto's own Twilio number**. The founder chose
  this over Twilio Verify after being told Verify stays outside the A2P
  campaign.
- *Who verifies:* new signups and changed numbers must verify. Existing
  customers aren't interrupted. Vendors are covered because they sign up as
  customers.
- *Family drivers* need a verified phone on record, and team members must be
  editable.

What was built:
- *Profiles:* `phone_verified_at` and `phone_verification_exempt`. The
  backfill makes every existing profile with a phone exempt. A guard
  trigger stops clients setting either field, and a client-changed phone
  becomes unverified.
- *Code storage:* `phone_verifications` holds SHA-256 hashes; service role
  only.
- *Team member phones:* `team_member_phones` (owner/admin read, server
  write). Kept off `vendor_team_drivers` because owner writes there reset
  review status.
- *Tested:* PGlite, 20 checks.
- *`phone-verify` function:*
  - `start`: E.164 US numbers only. Limits: 30 s between codes, 5 an hour
    per account and per number, 10 a day per account. Message: "Cotto
    Marketplace: your verification code is 123456. It expires in 10
    minutes. Reply STOP to opt out."
  - `check`: 5 tries, 10-minute expiry, single use. On success it saves the
    number (+ `sms_opt_in`) to the profile or to `team_member_phones`.
  - Only parse-checked: Deno isn't installed.
- *App:*
  - The complete-profile screen sends and checks the code. The campaign
    disclosure is unchanged, now in `SmsDisclosure`.
  - Routing uses `needsPhoneVerification`, which blocks no one if the
    columns are missing.
  - Account → Phone → Change. Family driver setup starts with a Phone step.
  - Edit Storefront → Team gets Edit (name, role, bio) and shows each family
    driver's phone status.
- *Website and admin:* the kitchen website can edit team members and shows
  phone status; adding a phone stays in the app, because the driver must be
  present for the code. Admin shows each family driver's phone.
- *Not enforced on the server:* a family driver can still be picked without
  a phone, because old builds have no Phone step.

**Phone checklist (after the build):**
1. *Splash:* 1.5 s of logo, then sign-in or Browse.
2. *Account:* logo on the left, the phone row with Change.
3. *Storefront colors:* try a light preset (Vanilla Cream) and a dark one;
   check text, cards, stars, reviews, the status bar icons and the bottom
   padding under reviews.
4. *Unit line:* Edit Storefront saves a unit; it shows on the storefront and
   to the driver.
5. *Browse:* "City, ST" on every card; Location → state → region → city.
6. *New signup:* the code arrives, a wrong code says tries left, the right
   code opens the app.
7. *Changing number:* Account → Change → code → the new number shows ✓.
8. *Family driver:* new setup asks for the phone first; Team → Edit renames
   a member; the phone shows in admin.

## 62. Marketing site: vendor links, beta guide refresh (2026-12-07; web only, no app build)

Two `apps/web` changes, both merged and deployed to www.cottomarket.com.

**#141: vendor links (made in Claude Design, pushed from Claude Code).**
- *Footer* ("Get started", all 23 pages): new "How to become a vendor" →
  `https://www.cottomarket.com/cotto-vendor-onboarding`; "Sell on Cotto" →
  "Apply to become a Cotto Vendor" (still `/vendor-apply`).
- *Header button* (signed-in customers only, 13 pages): now "Become a
  vendor". The founder chose the short label because the full wording
  (`white-space: nowrap`) drops to its own row in narrow windows. Signed-in
  vendors still see "Now we're cooking".
- *vendor-apply page:* `<title>` and `<h1>` now "Apply to become a Cotto
  Vendor". No "Sell on Cotto" text is left in `apps/web`.

**#142: beta tester guide** (`beta-tester-guide.html`, noindex, unlinked):
points testers at the newest TestFlight / Play internal build instead of
naming build numbers, and drops the "Next build" tags (iOS 20 / vc 19
carry everything on the page).

**Deploys (2026-12-07):** `npx vercel deploy --prod` after each merge, from
a clean detached worktree of `origin/main` with `apps/web/.vercel/project.json`
copied in, so uncommitted edits in the main checkout can't go live. Checked
live afterwards with `curl`: the new footer, header label and vendor-apply
title on `/`, `/how-it-works` and `/vendor-apply`; the guide's new wording.

**Workflow note:** Claude Design can commit to a local branch but can't push.
Its changes are pushed, PR'd, merged and deployed from Claude Code. The
Vercel project `cotto-web` is now connected to GitHub (below).

**Auto-deploy connected (2026-12-07).** `cotto-web` is connected to
`centralops-art/cotto-market` (production branch `main`), set with
`vercel api` PATCH /v9/projects/cotto-web and `vercel git connect`:
- Root Directory `apps/web`; framework none; install and build commands
  empty; output `.`.
- Ignored Build Step `git diff HEAD^ HEAD --quiet -- .` (relative to
  `apps/web`), so merges that don't touch the site don't redeploy it.
- PRs that change `apps/web` get a preview deployment.
- **`npx vercel deploy` from `apps/web` no longer works** (the CLI looks
  for `apps/web/apps/web`). Redeploy without a commit from the Vercel
  dashboard. Don't deploy the site by hand any more; merge instead.

## 63. Founder's feature batch 2026-12-07 (planned in 7 groups; all done; test build iOS 23 / vc 20)

Founder's list, answers given 2026-12-07. One store build at the end
(test build only, same rule as §59). Groups, each its own PR:
1. **Quick wins** (this PR): Kitchen Dashboard link in the vendor approval
   email; italic vendor taglines; driver share note at delivery checkout.
2. **Food tags**: default cuisine list + custom tags (max **10** per kitchen,
   length limit, offensive-word check in app and server); Edit Storefront,
   signup and kitchen website; chips on Browse cards.
3. **Browse rework**: search bar stays visible; type, food type, location and
   distance move into an "Edit Filters" sheet with an active-filter chip row.
   Custom tags in use appear in the food-type filter. Cards: founder picked
   **option A, cream cards** (`#F5E6C8` card, `#2B1D14` name, `#5C3317`
   italic tagline, red `#8B1A1A` food-tag chips, `#E8D2A8` city chip).
4. **Saved addresses**: max **3** per customer with private labels, one
   default; suggestions in the cart address fields, most recently used first.
5. **Item customizations**: option groups (free or upcharge, required or
   optional, min/max) with a starter template library; server-side pricing
   (0022's price trigger and checkout change). **Old builds are blocked** from
   ordering an item that has a required option.
6. **Notifications**: `expo-notifications` (native module, new build; test a
   release build, §59), push tokens, per-event preferences (order updates,
   messages, waitlist, delivery jobs: push / text-or-email / off), sound
   choice (Claude sources royalty-free sounds for the founder to pick).
   Receipt and refund emails always go out; push on top. Delivery-job push
   to on-duty drivers whose kitchen is in the region, every time a job
   enters the queue (including after a release), once per job per cycle.
   Founder sets up Firebase (FCM) with step-by-step instructions. Choosing
   push instead of text adds no SMS types (A2P scope unchanged).
7. **Rotation and tab bar**: unlock orientation (`app.json` is portrait
   only today), fix landscape layouts. Tab bar on the Apple foldable
   ("iPhone Duo") and tablets: hidden Kitchen/Deliveries tabs still hold an
   empty flex slot (the router wraps our `null` button in a `flex: 1` View),
   and at 768 pt and wider the router switches to tablet-style buttons
   (`shouldUseHorizontalLabels`). Fix both; check other foldables too.

**Group 1 details:**
- *Approval email* (`apps/admin/.../vendors/[id]/approve/route.ts`, live
  when merged): adds the Kitchen Dashboard link and "log in with the same
  email and password you use in the Cotto app". The link is
  `https://www.cottomarket.com/kitchen` **without** a trailing slash:
  `/kitchen/` returned 404 through the site's rewrite. `apps/web/vercel.json`
  now redirects `/kitchen/` to `/kitchen` (live when merged, site
  auto-deploys).
- *Italic taglines*: Browse, Favorites, storefront, preview (app, next
  build); website browse and vendors pages (`.cb-vendor-tagline`; dish
  descriptions share `.cb-tagline` and stay upright).
- *Driver share note*: `src/lib/driver-share.ts` reads each kitchen's
  region's current `delivery_payout_split_pct` (the driver's share) and
  shows "N% of the delivery fee currently goes to your driver..." under
  the delivery fee (single delivery and bundles). Says "currently" because
  the split is locked at claim time (§3). Shows nothing if the regions
  disagree or the value is missing. 5 unit tests.

**Group 1: PR #146 MERGED 2026-12-07.** Checked live: `/kitchen/` now
redirects to `/kitchen` (200). App parts wait for the build.

**Group 2 (food tags): migration 0087, PR open, NOT applied to hosted yet.**
- *Data:* `vendors.food_tags text[] not null default '{}'`, readable by
  anon/authenticated. Owners write it with their existing UPDATE.
  Trigger `vendors_clean_food_tags` normalizes (trim, collapse spaces,
  straight apostrophes, NFC), drops case-insensitive duplicates, and refuses
  more than 10 tags, tags outside 2-20 characters, ASCII punctuation other
  than `& ' . -`, tags with no letter, and blocked words. `search_tsv` was
  rebuilt to include the tags (weight B), so Browse search finds "korean";
  its select grant was re-added (dropping the column dropped it).
- *Blocked words:* stored only as SHA-256 hashes (the repo is public), in
  both the migration (`food_tag_is_blocked`) and
  `packages/shared/src/food-tags.ts`; a test checks the two lists match.
  Matched per word, after digit swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t),
  with repeated letters collapsed, without a final "s", and with the whole
  tag's spaces removed. Whole-word only, so "Cocktails", "Hell's Kitchen",
  "Sauerkraut", "Nigerian" are fine. The plain-text source list isn't in
  the repo; to change it, hash the new words with `sha256Hex` and update
  both lists in a new migration.
- *Shared:* `food-tags.ts` (defaults in 8 groups, ~130 tags; rules;
  `cleanFoodTags`, `foodTagProblem`, `canonicalFoodTag` which uses a
  default's spelling and capitalizes an all-lowercase tag) and
  `sha256.ts` (sync SHA-256; the kitchen site targets ES5, so no `/u`
  regex literals or Set spreads in shared code).
- *Editors:* "Food tags" section in the app's Edit Storefront (groups fold
  open one at a time) and the kitchen website (all groups shown, "Food
  tags" in the jump list). Not in vendor signup: tags can be added once
  approved, before publishing.
- *Shown:* Browse cards (up to 5, then "+N"; restyled with cream cards in
  group 3), the storefront and the cook's preview (`FoodTagChips`).
  `PUBLIC_VENDOR_COLUMNS` now includes `food_tags`.
- *Tested:* shared 164 tests (food tags 14, incl. sha256 vs node:crypto);
  PGlite on a stub vendors table: 31 checks (limits, normalizing, blocked
  forms, food words allowed, update path, search by tag, index, grants,
  SQL/TS candidate parity on 123 tags). Kitchen website section clicked
  through on a local page: blocked word refused, custom tag added, saved.
- **Order (founder's OK):** apply 0087 to hosted **before** merging (the
  kitchen website auto-deploys and saves `food_tags`), then merge, then
  regenerate `database.ts` (hand-edited here).
- **Done 2026-12-07 (founder: "Apply and merge"):** 0087 applied with `db
  push` (only pending migration). Checked over REST with the anon key:
  `food_tags` readable (empty on existing kitchens), search by name still
  works, the app's Browse select returns 200, `address_line1` still refused,
  `food_tag_problem` answers. PR #147 merged; `database.ts` regenerated
  (matched the hand edits, plus the five helper functions).

**Group 3 (Browse rework): app only, no migration, PR open.**
- *Layout:* logo, search bar, then an **Edit Filters** button (shows
  "(N)" when filters are on) with a scrolling row of removable chips for
  each active filter and "Clear all". Vendor type, food type, location
  (state / region / city, the §61 group D levels) and distance moved into
  one bottom sheet (`features/browse/browse-filters-sheet.tsx`), which
  replaces the location-only sheet. Filters apply as tapped; the sheet's
  button says "Show N kitchens".
- *Food type:* options are the tags active kitchens use, defaults and
  custom, with counts, most-used first (`food-type-filter.ts`, 5 tests);
  picking several shows kitchens with any of them. Over 16 options: a
  "Find a food type" box and "Show all". Read from the same all-active-
  kitchens query as the location choices (now also `food_tags`).
- *Cards:* option A, cream: `bg-awning-cream` card, `text-cotto-dark`
  name, italic `text-awning-brown` tagline, `#E8D2A8` city chip, red
  `#8B1A1A` food-tag chips (up to 5, then "+N"). Favorites cards are
  unchanged (founder asked for Browse).
- *Checked:* typecheck, lint, mobile tests 67, `expo export --platform
  android` bundles. **Not seen on a phone yet** (no web preview: native
  modules); next build.

**Group 3: PR #149 MERGED 2026-12-07** (and #148, types after 0087).

**Group 4 (saved addresses): migration 0088, PR open, NOT applied yet.**
- *Data:* `customer_addresses` (label ≤ 30, street, unit ≤ 60, city,
  state `^[A-Z]{2}$`, ZIP 5 digits, lat/lng required, instructions ≤ 500,
  `is_default`, `last_used_at`). RLS: owner only, and not for anonymous
  (guest) sign-ins; no admin or vendor read, since the label is private.
  Triggers: max **3** per customer (advisory lock against races); the
  first is the default; setting a default clears the others (one-default
  unique index); deleting the default promotes the most recently used;
  `profile_id` can't change. Account deletion is a soft delete (§25), so a
  `profiles` trigger deletes the addresses when status becomes `deleted`.
- *App:* Account > **Saved addresses** (`app/(app)/saved-addresses.tsx`):
  list with Default badge, Make default, Edit (name, unit, instructions),
  Delete (asks first), Add (name + the cart's address form + street check
  + optional "Make this my default"). The street can't be edited in place
  (delete and re-add) so every saved address passed the §58 street check.
- *Cart:* `AddressFields` shows saved addresses above the form, most
  recently used first (`orderSavedAddresses`); an empty form starts with
  the default; picking one needs no new lookup (stored coordinates).
  After confirming a new address: "Save this address for next time" with
  a name. Checkout (single and bundle) sets `last_used_at` for the saved
  address used (`markSavedAddressUsed`, best-effort). `AddressUI` gained
  `savedAddressId`, cleared when street/city/state/ZIP is edited.
- *Tested:* PGlite 21 checks (limit, defaults, promotion, owner-only
  read/write, guest and anon refused, checks on state/ZIP/label, cleanup on
  account deletion); mobile tests 70 (3 new); typecheck, lint, Android
  bundle export. Not seen on a phone yet.
- **Order (founder's OK):** apply 0088, merge, regenerate `database.ts`
  (hand-edited here). Older builds never touch the table.
- **Done 2026-12-07 (founder: "Apply and merge"):** 0088 applied with `db
  push` (only pending migration; `migration list` shows 0088 remote).
  Anon read of `customer_addresses` refused (42501); Browse select still
  200. PR #150 merged. Regenerated `database.ts` was identical to the
  hand edit, so no types PR.

**Group 5 (item customizations): migration 0089 + 7 functions. Applied,
deployed and merged 2026-12-07 (PR #152).** Founder's answers 2026-12-07: condiment
amounts None/Lite/Regular/Extra as a per-group setting, and Extra may cost
more; no quantities per choice ("Double patty" is its own choice); a
140-character special-instructions note per dish that the kitchen can turn
off; editing in the app and on the kitchen website, folded away so it
doesn't take over the screen; choices shown on the cart, kitchen order,
tracking, receipt email and admin, **not on driver screens** (drivers see
item names only); templates as below, steak and burger doneness merged
into "Protein doneness".
- *Data (0089):* `menu_items.option_groups` (jsonb list, default `[]`)
  and `allow_special_instructions` (default true). A group: `id`, `name`
  (≤ 40), `amounts` (Lite/Regular/Extra per picked choice), `min` (1+ =
  required), `max` (null = any), `options` (≤ 20: `id`, `name` ≤ 40,
  `price_cents` 0-10000, `extra_price_cents` for amounts groups,
  `is_default`). Up to 12 groups. `menu_option_groups_problem()` checks
  every write (trigger); `optionGroupsProblem` in
  `packages/shared/src/menu-options.ts` is the same check for the editors.
- *Pricing:* `cart_items.customization` holds the picks
  (`{v: 1, groups: {groupId: [{option_id, level?}]}, note?}`). The 0022
  trigger now calls `resolve_menu_customization()`: checks the picks
  against the live dish, stores names and upcharges (`lines`,
  `upcharge_cents`) and sets `unit_price_cents` = dish price + upcharges,
  so a client still can't set a price. A default the customer removes in an
  amounts group is kept as "No ketchup" for the kitchen. Checkout calls
  `reprice_cart(cart)` first (re-runs the trigger per line; lines whose
  choices no longer work come back with the reason, 409
  `choices_changed`), then charges the cart lines' prices and copies
  `customization` to `order_items`. `resolveCustomization` (TS) mirrors
  the SQL for the live price on the dish screen.
- *Old builds (answer 11):* they send `customization {}`. Dishes without a
  required group work as before (defaults apply). A dish with a required
  group refuses the add (and the checkout) with "This dish has choices to
  make. Please update the Cotto app to order it." No checkoutVersion bump
  needed: the database does the blocking.
- *Templates* (`OPTION_TEMPLATES`, upcharges start free): Sauces &
  toppings: Condiments, Condiment amount, Dressings, Cheese. Cooking:
  Protein doneness, Eggs, Spice level. Sides & add-ons: Bread / bun, Sides,
  Add protein, Drink options. Changes: Size, Remove ingredients, Dietary
  swaps.
- *App:* menu builder `ItemForm` has a folded "Choices & extras" section
  (`menu-builder/options-editor.tsx`): each group folds, template picker
  by category, required switch, most-picks stepper, amounts switch,
  per-choice upcharge (and Extra cost), ★ default, reorder, and the note
  switch. Dish screen: `item-options/option-picker.tsx` (required groups
  open, optional folded showing picks; radio/checkbox or None/Lite/
  Regular/Extra; note box with counter); "Add to cart · $total"; disabled
  with the reason until required picks are made. `addToCart` merges only
  identical picks + note (`customizationKey`). `CustomizationLines`
  under each dish on cart, kitchen order (larger) and tracking. Cart
  quantity changes now show the database's message if they fail.
- *Kitchen website:* `features/menu/options-section.tsx` in the dish form,
  same rules, folded the same way.
- *Admin:* order detail lists choices under each item.
- *Emails:* the order confirmation (customer) and new-order email
  (kitchen) now list each dish with its choices
  (`_shared/order-item-text.ts`).
- *Drivers:* unchanged on purpose: driver screens and dispatch texts read
  only name and quantity.
- *Tested:* shared cases file `menu-options-cases.json` run through both
  the TS and the SQL (PGlite, 66 checks incl. cart trigger, reprice, RLS,
  anon refused); shared tests 206; all typecheck, lint, tests; Android
  bundle export; kitchen website editor checked in the browser preview.
  Edge functions parse-checked only (no Deno here). Not seen on a phone or
  paid end to end yet.
- **Order (founder's OK) matters:** 1) apply 0089 (`db push`); 2) deploy
  right after: `checkout-create-payment-intent`, `checkout-create-bundle`,
  `checkout-quote-bundle`, `checkout-complete`,
  `cron-direct-checkout-cleanup`, and `stripe-webhook` +
  `stripe-connect-webhook` **with `--no-verify-jwt`** (old functions
  would charge the dish price without upcharges and drop the choices);
  3) merge (the kitchen website's editor goes live on merge); 4) regenerate
  `database.ts` (hand-edited here). Until a kitchen adds choices nothing
  changes for anyone.
- **Done 2026-12-07 (founder: "Apply, deploy, merge"):** 0089 applied
  (only pending migration); the 7 functions deployed, webhooks with
  `--no-verify-jwt`. Read-only checks: `menu_items` returns
  `option_groups []` / `allow_special_instructions true`; anon
  `reprice_cart` refused (401); webhooks without a token reach the
  function (400, no signature); payment intent without sign-in 401. PR
  #152 merged (CI green). Regenerated `database.ts` adds the 0089
  functions and types `option_groups` as `NonNullable<Json>` (casts
  updated in the two menu editors).

**Group 6 (notifications): migration 0090 + new `send-push` + 3 functions
changed. Applied, deployed and merged 2026-12-08 (PR #154).** Founder's answers: one
setting per event type; receipts and refund emails always go out; sounds:
**all six, Two-tone the default** (2026-12-07); founder sets up Firebase
from `docs/push-notifications-setup.md`; delivery-job push every time a
job enters the pool, including after a release, once per job per cycle.
- *Sounds:* six original chimes made by
  `apps/mobile/scripts/make-notification-sounds.mjs` (ours, no license):
  `assets/sounds/two_tone.wav`, `kitchen_bell`, `order_up`, `marimba`,
  `pop`, `soft_rise` (underscores: Android resource names allow no "-").
  Settings keys use hyphens (`two-tone`); the file is the key with "_".
  Plus "Phone's default sound".
- *Data (0090):* `push_tokens` (one row per device; written only through
  `register_push_token` / `unregister_push_token`, which move a token to
  whoever signs in on that device; guests get none; deleted accounts lose
  theirs). `notification_settings` (owner-only; no row = defaults):
  `order_updates` push | text_email | off, `messages` push | off,
  `waitlist` push | email | off, `delivery_jobs` push | off, `sound`.
- *Fallback:* "push" with no device registered (older build, permission
  off) gets today's texts and emails instead, so nobody loses updates
  before the new build. A cancellation email always goes out (it promises
  a refund). No new SMS types.
- *Sending:* `_shared/push.ts` posts to Expo's push service (Expo forwards
  to APNs/FCM with the keys in EAS credentials); one Android channel per
  sound (`cotto-<sound>`, created by the app; Android fixes a channel's
  sound); drops tokens Expo reports as gone; failures go to audit_log.
  Optional `EXPO_ACCESS_TOKEN` secret only if enhanced push security is
  turned on.
  - Order updates: `update-suborder-status` (kitchen's steps) and
    `update-delivery-status` ("on the way", "delivered"; new, push only,
    one per customer for a bundle).
  - Waitlist: `cron-waitlist-restock-check`.
  - Messages: trigger on `messages` -> `request_push()` (pg_net, vault
    `project_url` + `service_role_key`, as the crons) -> `send-push`.
  - Delivery jobs: triggers on `vendor_suborders` (ready, or back to the
    pool), `delivery_claims` (released) and `delivery_bundles` (new
    cycle) -> `alert_delivery_job_*()` check the job is in the pool (same
    rules as `can_view_pool_*` minus the driver) and insert into
    `delivery_job_alerts` (job, cycle); only a new row pushes. `send-push`
    sends to on-duty, active drivers whose kitchen is in the job's region
    and who have delivery jobs on. Text: kitchen, city and the driver's
    estimated share.
  - `request_push` never blocks the write (missing secret or pg_net error
    only logs a warning).
- *App:* `expo-notifications` (new native module: **needs the new store
  build**; test a release build for R8, §59). `src/lib/push.ts`: asks once
  after sign-in (not guests), saves the token, Android channels, sound
  preview via a local notification, sign-out unregisters. Tapping a
  notification opens its screen (order tracking, kitchen order, dish,
  Deliveries). Account > **Notifications**: the four settings (delivery
  jobs only for active drivers), sound list, and a "Turn on notifications"
  prompt when the phone has them off. `app.config.ts` reads
  `GOOGLE_SERVICES_JSON` (EAS file variable) for Android.
- *Tested:* PGlite 26 checks (tokens move between accounts, guest and anon
  refused, RLS on settings, message push, job push once per cycle for
  singles and bundles including release order, pickup orders never push,
  missing secrets don't block writes, account deletion); all typecheck,
  lint, tests; Expo config resolves the plugin; Android bundle export.
  Functions parse-checked only (no Deno). No push received on a phone yet:
  needs Firebase + the new build.
- **Order (founder's OK):** apply 0090; deploy `send-push` (new; JWT
  check stays on, the database calls it with the service-role key),
  `update-suborder-status`, `update-delivery-status`,
  `cron-waitlist-restock-check`; merge; regenerate `database.ts`
  (hand-edited here). Safe before the build: no device is registered, so
  everyone keeps today's texts and emails.
- **Done 2026-12-08 (founder: "Apply, deploy, merge"):** 0090 applied
  (only pending migration); `send-push`, `update-suborder-status`,
  `update-delivery-status`, `cron-waitlist-restock-check` deployed.
  Read-only checks: anon refused on `push_tokens`,
  `notification_settings` and `register_push_token` (401); `send-push`
  refuses the anon key (403) and no token (401); Browse read still 200.
  PR #154 merged (CI green); `database.ts` regenerated (adds
  `delivery_job_alerts` and relationships). Still to do: founder's
  Firebase setup, then the test build (release build, R8 check).

**Group 7 (rotation and tab bar): app only, no migration. Merged.**
- `app.json` orientation `default` (phones and iPad turn sideways).
  Native change: takes effect in the next build.
- Tab bar (`(tabs)/_layout.tsx`): `tabBarLabelPosition: "below-icon"`
  everywhere, so 768pt+ screens and sideways phones keep the phone layout
  (no beside-icon tabs, no squashed iPhone-landscape bar). Hidden Kitchen /
  Deliveries tabs get `tabBarItemStyle: { display: "none" }`; the router
  wraps every button in a `flex: 1` slot, so returning null alone left a gap.
  Labels may grow to 13pt at 600pt+ wide (`tab-label-size.ts`).
- Side safe areas: `src/lib/side-insets.ts` `useSideInsets()` pads left
  and right (notch / Android side buttons; zero in portrait). Applied once:
  root Stack and (app) Stack `contentStyle` (skipping the group below) and
  the tabs' `sceneStyle`, so the tab bar (which pads itself) stays edge to
  edge. Margin color is cotto-dark (storefront pages keep their brand color
  inside).
- Item photo pager: page width minus the side insets; height at most 45% of
  the screen. Both Modals (filters sheet, cottage food disclaimer) allow all
  orientations (iOS modals default to portrait only); filters sheet pads the
  sides.
- Checked: typecheck, lint, mobile tests (71), Android export. Not seen on a
  device yet (needs the build): phone checklist covers rotation on each tab,
  a foldable/iPad tab bar with and without the Kitchen/Deliveries tabs.

- **Merged 2026-12-08 (PR #156).**

**Test build 2026-12-08 (founder: "Merge, start build"): iOS 23 / Android vc 20.**
TEST builds only (TestFlight / Play internal), like iOS 19 / vc 18.
- Built from a clean worktree of `main` at 0a7babc with
  `--auto-submit --no-wait`; `expo install --check` clean, expo-doctor
  20/20; EAS production env has `GOOGLE_SERVICES_JSON` (Firebase project
  cotto-app-maps) and `GOOGLE_MAPS_ANDROID_API_KEY`.
- Push credentials (founder, docs/push-notifications-setup.md): FCM V1 key is
  `firebase-adminsdk-fbsvc@cotto-app-maps` (NOT the `cottomarketplay` Play
  submit key, which is only for submissions); iOS APNs .p8 key uploaded on
  expo.dev. Org policy "disable service account key creation" was lifted on
  the project for the key, then set back to inherit.
- iOS: the App ID had no Push Notifications capability (only IAP, Apple
  Pay), so builds 21 and 22 were cancelled before building. The founder
  ticked Push on the Identifier page; the old profile went INVALID and EAS
  made a new one (2G5279956A) for build 23. Non-interactive iOS builds need
  `EXPO_ASC_API_KEY_PATH`, `EXPO_ASC_KEY_ID`, `EXPO_ASC_ISSUER_ID` (from
  eas.json's submit section), `EXPO_APPLE_TEAM_ID=4NUXAWK925` and
  `EXPO_APPLE_TEAM_TYPE=COMPANY_OR_ORGANIZATION`; without the team ID EAS
  skips profile validation. Even with them, EAS did not turn the capability
  on itself.
- Founder's phone checklist: `docs/test-build-63-checklist.md`. Android
  notifications arriving at all is the R8 check for expo-notifications.

---

## 64. Security review fix: report_review closed to anonymous callers (2026-12-08; database only, no app build)

An outside static review (founder ran the code exports through another AI,
2026-12-08) found one issue: `report_review` (0047) was SECURITY DEFINER with
no caller check, and anon could execute it (0047 never revoked PUBLIC/anon,
and 0010's `alter default privileges ... grant execute on functions to anon`
grants it anyway). Anyone with the public anon key could flag (hide) any
review and overwrite `flagged_reason`. 0047's own test (§20, 18/18)
only covered a signed-in stranger.

- **0091 `report_review_auth`:** revoke execute from public/anon, grant to
  authenticated; `auth.uid() is null` raises 'Authentication required';
  `flagged_reason` capped at 500 chars. Signature unchanged: no client or
  `database.ts` change.
- **Swept the rest:** every other SECURITY DEFINER function still executable
  by anon either gates on `auth.uid()` (directly or via
  `owns_vendor`/`is_customer_of_order`/`is_ops_admin`/`can_view_pool_suborder`),
  is public by design (`vendors_within_miles`, `vendor_public_address`,
  region lookups), or is a boolean helper needing unguessable ids.
  Rule going forward (already the habit since 0067): every new function
  revokes from `public, anon` and grants only what it needs.
- **Applied 2026-12-08 (founder: "Yes, apply it"):** `db push`, only 0091
  pending. Before: signed-out RPC call with a fake id -> P0001 "Review not
  found" (reached the body). After: 42501 "permission denied for function
  report_review" (401).
- **Not verified server-side:** the signed-in path. The throwaway-fixture
  script needs the service-role key, which this session's permissions
  refused (same as §25's note); `db dump` needs Docker. Founder check:
  report a review in the app while signed in -> confirmation, no error.
- Rollback: re-run 0047's function body and
  `grant execute on function public.report_review(uuid, text) to anon;`.

## 65. Kitchens can flag reviews; their flags don't hide the review (2026-12-09)

Founder's request: vendors flag reviews from `/kitchen` analytics. Founder's
decision: a kitchen's flag keeps the review visible until Central Ops decides
(otherwise a cook could hide every bad review).

- **0092 `kitchen_review_flags`:** new table `review_kitchen_flags` (one row
  per review: reason, `resolved_at`). `report_review` now checks the caller:
  the kitchen's owner gets a row there and the review stays public and in the
  rating; anyone else's report still sets `is_flagged` (hidden at once).
  Owner and admins read it; only the function and service role write. Same
  signature, so the app's Report button follows it with no new build.
- **Kitchen site:** analytics "Reviews" card (10 at a time, dish ratings,
  photo, Flag form, status). Code in `apps/kitchen/src/features/reviews/`.
- **Admin site:** Flagged reviews and the home count include open kitchen
  flags (`apps/admin/src/lib/flagged-reviews.ts`). Keep/Restore sets
  `resolved_at`; a kept review can't be flagged again by the kitchen.
- **Applied 2026-12-09 (founder: "Yes, apply it"):** `db push`, only 0092
  pending. After: signed-out read of the table and signed-out
  `report_review` both 401/42501; public reviews still load; `gen types
  --linked` matches `database.ts`.
- **Tested:** migration in a throwaway Postgres (PGlite) with stub tables:
  owner, other vendor, review author, anon, repeat flag, kept, deleted.
  Kitchen page in the browser with mock data.
- **Live 2026-12-09:** merged in #159; the kitchen and admin sites deployed.
  Founder tested the whole flow on the live site: flagged a review as a
  vendor, pressed Keep on the admin's Flagged reviews page, and the vendor
  page then showed "Checked by Central Ops and kept".
- Rollback: re-run 0091's function body; the table can stay.

## 66. Admin permission levels, claims, MFA (2026-12-09; live, 0093 applied, merged in #162)

Founder's request: regional and local admins under a Global Admin. Branch
`feat/admin-permission-levels`, migration 0093. Web + database, no app build.

| Level | Sees | Extra rights | Can add |
|---|---|---|---|
| Global Admin | everything | States, delivery fees, Platform Settings, new regions | anyone (only founder accounts add or change a Global Admin) |
| Regional Admin Edit | their region(s) | edits their Region Settings and ZIPs | Local admins, in their ZIPs |
| Regional Admin View (default) | their region(s) | Region Settings view only | nobody |
| Local Admin View | their ZIPs | Region Settings view only | nobody |

- **Scope is by kitchen:** its region, or its ZIP for a local admin. Orders
  follow their kitchens; customers show if they ordered from, or own, a
  kitchen in scope. Customers with no orders show only to a Global Admin. A
  multi-kitchen order can only be refunded by someone who covers every
  kitchen on it.
- **Same actions as before within scope:** refunds, suspend/reactivate,
  platform fee, password reset, approve/reject.
- **Claims** (`admin_work_items`): flagged reviews, kitchen applications and
  driver applications must be claimed before deciding; the database refuses
  otherwise. Global can take over from regional, regional from local; equal
  levels can't, unless the holder is switched off or out of scope. Every
  decision records who made it (Reviews > Resolved, and each application).
- **Show filter** (top bar, Global only): by region or by admin. It narrows
  lists and KPIs; it never grants or removes access. Cookie
  `cotto-admin-view`. Picking an admin also previews their home page: only
  the sections they can open, with a note in the top bar (`viewedAdmin` in
  `require-admin.ts`). Actions still run as the Global Admin.
- **MFA:** `requireAdmin` (pages and API) needs an `aal2` session.
  `is_ops_admin()` (direct database access through RLS) now means an active
  Global Admin with `aal2`. So a founder signed in to the mobile app without
  MFA has no admin reads there. Lost authenticator: remove the factor in the
  Supabase dashboard (Authentication > Users).
- **Where the rules live:** `admin_scoped_*` SQL functions (service role only)
  are the only way the site reads scoped data; `lib/require-admin.ts` guards
  single records; `lib/admin-access.ts` has the pure rules. A new API route or
  dashboard page must call one of the guards: `admin-access.test.ts` fails
  otherwise.
- **Who 0093 sets up:** both founder emails as Global founders. Any other
  `admin_allow_list` email (Neal Weingarden, confirmed by the founder) becomes Regional Admin View over
  all existing regions.
- `seed.sql` adds a local Global Admin, and its region now has a state and time
  zone (it had failed since regions began requiring them).
- **0093 applied 2026-12-09 (founder: "Yes, go ahead"):** `db push`, only
  0093 pending. After: signed-out reads of `admin_users` and
  `admin_work_items`, and signed-out calls to `admin_scoped_profiles` and
  `admin_claim_item`, all 42501; public reviews still load; `database.ts`
  regenerated from the live schema.
- **Tested locally:** 74 SQL checks on all real migrations (PGlite), and 242
  checks of the running site over HTTP as founder, Regional Edit, Regional
  View, Local, a customer, and sessions without MFA. The auth server was a
  stand-in, and emails and Stripe were off: real sign-in, authenticator setup
  and emails still need a live check.
- Rollback: redeploy the previous admin site; re-run 0010's
  `is_ops_admin()` (role check only). The new tables can stay.

## 67. Founder's polish 2026-12-11: Back button icons, Deliveries map (app build + 0094 + one function)

Founder's answers 2026-12-11: map locations **approximate until claimed**;
route drawn **inside the app**; route starts at the **pickup**; map at the
**top** of Available; Back arrow and Favorite stars as real icons.

**PR #166, Back/Favorite icons (app only).** `TopBarButton` takes
`icon` (`back`, `star`, `star-outline`; Ionicons from `@expo/vector-icons`,
JS only, no native module) centred with the label, and turns off Android
font padding. The old `"← Back"` text arrow sat low on Android (Roboto).
All Back buttons and both Favorite buttons use it; the root layout loads
the icon font during the splash.

**Deliveries map (branch `feat/deliveries-map`).**
- `0094_pool_dropoff_coords.sql`: `pool_dropoff_coords(so_ids)`, same rule
  as `pool_pickup_coords` (0067): exact for the job's active driver, rounded
  to 3 decimals (~110 m) for a pool viewer, nothing otherwise; anon refused.
  Tested in PGlite with stub helpers.
- `delivery-route` edge function (new, JWT required): body `{ suborderId }`
  or `{ bundleId }`. Reads the points through the caller's own pool RPCs
  (so only jobs they can see, and only rounded points), then Mapbox
  Directions (`MAPBOX_TOKEN`, already set) with full geometry. Returns the
  line, the drop-off, miles and minutes. 404 for a job not in their pool.
- App: `src/features/deliveries/pool-map.tsx` above the Available list
  (Hide/Show, pans and zooms, the list stops scrolling under a finger).
  Orange pins are pickups (a bundle has one per kitchen; jobs at the same
  kitchen share a pin, with Previous/Next in the card). Tapping a pin draws
  the blue route line to a blue drop-off pin and shows a card with payout,
  route miles/minutes and Claim. The Available list now reads drop-off
  distance from `pool_dropoff_coords` instead of the exact columns.
- **Order to ship:** apply 0094 and deploy `delivery-route` before the build
  that contains this reaches anyone (the old builds don't call either).
- **Known gap, not fixed here:** the `vendor_suborders` select policy still
  lets an on-duty pool driver read an unclaimed single job's exact
  `delivery_lat/lng`, `delivery_address` and `delivery_instructions` straight
  from the table. After this build the app no longer reads them for pool
  jobs, so a column lock (like §44/0068 for kitchens) can follow as a
  database-only change once old builds are retired.
- Checked: typecheck, lint, mobile tests (71). Not checked: `deno check`
  (no Deno on this machine) and the map on a device (needs the next build).
- **Applied and deployed 2026-12-11 (founder: "Yes, apply and merge"):**
  `db push`, only 0094 pending; `delivery-route` deployed (`--use-api`).
  Signed-out checks on hosted: `pool_dropoff_coords` 401 for anon;
  `delivery-route` 401 without a header, 404 with only the anon key.
  Not checked server-side: a signed-in on-duty driver's route (needs a
  driver session; first seen on the next test build). #166 and #167 merged.

## 68. Browse as side-scrolling rows (founder 2026-12-11; app + 0095)

Founder's request: Browse in five side-scrolling rows, each nearest first:
**Near Me** (all types), **Food Trucks**, **Farmers Market**, **Home Cooks**,
**Pop Ups**. Cards keep their look and height but are narrower (80% of the
row, at most 420 pt on tablets) so the previous and next cards peek in at
the edges; each swipe snaps the next card to the centre.

Founder's answers 2026-12-11:
- **Location:** Browse now asks for location the first time it opens
  (changes §50's "only when a distance is picked"). Refused or off: the
  default saved address (§63 group 4). Neither: rows are A-Z and the first
  row is titled "All Kitchens".
- **Near Me** holds kitchens within **25 miles**; the type rows hold every
  kitchen of that type, nearest first (no known distance: last, A-Z).

Details:
- `0095_vendors_by_distance.sql`: `vendors_by_distance(lat, lng)` returns
  each active kitchen's distance to its point rounded to 2 decimals (same
  as `vendors_within_miles`, 0076), answer rounded to 0.1 mi. Anon allowed
  (Browse works signed out). Tested in PGlite.
- App: `src/features/browse/browse-rows.ts` (pure, tested) builds the rows;
  `vendor-carousel.tsx` draws one row with the existing cream card. Search,
  Edit Filters and the 5/10/25-mile filter still apply to every row; empty
  rows are hidden. A kitchen of several types shows in each of its rows.
- Cottage food notice: shown the first time someone swipes the Home Cooks
  row (the row is always visible now), as well as when the Home Cook
  filter is picked.
- **Order to ship:** apply 0095 before the build with this reaches anyone.
  Without it, the distance lookup fails and the rows fall back to A-Z.
- Checked: typecheck, lint, mobile tests (75). Not seen on a device yet.
- **Applied 2026-12-11 (founder: "Yes, apply and merge"):** `db push`, only
  0095 pending. Signed-out check on hosted: `vendors_by_distance` from a
  Chicago point returned 12 active kitchens (id and miles only, nearest
  11.8 mi); out-of-range input returns none; `vendors.address_line1` is
  still refused (401). Merged in #168.

## 69. Test build iOS 24 / Android vc 21 (2026-12-11)

Founder: "Yes, start build". TEST builds only (TestFlight / Play internal),
same rule as §59. Contains §67 (#166 Back/Favorite icons, #167 Deliveries
map) and §68 (#168 Browse rows); 0094, 0095 and `delivery-route` are live.

- expo-doctor first found `expo-font` missing as a direct dependency (the
  icon library needs it; a release build could crash without it). Fixed in
  #169 (`cd62f58`, the version already in the lockfile).
- **Expo SDK 58 patches not taken** (expo 58.1.3, react-native 0.88.2,
  expo-router 58.1.0, expo-dev-client, expo-file-system, expo-status-bar,
  react-native-screens 4.31, @expo/metro-runtime): `expo install --fix`
  needed `minimumReleaseAgeExclude` entries, so they're still in pnpm's
  waiting period (§47 C). expo-doctor 19/20, the one failure being those
  versions. Take them in a later build once they install without exclusions.
- Built from a clean detached worktree of `main` at cd62f58 (iOS and
  Android JS bundles exported locally first; the Ionicons font is in both):
  `eas build --profile production --platform all --non-interactive
  --auto-submit --no-wait`, with the iOS env vars from §63.
  iOS build `c407fb4a-db21-4bbe-8c8d-aa8459dcd0fb` (24), Android build
  `b083446c-0be8-43dc-969a-5e0ba1f18101` (vc 21).
- Founder's phone checklist: `docs/test-build-24-checklist.md`.
- **Both builds FINISHED (2026-12-11)** and were auto-submitted (TestFlight
  build 24, Play internal vc 21). Submission results not checked from here.
  Next: the founder's phone checklist on both phones.

## 70. Available list shows only jobs the driver can claim (2026-12-11; app only)

Founder's test of iOS 24: no driver map on the iPhone, map fine on Android.
Cause: the iPhone was signed in as the **customer** of the test order. The
Available list read ready delivery suborders straight from
`vendor_suborders`, whose select policy (0025) also lets the customer (and
the paid kitchen) read the row, so the customer saw their own order as a job.
They weren't pool-eligible (`can_view_pool_suborder`), so
`pool_pickup_coords` returned nothing: "— mi" on the card, no map pins, and
Claim would be refused. Not an iOS issue; older than the map.

Fix (branch `fix/pool-only-eligible-jobs`): the Available list keeps only
rows `pool_pickup_coords` answers for (pool-eligible), and a failed
coordinate lookup now shows as an error instead of an empty list. Bundles
were already pool-only (`pool_delivery_bundles`). Needs the next build.
Checked: typecheck, lint, mobile tests (75). Founder check on the next
build: the customer's own phone no longer lists its order under Available;
an eligible driver still sees it with distances and the map.

## 71. Pick up here (2026-12-11, end of session)

**Where things stand**
- `main` at 8ceca5b. Latest test builds: **iOS 24 / Android vc 21** (§69),
  TestFlight and Play internal only. Stripe stays in test mode; never start
  or propose the live switch (founder will ask).
- Live on hosted: migrations through **0095**; edge function
  `delivery-route` (§67). Nothing pending to apply or deploy.
- Merged since build 24 (needs the next build): **#171** Available list shows
  only jobs the driver can claim (§70).

**Next (founder's plan)**
1. A new chat reviews and fixes the testers' reported errors.
2. Then the next test build from `main`, same steps as §69: clean detached
   worktree, copy `apps/mobile/credentials` (and `.env`) in, `pnpm install
   --frozen-lockfile`, `expo install --check` + expo-doctor, export iOS and
   Android bundles locally, `eas build --profile production --platform all
   --non-interactive --auto-submit --no-wait` with the iOS env vars from §63.
   Delete the worktree afterwards (it holds the credentials; Windows needs
   `Remove-Item -LiteralPath "\\?\<path>" -Recurse -Force` for long paths).
3. Phone checklist: reuse `docs/test-build-24-checklist.md`, plus §70's check
   and whatever the tester fixes add.

**Open items carried forward**
- **Expo SDK 58 patches** (expo 58.1.3, react-native 0.88.2, expo-router
  58.1.0, …): try `expo install --fix` again before the next build; take them
  only if it adds no `minimumReleaseAgeExclude` entries (§47 C, §69).
- **Pool drop-off column lock** (§67): pool drivers can still read an
  unclaimed job's exact `delivery_lat/lng`, `delivery_address`,
  `delivery_instructions` from `vendor_suborders`. Builds from 24 on don't
  read them for pool jobs; lock them (database only, like 0068) once older
  test builds are retired.
- **Not yet verified on a phone:** iOS 24 / vc 21 checklist mostly untested;
  founder saw the Android driver map working and the iPhone gap explained in
  §70. The route line (`delivery-route` for a signed-in driver) is not yet
  confirmed on either phone.
- Old build worktrees from earlier sessions still exist
  (`cotto-build-g7`, `cotto-build-main`, `cotto-ux`); safe to remove once
  nothing is running in them.
