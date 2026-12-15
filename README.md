# Buzzdare

Multiplayer party game for adults (18+): players get surprise push notifications that reveal dares, earn points, and see a leaderboard at the end.

Built step by step (see [docs/PROGRESS.md](docs/PROGRESS.md)). 🇫🇷 Guide pas à pas en français : [docs/GUIDE-FR.md](docs/GUIDE-FR.md). Done so far: **milestone 1** (accounts, age gate, profile, account deletion, Row Level Security), **milestone 2** (games, 4-digit codes, live lobby), **milestone 3** (dares, timer, joker, zap, scores, results) and **milestone 4** (subscriptions with RevenueCat, checked on the server).

| | |
|---|---|
| App | Expo SDK 58 · React Native 0.88 · Expo Router 58 · TypeScript |
| Backend | Supabase: Postgres + Row Level Security, Auth, Storage, Edge Functions |
| Languages | English (reference) and French — `src/i18n/locales` |

```
src/app/               screens (one file = one screen, Expo Router)
  (auth)/              signed out: start, age gate, sign-up, sign-in, email code, forgot password
  (onboarding)/        signed in, profile not created yet
  (app)/               signed in with a profile: home, profile, settings
src/components/        reusable UI
src/lib/               logic: Supabase client, auth actions, age and pseudo rules, avatars, errors
src/providers/         AuthProvider: session, profile, local flags
supabase/migrations/   database schema + security rules (SQL)
supabase/functions/    Edge Functions (delete-account)
supabase/tests/        database tests (run with npm run test:db)
```

---

## 1. What you need (once)

1. **Node.js 22 LTS or newer** — https://nodejs.org (choose "LTS"). Check: `node -v` shows v22.13+ or v24.3+.
2. **Git** — https://git-scm.com (to download the project and save your changes).
3. **Expo Go** on your phone — App Store or Google Play (it must support SDK 58).
4. A free **Supabase** account — https://supabase.com.
5. Later (milestone 3+): a free **Expo** account, and the paid **Apple Developer** (99 $/year) and **Google Play Console** (25 $ once) accounts.

Get the code:

```bash
git clone -b step-1-foundation https://github.com/DUXFROX/buzzdare.git
cd buzzdare
npm install
```

## 2. Create the Supabase project

1. https://supabase.com/dashboard → **New project**. Name: `buzzdare`. Choose a strong database password and **save it in your password manager**. Region: a European one (e.g. *Central EU (Frankfurt)* or *West EU (Paris)*) — GDPR and low latency for Belgium/France.
2. Wait until the project is ready. Note the **project ref**: the 20 letters in the URL `https://supabase.com/dashboard/project/<ref>`.

### 2a. Install the database (recommended: Supabase CLI)

From the project folder:

```bash
npx supabase login                          # opens the browser once
npx supabase link --project-ref <ref>       # asks for the database password
npx supabase db push --remote               # creates tables, security rules, the "avatars" bucket
npx supabase functions deploy delete-account   # account deletion (no Docker needed)
```

The CLI (v3) asks for confirmation before changing your online project: answer `y`.
If `db push` prints a warning about the nightly purge, open Dashboard → **Integrations → Cron**, enable it, and run the `select cron.schedule(...)` line from the warning in the **SQL Editor**.

**Plan B (no command line):** Dashboard → **SQL Editor** → New query → paste the whole content of `supabase/migrations/20261214144831_foundation.sql` → **Run**. Then **Edge Functions** → **Deploy a new function** → **Via editor** → name it exactly `delete-account` → paste `supabase/functions/delete-account/index.ts` → replace the line `import { createClient } from '@supabase/supabase-js';` with `import { createClient } from 'npm:@supabase/supabase-js@2';` → **Deploy**. Keep "Verify JWT" on.

### 2b. Authentication settings (Dashboard → Authentication)

