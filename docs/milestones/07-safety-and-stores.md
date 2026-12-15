# Milestone 7 — safety, polish, store readiness

## What is new
- **Report a player**: "⋯" next to every other player (lobby, live scores, final results) → *Report* → a reason
  (inappropriate, harassment or insults, dangerous, spam or fake profile, something else). One report per player
  and game.
- **Report a dare the admin wrote**: *Report this dare* under "Written by the admin". The dare is cancelled at once
  if it is not finished (no points, no penalty).
- **Moderation**: an admin whose written dares are reported by 3 different players in 30 days cannot write dares
  any more (surprise dares still work). Reports are kept in `private.reports` for you to review (see below).
- **Block a player**: "⋯" → *Block* → confirmation. You never play together again (neither can join a game where
  the other one is), you are never paired in a dare, and an admin cannot buzz a player when one blocked the other.
  *Settings → Blocked players* lists them, with *Unblock*.
- **Phones that no longer take notifications are forgotten**: every 5 minutes the server reads Expo's answers
  (tickets, then receipts after 15 min) and deletes the tokens Expo reports as `DeviceNotRegistered`.
- **Android release builds**: R8 minification and resource shrinking (`expo-build-properties`).
- **Legal drafts** updated: providers, reports and blocks, zero tolerance, subscription terms. Still drafts.

Server: migrations `20261215140000_safety.sql` (reports, blocks, `report_player`, `report_written_dare`,
`block_player`, `unblock_player`, `get_my_blocks`, `get_my_writing_allowed`, guards on joining and on the admin's
dares, dare picking without blocked pairs) and `20261215150000_push_receipts.sql` (Cron `buzzdare-push-results`).
App: `src/lib/safety.ts`, `src/components/safety-sheets.tsx`, `src/app/(app)/blocked-players.tsx`.

## Install
Supabase → **SQL Editor** → **New query** → paste `buzzdare-etape-7.sql` → **Run** → "Success. No rows returned".
(`buzzdare-etape-6-delai.sql` first, if it is not installed yet.)

## Review the reports (at least once a day once the app is public — Apple expects action within 24 h)
Supabase → **SQL Editor**:
```sql
select r.id, r.created_at, r.reason, r.note, r.dare_text,
       reporter.pseudo as reporter, reported.pseudo as reported
from private.reports r
join public.profiles reporter on reporter.id = r.reporter_id
left join public.profiles reported on reported.id = r.reported_user_id
where r.reviewed_at is null
order by r.created_at;
-- then, once handled:
update private.reports set reviewed_at = now() where id in (/* ids */);
```
To close an abusive account: Authentication → Users → the user → **Delete user** (deletes all their data).

## Test checklist
- [ ] In a game, "⋯" next to another player → Report → a reason → "Thanks, … has been reported".
- [ ] "⋯" → Block → confirm. That player can no longer join your games (and you theirs): "You can't join this game."
- [ ] Settings → Blocked players → the player is listed → Unblock → the list is empty.
- [ ] A dare written by the admin → Report this dare → a reason → the dare disappears, score unchanged.
- [ ] Reports visible with the SQL above.
- [ ] (development build only) Uninstall the app from a test phone, start a game: within ~20 min its token is gone
      (`select count(*) from private.push_tokens`).

Checks done by Claude: database 470 checks, Jest 52, `tsc` + `expo lint`, web flows 69/69 with screenshots
looked at, `expo prebuild` (Android minification on), Mobile Release Check (0 findings).

## Store readiness checklist
### Before both stores
- [ ] **Production Supabase project** (separate from the dev one): same region (EU), all migrations (`npx supabase
      db push` or the paste-in files in order), the dare catalog, Edge Functions deployed, secrets set, Cron on,
      Auth: Confirm email on, SMTP provider, Site URL and redirect URLs, Realtime "Allow public access" off.
- [ ] EAS environment variables for `production` (Supabase URL + publishable key of the production project,
      RevenueCat iOS and Android keys, `EXPO_PUBLIC_REVENUECAT_USE_TEST_STORE=false`, support e-mail).
- [ ] `version` in `app.json` → `1.0.0` (build numbers are handled by EAS: `appVersionSource: remote`, `autoIncrement`).
- [ ] Legal texts completed (publisher name and address), reviewed, and published on a public web page:
      the stores need a **privacy policy URL** and a **support URL**.
- [ ] Human review of the 630 dares (Extreme first).
- [ ] Reviewer account: an account with a manual Premium plan
      (`insert into private.user_plans (user_id, tier, source) values ('…', 'premium', 'manual')`) and a second
      account to join its games; both written in the review notes.
- [ ] Sign in with Apple: only needed if Google sign-in is turned on (Apple rule 4.8). If you turn Apple sign-in on,
      the Apple token must be revoked when an account is deleted (not built yet).

### App Store (Apple Developer Program, 99 $/year)
- [ ] App Store Connect → new app, bundle ID `com.buzzdare.app`, name, primary language English (+ French).
- [ ] Subscriptions: one group, `buzzdare_standard_monthly` (3-day free trial as an introductory offer) and
      `buzzdare_premium_monthly`; prices in euros; App Store Server Notifications → RevenueCat; In-App Purchase key
      in RevenueCat.
- [ ] Age rating questionnaire: answer honestly (suggestive themes, user-generated content), then set **18+**.
- [ ] App Privacy (nutrition labels): email, user ID, profile photo, other user content (written dares), purchase
      history, device ID (push token), "other data" (gender) — all **linked to the user**, **no tracking**.
- [ ] Screenshots: 6.9" iPhone (1320 × 2868 px), 3 to 10; no iPad (`supportsTablet: false`).
- [ ] `eas build -p ios --profile production`, then `eas submit -p ios`; TestFlight test before review.

### Google Play (25 $ once)
- [ ] New **personal** accounts must run a **closed test with at least 12 testers for 14 days in a row** before
      production. Start it early.
- [ ] Content rating (IARC questionnaire), target audience **18+ only**, ads: no, app access: reviewer account.
- [ ] Data safety form: same data as Apple's labels, encrypted in transit, deletion from the app.
- [ ] Subscriptions in Play Console (same product ids), Real-time developer notifications → RevenueCat, service
      account key in RevenueCat.
- [ ] `eas build -p android --profile production` (an `.aab`), upload to the closed test track, then production.
