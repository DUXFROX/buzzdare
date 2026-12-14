# Milestone 2 — test checklist (games, 4-digit code, live lobby)

You need **two phones** (or a phone and a friend's phone) with Expo Go, each signed in with its own account.
Tick each line. If something fails, note what you did and take a screenshot.

## A. Create a game (phone 1, free plan)
- [ ] Home shows **Create a game** and **Join with a code**.
- [ ] Create a game: Chill, intensity 1, 1 h are selected. Party, Move, Sneaky, Duel, intensity 2-3, 2 h and 3 h show **Standard**; Extreme, Couple, full day, weekend, "I decide" and "I run the game" show **Premium**. Tapping a locked option explains why, without selecting it.
- [ ] **Create the game** → lobby with a big **4-digit code**, the options as small tags, and "Participants (1/4)" with you as **Admin**.
- [ ] **Start the game** is disabled while you are alone ("At least 2 participants are needed").
- [ ] **Share the code** opens the phone's share sheet with "Join my Buzzdare game! Code: 1234".

## B. Join (phone 2)
- [ ] Join with a code: the field accepts digits only (4 at most).
- [ ] A wrong code → "No waiting game matches this code."
- [ ] The right code → the lobby: both players are listed with their photo or initial, never the gender. Phone 2 reads "Waiting for <admin> to start…".
- [ ] **Phone 1 shows phone 2 within a few seconds without touching anything** (live update).
- [ ] Phone 2 → **Leave the game** → back home; phone 1's list updates. Phone 2 can join again with the code.

## C. Admin actions (phone 1)
- [ ] Remove a player (✕ next to their name) → they leave the list; phone 2 shows "You were removed" and cannot join that game again.
- [ ] With 2 participants: **Start the game** → both phones show "Let's go!" with the end time (1 hour later).
- [ ] Home on either phone → **Back to the game**.
- [ ] **End the game** (phone 1) → both phones: home. A new game can be created.
- [ ] Cancel a game in the lobby → phone 2 shows "Game cancelled".

## D. Limits (server rules)
- [ ] Free plan: a 5th person cannot join ("This game is full (4 participants)").
- [ ] 10 wrong codes in a row → "Too many codes tried. Try again in … min."
- [ ] Someone already in a game cannot create or join another (message, and a button to go to their game).
- [ ] Optional, to try the paid options before subscriptions exist: give yourself a plan in Supabase (SQL Editor):
      `insert into private.user_plans (user_id, tier) select id, 'premium' from auth.users where email = 'you@example.com';`
      Remove it afterwards: `delete from private.user_plans where user_id = (select id from auth.users where email = 'you@example.com');`

## E. Cleaning up (automatic)
- [ ] A lobby nobody starts is cancelled after 12 hours; finished games are deleted after 30 days (Dashboard → Integrations → Cron shows `buzzdare-cleanup-games` every hour).
