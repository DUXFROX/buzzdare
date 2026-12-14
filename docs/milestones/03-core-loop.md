# Milestone 3 — the core loop (dares, timer, scores, results)

## What is new
- **The game clock** (Supabase Cron `buzzdare-game-tick`, every minute, `private.game_tick()`):
  - gives each player a random time for their next dare, within the game's frequency
    (5–10 min, 1–30 min, 30–60 min; "I decide" comes with milestone 6);
  - sends the dare and a **generic** push: "You've been Buzzed! ⚡" / "Tu as été buzzé ! ⚡".
    The dare text is never in the notification, only in the app once opened;
  - **zap**: a dare not opened within 10 min (3 min when it involves another player)
    is withdrawn without penalty and goes to ANOTHER player; the zapper waits a full cycle;
  - opened but not answered within 60 s (+5 s for the network): counted as passed (0 point);
  - end of the game: dares not yet accepted are cancelled; **last call**: for 10 more minutes,
    players can still report the dares they had accepted and confirm the others'; then scores are final.
- **Player actions** (all checked by the server): reveal, accept / pass, **joker** (once per game:
  another dare), "Did you do it?" (yes 1 point, no 0.5), confirm another player's dare.
- **Dares with another player** ("other_player") must be confirmed by the target or any other player
  before they count. Gender pairs are respected (players who prefer not to say only get neutral ones).
- **Scores** live on the server; the game screen shows a live scoreboard (ties share a rank),
  then the **results** (medals, winner; Couple mode: one shared score).
- **Home**: after a game, "See the results of your last game" stays for 12 hours.
- **15 starter Chill dares** in English and French (milestone 5 brings every mode and more content).

## Manual setup (done on the development project on 14 Dec 2026)
- SQL of milestones 2 and 3 applied (Dashboard → SQL Editor, file `buzzdare-etapes-2-et-3.sql`,
  same content as the two migrations). Check: **Integrations → Cron** shows `buzzdare-game-tick`
  (every minute) and `buzzdare-cleanup-games` (every hour); **Database → Extensions**: `pg_net` on.
- **Authentication → Sign In / Providers → User Signups → Confirm email: off** while testing
  (turn it back on with a real email service before inviting people, see README section 6).

## Push notifications need a development build
Expo Go has no push notifications since SDK 53 (first iPhone test, 14 Dec 2026: no push token).
The game still works: the waiting dare shows as soon as the app is opened, and a banner explains it.
To test real notifications:
- **iPhone**: paid Apple Developer Program (99 USD/year, also needed to publish), then
  `npx eas-cli@latest device:create` (register the iPhone), then
  `npx eas-cli@latest build --profile development --platform ios`;
  EAS offers to create the push key (APNs) during the build.
- **Android**: a Firebase project, `google-services.json` in the app and the FCM v1 key uploaded with
  `npx eas-cli@latest credentials`, then `npx eas-cli@latest build --profile development --platform android` (free).
- Then start with `npx expo start` and open the development build instead of Expo Go.
- Also to check on real phones: Focus / Do Not Disturb, Android battery saving, the app closed.

## Test checklist
Two players: your phone (Expo Go) and the app in the computer's browser (`localhost:8081` while
`npx expo start` runs), or two phones. Each one signed in with its own account.

### A. Dares arrive
- [ ] Create a game with **"Every 5 to 10 min"**, join it, start it. Within 5–10 minutes, one player
      gets "You've been Buzzed! ⚡" in the game screen (and later the other one).
- [ ] In Expo Go: an info banner says notifications are not available on this phone.
- [ ] The dare text is not visible before tapping **Reveal my dare**.

### B. Reveal, 60 seconds, answer
- [ ] **Reveal my dare** → the text and a 60-second countdown (red in the last 10 s).
- [ ] **Pass** → 0 point, "Next buzz coming soon…".
- [ ] Let the 60 s run out → "Time's up", then within a minute it counts as passed.
- [ ] **I'm in!** → "Did you do it?" → **Yes, done!** = 1 point; **No, failed** = 0.5.

### C. Joker
- [ ] **Joker: another dare** → a different dare, already revealed. The joker is gone for the rest of the game.

### D. Dare with another player
- [ ] A dare "With <pseudo>" → after **Yes, done!** you see "Waiting for <pseudo> … to confirm".
- [ ] The other player sees "<you> says it's done: … Is it true?" → **Yes** = 1 point, **No** = 0.5.

### E. Zap (not opened in time)
- [ ] Don't open a dare for 10 minutes (3 min for a dare with another player): it disappears without
      penalty and another player gets one right away.

### F. End of the game
- [ ] Admin → **End the game** (or wait until the end time) → **Game over!** with the ranking, medals
      and winner on every device. Equal scores share the same rank.
- [ ] With a dare accepted just before the end: a **Last call** banner, "Did you do it?" still works
      for 10 minutes; the winner is shown once the last call is over.
- [ ] Home → **See the results of your last game** (for 12 hours), and create / join again.

### G. Rules the server enforces (nothing to tap, just observe)
- [ ] A player never sees another player's dare text, except when asked to confirm it.
- [ ] Scores only change through the game's actions (try refreshing: they stay the same).
