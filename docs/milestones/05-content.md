# Milestone 5 — dare catalog and content for every mode

> **Catalog v2 (15/12/2026)**: every dare was rewritten after the user's test ("too soft, even in Extreme").
> Same rules (no alcohol, sex or nudity, danger, illegal acts, strangers), but more edge: phone and social
> dares (messages, stories, search history, gallery — always with a way out for private photos, and nobody
> else browses your phone), confessions, roasts (never about looks or family), verbal flirting, gross but safe
> food (Extreme), rules that last 10-30 minutes, duels with stakes, Couple flirtier (suggestive, never explicit).
> The 15 starter Chill dares and the v1 catalog are switched off (kept). Paste-in file: `buzzdare-defis-v2.sql`.

## What is new
- **630 dares**, English and French: 7 modes × 3 intensities × 30 dares.

  | Mode | Plan | What the dares are | With another player |
  |---|---|---|---|
  | Chill | free | funny, zero pressure (the 15 dares of milestone 3 are kept as they were) | 23 |
  | Party | Standard | dance, imitate, sing, make people laugh; toasts only with water, soda or an imaginary glass | 19 |
  | Move | Standard | sport: squats, planks, push-ups (knees allowed), stretching | 17 |
  | Sneaky | Standard | secret missions on another player ("make {target} say…"); the target confirms after the reveal | all |
  | Duel | Standard | live head-to-heads ("Duel {target}… Win it!"); arm-wrestling and push-up contests only for same-gender pairs | all |
  | Extreme | Premium | to the edge of reasonable: embarrassing, never dangerous, nothing in public, nobody outside the group | 26 |
  | Couple | Premium | for two, wholesome: compliments, memories, cooking, kisses on the cheek; every dare suits every couple | 89 of 90 |

- **Content files**: `content/challenges/<mode>.json`, one dare per line:
  `{ "i": 2, "t": "o", "en": "…{target}…", "fr": "…{target}…", "p": ["mm", "ff"] }`
  (`i` intensity 1-3, `t` `"s"` alone / `"o"` with another player, `p` gender pairs for `"o"` dares, default any;
  `v` confirmation by another player, default yes for `"o"`; `tags` optional). Format details at the top of
  `scripts/content/build-challenges.mjs`.
- **Checker**: `npm run content:check` refuses a dare that breaks the content rules (alcohol, nudity or sexual words,
  danger, illegal acts, public places, strangers), kisses and hugs outside Couple, a missing `{target}`, a text over
  200 characters, the same text twice anywhere; it prints the count per mode and intensity (aim: 30).
  A word list cannot judge a dare: **every dare is still read by a person** before it ships.
- **Import**: `npm run content:sql` writes `supabase/seed/challenges.sql`. Each dare has a stable key
  (`<mode>-` + first 10 hex of the MD5 of its English text): running the import again updates dares in place,
  never duplicates them, and switches off (never deletes) dares removed from the files. Fixing the French keeps
  the dare; changing the English makes a new dare.
- **Server** (migration `20261215001240_challenge_content.sql`): the `key` column (also filled automatically for a dare
  added by hand in the dashboard), and dare picking now prefers **dares not used yet in this game, of the game's
  intensity**, then lower intensities (never higher), then repeats.
- **App**: every mode now gets dares. "Coming soon" notes are shown right under the option they are about.
  Only Duel keeps one: until milestone 6 a duel is buzzed to one player, who challenges the other face to face;
  the other confirms (both players buzzed + points for the winner = milestone 6).

## Install (once per new version of the dares)
The migration is already applied on the development project. The dares themselves:
Supabase → **SQL Editor** → **New query** → paste the whole file `buzzdare-etape-5-defis.sql`
(the same as `supabase/seed/challenges.sql` with a French header) → **Run** → "Success. No rows returned".
With the Supabase CLI: `psql "$DATABASE_URL" -f supabase/seed/challenges.sql`.

## Add or change dares
1. Edit `content/challenges/<mode>.json`.
2. `npm run content:check` until it says no problem.
3. `npm run content:sql`, then run `supabase/seed/challenges.sql` in Supabase (SQL Editor).
4. `npm run test:db` checks the whole catalog (30+ per mode and intensity, no duplicates, keys).

## Test checklist
- [ ] Paste `buzzdare-etape-5-defis.sql` in the SQL Editor: "Success. No rows returned".
- [ ] Create a **Party** game (Standard or Premium plan), intensity 2, "every 5-10 min", 2 players: the dares are Party
      dares of intensity 2 (social, dancing…), in the player's language.
- [ ] **Move**: physical dares; with a man and a woman, no "squats holding hands" dare (same-gender pairs only).
- [ ] **Sneaky**: the mission names the other player and stays secret on their phone; once you say you did it,
      the other player sees it in "to confirm" and confirms.
- [ ] **Duel**: the note under the modes explains how duels work until milestone 6; the dare names your opponent.
- [ ] **Extreme** (Premium): embarrassing but harmless dares.
- [ ] **Couple** (Premium, exactly 2 players): sweet dares, shared complicity score at the end.
- [ ] A player who prefers not to say their gender never gets a dare reserved for same-gender pairs.
- [ ] In a long game, the same dare does not come back before the others have been used.

## Checks done
- Database: 339 checks on a local PostgreSQL imitating Supabase, including the new `content.test.sql`
  (counts per mode and intensity, nothing switched off, keys identical in Node and PostgreSQL, picking order for
  every mode, gender pairs with real content, Couple with a partner who prefers not to say), the import run twice.
- Live development database: migration applied through the Supabase connector; the 15 starter dares already there
  have the same keys as in the import (checked one by one).
- Jest 48, `tsc` and `expo lint`, web end-to-end 48/48.

## Known limits (honest list)
- The checker is a safety net, not a moderator: Claude wrote and reread every dare, but have them read by someone
  else too, especially Extreme (store review).
- Duel and Sneaky special flows (both players buzzed, winner scoring, reveal screen) arrive in milestone 6.
- "Admin manages" frequency and the admin roles that send dares are still milestone 6 (notes in the app).
- The spec asks for 200+ dares per mode later: the same files and import scale to that.