- **Sign In / Providers → Email**: enabled. Minimum password length: **8**.
- **"Confirm email"**: turn it **off for now** (see section 6 — Supabase's built-in email service only writes to you). The app supports both modes.
- **URL Configuration**: Site URL `buzzdare://` — Redirect URLs: `buzzdare://**`, plus `exp://**` **only while you test alone in Expo Go**.

> ⚠️ **This project is your development project.** `exp://**` (and the Expo Go Apple ID in section 5) make testing possible in Expo Go, but they would let a malicious Expo Go project receive sign-ins sent to it. Remove them before other people use the app. For the public launch (milestone 7) we create a separate **production** project that only allows `buzzdare://auth-callback` and `buzzdare://reset-password`, and only `com.buzzdare.app` for Apple. Never run `supabase config push` from this repository to production.

### 2c. Check the security rules

Dashboard → **Advisors → Security Advisor**: there must be no error. Warnings saying that `complete_onboarding`, `update_my_profile`, `set_my_avatar`, `clear_my_avatar` are "security definer functions executable by authenticated users" are expected: they are the app's only way to write, and each one checks who is calling.

### 2d. Milestone 2: games and live lobby
- The migration `supabase/migrations/20261214150000_games_lobby.sql` adds games, 4-digit codes, the lobby and the plan rules. `npx supabase db push` applies it (or paste it in **SQL Editor** → **Run**).
- **Realtime → Settings**: turn **off** "Allow public access". The lobby uses a *private* channel per game (`game:<id>`); only its players may listen (policy on `realtime.messages`). If Realtime is off, the lobby still refreshes every 30 seconds.
- **Plans** (free / Standard / Premium) are enforced by the database (`private.required_tier`, `private.max_players`). Until subscriptions (milestone 4), a tester can be given a plan by hand:
  `insert into private.user_plans (user_id, tier) select id, 'premium' from auth.users where email = 'you@example.com';`
- Housekeeping runs every hour with Cron (`buzzdare-cleanup-games`): idle lobbies are cancelled after 12 h, finished games deleted after 30 days.

### 2e. Milestone 3: dares, timer and scores
- The migration `supabase/migrations/20261214153633_games_core_loop.sql` adds the dare catalog (15 Chill dares to start), the game clock (Cron `buzzdare-game-tick`, every minute) and the generic push sent through `pg_net` (enabled by the migration).
- Push notifications need a **development build** (Expo Go has none since SDK 53): see [docs/milestones/03-core-loop.md](docs/milestones/03-core-loop.md).

### 2f. Milestone 4: subscriptions
- The migration `supabase/migrations/20261214171500_subscriptions.sql` lets the server write the plan RevenueCat reports (`apply_store_plan`, server key only) and adds the sync throttle.
- Edge Functions `sync-subscription` (called by the app after a purchase) and `revenuecat-webhook` (called by RevenueCat, `verify_jwt` off, own secret header). Deploy: `npx supabase functions deploy sync-subscription revenuecat-webhook delete-account`.
- RevenueCat setup (Test Store first, real stores later), keys and secrets: [docs/milestones/04-subscriptions.md](docs/milestones/04-subscriptions.md).

### 2g. Milestone 5: the dares
- The migration `supabase/migrations/20261215001240_challenge_content.sql` gives every dare a stable key and makes the picking prefer the game's intensity.
- The dares themselves (630, English + French) are **data**, not a migration: run `supabase/seed/challenges.sql` once (SQL Editor → paste → Run, or `psql "$DATABASE_URL" -f supabase/seed/challenges.sql`). Running it again is safe.
- They are written in `content/challenges/<mode>.json`; `npm run content:check` checks them, `npm run content:sql` regenerates the SQL. Details: [docs/milestones/05-content.md](docs/milestones/05-content.md).

### 2h. Milestone 6: premium options
- The migration `supabase/migrations/20261215020000_premium_options.sql` adds the pause (full-day and weekend games), the admin sending dares (surprise or written, checked by the server, with a cooldown), games where the admin decides, duels for two (both buzzed, both say who won) and confirmation pushes.
- Details and test checklist: [docs/milestones/06-premium.md](docs/milestones/06-premium.md).

## 3. Connect the app

Nothing to do for the development project: its two public values are in `.env.development` (committed on purpose). For **another** Supabase project:

```bash
cp .env.example .env.local       # Windows: copy .env.example .env.local
```

Fill in `.env.local` with Dashboard → **Connect** (or Project Settings → API Keys). It takes priority over `.env.development` and is never committed:

```
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

The publishable key is meant to be inside the app: the data is protected by the database rules. **Never** put the secret key (`sb_secret_...`) or the database password in the app or in Git.

## 4. Run it on your phone

```bash
npx expo login     # once: the same Expo account as in Expo Go (the project belongs to it)
npx expo start
```

- Phone and computer on the **same Wi-Fi**. In Expo Go, tap the computer under "Development servers", or scan the QR code (iPhone → Camera app; Android → Expo Go).
- Keep that terminal open while testing. A second player can use the browser on the computer: `http://localhost:8081`.
- Windows: use the **Command Prompt** (`cmd`); PowerShell often refuses to run `npx`.
- Different networks / school Wi-Fi: `npx expo start --tunnel`.
- After changing an env file: stop (Ctrl+C) and run `npx expo start --clear`.

Test plans: [01-foundation](docs/milestones/01-foundation.md), [02-lobby](docs/milestones/02-lobby.md), [03-core-loop](docs/milestones/03-core-loop.md), [04-subscriptions](docs/milestones/04-subscriptions.md).

## 5. Optional: Sign in with Apple and Google

Each button stays hidden until you switch it on in `.env` (then restart with `--clear`).

**Apple (iPhone only)** — needed on iOS as soon as Google is offered (App Store rule 4.8).
1. Supabase → Authentication → Sign In / Providers → **Apple** → enable.
2. *Client IDs*: `com.buzzdare.app`, plus `host.exp.Exponent` **only while you test alone in Expo Go** (see the warning in 2b). No secret key is needed for the native button.
3. `.env`: `EXPO_PUBLIC_ENABLE_APPLE_SIGN_IN=true`.
4. For your own builds (milestone 3+): in the Apple Developer portal, the App ID `com.buzzdare.app` needs the *Sign in with Apple* capability (EAS sets it up when it creates the build credentials).

**Google** (works in Expo Go, through the browser)
1. https://console.cloud.google.com → create a project "Buzzdare".
2. **Google Auth Platform** (formerly "OAuth consent screen"): app name Buzzdare, your support email, audience *External*. While the app is in *Testing*, add your testers' Gmail addresses as test users.
3. **Clients → Create client → Web application**. Authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`. Copy the client ID and secret.
4. Supabase → Authentication → Sign In / Providers → **Google** → enable, paste client ID and secret.
5. `.env`: `EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN=true`.

## 6. Emails (confirmation code, password reset)

Supabase's built-in email service is for tests only: about **2 emails per hour**, and **only to members of your Supabase team** (others get "Email address not authorized"). New free projects also cannot edit the email templates until they use their own email service.

- **Now (development):** keep "Confirm email" off. Password reset only works for your own address.
- **Before inviting friends / before launch:** Authentication → **Emails → SMTP Settings** → connect a provider (e.g. Resend, Brevo, Postmark). Then:
  - turn **"Confirm email" on**;
  - in **Emails → Templates**, "Confirm signup" and "Reset password": add the code line `<p>Your code: <strong>{{ .Token }}</strong></p>` (keep the link too). The app accepts the 6-digit code or the link.

## 7. Commands

| Command | What it does |
|---|---|
| `npm start` | starts the app (Expo) |
| `npm run check` | TypeScript + lint + unit tests |
| `npm run test:db` | database tests on a temporary local PostgreSQL (needs PostgreSQL 15+ tools; no Docker) |
| `npm run content:check` | checks the dare files (rules, duplicates, counts per mode and intensity) |
| `npm run content:sql` | writes `supabase/seed/challenges.sql` from the dare files |
| `npx supabase db push --remote` | sends new migrations to Supabase |
| `npx supabase gen types typescript --remote > src/types/database.ts` | regenerates the database types |

Web end-to-end checks with a fake backend (maintainers): [scripts/e2e/README.md](scripts/e2e/README.md).

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| "Almost there" screen in the app | Supabase values missing: `.env.development` deleted, or `.env.local` with placeholders → fix it, then `npx expo start --clear`. |
| Expo Go stays on "Opening project…" and the terminal asks to "log in with your Expo account" | Ctrl+C, `npx expo login` (same account as Expo Go), `npx expo start` again. |
| No "You've been Buzzed!" notification in Expo Go | Normal: Expo Go has no push since SDK 53 → development build (milestone 3 doc). The dare still shows in the app. |
| "Project is incompatible with this version of Expo Go" | Update Expo Go from the store (needs SDK 58). |
| QR code opens nothing / timeout | Same Wi-Fi for phone and computer, or `npx expo start --tunnel`. |
| "Email address not authorized" | Built-in email service → section 6. |
| Google sign-in comes back to a browser error page | Redirect URLs (2b) must contain `exp://**` and `buzzdare://**`. |
| You entered an under-18 date while testing | Development builds show "Reset (development only)" on the blocked screen. |
| `supabase link` fails | Check the project ref and the database password (you can reset it in Project Settings → Database). |

## 9. Design decisions (milestone 1)

- **All writes go through server functions** (`complete_onboarding`, `update_my_profile`, `set_my_avatar`, `clear_my_avatar`) that validate every input. The app can only *read* its own rows (Row Level Security).
- **Date of birth is checked on the server and never stored.** Only the time of the 18+ check is kept. Under 18 → the account is deleted immediately and the phone is blocked.
- **Gender is private** (separate table, readable only by its owner) and only used to pick fitting dares.
- **Profile photos** live in a private bucket (2 MB max, jpg/png/webp), are resized to 512 px on the phone, and are shown through short-lived signed URLs.
- **Account deletion** (Settings) runs the `delete-account` Edge Function: files first (it stops if any file remains), then the account; every row is removed by `on delete cascade`.
- **Accounts that never finish sign-up** (no profile) are deleted every night after 48 hours (`private.purge_abandoned_signups`, Supabase Cron). An under-18 date entered after an Apple/Google sign-in is checked by the server (`check_my_age`), which deletes the account at once.
- **Pseudos** refuse invisible characters, right-to-left tricks and stacked accents (same rules in SQL and in `src/lib/pseudo.ts`), so nobody can look blank or impersonate someone.
- **Storage quota**: 3 photo files per user at most (old photos are deleted when changed).
- Identifiers `com.buzzdare.app` and scheme `buzzdare://` are final once the app is published.
