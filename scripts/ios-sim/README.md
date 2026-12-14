# iOS simulator tests (step 1)

Drives the real app in **Expo Go on an iPhone simulator** with [Maestro](https://maestro.dev),
against a **fake Supabase server** (`mock-supabase.js`, made-up data, nothing leaves the machine).
It checks what the web tests in `scripts/e2e` cannot: the iOS keyboard, system prompts, fonts,
safe areas, native modals.

Needs a Mac with Xcode, Node and Maestro. Without a Mac, an **EAS macOS sandbox** works: it already
has Xcode, iOS simulators and Maestro (that is how these flows were run on 14/12/2026, see below).

## Run

```bash
bash scripts/ios-sim/setup.sh                       # certificate, .env.local, French iPhone 17, Expo Go
(cd /tmp/buzzdare-mock && node mock-supabase.js &)  # fake server on https://127.0.0.1:54321
CI=1 npx expo start --port 8081 &                   # Metro (reads .env.local)
xcrun simctl openurl "$(cat /tmp/buzzdare-sim)" exp://127.0.0.1:8081
bash scripts/ios-sim/run.sh                          # the 3 flows; screenshots in /tmp/buzzdare-shots
rm .env.local                                        # afterwards: back to your real .env
```

Fake server log: `/tmp/mock.log` (shows what the app sent, e.g. the `complete_onboarding` payload).

## Good to know
- Flows start from a fresh install (welcome screen). After a failure, reinstall Expo Go or
  start from the step that failed.
- iOS **hides password fields and the keyboard from screenshots** while a password is typed: an
  empty-looking password box in a screenshot is normal.
- iOS system prompts ("Use a strong password?" on sign-up, "Save the password?" after sign-in) are
  not in the app's view tree: they are tapped by screen position. The sign-up path is therefore
  not automated here (the strong-password sheet ignores automated taps); `scripts/e2e` covers it.
- In Expo Go, the Apple button shows "Continue with Apple" in English: Expo Go itself is not
  translated. Check it in a real build, where `locales` in `app.json` declares French.

## Results (14/12/2026, iPhone 17, iOS 27.0, Expo Go 58.0.9)
All three flows pass after these fixes, found on the simulator:
1. The keyboard's "next" key on the email field closed the keyboard, the password field never got
   the focus and the screen stayed squashed → `react-native-keyboard-controller`
   (`KeyboardAwareScrollView` + `KeyboardStickyView` in `Screen`) and `submitBehavior="submit"`.
2. The password box was about twice as tall as the email box (`height: '100%'` on the eye button).
3. A wrong password showed its error at the top of the form, hidden while the keyboard was open →
   the keyboard now closes when a form is sent.
