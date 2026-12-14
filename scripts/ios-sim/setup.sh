#!/usr/bin/env bash
# Prepares a Mac (EAS macOS sandbox, or a Mac with Xcode + Maestro) for the iOS simulator tests.
# What it does: test certificate + fake server files in /tmp/buzzdare-mock, .env.local pointing the
# app at the fake server, iPhone simulator in French, certificate trusted by the simulator, Expo Go.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"
SIM="${SIM:-$(xcrun simctl list devices available | grep -m1 'iPhone 17 (' | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')}"
[ -n "$SIM" ] || { echo "No 'iPhone 17' simulator found: set SIM=<udid>"; exit 1; }
echo "$SIM" > /tmp/buzzdare-sim; echo "Simulator: $SIM"

M=/tmp/buzzdare-mock; mkdir -p "$M"; cp "$HERE/mock-supabase.js" "$M/"; cd "$M"
printf '[req]\ndistinguished_name=dn\nx509_extensions=v3_ca\nprompt=no\n[dn]\nCN=Buzzdare Test CA\n[v3_ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n' > ca.cnf
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 30 -sha256 -config ca.cnf 2>/dev/null
printf '[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=127.0.0.1\n[ext]\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:127.0.0.1,DNS:localhost\n' > leaf.cnf
openssl req -newkey rsa:2048 -nodes -keyout leaf.key -out leaf.csr -config leaf.cnf 2>/dev/null
openssl x509 -req -in leaf.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out leaf.pem -days 30 -sha256 -extfile leaf.cnf -extensions ext 2>/dev/null

# .env.local wins over .env: delete it after testing, or the app keeps talking to the fake server.
printf 'EXPO_PUBLIC_SUPABASE_URL=https://127.0.0.1:54321\nEXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_FAKEFAKEFAKEFAKEFAKE1234\nEXPO_PUBLIC_ENABLE_APPLE_SIGN_IN=true\nEXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN=true\nEXPO_PUBLIC_SUPPORT_EMAIL=support@buzzdare.test\n' > "$ROOT/.env.local"

xcrun simctl boot "$SIM" 2>/dev/null || true
xcrun simctl spawn "$SIM" defaults write -g AppleLanguages -array fr-BE fr en
xcrun simctl spawn "$SIM" defaults write -g AppleLocale -string fr_BE
xcrun simctl shutdown "$SIM"; xcrun simctl boot "$SIM"; xcrun simctl bootstatus "$SIM" >/dev/null 2>&1 || true
xcrun simctl keychain "$SIM" add-root-cert "$M/ca.pem"

# Expo Go matching the project's SDK.
SDK="$(node -p "require('$ROOT/package.json').dependencies.expo.replace(/[^0-9.]/g,'').split('.')[0]").0.0"
URL="$(curl -s https://api.expo.dev/v2/versions/latest | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);const d=j.data||j;console.log(d.sdkVersions['$SDK'].iosClientUrl)})")"
mkdir -p /tmp/buzzdare-expogo/Exponent.app && curl -sL -o /tmp/buzzdare-expogo/go.tar.gz "$URL"
tar -xzf /tmp/buzzdare-expogo/go.tar.gz -C /tmp/buzzdare-expogo/Exponent.app
xcrun simctl install "$SIM" /tmp/buzzdare-expogo/Exponent.app
xcrun simctl spawn "$SIM" defaults write host.exp.Exponent EXDevMenuIsOnboardingFinished -bool YES
xcrun simctl spawn "$SIM" defaults write host.exp.Exponent EXDevMenuShowsAtLaunch -bool NO
xcrun simctl spawn "$SIM" defaults write host.exp.Exponent EXDevMenuShowFloatingActionButton -bool NO
echo "Ready. Next: start the fake server and Metro (see README)."
