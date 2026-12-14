# Milestone 4 — subscriptions (RevenueCat)

## What is new
- **Plans screen** (Settings → Plans and subscription, or "See plans" when a locked option is tapped
  in Create a game): Free / Standard / Premium, store prices, free trial, buy, restore purchases,
  manage the subscription, auto-renewal terms and legal links.
- **Only the admin pays**: the plan is checked by the server when a game is created and started
  (rules from milestone 2, `private.plan_of`). Players who join never pay.
- **The server decides, not the phone**:
  - the app buys through RevenueCat (`react-native-purchases`), logged in with the Supabase user id;
  - right after a purchase or a restore, it calls the Edge Function **`sync-subscription`**, which asks
    RevenueCat's API for the user's active entitlements and writes the plan
    (`public.apply_store_plan`, callable only with the server key);
  - RevenueCat calls the Edge Function **`revenuecat-webhook`** on every renewal, cancellation,
    expiration, refund, transfer…; it re-checks with RevenueCat's API the same way
    (a fake call can at most trigger a re-check);
  - at start-up, if the store says the player subscribed, the app asks for a sync too.
- Plans given by hand for testers (`source = 'manual'` in `private.user_plans`) are never changed by the store.
- Account deletion also deletes the RevenueCat customer (GDPR). It does **not** cancel a store
  subscription: the confirmation text tells the user to cancel it in the store first.
- Sync throttle: the app can ask for a sync at most every 10 s per user.

## Keys and secrets
| Where | Name | What |
|---|---|---|
| App (`.env.development`, public) | `EXPO_PUBLIC_REVENUECAT_TEST_KEY` | Test Store key `test_...` (Expo Go, development builds) |
| App (public) | `EXPO_PUBLIC_REVENUECAT_IOS_KEY` / `_ANDROID_KEY` | `appl_...` / `goog_...` (real stores, release builds) |
| App | `EXPO_PUBLIC_REVENUECAT_USE_TEST_STORE` | `true`: development builds buy from the Test Store |
| Supabase → Edge Functions → Secrets | `REVENUECAT_API_KEY` | v2 **secret** key `sk_...` (permissions: customer information read & write, project configuration read) |
| Supabase secrets | `REVENUECAT_PROJECT_ID` | RevenueCat project id (`proj...`) |
| Supabase secrets | `REVENUECAT_WEBHOOK_AUTH` | random value, the same as the webhook's Authorization header in RevenueCat |

The Test Store key is never used in a release build (the SDK would crash on purpose): see `storeSetup()` in `src/lib/subscriptions.ts`.

## Manual setup
### A. Database (once)
Supabase → SQL Editor → paste `buzzdare-etape-4.sql` (same content as
`supabase/migrations/20261214171500_subscriptions.sql`) → Run.

### B. RevenueCat with the Test Store (free, no Apple / Google account needed)
1. Create an account on https://app.revenuecat.com and a project **Buzzdare**.
2. **Apps and providers**: make sure a **Test Store** exists (create it if needed).
3. **Product catalog → Products → Test Store → + New**: two monthly subscriptions,
   `buzzdare_standard_monthly` (5 €, 3-day free trial if offered) and `buzzdare_premium_monthly` (8 €).
4. **Product catalog → Entitlements**: `standard` (attach the Standard product) and `premium`
   (attach the Premium product). The identifiers must be exactly these.
5. **Product catalog → Offerings**: the `default` offering (current) with two packages whose
   identifiers contain `standard` and `premium`, each with its product.
6. **Project settings → API keys**: the **Test Store** public key (`test_...`) goes to
   `EXPO_PUBLIC_REVENUECAT_TEST_KEY`; create a **v2 secret key** with the permissions above for
   `REVENUECAT_API_KEY`. The project id is in the project settings (and in the dashboard URL).
7. **Integrations → Webhooks → Add**: URL
   `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`,
   Authorization header = the value of `REVENUECAT_WEBHOOK_AUTH`, environment: both, all events.
8. Supabase → **Edge Functions → Secrets**: add `REVENUECAT_API_KEY`, `REVENUECAT_PROJECT_ID`,
   `REVENUECAT_WEBHOOK_AUTH`.

### C. Real stores (later, before release)
- **App Store Connect** (paid Apple Developer Program): Paid Applications agreement, a subscription
  group "Buzzdare" with the two monthly products (introductory offer: 3-day free trial on Standard),
  the In-App Purchase key and App Store Connect API key uploaded to RevenueCat.
- **Google Play Console** (one-time 25 USD): the two subscriptions with a monthly base plan and a
  3-day free-trial offer on Standard, a service account connected to RevenueCat.
- Same product identifiers, attached to the same entitlements and packages in RevenueCat.
- Before launch: RevenueCat → sandbox testing access limited to testers, a production Supabase
  project with its own RevenueCat project or webhook (milestone 7).

## Test checklist
Expo Go is enough with the Test Store. Two accounts are not needed for this step.
In the Test Store time runs fast: a "month" lasts about 5 minutes and a renewal comes every 5 minutes.
A plan from a store stays active 10 minutes after its end date (renewal margin; a refund ends it at once).

### A. Without RevenueCat keys (today)
- [ ] Settings → **Plans and subscription**: your plan (Free), the 3 plans with their features,
      "Subscriptions are not available in this test version yet".
- [ ] Create a game → tap a locked option (Party) → **See plans** opens the plans screen.

### B. With the Test Store
- [ ] The plans screen shows the store prices; **Try 3 days free** (or **Choose Standard**) opens
      RevenueCat's test purchase; confirm it → "Welcome to Standard!", the plan card says Standard.
- [ ] Back in Create a game: Party, Move, intensity 1–3, 10 players, 2 h / 3 h are unlocked;
      Premium options still show the Premium badge.
- [ ] **Choose Premium** → Premium; Extreme, Couple, full day / weekend unlocked.
- [ ] Supabase → Table Editor → `private.user_plans` (or SQL `select * from private.user_plans`):
      one row `revenuecat` with the end date.
- [ ] Cancel the purchase dialog → nothing changes, no error.
- [ ] Sign out, sign in with another account → Free (the purchase belongs to the first account).
- [ ] RevenueCat → Webhooks → **Send test event** → Supabase → Edge Functions → `revenuecat-webhook`
      → Logs: `TEST (...), 0 user(s) synced`.
- [ ] A player who only joins games never sees a payment request.

### C. Rules the server enforces (observe)
- [ ] With the app on Free, a game with a paid option is refused even if the app is tampered with
      (`PLAN_REQUIRED_STANDARD` / `PLAN_REQUIRED_PREMIUM`).
- [ ] After the subscription ends (Test Store: cancel it in RevenueCat and wait), the plan goes back
      to Free 10 minutes after the end date; a refund makes it Free at once.
