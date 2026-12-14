# Milestone 1 — test checklist

Run the app with `npx expo start` and Expo Go (README, section 4). Tick each line. If something fails, note the phone model, what you did, and a screenshot.

## A. First launch and age gate
- [ ] First launch shows **"Before you play"** with 4 safety rules. "I agree" leads to the start screen.
- [ ] Closing and reopening the app does not show the rules again.
- [ ] "Create an account" → date of birth: empty boxes (no pre-filled date). "Continue" stays disabled until the date is complete and the 18+ box is ticked.
- [ ] 31/02/2000 → "This date doesn't exist."; a date in the future → "This date is in the future."
- [ ] A date under 18 (e.g. 01/01/2012) → **"See you later!"** screen. Reopen the app → still blocked. ("Reset (development only)" unblocks it while testing.)
- [ ] Someone turning 18 today is accepted.

## B. Email account
- [ ] Sign up with a new email + password of 8+ characters → "Make it yours" (no second date-of-birth question).
- [ ] Password of 7 characters → error under the field; invalid email → error.
- [ ] Pseudo of 1 character or 21 characters → error. Spaces at the ends are removed. Emoji works.
- [ ] "Let's play" stays disabled until a gender is chosen and the terms box is ticked. Terms and Privacy links open.
- [ ] After "Let's play" → home screen "Hey <pseudo>!".
- [ ] Sign out (Settings) → start screen. Sign in again with the same email → home directly.
- [ ] Wrong password → "Wrong email or password."
- [ ] Airplane mode + sign in → "No connection…".

## C. Profile
- [ ] Without photo, avatars show a **black circle with the first letter** of the pseudo.
- [ ] Profile → camera badge → choose a photo (square crop) → it appears, also on the home screen.
- [ ] Take a photo with the camera (permission request in your language).
- [ ] Remove the photo → back to the letter.
- [ ] Change pseudo and gender → Save → "Profile saved."

## D. Settings, language, legal
- [ ] Language: Français → the whole app switches to French; English → back; "Phone language" follows the phone.
- [ ] Safety rules, Privacy Policy and Terms open and close.
- [ ] **Delete my account** → confirmation → back to the start screen. Signing in with that email then fails. In Supabase (Authentication → Users) the user is gone; in Storage → avatars, the user's folder is gone.

## E. Apple / Google (only if switched on, README section 5)
- [ ] iPhone: "Continue with Apple" → Apple sheet → the app asks the **date of birth** (not given yet) → profile → home.
- [ ] Google: browser opens → choose account → back in the app → date of birth → profile → home.
- [ ] Closing the Apple/Google window shows no error.

## F. Supabase dashboard checks
- [ ] Table Editor → `profiles`: one row per player (pseudo, photo path). `profile_private`: gender, language, consent dates. **No date of birth anywhere.**
- [ ] Storage → `avatars` is **private**.
- [ ] Advisors → Security Advisor: no error.

## G. Comfort
- [ ] The keyboard never hides the field you type in, nor the main button.
- [ ] Every main button can be reached with the thumb of the hand holding the phone.
- [ ] Text is readable with a larger system font size.
