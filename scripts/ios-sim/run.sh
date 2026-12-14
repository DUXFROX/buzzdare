#!/usr/bin/env bash
# Runs the flows in order and stops at the first failure. Screenshots: /tmp/buzzdare-shots/<flow>/
cd "$(dirname "$0")/flows"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
for f in ${@:-01-sign-in-onboarding 02-settings-and-sign-in 03-delete-and-under-18}; do
  echo "=== $f"
  maestro --device "$(cat /tmp/buzzdare-sim)" test --test-output-dir "/tmp/buzzdare-shots/$f" "$f.yaml" > "/tmp/buzzdare-$f.log" 2>&1
  if grep -qE "FAILED|Exception" "/tmp/buzzdare-$f.log"; then grep -E "FAILED|Exception|not found|Assertion" "/tmp/buzzdare-$f.log" | head -3; echo "Stopped (log: /tmp/buzzdare-$f.log)"; exit 1; fi
  echo "OK"
done
