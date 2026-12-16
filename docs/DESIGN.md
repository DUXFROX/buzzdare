# Buzzdare — design notes (15/12/2026)

The look of the app, so new screens stay consistent. Values live in `src/theme/tokens.ts`.

## Idea
A blacklight party: a deep ultraviolet night with fluorescent inks. Played at night, with one hand,
sometimes in a loud room: high contrast, big type, big buttons.

- **Night** `#170B33` (page), **Plum** `#22124A` (panels), **Grape** `#2E1A60` (raised controls).
- **Buzzer yellow** `#FFD21E`: every main action. **Dare pink** `#FF3D9A`: the buzzer's edge, accents.
- **Paper** `#FFF6E6` with **ink** `#170B33` text: the dare card.
- **One color per mode** (`modeColors`): Chill mint, Party yellow, Move orange, Sneaky blue, Duel red,
  Extreme pink, Couple lilac. A mode's color is used wherever that mode shows: tiles, tags, the
  buzz screen, the top strip of its dare cards. Ink text sits on all of them.

## Type
Bricolage Grotesque only (Google Fonts, OFL): ExtraBold 800 for display and numbers, Bold 700 for
headings and buttons, SemiBold 600 for labels, Regular 400 for text. Custom fonts ignore
`fontWeight` on Android: use a `fonts.*` family or an `AppText` variant. Sentence case everywhere,
no all-caps labels.

## Components
- **Buttons** sit on a hard edge and sink into it when pressed, like an arcade buzzer: yellow on a
  pink edge (primary, like the app icon), grape on an ink edge (secondary). Disabled = flat plum.
- **Lists** (scores, players, settings, safety rules) are one panel with hairline rows, not a stack
  of outlined cards. "Me" gets a yellow mark on the left edge.
- **Messages** (banners, notices, the admin panel, dares to confirm): a colored bar on one side,
  no full outline.
- **Radii follow the hierarchy**: chips are pills, controls 18, panels and cards 28.

## The loud moments (keep everything else quiet)
1. **The buzz** (`components/buzzer.tsx`): the whole panel in the mode's color, "You've been
   Buzzed!", a round ink buzzer that shakes like a phone with rings going out, a warning haptic.
   Still when the phone asks for reduced motion.
2. **The dare card** (`components/dare-card.tsx`): printed paper, tilted like a card just dealt,
   the mode's strip on top, the dare in big type, the 60-second bar under it.
3. **The join code**: four buzzer keys, easy to read out loud across a room.
4. **The start screen** (`components/dare-deck.tsx`): three real dares fanned out like a deck.

## Checking
`scripts/e2e/shots.py` and `scripts/e2e/flows.py` save phone-sized screenshots of every screen
(web build, mocked backend). Look at them after any visual change.
