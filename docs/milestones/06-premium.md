# Milestone 6 — premium options

## What is new
- **Pause** (full-day and weekend games): each player can take a break and come back without stopping the others
  ("Take a break" button in the game). While paused: no dare, nobody's partner, the admin cannot buzz them. A dare
  not opened yet is cancelled (no penalty); one already revealed can still be answered. Everyone sees who is paused.
- **The admin sends dares** (admin panel in the game), with:
  - the "I decide" frequency (Premium): nothing is sent automatically; the admin buzzes players one by one. A dare
    nobody opens is not passed on to someone else either: the admin decides;
  - the "I play and send extra dares" role: the game sends dares as usual, the admin can buzz players on top;
  - the "I run the game (I don't play)" role (Premium): the admin does not play and buzzes players.
  A buzz is either a **surprise dare** (picked by the server from the game's mode and intensity; the admin does not
  see it) or, with "I decide" or "I run the game", a **dare the admin writes** (200 characters at most). Written
  dares are checked by the server before they are sent (same rules as the catalog: no alcohol, nudity or sexual
  words, danger, public places, strangers; no links, e-mail addresses, phone numbers or insults; kisses and hugs in
  Couple mode only) and always need a confirmation (by the admin or a witness).
  **Cooldown** (changed 15/12/2026 at the user's request): chosen on the "Create a game" screen, only when the
  admin plays AND buzzes ("I play and send extra dares", or "I decide" while playing): none, 5, 10, 15 or 30 min,
  default 10 (free), other values need Standard. It can no longer be changed during the game. An admin who does
  not play ("I run the game") has no limit at all. The panel shows who is ready, busy, paused or waiting.
- **Duel**: both players get the duel and are both buzzed. If one declines, lets it expire, plays the joker or
  pauses, the duel is off for both (no point). Once played, each taps "I won" or "I lost"; when both have answered:
  winner 1 point, loser 0.5; if they disagree, 0.5 each. Witnesses cannot settle a duel.
- **Sneaky**: unchanged rules (the mission stays secret until the player says it is done); the target now gets a
  push "You were the target of a secret mission!" and sees "🕵️ Secret mission by …" to confirm it.
- **Confirmation pushes**: when a dare waits for a confirmation, its partner (or, for a written dare, the admin) gets
  a generic push. Never the dare text. Tapping it opens the game.
- Couple and Extreme: content from milestone 5; Couple keeps its shared score.
- The "coming soon" notes are gone: every option of the create screen works.

Server: migration `supabase/migrations/20261215020000_premium_options.sql` (new functions `set_paused`,
`admin_send_challenge`, `set_admin_cooldown`; updated `get_game_state`, `report_challenge`, `validate_challenge`,
the clock, the pushes and the dare picking). App: `src/components/admin-panel.tsx`, `dare-card.tsx`, game screen.

## Install
Supabase → **SQL Editor** → **New query** → paste the whole file `buzzdare-etape-6.sql` (the migration wrapped in one
transaction, plus the history line) → **Run** → "Success. No rows returned".
With the Supabase CLI: `npx supabase db push`.

## Test checklist
- [ ] Paste `buzzdare-etape-6.sql`: "Success. No rows returned".
- [ ] **Weekend** (or full-day) game, 2 players: "Take a break" → break card; the other player sees "On a break" in the
      scores; no dare arrives; "Back in the game" → dares again.
- [ ] Game with **"I decide"**: no dare arrives by itself; the admin panel lists the players; "Buzz" → "Surprise dare"
      → the player gets a dare; the button shows "Has a dare"; after the dare, "Again in m:ss" (cooldown).
- [ ] "Write a dare" with a forbidden word (e.g. "bière"): clear refusal, the text stays; a normal text → sent; the
      player sees "Written by the admin"; after "Done", the admin confirms it.
- [ ] Create a game: the "Wait before buzzing the same player again" choice appears only with "I play and send
      extra dares" (or "I decide" while playing). With "None", the same player can be buzzed again right away;
      with 10 min, the button shows "Again in m:ss". No cooldown setting in the game itself.
- [ ] "I run the game (I don't play)": the same player can be buzzed again as soon as their dare is over.
- [ ] Role **"I run the game (I don't play)"**: the admin gets no dare, has the panel and can write dares.
- [ ] **Duel**, 2 players: both get the duel; both accept; "I won" on one phone, "I lost" on the other → 1 and 0.5
      points. Decline on one phone → the duel disappears on the other.
- [ ] **Sneaky**: the target sees nothing until "Done", then "🕵️ Secret mission by …" to confirm.

## Checks done
- Database: 425 checks on a local PostgreSQL imitating Supabase, 86 of them new (`premium.test.sql`: pause, admin
  sending and its rights, cooldown, 15 refused texts and 6 allowed ones, written dare confirmed by the admin, joker on
  a written dare, "I decide" sends nothing by itself and passes nothing on, duel pairs / decline / win-lose /
  disagreement / expiry / joker, witnesses refused, Sneaky push in the target's language, no push with a dare text).
  The file to paste was tested the same way.
- Jest 49, `tsc` and `expo lint`, web end-to-end 59/59 (admin panel, refused then accepted written dare, surprise
  dare, cooldown, pause, duel card), screenshots looked at.

## Known limits (honest list)
- Pushes still need a development build (Expo Go has none since SDK 53): in Expo Go, "both buzzed" means both see
  the duel when they open the app.
- The text check is a word list: it stops obvious slips, not a determined person (spelling tricks). Reporting
  written dares and blocking players come with milestone 7.
- Choices made (easy to change, tell me): pause also in full-day games (the spec names weekend games); loser of a duel
  gets 0.5 like a failed dare; a disagreement gives 0.5 each; written dares need a confirmation; in "I decide" games
  an unopened dare is not passed on; cooldown choices 0/5/10/15/30 min.
