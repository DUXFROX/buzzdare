# Web end-to-end checks (for maintainers)

These scripts drive the **web build** of the app in a headless Chrome with a
**fake Supabase backend** (network calls are intercepted). They check the
navigation logic (welcome → age gate → sign-up → onboarding → home, sign-out,
account deletion, under-18 block) and take phone-sized screenshots.
They do not replace testing on real phones.

Requirements: Python 3, `pip install playwright`, then `playwright install chromium`.

```bash
# 1. Build the web version with fake (but valid-looking) Supabase values
EXPO_PUBLIC_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co \
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_FAKEFAKEFAKEFAKEFAKE1234 \
EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN=true \
npx expo export --platform web --output-dir /tmp/bz-web

# 2. Serve it (single-page app) and run the checks
python3 scripts/e2e/spa_server.py /tmp/bz-web 8765 &
python3 scripts/e2e/flows.py              # navigation checks
python3 scripts/e2e/shots.py /tmp/shots   # screenshots of every screen
```
